// components/EndgameTrainer.jsx
//
// The premium "Endgame Mastery" experience shown at the TOP of the Endgames page
// (/study/endgames). Three views driven by internal state:
//   band  → family cards (premium gold look) with curated counts + mastered counts
//   list  → curated picks in one family, with lock/price + mastery ticks
//   play  → play the position out vs Stockfish (Easy/Medium/Hard); mastery =
//           convert/hold without the engine eval ever slipping
//
// Everything stays on the same page. Gating mirrors Books (XP / supporter / coach).

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Chess } from "chess.js";
import Chessboard from "./Chessboard";
import EnginePanel from "./EnginePanel";
import api from "../api";
import tablebase from "../services/tablebaseService";
import stockfish from "../services/stockfishService";

// Difficulty levels for playing the endgame out vs Stockfish. Lower skill = more
// human-like blunders; higher depth/time = stronger, more accurate defense.
const LEVELS = {
  easy:   { label: tr("Easy"),   skill: 3,  depth: 6,  moveTime: 300 },
  medium: { label: tr("Medium"), skill: 9,  depth: 10, moveTime: 600 },
  hard:   { label: tr("Hard"),   skill: 18, depth: 16, moveTime: 1000 },
};
import { buildTreeFromGame, applyMove, fenAt, lastMoveAt, firstNode, nextNode, prevNode, lastNode, pathToNode } from "./masterGames/moveTree";
import { t as tr } from '../i18n/LanguageContext';
import "../css/endgames.css";

const FAMILY_ICON = {
  pawn: "♙", knight: "♘", bishop: "♗", bishop_knight: "♗♘",
  rook: "♖", queen: "♕", queen_rook: "♕♖", other_mixed: "♚",
};
const FAMILY_LABEL = {
  pawn: "Pawn", knight: "Knight", bishop: "Bishop", bishop_knight: "Bishop + Knight",
  rook: "Rook", queen: "Queen", queen_rook: "Queen + Rook", other_mixed: "Other / mixed",
};
const GOAL_LABEL = { white_win: tr("White to win"), black_win: tr("Black to win"), draw: tr("Hold the draw") };
// Board size for the study / play pop-up, from the screen. Desktop: as tall as
// the pop-up allows after its header and padding, leaving room for the right
// column (css/endgames.css --eg-right-w). Phones / tablets: the full width.
const EG_RIGHT_W = 360;
function boardSizeForViewport() {
  const h = typeof window !== "undefined" ? window.innerHeight : 800;
  const w = typeof window !== "undefined" ? window.innerWidth : 1200;
  // Phones/tablets: the pop-up's inner width (scrim 16 + padding 24 + border 2),
  // capped so a landscape tablet still sees the head without scrolling.
  if (w <= 1024) return Math.max(240, Math.min(732, w - 50, h - 120));
  const HEAD = 44, PAD = 24, SCRIM = 24, GAP = 12;
  return Math.max(320, Math.floor(Math.min(h - SCRIM - PAD - HEAD - GAP, w * 0.98 - PAD - GAP - EG_RIGHT_W, 900)));
}
// Goal tone: a win is success, holding the draw is warning.
const goalTone = (goal) => (goal === "draw" ? "warning" : "success");


// Recursively render a line of the move tree from `nodeId`, showing sidelines
// (2nd+ children) inline in parentheses. `startColor` = 'w'|'b' of the ROOT so we
// number plies correctly for a mid-game position. `ply` is the 1-based half-move
// index of `nodeId` within the whole line.
function StudyVariation({ tree, nodeId, ply, startColor, activeId, onGo, showFirstNum }) {
  const out = [];
  let cur = nodeId;
  let p = ply;
  let firstNum = showFirstNum;
  while (cur) {
    const id = cur; // stable copy for the closure
    const n = tree.nodes[id];
    if (!n || !n.san) break;
    // White-to-move plies show "N.", black shows "N…" only when it starts a line.
    const isWhitePly = (startColor === "w") ? (p % 2 === 1) : (p % 2 === 0);
    const moveNo = Math.floor((p - 1) / 2) + 1;
    const label = isWhitePly ? `${moveNo}.` : (firstNum ? `${moveNo}…` : "");
    out.push(
      <React.Fragment key={id}>
        {label && <span className="egt-no">{label}</span>}
        <button type="button" className="egt-mv" aria-current={id === activeId ? "true" : undefined} onClick={() => onGo(id)}>{n.san}</button>
      </React.Fragment>
    );
    const kids = n.children || [];
    for (let i = 1; i < kids.length; i++) {
      out.push(
        <span key={`v${id}-${i}`} className="egt-var">
          ({<StudyVariation tree={tree} nodeId={kids[i]} ply={p + 1} startColor={startColor} activeId={activeId} onGo={onGo} showFirstNum />})
        </span>
      );
    }
    cur = kids[0] || null;
    p += 1;
    firstNum = kids.length > 1; // after a branch, re-show the number on the mainline
  }
  return <>{out}</>;
}

