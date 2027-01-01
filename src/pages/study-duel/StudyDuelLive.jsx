// pages/study-duel/StudyDuelLive.jsx
// A STARTED Study Duel room — everyone sees the same screen:
//   left   participants (host 👑, who has the board 🎮, raised hands ✋) + the
//          host's controls (give / take the board, hand over host, lock) + tools
//   middle the shared board, as big as the screen allows, arrows/highlights shared
//   right  moves card: Stockfish + Masters DB (opened for everyone by whoever
//          has the board), the move list, nav, PGN download
//   corner floating chat
//   audio  "Join audio" above the board (each player presses it; audio only)
//   tools  My games / Import PGN / Studies / Master games → DuelLibrary.jsx
//          (whoever has the board loads it for everyone); ⭐ Save → DuelSave.jsx
//   review 🔍 Analyze → DuelAnalysis.jsx (engine runs in the presser's browser,
//          everyone sees the marks, accuracy, graph and best-move arrow)
//   race   🧩 Puzzles together → DuelPuzzle.jsx: while a round is open the middle
//          is each player's own puzzle board and the right is the race card
//   game   ⚔️ Play with friends → DuelGame.jsx: two players play with clocks, the
//          rest watch; when it ends the server puts it on the study board
// Only the host and the ONE player the host gave the board to can change it;
// the server (socket/studySparringSocket.js → duelBoard) enforces that.
// Nothing here is saved. Styles: css/study-duel.css (sdl-) + the mos-/mrp-
// classes shared with Master Games (css/master-games.css).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Chessboard from '../../components/Chessboard';
import EnginePanel from '../../components/EnginePanel';
import FenCopyBar from '../../components/FenCopyBar';
import MoveList from '../../components/masterGames/TreeMoveList';
import { pathToNode, nextNode, prevNode, lastNode } from '../../components/masterGames/moveTree';
import { peekGet, cachedGet } from '../../services/mastersCache';
import { t as tr } from '../../i18n/LanguageContext';
import DuelAvatar from './DuelAvatar';
import DuelChat from './DuelChat';
import DuelVoice from './DuelVoice';
import useVoiceCall from '../../hooks/useVoiceCall';
import { useAuth } from '../../contexts/AuthContext';
import DuelLibrary from './DuelLibrary';
import DuelSave from './DuelSave';
import { TOOLS } from './duelTools';
import DuelAnalysisPanel, { DEPTH as ANALYSIS_DEPTH } from './DuelAnalysis';
import { useDuelAnalysisRunner, bestMoveArrow, analysisMarks } from './duelAnalysisRun';
import { treeToPgn, downloadText } from './duelPgn';
import { DuelPuzzleBoard, DuelPuzzlePanel, DuelPuzzlePicker } from './DuelPuzzle';
import { useDuelPuzzle, puzzleStatusText } from './duelPuzzleRun';
import { DuelGameBoard, DuelGamePanel, DuelGameResult, DuelGameSetup } from './DuelGame';
import { useGameClock } from './duelGameRun';
import '../../css/master-games.css';
import '../../css/study-duel.css';

// What was loaded onto the board, shown above it.
const SOURCE_ICON = { nexus: '♞', lichess: '🐴', chesscom: '♜', pgn: '📥', fen: '📍', study: '📚', master: '🏆', puzzle: '🧩', game: '⚔️' };
const SOURCE_NAME = { nexus: 'ChessNexus', lichess: 'Lichess', chesscom: 'Chess.com', pgn: 'PGN', fen: 'FEN', study: 'Study', master: 'Master game', puzzle: 'Puzzle', game: 'Room game' };

