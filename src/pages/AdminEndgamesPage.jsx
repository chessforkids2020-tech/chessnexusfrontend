// src/pages/AdminEndgamesPage.jsx
//
// Admin "Endgames" browser. Shows endgames extracted from the master PGN
// collection, grouped into 8 families (pawn, knight, bishop, bishop+knight,
// rook, queen, queen+rook, other/mixed).
//
//   Landing            -> 8 family cards with counts ("Show all" per card)
//   Click a family     -> paginated list of games (white/black/year/result)
//   Click a game row    -> board modal with move navigation
//
// Data is static JSON served from the backend public folder:
//   GET /api/public/endgames/index.json     -> { families: [{family,label,count,file}], total }
//   GET /api/public/endgames/<family>.json   -> [ { white, black, year, result, fen,
//                                                   startFen, moves[], endgamePly, ... } ]
//
// Each record carries startFen + an SAN moves[] array, so the board can replay
// the moves before AND after the endgame position; endgamePly is the index in
// moves[] where the endgame begins (board opens there).
import React, { useEffect, useMemo, useState, useCallback, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Chess } from "chess.js";
import api from "../api";
import Chessboard from "../components/Chessboard";
import stockfishService from "../services/stockfishService";
import { useAuth } from "../contexts/AuthContext";
import "../css/endgames.css";
import { t as tr } from "../i18n/LanguageContext";

// ── Engine analysis helpers (shared style with GameReplay's Stockfish panel) ──
// The bundled WASM is now Stockfish 18 (public/stockfish.js — lite-single build).
const ENGINE_LABEL = "Stockfish";
const ENGINE_DEPTH = 18;
// Depth for the per-square evaluations. Lower than ENGINE_DEPTH because this
// runs ONE SEARCH PER DESTINATION — an endgame queen can reach ~20 squares, so
// depth 18 would leave a click thinking for the best part of a minute. Matches
// the analysis board (GameReplay.jsx) so the numbers agree between the two.
const SQUARE_EVAL_DEPTH = 12;
const ENGINE_LINES = 3;

// Score (relative to side-to-move) → White-perspective string: "+1.20", "-M2".
function formatEval(line, sideToMove) {
  const sign = sideToMove === "w" ? 1 : -1;
  if (line.scoreType === "mate") {
    const m = line.score * sign;
    return (m > 0 ? "+" : "") + "M" + Math.abs(m);
  }
  const cp = (line.score * sign) / 100;
  return (cp > 0 ? "+" : "") + cp.toFixed(2);
}

// ── Material matching ───────────────────────────────────────────────────────
// Signature of a position's material, e.g. 'KRPvKR'. Used to open the exact
// endgame a student lost rather than its whole family. Kept in step with
// backend/services/endgameMatch.js.
const MAT_ORDER = 'KQRBNP';
function materialSignature(fen) {
  const board = String(fen || '').split(' ')[0];
  const w = [], b = [];
  for (const c of board) {
    if (c >= 'A' && c <= 'Z') w.push(c);
    else if (c >= 'a' && c <= 'z') b.push(c.toUpperCase());
  }
  const srt = (a) => a.sort((x, y) => MAT_ORDER.indexOf(x) - MAT_ORDER.indexOf(y)).join('');
  return `${srt(w)}v${srt(b)}`;
}
// How closely two positions match, 0-5. Kept in step with matchScore() in
// backend/services/endgameMatch.js.
//
// Exact material is too strict on its own: a perfectly ordinary rook + 3 pawns
// vs rook + 4 pawns has NO exact match in the 400-position rook pool. So it
// degrades through steps that keep the lesson — most importantly level 4, the
// same pawn DEFICIT, since being a pawn down is the same problem at 3-v-4 as at
// 5-v-6.
function pawnCounts(sig) {
  const [w, b] = String(sig).split('v');
  const n = (x) => (x.match(/P/g) || []).length;
  return [n(w), n(b)];
}
function pieceSkeleton(sig) { return String(sig).replace(/P/g, ''); }

function materialMatchScore(a, b) {
  if (a === b) return 5;
  const [bw, bb] = String(b).split('v');
  const mirrored = `${bb}v${bw}`;
  const sameSkel = pieceSkeleton(a) === pieceSkeleton(b);
  const mirrorSkel = pieceSkeleton(a) === pieceSkeleton(mirrored);

  if (sameSkel) {
    const [aw, ab] = pawnCounts(a);
    const [pw, pb] = pawnCounts(b);
    if (aw - ab === pw - pb) return 4;                              // same imbalance
    if (Math.abs(aw - pw) <= 1 && Math.abs(ab - pb) <= 1) return 2; // similar pawn count
    return 1;
  }
  if (mirrorSkel) {
    const [aw, ab] = pawnCounts(a);
    const [mw, mb] = pawnCounts(mirrored);
    if (aw - ab === mw - mb) return 3;
    return 1;
  }
  return 0;
}

// UCI principal variation → readable SAN with move numbers, from `fen`.
function pvToSan(fen, pv, maxPlies = 8) {
  try {
    const c = new Chess(fen);
    const out = [];
    for (let i = 0; i < Math.min(pv.length, maxPlies); i++) {
      const uci = pv[i];
      const moveNo = c.moveNumber();
      const whiteToMove = c.turn() === "w";
      const mv = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!mv) break;
      if (whiteToMove) out.push(`${moveNo}.${mv.san}`);
      else if (out.length === 0) out.push(`${moveNo}...${mv.san}`);
      else out.push(mv.san);
    }
    return out.join(" ");
  } catch {
    return "";
  }
}

// Live Stockfish panel: top-N lines for `fen` with White-perspective evals and
// the best continuation (SAN). Re-analyses whenever `fen` changes.
function EnginePanel({ fen, numLines = ENGINE_LINES }) {
  const [lines, setLines] = useState([]);
  const [depth, setDepth] = useState(0);
  const [status, setStatus] = useState("init"); // init | thinking | done | error
  const reqIdRef = useRef(0);
  const sideToMove = (fen || "").split(" ")[1] === "b" ? "b" : "w";

  useEffect(() => {
    let cancelled = false;
    const myReq = ++reqIdRef.current;
    (async () => {
      try {
        if (!stockfishService.isReady()) {
          setStatus("init");
          await stockfishService.init();
        }
        if (cancelled || myReq !== reqIdRef.current) return;
        setLines([]);
        setDepth(0);
        setStatus("thinking");
        await stockfishService.analyzePosition(fen, {
          depth: ENGINE_DEPTH,
          multipv: numLines,
          onUpdate: ({ depth: d, lines: ls }) => {
            if (cancelled || myReq !== reqIdRef.current) return;
            setDepth(d);
            setLines(ls);
          },
        });
        if (cancelled || myReq !== reqIdRef.current) return;
        setStatus("done");
      } catch {
        if (!cancelled && myReq === reqIdRef.current) setStatus("error");
      }
    })();
    return () => { cancelled = true; stockfishService.stop(); };
  }, [fen, numLines]);

  return (
    <div className="eg-engine">
      <div className="eg-engine-head">
        <span className="eg-engine-name">🐟 {ENGINE_LABEL}</span>
        <span className="eg-engine-depth">
          {status === "error" ? tr("unavailable") : status === "init" ? tr("loading…") : tr("depth {d}/{max}", { d: depth, max: ENGINE_DEPTH })}
        </span>
      </div>
      {status === "error" ? (
        <div className="eg-engine-empty">{tr("Engine could not start in this browser.")}</div>
      ) : lines.length === 0 ? (
        <div className="eg-engine-empty">{tr("Analysing…")}</div>
      ) : (
        lines.slice(0, numLines).map((ln) => {
          const ev = formatEval(ln, sideToMove);
          return (
            <div key={ln.k} className="eg-engine-line">
              <span className={`eg-engine-ev${ev.startsWith("-") ? " is-neg" : ""}`}>{ev}</span>
              <span className="eg-engine-pv">{pvToSan(fen, ln.pv)}</span>
            </div>
          );
        })
      )}
    </div>
  );
}