// ── Study view: interactive board (build variations) + tablebase line + Stockfish ─
// The default view. The board is INTERACTIVE — the user can play moves to explore
// variations (a move tree with sidelines), navigate forward/back, turn on
// Stockfish, or switch to Play vs Tablebase. Seeded with the tablebase-perfect line.
function StudyView({ pick, onPlay }) {
  const trainerSide = pick.side;
  const [tree, setTree] = useState(() => buildTreeFromGame([], [], pick.fen));
  const [currentId, setCurrentId] = useState(null); // null = start position
  const [loadingLine, setLoadingLine] = useState(true);
  const [engineOn, setEngineOn] = useState(false);

  // Fit the board to the viewport so the pop-up never overflows.
  const [boardW, setBoardW] = useState(() => boardSizeForViewport());
  useEffect(() => {
    const onResize = () => setBoardW(boardSizeForViewport());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Seed the tree's MAIN LINE from the tablebase-perfect line (once).
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoadingLine(true);
      try {
        // Pass the trainee's colour so THEIR moves convert the win, while the
        // opponent still defends perfectly. Without it both sides were played
        // as defenders and the "perfect line" dawdled instead of winning.
        const heroSide = pick.side === 'black' ? 'b' : 'w';
        const l = await tablebase.bestLine(pick.fen, Chess, 24, heroSide);
        if (!alive) return;
        setTree(buildTreeFromGame((l || []).map(m => m.san), [], pick.fen));
      } catch {
        if (alive) setTree(buildTreeFromGame([], [], pick.fen));
      } finally {
        if (alive) setLoadingLine(false);
      }
    })();
    return () => { alive = false; };
  }, [pick.fen]);

  const fen = fenAt(tree, currentId);
  const lastMove = lastMoveAt(tree, currentId);
  const startColor = pick.fen.split(" ")[1] === "b" ? "b" : "w";
  const hasMoves = (tree.nodes[tree.rootId].children || []).length > 0;
  const curPly = currentId ? pathToNode(tree, currentId).length : 0;
  const goalWin = pick.goal !== "draw";

  // Play a move on the board → branch/extend the tree (like the study/repertoire board).
  const onDrop = (from, to, promotion) => {
    const res = applyMove(tree, currentId || tree.rootId, { from, to, promotion: promotion || "q" });
    if (!res) return false;
    setTree(res.tree);
    setCurrentId(res.nodeId);
    return true;
  };

  const goStart = () => setCurrentId(null);
  const goBack = () => setCurrentId(prevNode(tree, currentId));
  const goFwd = () => setCurrentId(nextNode(tree, currentId) || currentId);
  const goEnd = () => setCurrentId(lastNode(tree, null));

  // Keyboard arrows for navigation.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowLeft") { setCurrentId(prevNode(tree, currentId)); e.preventDefault(); }
      else if (e.key === "ArrowRight") { setCurrentId(nextNode(tree, currentId) || currentId); e.preventDefault(); }
      else if (e.key === "ArrowUp") { setCurrentId(null); e.preventDefault(); }
      else if (e.key === "ArrowDown") { setCurrentId(lastNode(tree, null)); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tree, currentId]);

  return (
    <div className="eg-pop-body">
      {/* LEFT: interactive board, as big as the pop-up allows. */}
      <div className="eg-board">
        <Chessboard position={fen} boardWidth={boardW} orientation={trainerSide} draggable onDrop={onDrop} lastMove={lastMove}
                    resizable={false} coordinatesInside coordinateScale={boardW > 560 ? 0.6 : 1} />
      </div>

      {/* RIGHT: buttons, goal, description, engine, move list, navigation. */}
      <div className="eg-right">
        <div className="eg-right-in">
          <div className="eg-pop-head">
            <button type="button" className="eg-chip" data-tone="accent" aria-pressed={engineOn} onClick={() => setEngineOn(v => !v)}>
              {tr("🐟 Stockfish")} {engineOn ? tr("On") : tr("Off")}
            </button>
            <button type="button" className="eg-chip" data-tone="warning" onClick={onPlay}>{tr("▶ Play vs Stockfish")}</button>
          </div>

          <div className="egt-info">
            <span className="egt-goal" data-tone={goalTone(pick.goal)}>{GOAL_LABEL[pick.goal]}</span>
            {pick.idea ? <span>{pick.idea}</span> : null}
          </div>
          <p className="egt-text">
            {tr("Study the perfect line")}{goalWin ? tr(" that converts the win") : tr(" that holds the draw")}{tr(", or")}
            <strong> {tr("play your own moves on the board")}</strong> {tr("to explore variations.")}{" "}
            {tr("Turn on Stockfish, or hit Play vs Stockfish to try it out.")}
          </p>

          {engineOn && <EnginePanel fen={fen} enabled={engineOn} numLines={3} />}

          <div className="egt-label">{tr("Moves & variations")}</div>
          <div className="egt-moves">
            <button type="button" className="egt-start" aria-current={currentId === null ? "true" : undefined} onClick={goStart}>{tr("Start")}</button>
            {loadingLine ? (
              <span className="egt-wait">{tr("Loading the perfect line…")}</span>
            ) : !hasMoves ? (
              <span className="egt-wait">{tr("Play a move on the board to start a line.")}</span>
            ) : (
              <StudyVariation
                tree={tree} nodeId={firstNode(tree)} ply={1} startColor={startColor}
                activeId={currentId} onGo={setCurrentId} showFirstNum
              />
            )}
          </div>

          {/* Move navigation — below the move list. */}
          <div className="eg-nav">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goStart} disabled={currentId === null} aria-label={tr("Start")}>⏮</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goBack} disabled={currentId === null} aria-label={tr("Previous (←)")}>◀</button>
            <span className="egt-ply">{curPly}</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goFwd} disabled={!nextNode(tree, currentId)} aria-label={tr("Next (→)")}>▶</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goEnd} disabled={!nextNode(tree, currentId)} aria-label={tr("End of this line")}>⏭</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Play-out view ────────────────────────────────────────────────────────────