// Desktop side columns [min, preferred] by screen width — must match the
// grid in css/study-duel.css (.sdl-live). The middle column is exactly the board.
function sideCols(vw) {
  if (vw < 1280) return { L: [180, 200], R: [250, 280], gap: 12 };
  if (vw < 1500) return { L: [200, 240], R: [280, 340], gap: 16 };
  return { L: [200, 270], R: [280, 400], gap: 16 };
}
// v2: the board now fills the screen height by default, so older (smaller)
// remembered sizes are not reused.
const BOARD_KEY = 'studyDuelBoardW2';
const readBoardW = () => { const n = Number(localStorage.getItem(BOARD_KEY)); return Number.isFinite(n) && n >= 280 ? n : null; };

// The board size. Desktop: as big as the screen allows by default — it fills
// the height down to the bottom of the screen and the side cards shrink (down
// to their minimum) to make room. The button bar sits under the board; players
// scroll the PAGE to reach it (nothing inside the board scrolls). The user can
// drag the board's corner smaller; the size is remembered.
// iPad / phone: the screen width, no dragging.
function useBoardSize() {
  const ref = useRef(null);
  const [m, setM] = useState({ w: 0, row: 0, above: 0, below: 0, vw: window.innerWidth, vh: window.innerHeight });
  useEffect(() => {
    const measure = () => {
      const el = ref.current;
      const board = el?.querySelector('.sdl-board');
      const bar = el?.querySelector('.sdl-bar');
      // What sits above the board in its column (status, "who vs who") and the
      // button bar under it: the board gets the screen height that's left.
      const above = board ? Math.max(0, Math.round(board.getBoundingClientRect().top + window.scrollY)) : 0;
      const below = bar ? Math.round(bar.getBoundingClientRect().height) + 8 : 0;
      const next = {
        w: el ? Math.floor(el.clientWidth) : 0,
        row: el?.parentElement ? Math.floor(el.parentElement.clientWidth) : 0,
        above, below, vw: window.innerWidth, vh: window.innerHeight,
      };
      setM(prev => (Object.keys(next).every(k => prev[k] === next[k]) ? prev : next));
    };
    measure();
    let ro;
    if (typeof ResizeObserver !== 'undefined' && ref.current?.parentElement) {
      ro = new ResizeObserver(measure);
      ro.observe(ref.current.parentElement);
      ro.observe(ref.current);
    }
    window.addEventListener('resize', measure);
    return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  const [userW, setUserW] = useState(readBoardW);
  const isDesktop = m.vw >= 1025;
  if (!isDesktop) return { ref, size: Math.max(240, Math.min(m.w || m.vw, 760)), isDesktop, maxW: null, onResize: undefined };

  const { L, R, gap } = sideCols(m.vw);
  const row = m.row || m.vw - 80;
  const maxH = m.vh - Math.min(m.above || 50, 220) - 12;   // board fills the screen height; the bar is below (page scroll)
  const roomW = row - L[0] - R[0] - gap * 2;              // side cards squeezed to their minimum
  const maxW = Math.max(280, Math.min(roomW, maxH));
  const size = userW
    ? Math.max(280, Math.min(userW, maxW))
    : maxW;
  const onResize = (w) => { setUserW(w); try { localStorage.setItem(BOARD_KEY, String(Math.round(w))); } catch { /* private mode */ } };
  return { ref, size, isDesktop, maxW, onResize };
}

export default function StudyDuelLive({ code, room, live, myId, chat, send, onLeave, puzzle, puzzleMine, game: gameView }) {
  const isHost = room.hostId === myId;
  const canControl = isHost || live.controlUserId === myId;
  const players = room.players || [];
  const nameOf = (id) => players.find(p => p.userId === id)?.username || '';
  const myHandUp = (room.hands || []).includes(myId);

  // Audio: tell the room when I join / leave it (and again after a reconnect,
  // which the server forgets), so everyone's list shows 🎧.
  const v = useVoiceCall();
  const inAudio = v.state === 'connected' || v.state === 'reconnecting';
  const voiceIds = room.voice || [];
  const serverHasMe = voiceIds.includes(myId);
  const sentVoiceRef = useRef(null);
  useEffect(() => {
    if (inAudio === sentVoiceRef.current && (!inAudio || serverHasMe)) return;
    sentVoiceRef.current = inAudio;
    send('duelVoice', { roomCode: code, inCall: inAudio });
  }, [inAudio, serverHasMe, send, code]);
  const othersInAudio = voiceIds.filter(id => id !== myId).length;
  const speaking = new Set(v.speakers);

  const { user } = useAuth() || {};
  const [libTab, setLibTab] = useState(null);   // open DuelLibrary tab, or null
  const [saveOpen, setSaveOpen] = useState(false);
  const closeLib = useCallback(() => setLibTab(null), []);
  const closeSave = useCallback(() => setSaveOpen(false), []);
  const meta = live.meta;

  // 🧩 Puzzle race (host or board holder picks; everyone races on their own board).
  const gm = gameView?.game || null;       // a game being played (takes the screen)
  const pz = !gm && puzzle?.active ? puzzle : null;
  const run = useDuelPuzzle({ puzzle, puzzleMine, send, code });
  const [pickOpen, setPickOpen] = useState(false);
  const closePick = useCallback(() => setPickOpen(false), []);

  // ⚔️ Play with friends.
  const [gameOpen, setGameOpen] = useState(false);
  const closeGameSetup = useCallback(() => setGameOpen(false), []);
  const clocks = useGameClock(gm, gameView?.now);
  const picOf = (id) => players.find(p => p.userId === id)?.avatarUrl || null;
  const lastGame = !gm ? gameView?.lastGame : null;
  // Names from the game too: a player who left is no longer in the room list.
  const gameName = (id) => nameOf(id) || gm?.names?.[id] || lastGame?.names?.[id] || tr('Player');
  const [hiddenResult, setHiddenResult] = useState(0);   // the result banner I closed
  const startGame = async (data) => {
    const r = await send('duelGame', { roomCode: code, action: 'start', ...data });
    if (r?.ok) setGameOpen(false);
    return r;
  };

  const { tree, currentId } = live;
  const node = currentId ? tree.nodes[currentId] : null;
  const fen = node ? node.fen : tree.nodes[tree.rootId].fen;
  const lastMove = node && node.from ? { from: node.from, to: node.to } : null;
  const sans = useMemo(() => (currentId ? pathToNode(tree, currentId).map(id => tree.nodes[id].san) : []), [tree, currentId]);
  const hasMoves = tree.nodes[tree.rootId].children.length > 0;

  const { ref: midRef, size: boardSize, isDesktop, onResize: onBoardResize } = useBoardSize();
  // Every board in the room (study, puzzle, game) shares the size the user drags to.
  const resizeProps = isDesktop
    ? { resizable: true, onResize: onBoardResize, minBoardWidth: 280, maxBoardWidth: 2000 }
    : { resizable: false };
  const [notice, setNotice] = useState('');
  const flash = (text) => { setNotice(text); setTimeout(() => setNotice(''), 2500); };

  const act = useCallback((action) => send('duelBoard', { roomCode: code, action }), [send, code]);
  const puzzleAct = async (action, extra = {}) => {
    if (action === 'toBoard' && hasMoves && !window.confirm(tr("Replace the board for everyone?"))) return { ok: false };
    const r = await send('duelPuzzle', { roomCode: code, action, ...extra });
    if (!r?.ok && r?.error) flash(tr(r.error));
    else if (r?.ok && action === 'toBoard') flash(tr('Puzzle is on the board'));
    return r;
  };
  const startPuzzle = async (params) => {
    const r = await send('duelPuzzle', { roomCode: code, action: 'start', params });
    if (r?.ok) setPickOpen(false);
    return r;
  };
  const host = (event, data = {}) => send(event, { roomCode: code, ...data }).then(r => { if (!r?.ok && r?.error) flash(r.error); return r; });

  // Moves: checked here first so an illegal drop snaps back at once; the server
  // checks again and sends the new board to everyone.
  const onDrop = (from, to, promotion) => {
    if (!canControl) return false;
    try { if (!new Chess(fen).move({ from, to, promotion: promotion || 'q' })) return false; }
    catch { try { if (!new Chess(fen).move({ from, to })) return false; } catch { return false; } }
    act({ type: 'move', fromId: currentId, from, to, promotion });
    return true;
  };
  const go = (nodeId) => { if (canControl) act({ type: 'goto', nodeId }); };

  // Shared Analyze: my browser runs the engine if I started it.
  useDuelAnalysisRunner({ live, myId, act });
  const bestArrow = bestMoveArrow(live);
  const marks = useMemo(() => analysisMarks(live), [live]);

  // ← → ↑ ↓ for whoever has the board.
  useEffect(() => {
    if (!canControl || pz || gm) return undefined;
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      let to;
      if (e.key === 'ArrowLeft') to = prevNode(tree, currentId);
      else if (e.key === 'ArrowRight') to = nextNode(tree, currentId);
      else if (e.key === 'ArrowUp') to = null;
      else if (e.key === 'ArrowDown') to = lastNode(tree, null);
      else return;
      e.preventDefault();
      if (to !== undefined && to !== currentId) act({ type: 'goto', nodeId: to });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canControl, pz, gm, tree, currentId, act]);

  // Masters DB (opened for everyone by whoever has the board; each screen loads it).
  const [explorer, setExplorer] = useState(null);
  const sansKey = sans.join(',');
  useEffect(() => {
    if (!live.mastersOn) { setExplorer(null); return undefined; }
    let alive = true;
    const params = { source: 'masters', moves: sansKey, limit: 8 };
    setExplorer(peekGet('/api/master-games/explorer', params) || null);
    cachedGet('/api/master-games/explorer', params, { persist: !sansKey })
      .then(d => { if (alive) setExplorer(d); })
      .catch(() => { if (alive) setExplorer({ total: 0, moves: [] }); });
    return () => { alive = false; };
  }, [live.mastersOn, sansKey]);
  const playSan = (san) => {
    if (!canControl) return;
    try { const mv = new Chess(fen).move(san); if (mv) act({ type: 'move', fromId: currentId, from: mv.from, to: mv.to, promotion: mv.promotion }); } catch { /* */ }
  };
  const exMoves = explorer?.moves || [];
  const maxGames = Math.max(1, ...exMoves.map(m => m.games || 0));
  const pct = (n, t) => (t > 0 ? Math.round(((n || 0) / t) * 100) : 0);

  // Bring a game / position onto the board for everyone (DuelLibrary).
  const loadToBoard = async (payload) => {
    if (hasMoves && !window.confirm(tr("Replace the board for everyone?"))) return { ok: true, cancelled: true };
    const r = await act({ type: 'load', ...payload });
    if (r?.ok) { setLibTab(null); flash(tr('Loaded for everyone')); }
    return r;
  };

  const downloadPgn = () => {
    const pgn = treeToPgn(tree, meta?.white || meta?.black
      ? { event: meta.title || 'Study Duel', players: [meta.white || '?', meta.black || '?'] }
      : { players: players.slice(0, 2).map(p => p.username) });
    downloadText(pgn, `study-duel-${code}.pgn`);
  };

  // Someone else's arrows/highlights are drawn on top; your own are already on your board.
  const othersDrawing = live.drawnBy !== myId;

  return (
    <div className="sdl-live">
      {/* ── LEFT: people + controls + tools ── */}
      <aside className="sdl-side" aria-label={tr("Room")}>
        <div className="sdl-side-card">
          <div className="sdl-side-head">
            <span className="sdl-side-title">⚔️ {tr("Duel Room")}</span>
            <button type="button" className="sdl-code-chip" onClick={() => navigator.clipboard?.writeText(code).then(() => flash(tr('Code copied')), () => {})}
              title={tr("Copy code")}>{code}</button>
          </div>
          <ul className="sdl-people">
            {players.map(p => {
              const hasBoard = live.controlUserId === p.userId;
              const handUp = (room.hands || []).includes(p.userId);
              return (
                <li key={p.userId} className={`sdl-person${p.online ? ' is-online' : ''}${p.userId === myId ? ' is-me' : ''}${speaking.has(p.userId) ? ' is-speaking' : ''}`}>
                  <DuelAvatar url={p.avatarUrl} seed={p.userId} className="sdl-person-pic" />
                  <div className="sdl-person-text">
                    <div className="sdl-person-name">
                      <span className="sdl-player-n">{p.username}</span>
                      {p.userId === myId && <span className="sdl-you">{tr("You")}</span>}
                    </div>
                    <div className="sdl-person-tags">
                      {p.isHost && <span className="sdl-tag" data-tone="warning">👑 {tr("Host")}</span>}
                      {hasBoard && <span className="sdl-tag" data-tone="success">🎮 {tr("Has the board")}</span>}
                      {voiceIds.includes(p.userId) && <span className="sdl-tag" data-tone="danger" title={tr("In the room audio")}>🎧 {tr("Audio")}</span>}
                      {handUp && <span className="sdl-tag" data-tone="accent">✋ {tr("Asking")}</span>}
                      {!p.online && <span className="sdl-tag is-muted">{tr("Away")}</span>}
                    </div>
                  </div>
                  {isHost && !p.isHost && (
                    <div className="sdl-person-acts">
                      <button type="button" className={`ui-btn ui-btn-sm ${hasBoard ? 'ui-btn-secondary' : 'ui-btn-ghost'} sdl-mini`}
                        onClick={() => host('duelRoomControl', { userId: hasBoard ? null : p.userId })}
                        title={hasBoard ? tr("Take the board back") : tr("Give the board")}>
                        {hasBoard ? '↩' : '🎮'}
                      </button>
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-mini"
                        onClick={() => { if (window.confirm(tr("Make {v0} the host? You'll lose host controls.", { v0: p.username }))) host('duelRoomHost', { userId: p.userId }); }}
                        title={tr("Make host")}>👑</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {!isHost && !canControl && (
            <button type="button" className={`ui-btn ui-btn-sm ${myHandUp ? 'ui-btn-secondary' : 'ui-btn-ghost'} sdl-hand`}
              onClick={() => host('duelHand', { up: !myHandUp })}>
              ✋ {myHandUp ? tr("Hand raised — tap to lower") : tr("Ask for the board")}
            </button>
          )}
          {/* Desktop: audio lives in the room card so the board keeps its full size.
              iPad / phone: this card sits under the board, so audio stays above it. */}
          {isDesktop && (
            <div className="sdl-side-audio">
              <DuelVoice code={code} v={v} othersInAudio={othersInAudio} />
            </div>
          )}
          <div className="sdl-side-acts">
            {isHost && (
              <button type="button" className={`ui-btn ui-btn-sm ${room.locked ? 'ui-btn-secondary' : 'ui-btn-ghost'} sdl-lock`}
                aria-pressed={!!room.locked} onClick={() => host('duelRoomLock', { locked: !room.locked })}
                title={room.locked ? tr("Unlock so others can join with the code") : tr("Lock so nobody new can join")}>
                {room.locked ? `🔒 ${tr("Locked")}` : `🔓 ${tr("Lock")}`}
              </button>
            )}
            {!isHost && room.locked && <span className="sdl-tag" data-tone="warning">🔒 {tr("Locked")}</span>}
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-leave" onClick={onLeave}>🚪 {tr("Leave")}</button>
          </div>
        </div>

        <div className="sdl-side-card sdl-tools">
          <div className="sdl-tools-title">{tr("Tools")}</div>
          <div className="sdl-tools-grid">
            {TOOLS.map(({ icon, label, tab, puzzle: isPuzzle, game: isGame }) => (
              <button key={label} type="button" className="sdl-tool" disabled={!tab && !isPuzzle && !isGame} title={tab || isPuzzle || isGame ? tr(label) : tr("Coming soon")}
                aria-pressed={isPuzzle ? !!pz : isGame ? !!gm : undefined}
                onClick={tab ? () => setLibTab(tab) : isPuzzle ? () => setPickOpen(true) : isGame ? () => setGameOpen(true) : undefined}>
                <span className="sdl-tool-i" aria-hidden="true">{icon}</span>
                <span className="sdl-tool-l">{tr(label)}</span>

              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* ── MIDDLE: the shared board ── */}
      {/* Desktop: the middle column is exactly the board's width, so the side
          cards shrink when the board is dragged bigger (size from useBoardSize). */}
      <section className="sdl-mid" ref={midRef} aria-label={tr("Board")} style={isDesktop ? { width: boardSize } : undefined}>
        <div className="sdl-mid-top">
          {gm ? (
            <div className="sdl-status" role="status"
              data-tone={gm.white === myId || gm.black === myId ? ((gm.turn === 'w' ? gm.white : gm.black) === myId ? 'success' : 'accent') : 'warning'}>
              {gm.white === myId || gm.black === myId
                ? ((gm.turn === 'w' ? gm.white : gm.black) === myId ? `🎯 ${tr("Your move")}` : `⏳ ${tr("{v0} to move", { v0: nameOf(gm.turn === 'w' ? gm.white : gm.black) })}`)
                : `👀 ${tr("Watching {v0} vs {v1}", { v0: nameOf(gm.white), v1: nameOf(gm.black) })}`}
              {notice && <span className="sdl-status-note">{notice}</span>}
            </div>
          ) : pz ? (
            <div className="sdl-status" role="status"
              data-tone={pz.status === 'done' ? 'warning' : run.myState === 'out' || run.feedback === 'wrong' ? 'danger' : run.myState === 'solved' || run.feedback === 'right' ? 'success' : 'accent'}>
              {puzzleStatusText(pz, run, nameOf)}
              {notice && <span className="sdl-status-note">{notice}</span>}
            </div>
          ) : notice ? (
            // No "who has the board" pill here any more (the player list shows it);
            // short messages float over the board so it never changes size.
            <div className="sdl-status sdl-status--toast" data-tone="accent" role="status">{notice}</div>
          ) : null}
          {!isDesktop && <DuelVoice code={code} v={v} othersInAudio={othersInAudio} />}
        </div>
        {!gm && !pz && meta && (meta.white || meta.black || meta.title) && (
          <div className="sdl-meta" title={SOURCE_NAME[meta.source] ? tr(SOURCE_NAME[meta.source]) : ''}>
            <span className="sdl-meta-i" aria-hidden="true">{SOURCE_ICON[meta.source] || '📄'}</span>
            {(meta.white || meta.black) && (
              <span className="sdl-meta-players">{meta.white || '?'} <span className="sdl-lib-vs">vs</span> {meta.black || '?'}</span>
            )}
            {meta.result && <span className="sdl-meta-res">{meta.result}</span>}
            {meta.title && <span className="sdl-meta-title">{meta.title}</span>}
          </div>
        )}
        {/* Desktop: the column is exactly the board's width (worked out from the screen). */}
        {gm ? <DuelGameBoard game={gm} myId={myId} send={send} code={code} boardSize={boardSize} isDesktop={isDesktop} resizeProps={resizeProps} />
        : pz ? <DuelPuzzleBoard puzzle={pz} run={run} boardSize={boardSize} isDesktop={isDesktop} resizeProps={resizeProps} /> : (<>
        <div className="sdl-board" style={isDesktop ? { width: boardSize } : undefined}>
          <Chessboard
            position={fen}
            boardWidth={boardSize}
            orientation={live.orientation}
            draggable={canControl}
            onDrop={onDrop}
            lastMove={lastMove}
            coordinatesInside
            desktopHeightRatio={1}
            {...resizeProps}
            coordinateScale={boardSize > 700 ? 0.38 : boardSize > 480 ? 0.48 : 0.7}
            arrows={[...(othersDrawing ? live.arrows : []), ...(bestArrow ? [bestArrow] : [])]}
            syncedHighlights={othersDrawing ? live.highlights : undefined}
            clearDrawingsKey={currentId || 'start'}
            onDrawingChange={canControl ? (d) => act({ type: 'draw', arrows: d.arrows, highlights: d.highlights }) : undefined}
          />
          {/* Game over: a pop-up on the board, with Analyze for whoever has the board. */}
          {lastGame && hiddenResult !== lastGame.no && (
            <DuelGameResult last={lastGame} nameOf={gameName} onClose={() => setHiddenResult(lastGame.no)}
              onAnalyze={canControl && !live.analysis && lastGame.plies >= 2
                ? () => act({ type: 'analysisStart', depth: ANALYSIS_DEPTH }) : undefined} />
          )}
        </div>
        <div className="mos-bar sdl-bar">
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" disabled={!canControl} onClick={() => act({ type: 'flip' })} title={tr("Flip")}>
            ⇅<span className="mos-bar-l"> {tr("Flip")}</span>
          </button>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" disabled={!canControl || !hasMoves}
            onClick={() => { if (window.confirm(tr("Clear the board for everyone?"))) act({ type: 'reset' }); }} title={tr("Reset")}>
            ↺<span className="mos-bar-l"> {tr("Reset")}</span>
          </button>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" onClick={() => setLibTab('games')} title={tr("Bring a game or position")}>
            📂<span className="mos-bar-l"> {tr("Load")}</span>
          </button>
          <FenCopyBar fen={fen} themed asButton className="mos-bar-btn mos-copy" />
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" onClick={() => setSaveOpen(true)} title={tr("Save to my study")}>
            ⭐<span className="mos-bar-l"> {tr("Save")}</span>
          </button>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mos-bar-btn" onClick={downloadPgn} disabled={!hasMoves} title={tr("Download PGN")}>
            💾<span className="mos-bar-l"> PGN</span>
          </button>
        </div>
        </>)}
      </section>

      {/* ── RIGHT: moves card ── */}
      <section className="mos-right sdl-right" aria-label={gm ? tr("Room game") : pz ? tr("Puzzle race") : tr("Moves")}>
        {gm ? (
          <DuelGamePanel game={gm} clocks={clocks} myId={myId} nameOf={gameName} picOf={picOf} canLead={canControl} send={send} code={code} flash={flash} />
        ) : pz ? (
          <DuelPuzzlePanel puzzle={pz} run={run} players={players} myId={myId} canLead={canControl}
            onAction={puzzleAct} onPick={() => setPickOpen(true)} />
        ) : (<>
        <div className="mos-toolbar">
          <button type="button" className="mos-chip" data-tone="success" aria-pressed={!!live.engineOn} disabled={!canControl}
            onClick={() => act({ type: 'engine', on: !live.engineOn })}>
            {tr("⚙ Stockfish")} {live.engineOn ? tr('On') : tr('Off')}
          </button>
          <span className="mos-spacer" />
          <button type="button" className="mos-chip" data-tone="accent" aria-pressed={!!live.mastersOn} disabled={!canControl}
            onClick={() => act({ type: 'masters', on: !live.mastersOn })}>
            📚 {tr("Masters DB")}
          </button>
        </div>
        {live.engineOn && <div className="mos-pv"><EnginePanel fen={fen} enabled numLines={3} /></div>}
        {live.mastersOn && (
          <div className="sdl-ex">
            {!explorer ? (
              <div className="mos-ex-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>
            ) : exMoves.length ? (
              <>
                <div className="mos-ex-head">{tr("Masters play here")} · {(explorer.total || 0).toLocaleString()} {tr("games")}</div>
                <div className="mos-ex-moves">
                  {exMoves.slice(0, 8).map(m => {
                    const g = m.games || 0; const w = pct(m.white, g); const d = pct(m.draw, g); const b = Math.max(0, 100 - w - d);
                    return (
                      <button key={m.san} type="button" className="mos-ex-move" onClick={() => playSan(m.san)} disabled={!canControl}>
                        <span className="mos-ex-san">{m.san}</span>
                        <span className="mos-ex-count">
                          {g.toLocaleString()}
                          {/* Bar widths come from the data, so they stay inline. */}
                          <span className="mos-ex-bar"><span className="mos-ex-bar-fill" style={{ width: `${(g / maxGames) * 100}%` }} /></span>
                        </span>
                        <span className="mos-wdl">
                          <span className="mos-wdl-seg" data-side="white" style={{ width: `${w}%` }}>{w >= 18 ? w : ''}</span>
                          <span className="mos-wdl-seg" data-side="draw" style={{ width: `${d}%` }}>{d >= 18 ? d : ''}</span>
                          <span className="mos-wdl-seg" data-side="black" style={{ width: `${b}%` }}>{b >= 18 ? b : ''}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : <div className="mos-ex-muted">{tr("No master games from this position.")}</div>}
          </div>
        )}
        <DuelAnalysisPanel live={live} canControl={canControl} myId={myId} nameOf={nameOf} act={act} go={go} />
        <div className="mrp-notation">
          <MoveList tree={tree} activeId={currentId} onGo={canControl ? go : undefined} marks={marks}
            emptyText={canControl ? tr("Play a move on the board — everyone sees it.") : tr("Waiting for the first move…")} />
        </div>
        {canControl && node && (
          <div className="sdl-node-acts">
            <span className="sdl-node-san">{node.san}</span>
            {tree.nodes[node.parentId]?.children[0] !== node.id && (
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => act({ type: 'promote', nodeId: node.id })}>⭐ {tr("Make main line")}</button>
            )}
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-del" onClick={() => act({ type: 'delete', nodeId: node.id })}>🗑 {tr("Delete from here")}</button>
          </div>
        )}
        <div className="mos-nav">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" disabled={!canControl} onClick={() => go(null)} aria-label={tr("Start")}>⏮</button>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" disabled={!canControl} onClick={() => go(prevNode(tree, currentId))} aria-label={tr("Back (←)")}>◀</button>
          <span className="mos-ply">{sans.length}</span>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" disabled={!canControl || !nextNode(tree, currentId)} onClick={() => go(nextNode(tree, currentId))} aria-label={tr("Forward (→)")}>▶</button>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" disabled={!canControl} onClick={() => go(lastNode(tree, null))} aria-label={tr("End")}>⏭</button>
        </div>
        </>)}
      </section>

      {libTab && <DuelLibrary tab={libTab} setTab={setLibTab} onClose={closeLib} canControl={canControl} onLoad={loadToBoard} user={user} />}
      {gameOpen && <DuelGameSetup players={players} myId={myId} canLead={canControl} onClose={closeGameSetup} onStart={startGame} />}
      {pickOpen && <DuelPuzzlePicker onClose={closePick} onStart={startPuzzle} canLead={canControl} last={pz?.params || puzzle?.lastParams} />}
      {saveOpen && <DuelSave fen={fen} defaultTitle={meta?.white && meta?.black ? `${meta.white} – ${meta.black}${node ? ` · ${Math.ceil(sans.length / 2)}${sans.length % 2 ? '.' : '...'} ${node.san}` : ''}` : ''} onClose={closeSave} />}

      <DuelChat messages={chat} myId={myId} onSend={(text) => send('duelChat', { roomCode: code, text })} />
    </div>
  );
}
