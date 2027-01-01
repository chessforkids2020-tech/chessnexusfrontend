import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from '../../api';
import Chessboard from '../Chessboard';
import EnginePanel from '../EnginePanel';
import {
  buildTreeFromGame, applyMove, pathToNode,
  firstNode, nextNode, prevNode, lastNode, fenAt, lastMoveAt,
  rehydrateTree, hasVariations
} from './moveTree';
import { t as tr } from '../../i18n/LanguageContext';
import { cachedGet } from '../../services/mastersCache';
import FenCopyBar from '../FenCopyBar';
import useSquareEvals from '../../hooks/useSquareEvals';
import '../../css/master-games.css';

// Variations the user adds are kept in the browser only (localStorage), never the
// DB. Key is per game so each game restores its own exploration on refresh.
const lsKey = (gameId) => `mg.analysis.${gameId}`;

// ── Master Game analysis popup ────────────────────────────────────────────────
// Left: interactive board (reuses the shared Chessboard) + navigation + flip.
// Right: clickable move notation with blunder/mistake/inaccuracy highlights
// (matching the ChessNexus analysis look) + a classification card. The user can
// play LEGAL moves anywhere to create nested variations; replaying a main-line
// move just continues it. Nothing is persisted — reload resets exploration.
//
// Annotations come from the imported PGN's NAGs ($4/$2/$6) OR, when a game is
// unanalyzed, from a deep server-side Stockfish run triggered by the Analyze
// button (POST /api/master-games/:id/analyze) and cached in the DB for everyone.

// Colours mirror the ChessNexus GameReplay scheme.
const CLASS_META = {
  blunder:    { symbol: '??', color: 'var(--color-danger)', icon: '⁉️', label: tr('Blunder'), desc: tr('A blunder was played here — a serious error.') },
  mistake:    { symbol: '?',  color: 'var(--color-warning)', icon: '?',  label: tr('Mistake'), desc: tr('A mistake — this move loses ground.') },
  inaccuracy: { symbol: '?!', color: 'var(--color-warning)', icon: '?!', label: tr('Inaccuracy'), desc: tr('An inaccuracy — a slightly imprecise move.') }
};

