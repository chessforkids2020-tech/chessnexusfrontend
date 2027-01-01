import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import Chessboard from '../Chessboard';
import FenCopyBar from '../FenCopyBar';
import useSquareEvals from '../../hooks/useSquareEvals';
import GameAnalysisModal from './GameAnalysisModal';
import EnginePanel from '../EnginePanel'; // self-contained (imports its own CSS)
import {
  buildTreeFromGame, applyMove, pathToNode,
  nextNode, prevNode, lastNode, fenAt, lastMoveAt
} from './moveTree';
import { t as tr } from '../../i18n/LanguageContext';
import { peekGet, cachedGet } from '../../services/mastersCache';
import '../../css/master-games.css';

// ── Opening Study card (Master Games home page) ───────────────────────────────
// A Lichess-study-style opening trainer that sits above the featured players.
//
//   LEFT card  : an interactive board. Play any legal move → the study tree grows;
//                replaying a move continues the line, a new move branches a variation.
//   RIGHT card : ⚙ Stockfish button → live 3-line PV (MultiPV) for the current
//                position; the move list (with variations) below it; forward/back
//                nav at the bottom; then a Masters DB / ChessNexus DB toggle whose
//                results — an opening explorer (next-move stats + matching games) —
//                render in this same right card with its own scroll. Clicking a
//                MASTERS game opens the analysis popup starting at the studied moves.
//
// Nothing is persisted: this all lives in component state, so leaving or reloading
// the page starts fresh (by design).

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const RESULT_LABEL = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '*': '*' };