function PlayView({ pick, onResult, onBack }) {
  const trainerSide = pick.side; // 'white' | 'black'
  const wantWin = pick.goal !== "draw";
  const [game] = useState(() => new Chess(pick.fen));
  const [fen, setFen] = useState(pick.fen);
  const [status, setStatus] = useState("play"); // play | thinking | done
  const [verdict, setVerdict] = useState(null);  // { kind, text }
  const [slipped, setSlipped] = useState(false);
  const [evalInfo, setEvalInfo] = useState(null); // { cp, mate } from trainer POV
  const [level, setLevel] = useState("medium");   // easy | medium | hard
  const [userMoves, setUserMoves] = useState(0);
  const [busy, setBusy] = useState(false);
  // Move notation: { san, by:'you'|'bot', color:'w'|'b' } in play order.
  const [history, setHistory] = useState([]);
  // Looking back through the game: null = live, -1 = start, n = after ply n.
  // Any new move snaps back to live.
  const [view, setView] = useState(null);
  const at = view === null ? history.length - 1 : view;
  const viewing = view !== null;
  const goPly = useCallback((i) => {
    setView(i >= history.length - 1 ? null : Math.max(-1, i));
  }, [history.length]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") goPly(at + 1);
      else if (e.key === "ArrowLeft") goPly(at - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goPly, at]);

  // Fit the board to the viewport (same as study mode).
  const [boardW, setBoardW] = useState(() => boardSizeForViewport());
  useEffect(() => {
    const onResize = () => setBoardW(boardSizeForViewport());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const sideToMoveNow = () => (game.turn() === "w" ? "white" : "black");

  // Ensure the shared Stockfish engine is up before we ask it to move.
  const ensureEngine = useCallback(async () => {
    if (!stockfish.isReady()) {
      try { await stockfish.init(); } catch { /* handled by callers */ }
    }
  }, []);

  // Ask Stockfish for a move at the current level, plus its eval converted to the
  // TRAINER's point of view (positive = good for the trainee). Engine reports the
  // score from the side-to-move's POV, so flip when it's not the trainer's turn.
  const engineMove = useCallback(async (fenStr) => {
    await ensureEngine();
    const cfg = LEVELS[level] || LEVELS.medium;
    const r = await stockfish.getBestMove(fenStr, { skill: cfg.skill, depth: cfg.depth, moveTime: cfg.moveTime });
    const stm = fenStr.split(" ")[1] === "w" ? "white" : "black";
    const sign = stm === trainerSide ? 1 : -1;
    let cp = null, mate = null;
    if (r?.evaluation) {
      if (r.evaluation.type === "mate") mate = sign * r.evaluation.value;
      else cp = sign * r.evaluation.value;
    }
    return { uci: r?.bestMove || null, cp, mate };
  }, [ensureEngine, level, trainerSide]);

  // Show the engine's read of the starting position (from the trainee's POV) —
  // and, when the position starts on the OPPONENT's move, let Stockfish play it.
  //
  // Many curated picks are stored one ply early: the FEN has the opponent to
  // move while `side`/`goal`/`title` all say the trainee plays the other colour.
  // Without this the board just sat there: onUserMove's turn guard rejected
  // every move the trainee tried (so their own pieces looked frozen while the
  // opponent's could be dragged), and Stockfish never replied either, because
  // it only moves from opponentReply() AFTER a legal user move. The position is
  // authored correctly — the engine simply owns the first move.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (sideToMoveNow() !== trainerSide) {
          // Engine's turn: play it, which also refreshes the eval readout.
          if (alive) await opponentReply();
          return;
        }
        const r = await engineMove(game.fen());
        if (alive) setEvalInfo({ cp: r.cp, mate: r.mate });
      } catch { /* ignore */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line
  }, []);

  const finish = useCallback((kind, text) => {
    setStatus("done");
    setVerdict({ kind, text });
    const mastered = kind === "mastered";
    onResult?.(pick, { mastered, movesPlayed: userMoves });
  }, [onResult, pick, userMoves]);

  // Detect terminal goal states after any move.
  const checkTerminal = useCallback(async () => {
    // Win by checkmate.
    if (game.isCheckmate()) {
      const loserToMove = sideToMoveNow();       // side just checkmated is to move
      const winner = loserToMove === "white" ? "black" : "white";
      if (wantWin && winner === trainerSide) return finish("mastered", "Checkmate — endgame converted! ♛");
      return finish("failed", "Checkmate — but not in your favour.");
    }
    // Draws: stalemate / insufficient / repetition / 50-move.
    if (game.isStalemate() || game.isInsufficientMaterial() || game.isThreefoldRepetition() || game.isDraw()) {
      if (!wantWin) return finish(slipped ? "slip" : "mastered", slipped ? tr("Drawn — held, but the eval slipped along the way.") : tr("Draw held — perfect technique! 🛡️"));
      return finish("failed", "The game was drawn — the win slipped away.");
    }
    return false;
  }, [game, wantWin, trainerSide, slipped, finish]);

  const opponentReply = useCallback(async () => {
    // Opponent = the side NOT trained. Let Stockfish pick its reply at the chosen
    // difficulty level, then refresh the eval readout from the trainee's POV.
    setStatus("thinking");
    try {
      const r = await engineMove(game.fen());
      if (!r.uci) { setStatus("play"); return null; }
      const bmv = game.move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4), promotion: r.uci.length > 4 ? r.uci[4] : undefined });
      if (bmv) { setHistory(h => [...h, { san: bmv.san, by: "bot", color: bmv.color, fen: game.fen(), from: bmv.from, to: bmv.to }]); setView(null); }
      setFen(game.fen());
      const done = await checkTerminal();
      if (done) return null;
      setEvalInfo({ cp: r.cp, mate: r.mate });
      setStatus("play");
      return r; // eval (trainer POV) after the reply — reused for slip detection
    } catch {
      setStatus("play");
      setVerdict({ kind: "slip", text: tr("Engine unavailable — check your connection and retry.") });
      return null;
    }
  }, [game, checkTerminal, engineMove]);

  const onUserMove = useCallback((from, to) => {
    if (status !== "play" || busy || view !== null) return false;
    if (sideToMoveNow() !== trainerSide) return false;
    const piece = game.get(from);
    const promotion = piece && piece.type === "p" && (to[1] === "8" || to[1] === "1") ? "q" : undefined;
    let mv;
    try { mv = game.move({ from, to, promotion }); } catch { return false; }
    if (!mv) return false;

    setHistory(h => [...h, { san: mv.san, by: "you", color: mv.color, fen: game.fen(), from: mv.from, to: mv.to }]);
    setView(null);
    setFen(game.fen());
    setUserMoves((n) => n + 1);
    setBusy(true);

    (async () => {
      try {
        const done = await checkTerminal();
        if (done) { setBusy(false); return; }
        // Stockfish replies and returns its eval (trainer POV). Detect a technique
        // slip: a would-be win no longer clearly winning, or a hold gone losing.
        const r = await opponentReply();
        if (r) {
          const winning = r.mate != null ? r.mate > 0 : (r.cp != null && r.cp > 150);
          const losing = r.mate != null ? r.mate < 0 : (r.cp != null && r.cp < -150);
          if (wantWin && !winning) setSlipped(true);
          if (!wantWin && losing) setSlipped(true);
        }
      } finally {
        setBusy(false);
      }
    })();
    return true;
  }, [status, busy, game, trainerSide, wantWin, checkTerminal, opponentReply, view]);

  // Engine read of the position from the trainee's POV (positive = good for you).
  const evalText = (() => {
    if (!evalInfo) return "…";
    if (evalInfo.mate != null) return tr("Mate in {v0}", { v0: Math.abs(evalInfo.mate) });
    if (evalInfo.cp == null) return "…";
    const p = (evalInfo.cp / 100).toFixed(1);
    return (evalInfo.cp > 0 ? "+" : "") + p;
  })();
  const evalTone = (() => {
    if (!evalInfo) return "accent";
    const v = evalInfo.mate != null ? (evalInfo.mate > 0 ? 9999 : -9999) : (evalInfo.cp || 0);
    if (v > 150) return "success";
    if (v < -150) return "danger";
    return "warning";
  })();
  const verdictTone = (kind) => (kind === "mastered" ? "success" : kind === "slip" ? "warning" : "danger");

  return (
    <div className="eg-pop-body">
      <div className="eg-board">
        <Chessboard
          position={!viewing ? fen : view < 0 ? pick.fen : history[view].fen}
          lastMove={at >= 0 ? { from: history[at].from, to: history[at].to } : null}
          boardWidth={boardW}
          orientation={trainerSide}
          draggable={status === "play" && !viewing}
          onDrop={onUserMove}
          resizable={false}
          coordinatesInside
          coordinateScale={boardW > 560 ? 0.6 : 1}
        />
      </div>
      <div className="eg-right">
        <div className="eg-right-in">
          <div className="eg-pop-head">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={onBack}>{tr("← Study")}</button>
          </div>
          <div className="egt-info">
            <span className="egt-goal" data-tone={goalTone(pick.goal)}>{GOAL_LABEL[pick.goal]}</span>
            {pick.idea ? <span>{pick.idea}</span> : null}
          </div>
          <p className="egt-text">
            {trainerSide === "white" ? tr("You play White.") : tr("You play Black.")}
            {wantWin ? tr(" Convert the win against Stockfish.") : tr(" Hold the draw against Stockfish.")}
          </p>
          {/* Difficulty — changes Stockfish's strength for the next reply. */}
          <div className="eg-levels" role="group" aria-label={tr("Level")}>
            {Object.entries(LEVELS).map(([key, cfg]) => (
              <button key={key} type="button" className="eg-level" aria-pressed={level === key}
                      onClick={() => setLevel(key)} disabled={status === "thinking"}>
                {cfg.label}
              </button>
            ))}
          </div>
          <div className="egt-eval" data-tone={evalTone}>
            <div className="egt-label">{tr("Stockfish eval (your side)")}</div>
            <div className="egt-eval-v">{status === "thinking" ? tr("Stockfish thinking…") : evalText}</div>
          </div>
          {/* Move notation — your moves + Stockfish's replies, in play order. */}
          <div className="egt-label">{tr("Moves")} {tr("· you vs Stockfish")}</div>
          <div className="egt-moves">
            {history.length === 0 ? (
              <span className="egt-wait">{tr("Make a move to begin.")}</span>
            ) : (
              (() => {
                // Numbered by each move's actual colour, so a black-to-move
                // start still numbers correctly (N… for black).
                const chips = [];
                for (let i = 0; i < history.length; i++) {
                  const m = history[i];
                  const isWhite = m.color === "w";
                  if (isWhite || i === 0) {
                    const no = history.slice(0, i + 1).filter(x => x.color === "w").length || 1;
                    chips.push(<span key={`n${i}`} className="egt-no">{no}{isWhite ? "." : "…"}</span>);
                  }
                  chips.push(
                    <button key={i} type="button" className={`egt-mv${m.by === "bot" ? " is-bot" : ""}`}
                            aria-current={at === i ? "true" : undefined} onClick={() => goPly(i)}
                            title={m.by === "you" ? tr("Your move") : tr("Stockfish reply")}>
                      {m.san}{m.by === "bot" ? " ⛃" : ""}
                    </button>
                  );
                }
                return chips;
              })()
            )}
          </div>

          {history.length > 0 && (
            <div className="eg-nav" data-testid="egt-play-nav">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => goPly(-1)} disabled={at < 0} title={tr("Start")} aria-label={tr("Start")}>⏮</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => goPly(at - 1)} disabled={at < 0} title={tr("Previous (←)")} aria-label={tr("Previous (←)")}>◀</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => goPly(at + 1)} disabled={!viewing} title={tr("Next (→)")} aria-label={tr("Next (→)")}>▶</button>
              <button type="button" className={`ui-btn ui-btn-sm ${viewing ? "ui-btn-primary" : "ui-btn-secondary"}`} onClick={() => setView(null)} disabled={!viewing} title={tr("Back to the current position")} aria-label={tr("Back to the current position")}>⏭</button>
            </div>
          )}
          {viewing && status !== "done" && <p className="egt-slip">{tr("Looking back — press ⏭ to return and keep playing.")}</p>}
          {slipped && status === "play" && (
            <p className="egt-slip">{tr("⚠️ Technique slipped — mastery won't be awarded this attempt.")}</p>
          )}
          {verdict && <div className="egt-verdict" data-tone={verdictTone(verdict.kind)}>{tr(verdict.text)}</div>}
          {status === "done" && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onBack}>{tr("← Back to study")}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Modal shell: study by default; switch to play; portal + overlay + close ───