// The static files live under the backend's public mount.
const BASE = "/api/public/endgames";

const FAMILY_ICON = {
  pawn: "♙",
  knight: "♘",
  bishop: "♗",
  bishop_knight: "♗♘",
  rook: "♖",
  queen: "♕",
  queen_rook: "♕♖",
  other_mixed: "♚",
};


const PAGE_SIZE = 24;

// The tone of a result tag.
const RESULT_TONE = { "White won": "success", "Black won": "accent", Draw: "warning" };

// The board pop-up's right column width (css/endgames.css --eg-right-w).
const EG_RIGHT_W = 360;

// ── Board modal: replay startFen + moves[], open at endgamePly ───────────────
// `initialMoves` ([{ from, to, promotion }]) are played from the endgame
// position as soon as the board opens: the Study page's endgame board hands
// over the move the student already made there.
function EndgameModal({ game, onClose, compact = false, isAdmin = false, initialMoves = null }) {
  // Build the list of FENs once from startFen + SAN moves.
  const fens = useMemo(() => {
    const out = [{ fen: game.startFen, san: "Start" }];
    try {
      const c = new Chess(game.startFen);
      for (const san of game.moves || []) {
        const mv = c.move(san, { sloppy: true });
        out.push({ fen: c.fen(), san: mv ? mv.san : san });
      }
    } catch {
      // If replay fails for any reason, fall back to just the endgame FEN.
      return [{ fen: game.fen, san: "Endgame" }];
    }
    return out;
  }, [game]);

  // Engine analysis panel toggle (Analyze button).
  const [analyzing, setAnalyzing] = useState(false);

  // ── Square evaluations ────────────────────────────────────────────────────
  // Click a piece and every square it can reach shows the eval AFTER moving
  // there, so a learner can see which squares hold the win and which throw it
  // away — the single most useful thing to see in an endgame, where one rook
  // file or one king square decides the result.
  //
  // Same approach as the analysis board (see GameReplay.jsx): one short search
  // per destination rather than MultiPV, which ranks the best moves in the
  // WHOLE position and would not guarantee a given quiet square appears.
  //
  // Deliberately NOT available during a play-out. That mode is the plain
  // challenge — labelling every square with its eval would hand over the
  // answer, and it would fight the same shared engine that is picking the
  // opponent's reply.
  const [squareEvalsOn, setSquareEvalsOn] = useState(() => {
    try { return localStorage.getItem("egSquareEvals") === "true"; } catch { return false; }
  });
  const toggleSquareEvals = useCallback(() => {
    setSquareEvalsOn((prev) => {
      const next = !prev;
      try { localStorage.setItem("egSquareEvals", String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [selection, setSelection] = useState(null);   // { from, targets }
  const [squareEvals, setSquareEvals] = useState({});
  const [evalBusy, setEvalBusy] = useState(false);
  const evalRunRef = useRef(0);

  // ── Play vs Stockfish (20 XP unlock; free for coaches & supporters) ────────
  // Deliberately NO best-move hints here — this is "play it out", not a lesson.
  // The premium trainer keeps the coaching aids; this is the plain challenge.
  const [playAccess, setPlayAccess] = useState(null);  // {playable,free,unlocked,xpPrice,walletXp}
  const [playing, setPlaying] = useState(false);
  const [playSide, setPlaySide] = useState("w");       // colour the user plays
  const [playLevel, setPlayLevel] = useState("medium");
  const [playThinking, setPlayThinking] = useState(false);
  const [playMsg, setPlayMsg] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  // Own game object so play-out never mutates the replay tree above.
  const playRef = useRef(null);
  const [playFen, setPlayFen] = useState(null);
  const [playHistory, setPlayHistory] = useState([]);   // [{san, by, fen, from, to}]
  // Stepping back through a play-out: null = the live position, -1 = the
  // starting position, n = after ply n. Any new move snaps back to live.
  const [playView, setPlayView] = useState(null);
  const playStartFenRef = useRef(null);
  const [playOver, setPlayOver] = useState(null);       // result text
  // Squares of the move just played, so the board can highlight it during a
  // play-out. Without this you cannot see what the engine just moved — the
  // pieces simply appear somewhere new, which is disorienting in an endgame
  // where a single pawn move decides the position.
  const [playLastMove, setPlayLastMove] = useState(null);  // {from, to} | null

  // Same difficulty ladder as the premium trainer, so "Hard" means one thing.
  const PLAY_LEVELS = {
    easy:   { label: "Easy",   skill: 3,  depth: 6,  moveTime: 300 },
    medium: { label: "Medium", skill: 9,  depth: 10, moveTime: 600 },
    hard:   { label: "Hard",   skill: 18, depth: 16, moveTime: 1000 },
  };

  // Admin "Add to Trainer" form — captures the CURRENTLY SHOWN board position as a
  // premium play-out endgame pick (goal/side/title/idea/xpPrice).
  const [showTrainerForm, setShowTrainerForm] = useState(false);
  const [tf, setTf] = useState({ family: "rook", goal: "white_win", side: "white", title: "", idea: "", xpPrice: 0 });
  const [tfMsg, setTfMsg] = useState("");
  const [tfBusy, setTfBusy] = useState(false);

  // ── Analysis tree ──────────────────────────────────────────────────────────
  // Everything (the game's main line + the student's variations) lives in one
  // move tree. A node = one move and the position it produces; the root is the
  // start position (no move). The game's moves seed the main line as the first
  // child chain. Students can branch off ANY node, to any depth — a true tree.
  // This is in-memory only: nothing is saved, reload/close discards it.
  //
  // node: { id, san, fen, from, to, parentId, childIds: [] }
  // root: { id: "root", san: null, fen: startFen, parentId: null, childIds: [] }
  const endgameFenIndex = Math.min(fens.length - 1, (game.endgamePly ?? 0) + 1);
  const [tree, setTree] = useState(null);
  const [currentId, setCurrentId] = useState("root"); // node shown on the board
  const seqRef = useRef(0);

  // Build the tree once (and rebuild if the game changes).
  useEffect(() => {
    const startFen = fens[0].fen;
    const nodes = { root: { id: "root", san: null, fen: startFen, from: null, to: null, parentId: null, childIds: [] } };
    let parentId = "root";
    let prevFen = startFen;
    let endgameNodeId = "root";
    seqRef.current = 0;
    for (let i = 1; i < fens.length; i++) {
      const id = `m${seqRef.current++}`;
      let from = null, to = null;
      try {
        const c = new Chess(prevFen);
        const mv = c.move(fens[i].san, { sloppy: true });
        if (mv) { from = mv.from; to = mv.to; }
      } catch { /* keep nulls */ }
      nodes[id] = { id, san: fens[i].san, fen: fens[i].fen, from, to, parentId, childIds: [] };
      nodes[parentId].childIds.push(id);
      if (i === endgameFenIndex) endgameNodeId = id;
      parentId = id;
      prevFen = fens[i].fen;
    }
    // Moves handed over from elsewhere (the Study page): follow the game's own
    // move when it is the same, otherwise branch off as a user variation.
    let openAt = endgameNodeId;
    for (const m of initialMoves || []) {
      try {
        const c = new Chess(nodes[openAt].fen);
        const mv = c.move({ from: m.from, to: m.to, promotion: m.promotion || "q" });
        if (!mv) break;
        const same = nodes[openAt].childIds.find((cid) => nodes[cid].san === mv.san);
        if (same) { openAt = same; continue; }
        const id = `u${seqRef.current++}`;
        nodes[id] = { id, san: mv.san, fen: c.fen(), from: mv.from, to: mv.to, parentId: openAt, childIds: [] };
        nodes[openAt].childIds.push(id);
        openAt = id;
      } catch { break; }
    }
    setTree({ nodes, endgameNodeId });
    setCurrentId(openAt); // open at the endgame position (or after the handed-over moves)
  }, [fens, endgameFenIndex, initialMoves]);

  // The node currently shown on the board.
  const nodes = tree?.nodes || { root: { id: "root", san: null, fen: fens[0].fen, from: null, to: null, parentId: null, childIds: [] } };
  const current = nodes[currentId] || nodes.root;

  // Ask the server whether this user may play the CURRENT position out. Runs
  // whenever the board moves, because the unlock is per position, not per game.
  useEffect(() => {
    let alive = true;
    if (!current?.fen) return;
    (async () => {
      try {
        const r = await api.get("/api/endgame-play/status", { params: { fen: current.fen } });
        if (alive) setPlayAccess(r.data);
      } catch {
        if (alive) setPlayAccess(null);
      }
    })();
    return () => { alive = false; };
  }, [current?.fen]);

  // Spend 20 XP to unlock play-out on this position.
  const unlockPlay = useCallback(async () => {
    if (unlockBusy) return;
    setUnlockBusy(true); setPlayMsg("");
    try {
      const r = await api.post("/api/endgame-play/unlock", { fen: current.fen });
      setPlayAccess((p) => ({ ...(p || {}), ...r.data, free: p?.free || false }));
      setPlayMsg("Unlocked — play it out!");
    } catch (e) {
      const d = e?.response?.data;
      setPlayMsg(
        d?.shortfall != null
          ? `Not enough XP — you need ${d.shortfall} more.`
          : d?.message || "Could not unlock."
      );
    } finally {
      setUnlockBusy(false);
    }
  }, [current?.fen, unlockBusy]);

  // Terminal states, described from the user's point of view.
  // Declared BEFORE playEngineReply, which calls it.
  const checkPlayOver = useCallback((g) => {
    if (g.isCheckmate()) {
      // The side to move has been mated, so the WINNER is the other one.
      const loser = g.turn();
      setPlayOver(loser === playSide ? "Checkmate — you lost." : "Checkmate — you won! ♛");
      return true;
    }
    if (g.isStalemate()) { setPlayOver("Stalemate — drawn."); return true; }
    if (g.isInsufficientMaterial()) { setPlayOver("Draw — insufficient material."); return true; }
    if (g.isDraw()) { setPlayOver("Draw (50-move or repetition)."); return true; }
    return false;
  }, [playSide]);

  // Engine reply for the side the user is NOT playing.
  const playEngineReply = useCallback(async (g) => {
    setPlayThinking(true);
    try {
      if (!stockfishService.isReady()) {
        try { await stockfishService.init(); } catch { /* reported below */ }
      }
      const cfg = PLAY_LEVELS[playLevel] || PLAY_LEVELS.medium;
      const r = await stockfishService.getBestMove(g.fen(), {
        skill: cfg.skill, depth: cfg.depth, moveTime: cfg.moveTime,
      });
      if (!r?.bestMove) { setPlayMsg("Engine unavailable — try again."); return; }
      const mv = g.move({
        from: r.bestMove.slice(0, 2),
        to: r.bestMove.slice(2, 4),
        promotion: r.bestMove.length > 4 ? r.bestMove[4] : undefined,
      });
      if (mv) {
        setPlayHistory((h) => [...h, { san: mv.san, by: "bot", fen: g.fen(), from: mv.from, to: mv.to }]);
        setPlayView(null);
        setPlayLastMove({ from: mv.from, to: mv.to });
      }
      setPlayFen(g.fen());
      checkPlayOver(g);
    } catch {
      setPlayMsg("Engine error — try again.");
    } finally {
      setPlayThinking(false);
    }
  }, [playLevel]);

  // Start playing from whatever position is on the board right now.
  const startPlay = useCallback(async () => {
    const g = new Chess(current.fen);
    playRef.current = g;
    const side = g.turn();          // the user takes the side to move
    setPlaySide(side);
    setPlayFen(g.fen());
    setPlayHistory([]);
    setPlayView(null);
    playStartFenRef.current = g.fen();
    setPlayOver(null);
    setPlayMsg("");
    setPlayLastMove(null);   // nothing has been played from this position yet
    setPlaying(true);

    // Tell the server an endgame was practised. Play-out runs entirely in the
    // browser (client-side Stockfish, no round trip), so without this the server
    // never learns it happened and the practice streak's endgame requirement
    // could only ever be met from the PREMIUM trainer — playing a rook or pawn
    // endgame here counted for nothing.
    // Fire-and-forget: a failure must not interrupt the game.
    api.post("/api/endgame-play/played", { fen: current.fen }).catch(() => {});
  }, [current?.fen]);

  // A user move during play-out, followed by the engine's reply.
  const onPlayDrop = useCallback((from, to) => {
    const g = playRef.current;
    if (!g || playOver || playThinking || playView !== null) return false;
    if (g.turn() !== playSide) return false;
    const piece = g.get(from);
    const promotion = piece && piece.type === "p" && (to[1] === "8" || to[1] === "1") ? "q" : undefined;
    let mv;
    try { mv = g.move({ from, to, promotion }); } catch { return false; }
    if (!mv) return false;
    setPlayHistory((h) => [...h, { san: mv.san, by: "you", fen: g.fen(), from: mv.from, to: mv.to }]);
    setPlayView(null);
    setPlayFen(g.fen());
    setPlayLastMove({ from: mv.from, to: mv.to });
    if (checkPlayOver(g)) return true;
    playEngineReply(g);
    return true;
  }, [playOver, playThinking, playSide, checkPlayOver, playEngineReply, playView]);

  // What the board shows during a play-out: live, or an earlier position.
  const playViewing = playing && playView !== null;
  const playShownFen = !playViewing ? playFen
    : playView < 0 ? playStartFenRef.current : playHistory[playView]?.fen;
  const playShownLast = !playViewing ? playLastMove
    : playView < 0 ? null : { from: playHistory[playView].from, to: playHistory[playView].to };
  const lastPly = playHistory.length - 1;
  const playAt = playView === null ? lastPly : playView;   // ply the board shows
  const playGo = useCallback((i) => {
    const last = playHistory.length - 1;
    setPlayView(i >= last ? null : Math.max(-1, i));
  }, [playHistory.length]);
  // Move numbers from the start position (the user may be Black at move 57).
  const playStart = (playStartFenRef.current || "").split(" ");
  const playStartBlack = playStart[1] === "b";
  const playStartNo = parseInt(playStart[5], 10) || 1;
  const plyLabel = (i) => {
    const k = i + (playStartBlack ? 1 : 0);
    const no = playStartNo + Math.floor(k / 2);
    if (k % 2 === 0) return `${no}.`;
    return i === 0 ? `${no}…` : "";
  };
  const endgameNodeId = tree?.endgameNodeId || "root";

  const shownFen = current.fen;
  const shownLastMove = current.from && current.to ? { from: current.from, to: current.to } : null;

  // Evaluate every square the selected piece can reach.
  //
  // Sequential, not parallel: stockfishService is a shared SINGLETON with one
  // worker, so concurrent calls would each stop() the previous one and return
  // nothing. Results are written as they arrive so the numbers fill in
  // progressively instead of the board sitting blank.
  useEffect(() => {
    if (!squareEvalsOn || playing || !selection || selection.targets.length === 0) {
      setSquareEvals({});
      setEvalBusy(false);
      return undefined;
    }

    const run = ++evalRunRef.current;
    let cancelled = false;

    // Mark every target pending immediately, so the click visibly does
    // something rather than nothing happening for a second or two.
    setSquareEvals(
      Object.fromEntries(selection.targets.map((sq) => [sq, { pending: true }]))
    );
    setEvalBusy(true);

    (async () => {
      try {
        if (!stockfishService.isReady()) await stockfishService.init();
        if (cancelled || run !== evalRunRef.current) return;

        for (const target of selection.targets) {
          if (cancelled || run !== evalRunRef.current) return;

          let afterFen = null;
          let mated = false;
          try {
            const probe = new Chess(shownFen);
            // promotion:'q' — a promotion square is otherwise an illegal move
            // here and would silently get no number. Pawn endgames make this
            // the common case, not an edge case.
            const mv = probe.move({ from: selection.from, to: target, promotion: "q" });
            if (!mv) continue;
            afterFen = probe.fen();
            mated = probe.isCheckmate();
          } catch { continue; }

          if (mated) {
            if (!cancelled && run === evalRunRef.current) {
              setSquareEvals((prev) => ({ ...prev, [target]: { text: "#", score: 99 } }));
            }
            continue;
          }

          let res = null;
          try {
            res = await stockfishService.analyzePosition(afterFen, {
              depth: SQUARE_EVAL_DEPTH,
              multipv: 1,
            });
          } catch { /* leave this square unlabelled */ }

          if (cancelled || run !== evalRunRef.current) return;

          const line = res?.lines?.[0];
          if (!line) {
            setSquareEvals((prev) => {
              const next = { ...prev };
              delete next[target];
              return next;
            });
            continue;
          }

          // SIGN: the engine scores from the side to move, and after our
          // candidate move that is the OPPONENT. Negating gives the number from
          // the mover's point of view — without it, winning squares would be
          // labelled losing and vice versa.
          let text;
          let score;
          if (line.scoreType === "mate") {
            const m = -line.score;
            text = (m > 0 ? "#" : "-#") + Math.abs(m);
            score = m > 0 ? 99 : -99;
          } else {
            score = -line.score / 100;
            text = (score > 0 ? "+" : "") + score.toFixed(1);
          }

          setSquareEvals((prev) => ({ ...prev, [target]: { text, score } }));
        }
      } finally {
        if (!cancelled && run === evalRunRef.current) setEvalBusy(false);
      }
    })();

    return () => {
      cancelled = true;
      // Only stop if a newer run has not already claimed the shared engine.
      if (run === evalRunRef.current) stockfishService.stop();
    };
  }, [squareEvalsOn, playing, selection, shownFen]);

  // Navigate to any node by id (clicking a move in the tree).
  const goTo = useCallback((id) => { if (nodes[id]) setCurrentId(id); }, [nodes]);

  // Step back to the parent.
  const goBack = useCallback(() => {
    const p = nodes[currentId]?.parentId;
    if (p) setCurrentId(p);
  }, [nodes, currentId]);

  // Step forward along the CURRENT branch: the first child (main continuation of
  // whatever line we're on).
  const goForward = useCallback(() => {
    const child = nodes[currentId]?.childIds?.[0];
    if (child) setCurrentId(child);
  }, [nodes, currentId]);

  // Jump to the very start (root) / to the end of the current branch (keep taking
  // the first child until a leaf).
  const goStart = useCallback(() => setCurrentId("root"), []);
  const goEnd = useCallback(() => {
    let id = currentId;
    let guard = 0;
    while (nodes[id]?.childIds?.[0] && guard++ < 1000) id = nodes[id].childIds[0];
    setCurrentId(id);
  }, [nodes, currentId]);

  const hasParent = !!nodes[currentId]?.parentId;
  const hasChild = !!nodes[currentId]?.childIds?.[0];

  // Half-move count from root to a node (root = 0) — used to print "12." / "12...".
  const plyOf = useCallback((id) => {
    let n = 0, cur = id;
    let guard = 0;
    while (nodes[cur]?.parentId && guard++ < 2000) { n++; cur = nodes[cur].parentId; }
    return n;
  }, [nodes]);

  // A single clickable move token (with move number when appropriate).
  const MoveToken = ({ id, forceNumber }) => {
    const node = nodes[id];
    if (!node) return null;
    const ply = plyOf(id);
    const isWhiteMove = ply % 2 === 1; // ply 1 = white's 1st move
    const moveNo = Math.ceil(ply / 2);
    const showNumber = forceNumber || isWhiteMove;
    const numberLabel = showNumber ? `${moveNo}${isWhiteMove ? "." : "..."}` : "";
    const active = id === currentId;
    return (
      <button type="button" className="eg-mv" aria-current={active ? "true" : undefined} onClick={() => goTo(id)}>
        {numberLabel && <span className="eg-mv-no">{numberLabel}</span>}
        {node.san}
        {id === endgameNodeId ? " ⚑" : ""}
      </button>
    );
  };

  // Render a line starting at `startId` and following first-children (the "main"
  // continuation of this line). Wherever a node has extra children, those branch
  // off as indented sub-lines (recursively → a full tree; each nested sub-line
  // indents a little more).
  const renderLine = (startId) => {
    const tokens = [];
    let id = startId;
    let needNumber = true; // first token in a line always prints its number
    let guard = 0;
    while (id && guard++ < 4000) {
      const node = nodes[id];
      if (!node) break;
      tokens.push(<MoveToken key={id} id={id} forceNumber={needNumber} />);
      needNumber = false;

      const children = node.childIds || [];
      // Sub-lines: every child except the first (the first continues THIS line).
      if (children.length > 1) {
        for (let k = 1; k < children.length; k++) {
          const subId = children[k];
          tokens.push(<div key={`sub-${subId}`} className="eg-line-sub">{renderLine(subId)}</div>);
        }
        // After printing sub-lines, the next main token needs its number again.
        needNumber = true;
      }
      id = children[0]; // continue down the main child
    }
    return <span>{tokens}</span>;
  };

  // Make a user move from the current position. If a child with the same SAN
  // already exists, just follow it (don't duplicate). Otherwise add a new branch.
  // Returns false for illegal moves so the board snaps back.
  const onUserMove = useCallback((from, to, promotion) => {
    try {
      const c = new Chess(current.fen);
      const mv = c.move({ from, to, promotion: promotion || "q" });
      if (!mv) return false;
      const newFen = c.fen();
      setTree((prev) => {
        if (!prev) return prev;
        const next = { ...prev, nodes: { ...prev.nodes } };
        const parent = { ...next.nodes[current.id] };
        // Re-use an existing identical child if present.
        const existing = parent.childIds.map((cid) => next.nodes[cid]).find((n) => n && n.san === mv.san);
        if (existing) {
          next.nodes[parent.id] = parent;
          queueMicrotask(() => setCurrentId(existing.id));
          return next;
        }
        const id = `u${seqRef.current++}`;
        next.nodes[id] = { id, san: mv.san, fen: newFen, from: mv.from, to: mv.to, parentId: parent.id, childIds: [] };
        parent.childIds = [...parent.childIds, id];
        next.nodes[parent.id] = parent;
        queueMicrotask(() => setCurrentId(id));
        return next;
      });
      return true;
    } catch {
      return false;
    }
  }, [current]);

  // Board size, from the screen. Desktop: as tall as the pop-up allows after
  // its header and padding, leaving room for the right column. Phones and
  // tablets: the pop-up's full width (the moves go under the board).
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useLayoutEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const isPhone = vp.w <= 1024;
  // Desktop: the board starts at the pop-up's top edge (the chips sit in the
  // right column) and the tool row (BAR) sits under it.
  const BAR = 34, PAD = 24, SCRIM = 24, GAP = 12;
  const trainerFormH = isAdmin && showTrainerForm ? 150 : 0;
  const boardWidth = isPhone
    ? Math.max(240, Math.min(732, vp.w - 50, vp.h - 120))
    : Math.max(320, Math.floor(Math.min(vp.h - SCRIM - PAD - BAR - 8 - trainerFormH, vp.w * 0.98 - PAD - GAP - EG_RIGHT_W, 900)));

  // Tool row under the board: flip + copy FEN.
  const [flipped, setFlipped] = useState(false);
  const [copied, setCopied] = useState(false);
  const boardFen = playing && playShownFen ? playShownFen : shownFen;
  const copyFen = useCallback(async () => {
    try { await navigator.clipboard.writeText(boardFen); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  }, [boardFen]);
  // Reset: back to the endgame position (or restart the play-out).
  const resetBoard = useCallback(() => {
    setSelection(null);
    if (playing) startPlay(); else setCurrentId(endgameNodeId);
  }, [playing, startPlay, endgameNodeId]);

  const orientation = useMemo(() => {
    // Orient toward the side to move at the endgame position for a natural view.
    const parts = (game.fen || "").split(" ");
    return parts[1] === "b" ? "black" : "white";
  }, [game.fen]);

  // Arrow keys step along the current branch; Esc closes.
  // Disabled while playing: the arrows walk the GAME's moves, so they would both
  // reveal the winning continuation and yank the board away mid-game. Esc still
  // closes the modal.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") { onClose(); return; }
      if (playing) {
        // Step through the play-out's own moves (never the game's answer).
        if (e.key === "ArrowRight") playGo(playAt + 1);
        else if (e.key === "ArrowLeft") playGo(playAt - 1);
        return;
      }
      if (e.key === "ArrowRight") goForward();
      else if (e.key === "ArrowLeft") goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goForward, goBack, onClose, playing, playGo, playAt]);

  const atEndgame = currentId === endgameNodeId;

  // Render via a portal to document.body so the overlay escapes the page/layout
  // stacking context (otherwise the sidebar, z-index ~100000, covers it).
  const navRow = (
    <div className="eg-nav">
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goStart} disabled={!hasParent} title={tr("Start")} aria-label={tr("Start")}>⏮</button>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goBack} disabled={!hasParent} title={tr("Previous (←)")} aria-label={tr("Previous (←)")}>◀</button>
      <button type="button" className={`ui-btn ui-btn-sm ${atEndgame ? "ui-btn-secondary" : "ui-btn-primary"}`} onClick={() => goTo(endgameNodeId)} title={tr("Jump to the endgame position")}>⚑ {tr("Endgame")}</button>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goForward} disabled={!hasChild} title={tr("Next (→)")} aria-label={tr("Next (→)")}>▶</button>
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goEnd} disabled={!hasChild} title={tr("End of this line")} aria-label={tr("End of this line")}>⏭</button>
    </div>
  );

  const chips = (
    <>
          <button type="button" className="eg-chip" data-tone="accent" aria-pressed={analyzing}
                  onClick={() => setAnalyzing((v) => !v)} title={tr("Show Stockfish's top 3 lines for this position")}>
            {analyzing ? tr("✓ Analyzing") : tr("🐟 Analyze")}
          </button>
          {/* Play the position out vs the engine. Free for coaches/supporters,
              otherwise a one-off 20 XP unlock for THIS position. */}
          {playing ? (
            <button type="button" className="eg-chip" data-tone="accent"
                    onClick={() => { setPlaying(false); setPlayOver(null); setPlayMsg(""); }}
                    title={tr("Stop playing and go back to the replay")}>
              {tr("← Back to replay")}
            </button>
          ) : playAccess?.playable ? (
            <button type="button" className="eg-chip" data-tone="success" onClick={startPlay} title={tr("Play this position out against Stockfish")}>
              {tr("▶ Play vs Stockfish")}{playAccess.free ? "" : " ✓"}
            </button>
          ) : playAccess ? (
            <button type="button" className="eg-chip" data-tone="warning" onClick={unlockPlay} disabled={unlockBusy}
                    title={tr("Unlock play vs Stockfish for this position ({xp} XP). You have {wallet} XP.", { xp: playAccess.xpPrice, wallet: playAccess.walletXp })}>
              {unlockBusy ? tr("Unlocking…") : tr("🔓 Play vs Stockfish · {xp} XP", { xp: playAccess.xpPrice })}
            </button>
          ) : null}
          {isAdmin && (
            <button type="button" className="eg-chip" data-tone="warning" aria-pressed={showTrainerForm}
                    onClick={() => { setShowTrainerForm((v) => !v); setTfMsg(""); }}
                    title={tr("Add the currently shown position as a premium play-out endgame (≤7 pieces)")}>
              {tr("⭐ Add to Trainer")}
            </button>
          )}
    </>
  );
  const closeBtn = (
    <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon eg-close" onClick={onClose} title={tr("Close (Esc)")} aria-label={tr("Close (Esc)")}>✕</button>
  );

  return createPortal(
    <div className="ui-theme eg-scrim" onClick={onClose}>
      <div className="ui-card eg-pop" role="dialog" aria-modal="true" aria-label={tr("Endgame")} onClick={(e) => e.stopPropagation()}>
        {isPhone && <div className="eg-pop-head">
          {!compact ? (
            <div className="eg-pop-title">
              <p className="eg-pop-players">{game.white} <span>vs</span> {game.black}</p>
              <p className="eg-pop-event">{game.event || "—"} · {game.year}</p>
            </div>
          ) : <span className="eg-pop-spacer" />}
          {chips}
          {closeBtn}
        </div>}

        {/* Admin: add the currently shown position as a premium trainer pick. */}
        {isAdmin && showTrainerForm && (() => {
          const pieces = (shownFen.split(" ")[0].match(/[pnbrqkPNBRQK]/g) || []).length;
          const tooBig = pieces > 7;
          const submit = async () => {
            setTfBusy(true); setTfMsg("");
            try {
              await api.post("/api/endgame-trainer/picks", { fen: shownFen, ...tf, xpPrice: Number(tf.xpPrice) || 0 });
              setTfMsg("✓ " + tr("Added to the Endgame Mastery trainer."));
            } catch (e) {
              setTfMsg(e.response?.data?.message || tr("Could not add."));
            } finally { setTfBusy(false); }
          };
          return (
            <div className="eg-tf">
              <p className="eg-tf-title">{tr("⭐ Add this position to the Endgame Mastery trainer")}</p>
              <p className="eg-tf-fen">
                FEN: {shownFen} · <b className={tooBig ? "is-bad" : ""}>{tr("{n} pieces", { n: pieces })}{tooBig ? tr(" — too many (≤7 needed)") : " ✓"}</b>
              </p>
              <div className="eg-tf-row">
                <select className="ui-select" aria-label={tr("Endgame type")} value={tf.family} onChange={(e) => setTf({ ...tf, family: e.target.value })}>
                  {["pawn", "knight", "bishop", "bishop_knight", "rook", "queen", "queen_rook", "other_mixed"].map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                <select className="ui-select" aria-label={tr("Goal")} value={tf.goal} onChange={(e) => setTf({ ...tf, goal: e.target.value })}>
                  <option value="white_win">{tr("White to win")}</option>
                  <option value="black_win">{tr("Black to win")}</option>
                  <option value="draw">{tr("Hold the draw")}</option>
                </select>
                <select className="ui-select" aria-label={tr("Side")} value={tf.side} onChange={(e) => setTf({ ...tf, side: e.target.value })}>
                  <option value="white">{tr("Play White")}</option>
                  <option value="black">{tr("Play Black")}</option>
                </select>
                <input className="ui-input" placeholder={tr("Title (e.g. Lucena)")} aria-label={tr("Title (e.g. Lucena)")} value={tf.title} onChange={(e) => setTf({ ...tf, title: e.target.value })} />
                <input className="ui-input" placeholder={tr("Teaching idea")} aria-label={tr("Teaching idea")} value={tf.idea} onChange={(e) => setTf({ ...tf, idea: e.target.value })} />
                <input className="ui-input eg-tf-xp" type="number" min={0} placeholder={tr("XP price")} aria-label={tr("XP price")} value={tf.xpPrice} onChange={(e) => setTf({ ...tf, xpPrice: e.target.value })} title={tr("0 = free for all")} />
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={tooBig || tfBusy} onClick={submit}>{tfBusy ? tr("Adding…") : tr("Add pick")}</button>
              </div>
              {tfMsg && <p className={`eg-tf-msg${tfMsg.startsWith("✓") ? " is-ok" : ""}`}>{tfMsg}</p>}
            </div>
          );
        })()}

        <div className="eg-pop-body">
          {/* LEFT: the board, as big as the pop-up allows */}
          <div className="eg-board">
            <Chessboard
              /* While playing, the board follows the play-out game, not the
                 replay tree — so browsing the game's moves can't disturb a
                 game in progress (and vice versa). */
              position={boardFen}
              boardWidth={boardWidth}
              resizable={false}
              coordinatesInside
              coordinateScale={boardWidth > 560 ? 0.6 : 1}
              orientation={(() => {
                const o = playing ? (playSide === "b" ? "black" : "white") : orientation;
                return flipped ? (o === "white" ? "black" : "white") : o;
              })()}
              /* Also draggable when square evaluations are on: the board only
                 reports a selection for a draggable board, so without this the
                 feature would silently do nothing on the non-compact (admin)
                 view. */
              draggable={playing ? !playOver && !playThinking && !playViewing : (compact || squareEvalsOn)}
              /* No onDrop on the admin view even when draggable is forced on
                 above: a dragged piece simply snaps back — the selection (and
                 its evals) is the point there, not editing the position. */
              onDrop={playing ? onPlayDrop : (compact ? onUserMove : undefined)}
              /* During a play-out, highlight the move just made — the engine's
                 reply especially. */
              lastMove={playing ? playShownLast : shownLastMove}
              /* Square evaluations: browsing only. During a play-out this is
                 deliberately off — that mode is the plain challenge. */
              onSelectionChange={squareEvalsOn && !playing ? setSelection : undefined}
              squareEvals={squareEvalsOn && !playing ? squareEvals : undefined}
            />
            {/* Tools under the board. */}
            <div className="eg-bar">
              {!playing && (
                <button type="button" className="eg-chip eg-bar-chip" data-tone="accent" aria-pressed={squareEvalsOn}
                        onClick={toggleSquareEvals} data-testid="eg-square-evals"
                        title={tr("Click a piece and every square it can reach shows the eval after moving there.")}>
                  {tr("🎯 Square evals")}: {squareEvalsOn ? tr("On") : tr("Off")}
                </button>
              )}
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm eg-bar-btn" onClick={resetBoard} data-testid="eg-reset"
                      title={playing ? tr("Restart from this position") : tr("Back to the endgame position")}>
                ↺ <span className="eg-bar-l">{tr("Reset")}</span>
              </button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm eg-bar-btn" onClick={() => setFlipped((f) => !f)} data-testid="eg-flip"
                      aria-pressed={flipped} title={tr("Flip board")}>
                ⇅ <span className="eg-bar-l">{tr("Flip board")}</span>
              </button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm eg-bar-btn eg-copy" onClick={copyFen} data-testid="eg-copy-fen" title={boardFen}>
                {copied ? tr("✓ Copied") : tr("📋 Copy FEN")}
              </button>
            </div>
          </div>

          {/* RIGHT: square evals, play-out, engine, moves, navigation, details */}
          <div className="eg-right">
            <div className="eg-right-in">
              {!isPhone && (
                <div className="eg-right-head">
                  {!compact && (
                    <div className="eg-pop-title">
                      <p className="eg-pop-players">{game.white} <span>vs</span> {game.black}</p>
                      <p className="eg-pop-event">{game.event || "—"} · {game.year}</p>
                    </div>
                  )}
                  <div className="eg-right-chips">{chips}</div>
                  {closeBtn}
                </div>
              )}

              {/* PLAY-OUT panel. No engine eval and no best-move hints on purpose:
                  this is a challenge, not a lesson. */}
              {playing && (
                <div className="eg-play">
                  <div className="eg-play-head">
                    <span>{playSide === "w" ? tr("You play White") : tr("You play Black")}</span>
                    {playThinking && <span className="eg-thinking">{tr("Stockfish is thinking…")}</span>}
                  </div>
                  <div className="eg-levels" role="group" aria-label={tr("Level")}>
                    {Object.entries(PLAY_LEVELS).map(([k, v]) => (
                      <button key={k} type="button" className="eg-level" aria-pressed={playLevel === k}
                              onClick={() => setPlayLevel(k)} title={`Skill ${v.skill}, depth ${v.depth}`}>
                        {tr(v.label)}
                      </button>
                    ))}
                  </div>
                  {playOver && <div className="eg-play-result">{tr(playOver)}</div>}
                  <div className="eg-play-moves" data-testid="eg-play-moves">
                    {playHistory.length === 0
                      ? <span className="eg-play-empty">{tr("Your move — play it out.")}</span>
                      : playHistory.map((m, i) => (
                          <button key={i} type="button" className={`eg-pmv${m.by === "you" ? "" : " is-bot"}`}
                                  aria-current={playAt === i ? "true" : undefined} onClick={() => playGo(i)}>
                            {plyLabel(i) && <span className="eg-mv-no">{plyLabel(i)}</span>}{m.san}
                          </button>
                        ))}
                  </div>
                  {playHistory.length > 0 && (
                    <div className="eg-nav" data-testid="eg-play-nav">
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => playGo(-1)} disabled={playAt < 0} title={tr("Start")} aria-label={tr("Start")}>⏮</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => playGo(playAt - 1)} disabled={playAt < 0} title={tr("Previous (←)")} aria-label={tr("Previous (←)")}>◀</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => playGo(playAt + 1)} disabled={playView === null} title={tr("Next (→)")} aria-label={tr("Next (→)")}>▶</button>
                      <button type="button" className={`ui-btn ui-btn-sm ${playViewing ? "ui-btn-primary" : "ui-btn-secondary"}`} onClick={() => setPlayView(null)} disabled={!playViewing} title={tr("Back to the current position")} aria-label={tr("Back to the current position")}>⏭</button>
                    </div>
                  )}
                  {playViewing && !playOver && <div className="eg-note">{tr("Looking back — press ⏭ to return and keep playing.")}</div>}
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={startPlay}>{tr("↺ Restart from this position")}</button>
                </div>
              )}
              {playMsg && !playing && <div className="eg-note">{tr(playMsg)}</div>}
              {/* Unmounted while square evaluations are running: stockfishService
                  is a single shared worker, so the two would stop() each other. */}
              {analyzing && !playing && !evalBusy && <EnginePanel fen={shownFen} />}
              {/* The game's own moves are the ANSWER, so they are hidden while
                  playing — the play-out stays an honest test. */}
              {!playing && (
                <div className="eg-moves">
                  <button type="button" className="eg-mv" aria-current={currentId === "root" ? "true" : undefined} onClick={() => goTo("root")}>{tr("Start")}</button>
                  {nodes.root?.childIds?.[0] ? renderLine(nodes.root.childIds[0]) : null}
                </div>
              )}
              {!playing && navRow}
              {!playing && (
                <div className="eg-at">
                  {current.id === "root" ? tr("Starting position (before endgame)") : <>{tr("Move:")} {current.san}</>}
                  {atEndgame && <b> · {tr("endgame starts here")}</b>}
                </div>
              )}

              {/* Admin-only details. Also hidden during play — it states the
                  game's Result, which gives away whether it is winnable. */}
              {!compact && !playing && (
                <>
                  <dl className="eg-meta">
                    <dt>{tr("White")}</dt><dd>{game.white}</dd>
                    <dt>{tr("Black")}</dt><dd>{game.black}</dd>
                    <dt>{tr("Result")}</dt><dd>{game.outcome} ({game.result})</dd>
                    <dt>{tr("Year")}</dt><dd>{game.year}</dd>
                    <dt>{tr("Event")}</dt><dd>{game.event || "—"}</dd>
                    {game.eco && <><dt>ECO</dt><dd>{game.eco}</dd></>}
                    <dt>{tr("Endgame type")}</dt><dd>{game.type}</dd>
                    <dt>{tr("Pieces")}</dt><dd>{game.pieceCount}</dd>
                    <dt>{tr("Starts at move")}</dt><dd>{game.endgameMoveNumber}</dd>
                  </dl>
                  <div className="eg-fen-label">{tr("FEN (endgame position)")}</div>
                  <code className="eg-fen">{game.fen}</code>
                  <div className="eg-src">{tr("Source:")} {game.source}</div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Shared Endgames browser. Used by the admin page and the student Study page;
// only the back-link target/label differ (passed as props).
// Accent + destination for the "Endgame Challenges" card. Amber sets it apart from
// the cyan/violet family accents so it reads as a different kind of activity.

export default function AdminEndgamesPage({
  backTo = "/admin",
  backLabel = "← Back to Admin",
  compact = false,
  // Where the Endgame Challenges card navigates. Student and admin views mount
  // this same component under different routes.
  challengesPath = "/study/endgame-challenges",
}) {
  // `compact` (student view) hides the Type / Move / Event columns: students are
  // already inside a type, and event/move metadata isn't relevant for them.
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [index, setIndex] = useState(null);        // index.json
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [error, setError] = useState("");

  const [activeFamily, setActiveFamily] = useState(null); // {family,label,count,file}
  // ?family=rook opens that type straight away, so the weekly report's study
  // plan can send a student to the endgames they actually lost instead of
  // dropping them on the type picker to find it themselves.
  const [searchParams] = useSearchParams();
  const wantedFamily = searchParams.get('family');
  // ?near=<fen> narrows to the EXACT material the student lost. 'rook endgames'
  // lumps rook-and-pawn-vs-rook together with rook-vs-two-pawns, which are
  // different techniques; matching on material signature gives them the one they
  // actually got wrong. Mirrors backend/services/endgameMatch.js.
  const nearFen = searchParams.get('near');
  const autoOpenedRef = useRef(false);
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);  // game for modal
  const [selectedMoves, setSelectedMoves] = useState(null); // moves to play on open

  // The Study page's endgame board sends { id, moves } in the history state:
  // open that game straight away, with the student's move already played.
  // Cleared from the history afterwards so a reload doesn't reopen it.
  const location = useLocation();
  const openRequest = location.state?.openEndgame;
  useEffect(() => {
    if (!openRequest || !activeFamily || activeFamily.family !== wantedFamily || !rows.length) return;
    const row = rows.find((r) => r.id === openRequest.id);
    if (row) { setSelected(row); setSelectedMoves(Array.isArray(openRequest.moves) ? openRequest.moves : null); }
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [openRequest, activeFamily, wantedFamily, rows, navigate, location.pathname, location.search]);

  // Load the index once.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.get(`${BASE}/index.json`);
        if (alive) setIndex(res.data);
      } catch {
        if (alive) setError(tr("Could not load endgame index. Is the data deployed in backend/public/endgames?"));
      } finally {
        if (alive) setLoadingIndex(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // Load a family's games on demand.
  const openFamily = useCallback(async (fam) => {
    setActiveFamily(fam);
    setSearch("");
    setPage(0);
    setRows([]);
    setLoadingRows(true);
    try {
      const res = await api.get(`${BASE}/${fam.file}`);
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch {
      setError(tr("Could not load {label}.", { label: fam.label }));
    } finally {
      setLoadingRows(false);
    }
  }, []);

  // Open the requested family once the index has loaded. Guarded by a ref so it
  // fires only on arrival — a student pressing "← All types" must not be dragged
  // straight back into the family the URL asked for.
  useEffect(() => {
    if (autoOpenedRef.current || !wantedFamily || !index?.families) return;
    const fam = index.families.find(f => f.family === wantedFamily);
    if (!fam) return;                    // unknown family — show the picker
    autoOpenedRef.current = true;
    openFamily(fam);
  }, [wantedFamily, index, openFamily]);

  const filtered = useMemo(() => {
    let list = rows;

    // Rank by how closely the material matches the position they lost, closest
    // first. Ranked rather than filtered so a rare endgame still fills the page
    // with related technique instead of showing almost nothing.
    if (nearFen) {
      const target = materialSignature(nearFen);
      const [tw, tb] = pawnCounts(target);
      list = [...list]
        .map((r) => {
          const sig = materialSignature(r.fen);
          const [pw, pb] = pawnCounts(sig);
          return {
            r,
            score: materialMatchScore(target, sig),
            // Two positions can share an imbalance and still feel different:
            // R v R+P is a theoretical draw, R+4P v R+5P is a practical grind.
            // Within a level, prefer a similar amount of material.
            dist: Math.abs(pw - tw) + Math.abs(pb - tb),
          };
        })
        .sort((a, b) => b.score - a.score || a.dist - b.dist)
        .map((x) => x.r);
    }

    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (r) =>
        (r.white || "").toLowerCase().includes(q) ||
        (r.black || "").toLowerCase().includes(q) ||
        (r.event || "").toLowerCase().includes(q) ||
        (r.year || "").includes(q) ||
        (r.type || "").toLowerCase().includes(q)
    );
  }, [rows, search, nearFen]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  // Back to the Study (or Admin) page: an icon button with the label as its name.
  const backName = String(backLabel).replace(/^←\s*/, "");
  const backBtn = (onClick, label) => (
    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon eg-back" onClick={onClick}
            aria-label={tr(label)} title={tr(label)}>←</button>
  );

  // ── Render: landing (family cards) ─────────────────────────────────────────
  if (!activeFamily) {
    return (
      <div className="ui-theme ui-page eg-page">
        <div className="ui-container">
          <header className="eg-head">
            {backBtn(() => navigate(backTo), backName)}
            <h1 className="ui-page-title eg-title">{tr("♚ Endgames")}</h1>
          </header>
          <p className="eg-sub">
            {tr("Endgames extracted from the master games collection (positions with ≤10 pieces).")}
            {index?.total ? " " + (index.gamesScanned
              ? tr("{total} positions across {games} games.", { total: index.total.toLocaleString(), games: index.gamesScanned.toLocaleString() })
              : tr("{total} positions.", { total: index.total.toLocaleString() })) : ""}
            {" "}{tr("Pick a type, then click any game to open the board.")}
          </p>

          {error && <div className="ui-alert ui-alert-error eg-alert" role="alert">{error}</div>}
          {loadingIndex && <div className="eg-state" role="status"><span className="ui-spinner" /> {tr("Loading endgame types…")}</div>}

          {/* Curated play-out challenges — a WIDE banner above the type grid.
              A different activity (play vs engine) to browsing by type. */}
          <button type="button" className="ui-card eg-banner" data-tone="warning" onClick={() => navigate(challengesPath)}>
            <span className="eg-banner-icon" aria-hidden="true">👑</span>
            <span className="eg-banner-body">
              <span className="eg-banner-title">{tr("Endgame Challenges")}</span>
              <span className="eg-banner-text">{tr("Hand-picked endgames to play out against Stockfish — convert the win or hold the draw.")}</span>
            </span>
            <span className="eg-banner-cta">{tr("Play vs Stockfish →")}</span>
          </button>

          {index && (
            <ul className="eg-grid">
              {index.families.map((fam) => {
                const disabled = fam.count === 0;
                const icon = FAMILY_ICON[fam.family] || "♚";
                return (
                  <li key={fam.family}>
                    <button type="button" className="ui-card eg-card" data-family={fam.family} disabled={disabled} onClick={() => openFamily(fam)}>
                      <span className="eg-card-glyph eg-glyph-font" aria-hidden="true">{icon}</span>
                      <span className="eg-card-icon eg-glyph-font" aria-hidden="true">{icon}</span>
                      <span className="eg-card-label">{tr(fam.label)}</span>
                      <span className="eg-card-count">
                        {fam.count.toLocaleString()}
                        <span className="eg-card-count-sub">{tr("positions")}</span>
                      </span>
                      <span className="eg-card-hint">{disabled ? tr("None yet") : tr("Show all →")}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  }

  // ── Render: family list ────────────────────────────────────────────────────
  const n = filtered.length;
  return (
    <div className="ui-theme ui-page eg-page">
      <div className="ui-container">
        <header className="eg-head" data-family={activeFamily.family}>
          {backBtn(() => setActiveFamily(null), "All types")}
          <h1 className="ui-page-title eg-title"><span className="eg-glyph-font">{FAMILY_ICON[activeFamily.family]}</span> {tr(activeFamily.label)}</h1>
        </header>
        <p className="eg-sub">
          {n === 1 ? tr("1 game") : tr("{n} games", { n: n.toLocaleString() })}
          {search ? " " + tr("matching \"{q}\"", { q: search }) : ""}. {tr("Click a row to view the board with move navigation.")}
        </p>

        <div className="eg-tools">
          <input
            className="ui-input eg-search"
            type="search"
            placeholder={tr("Search player, event, year, type…")}
            aria-label={tr("Search player, event, year, type…")}
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          />
        </div>

        {loadingRows ? (
          <div className="eg-state" role="status"><span className="ui-spinner" /> {tr("Loading games…")}</div>
        ) : (
          <>
            <div className="ui-card eg-table-card">
              <table className="eg-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{tr("White")}</th>
                    <th>{tr("Black")}</th>
                    <th>{tr("Result")}</th>
                    <th>{tr("Year")}</th>
                    {!compact && <th>{tr("Type")}</th>}
                    {!compact && <th>{tr("Move")}</th>}
                    {!compact && <th>{tr("Event")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r, i) => (
                    <tr key={r.id || i} tabIndex={0} onClick={() => setSelected(r)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(r); } }}>
                      <td>{page * PAGE_SIZE + i + 1}</td>
                      <td className="eg-player">{r.white}</td>
                      <td className="eg-player">{r.black}</td>
                      <td><span className="eg-result" data-tone={RESULT_TONE[r.outcome] || "accent"} data-outcome={RESULT_TONE[r.outcome] ? r.outcome : "Unknown"}>{tr(r.outcome || "Unknown")}</span></td>
                      <td>{r.year}</td>
                      {!compact && <td>{r.type}</td>}
                      {!compact && <td>{r.endgameMoveNumber}</td>}
                      {!compact && <td className="eg-event">{r.event || "—"}</td>}
                    </tr>
                  ))}
                  {pageRows.length === 0 && (
                    <tr><td className="eg-none" colSpan={compact ? 5 : 8}>{tr("No games found.")}</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {pageCount > 1 && (
              <nav className="eg-pager" aria-label={tr("Pages")}>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage(0)} disabled={page === 0} aria-label={tr("First page")}>«</button>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>{tr("Prev")}</button>
                <span className="eg-pager-at">{tr("Page {p} / {n}", { p: page + 1, n: pageCount })}</span>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page >= pageCount - 1}>{tr("Next")}</button>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage(pageCount - 1)} disabled={page >= pageCount - 1} aria-label={tr("Last page")}>»</button>
              </nav>
            )}
          </>
        )}

        {selected && (
          <EndgameModal
            game={selected}
            initialMoves={selectedMoves}
            onClose={() => { setSelected(null); setSelectedMoves(null); }}
            compact={compact}
            isAdmin={isAdmin}
          />
        )}
      </div>
    </div>
  );
}