export default function GameAnalysisModal({ gameId, onClose, initialPly = 0 }) {
  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [tree, setTree] = useState(null);
  const [currentId, setCurrentId] = useState(null); // null = start position

  // Lazy analysis state
  const [analyzed, setAnalyzed] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [analyzeError, setAnalyzeError] = useState(null);

  // Live in-browser engine toggle (top 3 lines for the current position).
  const [engineOn, setEngineOn] = useState(false);

  // Tools under the board: flip, and square evals (click a piece → every square
  // it can go to shows the eval; same saved setting as the other boards).
  const [orientation, setOrientation] = useState('white');
  const [squaresOn, setSquaresOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquares = () => setSquaresOn(prev => {
    const next = !prev;
    try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
    return next;
  });

  // Guard so the save effect doesn't fire before the tree is first built.
  const hydratedRef = useRef(false);

  // Load the game, build the base move tree, then overlay any saved exploration
  // for this game from localStorage (so refresh restores the user's variations).
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    hydratedRef.current = false;
    // A game opened before in this session comes from memory (services/mastersCache).
    cachedGet(`/api/master-games/${gameId}`)
      .then(data => ({ data }))
      .then(res => {
        if (!alive) return;
        const g = res.data.game;
        setGame(g);
        const base = buildTreeFromGame(g.moves || [], g.analysis || []);

        // Try to restore the user's saved tree for this game.
        let restoredTree = null;
        try {
          const raw = localStorage.getItem(lsKey(gameId));
          if (raw) restoredTree = rehydrateTree(JSON.parse(raw));
        } catch { restoredTree = null; }

        const activeTree = restoredTree || base;
        setTree(activeTree);
        setAnalyzed(!!g.analyzed);
        // Open at the requested ply (used by the opening-study explorer so the game
        // opens exactly where the user's studied line reached). Walk firstborn
        // children `initialPly` times from the root; fall back to start on mismatch.
        setCurrentId(nodeAtPly(activeTree, initialPly));
        hydratedRef.current = true;
      })
      .catch(() => alive && setError(tr('Could not load this game.')))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [gameId, initialPly]);

  // Persist the tree to localStorage whenever it changes from user interaction —
  // but only once the user has actually added a variation (keeps storage clean).
  useEffect(() => {
    if (!hydratedRef.current || !tree) return;
    try {
      if (hasVariations(tree)) {
        localStorage.setItem(lsKey(gameId), JSON.stringify(tree));
      } else {
        localStorage.removeItem(lsKey(gameId));
      }
    } catch { /* storage full / unavailable — ignore */ }
  }, [tree, gameId]);

  // ── Board interaction: play a legal move → create/continue a variation ──
  const handleDrop = useCallback((from, to, promotion) => {
    if (!tree) return false;
    const res = applyMove(tree, currentId || tree.rootId, { from, to, promotion: promotion || 'q' });
    if (!res) return false; // illegal — board rejects
    setTree(res.tree);
    setCurrentId(res.nodeId);
    return true;
  }, [tree, currentId]);

  // ── Analysis: run deep Stockfish on the SERVER, then cache to the DB ──
  // Quality no longer depends on the user's device. The server runs at most one
  // analysis at a time, so if it's busy with another game we briefly retry. The
  // progress bar is an estimate (the request is a single call, not streamed).
  const runAnalysis = useCallback(async () => {
    if (!game || analyzing) return;
    setAnalyzing(true); setAnalyzeError(null); setProgress(0);

    // Smoothly creep the progress bar while we wait on the server. Measured at
    // ~0.7s per ply (depth 16 + per-position cache). Caps at 95% until done.
    const moveCount = (game.moves || []).length || 40;
    const estMs = Math.max(8000, moveCount * 750);
    const startedAt = Date.now();
    const ticker = setInterval(() => {
      const frac = Math.min(0.95, (Date.now() - startedAt) / estMs);
      setProgress(frac);
    }, 300);

    const MAX_BUSY_RETRIES = 30; // ~30 * 4s = up to 2 min waiting for a free engine
    try {
      let analysis = null;
      for (let attempt = 0; attempt <= MAX_BUSY_RETRIES; attempt++) {
        try {
          // A full-game analysis runs Stockfish at depth 20 on EVERY ply — measured
          // at ~5s/ply, so a normal 80–100 ply game takes 6–8 MINUTES. The shared
          // axios client has a 30s timeout, which aborted this every time and
          // surfaced as "Analysis failed" no matter how healthy the engine was.
          const res = await api.post(
            `/api/master-games/${gameId}/analyze`,
            { depth: 20 },
            { timeout: 15 * 60 * 1000 }
          );
          analysis = res.data?.analysis || [];
          break;
        } catch (e) {
          // 429 = engine busy with another game → wait and retry.
          if (e?.response?.status === 429 && attempt < MAX_BUSY_RETRIES) {
            await new Promise(r => setTimeout(r, 4000));
            continue;
          }
          throw e;
        }
      }
      if (!analysis) throw new Error('busy');

      // Annotate the main line in place so the user's own variations are kept.
      setTree(prev => annotateMainLine(prev, analysis));
      setAnalyzed(true);
      setProgress(1);
    } catch (e) {
      // Report the ACTUAL failure so it isn't always "engine busy". A persistent
      // 500 (e.g. engine missing on the server) now reads differently from a real
      // 429 busy, and the server's `detail` is surfaced when present.
      const status = e?.response?.status;
      const detail = e?.response?.data?.detail;
      if (status === 429) {
        setAnalyzeError(tr('The analysis engine is busy right now. Please try again in a moment.'));
      } else if (status === 500) {
        setAnalyzeError(`Analysis failed on the server${detail ? ` (${detail})` : ''}. Please try again later.`);
      } else {
        setAnalyzeError(tr('Analysis failed. Please try again.'));
      }
    } finally {
      clearInterval(ticker);
      setAnalyzing(false);
    }
  }, [game, gameId, analyzing]);

  // ── Navigation ──
  const go = useCallback((id) => setCurrentId(id), []);
  const goStart = useCallback(() => setCurrentId(null), []);
  const goPrev = useCallback(() => tree && setCurrentId(prevNode(tree, currentId)), [tree, currentId]);
  const goNext = useCallback(() => {
    if (!tree) return;
    const nxt = currentId ? nextNode(tree, currentId) : firstNode(tree);
    if (nxt) setCurrentId(nxt);
  }, [tree, currentId]);
  const goEnd = useCallback(() => tree && setCurrentId(lastNode(tree, currentId || tree.rootId)), [tree, currentId]);

  // ── Auto-play: step forward through the main line on a timer ──
  const [playing, setPlaying] = useState(false);
  const togglePlay = useCallback(() => setPlaying(p => !p), []);
  useEffect(() => {
    if (!playing || !tree) return;
    const t = setInterval(() => {
      setCurrentId(cur => {
        const nxt = cur ? nextNode(tree, cur) : firstNode(tree);
        if (!nxt) { setPlaying(false); return cur; } // reached the end
        return nxt;
      });
    }, 900);
    return () => clearInterval(t);
  }, [playing, tree]);
  // Stop auto-play if the user navigates manually or the game changes.
  useEffect(() => { setPlaying(false); }, [gameId]);

  // Keyboard nav
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); goStart(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); goEnd(); }
      else if (e.key === 'Escape') { onClose(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, goStart, goEnd, onClose]);

  const fen = useMemo(() => (tree ? fenAt(tree, currentId) : ''), [tree, currentId]);
  const lastMove = useMemo(() => (tree ? lastMoveAt(tree, currentId) : null), [tree, currentId]);
  const activePath = useMemo(() => (tree && currentId ? new Set(pathToNode(tree, currentId)) : new Set()), [tree, currentId]);
  const { squareEvals, onSelectionChange } = useSquareEvals(fen, squaresOn);

  // Move counter for the footer (current ply / total main-line plies).
  const totalPlies = (game?.moves || []).length;
  const currentPly = currentId && tree ? pathToNode(tree, currentId).length : 0;

  // Phone: the 55/45 side-by-side split left a tiny board and a move column
  // three moves wide. Below 700px the viewer goes full screen and stacks:
  // header → full-width board → nav buttons → engine → moves.
  const [isPhone, setIsPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 700);
  useEffect(() => {
    const onResize = () => setIsPhone(window.innerWidth <= 700);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const P = (key) => (isPhone && stPhone[key] ? { ...st[key], ...stPhone[key] } : st[key]);

  // Board size.
  //  • Phone: the column's full width (measured).
  //  • Desktop: worked out from the SCREEN, then the popup wraps its content —
  //    board column exactly the board's width + a MOVES_W moves column — so
  //    there is no empty space beside the board. The board is as big as the
  //    screen height allows after the header, padding and the tools row.
  const MOVES_W = 420;
  const boardColRef = useRef(null);
  const [boardSize, setBoardSize] = useState(440);
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    if (!isPhone) {
      // Coordinates are drawn inside the board on desktop, so no label gutter.
      const HEAD = 33, PAD_V = 12, TOOLS = 38, GAP = 12, PAD_H = 24;
      const availH = vp.h * 0.98 - HEAD - PAD_V - TOOLS;
      const availW = vp.w * 0.98 - MOVES_W - GAP - PAD_H;
      setBoardSize(Math.max(260, Math.floor(Math.min(availH, availW, 900))));
      return undefined;
    }
    const el = boardColRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.floor(e.contentRect.width);
      if (w <= 0) return;
      // Phone: the whole width (labels are inside the board), 2px for rounding.
      setBoardSize(Math.max(200, w - 2));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [game, isPhone, vp]);
  // Desktop: the board column is exactly the board wide (labels inside it).
  const leftColW = isPhone ? undefined : { width: boardSize };
  const rightColW = isPhone ? undefined : { width: MOVES_W };

  // Keep the active move visible in the notation panel (like the Arena board).
  useEffect(() => {
    if (!currentId) return;
    const el = document.querySelector(`[data-nid="${currentId}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentId]);

  // Rendered into <body>: inside the page, the page's own stacking layer kept the
  // popup under the sidebar (and under the phone ☰) whatever its z-index.
  return createPortal(
    <div style={P('backdrop')} onClick={onClose}>
      <div style={P('modal')} onClick={e => e.stopPropagation()}>
        {(loading || error) && <button style={st.close} onClick={onClose} aria-label={tr("Close")}>×</button>}

        {loading && <div style={st.center}>{tr("Loading game…")}</div>}
        {error && <div style={st.center}>{error}</div>}

        {game && tree && (
          <>
            {/* ── TOP: shared header (players + opening + analyze), full width ── */}
            <GameHeader game={game} tree={tree} analyzed={analyzed} analyzing={analyzing} progress={progress} onAnalyze={runAnalysis} onClose={onClose} isPhone={isPhone} />

            <div style={P('body')}>
            {/* ── LEFT: board only (controls live in the right footer, like Arena) ── */}
            <div style={{ ...P('leftCol'), ...leftColW }} ref={boardColRef}>
              <div style={st.boardWrap}>
                <Chessboard
                  position={fen}
                  onDrop={handleDrop}
                  orientation={orientation}
                  boardWidth={boardSize}
                  lastMove={lastMove}
                  coordinatesInside
                  desktopHeightRatio={1}
                  coordinateScale={boardSize > 700 ? 0.38 : boardSize > 480 ? 0.48 : 0.7}
                  squareEvals={squaresOn ? squareEvals : undefined}
                  onSelectionChange={squaresOn ? onSelectionChange : undefined}
                />
              </div>
              {/* Tools right under the board */}
              <div className="mos-bar gam-tools">
                <button type="button" className="mos-chip mos-bar-chip" data-tone="accent" aria-pressed={squaresOn}
                  onClick={toggleSquares} title={tr("Click a piece to see the evaluation of every square it can go to")}>
                  🎯 <span className="mos-chip-l">{tr("Square evals")}</span><span className="mos-bar-s">{tr("Evals")}</span> {squaresOn ? tr('On') : tr('Off')}
                </button>
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn"
                  onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))} title={tr("Flip")} aria-label={tr("Flip")}>
                  ⇅ {tr("Flip")}
                </button>
                <FenCopyBar fen={fen} themed asButton className="mos-bar-btn" />
              </div>
            </div>

            {/* ── RIGHT: notation panel (scrolls) + footer nav bar ── */}
            <div style={{ ...P('right'), ...rightColW }}>
              {analyzeError && <div style={st.analyzeErr}>{analyzeError}</div>}

              {/* Live engine, OFF by default. This is the in-browser Stockfish
                  (WASM) — separate from the server-side "Analyze" button above,
                  which grades the whole game once. This one follows whatever
                  position the user is looking at and shows its top 3 lines, so
                  they can ask "what should have been played here?" at any point,
                  including inside their own variations. Costs the server nothing.
                  Off by default so the modal stays light until asked for. */}
              <EnginePanel
                fen={fen}
                enabled={engineOn}
                onToggle={() => setEngineOn(v => !v)}
                numLines={3}
              />

              <div style={P('notation')}>
                <Notation
                  tree={tree}
                  currentId={currentId}
                  activePath={activePath}
                  onGo={go}
                />
              </div>

              {/* Footer: navigation + move counter + play (Arena-style). */}
              <div style={P('footer')}>
                <button style={st.ctrl} onClick={goStart} title={tr("Start (↑)")}>⏮</button>
                <button style={st.ctrl} onClick={goPrev} title={tr("Previous (←)")}>◀</button>
                <div style={st.counter}>
                  <span style={st.counterCur}>{currentPly}</span>
                  <span style={st.counterSep}>/</span>
                  <span style={st.counterTot}>{totalPlies}</span>
                </div>
                <button style={st.playBtn} onClick={togglePlay} title={playing ? 'Pause' : 'Play'}>{playing ? '⏸' : '▶'}</button>
                <button style={st.ctrl} onClick={goEnd} title={tr("End (↓)")}>⏭</button>
              </div>
            </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

// ── Eval bar (white share of the bar = how good for white) ────────────────────
// ── Classification card (ChessNexus-style explanation bubble) ─────────────────
function ClassCard({ classification }) {
  const meta = CLASS_META[classification];
  if (!meta) return null;
  return (
    <div style={{ ...st.card, borderColor: meta.color, boxShadow: `inset 3px 0 0 ${meta.color}` }}>
      <span style={{ ...st.cardIcon, color: meta.color }}>{meta.icon}</span>
      <div>
        <span style={{ ...st.cardBadge, background: meta.color + '22', color: meta.color }}>{meta.label}</span>
        <div style={st.cardDesc}>{meta.desc}</div>
      </div>
    </div>
  );
}

// ── Per-game tally of blunders / mistakes / inaccuracies ──────────────────────
function ClassTally({ tree }) {
  let b = 0, m = 0, i = 0;
  Object.values(tree.nodes).forEach(n => {
    if (n.classification === 'blunder') b++;
    else if (n.classification === 'mistake') m++;
    else if (n.classification === 'inaccuracy') i++;
  });
  if (!b && !m && !i) return null;
  return (
    <div style={st.tally}>
      <span style={{ color: CLASS_META.blunder.color }}>?? {b}</span>
      <span style={{ color: CLASS_META.mistake.color }}>? {m}</span>
      <span style={{ color: CLASS_META.inaccuracy.color }}>?! {i}</span>
    </div>
  );
}

// Apply per-ply analysis onto the existing tree's MAIN LINE (firstborn chain),
// leaving any user-created variations untouched. Returns a new tree object.
function annotateMainLine(tree, analysis) {
  if (!tree) return tree;
  const nodes = { ...tree.nodes };
  let curId = nodes[tree.rootId].children[0];
  let ply = 0;
  while (curId) {
    const a = analysis[ply] || {};
    const n = nodes[curId];
    nodes[curId] = {
      ...n,
      classification: a.classification ?? null,
      eval: a.eval ?? null,
      mateIn: a.mateIn ?? null,
      bestMove: a.bestMove ?? null,
      bestLine: a.bestLine ?? null
    };
    curId = n.children[0];
    ply++;
  }
  return { ...tree, nodes };
}

// Node id after walking `ply` firstborn (main-line) steps from the root.
// ply 0 (or invalid) → null (the start position). If the game is shorter than the
// requested ply, stop at the last available node so the game still opens.
function nodeAtPly(tree, ply) {
  if (!tree || !ply || ply < 1) return null;
  let cur = tree.nodes[tree.rootId];
  let id = null;
  for (let i = 0; i < ply; i++) {
    const nextId = cur.children[0];
    if (!nextId) break;
    id = nextId;
    cur = tree.nodes[nextId];
  }
  return id;
}

// Stored "Last, First" → "First Last" for readability.
function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}

function GameHeader({ game, tree, analyzed, analyzing, progress, onAnalyze, onClose, isPhone }) {
  const r = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '*': '*' }[game.result] || game.result;
  const P = (key) => (isPhone && stPhone[key] ? { ...st[key], ...stPhone[key] } : st[key]);
  return (
    <div style={P('header')}>
      <button style={P('close')} onClick={onClose} aria-label={tr("Close")}>×</button>
      <div style={P('matchup')}>
        <span><strong>{displayName(game.white)}</strong>{game.whiteElo ? ` (${game.whiteElo})` : ''}</span>
        <span style={st.vs}>{r}</span>
        <span><strong>{displayName(game.black)}</strong>{game.blackElo ? ` (${game.blackElo})` : ''}</span>
      </div>
      {/* Analyze control → becomes the blunder/mistake/inaccuracy tally once analyzed. */}
      <div style={P('headerAnalyze')}>
        {analyzed
          ? <ClassTally tree={tree} />
          : analyzing
            ? <span style={st.analyzeLabel}>Analyzing… {Math.round(progress * 100)}%</span>
            : <button style={st.analyzeBtnSm} onClick={onAnalyze} title={tr("Find blunders, mistakes & inaccuracies")}>{tr("⚙ Analyze")}</button>}
      </div>
    </div>
  );
}

// ── Notation renderer ─────────────────────────────────────────────────────────
// Renders the main line inline; variations render as indented, parenthesized
// blocks recursively (nested variations supported).
function Notation({ tree, currentId, activePath, onGo }) {
  const root = tree.nodes[tree.rootId];

  // Render a line: emit each node, follow its FIRSTBORN child for the main
  // continuation, and render the node's OTHER children (children[1..]) as nested
  // sideline variations. Walking children (not parent siblings) keeps this a
  // strict tree traversal — no node is ever revisited, so no infinite recursion.
  const renderLine = (startNodeId, depth) => {
    const out = [];
    let cur = startNodeId;
    while (cur) {
      const node = tree.nodes[cur];
      if (!node) break;

      out.push(
        <MoveToken
          key={node.id}
          tree={tree}
          node={node}
          isCurrent={node.id === currentId}
          inActivePath={activePath.has(node.id)}
          onGo={onGo}
        />
      );

      // Sideline variations = this node's children beyond the firstborn.
      const variations = node.children.slice(1);
      variations.forEach(sid => {
        out.push(
          <div key={`var-${sid}`} style={{ ...st.variation, marginLeft: depth * 10 }}>
            ( {renderLine(sid, depth + 1)} )
          </div>
        );
      });

      cur = node.children[0] || null;
    }
    return out;
  };

  const first = root.children[0];
  if (!first) return <div style={st.empty}>{tr("No moves.")}</div>;
  return <div>{renderLine(first, 0)}</div>;
}

function MoveToken({ tree, node, isCurrent, onGo }) {
  // Move number: show "12." before white's move. Derive ply from path length.
  const ply = pathToNode(tree, node.id).length; // 1-based
  const isWhite = ply % 2 === 1;
  const moveNo = Math.ceil(ply / 2);
  const showNumber = isWhite;
  const meta = node.classification ? CLASS_META[node.classification] : null;

  // Colour the move text by its classification (ChessNexus-style). The current
  // move gets a solid cyan pill (matching the Arena board's active highlight).
  const baseColor = meta ? meta.color : C.text;
  const moveStyle = isCurrent
    ? { ...st.move, background: C.active, color: '#06141a', fontWeight: 700 }
    : { ...st.move, color: baseColor, fontWeight: meta ? 700 : 400 };

  return (
    <span style={st.moveTokenWrap}>
      {showNumber && <span style={st.moveNo}>{moveNo}.</span>}
      <span data-nid={node.id} style={moveStyle} onClick={() => onGo(node.id)} title={meta ? meta.label : ''}>
        {node.san}{meta && <span style={{ fontWeight: 800 }}>{meta.symbol}</span>}
      </span>
    </span>
  );
}

// ── Obsidian glass dark theme tokens (mirrors MasterGames page) ───────────────
const C = {
  glass: 'rgba(20, 24, 32, 0.92)',
  panel: 'var(--color-white-a04)',
  border: 'var(--color-white-a07)',
  borderStrong: 'var(--color-white-a13)',
  text: '#e7eaf0',
  textMut: '#8b93a7',
  textFaint: '#5d6577',
  accent: 'var(--color-accent-2)',
  active: 'var(--color-accent)'   // cyan active-move pill (matches the Arena board)
};

const st = {
  backdrop: { position: 'fixed', inset: 0, background: 'var(--color-black-a65)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 6 },
  // Desktop: exactly the screen's height, nothing scrolls but the move list —
  // so the nav row under the moves is always in view.
  // Desktop: wraps its content (board column + moves column), never taller
  // than the screen; only the move list scrolls, so the nav row stays in view.
  modal: { position: 'relative', display: 'flex', flexDirection: 'column', background: C.glass, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', border: `1px solid ${C.border}`, borderRadius: 'var(--radius-xl)', width: 'auto', maxWidth: '98vw', maxHeight: '98vh', overflow: 'hidden', boxShadow: '0 30px 80px var(--color-black-a65)', fontFamily: 'Poppins, sans-serif', color: C.text },
  close: { position: 'absolute', top: '50%', right: 14, transform: 'translateY(-50%)', border: 'none', background: 'transparent', fontSize: 26, lineHeight: 1, cursor: 'pointer', color: C.textMut, zIndex: 4 },
  center: { padding: 60, textAlign: 'center', color: C.textMut },
  body: { flex: '1 1 auto', minHeight: 0, display: 'flex', gap: 12, padding: '6px 12px 6px', alignItems: 'stretch' },

  // 55% board / 45% notation split (side by side; min-widths kept small so the
  // gap never forces a wrap to two rows).
  leftCol: { flex: '0 0 auto', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 },
  boardRow: { display: 'flex', gap: 8, alignItems: 'flex-start' },
  // The Chessboard reserves gutter space only on the sides that draw labels
  // (bottom+left), so there is no wasted top padding to pull up over.
  boardWrap: { width: '100%', display: 'flex', justifyContent: 'center' },

  right: { flex: '0 0 auto', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' },

  // Footer nav bar (Arena-style): round buttons + a current/total move counter + play.
  footer: { flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 6, paddingTop: 6, borderTop: `1px solid ${C.border}` },
  ctrl: { width: 32, height: 32, borderRadius: 'var(--radius-circle)', border: `1px solid ${C.borderStrong}`, background: C.panel, color: C.text, cursor: 'pointer', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 },
  playBtn: { width: 38, height: 38, borderRadius: 'var(--radius-circle)', border: `2px solid ${C.accent}`, background: 'var(--color-accent-2-a15)', color: 'var(--color-text)', cursor: 'pointer', fontSize: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 },
  counter: { display: 'flex', alignItems: 'baseline', gap: 4, minWidth: 56, justifyContent: 'center', fontVariantNumeric: 'tabular-nums' },
  counterCur: { fontSize: 15, fontWeight: 800, color: 'var(--color-text)' },
  counterSep: { color: C.textFaint },
  counterTot: { color: C.textMut, fontSize: 14 },

  // Full-width shared header on top: players row + opening below, centered.
  // Sticky so it never scrolls under the rounded modal top (fixes the clipping).
  header: { position: 'sticky', top: 0, zIndex: 3, flexShrink: 0, background: C.glass, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottom: `1px solid ${C.border}`, padding: '2px 44px', textAlign: 'center', minHeight: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  matchup: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, fontSize: 14, lineHeight: 1.2, color: 'var(--color-text)', flexWrap: 'wrap' },
  vs: { color: C.accent, fontWeight: 700 },
  headerMeta: { color: C.textMut, fontSize: 13, marginTop: 6 },
  headerAnalyze: { position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)' },

  // Small toolbar above the notation: tally / subtle analyze button / reset.
  toolbar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, minHeight: 30 },
  tally: { display: 'flex', gap: 14, fontSize: 13, fontWeight: 700 },
  analyzeBtnSm: { padding: '2px 10px', borderRadius: 'var(--radius-md)', border: `1px solid ${C.borderStrong}`, background: 'var(--color-accent-2-a15)', color: C.accent, fontWeight: 600, cursor: 'pointer', fontSize: 13 },
  analyzeInline: { flex: 1, display: 'flex', alignItems: 'center', gap: 8 },
  analyzeErr: { color: 'var(--color-danger)', fontSize: 12, marginBottom: 6 },
  analyzeLabel: { color: C.text, fontSize: 12, whiteSpace: 'nowrap' },
  progressTrack: { height: 8, background: 'var(--color-white-a07)', borderRadius: 'var(--radius-pill)', overflow: 'hidden' },
  progressFill: { height: '100%', background: C.accent, transition: 'width 200ms ease' },

  notation: { flex: '1 1 0', height: 0, minHeight: 120, overflowY: 'auto', lineHeight: 1.9, fontSize: 14, color: C.text, background: 'var(--color-black-a20)', border: `1px solid ${C.border}`, borderRadius: 'var(--radius-lg)', padding: '12px 14px' },
  hint: { color: C.textFaint, fontSize: 11, marginTop: 10, paddingTop: 8 },
  resetBtn: { flexShrink: 0, padding: '5px 10px', borderRadius: 'var(--radius-md)', border: `1px solid ${C.borderStrong}`, background: 'var(--color-white-a04)', color: C.textMut, cursor: 'pointer', fontSize: 11, whiteSpace: 'nowrap' },

  card: { display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 10, padding: '10px 12px', background: C.panel, border: '1px solid', borderRadius: 'var(--radius-md)' },
  cardIcon: { fontSize: 18, fontWeight: 800, lineHeight: 1.2 },
  cardBadge: { display: 'inline-block', fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-pill)', textTransform: 'uppercase', letterSpacing: 0.4 },
  cardDesc: { color: C.text, fontSize: 13, marginTop: 6, opacity: 0.9 },

  moveTokenWrap: { display: 'inline-flex', alignItems: 'center', marginRight: 6 },
  moveNo: { color: C.textFaint, marginRight: 4, fontVariantNumeric: 'tabular-nums' },
  move: { cursor: 'pointer', padding: '2px 6px', borderRadius: 'var(--radius-sm)' },
  variation: { display: 'block', color: C.textMut, fontSize: 13, margin: '2px 0', paddingLeft: 6, borderLeft: `2px solid ${C.border}` },
  empty: { color: C.textFaint, padding: 12 }
};

// Phone overrides (≤ 700px), merged over `st` by P(key).
const stPhone = {
  // Above the site's floating ☰ (z-index 1001), which used to sit on top of
  // the viewer and cover the Analyze button.
  backdrop: { padding: 0, zIndex: 1100, alignItems: 'stretch' },
  // Full screen: no rounded floating box with a scrollbar inside a scrollbar.
  modal: { display: 'block', width: '100vw', maxWidth: '100vw', height: '100dvh', minHeight: 0, maxHeight: '100dvh', borderRadius: 0, border: 'none', overflow: 'auto' },
  body: { flex: '0 0 auto', minHeight: 'auto', flexDirection: 'column', gap: 0, padding: '0 0 16px', alignItems: 'stretch' },
  leftCol: { flex: '0 0 auto', width: '100%', gap: 6 },
  right: { flex: '0 0 auto', width: '100%', minHeight: 'auto', padding: '0 12px', boxSizing: 'border-box' },
  // Nav buttons go FIRST in the right column, i.e. straight under the board,
  // so stepping through moves never needs a scroll.
  footer: { order: -1, marginTop: 8, marginBottom: 10, paddingTop: 0, paddingBottom: 10, borderTop: 'none', borderBottom: `1px solid ${C.border}`, gap: 14 },
  // Moves flow across the full width; height follows content up to a cap.
  notation: { flex: '0 0 auto', height: 'auto', maxHeight: '38vh', fontSize: 14, lineHeight: 2, padding: '8px 10px', marginTop: 10 },
  // Header: names left-aligned with room for ×; Analyze on its own line
  // instead of floating over the names.
  header: { borderRadius: 0, padding: '4px 44px 4px 12px', textAlign: 'left', display: 'block' },
  matchup: { justifyContent: 'flex-start', gap: 8, fontSize: 14 },
  headerAnalyze: { position: 'static', transform: 'none', marginTop: 3 },
  close: { right: 8 },
};
