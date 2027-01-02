import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import Chessboard, { coordinateGutter } from '../components/Chessboard';
import soundManager from '../utils/soundManager';
import { introOf, holdThen, later, INTRO_MOVE_MS } from '../utils/puzzleIntro';
import EnginePanel from '../components/EnginePanel';
import stockfishService from '../services/stockfishService';
import { useAuth } from '../contexts/AuthContext';
import api from '../api';
import { trackEvent } from '../lib/analytics';
import '../css/healthy-mix.css';
import { cachedList, fetchList } from '../services/trainingLists';
import { t as tr } from '../i18n/LanguageContext';

// Depth for the per-square evaluations. Matches GameReplay: one search per
// candidate square, so this is deliberately shallower than the engine panel's.
const SQUARE_EVAL_DEPTH = 12;

// Puzzle outcome sounds — routed through the SHARED sound manager.
//
// This used to be a private copy of the oscillator code, which meant it ignored
// the app's mute entirely. The symptom was exact and confusing: move and
// capture fell silent when muted (those come from Chessboard, which uses
// soundManager) while the sound at the END of a puzzle still played.
//
// One path now, so mute means mute.
const playSound = (type) => {
  if (soundManager.muted) return;
  const map = { correct: 'correct', wrong: 'wrong', complete: 'complete' };
  soundManager.play(map[type] || type);
};

