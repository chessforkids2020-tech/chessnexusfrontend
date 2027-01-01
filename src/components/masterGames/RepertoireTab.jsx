// components/masterGames/RepertoireTab.jsx
//
// The Opening Repertoire Trainer (page: /repertoire). Three modes:
//   Build  — play a line on the board (master explorer beside it) and SAVE it.
//   Train  — spaced-repetition drill of your DUE lines (you play the moves).
//   Check  — scan your real games for "you left your prep" deviations.
// Premium-gated (mirrors Books / Endgame trainer): locked until free / unlocked /
// supporter / privileged. Reuses moveTree + Chessboard + the master explorer API.
//
// Styles: css/master-games.css — mrp- here, plus the Opening Study's mos- board,
// tools row and moves card, so both boards look and size the same.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import api from '../../api';
import Chessboard from '../Chessboard';
import EnginePanel from '../EnginePanel';
import FenCopyBar from '../FenCopyBar';
import useSquareEvals from '../../hooks/useSquareEvals';
import GameAnalysisModal from './GameAnalysisModal';
import { Explorer } from './OpeningStudy';
import { peekGet, cachedGet } from '../../services/mastersCache';
import { buildTreeFromGame, applyMove, pathToNode, fenAt, lastMoveAt, nextNode, prevNode, lastNode, rehydrateTree, hasVariations } from './moveTree';
import { t as tr } from '../../i18n/LanguageContext';
import MoveList from './TreeMoveList';
import '../../css/master-games.css';

// localStorage key for the in-progress (unsaved) build, so a reload doesn't lose it.
const DRAFT_KEY = 'repertoireBuildDraft';
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.tree) return null;
    return { tree: rehydrateTree(d.tree), currentId: d.currentId || null, side: d.side === 'black' ? 'black' : 'white', name: d.name || '' };
  } catch { return null; }
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ── Board sizing (same rules as the Opening Study) ───────────────────────────
// Phones / tablets: as wide as the column (max 760). Desktop: worked out from
// the row's width — the board column is exactly the board's width and the right
// card takes the rest, so dragging the board bigger (grip in its corner) narrows
// the card instead of sliding under it. The board never gets taller than the
// screen below the row's top edge.
const GAP = 12;
const RIGHT_MIN = 280;
function useBoardFit({ below = 56, dbOpen = false } = {}) {
  const cardsRef = useRef(null);
  const colRef = useRef(null);
  const [m, setM] = useState({ rowW: 0, colW: 0, top: 0, w: window.innerWidth, h: window.innerHeight });
  const [userSize, setUserSize] = useState(null);

  useEffect(() => {
    const measure = () => {
      const row = cardsRef.current;
      setM({
        rowW: row ? Math.floor(row.clientWidth) : 0,
        colW: colRef.current ? Math.floor(colRef.current.clientWidth) : 0,
        // How far down the page the cards start (header, notes) — at most 220px.
        top: row ? Math.min(220, Math.max(0, Math.round(row.getBoundingClientRect().top + window.scrollY))) : 0,
        w: window.innerWidth, h: window.innerHeight,
      });
    };
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      if (cardsRef.current) ro.observe(cardsRef.current);
    }
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
    };
  }, []);

  const isDesktop = m.w >= 1025;
  let boardSize; let maxDrag = 900;
  if (!isDesktop) {
    boardSize = Math.max(240, Math.min(m.colW || m.w, 760));
  } else {
    // Masters DB open: its card sits left of the board (≥1200px; under it below).
    const wide = m.w >= 1600;
    const dbW = dbOpen && m.w >= 1200 ? (wide ? 380 : 320) + GAP : 0;
    const avail = m.rowW - dbW - GAP;
    const rightDefault = dbOpen ? (wide ? 400 : 340) : (m.w < 1280 ? 340 : 400);
    const autoSize = Math.min(avail - rightDefault, m.h - m.top - below, 900);
    maxDrag = Math.max(280, Math.min(avail - RIGHT_MIN, m.h - 12, 900));
    boardSize = Math.max(240, userSize ? Math.min(userSize, maxDrag) : autoSize);
  }
  return { cardsRef, colRef, boardSize, maxDrag, isDesktop, setUserSize };
}
const coordScale = (size) => (size > 700 ? 0.38 : size > 480 ? 0.48 : 0.7);

// ── Page body: header with the mode switch, then the mode ────────────────────
const MODES = [['build', '➕', 'Build'], ['train', '🎯', 'Train'], ['check', '🔍', 'Check my games']];