export default function OpeningStudy({ barExtra = null }) {
  // Empty tree (start position only) — the user builds the whole thing.
  const [tree, setTree] = useState(() => buildTreeFromGame([], []));
  const [currentId, setCurrentId] = useState(null);        // null = start position
  const [orientation, setOrientation] = useState('white');

  // Stockfish panel — on/off only; the shared <EnginePanel> owns all engine logic
  // (identical behavior to the Quick Analyze board).
  const [engineOn, setEngineOn] = useState(false);

  // Explorer (DB) panel. Only the Masters DB is wired for now — the ChessNexus
  // (arena) source is hidden until there are enough arena games to be useful.
  // Open state lives in the URL (?db=1) so the app layout can hide the sidebar
  // while it is open (components/UserLayout.jsx) — the card takes its place.
  const [searchParams, setSearchParams] = useSearchParams();
  const dbOpen = searchParams.get('db') === '1';
  const setDbOpen = useCallback((next) => {
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      const open = typeof next === 'function' ? next(p.get('db') === '1') : next;
      if (open) p.set('db', '1'); else p.delete('db');
      return p;
    }, { replace: true });
  }, [setSearchParams]);
  const dbSource = 'masters';
  const [explorer, setExplorer] = useState(null);          // { total, moves:[...], games:[...] }
  const [exLoading, setExLoading] = useState(false);

  // Masters game popup (opens at the studied ply)
  const [openGame, setOpenGame] = useState(null);          // { id, initialPly }

  const fen = useMemo(() => fenAt(tree, currentId), [tree, currentId]);
  const lastMove = useMemo(() => lastMoveAt(tree, currentId), [tree, currentId]);
  const activePath = useMemo(
    () => (currentId ? new Set(pathToNode(tree, currentId)) : new Set()),
    [tree, currentId]
  );
  // The SAN moves from the start down to the current node = the "line" we explore.
  const linePrefix = useMemo(() => {
    if (!currentId) return [];
    return pathToNode(tree, currentId).map(id => tree.nodes[id].san);
  }, [tree, currentId]);
  const currentPly = linePrefix.length;

  // ── Board move → grow the study tree ──
  const handleDrop = useCallback((from, to, promotion) => {
    const res = applyMove(tree, currentId || tree.rootId, { from, to, promotion: promotion || 'q' });
    if (!res) return false;
    setTree(res.tree);
    setCurrentId(res.nodeId);
    return true;
  }, [tree, currentId]);

  // ── Navigation ──
  const goStart = useCallback(() => setCurrentId(null), []);
  const goPrev = useCallback(() => setCurrentId(prevNode(tree, currentId)), [tree, currentId]);
  const goNext = useCallback(() => {
    const nxt = currentId ? nextNode(tree, currentId) : (tree.nodes[tree.rootId].children[0] || null);
    if (nxt) setCurrentId(nxt);
  }, [tree, currentId]);
  const goEnd = useCallback(() => setCurrentId(lastNode(tree, currentId || tree.rootId)), [tree, currentId]);

  // Keyboard nav (only when not focused in an input).
  useEffect(() => {
    const onKey = (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext]);


  // ── Explorer: (re)load when opened or the current line changes ──
  useEffect(() => {
    if (!dbOpen) { setExplorer(null); return; }
    let alive = true;
    // A position seen before shows at once (services/mastersCache); the start
    // position — the slowest to compute — is also kept on the device.
    const params = { source: dbSource, moves: linePrefix.join(','), limit: 24 };
    const saved = peekGet('/api/master-games/explorer', params);
    if (saved) setExplorer(saved);
    setExLoading(!saved);
    cachedGet('/api/master-games/explorer', params, { persist: linePrefix.length === 0 })
      .then(data => { if (alive) setExplorer(data); })
      .catch(() => { if (alive) setExplorer({ total: 0, moves: [], games: [] }); })
      .finally(() => { if (alive) setExLoading(false); });
    return () => { alive = false; };
  }, [dbOpen, linePrefix]);

  // Play an explorer "next move" onto the board (SAN).
  const playSan = useCallback((san) => {
    const res = applyMove(tree, currentId || tree.rootId, san);
    if (!res) return;
    setTree(res.tree);
    setCurrentId(res.nodeId);
  }, [tree, currentId]);

  const resetStudy = useCallback(() => {
    setTree(buildTreeFromGame([], []));
    setCurrentId(null);
  }, []);

  // Board sizing — auto-fits the card width (measured below). There is no manual
  // drag-to-resize anywhere in the app any more.
  // Square evals: click a piece → every square it can go to shows the eval after
  // that move. Remembered under the same key as the study / analysis boards.
  const [squaresOn, setSquaresOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquares = () => setSquaresOn(prev => {
    const next = !prev;
    try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
    return next;
  });
  const { squareEvals, onSelectionChange } = useSquareEvals(fen, squaresOn);

  // Board sizing.
  //  • Phones / tablets: as wide as the screen (max 760).
  //  • Desktop: worked out from the row's width. The board column is exactly the
  //    board's width and the moves card takes the rest, so dragging the board
  //    bigger (the grip in its corner) narrows the moves card instead of sliding
  //    under it. Dragging stops when the moves card is at RIGHT_MIN, or when the
  //    board is as tall as the screen.
  const BOARD_RESERVE = 56;   // automatic size: the board + the tools row fit the screen
  const BOARD_TOP = 12;       // a dragged board may use the full screen height
  const RIGHT_MIN = 280;      // narrowest moves card while dragging
  const GAP = 12;             // gap between the cards (gap-3)
  const cardsRef = useRef(null);
  const boardColRef = useRef(null);
  const [rowW, setRowW] = useState(0);
  const [colW, setColW] = useState(0);
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [userSize, setUserSize] = useState(null);   // set by dragging the grip

  useEffect(() => {
    const measure = () => {
      setVp({ w: window.innerWidth, h: window.innerHeight });
      if (cardsRef.current) setRowW(Math.floor(cardsRef.current.clientWidth));
      if (boardColRef.current) setColW(Math.floor(boardColRef.current.clientWidth));
    };
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      if (cardsRef.current) ro.observe(cardsRef.current);
    }
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  const isDesktop = vp.w >= 1025;
  let boardSize;
  let maxDrag = 900;
  if (!isDesktop) {
    boardSize = Math.max(240, Math.min(colW || vp.w, 760));
  } else {
    const wide = vp.w >= 1600;
    const dbBeside = dbOpen && vp.w >= 1200;          // css: Masters DB card left of the board
    const dbW = dbBeside ? (wide ? 380 : 320) + GAP : 0;
    const avail = rowW - dbW - GAP;                    // board + moves card
    // Starting width of the moves card (it then takes whatever the board leaves).
    const rightDefault = dbOpen ? (wide ? 400 : 340) : (vp.w < 1280 ? 360 : 440);
    const autoSize = Math.min(avail - rightDefault, vp.h - BOARD_RESERVE);
    maxDrag = Math.max(280, Math.min(avail - RIGHT_MIN, vp.h - BOARD_TOP));
    boardSize = Math.max(240, userSize ? Math.min(userSize, maxDrag) : autoSize);
  }

  return (
    <section className="mos-wrap">
      <div className={`mos-cards${dbOpen ? ' has-db' : ''}`} ref={cardsRef}>
        {/* ── Masters DB: its own card LEFT of the board (under it on phones and
            tablets); the board and moves card make room for it. ── */}
        {dbOpen && (
          <aside className="mos-db" aria-label={tr("Masters DB")}>
            <div className="mos-db-in">
              <button type="button" className="mos-explorer-close" onClick={() => setDbOpen(false)} aria-label={tr("Close")}>×</button>
              {exLoading && <div className="mos-ex-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>}
              {!exLoading && explorer && (
                <Explorer
                  data={explorer}
                  source={dbSource}
                  onPlay={playSan}
                  onOpenGame={(id) => setOpenGame({ id, initialPly: currentPly })}
                />
              )}
            </div>
          </aside>
        )}

        {/* ── LEFT: the board (no card around it) + its tools underneath ── */}
        {/* Desktop: the column is exactly the board's width (worked out above). */}
        <div className="mos-board-col" ref={boardColRef} style={isDesktop ? { width: boardSize } : undefined}>
          <div className="mos-board-area">
            <Chessboard
              position={fen}
              onDrop={handleDrop}
              orientation={orientation}
              boardWidth={boardSize}
              lastMove={lastMove}
              coordinatesInside
              desktopHeightRatio={1}
              onResize={setUserSize}
              minBoardWidth={280}
              maxBoardWidth={maxDrag}
              coordinateScale={boardSize > 700 ? 0.38 : boardSize > 480 ? 0.48 : 0.7}
              squareEvals={squaresOn ? squareEvals : undefined}
              onSelectionChange={squaresOn ? onSelectionChange : undefined}
            />
          </div>
          <div className="mos-bar">
            <button type="button" className="mos-chip mos-bar-chip" data-tone="accent" aria-pressed={squaresOn}
              onClick={toggleSquares} title={tr("Click a piece to see the evaluation of every square it can go to")}>
              🎯 <span className="mos-chip-l">{tr("Square evals")}</span><span className="mos-bar-s">{tr("Evals")}</span> {squaresOn ? tr('On') : tr('Off')}
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn"
              onClick={() => setOrientation(o => (o === 'white' ? 'black' : 'white'))} title={tr("Flip")} aria-label={tr("Flip")}>
              ⇅<span className="mos-bar-l"> {tr("Flip")}</span>
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" onClick={resetStudy} title={tr("Reset")} aria-label={tr("Reset")}>
              ↺<span className="mos-bar-l"> {tr("Reset")}</span>
            </button>
            <FenCopyBar fen={fen} themed asButton className="mos-bar-btn mos-copy" />
            {barExtra}
          </div>
        </div>

        {/* ── RIGHT CARD: toolbar (Stockfish + Masters DB) + engine PV + notation + nav ── */}
        <div className="mos-right">
          <div className="mos-toolbar">
            <button type="button" className="mos-chip" data-tone="success" aria-pressed={engineOn}
              onClick={() => setEngineOn(v => !v)}>
              {tr("⚙ Stockfish")} {engineOn ? 'on' : 'off'}
            </button>
            <span className="mos-spacer" />
            {/* Masters DB toggle (ChessNexus/arena source hidden for now) */}
            <button type="button" className="mos-chip" data-tone="accent" aria-pressed={dbOpen}
              onClick={() => setDbOpen(v => !v)}>{tr("Masters DB")}</button>
          </div>

          {/* 3-line PV — shared engine panel (same as Quick Analyze) */}
          {engineOn && (
            <div className="mos-pv">
              <EnginePanel fen={fen} enabled={engineOn} numLines={3} />
            </div>
          )}

          {/* Notation (study move list with variations) */}
          <div className="mos-notation">
            <Notation tree={tree} currentId={currentId} activePath={activePath} onGo={setCurrentId} />
          </div>

          {/* Nav bar */}
          <div className="mos-nav">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goStart} title={tr("Start")} aria-label={tr("Start")}>⏮</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goPrev} title={tr("Back (←)")} aria-label={tr("Back (←)")}>◀</button>
            <span className="mos-ply">{currentPly}</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goNext} title={tr("Forward (→)")} aria-label={tr("Forward (→)")}>▶</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goEnd} title={tr("End")} aria-label={tr("End")}>⏭</button>
          </div>
        </div>
      </div>

      {openGame && (
        <GameAnalysisModal
          gameId={openGame.id}
          initialPly={openGame.initialPly}
          onClose={() => setOpenGame(null)}
        />
      )}
    </section>
  );
}