function EndgameModal({ pick, onClose, onResult }) {
  const [mode, setMode] = useState("study"); // 'study' | 'play'
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="ui-theme eg-scrim" onClick={onClose}>
      <div className="ui-card eg-pop" role="dialog" aria-modal="true" aria-label={pick.title || tr("Endgame position")} onClick={(e) => e.stopPropagation()}>
        <div className="eg-pop-head">
          <span className="eg-pop-title"><span className="eg-pop-players">{pick.title || tr("Endgame position")}</span></span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon eg-close" onClick={onClose} aria-label={tr("Close (Esc)")} title={tr("Close (Esc)")}>✕</button>
        </div>
        {mode === "study"
          ? <StudyView pick={pick} onPlay={() => setMode("play")} />
          : <PlayView pick={pick} onResult={onResult} onBack={() => setMode("study")} />}
      </div>
    </div>,
    document.body
  );
}

// ── Main trainer (band → list → play) ────────────────────────────────────────
export default function EndgameTrainer({ emptyFallback = null }) {
  const [data, setData] = useState(null);   // { families, walletXp, freeAccess, ... }
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const [family, setFamily] = useState(null); // active family key (list view)
  const [playing, setPlaying] = useState(null); // pick being played
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [pos, prog] = await Promise.all([
        api.get("/api/endgame-trainer/positions"),
        api.get("/api/endgame-trainer/progress").catch(() => ({ data: { picks: {} } })),
      ]);
      setData(pos.data);
      setProgress(prog.data?.picks || {});
    } catch {
      setData({ families: {}, walletXp: 0 });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const familyKeys = useMemo(() => Object.keys(data?.families || {}), [data]);
  const masteredCount = useCallback((picks) => picks.filter((p) => progress[String(p._id)]?.mastered).length, [progress]);

  const unlock = async (pick) => {
    setError("");
    try {
      await api.post(`/api/endgame-trainer/${pick._id}/unlock`);
      await load();
    } catch (e) {
      const d = e.response?.data;
      setError(d?.message === "Not enough XP." ? tr("Not enough XP — needs {xpPrice}, you have {walletXp}.", { xpPrice: d.xpPrice, walletXp: d.walletXp }) : (d?.message || "Could not unlock."));
    }
  };

  const recordResult = async (pick, { mastered, movesPlayed }) => {
    try {
      await api.post(`/api/endgame-trainer/${pick._id}/result`, { mastered, movesPlayed });
      load(); // refresh mastery ticks
    } catch { /* non-critical */ }
  };

  if (loading) return null;
  // Nothing curated yet. Embedded in a page (as a band) that means render nothing;
  // on its OWN page a blank screen looks broken, so callers can pass a fallback.
  if (!data || familyKeys.length === 0) return emptyFallback || null;

  // ── LIST VIEW (one family) ──
  if (family) {
    const picks = data.families[family] || [];
    return (
      <div className="ui-card egt-band">
        <div className="egt-band-head">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setFamily(null)}>{tr("← Endgame Mastery")}</button>
          <h2 className="egt-band-title"><span className="eg-glyph-font">{FAMILY_ICON[family]}</span> {tr(FAMILY_LABEL[family])} {tr("endgames")}</h2>
        </div>
        <p className="egt-band-sub">{tr("Study the perfect technique for each — then play it out vs Stockfish at Easy, Medium or Hard. Master = convert without the eval ever slipping.")}</p>
        {error && <p className="egt-err" role="alert">{error}</p>}
        <ul className="egt-list">
          {picks.map((p) => {
            const prog = progress[String(p._id)];
            const mastered = !!prog?.mastered;
            const short = data.walletXp < p.xpPrice;
            return (
              <li key={p._id} className="egt-row">
                <span className="egt-row-icon" aria-hidden="true">{mastered ? "✅" : (p.locked ? "🔒" : "🎯")}</span>
                <div className="egt-row-body">
                  <p className="egt-row-title">{p.title || tr("Endgame position")}</p>
                  <p className="egt-row-sub">
                    <span className="egt-goal" data-tone={goalTone(p.goal)}>{GOAL_LABEL[p.goal]}</span>
                    {p.idea ? <span>{p.idea}</span> : null}
                    {prog?.attempts ? <span>· {prog.attempts === 1 ? tr("1 attempt") : tr("{n} attempts", { n: prog.attempts })}</span> : null}
                  </p>
                </div>
                {p.locked ? (
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={short} onClick={() => unlock(p)}
                          title={short ? tr("Not enough XP") : tr("Unlock with XP")}>
                    {tr("🔓 Unlock ({xp} XP)", { xp: p.xpPrice })}
                  </button>
                ) : (
                  <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => setPlaying(p)}>{mastered ? tr("Review") : tr("Study ▶")}</button>
                )}
              </li>
            );
          })}
        </ul>
        {playing && <EndgameModal pick={playing} onClose={() => setPlaying(null)} onResult={recordResult} />}
      </div>
    );
  }

  // ── BAND VIEW (family cards) ──
  return (
    <div className="ui-card egt-band">
      <div className="egt-band-head">
        <span className="egt-ribbon">{tr("⭐ PREMIUM")}</span>
        <h2 className="egt-band-title">{tr("Endgame Mastery — Study the Best Positions")}</h2>
      </div>
      <p className="egt-band-sub">{tr("Hand-picked positions worth knowing. Study the perfect line, explore with Stockfish, then play it out vs perfect defense.")}</p>
      {data.coach && !data.coach.subscribed && data.coach.free && (
        <div className="egt-trial">
          🎁 <strong>{tr("Coach free trial")}</strong> {tr("— premium endgames are free for you for")}
          {" "}<strong>{data.coach.daysLeft} {tr("more day")}{data.coach.daysLeft === 1 ? "" : "s"}</strong>.{" "}
          {tr("After that you can still open them by spending XP, or")}{" "}
          <a href="/coach/subscription">{tr("subscribe")}</a>{" "}
          {tr("to keep them free.")}
        </div>
      )}
      <ul className="egt-grid">
        {familyKeys.map((fam) => {
          const picks = data.families[fam] || [];
          const done = masteredCount(picks);
          return (
            <li key={fam}>
              <button type="button" className="egt-card" onClick={() => setFamily(fam)}>
                <span className="egt-card-glyph eg-glyph-font" aria-hidden="true">{FAMILY_ICON[fam]}</span>
                <span className="egt-card-icon eg-glyph-font" aria-hidden="true">{FAMILY_ICON[fam]}</span>
                <span className="egt-card-label">{tr(FAMILY_LABEL[fam])} {tr("endgames")}</span>
                <span className="egt-card-count">{picks.length}<span>{tr("to master")}</span></span>
                <span className="egt-card-hint">{done > 0 ? tr("✅ {done} mastered · Train →", { done }) : tr("Train →")}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