export default function RepertoireTab() {
  const [access, setAccess] = useState(null); // { locked, xpPrice, walletXp, freeAccess }
  const [mode, setModeState] = useState('build');   // build | train | check
  // Leaving Build (Train / Check) closes the Masters DB (?db=1), so the sidebar comes back.
  const [, setSearchParams] = useSearchParams();
  const setMode = (m) => {
    setModeState(m);
    if (m !== 'build') {
      setSearchParams(prev => { const p = new URLSearchParams(prev); p.delete('db'); return p; }, { replace: true });
    }
  };
  const [err, setErr] = useState('');

  const loadAccess = useCallback(async () => {
    try { const r = await api.get('/api/opening-repertoire/access'); setAccess(r.data); }
    catch { setAccess({ locked: true, xpPrice: 0, walletXp: 0 }); }
  }, []);
  useEffect(() => { loadAccess(); }, [loadAccess]);

  const unlock = async () => {
    setErr('');
    try { await api.post('/api/opening-repertoire/unlock'); await loadAccess(); }
    catch (e) { setErr(e.response?.data?.message || tr('Could not unlock.')); }
  };

  const head = (
    <header className="mgb-head mrp-head">
      <Link to="/master-games" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon mgb-back"
        aria-label={tr("Master Games")} title={tr("Master Games")}>←</Link>
      <h1 className="ui-page-title mgb-title"><span className="mgi-star" aria-hidden="true">⭐</span> {tr("Opening Repertoire")}</h1>
      {access && !access.locked && (
        <div className="mgp-seg mrp-modes" role="group" aria-label={tr("Mode")}>
          {MODES.map(([m, icon, label]) => (
            <button key={m} type="button" className="mgp-seg-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
              <span aria-hidden="true">{icon}</span> <span className="mrp-mode-l">{tr(label)}</span>
            </button>
          ))}
        </div>
      )}
    </header>
  );

  if (!access) {
    return <>{head}<div className="mrp-loading"><span className="ui-spinner" /> {tr("Loading…")}</div></>;
  }

  if (access.locked) {
    const short = (access.walletXp || 0) < (access.xpPrice || 0);
    return (
      <>
        {head}
        <section className="ui-card mrp-locked">
          <div className="mrp-locked-icon" aria-hidden="true">⭐</div>
          <h2 className="mrp-locked-title">{tr("Opening Repertoire Trainer")}</h2>
          <p className="mrp-locked-text">
            {tr("Build your own opening lines, get drilled on them with spaced repetition, and see exactly where you left your prep in real games.")}
          </p>
          <ul className="mrp-perks">
            <li>➕ {tr("Build lines with sidelines and notes")}</li>
            <li>🎯 {tr("Train them with spaced repetition")}</li>
            <li>🔍 {tr("Find where you left your prep")}</li>
          </ul>
          <div className="mrp-wallet">
            {tr("Unlock for")} <strong>{access.xpPrice} {tr("XP")}</strong> · {tr("you have")} <strong>{access.walletXp} {tr("XP")}</strong>
          </div>
          <button type="button" className="ui-btn ui-btn-primary mrp-unlock" disabled={short} onClick={unlock}>
            🔓 {tr("Unlock")} ({access.xpPrice} {tr("XP")})
          </button>
          {err && <div className="mrp-err">{err}</div>}
          <div className="mrp-locked-foot">{tr("Supporters and coaches have free access.")}</div>
        </section>
      </>
    );
  }

  return (
    <>
      {head}
      {access.coach && !access.coach.subscribed && access.coach.free && (
        <div className="mrp-note" data-tone="warning">
          🎁 <strong>{tr("Coach free trial")}</strong> {tr("— the Repertoire Trainer is free for you for")}{' '}
          <strong>{access.coach.daysLeft} {tr("more day")}{access.coach.daysLeft === 1 ? '' : 's'}</strong>.{' '}
          {tr("After that, unlocking and saving lines costs XP — or")}{' '}
          <Link to="/coach/subscription" className="mrp-note-link">{tr("subscribe")}</Link>{' '}
          {tr("to keep it free.")}
        </div>
      )}
      {mode === 'build' && <BuildMode access={access} onWalletChange={loadAccess} />}
      {mode === 'train' && <TrainMode onBuild={() => setMode('build')} />}
      {mode === 'check' && <CheckMode />}
    </>
  );
}