// ── Explorer sub-panel: next-move stats table + matching games list ───────────
// Also used by the repertoire builder (RepertoireTab.jsx).
export function Explorer({ data, source, onPlay, onOpenGame }) {
  const total = data.total || 0;
  const moves = data.moves || [];
  const games = data.games || [];
  const maxGames = Math.max(1, ...moves.map(m => m.games));

  return (
    <>
      <div className="mos-ex-head">
        {total.toLocaleString()} {source === 'arena' ? 'arena' : 'master'} {tr("game")}{total === 1 ? '' : 's'} {tr("reached this position")}
      </div>

      {/* Next-move distribution */}
      {moves.length > 0 && (
        <div className="mos-ex-moves">
          {moves.map(m => {
            const g = m.games || 1;
            const wPct = Math.round((m.white / g) * 100);
            const dPct = Math.round((m.draw / g) * 100);
            const bPct = 100 - wPct - dPct;
            return (
              <button key={m.san} type="button" className="mos-ex-move" onClick={() => onPlay(m.san)} title={tr("Play {san}", { san: m.san })}>
                <span className="mos-ex-san">{m.san}</span>
                <span className="mos-ex-count">
                  {/* Bar and W/D/L widths come from the data, so they stay inline. */}
                  <span className="mos-ex-bar"><span className="mos-ex-bar-fill" style={{ width: `${(m.games / maxGames) * 100}%` }} /></span>
                  {m.games.toLocaleString()}
                </span>
                <span className="mos-wdl">
                  <span className="mos-wdl-seg" data-side="white" style={{ width: `${wPct}%` }}>{wPct > 12 ? `${wPct}%` : ''}</span>
                  <span className="mos-wdl-seg" data-side="draw" style={{ width: `${dPct}%` }}>{dPct > 12 ? `${dPct}%` : ''}</span>
                  <span className="mos-wdl-seg" data-side="black" style={{ width: `${bPct}%` }}>{bPct > 12 ? `${bPct}%` : ''}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Matching games */}
      <div className="mos-games">
        {games.length === 0 && <div className="mos-ex-muted">{tr("No games at this position.")}</div>}
        {games.map(g => {
          const clickable = source === 'masters';
          return (
            <div
              key={g._id}
              className={`mos-game${clickable ? ' is-link' : ''}`}
              onClick={clickable ? () => onOpenGame(g._id) : undefined}
              title={clickable ? 'Open this game from the current position' : ''}
            >
              <div className="mos-game-players">
                <span>{displayName(g.white)}{g.whiteElo ? ` (${g.whiteElo})` : ''}</span>
                <span className="mos-game-res">{RESULT_LABEL[g.result] || g.result}</span>
                <span>{displayName(g.black)}{g.blackElo ? ` (${g.blackElo})` : ''}</span>
              </div>
              <div className="mos-game-meta">
                {[g.event, g.year].filter(Boolean).join(' · ')}
                {clickable && <span className="mos-game-open">›</span>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── Notation renderer (main line inline + nested variations) ──────────────────
function Notation({ tree, currentId, activePath, onGo }) {
  const root = tree.nodes[tree.rootId];
  const renderLine = (startNodeId, depth) => {
    const out = [];
    let cur = startNodeId;
    while (cur) {
      const node = tree.nodes[cur];
      if (!node) break;
      out.push(
        <MoveToken key={node.id} tree={tree} node={node}
          isCurrent={node.id === currentId} inActivePath={activePath.has(node.id)} onGo={onGo} />
      );
      const variations = node.children.slice(1);
      variations.forEach(sid => {
        out.push(
          <div key={`var-${sid}`} className="mos-variation" style={{ marginLeft: depth * 10 }}>
            ( {renderLine(sid, depth + 1)} )
          </div>
        );
      });
      cur = node.children[0] || null;
    }
    return out;
  };
  const first = root.children[0];
  if (!first) return <div className="mos-empty">{tr("Play a move on the board to begin your study line.")}</div>;
  return <div>{renderLine(first, 0)}</div>;
}

function MoveToken({ tree, node, isCurrent, onGo }) {
  const ply = pathToNode(tree, node.id).length;
  const isWhite = ply % 2 === 1;
  const moveNo = Math.ceil(ply / 2);
  return (
    <span className="mos-token">
      {isWhite && <span className="mos-move-no">{moveNo}.</span>}
      <span data-nid={node.id} className={`mos-move${isCurrent ? ' is-current' : ''}`} onClick={() => onGo(node.id)}>{node.san}</span>
    </span>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}