// normalize a SAN string for comparison (strip + # and lowercase)
const normSan = (s) => (s || '').toLowerCase().replace(/[+#]/g, '').trim();

// The opponent's move that produced this position, for the "last move" highlight.
// Preferred source is the stored `setupMove` (set by the importer / backfill).
// Fallback: if the fen carries an en-passant target square, the last move MUST have
// been the double pawn push that created it, so we can derive from/to exactly — this
// covers puzzles imported before setupMove existed, which is the case that matters
// most since en passant is impossible to spot without seeing the previous move.
// Any other move type leaves no trace in the fen, so it stays un-highlighted.
function setupHighlight(puzzle, fen) {
  const sm = puzzle?.setupMove;
  if (sm?.from && sm?.to) return { from: sm.from, to: sm.to };
  const ep = (fen || '').split(' ')[3];
  if (ep && ep !== '-' && ep.length === 2) {
    const file = ep[0];
    const rank = Number(ep[1]);
    // The ep target sits BEHIND the pawn that just advanced two squares:
    // rank 6 → black played f7→f5; rank 3 → white played f2→f4.
    if (rank === 6) return { from: `${file}7`, to: `${file}5` };
    if (rank === 3) return { from: `${file}2`, to: `${file}4` };
  }
  return null;
}

// The moves card's starting line for a puzzle. When the puzzle opens with the
// bot's move played on the board (utils/puzzleIntro), that move is the line's
// first ply, so the card shows it and ◀ can step back to the position before it.
// Otherwise the line starts at the puzzle position, as before.
function initialPlies(p, fen) {
  const intro = introOf(p);
  if (intro) {
    try {
      const g = new Chess(intro.startFen);
      const promo = (/=([QRBN])/.exec(p.setupMove?.san || '') || [])[1];
      const m = g.move({ from: intro.from, to: intro.to, promotion: promo ? promo.toLowerCase() : 'q' });
      if (m) {
        return [
          { san: null, fen: intro.startFen, from: null, to: null },
          { san: m.san, fen, from: m.from, to: m.to },
        ];
      }
    } catch (_) { /* fall through to the plain start */ }
  }
  return [{ san: null, fen, from: null, to: null }];
}

// Moves list + back/forward navigation. Rendered TWICE — right of the board on
// desktop (hidden on mobile) and below the controls on mobile (hidden on desktop) —
// via the `variant` class, so the same markup serves both placements.
function MovesPanel({ plies, shownPlyIdx, atLive, navFirst, navPrev, navNext, navLast,
                      goToPly, variant, variations = [], activeVar = null, varViewIdx = null,
                      goToVarPly, atStart }) {
  // Which move number / colour a mainline ply belongs to, read off the START
  // position (plies[0]) — a puzzle line can begin with either side, and with
  // the bot's opening move now in the line it often begins with Black.
  const [, startTurn = 'w', , , , startNoRaw] = String(plies[0]?.fen || '').split(' ');
  const startNo = Number(startNoRaw) || 1;
  const blackFirst = startTurn === 'b' ? 1 : 0;
  const halfOf = (idx) => blackFirst + idx - 1;          // 0 = White's move `startNo`
  const moveNoOf = (idx) => startNo + Math.floor(halfOf(idx) / 2);
  const isWhitePly = (idx) => halfOf(idx) % 2 === 0;

  // A variation renders as an indented line under the mainline move it branches from,
  // e.g. "1... Nf6 2. c4" — so the original puzzle line is never overwritten.
  const renderVariation = (v, vIdx) => {
    const parts = [];
    v.moves.forEach((m, i) => {
      // The variation's first move continues from ply `startIdx`, so it is played by
      // the opposite side to that ply.
      const plyNo = v.startIdx + 1 + i;
      const white = isWhitePly(plyNo);
      const active = activeVar === vIdx &&
        (varViewIdx === null ? i === v.moves.length - 1 : varViewIdx === i);
      if (white || i === 0) {
        parts.push(
          <span key={`n${i}`} className="hm-var-no">
            {moveNoOf(plyNo)}{white ? '.' : '…'}
          </span>
        );
      }
      parts.push(
        <button
          key={`m${i}`}
          className={`hm-var-mv ${active ? 'on' : ''}`}
          onClick={() => goToVarPly && goToVarPly(vIdx, i)}
        >
          {m.san}
        </button>
      );
    });
    return <div key={`v${vIdx}`} className="hm-var">{parts}</div>;
  };

  // Dense 2-column notation (Lichess-style): numbered rows, white move | black move.
  // Variations are emitted directly after the row containing their branch point.
  const rows = [];
  // When Black moves first, row one is "N. … | black move" (empty White cell).
  for (let i = 1 - blackFirst; i < plies.length; i += 2) {
    const wIdx = i, bIdx = i + 1;
    rows.push(
      <div key={i} className="hm-mrow">
        <span className="hm-mno">{moveNoOf(bIdx)}.</span>
        {wIdx >= 1
          ? <button className={`hm-mv ${activeVar === null && shownPlyIdx === wIdx ? 'on' : ''}`} onClick={() => goToPly(wIdx)}>{plies[wIdx].san}</button>
          : <span className="hm-mv">…</span>}
        {plies[bIdx]
          ? <button className={`hm-mv ${activeVar === null && shownPlyIdx === bIdx ? 'on' : ''}`} onClick={() => goToPly(bIdx)}>{plies[bIdx].san}</button>
          : <span className="hm-mv" />}
      </div>
    );
    // Any variation branching from this row's white or black ply.
    variations.forEach((v, vIdx) => {
      if ((wIdx >= 1 && v.startIdx === wIdx) || v.startIdx === bIdx) rows.push(renderVariation(v, vIdx));
    });
  }
  // Variations branching from the start position (before any move) have no row above.
  variations.forEach((v, vIdx) => {
    if (v.startIdx === 0) rows.unshift(renderVariation(v, vIdx));
  });
  return (
    <div className={`ui-card hm-moves ${variant || ''}`}>
      <div className="hm-moves-head">
        <span className="hm-moves-title">{tr("Moves")}</span>
      </div>
      <div className="hm-moves-list">
        {rows.length ? rows : <span className="hm-moves-empty">{tr("No moves yet — make a move on the board.")}</span>}
      </div>
      <div className="hm-moves-foot">
        <span className="hm-moves-nav">
          <button className="hm-nav-btn" onClick={navFirst} disabled={atStart} title={tr("Start")}>⏮</button>
          <button className="hm-nav-btn" onClick={navPrev} disabled={atStart} title={tr("Previous move")}>◀</button>
          <button className="hm-nav-btn" onClick={navNext} disabled={atLive} title={tr("Next move")}>▶</button>
          <button className="hm-nav-btn" onClick={navLast} disabled={atLive} title={tr("Latest")}>⏭</button>
        </span>
      </div>
    </div>
  );
}

// "White to move — find the best move." / "Black to move — …".
// Reads the side straight off the position rather than the `orientation` state:
// every caller sets that with setOrientation() in the same tick, so the state
// still holds the PREVIOUS puzzle's side when the message is built.
function turnPrompt(game) {
  return tr("{v0} to move — find the best move.", { v0: game.turn() === 'w' ? 'White' : 'Black' });
}

// Side-card widths GROW WITH THE ROW, so a big screen (full screen, a wide
// monitor, or a laptop at 125% zoom) never leaves the board crushing the moves
// card. Fixed 272/300 widths looked right on a laptop but in full screen the
// board took everything and the moves card shrank to a strip.
//   left  = 19% of the row, 272–360px
//   right = 26% of the row, 300–520px  (the moves list needs the room most)
// On a normal laptop row (~1240px) that is the old 272 / ~320.
// The right card may give way to a dragged board, but on a wide row never
// below 300px.
const clampPx = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const layoutWidth = () => {
  if (typeof document === 'undefined') return 1240;
  const grid = document.querySelector('.hm-layout');
  return grid ? grid.clientWidth : window.innerWidth - 32;
};

// ── Full-screen layout ──────────────────────────────────────────────────────
// Browser full screen (F11, or the Fullscreen API) on a desktop-width window
// gets its own layout:
//   • the a–h / 1–8 labels go INSIDE the board, so no gutter eats board room;
//   • Stockfish moves into the left column, under the training card (that
//     column has empty space below it), so it no longer takes height from the
//     moves list;
//   • the board gets the height first; the moves card never drops below 360px.
// F11 does not set document.fullscreenElement, so it is also recognised by
// the window filling the whole screen. Module level because the sizing
// helpers here run outside React; the page keeps it in step (see setFull).
let fsLayout = false;
const detectFullScreen = () => {
  if (typeof window === 'undefined' || window.innerWidth <= 960) return false;
  if (document.fullscreenElement) return true;
  if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  const sc = window.screen;
  return !!sc && window.innerHeight >= sc.height - 2 && window.innerWidth >= sc.width - 2;
};
// Share of the window height the board may take. Chessboard caps a desktop
// board at 0.92 of the height; full screen lets it use all of it (the page's
// own top/bottom space still applies), since there is no browser bar to save.
const boardHeightRatio = () => (fsLayout ? 1 : 0.92);
// Space between the three columns — tight in full screen (matches
// .hm-page--fs .hm-layout in css/healthy-mix.css).
const colGap = () => (fsLayout ? 10 : 22);
// The labels' gutter beside the board — none in full screen (labels inside).
const boardGutter = (w) => (fsLayout ? 0 : coordinateGutter(w));
// In full screen the BOARD comes first: the cards start at a modest width
// (left 272–360, right 360–560) and only the width a height-capped board
// cannot use widens them further (see the card-width effect).
const leftComfort = (gw = layoutWidth()) =>
  (fsLayout ? clampPx(gw * 0.18, 272, 360) : clampPx(gw * 0.19, 272, 360));
const rightComfort = (gw = layoutWidth()) =>
  (fsLayout ? clampPx(gw * 0.24, 360, 560) : clampPx(gw * 0.26, 300, 520));
const rightMin = (gw = layoutWidth()) => (gw >= 1400 ? 300 : 248);

export default function HealthyMix() {
  // Full-screen layout on/off (see detectFullScreen). Read once here so the
  // first render already uses the right layout.
  const [isFull, setIsFull] = useState(() => { fsLayout = detectFullScreen(); return fsLayout; });
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Optional fixed rating band (from the Training "Rating" card). When present,
  // every puzzle served comes strictly from [bandMin, bandMax].
  const bandMin = searchParams.get('min');
  const bandMax = searchParams.get('max');
  const hasBand = bandMin != null && bandMax != null;

  // Optional theme filter (from the Training → Themes picker). When present,
  // every puzzle served carries this theme tag, near the user's rating (±100).
  const theme = searchParams.get('theme');
  const hasTheme = theme != null && theme !== '';
  // Pretty label for the theme tag, e.g. "mateIn1" → "Mate In 1".
  // 'mate' is the any-checkmate tag (Nexus Guide's "Checkmate" row).
  const themeLabel = !hasTheme ? ''
    : theme === 'mate' ? tr('Checkmate')
    : theme.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

  // Optional piece-count filter (from the Training → Pieces picker). When
  // present, every puzzle served has exactly this many pieces on the board,
  // near the user's rating (±400, handled server-side).
  const piecesParam = searchParams.get('pieces');
  const hasPieces = piecesParam != null && piecesParam !== '';

  // Optional coach assignment. When present, every attempt is reported to the
  // assignment so the coach sees progress, and a finish popup shows at target.
  const assignmentId = searchParams.get('assignment');
  const hasAssignment = assignmentId != null && assignmentId !== '';

  // Redo mode (from the Puzzle Dashboard): replay the EXACT puzzles the user got
  // wrong, by id, on this same board. The id list is handed over via sessionStorage.
  const isRedo = searchParams.get('redo') === '1';
  const redoQueueRef = useRef(null);   // [{ _id, fen, solution, rating, ... }]
  const redoIdxRef = useRef(0);
  const [redoTotal, setRedoTotal] = useState(0);
  const [redoSolved, setRedoSolved] = useState(0);
  // Mobile-only "more" sheet: training modes, rating + dashboard, and the
  // session strip. Opened from the burger beside the move buttons under the
  // board, so those never take a row of their own on a phone.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [redoDone, setRedoDone] = useState(false);

  // Which training mode this session is — used to tag analytics so the admin
  // Puzzle Analytics can break HealthyMix solves down by themes / rating / pieces.
  const trainingMode = hasTheme ? 'themes' : hasPieces ? 'pieces' : hasBand ? 'rating' : 'healthymix';
  const puzzleStartTimeRef = useRef(null);
  const practiceNoteShownRef = useRef(false);

  // Pieces mode: remember which puzzles we've shown so a sparse count (e.g. 3
  // pieces with only 8 puzzles) never repeats — and so we can show an
  // "exhausted, pick another" popup once they're all done.
  const seenIdsRef = useRef([]);
  const [exhausted, setExhausted] = useState(null); // { pieces, total } | null

  // Clear the seen list when the FILTER changes. The ids are only meaningful
  // within one theme / piece count: carrying them into another mode would
  // exclude puzzles the user has not seen there, shrinking the pool for no
  // reason. (It was never reset before, because only Pieces used it and a
  // change of count reloaded the page.)
  useEffect(() => {
    seenIdsRef.current = [];
  }, [theme, piecesParam, bandMin, bandMax]);

  const [puzzle, setPuzzle] = useState(null);
  const puzzleRef = useRef(null);         // mirror of `puzzle` for stable callbacks
  const [loading, setLoading] = useState(true);
  const [fen, setFen] = useState('start');
  const [orientation, setOrientation] = useState('white');
  const [status, setStatus] = useState('loading'); // loading | solving | solved | failed
  const [message, setMessage] = useState('Loading…');
  const [botThinking, setBotThinking] = useState(false);
  const [lastMove, setLastMove] = useState(null); // { from, to } for highlight
  // The bot's opening move (utils/puzzleIntro): while introFen is set the board
  // shows Lichess's position BEFORE that move; clearing it lets the board play
  // the move into `fen`. The solver can't move until it has landed.
  const [introFen, setIntroFen] = useState(null);
  const [introing, setIntroing] = useState(false);
  const introingRef = useRef(false);
  const introTimersRef = useRef([]);
  useEffect(() => () => introTimersRef.current.forEach(cancel => cancel()), []);
  // Start a puzzle (or a retry) on its opening: the bot's move played on the
  // board when the puzzle knows it, otherwise just the highlight of it.
  const playIntro = useCallback((p, startFen) => {
    introTimersRef.current.forEach(cancel => cancel());
    introTimersRef.current = [];
    setLastMove(setupHighlight(p, startFen));
    const intro = introOf(p);
    introingRef.current = !!intro;
    setIntroing(!!intro);
    setIntroFen(intro ? intro.startFen : null);
    if (!intro) return;
    introTimersRef.current.push(holdThen(() => {
      setIntroFen(null);
      introTimersRef.current.push(later(() => { introingRef.current = false; setIntroing(false); }, INTRO_MOVE_MS));
    }));
  }, []);

  // Post-puzzle Stockfish panel (top 3 lines). Only offered once the puzzle is over
  // — never while solving, or it would just hand the answer over. Starts OFF every
  // time (including on each new puzzle, see the reset in `renderPuzzle`) so the
  // engine costs nothing unless the user opts in.
  const [engineOn, setEngineOn] = useState(false);

  // ── Per-square evaluations (same feature as Analyse my games) ──────────────
  // Click a piece and every square it can reach is labelled with the eval AFTER
  // moving there. One search per target square at SQUARE_EVAL_DEPTH, run
  // SEQUENTIALLY: stockfishService is a shared singleton with one worker, so
  // parallel calls would stop() each other and return nothing.
  // Shares the 'gaSquareEvals' key with GameReplay, so a student who turns the
  // feature on while reviewing a game finds it already on here.
  const [squareEvalsOn, setSquareEvalsOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquareEvals = useCallback(() => {
    setSquareEvalsOn(prev => {
      const next = !prev;
      try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [selection, setSelection] = useState(null);   // { from, targets }
  const [squareEvals, setSquareEvals] = useState({});
  const [evalBusy, setEvalBusy] = useState(false);
  const evalRunRef = useRef(0);

  // Rating + session stats
  // Session counters persist across page reloads via sessionStorage, and reset
  // when the tab/window closes — i.e. they last only while the user is here.
  // (Every solve/fail is also recorded server-side in the Score collection, so
  // the dashboard can compute lifetime totals separately.)
  const SESSION_KEY = 'healthyMixSession';
  const initSession = () => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) { /* ignore */ }
    return { correct: 0, wrong: 0, streak: 0, history: [] };
  };
  const saved = initSession();

  const [rating, setRating] = useState(user?.liveRating ?? 1200);
  const [ratingDelta, setRatingDelta] = useState(null); // last change, for the +N / −N flash
  const [sessionCorrect, setSessionCorrect] = useState(saved.correct);
  const [sessionWrong, setSessionWrong] = useState(saved.wrong);
  const [streak, setStreak] = useState(saved.streak);
  // Per-session result strip shown below the board (like the daily puzzles page):
  // one ✓/✗ mark per puzzle attempted this session, newest last. Session-only.
  const [sessionHistory, setSessionHistory] = useState(Array.isArray(saved.history) ? saved.history : []);

  // Mode switcher (below the board): Healthy Mix / Themes / Pieces / Rating.
  // "Rating" opens an in-page band popup; the others navigate. Bands are prefetched
  // so the popup opens instantly.
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingBands, setRatingBands] = useState(() => cachedList('bands') || []);
  useEffect(() => {
    fetchList('bands').then(setRatingBands).catch(() => {});
  }, []);
  const chooseBand = (b) => {
    setShowRatingModal(false);
    navigate(`/training/healthy-mix?min=${b.min}&max=${b.max}`);
  };
  // Record one attempt result. Kept tiny (id + correctness + rating) so the strip
  // can show a tooltip without holding whole puzzle objects.
  // Points are NOT known when a result is pushed: pushHistory runs synchronously
  // the moment the puzzle ends, while the score comes back from
  // /healthymix/submit a moment later. So the entry is added with points
  // undefined and patched in by submitResult when the server answers. The mark
  // shows a tick/cross until then and becomes +N / −N on arrival.
  const historyIdxRef = useRef(-1);
  const pushHistory = useCallback((correct) => {
    const p = puzzleRef.current;
    setSessionHistory(h => {
      historyIdxRef.current = h.length;
      return [...h, { correct, rating: p?.rating || null, topic: p?.topic || null, points: undefined }];
    });
  }, []);

  // Fill in the score for the entry pushed most recently.
  const setHistoryPoints = useCallback((points) => {
    const idx = historyIdxRef.current;
    if (idx < 0) return;
    setSessionHistory(h => (idx >= h.length ? h
      : h.map((e, i) => (i === idx ? { ...e, points } : e))));
  }, []);

  // Coach-assignment tracking (only when ?assignment=<id> is present).
  const [assignProgress, setAssignProgress] = useState(0);
  const [assignTarget, setAssignTarget] = useState(0);
  const [assignDone, setAssignDone] = useState(null); // { solved, failed, maxStreak } when target reached
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const assignReachedRef = useRef(false);

  // Report one attempt to the coach assignment; trip the finish popup at target.
  const reportAssignmentAttempt = useCallback(async (solved) => {
    if (!hasAssignment || assignReachedRef.current) return;
    try {
      // Send WHICH puzzle and what was played, not just the outcome. Progress
      // used to be counts only, so a coach saw "7 of 10" with no way to review
      // the work. attemptsRef holds every move tried on this puzzle.
      const res = await api.post(`/api/coach/my-assignments/${assignmentId}/progress`, {
        solved,
        puzzleId: puzzleRef.current?._id || puzzleRef.current?.id,
        fen: puzzleRef.current?.fen,
        solution: Array.isArray(puzzleRef.current?.solution) ? puzzleRef.current.solution : [],
        attempts: attemptsRef.current,
        // How long this puzzle took, in seconds. Lets the coach see effort, not
        // just the verdict — a quick wrong answer and a four-minute wrong answer
        // are different problems to teach.
        timeTakenSec: elapsedSec(),
      });
      const d = res.data || {};
      setAssignProgress(d.progress || 0);
      setAssignTarget(d.target || 0);
      if (d.reached && !assignReachedRef.current) {
        assignReachedRef.current = true;
        setAssignDone({ solved: d.solved || 0, failed: d.failed || 0, maxStreak: d.maxStreak || 0 });
      }
    } catch (_) { /* non-blocking */ }
  }, [hasAssignment, assignmentId]);

  const submitAssignment = async () => {
    setAssignSubmitting(true);
    try {
      await api.post(`/api/coach/my-assignments/${assignmentId}/submit`);
      navigate('/my-coach');
    } catch (_) {
      setAssignSubmitting(false);
    }
  };

  // Persist session stats whenever they change.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ correct: sessionCorrect, wrong: sessionWrong, streak, history: sessionHistory })
      );
    } catch (_) { /* ignore */ }
  }, [sessionCorrect, sessionWrong, streak, sessionHistory]);

  const chessRef = useRef(new Chess());
  const solutionRef = useRef([]);
  const moveIndexRef = useRef(0);

  // ── Move history (back/forward navigation + moves list) ──
  // Declared BEFORE the move callbacks below, which reference pushPly — a const can't
  // be used before its initialization (temporal dead zone). `plies[0]` is the start
  // position; later entries are played moves. `viewIdx` = ply being browsed (null = live).
  const [plies, setPlies] = useState([]);       // [{ san, fen, from, to }]
  const [viewIdx, setViewIdx] = useState(null); // null = live
  // A new move on the line always returns the board to the live position.
  // Without this, a viewIdx pinned by ◀ / ← / Home / clicking the start row
  // (at the first move it is 0 = "the last ply", so the board still counted as
  // live and stayed draggable) kept the board drawing the OLD position: the
  // correct move appeared in the moves card but not on the board, and after
  // the bot's reply the board locked until "next move" was pressed.
  const pushPly = useCallback((san, fen, from, to) => {
    setPlies(prev => [...prev, { san, fen, from, to }]);
    setViewIdx(null);
  }, []);

  // EVERY move the user tried on this puzzle, correct or not, with the position
  // they played it from. `plies` only holds the accepted line — a wrong move is
  // flashed for 550ms and discarded — but the wrong move is exactly what makes
  // this useful for review, so it is logged separately and sent on submit.
  // A ref, not state: it must be readable inside submit without re-rendering.
  const attemptsRef = useRef([]);

  // When the current puzzle appeared on screen, so an assignment can report how
  // long it took. Reset everywhere attemptsRef is — the two belong to the same
  // "this is a fresh puzzle" moment, including a retry (which restarts the
  // clock: the coach wants time spent on the attempt they are reading).
  //
  // Client-measured, so it is honest-effort data rather than proof — a student
  // who wanders off inflates it. That is fine for the signal a coach actually
  // wants ("four minutes on this fork and still missed it"), and the server
  // clamps the value so a broken or edited clock cannot store nonsense.
  const puzzleStartRef = useRef(Date.now());
  const elapsedSec = () =>
    Math.max(0, Math.round((Date.now() - (puzzleStartRef.current || Date.now())) / 1000));

  const logAttempt = useCallback((san, correct, fen) => {
    if (!san) return;
    // Cap it: a user can retry indefinitely, and an unbounded array would grow
    // without limit on a puzzle someone brute-forces.
    if (attemptsRef.current.length >= 30) return;
    attemptsRef.current.push({ move: san, correct: !!correct, fen: fen || '' });
  }, []);

  // ── Analysis variations (free play after the puzzle is over) ──
  // The puzzle line stays in `plies` as the untouched mainline. Playing an
  // alternative move from a browsed position starts a VARIATION instead of
  // overwriting it, so the original line is never lost:
  //   { startIdx, moves: [{ san, fen, from, to }] }
  // `startIdx` is the mainline ply the variation branches from. `activeVar` is the
  // variation currently being played/browsed; `varViewIdx` is the ply within it.
  const [variations, setVariations] = useState([]);
  const [activeVar, setActiveVar] = useState(null);  // index into `variations`, or null
  const [varViewIdx, setVarViewIdx] = useState(null); // ply within the active variation
  // Analysis lines belong to one puzzle attempt — wipe them whenever the mainline is
  // rebuilt (new puzzle, redo, retry), or they'd point at plies that no longer exist.
  const clearVariations = useCallback(() => {
    setVariations([]);
    setActiveVar(null);
    setVarViewIdx(null);
  }, []);

  const usedSolutionRef = useRef(false);
  const submittedRef = useRef(false);
  const failedRef = useRef(false);   // puzzle scored as a fail (wrong move or solution shown)

  // ── GUIDED HELP (hint) ─────────────────────────────────────────────────────
  // The old "View solution" auto-played the whole line, so a Mate in 3 was over
  // in one click and the student never worked out moves 2 and 3. That action and
  // its milder sibling ("Show a move", which drew the move as an arrow) are both
  // gone: the only help now is a hint, and the student always plays every move.
  //
  // `hint` names the piece to move (its square, never the destination), so it
  // points at where to look without giving away the idea.
  const [hint, setHint] = useState(null);          // { san, from } | null

  // SOUND, shared with the rest of the app.
  //
  // Healthy Mix had no mute at all: its sounds could only be silenced from the
  // daily Puzzles page, which a student practising here would never think to
  // visit. Initialised from (and written back to) soundManager, so muting here
  // silences everything — moves, captures and the end-of-puzzle sound — and
  // survives a reload.
  const [soundOn, setSoundOnState] = useState(() => !soundManager.muted);
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOnState(next);
    soundManager.setMuted(!next);
  };
  const tooEasyRef = useRef(false);  // last solve earned 0 (puzzle far below user rating)
  const statusRef = useRef('loading'); // mirror of status for use inside callbacks

  // keep statusRef in sync so handlers can branch on the live status
  const setStatusSynced = useCallback((s) => { statusRef.current = s; setStatus(s); }, []);

  // Board sizing — drag-to-resize handle (Lichess-style corner grip)
  const boardWrapRef = useRef(null);
  const boardColRef = useRef(null);
  const MIN_BOARD = 200;
  // Chrome that .hm-board-outer adds around the board. There is no container behind
  // the board any more, so this is 0 — kept as a named constant because the board
  // sizing math and the right column's height both derive from it.
  const FRAME_CHROME = 0;
  // Ceiling for big monitors. The board is still bounded by its measured column
  // (can't overflow the moves card) AND by viewport height below, so this is only
  // the upper cap, not the usual limit.
  // Only a sanity ceiling now. The real limits are the free width (which the
  // side cards yield to, down to their minimums) and the viewport height, so
  // 1100 was cutting fullscreen short on a wide monitor before either bound hit.
  const MAX_BOARD = 1400;
  // Vertical space reserved for whatever sits BELOW the board (the board-tools
  // row and the session strip) plus the page's bottom padding.
  //
  // This is the constraint that actually governs board size on a normal laptop:
  // the board is SQUARE, so it can never be taller than the window, and the
  // window is far shorter than the middle column is wide. A fixed guess was
  // wrong in both directions — too small once the tools row and session strip
  // appeared (the page scrolled), too large on a fresh puzzle when neither is
  // rendered (the board was needlessly shrunk). It is now MEASURED, so every
  // pixel not used below the board goes to the board.
  // Side-card widths. The cards sit at COMFORTABLE by default and only give up
  // width when the user drags the board bigger than the space already free.
  // Trimmed from 300/330 to give the board more width. Both still hold their
  // content: the left card's mode buttons need ~92px of text each, and the
  // right column's moves list reads fine at 300.
  const PAGE_PAD = 32;

  // Just the page's bottom padding. Was 48; the page scrolls vertically, so a
  // generous reserve only cost the board height.
  const VERT_FALLBACK = 24;
  const refitRef = useRef(null);       // set by the sizing effect below
  // Bumped by each settle pass on mount. Anything that MEASURES the laid-out
  // page must depend on this, or it keeps first-paint numbers taken before the
  // fonts and the sidebar reached their final size.
  const [settleTick, setSettleTick] = useState(0);
  // Board auto-sizes to the screen. The old code hard-capped the board at `preferred`
  // (480px) on ANY desktop, so a 32" monitor showed the same tiny board as a laptop.
  // Now the board GROWS with the viewport (a share of the available width beside the
  // 320px sidebar), clamped to a sensible range — big screen → big board.
  const fitToViewport = (preferred) => {
    if (typeof window === 'undefined') return preferred;
    // innerWidth (full device width), matching .hm-board-col's 100dvw breakout:
    // the board should span the device exactly like the rating/moves cards do
    // and let the page scroll over it. clientWidth subtracts a classic
    // scrollbar and left the board one scrollbar narrower than those cards.
    const w = window.innerWidth;
    if (w <= 960) {
      // Single-column layout (phones AND tablets/iPad): the board goes edge to
      // edge — inset 0, and `preferred` deliberately NOT applied. It capped the
      // board at 480px, which is why an iPad showed a small board floating in a
      // wide column. .hm-board-col cancels the page gutters (see HealthyMix.css)
      // so the board spans the full viewport, not the padded content box.
      //
      // Height still matters: the board is square, so on a short landscape
      // tablet the WINDOW HEIGHT is the real limit, not the width. Without this
      // a 1024x768 iPad would ask for a 1024px board and get a page that
      // scrolls past the tools.
      const byHeightSingle = window.innerHeight - VERT_FALLBACK;
      return Math.max(MIN_BOARD, Math.min(w - FRAME_CHROME, byHeightSingle));
    }
    // Desktop 3-column layout. The side tracks are clamp()ed in .hm-layout so
    // they SHRINK on short/wide screens to give the board room; mirror the same
    // clamps here. This is only the first-paint estimate — the ResizeObserver
    // below measures the real column straight after and is authoritative.
    // Mirrors .hm-layout's fixed tracks. Only the first-paint estimate — the
    // ResizeObserver measures the real column immediately after and is
    // authoritative, so if the grid did squeeze the sides on a narrow window
    // the board picks up that extra width on the very next frame.
    const leftCol = 300, rightCol = 330, gap = 22;
    const pagePad = 16 * 2;   // UserLayout's gutter; .hm-page adds none
    const midColWidth = w - leftCol - rightCol - gap * 2 - pagePad;
    // Height matters as much as width: the board is square, so on a typical
    // laptop the WINDOW HEIGHT is what caps it, not the column.
    const byHeight = window.innerHeight - VERT_FALLBACK;
    return Math.max(MIN_BOARD, Math.min(MAX_BOARD, midColWidth - FRAME_CHROME, byHeight));
  };
  const [boardSize, setBoardSize] = useState(() => fitToViewport(480));
  // Phone-width flag, used for the smaller coordinate labels. Kept in state
  // (not read inline) so a rotate/resize re-renders the board with the right
  // label size instead of keeping first-paint's. Only PHONES get the smaller
  // labels — on a tablet-sized board the default size is already fine.
  const [isPhoneBoard, setIsPhoneBoard] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 480
  );
  useEffect(() => {
    const onResize = () => setIsPhoneBoard(window.innerWidth <= 480);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // How much the side cards have given up, in px, so the board can be bigger.
  // 0 = both cards at their comfortable width (the normal state).
  const [sideSqueeze, setSideSqueeze] = useState(0);
  // Set when the user drags the grip, so auto-fit stops overwriting their size.
  // CLEARED whenever the viewport itself changes size (entering or leaving
  // fullscreen, resizing the window): the layout the drag was made for no longer
  // exists, and keeping the old size is what left a fullscreen-sized board — and
  // squeezed side cards — behind after exiting fullscreen. A reload appeared to
  // "fix" it only because the ref started false again.
  const userSizedRef = useRef(false);


  // Ceiling for the drag grip: the board may grow until BOTH cards are at their
  // minimum, and no further. Computed FRESH on every call rather than held in a
  // render-scoped const — the const version read window.innerWidth once and did
  // not recompute on entering fullscreen (nothing re-rendered the page), so the
  // grip kept the old, smaller window's ceiling and the board could be dragged
  // past what the new layout allowed. That is the overlap.
  // NORMAL view: the board may grow only into space that is genuinely free —
  // the cards keep their comfortable width. Shrinking them here bought nothing,
  // because the board is already capped by window HEIGHT long before width runs
  // out; it just made the cards smaller for no gain.
  //
  // FULLSCREEN: the point is the biggest possible board, so the cards may give
  // way down to their minimums.
  // Ceiling for the drag grip: the free width plus everything the cards can give
  // up. Measured from the GRID, so UserLayout's 170px sidebar is already
  // accounted for — sizing this from window.innerWidth is what let the board be
  // dragged past the row and over the moves card.
  const computeMaxBoard = useCallback(() => {
    const grid = boardColRef.current?.parentElement;
    const gridW = grid
      ? grid.clientWidth
      : (typeof window !== 'undefined' ? window.innerWidth : 1920) - PAGE_PAD;
    // Only the right card yields (see the squeeze effect), so only its room
    // counts toward how far the board may be dragged.
    const room = rightComfort() - rightMin();
    const free = gridW - leftComfort() - rightComfort() - colGap() * 2;
    // Deliberately NOT capped by height here. Chessboard clamps its own render
    // to viewport.h * 0.92, and capping the grip there too stopped the drag
    // below the width at which the board even meets the right card — the grip
    // then did nothing at all. The squeeze follows the rendered size instead
    // (see onBoardResize), so an over-long drag is simply ignored.
    return Math.max(MIN_BOARD, Math.min(MAX_BOARD, free + room));
  }, []);
  const [maxBoardWidth, setMaxBoardWidth] = useState(computeMaxBoard);

  // Drag handler. Works out how much the sides must yield for the requested
  // board width and applies exactly that. Both cards give way together (see the
  // effect below), so the layout stays balanced as the board grows.
  const onBoardResize = useCallback((next) => {
    userSizedRef.current = true;
    // Measure the grid, for the same reason fit() does: window.innerWidth does
    // not know about UserLayout's 170px sidebar, so sizing from it let the board
    // grow ~170px past what the row could hold.
    const grid = boardColRef.current?.parentElement;
    const gridW = grid ? grid.clientWidth : window.innerWidth - PAGE_PAD;
    const room = rightComfort() - rightMin();   // only the right card yields
    const freeAtComfort = gridW - leftComfort() - rightComfort() - colGap() * 2;

    // The board renders at min(requested, viewport.h * 0.92) — Chessboard caps
    // itself by height. The SQUEEZE has to follow the RENDERED size, not the
    // requested one: driving it from the request kept shrinking the right card
    // after the board had already stopped growing, which slid the card
    // rightwards and opened a widening gap. Capping the DRAG at that height
    // instead was worse — it stopped the grip below the width where the board
    // even meets the card, so resizing appeared dead.
    // MEASURE where the board actually starts — do not assume it is the top of
    // the window. Coming from a coach assignment, the progress banner sits above
    // the grid and pushes the board down ~46px. A flat innerHeight * 0.92 does
    // not know that, so the drag let the board grow taller than the room left
    // below the banner and it ran past the bottom of the right card. Subtracting
    // the measured top (the same way the card-width effect below already does)
    // caps the drag at what genuinely fits, banner or no banner.
    const boardTop = boardColRef.current?.getBoundingClientRect().top ?? 0;
    const heightCap = Math.floor(Math.min(
      window.innerHeight * 0.92,
      window.innerHeight - boardTop - VERT_FALLBACK - FRAME_CHROME,
    ));
    const cap = Math.max(MIN_BOARD, Math.min(MAX_BOARD, freeAtComfort + room));
    const want = Math.min(next, cap);
    const rendered = Math.min(want, heightCap);   // what will actually be drawn

    // Shrink the right card ONLY when the drawn board would genuinely reach it.
    setSideSqueeze(rendered > freeAtComfort
      ? Math.min(rendered - freeAtComfort, room)
      : 0);
    // Store what will actually be DRAWN, not what was asked for.
    //
    // The board caps itself at viewport.h * 0.92, so past that point `want`
    // keeps climbing while the board stands still. boardSize is what the card
    // widths are derived from, so storing the request meant a drag past the cap
    // kept widening the right card for a board that had stopped growing — the
    // card slid on its own. Storing `rendered` makes an over-long drag a no-op,
    // which is what it looks like on screen.
    setBoardSize(Math.floor(Math.max(MIN_BOARD, rendered)));
  }, []);

  // Publish the squeeze to CSS. The grid reads these, so the columns narrow in
  // the same frame the board grows — no overlap at any point in the drag.
  useEffect(() => {
    // ONLY THE RIGHT CARD YIELDS. Shrinking the left card moves the board's
    // LEFT EDGE, because the board sits immediately after it in the grid — so
    // once the board was capped (by height, or by MAX_BOARD) dragging further
    // did not grow it at all, it just slid the whole board leftwards. Taking the
    // width from the right card only means the board's left edge never moves and
    // it grows rightwards into the space, which is what "make the board bigger"
    // should look like.
    const rightGive = Math.min(sideSqueeze, rightComfort() - rightMin());
    const root = document.documentElement;

    // SIZE THE CARDS TO THE SPACE THE BOARD CANNOT USE.
    //
    // A chessboard is SQUARE, so on a wide window it is capped by HEIGHT and
    // physically cannot fill its column. Every previous attempt just chose where
    // to put the leftover width — beside the board (a corridor), split around it
    // (the board slid), or into a board-hugging column (the right card slid).
    //
    // There is no fourth place to put it, so instead the cards ABSORB it: make
    // them exactly wide enough that board + cards + gaps fill the row. Then
    // there is no leftover width at all, and nothing has to move to hide it.
    //
    // Clamped so the cards stay usable, and floored at their normal widths so a
    // tall window (where the board can nearly fill the row) never squeezes them.
    // The card widths come from the WINDOW, never from boardSize.
    //
    // Deriving them from the board meant the cards resized on every drag frame:
    // the left card sets the board's LEFT EDGE, so the board slid left, and the
    // right card slid right — the two things happening at once. Basing them on
    // the height the board can reach (a fixed property of the window) keeps them
    // still while the board is dragged, and still lets them absorb the space a
    // short-but-wide window leaves over.
    const grid = boardColRef.current?.parentElement;
    let leftW = leftComfort();
    let rightW = rightComfort() - rightGive;
    if (grid && window.innerWidth > 960) {
      const gridW = grid.clientWidth;
      // The largest board this WINDOW can show — height-capped, independent of
      // whatever the user has dragged the board to.
      const top = boardColRef.current?.getBoundingClientRect().top ?? 0;
      const maxBoardHere = Math.min(
        Math.floor(window.innerHeight * boardHeightRatio()),
        window.innerHeight - top - VERT_FALLBACK - FRAME_CHROME,
      );
      // The a–h / 1–8 labels sit OUTSIDE the board, in the same column, so
      // they need room too — without it the board ended ~3px from the moves card.
      const forCards = gridW - maxBoardHere - boardGutter(maxBoardHere) - colGap() * 2;
      const L = leftComfort(gridW), R = rightComfort(gridW);
      leftW = L;
      rightW = R - rightGive;
      if (forCards > L + R) {
        // Width the board cannot use (it is square and capped by height):
        // 30% to the left card, 70% to the right — the moves list and the
        // prompt benefit from it far more than the rating card does.
        const extra = forCards - L - R;
        leftW = Math.min(400, L + Math.floor(extra * 0.3));
        rightW = Math.max(R - rightGive, Math.min(600, forCards - leftW));
      }
    }
    root.style.setProperty('--hm-left-col', `${leftW}px`);
    root.style.setProperty('--hm-right-col', `${rightW}px`);
    return () => {
      root.style.removeProperty('--hm-left-col');
      root.style.removeProperty('--hm-right-col');
    };
    // NOT dependent on boardSize — that is the whole point: dragging the board
    // must not move a card.
    //
    // `settleTick` IS a dependency: this reads getBoundingClientRect().top, and
    // on first paint the page has not settled — fonts still loading, the
    // sidebar not at final width — so the card widths came out wrong and were
    // never recomputed. That is why the page looked different before and after
    // a reload. fit() already re-runs across several frames; this now follows
    // the same ticks.
  }, [sideSqueeze, settleTick]);

  // Expose the board height to CSS so the moves card can match it exactly (they line
  // up bottom-to-bottom).
  // Also publishes the board width (--hm-bw), which the board and the strips
  // under it read from css/healthy-mix.css. A layout effect, so the new width
  // lands before paint, exactly as the old inline width did.
  useLayoutEffect(() => {
    // The framed board is the board plus .hm-board-outer's padding/border, so the
    // moves card must match THAT height to line up bottom-to-bottom.
    const root = document.documentElement.style;
    root.setProperty('--hm-board-h', `${boardSize + FRAME_CHROME}px`);
    root.setProperty('--hm-bw', `${boardSize}px`);
    return () => { root.removeProperty('--hm-board-h'); root.removeProperty('--hm-bw'); };
  }, [boardSize]);

  // Re-fit the board to the ACTUAL width of its column (measured), so it can never
  // overflow into the moves card — the estimate-from-innerWidth approach was wrong on
  // some widths. A ResizeObserver on the board column keeps it correct on any resize.
  useEffect(() => {
    // Measure the COLUMN, not the board's own ancestors: .hm-board-stack and
    // .hm-board-outer are both sized by the board, so observing them would feed the
    // board's width back into itself. .hm-board-col is the real grid cell.
    const el = boardColRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      // Fallback: viewport estimate.
      const onResize = () => setBoardSize(fitToViewport(480));
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    const fit = () => {
      // Once the user has dragged the grip their size wins; auto-fit would
      // otherwise recompute from the column and undo the drag immediately.
      if (userSizedRef.current) return;
      // The frame's padding/border live INSIDE the column, so the board gets whatever
      // is left after the chrome. This is exact — no percentage fudge factor.
      const avail = el.clientWidth - FRAME_CHROME;
      if (window.innerWidth <= 960) {
        // Single-column layout: the board spans the FULL viewport width, edge to
        // edge, exactly like fitToViewport above and like the full-bleed cards
        // beside it.
        //
        // This used to subtract a 16px (phone) / 48px (tablet) inset. THIS is the
        // function that actually governs the board — it runs from a
        // ResizeObserver and overwrites whatever fitToViewport computed at first
        // paint — so that inset survived every other full-bleed fix and was the
        // visible strip either side of the board. Height still bounds it, since
        // a square board cannot exceed the screen height.
        const byViewport = window.innerWidth - FRAME_CHROME;
        const byHeight = window.innerHeight - VERT_FALLBACK;
        setBoardSize(Math.max(MIN_BOARD, Math.min(byViewport, byHeight)));
      } else {
        // Desktop: capped by the column AND by viewport height so a tall board
        // never scrolls off — and never wider than the column, or it draws over
        // the moves card. Math.floor because a fractional width rounds up when
        // painted, which is the sub-pixel that produced the overlap.
        //
        // The tools row and the session strip sit BELOW the board, so the board
        // only gets the height left after them. Measured rather than guessed:
        // a fresh puzzle shows neither and can use the full window, while one
        // mid-session must leave room for both — a fixed number would be wrong
        // in one direction or the other, and getting it wrong pushes the strips
        // off the bottom of the screen.
        // RESERVE NOTHING BELOW THE BOARD (user's choice, 2026-12-03).
        //
        // The tools row (Retry / Copy FEN / Square evals) only exists once a
        // puzzle is over. Reserving its height made the board shrink on every
        // solve and grow back on Next puzzle. Reserving it ALWAYS kept the size
        // steady but cost the full-height board, which the user rejected. So
        // the board always uses the full window height, and the tools row and
        // the session strip sit below it: the page scrolls vertically
        // (.hm-page restricts overflow-x only), so they are a short scroll away.
        const below = VERT_FALLBACK;
        const top = el.getBoundingClientRect().top;   // page chrome above the board

        // Measure the LAYOUT GRID, not the window.
        //
        // window.innerWidth ignores everything between it and the grid — most
        // importantly UserLayout's 170px sidebar — so the board came out ~170px
        // wider than the row could hold and drew over the moves card. The grid
        // element's own width already has the sidebar, the page gutter and any
        // scrollbar taken off it.
        //
        // Reading the GRID is safe where reading the board COLUMN was not: the
        // squeeze changes how the grid divides its width, never the grid's own
        // width, so this cannot feed back the way the column did.
        const grid = el.parentElement;   // .hm-layout
        const gridW = grid ? grid.clientWidth : window.innerWidth - PAGE_PAD;
        const availComfort = gridW - leftComfort() - rightComfort() - colGap() * 2;
        const gutter = boardGutter(Math.max(MIN_BOARD, availComfort));
        const byHeight = Math.min(
          window.innerHeight - top - below - FRAME_CHROME - gutter,
          // Chessboard draws no bigger than this share of the window, so the
          // board size (and the strips sized from it) must not ask for more.
          Math.floor(window.innerHeight * boardHeightRatio()),
        );

        // AUTO-FIT NEVER TOUCHES THE CARDS. It used to take width off them
        // whenever the height budget allowed a bigger board — so the cards
        // shrank on their own, with the board still fitting comfortably and
        // nothing overlapping. That is width taken for no reason. The board now
        // simply uses the space that is free, and the cards keep their full
        // width. Only a deliberate drag past the free width may shrink them
        // (see onBoardResize).
        setSideSqueeze(0);
        // The 1–8 labels sit LEFT of the board inside the same column, so the
        // width bound is the column minus that gutter (and a small breathing
        // gap), or a width-limited board runs right up against the moves card.
        setBoardSize(Math.floor(Math.max(MIN_BOARD, Math.min(MAX_BOARD, availComfort - gutter - (fsLayout ? 0 : 8), byHeight))));
      }
    };
    refitRef.current = fit;

    // A viewport change (fullscreen in/out, window resize) invalidates any
    // manual drag: the space available is different now, so the board re-fits
    // itself to the new layout and the side cards go back to comfortable. The
    // user can drag again from there if they want it bigger still.
    const fsTimers = [];
    const resetAndFit = () => {
      // Entering / leaving full screen switches layout BEFORE anything is
      // measured, so the fit below already uses the new card widths.
      fsLayout = detectFullScreen();
      setIsFull(fsLayout);
      userSizedRef.current = false;
      setSideSqueeze(0);
      setMaxBoardWidth(computeMaxBoard());   // new viewport → new drag ceiling
      fit();
      // ENTERING OR LEAVING FULLSCREEN IS NOT ONE FRAME.
      //
      // fullscreenchange fires BEFORE the viewport has finished resizing, and
      // the browser then animates to the new size over several frames. Two
      // fit() passes both measured mid-transition, so the board kept a size
      // from the OLD viewport — too big for the new one, which is what pushed
      // it over the Moves card. Reloading looked like "the fix" only because
      // the mount path below settles four times plus a timer.
      //
      // Same treatment here: a few frames, then a couple of timers to catch the
      // end of the transition. Each pass is one measurement and a setState React
      // drops when the value has not changed.
      // AND BUMP settleTick.
      //
      // fit() only resizes the BOARD. The card column widths are set by a
      // separate effect keyed on [sideSqueeze, settleTick] — so calling fit()
      // alone left the cards at their pre-fullscreen widths while the board
      // changed size underneath them. That is the overlap on entering and the
      // gap on exiting. Reload "fixed" it because mount runs settle(), which
      // bumps the tick; nothing on the fullscreen path ever did.
      const settleNow = () => { fit(); setSettleTick(t => t + 1); };
      requestAnimationFrame(() => {
        settleNow();
        requestAnimationFrame(settleNow);
      });
      fsTimers.push(setTimeout(settleNow, 120));
      fsTimers.push(setTimeout(settleNow, 350));
    };

    // The observer watches the board column — the SAME element the desktop
    // branch resizes via the squeeze. Letting it re-enter fit() there is what
    // made the page shake, so it is now mobile-only: that branch reads the
    // column but never changes its width, so it cannot feed back. Desktop is
    // driven entirely by the window listeners below.
    const ro = new ResizeObserver(() => {
      if (window.innerWidth <= 960) fit();
    });
    ro.observe(el);
    // Height-only window changes don't resize the column, so also refit on
    // resize. Fullscreen fires both resize and fullscreenchange; listening to
    // both means the board re-fits the moment the window grows rather than on
    // the next incidental layout change.
    window.addEventListener('resize', resetAndFit);
    document.addEventListener('fullscreenchange', resetAndFit);

    // FIT MORE THAN ONCE ON MOUNT.
    //
    // A single fit() at mount measures a page that has not settled: web fonts
    // are still loading, the sidebar and left card have not reached their final
    // width, and the board column's top offset is not yet where it will end up.
    // The board was therefore sized from wrong numbers and never corrected —
    // which is why merely OPENING AND CLOSING DEVTOOLS fixed it. That fires a
    // resize, and the resize handler produced the right size immediately.
    //
    // Three passes: now, next frame, and after fonts finish. Each is cheap
    // (one measurement plus a possible setState with the same value, which
    // React drops), and together they cover every way a first paint can be
    // mid-settle.
    const settle = () => { fit(); setSettleTick(t => t + 1); };
    settle();
    const raf1 = requestAnimationFrame(() => {
      settle();
      requestAnimationFrame(settle);
    });
    const settleTimer = setTimeout(settle, 300);
    // Web fonts change text metrics, which moves the board column's top.
    if (document.fonts?.ready) document.fonts.ready.then(settle).catch(() => {});

    return () => {
      cancelAnimationFrame(raf1);
      clearTimeout(settleTimer);
      fsTimers.forEach(clearTimeout);
      ro.disconnect();
      window.removeEventListener('resize', resetAndFit);
      document.removeEventListener('fullscreenchange', resetAndFit);
      refitRef.current = null;
    };
  }, [computeMaxBoard]);

  // RE-FIT WHEN THE ROWS BELOW THE BOARD APPEAR OR CHANGE.
  //
  // fit() subtracts the measured height of the tools row and the session strip,
  // but on first paint neither exists — the puzzle is unsolved and the session
  // is empty — so the board was sized as if it had the whole window, then those
  // rows rendered underneath and pushed it out of shape. A reload "fixed" it
  // only because by then the session already had an entry, so the very first
  // measurement happened to be right.
  //
  // requestAnimationFrame so the measurement runs AFTER the browser has laid the
  // new rows out; measuring in the same tick reads a height of 0.
  useEffect(() => {
    const id = requestAnimationFrame(() => refitRef.current?.());
    return () => cancelAnimationFrame(id);
    // Depends on `status`, NOT the derived `puzzleOver` — that const is declared
    // far below this effect, and referencing it here threw "Cannot access
    // 'puzzleOver' before initialization" and blanked the page. `status` is
    // state declared at the top, and the tools row appears on exactly the two
    // values puzzleOver is derived from.
    //
    // Session length is NOT a dependency: the strip's height is no longer part
    // of the board's budget, so a new result must not resize the board.
  }, [status]);

  // ── Load current rating once ──
  useEffect(() => {
    api.get('/api/public/healthymix/rating')
      .then(res => setRating(res.data.rating))
      .catch(() => {});
  }, []);

  // ── Load a puzzle ──
  // Render a puzzle object onto the board (shared by normal + redo flows).
  const renderPuzzle = useCallback((p) => {
    const game = new Chess(p.fen || 'start');
    chessRef.current = game;
    let sol = [];
    if (Array.isArray(p.solution)) sol = p.solution;
    else if (typeof p.solution === 'string') sol = p.solution.split(/[,\s]+/).filter(Boolean);
    solutionRef.current = sol;
    moveIndexRef.current = 0;
    usedSolutionRef.current = false;
    submittedRef.current = false;
    failedRef.current = false;
    tooEasyRef.current = false;
    setHint(null);
    puzzleStartTimeRef.current = Date.now();
    setPuzzle(p);
    puzzleRef.current = p;
    setFen(game.fen());
    // Highlight the opponent's setup move that produced this position. The stored
    // fen is already AFTER that move, so without this the solver has no way to see
    // what was just played — which makes en passant in particular unfair to spot.
    playIntro(p, game.fen());
    // Reset move history: the bot's opening move (when it has one), then the puzzle.
    setPlies(initialPlies(p, game.fen()));
    attemptsRef.current = [];   // new puzzle → fresh attempt log
    puzzleStartRef.current = Date.now();   // …and restart the solve clock
    setViewIdx(null);
    clearVariations();
    // Engine always starts off on a fresh puzzle / retry — the user opts in each time.
    setEngineOn(false);
    // Drop any square labels from the previous position — the selection they
    // described no longer exists on this board.
    setSelection(null);
    setSquareEvals({});
    setOrientation(game.turn() === 'w' ? 'white' : 'black');
    setStatusSynced('solving');
    setMessage(turnPrompt(game));
    setLoading(false);
  }, [setStatusSynced, clearVariations, playIntro]);

  // Query for the next puzzle under the current filters.
  const nextParams = useCallback((excludeId) => {
    const params = {};
    if (excludeId) params.exclude = excludeId;
    if (hasBand) { params.min = bandMin; params.max = bandMax; }
    if (hasTheme) { params.theme = theme; }
    if (hasPieces) params.pieces = piecesParam;
    // Send the puzzles already seen this session so the backend skips them.
    // This used to be Pieces-only, which is why a THEME re-served the same
    // positions: the server was never told what had already been shown, so
    // its random pick could return them again. Capped at the most recent 300
    // — enough to stop repeats in any realistic session, and short enough to
    // keep the query string sane.
    if ((hasPieces || hasTheme) && seenIdsRef.current.length) {
      params.seen = seenIdsRef.current.slice(-300).join(',');
    }
    return params;
  }, [hasBand, bandMin, bandMax, hasTheme, theme, hasPieces, piecesParam]);
  // What a prefetched puzzle was asked for: the filters + the puzzle it skips.
  // A prefetch is used only when this still matches (a filter change drops it).
  const nextKey = useCallback((excludeId) => JSON.stringify([
    excludeId || null, hasBand ? bandMin : null, hasBand ? bandMax : null,
    hasTheme ? theme : null, hasPieces ? piecesParam : null,
  ]), [hasBand, bandMin, bandMax, hasTheme, theme, hasPieces, piecesParam]);

  // Load the NEXT puzzle in the background as soon as this one is scored, so
  // "Next" shows it at once instead of waiting for the server. Started after
  // the submit, so the server already knows the new rating and that this
  // puzzle was done. Redo mode has its own fixed queue and needs none of this.
  const prefetchRef = useRef(null); // { key, promise } | null
  const prefetchNext = useCallback((currentId) => {
    if (isRedo || !currentId) return;
    const key = nextKey(currentId);
    if (prefetchRef.current?.key === key) return;
    const promise = api.get('/api/public/healthymix/next', { params: nextParams(currentId) });
    promise.catch(() => {}); // a failed prefetch just means Next fetches normally
    prefetchRef.current = { key, promise };
  }, [isRedo, nextKey, nextParams]);

  const loadPuzzle = useCallback(async (excludeId) => {
    setLoading(true);
    setStatusSynced('loading');
    setMessage(tr('Loading…'));
    setRatingDelta(null);
    setLastMove(null);

    // ── Redo mode: serve the exact failed puzzles, in order, from the queue. ──
    if (isRedo) {
      try {
        if (!redoQueueRef.current) {
          let ids = [];
          try { ids = JSON.parse(sessionStorage.getItem('redoPuzzleIds') || '[]'); } catch { ids = []; }
          if (!ids.length) { setMessage(tr('No puzzles to redo.')); setLoading(false); return; }
          const res = await api.post('/api/public/healthymix/by-ids', { ids });
          redoQueueRef.current = res.data.puzzles || [];
          redoIdxRef.current = 0;
          setRedoTotal(redoQueueRef.current.length);
          setRedoSolved(0);
        }
        const queue = redoQueueRef.current;
        if (redoIdxRef.current >= queue.length) {
          setRedoDone(true);
          setStatusSynced('loading');
          setMessage('');
          setLoading(false);
          return;
        }
        renderPuzzle(queue[redoIdxRef.current]);
      } catch {
        setMessage(tr('Could not load redo puzzles.'));
        setLoading(false);
      }
      return;
    }

    try {
      // The next puzzle was usually fetched already, while the user looked at
      // the result of the last one (prefetchNext). Use it when it was asked for
      // with these same filters; otherwise, or if it failed, fetch now.
      const key = nextKey(excludeId);
      const pre = prefetchRef.current;
      prefetchRef.current = null;
      let res = null;
      if (pre && pre.key === key) {
        try { res = await pre.promise; } catch { res = null; }
      }
      if (!res) res = await api.get('/api/public/healthymix/next', { params: nextParams(excludeId) });
      if (res.data.userRating != null) setRating(res.data.userRating);

      // Pieces mode: the user has solved every puzzle at this piece count.
      if (res.data.exhausted) {
        setExhausted({ pieces: res.data.pieces, total: res.data.total });
        setStatusSynced('loading');
        setMessage('');
        setLoading(false);
        return;
      }

      const p = res.data.puzzle;
      // Track this puzzle as seen (Pieces and Themes) so we don't show it again.
      if ((hasPieces || hasTheme) && p && (p._id || p.id)) {
        const id = p._id || p.id;
        if (!seenIdsRef.current.includes(id)) seenIdsRef.current.push(id);
      }

      const game = new Chess(p.fen || 'start');
      chessRef.current = game;

      let sol = [];
      if (Array.isArray(p.solution)) sol = p.solution;
      else if (typeof p.solution === 'string') sol = p.solution.split(/[,\s]+/).filter(Boolean);
      solutionRef.current = sol;
      moveIndexRef.current = 0;
      usedSolutionRef.current = false;
      submittedRef.current = false;
      failedRef.current = false;
      tooEasyRef.current = false;
      setHint(null);

      // Analytics: count this as a puzzle attempt (feeds admin Puzzle Analytics).
      puzzleStartTimeRef.current = Date.now();
      trackEvent('puzzle_started', {
        puzzleId: p._id || p.id || null,
        mode: trainingMode,
        theme: hasTheme ? theme : undefined,
        pieces: hasPieces ? piecesParam : undefined,
        isGuest: !user
      });

      setPuzzle(p);
      puzzleRef.current = p;
      setFen(game.fen());
      // The bot's opening move (or at least its highlight). This path used to
      // leave lastMove null, so even puzzles WITH setupMove showed no highlight.
      playIntro(p, game.fen());
      // Reset the move history to just THIS puzzle's start (clears previous puzzle's
      // notation from the moves card). This path doesn't go through renderPuzzle, so
      // it must reset plies/viewIdx itself.
      setPlies(initialPlies(p, game.fen()));
    attemptsRef.current = [];   // new puzzle → fresh attempt log
    puzzleStartRef.current = Date.now();   // …and restart the solve clock
      setViewIdx(null);
      clearVariations();
      setOrientation(game.turn() === 'w' ? 'white' : 'black');
      setStatusSynced('solving');
      setMessage(turnPrompt(game));
      setLoading(false);
    } catch (err) {
      setStatusSynced('loading');
      setMessage(
        hasTheme ? tr("No {themeLabel} puzzles available right now.", { themeLabel: themeLabel })
        : hasPieces ? tr("No {piecesParam}-piece puzzles available right now.", { piecesParam: piecesParam })
        : hasBand ? tr("No puzzles in the {bandMin}–{bandMax} range.", { bandMin: bandMin, bandMax: bandMax })
        : 'No puzzles available. Try again later.');
      setLoading(false);
    }
  }, [setStatusSynced, hasBand, bandMin, bandMax, hasTheme, theme, themeLabel, hasPieces, piecesParam, trainingMode, user, isRedo, renderPuzzle, playIntro, nextKey, nextParams]);

  useEffect(() => { loadPuzzle(); }, [loadPuzzle]);

  // ── Submit result to backend (updates shared liveRating) ──
  const submitResult = useCallback(async (solved) => {
    if (submittedRef.current || !puzzle) return;
    submittedRef.current = true;
    // Analytics: count a solved puzzle (feeds admin Puzzle Analytics success rate).
    if (solved) {
      trackEvent('puzzle_solved', {
        mode: trainingMode,
        theme: hasTheme ? theme : undefined,
        pieces: hasPieces ? piecesParam : undefined,
        isGuest: !user,
        solveTimeMs: puzzleStartTimeRef.current ? Date.now() - puzzleStartTimeRef.current : 0
      });
    }
    try {
      const res = await api.post('/api/public/healthymix/submit', {
        puzzleId: puzzle._id || puzzle.id,
        solved,
        usedSolution: usedSolutionRef.current,
        // Tells the backend which surface served this puzzle. Only 'themes'
        // changes scoring (reduced solve reward); the rest score like classic
        // Healthy Mix.
        mode: trainingMode,
        // What the user actually chose, so the Puzzle Dashboard labels "Recent
        // puzzles" by their selection (theme / rating band / piece count /
        // Healthy Mix) rather than the puzzle's incidental Lichess tags.
        selectedTheme: hasTheme ? theme : undefined,
        selectedPieces: hasPieces ? piecesParam : undefined,
        selectedBandMin: hasBand ? bandMin : undefined,
        selectedBandMax: hasBand ? bandMax : undefined,
        // Every move tried on this puzzle, right and wrong, so the student's
        // dashboard and their coach can see HOW it was solved or missed — not
        // just whether it was. Was previously thrown away.
        attempts: attemptsRef.current,
        // How long this puzzle took. The timer already existed for analytics but
        // was never sent here, so Score.timeTakenSec stayed 0 for every puzzle on
        // the main trainer — and solve time is what distinguishes a pattern
        // RECOGNISED from one CALCULATED.
        timeTakenSec: puzzleStartTimeRef.current
          ? Math.round((Date.now() - puzzleStartTimeRef.current) / 1000)
          : 0
      });
      setRating(res.data.newRating);
      setRatingDelta(res.data.pointsChange);
      // Stamp the score onto this attempt's session mark (Number(), not ||0, so
      // a genuine 0 stays 0 and is not mistaken for "not answered yet").
      setHistoryPoints(Number(res.data.pointsChange) || 0);
      tooEasyRef.current = !!res.data.tooEasy;
      // A correct-but-too-easy solve earns nothing (anti-farm). Tell the user
      // why, so a flat 0 doesn't look like a bug.
      if (solved && res.data.tooEasy) {
        setMessage(tr('Correct — too easy for your level. Try harder.'));
      } else if (solved && res.data.practice && !practiceNoteShownRef.current) {
        // Once per session: why a topic solve earns only a few points.
        practiceNoteShownRef.current = true;
        setMessage(tr('Correct! Practice by topic earns small points, because you know what to look for. Healthy Mix counts fully.'));
      }
      // If this is a coach assignment, count this attempt toward it.
      reportAssignmentAttempt(solved);
    } catch (_) { /* ignore network errors for UX */ }
    // Scored: get the next puzzle ready while the user reads the result.
    prefetchNext(puzzle._id || puzzle.id);
  }, [puzzle, reportAssignmentAttempt, trainingMode, hasTheme, theme, hasPieces, piecesParam, hasBand, bandMin, bandMax, user, setHistoryPoints, prefetchNext]);

  // ── Play the opponent's reply move from the solution ──
  const playBotMove = useCallback((idx) => {
    const sol = solutionRef.current;
    if (idx >= sol.length) return;
    setBotThinking(true);
    setTimeout(() => {
      const game = new Chess(chessRef.current.fen());
      const san = sol[idx];
      try {
        let mv;
        try {
          mv = game.move(san);
        } catch (e) {
          const match = game.moves({ verbose: true })
            .find(m => normSan(m.san) === normSan(san));
          if (match) mv = game.move(match); else throw e;
        }
        chessRef.current = game;
        setFen(game.fen());
        if (mv) { setLastMove({ from: mv.from, to: mv.to }); pushPly(mv.san, game.fen(), mv.from, mv.to); }
        moveIndexRef.current = idx + 1;
      } catch (_) { /* ignore */ }
      setBotThinking(false);
    }, 450);
  }, [pushPly]);

  // ── Handle a user move ──
  const handleMove = useCallback((move) => {
    const st = statusRef.current;
    if (introingRef.current) return false;   // the bot's opening move is still playing

    // After the puzzle is over (solved or failed), the board is a free analysis
    // board — accept any legal move for either side, like Lichess.
    if (st === 'solved' || st === 'failed') {
      // Where are we playing from? Three cases, in priority order:
      //   1. inside a variation  -> extend it (or fork a new one from its middle)
      //   2. browsing the mainline -> start a NEW variation there (mainline kept)
      //   3. at the live end of the mainline -> just append to the mainline
      const inVar = activeVar !== null && variations[activeVar];
      let baseFen;
      if (inVar) {
        const vMoves = variations[activeVar].moves;
        const vAt = varViewIdx === null ? vMoves.length - 1 : varViewIdx;
        baseFen = vMoves[vAt] ? vMoves[vAt].fen : plies[variations[activeVar].startIdx].fen;
      } else if (viewIdx !== null && plies[viewIdx]) {
        // The BROWSED ply, whichever it is — including the last one.
        //
        // This used to require `viewIdx < plies.length - 1` and otherwise fall
        // through to chessRef, on the assumption that being on the last ply
        // meant the live board was already there. After exploring a variation
        // it is not: chessRef sits at the end of that sideline. A move played
        // from the last mainline ply was then applied to the VARIATION's
        // position, which is the same confusion that made the board disagree
        // with the highlighted move.
        baseFen = plies[viewIdx].fen;
      } else {
        baseFen = chessRef.current.fen();
      }

      const game = new Chess(baseFen);
      let mv;
      try { mv = game.move(move); } catch (_) { return false; }
      if (!mv) return false;
      const node = { san: mv.san, fen: game.fen(), from: mv.from, to: mv.to };
      chessRef.current = game;
      setFen(game.fen());
      setLastMove({ from: mv.from, to: mv.to });

      if (inVar) {
        // Extend the active variation, truncating anything after the browsed ply
        // (a variation is itself linear — nested sub-variations aren't supported).
        const vAt = varViewIdx === null ? variations[activeVar].moves.length - 1 : varViewIdx;
        setVariations(prev => prev.map((v, i) =>
          i === activeVar ? { ...v, moves: [...v.moves.slice(0, vAt + 1), node] } : v));
        setVarViewIdx(null);
      } else if (viewIdx !== null && viewIdx < plies.length - 1) {
        // Branch off the mainline — the mainline itself is left intact.
        setActiveVar(variations.length);
        setVariations(prev => [...prev, { startIdx: viewIdx, moves: [node] }]);
        setVarViewIdx(null);
        setViewIdx(null);
      } else {
        // Extending the mainline at its end. viewIdx must go back to null
        // ("follow the live position") or the board would stay pinned to the
        // ply that was being viewed when the move was played — now that
        // goToPly sets a real index for the last ply, that index no longer
        // moves on its own.
        pushPly(node.san, node.fen, node.from, node.to);
        setViewIdx(null);
      }
      return true;
    }

    if (st !== 'solving' || botThinking) return false;

    // Position the user played FROM — logged with the attempt so a reviewer can
    // set the board up exactly as the student saw it.
    const fenBeforeAttempt = chessRef.current.fen();
    const game = new Chess(fenBeforeAttempt);
    let result;
    try {
      result = game.move(move);
    } catch (_) {
      return false;
    }
    if (!result) return false;

    const sol = solutionRef.current;
    const idx = moveIndexRef.current;
    const expected = sol[idx];

    // Lichess rule: accept the stored move, OR any move that delivers immediate
    // checkmate (covers "multiple ways to mate" — alternate mates are valid).
    const matchesLine = normSan(result.san) === normSan(expected);
    const isAltMate = game.isCheckmate();

    if (matchesLine || isAltMate) {
      // Correct move — any hint for THIS move has been used up.
      setHint(null);
      chessRef.current = game;
      setFen(game.fen());
      setLastMove({ from: result.from, to: result.to });
      pushPly(result.san, game.fen(), result.from, result.to);
      logAttempt(result.san, true, fenBeforeAttempt);
      moveIndexRef.current = idx + 1;

      // An alternate mate ends the puzzle immediately, even mid-line.
      const isLast = isAltMate || idx + 1 >= sol.length;
      if (isLast) {
        // Puzzle complete. Only counts as a "solve" if it was never failed.
        setStatusSynced('solved');
        if (failedRef.current) {
          setMessage(tr('Correct line. (No points — puzzle was failed.) Free play enabled.'));
          playSound('complete');
        } else {
          setMessage(tr('Success! Well played.'));
          playSound('correct');
          setSessionCorrect(c => c + 1);
          setStreak(s => s + 1);
          pushHistory(true);
          submitResult(true);
        }
      } else {
        setMessage(failedRef.current ? 'Right move — keep going.' : 'Best move! Keep going…');
        setTimeout(() => playBotMove(idx + 1), 350);
      }
      return true;
    }

    // ── Wrong move ──
    // Lichess: rating drops ONCE on the first wrong move, but you can retry.
    if (!failedRef.current) {
      failedRef.current = true;
      setSessionWrong(w => w + 1);
      setStreak(0);
      pushHistory(false);
      submitResult(false); // applies the penalty exactly once
      setMessage(tr('That’s not the move. Try again — no points now.'));
    } else {
      setMessage(tr('Still not it. Try again, or view the solution.'));
    }
    logAttempt(result.san, false, fenBeforeAttempt);
    playSound('wrong');
    // Briefly show the wrong move, then snap back so they can retry.
    setFen(game.fen());
    setLastMove({ from: result.from, to: result.to });
    setTimeout(() => {
      setFen(chessRef.current.fen());
      setLastMove(null);
    }, 550);
    return true;
  }, [botThinking, submitResult, playBotMove, setStatusSynced, pushPly, logAttempt, viewIdx, plies,
      activeVar, variations, varViewIdx]);

  // ── Score the puzzle as failed, once ──
  // Asking for help costs the point exactly like a wrong move does, and costs it
  // only on the FIRST request, so one puzzle is never penalised twice.
  const markFailedOnce = useCallback(() => {
    if (statusRef.current !== 'solving' || failedRef.current) return;
    failedRef.current = true;
    submitResult(false);
    setSessionWrong(w => w + 1);
    setStreak(0);
    pushHistory(false);
  }, [submitResult]);

  // Look up the next solution move in the CURRENT position, as a verbose move
  // (so we get from/to squares for the arrow, not just the SAN text).
  const nextSolutionMove = useCallback(() => {
    const sol = solutionRef.current;
    const i = moveIndexRef.current;
    if (!sol || i >= sol.length) return null;
    try {
      const game = new Chess(chessRef.current.fen());
      const san = sol[i];
      // Match against legal moves rather than trusting the stored string: the
      // same tolerance playBotMove() already applies for loosely-formatted SAN.
      const m = game.moves({ verbose: true })
        .find(x => normSan(x.san) === normSan(san));
      if (!m) return null;
      return { san: m.san, from: m.from, to: m.to };
    } catch (_) { return null; }
  }, []);

  // ── Hint ──
  // Names the piece and where it stands, never where it goes. Enough to break a
  // student out of staring at the wrong side of the board, while leaving the
  // actual idea for them to find.
  const showHint = useCallback(() => {
    const mv = nextSolutionMove();
    if (!mv) return;
    markFailedOnce();
    setHint({ san: mv.san, from: mv.from });
    setMessage(tr('Hint shown. Still your move — try to find it.'));
  }, [nextSolutionMove, markFailedOnce]);

  // ── View solution ──
  // Plays the REST of the line out on the board, one move at a time, so the
  // student sees the whole idea rather than a single next move. The puzzle is
  // marked failed first (exactly as a wrong move would), then the position is
  // handed over as a normal finished board they can step back through.
  //
  // `usedSolutionRef` is what stops a revealed puzzle counting as solved on a
  // later redo — it rides along in the submit payload as `usedSolution`.
  const viewSolution = useCallback(() => {
    if (statusRef.current !== 'solving') return;
    markFailedOnce();
    usedSolutionRef.current = true;
    setHint(null);

    const sol = solutionRef.current || [];
    let i = moveIndexRef.current;
    // setStatusSynced, NOT setStatus: handleMove branches on statusRef, so a
    // plain setStatus left it at 'solving' and the finished board refused every
    // analysis move (each one was checked against the already-ended line).
    if (i >= sol.length) { setStatusSynced('failed'); return; }

    // Stepped rather than instant: a line that appears all at once teaches
    // nothing, and for a Mate in 3 the ORDER is the whole point.
    setBotThinking(true);
    const step = () => {
      if (i >= sol.length) {
        setBotThinking(false);
        setStatusSynced('failed');
        setMessage(tr('That was the full line — step back through it with ◀ to replay it.'));
        return;
      }
      const game = new Chess(chessRef.current.fen());
      const san = sol[i];
      try {
        let mv;
        try { mv = game.move(san); }
        catch (e) {
          const match = game.moves({ verbose: true })
            .find(m => normSan(m.san) === normSan(san));
          if (match) mv = game.move(match); else throw e;
        }
        chessRef.current = game;
        setFen(game.fen());
        if (mv) { setLastMove({ from: mv.from, to: mv.to }); pushPly(mv.san, game.fen(), mv.from, mv.to); }
        i += 1;
        moveIndexRef.current = i;
        setTimeout(step, 600);
      } catch (_) {
        // A move the position will not accept — stop cleanly rather than
        // looping on it, and leave what has been shown so far on the board.
        setBotThinking(false);
        setStatusSynced('failed');
      }
    };
    setTimeout(step, 300);
  }, [markFailedOnce, pushPly, setStatusSynced]);

  // NOTE: the old "Give up — play it out" action was removed from the help
  // buttons. usedSolutionRef is kept: it still rides along in the submit payload
  // as `usedSolution` and gates redo counting.

  const next = () => {
    if (isRedo) {
      // Count a solved redo (only if solved without revealing the solution).
      if (status === 'solved' && !usedSolutionRef.current) {
        setRedoSolved(n => n + 1);
      }
      redoIdxRef.current += 1;
      loadPuzzle();
      return;
    }
    loadPuzzle(puzzle?._id || puzzle?.id);
  };

  // Retry the SAME puzzle from the start (no rating change either way — it was
  // already scored on the first wrong move). Lets the user re-attempt the line.
  const retry = useCallback(() => {
    if (!puzzle) return;
    const game = new Chess(puzzle.fen || 'start');
    chessRef.current = game;
    moveIndexRef.current = 0;
    setFen(game.fen());
    // Back to the starting position → restore the setup-move highlight (not null,
    // or a retry would hide the very hint the first attempt had).
    playIntro(puzzle, game.fen());
    // Retry replays from the start — clear the moves card back to the start position.
    setPlies(initialPlies(puzzle, game.fen()));
    attemptsRef.current = [];   // new puzzle → fresh attempt log
    puzzleStartRef.current = Date.now();   // …and restart the solve clock
    setViewIdx(null);
    clearVariations();
    setEngineOn(false);   // back to solving → engine hidden and off again
    setSelection(null);   // …and the square labels go with it
    setSquareEvals({});
    setHint(null);       // a retry starts from a clean board — no stale hint
    setStatusSynced('solving');
    setMessage(failedRef.current ? 'Retry — find the right line (no points).' : turnPrompt(game));
  }, [puzzle, setStatusSynced, clearVariations, playIntro]);

  // Copy the puzzle's STARTING fen (puzzle.fen is the position at the beginning,
  // before the solution is played) with brief "Copied!" feedback.
  const [fenCopied, setFenCopied] = useState(false);
  const copyFen = useCallback(async () => {
    const startFen = puzzle?.fen;
    if (!startFen) return;
    try {
      await navigator.clipboard.writeText(startFen);
      setFenCopied(true);
      setTimeout(() => setFenCopied(false), 1500);
    } catch { /* clipboard blocked — ignore */ }
  }, [puzzle]);

  // ── Move navigation ──
  // Inside a variation the board follows the VARIATION's moves; otherwise it follows
  // the mainline. `curVar` is the active variation (or null when on the mainline).
  const curVar = activeVar !== null ? variations[activeVar] : null;
  const varAt = curVar
    ? (varViewIdx === null ? curVar.moves.length - 1 : varViewIdx)
    : -1;
  const curVarNode = curVar ? curVar.moves[varAt] : null;

  const atLive = curVar
    ? (varViewIdx === null || varViewIdx >= curVar.moves.length - 1)
    : (viewIdx === null || viewIdx >= plies.length - 1);
  const shownPlyIdx = viewIdx === null ? plies.length - 1 : viewIdx;
  // What the board actually displays: the active variation's ply, else the browsed
  // mainline ply, else the live position.
  const displayFen = introFen ? introFen
    : curVarNode ? curVarNode.fen
    : (viewIdx !== null && plies[viewIdx]) ? plies[viewIdx].fen
    : fen;
  const displayLastMove = introFen ? null
    : curVarNode ? { from: curVarNode.from, to: curVarNode.to }
    : (viewIdx !== null && plies[viewIdx] && plies[viewIdx].from)
      ? { from: plies[viewIdx].from, to: plies[viewIdx].to }
      : lastMove;

  // Jumping to a MAINLINE ply always leaves whatever variation was active.
  //
  // viewIdx is ALWAYS the real index now, including for the last ply.
  //
  // It used to collapse the last ply to null, meaning "show the live position",
  // on the assumption that the live position and the final ply are the same
  // board. They are not, once the user has explored a variation: the live board
  // (`fen`) sits at the end of whatever sideline they last played. So clicking
  // the final mainline move — "Qe6" in the report — said "go live", and live was
  // the variation's position after Qxf5. The move highlighted and the board
  // shown disagreed, and only ever for the LAST move, which is why it looked
  // intermittent.
  //
  // Every other ply already set a real index and behaved correctly; this makes
  // the last one behave the same way.
  const goToPly = useCallback((i) => {
    const clamped = Math.max(0, Math.min(plies.length - 1, i));
    setActiveVar(null);
    setVarViewIdx(null);
    setViewIdx(clamped);
  }, [plies.length]);

  // Jump to a ply inside a specific variation.
  const goToVarPly = useCallback((vIdx, i) => {
    setActiveVar(vIdx);
    setVarViewIdx(i);
    setViewIdx(null);
  }, []);
  const navFirst = useCallback(() => goToPly(0), [goToPly]);
  // Prev/next step INSIDE the active variation when there is one. Stepping back off
  // the front of a variation returns to the mainline ply it branched from.
  const navPrev = useCallback(() => {
    if (curVar) {
      const at = varViewIdx === null ? curVar.moves.length - 1 : varViewIdx;
      if (at > 0) { setVarViewIdx(at - 1); return; }
      goToPly(curVar.startIdx);
      return;
    }
    goToPly((viewIdx === null ? plies.length - 1 : viewIdx) - 1);
  }, [curVar, varViewIdx, goToPly, viewIdx, plies.length]);
  const navNext = useCallback(() => {
    if (curVar) {
      const at = varViewIdx === null ? curVar.moves.length - 1 : varViewIdx;
      if (at < curVar.moves.length - 1) setVarViewIdx(at + 1);
      return;
    }
    goToPly((viewIdx === null ? plies.length - 1 : viewIdx) + 1);
  }, [curVar, varViewIdx, goToPly, viewIdx, plies.length]);
  const navLast = useCallback(() => {
    if (curVar) { setVarViewIdx(null); return; }
    setViewIdx(null);
  }, [curVar]);

  // Keyboard move navigation (←/→ step, Home/End jump). The moves card buttons call
  // the same callbacks; this just adds the shortcut everyone expects from a board.
  // Bound to `window` so it works without clicking the moves list first — but it must
  // stay out of the way of typing and of the rating modal, hence the guards below.
  useEffect(() => {
    const handler = (e) => {
      // Never hijack an editable field, and let modifier combos (browser back, etc.)
      // through untouched.
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // While the rating picker is open the arrows belong to it, not the board.
      if (showRatingModal) return;

      if (e.key === 'ArrowLeft')       { e.preventDefault(); navPrev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); navNext(); }
      else if (e.key === 'Home')       { e.preventDefault(); navFirst(); }
      else if (e.key === 'End')        { e.preventDefault(); navLast(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navPrev, navNext, navFirst, navLast, showRatingModal]);

  // Once the puzzle is over the board becomes a free analysis board: playable from
  // ANY position in the line, including a browsed-back one (moving there forks the
  // line from that point, like a study board). While still solving, moves are only
  // accepted at the live position.
  const puzzleOver = status === 'solved' || status === 'failed';

  // Guided-help overlays. Only drawn on the LIVE position while solving: if the
  // student has stepped back through the moves card, an arrow computed for the
  // live board would sit on a position that is not on screen.
  const showHelpOverlay = status === 'solving' && atLive;
  // Help never draws an arrow any more (that was "Show a move"). The board prop
  // is kept so the component's signature is unchanged, but it is always empty.
  const boardHelpArrows = React.useMemo(() => [], []);
  const boardHelpHighlights = React.useMemo(() => (
    showHelpOverlay && hint ? { [hint.from]: 'var(--color-accent-2)' } : {}
  ), [showHelpOverlay, hint]);
  const boardInteractive =
    puzzleOver || (atLive && status === 'solving' && !botThinking && !introing);
  // Back/start are dead only at the very start of the mainline — inside a variation
  // there is always somewhere to step back to.
  const atStart = !curVar && shownPlyIdx <= 0;

  const toMoveLabel = orientation === 'white' ? 'White to move' : 'Black to move';

  // Run one search per selected-piece target square, sequentially. Results are
  // written as they arrive so numbers fill in progressively rather than the
  // board sitting blank until the last square finishes. Gated on puzzleOver:
  // while the puzzle is still being solved this would be an engine hint.
  useEffect(() => {
    if (!squareEvalsOn || !puzzleOver || !selection || selection.targets.length === 0) {
      setSquareEvals({});
      setEvalBusy(false);
      return undefined;
    }

    const run = ++evalRunRef.current;
    let cancelled = false;

    // Mark every target pending immediately, so the click visibly does something.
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
            const probe = new Chess(displayFen);
            // promotion:'q' — a promotion square would otherwise be an illegal
            // move here and the square would silently get no number.
            const mv = probe.move({ from: selection.from, to: target, promotion: 'q' });
            if (!mv) continue;
            afterFen = probe.fen();
            mated = probe.isCheckmate();
          } catch { continue; }

          // Mate needs no search, and the engine reports it oddly anyway.
          if (mated) {
            if (!cancelled && run === evalRunRef.current) {
              setSquareEvals((prev) => ({ ...prev, [target]: { text: '#', score: 99 } }));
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

          // SIGN: the engine scores from the side to move, which after our
          // candidate move is the OPPONENT. Negating puts the number back into
          // the mover's point of view — without this, good squares read as bad.
          let text, score;
          if (line.scoreType === 'mate') {
            const m = -line.score;
            text = (m > 0 ? '#' : '-#') + Math.abs(m);
            score = m > 0 ? 99 : -99;
          } else {
            score = -line.score / 100;
            text = (score > 0 ? '+' : '') + score.toFixed(1);
          }

          setSquareEvals((prev) => ({ ...prev, [target]: { text, score } }));
        }
      } finally {
        if (!cancelled && run === evalRunRef.current) setEvalBusy(false);
      }
    })();

    return () => {
      cancelled = true;
      // Only stop if a newer run has not already taken over the shared engine.
      // Reading .current AT CLEANUP TIME is the intent here, not a bug: a later
      // run bumping the counter is exactly the case we must not stop.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (run === evalRunRef.current) stockfishService.stop();
    };
  }, [squareEvalsOn, puzzleOver, selection, displayFen]);

  return (
    <div className={`hm-page${isFull ? ' hm-page--fs' : ''}`}>
      {/* Coach assignment progress banner - enhanced glass style */}
      {hasAssignment && (
        <div className="ui-card hm-assign">
          <span>📋 Coach assignment{assignTarget > 0 ? tr(" · {assignProgress}/{assignTarget} puzzles", { assignProgress: assignProgress, assignTarget: assignTarget }) : ''}</span>
          {assignTarget > 0 && (
            <progress className="hm-assign-bar" value={Math.min(assignProgress, assignTarget)} max={assignTarget} />
          )}
        </div>
      )}

      {/* Assignment finished popup - glass version */}
      {assignDone && (
        <div className="hm-done-overlay">
          <div className="ui-card hm-done-card">
            <div className="hm-done-icon">🎉</div>
            <h2 className="hm-done-title">{tr("Assignment finished!")}</h2>
            <p className="hm-done-text">{tr("You completed all")} {assignTarget} {tr("puzzles your coach assigned.")}</p>
            <div className="hm-done-stats">
              <div className="hm-done-stat" data-tone="success">
                <b>{assignDone.solved}</b>
                <span>{tr("SOLVED")}</span>
              </div>
              <div className="hm-done-stat" data-tone="danger">
                <b>{assignDone.failed}</b>
                <span>{tr("FAILED")}</span>
              </div>
              <div className="hm-done-stat" data-tone="warning">
                <b>🔥 {assignDone.maxStreak}</b>
                <span>{tr("BEST STREAK")}</span>
              </div>
            </div>
            <button
              className="hm-btn hm-btn-primary"
              onClick={submitAssignment}
              disabled={assignSubmitting}
            >
              {assignSubmitting ? tr('Submitting…') : tr('Submit to coach')}
            </button>
          </div>
        </div>
      )}

      <div className="hm-layout">

        {/* ── LEFT: rating + controls ── */}
        <aside className="ui-card hm-side">
          <div className="hm-brand">
            <span className="hm-brand-icon">🧩</span>
            <div className="hm-brand-text">
              <div className="hm-brand-title">
                {hasTheme ? themeLabel
                  : hasPieces ? tr("{piecesParam} Pieces", { piecesParam: piecesParam })
                  : 'Healthy Mix'}
              </div>
              <div className="hm-brand-sub">
                {hasTheme ? tr('Themed training (±100 your rating)')
                  : hasPieces ? 'Pieces training (±400 your rating)'
                  : hasBand ? tr("Rating {bandMin}–{bandMax}", { bandMin: bandMin, bandMax: bandMax })
                  : 'Endless tactics'}
              </div>
            </div>
            <button
              className="hm-back-btn"
              onClick={() => navigate('/training')}
              title={tr("Back to Training")}
              aria-label={tr("Back to Training")}
            >
              {tr("← Back")}
            </button>
          </div>

          {hasTheme && (
            <div className="hm-band-badge">
              {tr("🎯 Theme:")} {themeLabel} {tr("only — near your rating")}
            </div>
          )}

          {!hasTheme && hasPieces && (
            <div className="hm-band-badge">
              ♞ {piecesParam} {tr("pieces on the board — near your rating")}
            </div>
          )}

          {!hasTheme && !hasPieces && hasBand && (
            <div className="hm-band-badge">
              {tr("🎯 Filtered:")} {bandMin}–{bandMax} {tr("rated puzzles")}
            </div>
          )}

          {/* Rating card */}
          <div className="hm-rating-card">
            <div className="hm-rating-label">{tr("Your Puzzle Rating")}</div>
            <div className="hm-rating-value">
              {rating}
              {ratingDelta != null && ratingDelta !== 0 && (
                <span className={`hm-rating-delta ${ratingDelta > 0 ? 'up' : 'down'}`}>
                  {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                </span>
              )}
            </div>
            <div className="hm-rating-note">{toMoveLabel}</div>
            {/* Straight to the user's OWN puzzle dashboard (auth-protected route —
                not the public /player/:displayName one, which shows someone else's). */}
            <button
              className="hm-dash-btn"
              onClick={() => navigate('/puzzle-dashboard')}
              title={tr("Open your Puzzle Dashboard")}
            >
              {tr("📊 My Puzzle Dashboard")}
            </button>
          </div>

          {/* Session stats */}
          <div className="hm-stats">
            <div className="hm-stat">
              <span className="hm-stat-num hm-green">{sessionCorrect}</span>
              <span className="hm-stat-label">{tr("Solved")}</span>
            </div>
            <div className="hm-stat">
              <span className="hm-stat-num hm-red">{sessionWrong}</span>
              <span className="hm-stat-label">{tr("Failed")}</span>
            </div>
            <div className="hm-stat">
              <span className="hm-stat-num hm-orange">{streak}</span>
              <span className="hm-stat-label">{tr("Streak")}</span>
            </div>
          </div>

          {/* Training-mode switcher */}
          <div className="hm-modes-wrap">
            <div className="hm-modes-label">{tr("Training mode")}</div>
            <div className="hm-modes">
              <button className={`hm-mode-btn ${trainingMode === 'healthymix' ? 'hm-mode-on' : ''}`} onClick={() => navigate('/training/healthy-mix')}>{tr("🧩 Healthy Mix")}</button>
              <button className={`hm-mode-btn ${trainingMode === 'themes' ? 'hm-mode-on' : ''}`} onClick={() => navigate('/puzzles/themes')}>{tr("🎯 Themes")}</button>
              <button className={`hm-mode-btn ${trainingMode === 'pieces' ? 'hm-mode-on' : ''}`} onClick={() => navigate('/puzzles/pieces')}>{tr("♞ Pieces")}</button>
              <button className={`hm-mode-btn ${trainingMode === 'rating' ? 'hm-mode-on' : ''}`} onClick={() => setShowRatingModal(true)}>{tr("📊 Rating")}</button>
            </div>
          </div>

          {/* Full screen: Stockfish lives here, in the left column's spare
              space, so the moves list on the right keeps its height. */}
          {puzzleOver && isFull && (
            <div className="hm-side-engine">
              <EnginePanel
                fen={displayFen}
                enabled={engineOn && !evalBusy}
                onToggle={() => setEngineOn(v => !v)}
              />
            </div>
          )}
        </aside>

        {/* ── MIDDLE: board ── */}
        <main className="hm-board-col" ref={boardColRef}>
          <div className="hm-board-outer">
            <div className="hm-board-stack">
              <div className="hm-board-wrap" ref={boardWrapRef}>
            <Chessboard
              position={displayFen}
              orientation={orientation}
              boardWidth={boardSize}
              draggable={boardInteractive}
              lastMove={displayLastMove}
              onDrop={(from, to, promotion) =>
                handleMove({ from, to, promotion: promotion || 'q' })
              }
              onSelectionChange={squareEvalsOn && puzzleOver ? setSelection : undefined}
              squareEvals={squareEvalsOn && puzzleOver ? squareEvals : undefined}
              // Guided help. A hint only rings the piece to move, so it points
              // at the idea without giving the move away. It is suppressed while
              // browsing history, where a highlight computed for the live
              // position would be pointing at the wrong board.
              arrows={boardHelpArrows}
              highlightSquares={boardHelpHighlights}
              // Take ownership of the drag. Left to itself the board clamps the
              // grip only to a fixed maxBoardWidth (900) and to viewport HEIGHT
              // — never to the column it sits in — so dragging it wider simply
              // drew over the moves card. Owning the value lets the page shrink
              // the side cards first and cap the board at what is actually free.
              onResize={onBoardResize}
              maxBoardWidth={maxBoardWidth}
              // Smaller a-h / 1-8 labels on phones. The board draws them INSIDE
              // the squares at small sizes (squareSize * 0.3), which at a
              // full-width phone board is ~14px — large enough to crowd the
              // pieces. 0.72 brings that back to ~10px.
              // Full screen draws the labels inside the squares, where the
              // default size is large; 0.55 keeps them small in the corner.
              coordinateScale={isPhoneBoard ? 0.72 : isFull ? 0.55 : 1}
              // Full screen: labels inside the board, so it gets the gutter too.
              coordinatesInside={isFull}
              desktopHeightRatio={isFull ? 1 : 0.92}
            />
            {/* Exhausted overlay */}
            {exhausted && (
              <div className="hm-exhausted-overlay">
                <div className="ui-card hm-exhausted-card">
                  <div className="hm-exhausted-icon">✅</div>
                  <h3 className="hm-exhausted-title">
                    {tr("All")} {exhausted.pieces}{tr("-piece puzzles done!")}
                  </h3>
                  <p className="hm-exhausted-text">
                    {tr("You've completed all")} {exhausted.total} {tr("puzzle")}{exhausted.total === 1 ? '' : 's'} {tr("with")}
                    {' '}{exhausted.pieces} {tr("pieces. Pick a different piece count to keep training.")}
                  </p>
                  <button
                    className="hm-btn hm-btn-primary"
                    onClick={() => navigate('/puzzles/pieces')}
                  >
                    {tr("Pick another piece count →")}
                  </button>
                </div>
              </div>
            )}

            {/* Redo complete overlay */}
            {redoDone && (() => {
              const pct = redoTotal ? Math.round((redoSolved / redoTotal) * 100) : 0;
              const good = pct >= 70;
              return (
                <div className="hm-exhausted-overlay">
                  <div className="ui-card hm-exhausted-card">
                    <div className="hm-exhausted-icon">{good ? '🎉' : '📈'}</div>
                    <h3 className="hm-exhausted-title">
                      {tr("Redo complete —")} {redoSolved}/{redoTotal} {tr("solved (")}{pct}%)
                    </h3>
                    <p className="hm-exhausted-text">
                      {redoSolved === redoTotal
                        ? 'You have finished all your mistakes — every one solved. Nothing left to redo.'
                        : good
                          ? 'Great improvement! You handled most of your earlier mistakes.'
                          : 'Some of these still need work — keep practicing these themes.'}
                    </p>
                    {/* Two ways on: back to the dashboard to see the mistake
                        count fall, or straight into ordinary training without
                        the round trip. Continue leaves redo mode by dropping
                        the ?redo=1 flag, and clears the queue so a later redo
                        starts fresh rather than replaying this finished set. */}
                    <div className="hm-exhausted-actions">
                      <button
                        className="hm-btn hm-btn-primary"
                        onClick={() => navigate('/puzzle-dashboard')}
                      >
                        {tr("Back to Puzzle Dashboard →")}
                      </button>
                      <button
                        className="hm-btn"
                        onClick={() => {
                          sessionStorage.removeItem('redoPuzzleIds');
                          redoQueueRef.current = null;
                          redoIdxRef.current = 0;
                          setRedoDone(false);
                          setRedoTotal(0);
                          setRedoSolved(0);
                          navigate('/training/healthy-mix', { replace: true });
                        }}
                      >
                        {tr("Continue training →")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
            </div>
          </div>

          {/* ── MOBILE TOOLBAR (phones/tablets only; CSS hides it on desktop) ──
              Directly under the board:
                move buttons  |  Stockfish on/off  |  burger
              The move buttons are DISABLED until the puzzle is over, so the
              line cannot be stepped through as a hint while solving. The
              Stockfish toggle only appears once the puzzle is over, for the
              same reason. The burger is ALWAYS enabled — it holds navigation,
              not puzzle information. */}
          <div className="hm-mobilebar">
            {/* Identical gating to the Moves card's own arrows — atStart /
                atLive, nothing else. Back enables as soon as there is a move to
                step back to, and forward enables once you have stepped back.
                An earlier `!puzzleOver` gate here was wrong: it kept the arrows
                dead while solving even after moves had been played, which is
                not how the moves card behaves. */}
            <span className="hm-mobilebar-nav">
              <button className="hm-nav-btn" onClick={navFirst} disabled={atStart} title={tr("Start")}>⏮</button>
              <button className="hm-nav-btn" onClick={navPrev}  disabled={atStart} title={tr("Previous move")}>◀</button>
              <button className="hm-nav-btn" onClick={navNext}  disabled={atLive}  title={tr("Next move")}>▶</button>
              <button className="hm-nav-btn" onClick={navLast}  disabled={atLive}  title={tr("Latest")}>⏭</button>
            </span>

            {puzzleOver && (
              <button
                type="button"
                className={`hm-mobilebar-engine${engineOn ? ' on' : ''}`}
                onClick={() => setEngineOn(v => !v)}
                aria-pressed={engineOn}
                title={tr("Stockfish analysis")}
              >
                🐟 <span className="hm-mobilebar-engine-state">{engineOn ? 'On' : 'Off'}</span>
              </button>
            )}

            <button
              type="button"
              className="hm-mobilebar-burger"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={tr("Training modes, rating and session")}
              title={tr("More")}
            >
              ☰
            </button>
          </div>

          {/* Board tools — Retry · Copy FEN · Square evals, in one row directly
              under the board and above the session strip. They were split
              across two columns (the pill in the left sidebar, Retry/Copy FEN
              in the right controls); grouped here they read as one set of
              actions on the position you are looking at, and neither side
              column pays for them. Width-matched to the board so the rows line up
              with its edges.
              Width-matched to the board so the row lines up with it exactly. */}
          {puzzleOver && (
            <div className="hm-boardtools">
              <button className="hm-boardtool" onClick={retry}>{tr("↻ Retry")}</button>
              <button className="hm-boardtool" onClick={copyFen}>
                {fenCopied ? tr('✓ Copied') : tr('📋 Copy FEN')}
              </button>
              <button
                type="button"
                className={`hm-boardtool hm-boardtool--eval${squareEvalsOn ? ' on' : ''}`}
                onClick={toggleSquareEvals}
                aria-pressed={squareEvalsOn}
                title={tr("Click a piece and every square it can reach shows the eval after moving there.")}
              >
                {/* Labelled just "Eval" on the narrow mobile row — "Square
                    evals" is the long form kept for wider screens. */}
                🎯 <span className="hm-boardtool-longlabel">{tr("Square evals")}</span>
                <span className="hm-boardtool-shortlabel">{tr("Eval")}</span>
                <span className="hm-boardtool-state">
                  {squareEvalsOn ? (evalBusy ? '…' : tr('On')) : tr('Off')}
                </span>
              </button>
            </div>
          )}

          {/* Session result strip */}
          {sessionHistory.length > 0 && (
            <div className="ui-card hm-history">
              <div className="hm-history-head">
                <span className="hm-history-title">{tr("This session")}</span>
                <span className="hm-history-count">
                  <span className="hm-green">{sessionCorrect} ✓</span>
                  {' · '}
                  <span className="hm-red">{sessionWrong} ✗</span>
                </span>
              </div>
              <div className="hm-history-marks">
                {sessionHistory.map((h, i) => {
                  // Show the RATING CHANGE where there was one, and fall back to
                  // a plain tick/cross where there wasn't — a too-easy solve and
                  // an already-failed retry both score 0, and "+0" would read as
                  // a bug rather than as "no points this time".
                  //   points > 0  → +12   (green)
                  //   points < 0  → −12   (red)
                  //   points === 0 or not yet known → ✓ / ✗
                  const pts = h.points;
                  const scored = typeof pts === 'number' && pts !== 0;
                  const label = scored ? (pts > 0 ? `+${pts}` : `${pts}`) : (h.correct ? '✓' : '✗');
                  const outcome = h.correct ? 'solved' : 'failed';
                  const ptsNote = scored
                    ? tr(" · {v0}{pts} rating", { v0: pts > 0 ? '+' : '', pts: pts })
                    : (pts === 0 ? ' · no rating change' : '');
                  return (
                    <span
                      key={i}
                      className={`hm-mark ${h.correct ? 'hm-mark-ok' : 'hm-mark-bad'}${scored ? ' hm-mark-pts' : ''}`}
                      title={`Puzzle ${i + 1}${h.rating ? ` · ${h.rating}` : ''}${h.topic && h.topic !== 'mixed' ? ` · ${h.topic}` : ''} — ${outcome}${ptsNote}`}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        {/* ── RIGHT: moves card + controls ── */}
        <div className="hm-right-col">
          {/* Stockfish (top 3 lines) — only AFTER the puzzle is over, so it can't be
              used as a hint while solving. Default off; the panel's own switch turns
              it on. It follows `displayFen`, so browsing the line or a variation
              re-analyses that exact position. */}
          {/* `enabled` also goes false while the square evaluations are running:
              stockfishService is ONE shared worker, so if the panel kept its own
              search going the two would stop() each other and both return
              nothing. The panel resumes the moment the squares finish. */}
          {puzzleOver && !isFull && (
            <EnginePanel
              fen={displayFen}
              enabled={engineOn && !evalBusy}
              onToggle={() => setEngineOn(v => !v)}
            />
          )}
          <MovesPanel {...{ plies, shownPlyIdx, atLive, atStart, navFirst, navPrev, navNext,
                            navLast, goToPly, variations, activeVar, varViewIdx, goToVarPly }} />
          <div className="ui-card hm-controls">
            {/* The prompt line, with the HINT as a bulb beside it.
                A full-width "💡 Hint" button sat in the row of actions below,
                where it read as a main choice; a student wanting a nudge
                reaches for it right where the instruction is, and a small bulb
                keeps it as a nudge rather than an offer to give up. */}
            <div className="hm-message-row">
              <span className="hm-message-inline">{message}</span>
              {status === 'solving' && atLive && !hint && (
                <button
                  className="hm-bulb"
                  onClick={showHint}
                  title={tr("Hint")}
                  aria-label={tr("Show a hint")}
                >
                  {/* The word matters as much as the icon. A bare bulb assumes
                      the reader already knows what it does — beginners do not,
                      and the `title` tooltip needs a hover, so on a phone it
                      never appears at all. */}
                  <span aria-hidden="true">💡</span>
                  <span className="hm-bulb-label">{tr("Hint")}</span>
                </button>
              )}
              {/* Mute. Sits beside the hint because this row is the one place
                  a student already looks between moves. */}
              <button
                className={`hm-sound ${soundOn ? 'is-on' : 'is-off'}`}
                onClick={toggleSound}
                title={soundOn ? tr('Mute sounds') : tr('Turn sounds on')}
                aria-label={soundOn ? tr('Mute sounds') : tr('Turn sounds on')}
                aria-pressed={!soundOn}
              >
                {soundOn ? '🔊' : '🔇'}
              </button>
            </div>

            {/* The wording half of the hint — the board rings the piece, this
                names its square. Mirrors the board overlay exactly. */}
            {status === 'solving' && atLive && hint && (
              <div className="hm-help-note">
                <span className="hm-help-label">{tr("Hint:")}</span>
                <span className="hm-help-sub">
                  {tr("look at the piece on")} <strong>{hint.from}</strong>
                </span>
              </div>
            )}

            {/* While solving */}
            {status === 'solving' && failedRef.current && (
              <button className="hm-btn hm-btn-ghost" onClick={retry}>
                {tr("↻ Retry from start")}
              </button>
            )}
            {/* ── View solution ─────────────────────────────────────────────
                The hint moved to the bulb beside the prompt above, so this slot
                now holds the stronger option: play the WHOLE line out. A
                student who is stuck learns nothing from a puzzle they abandon,
                and seeing the full idea — in order — is how the pattern sticks.
                Costs the point, exactly as a wrong move does. */}
            {status === 'solving' && atLive && !botThinking && (
              <button className="hm-btn hm-btn-ghost" onClick={viewSolution}>
                {tr("👁 View solution")}
              </button>
            )}

            {/* After the puzzle is over (solved or failed) */}
            {(status === 'solved' || status === 'failed') && (
              <>
                <button className="hm-btn hm-btn-primary" onClick={next}>
                  {tr("Next puzzle →")}
                </button>
              </>
            )}
          </div>
        </div>

      </div>

      {/* ── MOBILE "more" SHEET ──────────────────────────────────────────────
          Everything the phone layout takes off the main column: the four
          training modes, the player's rating with the Puzzle Dashboard button,
          and this session's result strip. Opened from the burger beside the
          move buttons. */}
      {mobileMenuOpen && (
        <div className="hm-sheet-overlay" onClick={() => setMobileMenuOpen(false)}>
          <div className="ui-card hm-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={tr("Training menu")}>
            <div className="hm-sheet-head">
              <span className="hm-sheet-title">{tr("Training")}</span>
              <button className="hm-sheet-close" onClick={() => setMobileMenuOpen(false)} aria-label={tr("Close")}>×</button>
            </div>

            {/* Rating + dashboard */}
            <div className="hm-sheet-rating">
              <div className="hm-sheet-rating-label">{tr("Your Puzzle Rating")}</div>
              <div className="hm-sheet-rating-value">
                {rating}
                {ratingDelta !== 0 && (
                  <span className={`hm-rating-delta ${ratingDelta > 0 ? 'up' : 'down'}`}>
                    {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                  </span>
                )}
              </div>
              <button
                className="hm-dash-btn"
                onClick={() => { setMobileMenuOpen(false); navigate('/puzzle-dashboard'); }}
              >
                {tr("📊 My Puzzle Dashboard")}
              </button>
            </div>

            {/* Training modes — all four */}
            <div className="hm-sheet-section">
              <div className="hm-modes-label">{tr("Training mode")}</div>
              <div className="hm-modes">
                <button className={`hm-mode-btn ${trainingMode === 'healthymix' ? 'hm-mode-on' : ''}`} onClick={() => { setMobileMenuOpen(false); navigate('/training/healthy-mix'); }}>{tr("🧩 Healthy Mix")}</button>
                <button className={`hm-mode-btn ${trainingMode === 'themes' ? 'hm-mode-on' : ''}`} onClick={() => { setMobileMenuOpen(false); navigate('/puzzles/themes'); }}>{tr("🎯 Themes")}</button>
                <button className={`hm-mode-btn ${trainingMode === 'pieces' ? 'hm-mode-on' : ''}`} onClick={() => { setMobileMenuOpen(false); navigate('/puzzles/pieces'); }}>{tr("♞ Pieces")}</button>
                <button className={`hm-mode-btn ${trainingMode === 'rating' ? 'hm-mode-on' : ''}`} onClick={() => { setMobileMenuOpen(false); setShowRatingModal(true); }}>{tr("📊 Rating")}</button>
              </div>
            </div>

            {/* This session */}
            {sessionHistory.length > 0 && (
              <div className="hm-sheet-section">
                <div className="hm-modes-label">{tr("This session")}</div>
                <div className="hm-history-count">
                  <span className="hm-green">{sessionCorrect} ✓</span>
                  {' · '}
                  <span className="hm-red">{sessionWrong} ✗</span>
                </div>
                <div className="hm-history-marks">
                  {sessionHistory.map((h, i) => {
                    const pts = h.points;
                    const scored = typeof pts === 'number' && pts !== 0;
                    const label = scored ? (pts > 0 ? `+${pts}` : `${pts}`) : (h.correct ? '✓' : '✗');
                    return (
                      <span key={i} className={`hm-mark ${h.correct ? 'hm-mark-ok' : 'hm-mark-bad'}${scored ? ' hm-mark-pts' : ''}`}>
                        {label}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rating band picker */}
      {showRatingModal && (
        <div className="hm-modal-overlay" onClick={() => setShowRatingModal(false)}>
          <div className="ui-card hm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="hm-modal-head">
              <div>
                <h3 className="hm-modal-title">{tr("Choose a Rating Range")}</h3>
                <p className="hm-modal-sub">{tr("You'll only get puzzles from the range you pick.")}</p>
              </div>
              <button className="hm-modal-close" onClick={() => setShowRatingModal(false)}>×</button>
            </div>
            {ratingBands.length === 0 ? (
              <div className="hm-modal-loading">{tr("Loading ranges…")}</div>
            ) : (
              <div className="hm-band-grid">
                {ratingBands.map(b => (
                  <button
                    key={b.min}
                    className={`hm-band ${hasBand && Number(bandMin) === b.min && Number(bandMax) === b.max ? 'hm-band-on' : ''}`}
                    onClick={() => chooseBand(b)}
                  >
                    <span className="hm-band-range">{b.min}–{b.max}</span>
                    {typeof b.count === 'number' && (
                      <span className="hm-band-count">{b.count.toLocaleString()} {tr("puzzles")}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}