// ── BUILD ─────────────────────────────────────────────────────────────────────
function BuildMode({ access, onWalletChange }) {
  // Per-save XP cost (admin-set). 0 or free-saves group → saving is free.
  const savePrice = access?.freeSaves ? 0 : (access?.saveLinePrice || 0);
  // Restore any in-progress build from localStorage (survives reload).
  const draft = useRef(loadDraft()).current;
  const [side, setSide] = useState(draft?.side || 'white');
  const [tree, setTree] = useState(() => draft?.tree || buildTreeFromGame([], []));
  const [currentId, setCurrentId] = useState(draft?.currentId ?? null);
  const [explorer, setExplorer] = useState(null);
  const [name, setName] = useState(draft?.name || '');
  const [lines, setLines] = useState(null);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [engineOn, setEngineOn] = useState(false);
  const [engineLines, setEngineLines] = useState(3); // MultiPV count (user-chosen)
  // Masters DB: open state lives in the URL (?db=1) so the app layout hides the
  // sidebar while it's open (components/UserLayout.jsx) — the card takes its place.
  const [searchParams, setSearchParams] = useSearchParams();
  const dbOn = searchParams.get('db') === '1';
  const setDbOn = useCallback((next) => {
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      const open = typeof next === 'function' ? next(p.get('db') === '1') : next;
      if (open) p.set('db', '1'); else p.delete('db');
      return p;
    }, { replace: true });
  }, [setSearchParams]);
  const [exLoading, setExLoading] = useState(false);
  const [openGame, setOpenGame] = useState(null); // { id, initialPly }

  const { cardsRef, colRef, boardSize, maxDrag, isDesktop, setUserSize } = useBoardFit({ dbOpen: dbOn });

  // Browser fullscreen (whole tab). requestFullscreen on the wrapper element.
  const wrapRef = useRef(null);
  const [isFull, setIsFull] = useState(false);
  const toggleFullscreen = () => {
    const el = wrapRef.current;
    if (!document.fullscreenElement) el?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    const onFs = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Resolve the board FEN + last move by REPLAYING the path from root — works for
  // main line AND sidelines regardless of any stored-fen quirks.
  const { fen, lastMove } = useMemo(() => {
    const startFen = tree.nodes[tree.rootId]?.fen || START_FEN;
    if (!currentId) return { fen: startFen, lastMove: null };
    const ids = pathToNode(tree, currentId);
    try {
      const c = new Chess(startFen);
      let last = null;
      for (const id of ids) {
        const mv = c.move(tree.nodes[id].san, { sloppy: true });
        if (mv) last = { from: mv.from, to: mv.to };
      }
      return { fen: c.fen(), lastMove: last };
    } catch {
      return { fen: fenAt(tree, currentId), lastMove: lastMoveAt(tree, currentId) };
    }
  }, [tree, currentId]);
  const currentNode = currentId ? tree.nodes[currentId] : null;

  // Square evals: click a piece → every square it can go to shows the eval after
  // that move. Same remembered setting as the Opening Study / analysis boards.
  const [squaresOn, setSquaresOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquares = () => setSquaresOn(prev => {
    const next = !prev;
    try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
    return next;
  });
  const { squareEvals, onSelectionChange } = useSquareEvals(fen, squaresOn);
  const hasMoves = (tree.nodes[tree.rootId]?.children || []).length > 0;
  // SAN prefix to the current node (for the master explorer + draft key).
  const sans = useMemo(() => (currentId ? pathToNode(tree, currentId).map(id => tree.nodes[id].san) : []), [tree, currentId]);
  const ply = sans.length;

  const goStart = () => setCurrentId(null);
  const goPrev = () => setCurrentId(id => prevNode(tree, id));
  const goNext = () => setCurrentId(id => nextNode(tree, id));
  const goEnd = () => setCurrentId(lastNode(tree, null));

  // Arrow-key navigation through the line (← back, → forward, ↑ start, ↓ end).
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'ArrowLeft') { setCurrentId(id => prevNode(tree, id)); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setCurrentId(id => nextNode(tree, id)); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { setCurrentId(null); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { setCurrentId(lastNode(tree, null)); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tree]);

  // Write/clear the comment on the CURRENT node (comments live on the tree node).
  const setNodeComment = (text) => {
    if (!currentId) return;
    setTree(t => ({ ...t, nodes: { ...t.nodes, [currentId]: { ...t.nodes[currentId], comment: text || null } } }));
  };

  const loadLines = useCallback(async () => {
    try { const r = await api.get('/api/opening-repertoire/lines'); setLines(r.data.lines || []); } catch { setLines(l => l || []); }
  }, []);
  useEffect(() => { loadLines(); }, [loadLines]);

  // Master explorer for the current line prefix — only when the DB toggle is on.
  const sansKey = sans.join(',');
  useEffect(() => {
    if (!dbOn) { setExplorer(null); return; }
    let alive = true;
    // A position seen before shows at once (services/mastersCache).
    const params = { source: 'masters', moves: sansKey, limit: 24 };
    const saved = peekGet('/api/master-games/explorer', params);
    setExplorer(saved || null);
    setExLoading(!saved);
    cachedGet('/api/master-games/explorer', params, { persist: !sansKey })
      .then(data => { if (alive) setExplorer(data); })
      .catch(() => { if (alive) setExplorer({ total: 0, moves: [], games: [] }); })
      .finally(() => { if (alive) setExLoading(false); });
    return () => { alive = false; };
  }, [sansKey, dbOn]);

  // Auto-save the in-progress build (whole tree) to localStorage so a reload keeps it.
  useEffect(() => {
    try {
      if (!hasMoves) { localStorage.removeItem(DRAFT_KEY); return; }
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ tree, currentId, side, name }));
    } catch { /* storage full/unavailable — ignore */ }
  }, [tree, currentId, side, name, hasMoves]);

  const onDrop = useCallback((from, to, promotion) => {
    if (!from || !to) return false;
    // Play from the CURRENT node → reuses the next move or creates a real sideline.
    const res = applyMove(tree, currentId || tree.rootId, { from, to, promotion: promotion || 'q' });
    if (!res) return false;
    setTree(res.tree); setCurrentId(res.nodeId); return true;
  }, [tree, currentId]);

  const reset = () => {
    setTree(buildTreeFromGame([], [])); setCurrentId(null); setMsg(null);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
  };

  // Load a saved entry. Prefer the full tree; fall back to a linear tree from sans.
  const loadLine = (l) => {
    setSide(l.side);
    if (l.tree && l.tree.nodes && l.tree.rootId) {
      const t = rehydrateTree(l.tree);
      let nodeId = t.rootId;
      while (t.nodes[nodeId]?.children?.length) nodeId = t.nodes[nodeId].children[0];
      setTree(t); setCurrentId(nodeId === t.rootId ? null : nodeId);
    } else {
      let t = buildTreeFromGame([], []);
      let nodeId = t.rootId;
      (l.sans || []).forEach((san, i) => {
        const res = applyMove(t, nodeId, san);
        if (!res) return;
        t = res.tree; nodeId = res.nodeId;
        const c = (l.comments || [])[i];
        if (c) t = { ...t, nodes: { ...t.nodes, [nodeId]: { ...t.nodes[nodeId], comment: c } } };
      });
      setTree(t); setCurrentId(nodeId === t.rootId ? null : nodeId);
    }
    setName(l.name || '');
    setMsg({ ok: true, text: tr("Loaded \"{v0}\" — extend it and Save to update, or Reset.", { v0: l.name || l.openingName || 'line' }) });
    wrapRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const save = async () => {
    if (!hasMoves) { setMsg({ ok: false, text: tr('Play some moves first.') }); return; }
    if (savePrice > 0 && (access?.walletXp || 0) < savePrice) {
      setMsg({ ok: false, text: tr("Saving a line costs {savePrice} XP — you have {v1}.", { savePrice: savePrice, v1: access?.walletXp || 0 }) });
      return;
    }
    try {
      const r = await api.post('/api/opening-repertoire/lines', { side, name: name.trim(), tree });
      const charged = r.data?.xpCharged || 0;
      setName(''); reset(); loadLines();
      setMsg({ ok: true, text: charged > 0 ? tr("✓ Saved · −{charged} XP.", { charged: charged }) : tr('✓ Saved to your repertoire.') });
      if (charged > 0) onWalletChange?.(); // refresh wallet balance shown in the header
    } catch (e) { setMsg({ ok: false, text: e.response?.data?.message || tr('Could not save.') }); }
  };

  const del = async (l) => {
    if (!window.confirm(tr("Delete \"{v0}\" from your repertoire?", { v0: l.name || l.openingName || tr('Line') }))) return;
    try { await api.delete(`/api/opening-repertoire/lines/${l._id}`); loadLines(); } catch { /* */ }
  };

  const playSan = (san) => {
    try {
      const mv = new Chess(fen).move(san, { sloppy: true });
      if (mv) onDrop(mv.from, mv.to, mv.promotion);
    } catch { /* */ }
  };


  return (
    <div ref={wrapRef} className={`mos-wrap mrp-build${isFull ? ' is-full' : ''}`}>
      <div className={`mos-cards${dbOn ? ' has-db' : ''}`} ref={cardsRef}>
        {/* ── Masters DB: its own card LEFT of the board, the sidebar hidden
            (under the board on phones, tablets and small desktops) ── */}
        {dbOn && (
          <aside className="mos-db" aria-label={tr("Masters DB")}>
            <div className="mos-db-in">
              <button type="button" className="mos-explorer-close" onClick={() => setDbOn(false)} aria-label={tr("Close")}>×</button>
              {exLoading && <div className="mos-ex-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>}
              {!exLoading && explorer && (
                <Explorer data={explorer} source="masters" onPlay={playSan}
                  onOpenGame={(id) => setOpenGame({ id, initialPly: ply })} />
              )}
            </div>
          </aside>
        )}

        {/* ── LEFT: the board + its tools underneath ── */}
        {/* Desktop: the column is exactly the board's width (data-driven, inline). */}
        <div className="mos-board-col" ref={colRef} style={isDesktop ? { width: boardSize } : undefined}>
          <div className="mos-board-area">
            <Chessboard
              position={fen}
              boardWidth={boardSize}
              orientation={side}
              draggable
              onDrop={onDrop}
              lastMove={lastMove}
              coordinatesInside
              desktopHeightRatio={1}
              onResize={setUserSize}
              minBoardWidth={280}
              maxBoardWidth={maxDrag}
              coordinateScale={coordScale(boardSize)}
              squareEvals={squaresOn ? squareEvals : undefined}
              onSelectionChange={squaresOn ? onSelectionChange : undefined}
            />
          </div>
          <div className="mos-bar">
            <div className="mgp-seg mrp-side" role="group" aria-label={tr("Repertoire for")}>
              <button type="button" className="mgp-seg-btn" aria-pressed={side === 'white'} onClick={() => setSide('white')}>
                ♔ <span className="mrp-side-l">{tr("White")}</span>
              </button>
              <button type="button" className="mgp-seg-btn" aria-pressed={side === 'black'} onClick={() => setSide('black')}>
                ♚ <span className="mrp-side-l">{tr("Black")}</span>
              </button>
            </div>
            <button type="button" className="mos-chip mos-bar-chip" data-tone="accent" aria-pressed={squaresOn}
              onClick={toggleSquares} title={tr("Click a piece to see the evaluation of every square it can go to")}>
              🎯 <span className="mos-chip-l">{tr("Square evals")}</span><span className="mos-bar-s">{tr("Evals")}</span> {squaresOn ? tr('On') : tr('Off')}
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" onClick={reset} title={tr("Reset")} aria-label={tr("Reset")}>
              ↺<span className="mos-bar-l"> {tr("Reset")}</span>
            </button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn mrp-full" onClick={toggleFullscreen}
              title={isFull ? tr('Exit fullscreen') : tr('Fullscreen')} aria-label={isFull ? tr('Exit fullscreen') : tr('Fullscreen')}>
              {isFull ? '✕' : '⛶'}<span className="mos-bar-l"> {isFull ? tr('Exit') : tr('Full')}</span>
            </button>
            <FenCopyBar fen={fen} themed asButton className="mos-bar-btn mos-copy" />
          </div>
        </div>

        {/* ── RIGHT CARD: toolbar, engine lines, masters moves, the line, comment, save ── */}
        <div className="mos-right mrp-right">
          <div className="mos-toolbar">
            <button type="button" className="mos-chip" data-tone="success" aria-pressed={engineOn} onClick={() => setEngineOn(v => !v)}>
              {tr("⚙ Stockfish")} {engineOn ? tr('On') : tr('Off')}
            </button>
            {engineOn && (
              <select className="ui-select mrp-pv-count" value={engineLines} onChange={(e) => setEngineLines(Number(e.target.value))}
                aria-label={tr("Engine lines")} title={tr("Engine lines")}>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} {n === 1 ? tr('line') : tr('lines')}</option>)}
              </select>
            )}
            <span className="mos-spacer" />
            <button type="button" className="mos-chip" data-tone="accent" aria-pressed={dbOn} onClick={() => setDbOn(v => !v)}>
              📚 {tr("Masters DB")}
            </button>
          </div>

          {engineOn && (
            <div className="mos-pv">
              <EnginePanel fen={fen} enabled={engineOn} numLines={engineLines} />
            </div>
          )}

          {/* The line being built (scrolls inside the card) */}
          <div className="mrp-notation">
            <MoveList tree={tree} activeId={currentId} onGo={setCurrentId} />
            {hasMoves && (
              <div className="mrp-hint">
                {tr("Click a move to go there. To add a")} <strong>{tr("sideline")}</strong>{tr(": click the move to branch from, then play the alternative on the board.")}
              </div>
            )}
          </div>

          <div className="mos-nav">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goStart} title={tr("Start")} aria-label={tr("Start")}>⏮</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goPrev} title={tr("Back (←)")} aria-label={tr("Back (←)")}>◀</button>
            <span className="mos-ply">{ply}</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goNext} title={tr("Forward (→)")} aria-label={tr("Forward (→)")}>▶</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={goEnd} title={tr("End")} aria-label={tr("End")}>⏭</button>
          </div>

          {/* Note on the current move */}
          {currentNode && currentNode.san && (
            <label className="mrp-comment">
              <span className="mrp-comment-l">💬 {tr("Note on")} <strong>{currentNode.san}</strong></span>
              <textarea className="ui-input mrp-comment-in" rows={2} maxLength={400}
                placeholder={tr("e.g. Spanish Exchange starts here…")}
                value={currentNode.comment || ''} onChange={(e) => setNodeComment(e.target.value)} />
            </label>
          )}

          {/* Save */}
          <div className="mrp-save">
            <input className="ui-input mrp-name" placeholder={tr("Line name (optional)")} aria-label={tr("Line name (optional)")}
              value={name} onChange={e => setName(e.target.value)} />
            <button type="button" className="ui-btn ui-btn-primary mrp-save-btn" onClick={save} disabled={!hasMoves}
              title={savePrice > 0 ? tr("Costs {savePrice} XP per save", { savePrice: savePrice }) : undefined}>
              💾 {savePrice > 0 ? tr("Save line ({savePrice} XP)", { savePrice: savePrice }) : tr('Save line')}
            </button>
          </div>
          {msg && <div className="mrp-msg" data-tone={msg.ok ? 'success' : 'danger'} role="status">{msg.text}</div>}
        </div>
      </div>

      {openGame && (
        <GameAnalysisModal gameId={openGame.id} initialPly={openGame.initialPly} onClose={() => setOpenGame(null)} />
      )}

      {/* ── Your saved repertoire ── */}
      <section className="mrp-lines" aria-label={tr("Your Repertoire")}>
        <div className="mrp-lines-head">
          <h2 className="mrp-h">{tr("Your Repertoire")}</h2>
          {lines && lines.length > 0 && <span className="mrp-pill">{lines.length}</span>}
        </div>
        {lines === null ? (
          <div className="mos-ex-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>
        ) : lines.length === 0 ? (
          <div className="ui-card ui-empty mrp-lines-empty">
            <div className="ui-empty-icon" aria-hidden="true">📖</div>
            <div className="ui-empty-title">{tr("No lines saved yet. Build a line above and hit “Save line”.")}</div>
          </div>
        ) : (
          <div className="mrp-grid">
            {lines.map(l => {
              const due = l.dueAt && new Date(l.dueAt) <= new Date();
              return (
                <article key={l._id} className="mrp-line" data-side={l.side}>
                  <div className="mrp-line-top">
                    <span className="mrp-line-side" aria-label={l.side === 'white' ? tr('White') : tr('Black')}>{l.side === 'white' ? '♔' : '♚'}</span>
                    <div className="mrp-line-text">
                      <div className="mrp-line-name">{l.name || l.openingName || tr('Line')}</div>
                      <div className="mrp-line-meta">
                        {l.ecoCode ? `${l.ecoCode} · ` : ''}{tr("{v0} moves", { v0: (l.sans || []).length })}
                        {l.tree && hasVariations(l.tree) ? ' · ⑂' : ''}{(l.comments || []).some(Boolean) ? ' · 💬' : ''}
                      </div>
                    </div>
                    {due && <span className="mrp-due">{tr("Due")}</span>}
                  </div>
                  <div className="mrp-chips">
                    {(l.sans || []).slice(0, 8).map((s, i) => <span key={i} className="mrp-chip">{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s}</span>)}
                    {(l.sans || []).length > 8 && <span className="mrp-chip is-more">+{l.sans.length - 8}</span>}
                  </div>
                  <div className="mrp-line-actions">
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm mrp-load" onClick={() => loadLine(l)}>▷ {tr("Load")}</button>
                    <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon mrp-del" onClick={() => del(l)}
                      title={tr("Delete")} aria-label={tr("Delete")}><TrashIcon /></button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg className="mrp-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}


// ── TRAIN (SRS) ─────────────────────────────────────────────────────────────
function TrainMode({ onBuild }) {
  const [due, setDue] = useState(null);      // array of lines
  const [idx, setIdx] = useState(0);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    try { const r = await api.get('/api/opening-repertoire/due'); setDue(r.data.due || []); setTotal(r.data.total || 0); setIdx(0); }
    catch { setDue([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (due === null) return <div className="mrp-loading"><span className="ui-spinner" /> {tr("Loading…")}</div>;
  if (due.length === 0) {
    return (
      <div className="ui-card ui-empty mrp-empty">
        <div className="ui-empty-icon" aria-hidden="true">🎉</div>
        <div className="ui-empty-title">{tr("Nothing due right now.")}</div>
        <p className="mrp-empty-text">
          {total > 0 ? tr("You have {total} line(s) scheduled — come back when they're due.", { total: total }) : tr("Build some lines first.")}
        </p>
        {total === 0 && <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={onBuild}>➕ {tr("Build")}</button>}
      </div>
    );
  }
  if (idx >= due.length) {
    return (
      <div className="ui-card ui-empty mrp-empty">
        <div className="ui-empty-icon" aria-hidden="true">✓</div>
        <div className="ui-empty-title">{tr("✓ Review complete!")}</div>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={load}>↻ {tr("Reload")}</button>
      </div>
    );
  }

  const line = due[idx];
  return <DrillLine key={line._id} line={line} index={idx} count={due.length} onGraded={() => setIdx(i => i + 1)} />;
}

// Drill a single line: user plays each of THEIR moves; the app auto-plays the
// opponent replies from the stored line. Grade = clean (5) / hint used (2).
function DrillLine({ line, index, count, onGraded }) {
  const side = line.side;
  const [game] = useState(() => new Chess(line.startFen || START_FEN));
  const [fen, setFen] = useState(line.startFen || START_FEN);
  const [lastMove, setLastMove] = useState(null);
  const [ply, setPly] = useState(0);            // index into line.sans expected next
  const [wrong, setWrong] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const [hint, setHint] = useState(null);
  const [done, setDone] = useState(false);
  const [lastNote, setLastNote] = useState(null); // { san, text } comment to reveal

  const { cardsRef, colRef, boardSize, maxDrag, isDesktop, setUserSize } = useBoardFit({ below: 16 });

  const myMoveNow = () => ((side === 'white' && ply % 2 === 0) || (side === 'black' && ply % 2 === 1));

  const finish = useCallback(async () => {
    if (done) return;
    setDone(true);
    const grade = usedHint ? 2 : 5;
    try { await api.post(`/api/opening-repertoire/lines/${line._id}/review`, { grade }); } catch { /* */ }
  }, [done, usedHint, line._id]);

  // Auto-play opponent moves (the plies that aren't ours).
  useEffect(() => {
    if (done) return;
    if (ply >= line.sans.length) { finish(); return; }
    if (!myMoveNow()) {
      const t = setTimeout(() => {
        const san = line.sans[ply];
        try {
          const mv = game.move(san, { sloppy: true });
          setFen(game.fen()); setLastMove(mv ? { from: mv.from, to: mv.to } : null); setPly(p => p + 1);
        } catch { finish(); }
      }, 350);
      return () => clearTimeout(t);
    }
  }, [ply, done]); // eslint-disable-line

  const onDrop = (from, to) => {
    if (done || !myMoveNow()) return false;
    const expected = line.sans[ply];
    const piece = game.get(from);
    const promotion = piece && piece.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
    let mv;
    try { mv = game.move({ from, to, promotion }); } catch { return false; }
    if (!mv) return false;
    if (mv.san !== expected) {
      game.undo(); setWrong(true); setUsedHint(true);
      setTimeout(() => setWrong(false), 900);
      return false;
    }
    setFen(game.fen()); setLastMove({ from: mv.from, to: mv.to }); setWrong(false); setHint(null);
    // Reveal this move's commentary (if any) after the user plays it.
    const note = (line.comments || [])[ply];
    setLastNote(note ? { san: mv.san, text: note } : null);
    setPly(p => p + 1);
    return true;
  };

  const showHint = () => { setUsedHint(true); setWrong(false); setHint(line.sans[ply]); };
  const myTurn = !done && myMoveNow();
  const moveNo = Math.floor(ply / 2) + 1;
  const progress = Math.round((Math.min(ply, line.sans.length) / Math.max(1, line.sans.length)) * 100);

  return (
    <div className="mos-wrap">
      <div className="mos-cards" ref={cardsRef}>
        <div className="mos-board-col" ref={colRef} style={isDesktop ? { width: boardSize } : undefined}>
          <div className="mos-board-area">
            <Chessboard
              position={fen}
              boardWidth={boardSize}
              orientation={side}
              draggable={myTurn}
              onDrop={onDrop}
              lastMove={lastMove}
              coordinatesInside
              desktopHeightRatio={1}
              onResize={setUserSize}
              minBoardWidth={280}
              maxBoardWidth={maxDrag}
              coordinateScale={coordScale(boardSize)}
            />
          </div>
        </div>

        <div className="mos-right mrp-right mrp-drill">
          <div className="mrp-drill-top">
            <span className="mrp-pill">{tr("Line {v0} of {v1}", { v0: index + 1, v1: count })}</span>
            <span className="mrp-line-side" aria-hidden="true">{side === 'white' ? '♔' : '♚'}</span>
          </div>
          <h2 className="mrp-h">{line.name || line.openingName || tr('Line')}</h2>
          <p className="mrp-sub">
            {tr("You are")} <strong>{side === 'white' ? tr('White') : tr('Black')}</strong>{tr(". Play your repertoire moves from memory.")}
          </p>
          {/* Progress bar width comes from the line, so it stays inline. */}
          <div className="mrp-progress" aria-hidden="true"><span className="mrp-progress-fill" style={{ width: `${progress}%` }} /></div>
          {ply > 0 && (
            <div className="mrp-chips mrp-played" aria-label={tr("Moves played")}>
              {line.sans.slice(0, ply).map((s2, i) => <span key={i} className="mrp-chip">{i % 2 === 0 ? `${i / 2 + 1}.` : ''}{s2}</span>)}
            </div>
          )}

          {myTurn && <div className="mrp-turn">{tr("Your move ({v0}).", { v0: moveNo })}</div>}
          {!done && !myMoveNow() && <div className="mrp-wait"><span className="ui-spinner" /> {tr("Opponent is moving…")}</div>}
          {wrong && <div className="mrp-msg" data-tone="danger" role="status">{tr("Not your line — try again (or use the hint).")}</div>}
          {hint && <div className="mrp-msg" data-tone="warning" role="status">💡 {tr("Play:")} <strong>{hint}</strong></div>}
          {lastNote && (
            <div className="mrp-msg" data-tone="warning">💬 <strong>{lastNote.san}:</strong> {lastNote.text}</div>
          )}

          <div className="mrp-drill-foot">
            {!done && (
              <button type="button" className="ui-btn ui-btn-secondary" onClick={showHint} disabled={!myTurn}>💡 {tr("Hint")}</button>
            )}
            {done && (
              <>
                <div className="mrp-msg" data-tone={usedHint ? 'warning' : 'success'} role="status">
                  {usedHint ? tr('Reviewed — keep practising this line.') : tr('✓ Perfect recall!')}
                </div>
                <button type="button" className="ui-btn ui-btn-primary" onClick={onGraded}>{tr("Next line →")}</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── CHECK MY GAMES (deviation) ────────────────────────────────────────────────
function CheckMode() {
  const [platform, setPlatform] = useState('chesscom');
  const [username, setUsername] = useState('');
  const [timeClass, setTimeClass] = useState('all');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');

  const scan = async (e) => {
    e?.preventDefault?.();
    setLoading(true); setErr(''); setResult(null);
    try {
      const body = { platform };
      if (platform !== 'chessnexus') body.username = username.trim();
      else body.timeClass = timeClass;
      const r = await api.post('/api/opening-repertoire/scan', body);
      setResult(r.data);
    } catch (e2) { setErr(e2.response?.data?.message || tr('Scan failed.')); }
    finally { setLoading(false); }
  };

  const needsName = platform !== 'chessnexus';

  return (
    <section className="mrp-check">
      <form className="ui-card mrp-check-card" onSubmit={scan}>
        <h2 className="mrp-h">{tr("Check my games for deviations")}</h2>
        <p className="mrp-sub">{tr("We replay your recent games and flag where you left your saved prep.")}</p>
        <div className="mrp-check-row">
          <select className="ui-select mrp-check-platform" value={platform} onChange={e => setPlatform(e.target.value)} aria-label={tr("Platform")}>
            <option value="chesscom">chess.com</option>
            <option value="lichess">{tr("lichess")}</option>
            <option value="chessnexus">{tr("ChessNexus")}</option>
          </select>
          {needsName
            ? <input className="ui-input mrp-check-name" placeholder={tr("Username")} aria-label={tr("Username")} value={username} onChange={e => setUsername(e.target.value)} />
            : <select className="ui-select mrp-check-name" value={timeClass} onChange={e => setTimeClass(e.target.value)} aria-label={tr("Time control")}>
                {['all', 'bullet', 'blitz', 'rapid', 'classical'].map(t => <option key={t} value={t}>{tr(t === 'all' ? 'All time controls' : t.charAt(0).toUpperCase() + t.slice(1))}</option>)}
              </select>}
          <button type="submit" className="ui-btn ui-btn-primary mrp-scan" disabled={loading || (needsName && !username.trim())}>
            {loading ? <><span className="ui-spinner" /> {tr("Scanning…")}</> : <>🔍 {tr("Scan")}</>}
          </button>
        </div>
        {err && <div className="mrp-msg" data-tone="danger" role="alert">{err}</div>}
      </form>

      {result && (
        <div className="mrp-results">
          <div className="mrp-lines-head">
            <h2 className="mrp-h">{tr("Results")}</h2>
            <span className="mrp-pill">{tr("{v0} games", { v0: result.scanned })}</span>
            <span className="mrp-pill" data-tone={result.deviations.length ? 'danger' : 'success'}>
              {tr("{v0} deviation(s)", { v0: result.deviations.length })}
            </span>
          </div>
          {result.deviations.length === 0 ? (
            <div className="ui-card ui-empty mrp-empty">
              <div className="ui-empty-icon" aria-hidden="true">👏</div>
              <div className="ui-empty-title">{tr("No deviations found — you stuck to your prep.")}</div>
            </div>
          ) : (
            <div className="mrp-devs">
              {result.deviations.map((d, i) => (
                <div key={i} className="mrp-dev">
                  <span className="mrp-dev-no">{d.moveNumber}</span>
                  <div className="mrp-dev-text">
                    <div className="mrp-dev-title">{d.lineName || d.opening || tr('Your line')} <span className="mrp-dev-vs">{tr("vs")} {d.opponent}</span></div>
                    <div className="mrp-dev-moves">
                      {tr("You played")} <span className="mrp-dev-bad">{d.played}</span>
                      <span className="mrp-dev-arrow" aria-hidden="true">→</span>
                      {tr("prep was")} <span className="mrp-dev-good">{(d.expected || []).join(' / ')}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
