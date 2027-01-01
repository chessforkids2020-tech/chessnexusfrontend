import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import api from '../api';
import Chessboard from '../components/Chessboard';
import FenCopyBar from '../components/FenCopyBar';
import StudyEditBoard from '../components/study/StudyEditBoard';
import { useBoardEditor, pieceCode } from '../components/study/useBoardEditor';
import { usePieceTheme } from '../contexts/PieceThemeContext';
import { Chess } from 'chess.js';
import { useAuth } from '../contexts/AuthContext';
import EditableBoard from '../components/PositionEditor/EditableBoard';
import PieceSelector from '../components/PositionEditor/PieceSelector';
import SetupControls from '../components/PositionEditor/SetupControls';
import FenBar from '../components/PositionEditor/FenBar';
import { useAnalysisTree } from '../hooks/useAnalysisTree';
import useSquareEvals from '../hooks/useSquareEvals';
import StudyMovesCard from '../components/StudyMovesCard';
import SolutionText from '../components/SolutionText';
import { parseSolutionTree, formatSolutionTree } from '../utils/solutionLine';
import '../css/study-puzzle.css';
import '../css/user-study.css';
import { t as tr } from '../i18n/LanguageContext';

// `tree` with a node that playMove just created (its state update hasn't landed yet).
const withNode = (tree, node) => {
  if (tree.nodes[node.id]) return tree;
  const parent = tree.nodes[node.parentId];
  return {
    ...tree,
    nodes: { ...tree.nodes, [node.id]: node, [parent.id]: { ...parent, children: [...parent.children, node.id] } },
  };
};

// ── Full-screen board layout budget ────────────────────────────────────────
// This route renders OUTSIDE UserLayout (see App.jsx), so the whole viewport
// belongs to the study. Same layout as the main Study positions page
// (css/study-puzzle.css spv-): positions | board | moves. The board is sized
// by arithmetic over these numbers (keep them in step with that CSS), so it
// is right on the first paint with no resize flash.
const PAGE_PAD_X = 16;         // spv-page desktop:px-4
const PAGE_PAD_Y = 4;          // spv-page desktop:py-1
const LEFT_W = 200;            // positions column minimum (grows to 320)
const RIGHT_W = 300;           // moves column minimum (grows to 600)
const COL_GAP = 12;            // spv-main gap-3
const BELOW_BOARD = 40;        // the tool row under the board (spv-center gap 6 + spv-bar 34)

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const START_POS = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EDIT_PIECES = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];
// Load a FEN without chess.js's checks — the position is mid-edit.
const looseChess = (fen) => {
  try { return new Chess(fen, { skipValidation: true }); } catch { return null; }
};
// A playable copy of an edited position, or an error to show. Castling /
// en-passant rights that no longer fit the pieces are dropped rather than
// rejecting the whole position.
const playableFen = (fen) => {
  const kings = { K: 0, k: 0 };
  for (const ch of fen.split(' ')[0]) if (ch in kings) kings[ch] += 1;
  if (kings.K !== 1) return { error: 'White needs exactly one king' };
  if (kings.k !== 1) return { error: 'Black needs exactly one king' };
  const tries = [fen, fen.split(' ').map((f, i) => (i === 2 || i === 3 ? '-' : f)).join(' ')];
  for (const f of tries) {
    try { return { fen: new Chess(f).fen() }; } catch { /* try the next */ }
  }
  return { error: 'This position is not legal (is the side not to move in check?)' };
};

const UserStudyPuzzleView = () => {
  const { id, chapterId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: authUser } = useAuth();
  // The same page serves /my-studies/… and /public-studies/…: go back to the right one.
  const basePath = location.pathname.startsWith('/my-studies') ? '/my-studies' : '/public-studies';

  const [puzzles, setPuzzles] = useState([]);
  const [currentPuzzleIndex, setCurrentPuzzleIndex] = useState(0);

  // Lichess-style in-memory analysis tree (mainline + variations). The board's
  // position is always the tree's current node; navigating never deletes moves.
  const START_FEN = new Chess().fen();
  const analysis = useAnalysisTree(START_FEN);
  const { current: currentNode } = analysis;
  // A Chess instance for the current node — used for turn/legal-move checks.
  const chess = useMemo(() => new Chess(currentNode.fen), [currentNode.fen]);
  // Square evals: click a piece → each square it can reach shows the eval after
  // that move. Uses the shared stockfishService, separate from this page's own
  // Stockfish workers. Off while playing vs Stockfish. Remembered under the same
  // key as Healthy Mix / Analyse my games.
  const [squaresOn, setSquaresOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquares = useCallback(() => {
    setSquaresOn(prev => {
      const next = !prev;
      try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const [studyName, setStudyName] = useState('');
  const [chapterName, setChapterName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isMobile, setIsMobile] = useState(false);
  const [showPuzzleList, setShowPuzzleList] = useState(false);
  const [boardOrientation, setBoardOrientation] = useState('white');
  const [boardWidth, setBoardWidth] = useState(380);


  // Study owner + create position modal state
  const [studyOwnerId, setStudyOwnerId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editorChess, setEditorChess] = useState(() => new Chess());
  const [editorSelectedPiece, setEditorSelectedPiece] = useState(undefined);
  const [editorOrientation, setEditorOrientation] = useState('white');
  const [posTitle, setPosTitle] = useState('');
  const [posSolution, setPosSolution] = useState('');
  const [posCreating, setPosCreating] = useState(false);
  const [posError, setPosError] = useState('');

  // Comments (creator only): a comment is attached to one move and saved with
  // the moves. commentFor = id of the move being commented on (null = closed).
  // (User studies have no descriptions — admin only.)
  const [commentFor, setCommentFor] = useState(null);
  const [commentText, setCommentText] = useState('');

  // Auto-record (creator only): moves the study's creator plays on the board are
  // saved as this position's moves (mainline + sidelines) — no Record button.
  // Anyone else's moves are only local analysis and are never saved, even in a
  // public study.
  //   recordable — false when the saved text is hand-written prose (then nothing
  //                is overwritten unless the creator explicitly replaces it).
  //   recordedRef — ids of the tree nodes that make up the saved moves; moves
  //                 played while paused / vs Stockfish stay out of it.
  const [recordable, setRecordable] = useState(true);
  const [recOn, setRecOn] = useState(true);
  const [recStatus, setRecStatus] = useState('');   // '' | 'saving' | 'saved' | 'error'
  const creatorRef = useRef(false);
  const recordedRef = useRef(new Set());
  const recPendingRef = useRef(null);               // { puzzleId, text } awaiting save
  const recTimerRef = useRef(null);

  // Stockfish mode
  const [sfMode, setSfMode] = useState(false);
  const [sfReady, setSfReady] = useState(false);
  const [sfThinking, setSfThinking] = useState(false);
  const [humanColor, setHumanColor] = useState('white');
  const [sfLevel, setSfLevel] = useState('medium');

  // ── Analysis mode (evaluate the CURRENT position; does not play moves) ──
  // Separate from "play vs Stockfish": this runs an infinite search on whatever
  // position is on the board and streams back the top three lines.
  const [anMode, setAnMode] = useState(false);
  const { squareEvals, onSelectionChange } = useSquareEvals(currentNode.fen, squaresOn && !sfMode);
  // Top-3 engine lines, keyed by MultiPV index: { 1: {cp|mate, san}, 2: …, 3: … }.
  // Keyed rather than an array because Stockfish emits each line separately and
  // out of order, so we overwrite per index and render whatever we have.
  const [anLines, setAnLines] = useState({});
  const [anDepth, setAnDepth] = useState(0);

  const chessboardRef = useRef(null);

  // Stockfish refs
  const sfWorkerRef = useRef(null);
  const sfReadyRef = useRef(false);
  const sfModeRef = useRef(false);
  const sfThinkingRef = useRef(false);
  const humanColorRef = useRef('white');
  // Analysis uses its OWN worker so it never fights the play-vs-Stockfish one for
  // the same engine instance (two `go` commands on one worker cancel each other).
  const anWorkerRef = useRef(null);
  const anModeRef = useRef(false);
  const anFenRef = useRef('');   // FEN the current search is running on (for SAN + POV)
  // With 3 lines on, this Stockfish build crashes ("RuntimeError: unreachable")
  // if a new search starts before the old one has finished stopping. So a new
  // position waits in anPendingFenRef until the engine answers 'bestmove'.
  const anSearchingRef = useRef(false);
  const anPendingFenRef = useRef(null);

  /* ── responsive ─────────────────────────────── */
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 1024);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Phones & tablets: one column, the board as wide as the page (12px
      // padding each side), but never taller than the screen under the top bar.
      if (w <= 1024) setBoardWidth(Math.max(260, Math.min(720, w - 24, h - 90)));
      else {
        // Desktop: the full height, minus the tool row under the board and
        // what the two side columns need — so board + tools fit one screen.
        const centre = w - PAGE_PAD_X * 2 - LEFT_W - RIGHT_W - COL_GAP * 2;
        const byHeight = h - PAGE_PAD_Y * 2 - BELOW_BOARD;
        setBoardWidth(Math.max(360, Math.floor(Math.min(centre, byHeight))));
      }
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  /* ── fetch ───────────────────────────────────── */
  useEffect(() => {
    const fetchStudy = async () => {
      try {
        const res = await api.get(`/api/user-studies/${id}`);
        const study = res.data;
        setStudyName(study.name);
        setStudyOwnerId(study.userId);
        // Set before loadPuzzle below, which needs it to preload the solution.
        const uid = authUser?.id || authUser?._id;
        creatorRef.current = !!uid && !!study.userId && String(study.userId) === String(uid);
        const chapter = study.chapters.find(c => c._id?.toString() === chapterId?.toString());
        if (!chapter) { setError(tr('Chapter not found')); setLoading(false); return; }
        setChapterName(chapter.name);
        const list = chapter.puzzles || [];
        setPuzzles(list);
        if (list.length > 0) loadPuzzle(list[0]);

        api.post('/api/study/view', { studyId: id, chapterId }).catch(() => {});
      } catch {
        setError(tr('Failed to load study'));
      } finally {
        setLoading(false);
      }
    };
    fetchStudy();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, chapterId]);

  /* ── puzzle helpers ──────────────────────────── */
  // Save the pending recorded solution now (debounce fired, or we're leaving
  // this position / the page). Updates the list by _id, so it is safe after the
  // creator has already moved on to another position.
  const flushRecSave = () => {
    clearTimeout(recTimerRef.current);
    const pending = recPendingRef.current;
    if (!pending) return;
    recPendingRef.current = null;
    setRecStatus('saving');
    api.patch(`/api/user-studies/${pending.studyId}/chapters/${pending.chapterId}/puzzles/${pending.puzzleId}`, { solution: pending.text })
      .then(() => setRecStatus(recPendingRef.current ? 'saving' : 'saved'))
      .catch(() => setRecStatus('error'));
  };

  // Store `text` as the moves of `puzzle`: shown at once, saved shortly after.
  const recordSolution = (puzzle, text) => {
    if (!puzzle?._id) return;
    setRecordable(true);
    setPuzzles(prev => prev.map(q => (q._id === puzzle._id ? { ...q, solution: text } : q)));
    recPendingRef.current = { studyId: id, chapterId, puzzleId: puzzle._id, text };
    setRecStatus('saving');
    clearTimeout(recTimerRef.current);
    recTimerRef.current = setTimeout(flushRecSave, 700);
  };

  // Save the recorded part of tree `t` as the current position's moves.
  const saveTree = (t) => {
    const keep = recordedRef.current;
    recordSolution(puzzles[currentPuzzleIndex], formatSolutionTree(t, (nid) => keep.has(nid)));
  };

  // Don't lose the last few moves if the creator closes the page mid-debounce.
  useEffect(() => () => flushRecSave(), []);

  const loadPuzzle = (puzzle) => {
    flushRecSave();
    setRecStatus('');
    setEditing(false);
    setOffPosition(false);
    // Reset SF when switching puzzle
    if (sfModeRef.current) {
      if (sfWorkerRef.current) { sfWorkerRef.current.terminate(); sfWorkerRef.current = null; }
      sfReadyRef.current = false; sfModeRef.current = false; sfThinkingRef.current = false;
      setSfMode(false); setSfReady(false); setSfThinking(false);
    }
    // Saved moves (mainline + sidelines) go into the move tree for everyone, with
    // the board at the start. Prose (null) is shown as notes instead, and is
    // protected from being overwritten.
    const parsed = parseSolutionTree(puzzle.solution, puzzle.fen);
    setRecordable(parsed !== null);
    let t;
    try {
      const c = new Chess(puzzle.fen);
      setBoardOrientation(c.turn() === 'b' ? 'black' : 'white');
      t = analysis.load(c.fen(), parsed);
    } catch {
      setBoardOrientation('white');
      t = analysis.load(new Chess().fen(), null);
    }
    recordedRef.current = new Set(Object.keys(t.nodes));
  };

  const handleMove = (source, target, promo) => {
    // Play into the analysis tree. Same move advances; a different move from a
    // past position branches into a new sideline (Lichess behaviour).
    const before = analysis.tree;
    const node = analysis.playMove({ from: source, to: target, promotion: promo || 'q' });
    // Auto-record — creator only, and never while playing Stockfish. Replaying
    // saved moves changes nothing; a new move is saved together with the line
    // leading to it.
    if (node && creatorRef.current && recOn && recordable && !sfModeRef.current && !offPositionRef.current
        && !recordedRef.current.has(node.id)) {
      const t = withNode(before, node);
      for (let n = node; n; n = t.nodes[n.parentId]) recordedRef.current.add(n.id);
      saveTree(t);
    }
    return !!node;
  };

  // ⏭ — follow the current line (first children) to its end.
  const moveToEnd = () => {
    let n = analysis.tree.nodes[analysis.tree.currentId];
    while (n?.children.length) n = analysis.tree.nodes[n.children[0]];
    if (n) analysis.goTo(n.id);
  };

  const moveBackward = () => {
    analysis.back();
  };

  const moveForward = () => {
    analysis.forward();
  };

  const selectPuzzle = (index) => {
    setCurrentPuzzleIndex(index);
    loadPuzzle(puzzles[index]);
    // Close an open comment box — it belongs to the previous position's moves.
    setCommentFor(null);
    if (isMobile) setShowPuzzleList(false);
  };

  const resetPosition = () => {
    if (puzzles[currentPuzzleIndex]) {
      loadPuzzle(puzzles[currentPuzzleIndex]);
    }
  };

  // ── Edit position, right here ─────────────────────────────────────────────
  // The board becomes editable and the right card shows the piece tools; "Study
  // this position" loads the result as a fresh line to analyse. It is only on
  // this screen: nothing is saved, not even for the study's creator (whose
  // auto-save stays off until ↺ Reset or another position is picked).
  const [editing, setEditing] = useState(false);
  const [editChess, setEditChess] = useState(null);
  const [editErr, setEditErr] = useState('');
  const [offPosition, setOffPositionState] = useState(false);
  const offPositionRef = useRef(false);
  const setOffPosition = (v) => { offPositionRef.current = v; setOffPositionState(v); };
  const setEditFen = (fen) => { const c = looseChess(fen); if (c) { setEditChess(c); setEditErr(''); } };
  const editor = useBoardEditor({
    fen: editing && editChess ? editChess.fen() : '',
    onFenChange: setEditFen,
    orientation: boardOrientation,
  });
  const { getPieceSrc } = usePieceTheme();
  const editFields = editChess ? editChess.fen().split(' ') : [];
  const setEditField = (i, v) => {
    const f = [...editFields]; f[i] = v; setEditFen(f.join(' '));
  };
  const toggleCastle = (flag) => {
    const cur = (editFields[2] || '-').replace('-', '');
    const next = cur.includes(flag) ? cur.replace(flag, '') : cur + flag;
    setEditField(2, ['K', 'Q', 'k', 'q'].filter(x => next.includes(x)).join('') || '-');
  };
  const startEdit = () => {
    if (sfModeRef.current) stopSfWorker();
    setCommentFor(null);
    setEditChess(looseChess(currentNode.fen));
    editor.setTool(undefined);
    setEditErr('');
    setEditing(true);
  };
  const studyEdited = () => {
    const res = playableFen(editChess.fen());
    if (res.error) { setEditErr(tr(res.error)); return; }
    flushRecSave();
    setOffPosition(true);
    analysis.load(res.fen, null);
    setBoardOrientation(res.fen.split(' ')[1] === 'b' ? 'black' : 'white');
    setEditing(false);
  };

  // Highlight the move that produced the current position — taken straight from
  // the current tree node (null at the root / start position).
  const lastMove = (currentNode.from && currentNode.to)
    ? { from: currentNode.from, to: currentNode.to }
    : null;

  /* ── Stockfish Mode ───────────────────────────── */
  useEffect(() => { return () => { if (sfWorkerRef.current) sfWorkerRef.current.terminate(); }; }, []);

  const stopSfWorker = () => {
    if (sfWorkerRef.current) { sfWorkerRef.current.terminate(); sfWorkerRef.current = null; }
    sfReadyRef.current = false; sfModeRef.current = false; sfThinkingRef.current = false;
    setSfMode(false); setSfReady(false); setSfThinking(false);
  };

  const toggleSfMode = useCallback(() => {
    if (sfModeRef.current) {
      stopSfWorker();
    } else {
      const hc = boardOrientation;
      humanColorRef.current = hc;
      setHumanColor(hc);
      sfModeRef.current = true;
      setSfMode(true);
      setSfReady(false);
      if (sfWorkerRef.current) sfWorkerRef.current.terminate();
      const w = new Worker('/stockfish.js');
      sfWorkerRef.current = w;
      sfReadyRef.current = false;
      w.onmessage = (e) => {
        if (e.data.includes('uciok')) w.postMessage('isready');
        if (e.data.includes('readyok')) { sfReadyRef.current = true; setSfReady(true); }
      };
      w.onerror = () => { sfModeRef.current = false; sfReadyRef.current = false; setSfMode(false); setSfReady(false); };
      w.postMessage('uci');
    }
  }, [boardOrientation]);

  useEffect(() => {
    if (!sfMode || !sfReady || sfThinkingRef.current) return;
    if (chess.isGameOver()) return;
    const sfColor = humanColorRef.current === 'white' ? 'b' : 'w';
    if (chess.turn() !== sfColor) return;
    const capturedFen = chess.fen();
    const depth = sfLevel === 'easy' ? 4 : sfLevel === 'hard' ? 16 : 10;
    const timer = setTimeout(() => {
      if (!sfModeRef.current || !sfReadyRef.current || sfThinkingRef.current) return;
      if (chess.fen() !== capturedFen) return;
      const w = sfWorkerRef.current;
      if (!w) return;
      sfThinkingRef.current = true;
      setSfThinking(true);
      let done = false;
      const handler = (e) => {
        if (!e.data.startsWith('bestmove') || done) return;
        done = true;
        w.removeEventListener('message', handler);
        const mv = e.data.split(' ')[1];
        if (mv && mv !== '(none)' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(mv)) {
          const from = mv.slice(0, 2), to = mv.slice(2, 4), promo = mv[4] || 'q';
          // Apply the engine reply into the analysis tree (board follows).
          analysis.playMove({ from, to, promotion: promo });
        }
        sfThinkingRef.current = false;
        setSfThinking(false);
      };
      w.addEventListener('message', handler);
      w.postMessage('stop');
      w.postMessage(`position fen ${capturedFen}`);
      w.postMessage(`go depth ${depth} movetime 400`);
    }, 350);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNode.fen, sfReady, sfMode]);
  /* ─────────────────────────────────────────────── */

  /* ── Analysis mode ─────────────────────────────
     Evaluates the position currently on the board and streams depth / score /
     principal variation. Read-only: it never plays a move into the tree. */
  useEffect(() => { return () => { if (anWorkerRef.current) anWorkerRef.current.terminate(); }; }, []);

  const stopAnalysis = useCallback(() => {
    if (anWorkerRef.current) { anWorkerRef.current.terminate(); anWorkerRef.current = null; }
    anModeRef.current = false;
    anSearchingRef.current = false;
    anPendingFenRef.current = null;
    setAnMode(false); setAnLines({}); setAnDepth(0);
  }, []);

  // Start a search on `fen` now, or — if one is still running — stop it and
  // start once the engine confirms with 'bestmove' (see anPendingFenRef).
  const startAnSearch = (w, fen) => {
    anFenRef.current = fen;
    anSearchingRef.current = true;
    w.postMessage(`position fen ${fen}`);
    w.postMessage('go depth 20');
  };
  const requestAnSearch = (fen) => {
    const w = anWorkerRef.current;
    if (!w) return;
    if (anSearchingRef.current) {
      const alreadyStopping = anPendingFenRef.current !== null;
      anPendingFenRef.current = fen;
      if (!alreadyStopping) w.postMessage('stop');
    } else {
      startAnSearch(w, fen);
    }
  };

  const toggleAnalysis = useCallback(() => {
    if (anModeRef.current) { stopAnalysis(); return; }
    anModeRef.current = true;
    setAnMode(true);
    setAnLines({}); setAnDepth(0);
    if (anWorkerRef.current) anWorkerRef.current.terminate();
    anSearchingRef.current = false;
    anPendingFenRef.current = null;
    const w = new Worker('/stockfish.js');
    anWorkerRef.current = w;
    w.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : '';
      if (line.startsWith('bestmove')) {
        anSearchingRef.current = false;
        const next = anPendingFenRef.current;
        if (next !== null) { anPendingFenRef.current = null; startAnSearch(w, next); }
        return;
      }
      // Lines still arriving from a search we've asked to stop are for the old
      // position — ignore them.
      if (anPendingFenRef.current !== null) return;
      if (!line.startsWith('info') || !line.includes(' pv ')) return;
      // "info depth 18 multipv 2 ... score cp 34 ... pv e2e4 e7e5 ..."
      const d = /\bdepth (\d+)/.exec(line);
      const k = /\bmultipv (\d+)/.exec(line);
      const cp = /\bscore cp (-?\d+)/.exec(line);
      const mate = /\bscore mate (-?\d+)/.exec(line);
      const pv = /\bpv (.+)$/.exec(line);
      if (d) setAnDepth(Number(d[1]));
      // Engine scores are from the SIDE TO MOVE; flip to White's POV so the number
      // means the same thing regardless of whose turn it is.
      const sideToMove = anFenRef.current.split(' ')[1] === 'b' ? -1 : 1;
      const idx = k ? Number(k[1]) : 1;          // no multipv tag → single line
      const evalObj = mate ? { mate: Number(mate[1]) * sideToMove }
                    : cp   ? { cp: Number(cp[1]) * sideToMove }
                    : null;
      if (!pv) return;
      // Convert the UCI principal variation to SAN for readability.
      try {
        const tmp = new Chess(anFenRef.current);
        const sans = [];
        for (const uci of pv[1].trim().split(/\s+/).slice(0, 8)) {
          const mv = tmp.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
          if (!mv) break;
          sans.push(mv.san);
        }
        if (sans.length) {
          setAnLines(prev => ({ ...prev, [idx]: { ...evalObj, san: sans.join(' ') } }));
        }
      } catch { /* malformed pv — keep whatever we already have */ }
    };
    w.onerror = () => stopAnalysis();
    // THREE lines, set once while the engine is idle — before any search. (It
    // used to be sent on 'uciok', after the first search had already started,
    // so it was ignored and the first position only ever showed one line.)
    w.postMessage('uci');
    w.postMessage('setoption name MultiPV value 3');
    w.postMessage('isready');
  }, [stopAnalysis]);

  // Re-run the search whenever the board position changes while analysis is on.
  useEffect(() => {
    if (!anMode || !anWorkerRef.current) return;
    setAnLines({}); setAnDepth(0);
    requestAnSearch(currentNode.fen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNode.fen, anMode]);
  /* ─────────────────────────────────────────────── */

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { setShowCreateModal(false); return; }
      // Don't hijack arrows while typing in an input/textarea.
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      if (e.key === 'ArrowLeft')  { e.preventDefault(); analysis.back(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); analysis.forward(); }
      if (e.key === 'ArrowUp')    { e.preventDefault(); analysis.toStart(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── resize ──────────────────────────────────── */

  /* ── create position modal ───────────────────── */
  const validateEditorPosition = (c) => {
    const board = c.board();
    let wk = 0, bk = 0;
    for (const row of board) for (const sq of row) {
      if (!sq) continue;
      if (sq.type === 'k' && sq.color === 'w') wk++;
      if (sq.type === 'k' && sq.color === 'b') bk++;
    }
    if (wk !== 1) return 'White must have exactly 1 king';
    if (bk !== 1) return 'Black must have exactly 1 king';
    return null;
  };

  const openCreateModal = () => {
    setEditorChess(new Chess());
    setEditorSelectedPiece(undefined);
    setEditorOrientation('white');
    setPosTitle('');
    setPosSolution('');
    setPosError('');
    setShowCreateModal(true);
  };

  const handleEditorFenChange = (newFen) => {
    try {
      const c = new Chess(newFen, { skipValidation: true });
      setEditorChess(c);
    } catch { /* ignore invalid FEN */ }
  };

  const handleCreatePosition = async () => {
    const validErr = validateEditorPosition(editorChess);
    if (validErr) { setPosError(validErr); return; }
    setPosCreating(true);
    setPosError('');
    try {
      await api.post(`/api/user-studies/${id}/chapters/${chapterId}/puzzles`, {
        fen: editorChess.fen(),
        title: posTitle.trim(),
        solution: posSolution.trim(),
      });
      const res = await api.get(`/api/user-studies/${id}`);
      const study = res.data;
      const chapter = study.chapters.find(c => c._id?.toString() === chapterId?.toString());
      const list = chapter?.puzzles || [];
      setPuzzles(list);
      if (list.length > 0) {
        const newIdx = list.length - 1;
        setCurrentPuzzleIndex(newIdx);
        loadPuzzle(list[newIdx]);
      }
      setShowCreateModal(false);
    } catch (err) {
      setPosError(err.response?.data?.error || 'Failed to create position. Please try again.');
    } finally {
      setPosCreating(false);
    }
  };

  const handleDeletePosition = async (puzzle, index) => {
    if (!puzzle?._id) return;
    const label = puzzle.title || tr("Position {v0}", { v0: index + 1 });
    if (!window.confirm(tr("Delete \"{label}\"? This cannot be undone.", { label: label }))) return;
    try {
      await api.delete(`/api/user-studies/${id}/chapters/${chapterId}/puzzles/${puzzle._id}`);
      const res = await api.get(`/api/user-studies/${id}`);
      const study = res.data;
      const chapter = study.chapters.find(c => c._id?.toString() === chapterId?.toString());
      const list = chapter?.puzzles || [];
      setPuzzles(list);
      if (list.length === 0) {
        setCurrentPuzzleIndex(0);
        return;
      }
      // Keep a sensible selection: clamp to the new range, then load that puzzle.
      const newIdx = Math.min(index, list.length - 1);
      setCurrentPuzzleIndex(newIdx);
      loadPuzzle(list[newIdx]);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete position.');
    }
  };

  /* ── inline annotate (creator only) ───────────────── */
  // Wipe all saved moves and put the board back at the start.
  const clearRecording = () => {
    const p = puzzles[currentPuzzleIndex];
    if (!p) return;
    if (!window.confirm(tr('Delete all moves for this position?'))) return;
    const t = analysis.load(p.fen, null);
    recordedRef.current = new Set([t.rootId]);
    recordSolution(p, '');
  };

  // Delete the current move and everything after it (sidelines included).
  const deleteFromHere = () => {
    const nid = analysis.tree.currentId;
    if (nid === analysis.tree.rootId) return;
    if (!window.confirm(tr('Delete this move and everything after it?'))) return;
    const wasSaved = recordedRef.current.has(nid);
    const t = analysis.deleteFrom(nid);
    if (!t) return;
    recordedRef.current = new Set([...recordedRef.current].filter((k) => t.nodes[k]));
    if (wasSaved && creatorRef.current && recordable) saveTree(t);
  };

  // The saved text is prose: the creator opts in to replacing it with the
  // moves currently on the board.
  const replaceWithBoardLine = () => {
    const p = puzzles[currentPuzzleIndex];
    if (!p) return;
    if (!window.confirm(tr('Replace the written notes with the moves on the board?'))) return;
    recordedRef.current = new Set(Object.keys(analysis.tree.nodes));
    saveTree(analysis.tree);
  };

  // "12. Nf3" / "12… Nf6" for a node — or "the start" for the root.
  const moveLabel = (nid) => {
    const n = analysis.tree.nodes[nid];
    if (!n?.parentId) return 'the start';
    const parts = analysis.tree.nodes[n.parentId].fen.split(' ');
    return `${parseInt(parts[5], 10) || 1}${parts[1] === 'w' ? '.' : '…'} ${n.san}`;
  };

  const startComment = (nid = analysis.tree.currentId) => {
    if (nid !== analysis.tree.currentId) analysis.goTo(nid);
    setCommentFor(nid);
    setCommentText(analysis.tree.nodes[nid]?.comment || '');
  };

  // Save the comment onto its move. Commenting is a deliberate act, so the move
  // (and the line leading to it) is saved too, even if it was played paused.
  const saveComment = () => {
    const nid = commentFor;
    setCommentFor(null);
    const t = analysis.setComment(nid, commentText);
    if (!t) return;
    for (let n = t.nodes[nid]; n; n = t.nodes[n.parentId]) recordedRef.current.add(n.id);
    saveTree(t);
  };

  if (loading) return (
    <div className="ui-theme spv-page usp-page">
      <div className="spv-state" role="status"><span className="ui-spinner" /> {tr("Loading positions...")}</div>
    </div>
  );

  /* ── computed ── */
  const currentUserId = authUser?.id || authUser?._id;
  const isCreator = !!currentUserId && !!studyOwnerId && String(studyOwnerId) === String(currentUserId);
  creatorRef.current = isCreator;
  const editorBoardWidth = isMobile ? Math.min(280, window.innerWidth - 40) : 440;
  const editorValidErr = validateEditorPosition(editorChess);
  const backPath = `${basePath}/${id}`;
  const flipEditor = () => setEditorOrientation(o => (o === 'white' ? 'black' : 'white'));

  const backToChapters = (
    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon spv-back"
            onClick={() => navigate(backPath)}
            aria-label={tr("Back to Chapters")} title={tr("Back to Chapters")}>←</button>
  );

  const createModal = showCreateModal ? (
    <div className="usp-scrim" onClick={e => { if (e.target === e.currentTarget) setShowCreateModal(false); }}>
      <div className="ui-card usp-modal" role="dialog" aria-modal="true" aria-labelledby="usp-create-title">
        <div className="usp-modal-head">
          <h2 className="usp-modal-title" id="usp-create-title">{tr("➕ Create New Position")}</h2>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={() => setShowCreateModal(false)}
                  aria-label={tr("Cancel")} title={tr("Cancel")}>✕</button>
        </div>
        <div className="usp-modal-body">
          {/* Left: board + FEN + quick buttons */}
          <div className="usp-modal-board">
            <EditableBoard
              chess={editorChess}
              selectedPiece={editorSelectedPiece}
              onFenChange={handleEditorFenChange}
              orientation={editorOrientation}
              boardWidth={editorBoardWidth}
            />
            <FenBar fen={editorChess.fen()} onFenChange={handleEditorFenChange} />
            <div className="usp-modal-quick">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => handleEditorFenChange('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}>{tr("Start")}</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => handleEditorFenChange('8/8/8/8/8/8/8/8 w - - 0 1')}>{tr("Empty")}</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={flipEditor}>{tr("⇅ Flip")}</button>
            </div>
          </div>
          {/* Right: pieces + setup + title / moves */}
          <div className="usp-modal-side">
            <PieceSelector selectedPiece={editorSelectedPiece} onSelectPiece={setEditorSelectedPiece} />
            <SetupControls chess={editorChess} onFenChange={handleEditorFenChange} orientation={editorOrientation} onFlipOrientation={flipEditor} />
            <div className="usp-modal-form">
              <div className="usp-modal-label">{tr("Position Info")}</div>
              <input className="ui-input" placeholder={tr("Title (optional)")} aria-label={tr("Title (optional)")}
                     value={posTitle} onChange={e => setPosTitle(e.target.value)} />
              <input className="ui-input usp-mono" placeholder={tr("Moves (optional — or just play them on the board after creating)")}
                     aria-label={tr("Moves (optional — or just play them on the board after creating)")}
                     value={posSolution} onChange={e => setPosSolution(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="usp-modal-foot">
          <div className="usp-modal-errs" role="alert">
            {editorValidErr && <span>⚠️ {editorValidErr}</span>}
            {posError && <span>❌ {posError}</span>}
          </div>
          <div className="usp-modal-btns">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowCreateModal(false)}>{tr("Cancel")}</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={handleCreatePosition} disabled={!!editorValidErr || posCreating}>
              {posCreating ? tr('⏳ Creating...') : tr('✓ Create this position')}
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  if (error || puzzles.length === 0) return (
    <div className="ui-theme spv-page usp-page">
      <div className="spv-state">
        {backToChapters}
        {!error && isCreator ? (
          <div className="ui-empty usp-empty">
            <span className="usp-empty-icon" aria-hidden="true">♞</span>
            <p className="ui-empty-title">{tr("This chapter has no positions yet.")}</p>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-lg" onClick={openCreateModal}>{tr("➕ Create First Position")}</button>
          </div>
        ) : (
          <div className="ui-alert ui-alert-error" role="alert">{error || tr('No positions in this chapter yet')}</div>
        )}
      </div>
      {createModal}
    </div>
  );

  const currentPuzzle = puzzles[currentPuzzleIndex];
  const whiteToMove = chess.turn() === 'w';
  // The creator's moves are saved only on the position itself, not on an
  // edited one.
  const canRecord = isCreator && recordable && !offPosition;

  // Positions list: shared by the desktop column and the phone sheet.
  const positionsList = (
    <ol className="spv-list">
      {puzzles.map((puzzle, i) => (
        <li key={puzzle._id} className="usp-row">
          <button type="button" className="spv-pos" aria-current={i === currentPuzzleIndex ? 'true' : undefined}
                  onClick={() => selectPuzzle(i)}>
            <span className="spv-pos-n">{i + 1}</span>
            <span className="spv-pos-name">{puzzle.title || tr("Position {v0}", { v0: i + 1 })}</span>
          </button>
          {isCreator && (
            <button type="button" className="usp-del" onClick={() => handleDeletePosition(puzzle, i)}
                    title={tr("Delete position")} aria-label={tr("Delete position")}>🗑</button>
          )}
        </li>
      ))}
    </ol>
  );
  const createButton = isCreator ? (
    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm usp-create" onClick={openCreateModal}>{tr("➕ Create Position")}</button>
  ) : null;

  // Under the board (phones, tablets and desktop): square evals, reset, edit
  // position, copy FEN. Stepping through moves is the moves card's ⏮ ◀ ▶ ⏭.
  const boardTools = (
    <div className="spv-bar">
      <button type="button" data-testid="square-evals-toggle" className="spv-chip spv-bar-chip" data-tone="accent"
              onClick={toggleSquares} aria-pressed={squaresOn && !sfMode} disabled={sfMode}
              title={sfMode ? tr("Off while playing vs Stockfish") : tr("Click a piece — every square it can reach gets a score.")}>
        🎯 {tr("Square evals")} {squaresOn && !sfMode ? tr('On') : tr('Off')}
      </button>
      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm spv-bar-btn" onClick={resetPosition}
              title={tr("Reset")} aria-label={tr("Reset")}>
        ↺<span className="spv-bar-l"> {tr("Reset")}</span>
      </button>
      <button type="button" data-testid="edit-position" className="ui-btn ui-btn-ghost ui-btn-sm spv-bar-btn" onClick={startEdit}
              title={tr("Set up a position on this board")} aria-label={tr("Edit position")}>
        🔧<span className="spv-bar-l"> {tr("Edit position")}</span>
      </button>
      <FenCopyBar fen={currentNode.fen} themed asButton className="spv-bar-btn spv-copy" />
    </div>
  );

  const recText = sfMode ? tr('Not saving vs Stockfish')
    : !recOn ? tr('Not saving')
    : recStatus === 'saving' ? tr('Saving…')
    : recStatus === 'saved' ? tr('Saved ✓')
    : recStatus === 'error' ? tr("Couldn't save")
    : tr('Auto-saving');

  return (
    <div className="ui-theme spv-page usp-page">
      {/* Phones & tablets: back, and the positions button. */}
      <header className="spv-top">
        {backToChapters}
        <h1 className="spv-sr">{[studyName, chapterName].filter(Boolean).join(' — ')}</h1>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" aria-expanded={showPuzzleList}
                onClick={() => setShowPuzzleList(v => !v)}>
          {showPuzzleList ? tr('Hide Positions') : `☰ ${tr('Positions')} ${currentPuzzleIndex + 1}/${puzzles.length}`}
        </button>
      </header>

      {/* Phones & tablets: the positions as a sheet over the page. */}
      {isMobile && showPuzzleList && (
        <>
          <div className="spv-scrim" onClick={() => setShowPuzzleList(false)} aria-hidden="true" />
          <div className="ui-card spv-sheet" role="dialog" aria-label={tr("Positions")}>
            <div className="spv-sheet-in">{positionsList}{createButton}</div>
          </div>
        </>
      )}

      <div className="spv-main">
        {/* Desktop: back, the chapter's name and the positions. */}
        <aside className="ui-card spv-left" aria-label={tr("Positions")}>
          <div className="spv-left-in usp-left-in">
            <div className="spv-left-head">
              {backToChapters}
              <span className="spv-left-title" title={[studyName, chapterName].filter(Boolean).join(' — ')}>{chapterName}</span>
            </div>
            <div className="usp-left-list">{positionsList}</div>
            {createButton}
          </div>
        </aside>

        {/* The board (tools under it on phones). */}
        <div className="spv-center">
          <div className="spv-board" ref={chessboardRef}>
            <div className="spv-board-in">
              {editing && editChess ? (
                <StudyEditBoard editor={editor} orientation={boardOrientation} boardWidth={boardWidth} />
              ) : (
              <Chessboard
                position={currentNode.fen}
                onDrop={handleMove}
                boardWidth={boardWidth}
                draggable={true}
                orientation={boardOrientation}
                lastMove={lastMove}
                squareEvals={squareEvals}
                onSelectionChange={onSelectionChange}
                desktopHeightRatio={1}
                coordinatesInside
                coordinateScale={boardWidth > 560 ? 0.6 : 1}
              />
              )}
            </div>
          </div>
          {!editing && boardTools}
        </div>

        {/* Engine, tools, the moves and the notes. */}
        <aside className="ui-card spv-right">
          <div className="spv-right-in">
            {editing && editChess ? (
              <section className="spv-edit" aria-label={tr("Edit position")}>
                <h2 className="spv-edit-title">🔧 {tr("Edit position")}</h2>
                <p className="spv-edit-hint">{tr("Drag pieces on the board, or drag one in from the tray. Or pick a piece and click squares. Drop a piece off the board to remove it.")}</p>
                <div className="spv-tools" role="group" aria-label={tr("Tool")}>
                  <button type="button" className="spv-tool" aria-pressed={editor.tool === undefined} onClick={() => editor.setTool(undefined)}>✋ {tr("Move")}</button>
                  <button type="button" className="spv-tool" data-tone="danger" aria-pressed={editor.tool === null} onClick={() => editor.setTool(editor.tool === null ? undefined : null)}>🗑 {tr("Erase")}</button>
                </div>
                <div className="spv-palette">
                  {EDIT_PIECES.map(pc => (
                    <button key={pc} type="button" className="spv-piece" aria-pressed={editor.tool === pc}
                            onPointerDown={editor.paletteDown(pc)} title={pc}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); editor.setTool(editor.tool === pc ? undefined : pc); } }}>
                      <img src={getPieceSrc(pieceCode(pc))} alt={pc} draggable={false} />
                    </button>
                  ))}
                </div>
                <div className="spv-edit-row">
                  <span className="spv-edit-label">{tr("Side to move")}</span>
                  <div className="spv-seg">
                    {[['w', tr('White')], ['b', tr('Black')]].map(([v, l]) => (
                      <button key={v} type="button" className="spv-level" aria-pressed={editFields[1] === v} onClick={() => setEditField(1, v)}>{l}</button>
                    ))}
                  </div>
                </div>
                <div className="spv-edit-row">
                  <span className="spv-edit-label">{tr("Castling")}</span>
                  <div className="spv-seg">
                    {[['K', 'O-O ♔'], ['Q', 'O-O-O ♔'], ['k', 'O-O ♚'], ['q', 'O-O-O ♚']].map(([f, l]) => (
                      <button key={f} type="button" className="spv-level" aria-pressed={(editFields[2] || '').includes(f)} onClick={() => toggleCastle(f)}>{l}</button>
                    ))}
                  </div>
                </div>
                <div className="spv-edit-quick">
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setEditFen(EMPTY_FEN)}>🗑 {tr("Clear")}</button>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setEditFen(START_POS)}>♔ {tr("Start position")}</button>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setBoardOrientation(o => (o === 'white' ? 'black' : 'white'))}>⇅ {tr("Flip")}</button>
                </div>
                {isCreator && <p className="spv-edit-hint">{tr("This is only for studying here — the saved position in your study doesn't change.")}</p>}
                {editErr && <p className="ui-alert ui-alert-error spv-edit-err" role="alert">⚠ {editErr}</p>}
                <div className="spv-edit-go">
                  <button type="button" className="ui-btn ui-btn-primary" onClick={studyEdited}>▶ {tr("Study this position")}</button>
                  <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditing(false)}>{tr("Cancel")}</button>
                </div>
              </section>
            ) : (<>
            <div className="spv-engine">
              <button type="button" data-testid="sf-analysis-toggle" className="spv-chip" data-tone="accent" aria-pressed={anMode}
                      onClick={toggleAnalysis}
                      title={anMode ? tr('Turn the engine evaluation off') : tr('Show the engine evaluation for this position')}>
                {tr("🔍 Stockfish")} {anMode ? tr('On') : tr('Off')}
                {anMode && anDepth ? <span className="spv-chip-sub"> · d{anDepth}</span> : null}
              </button>
              <button type="button" data-testid="sf-play-toggle" className="spv-chip" data-tone={sfMode ? 'danger' : 'success'} aria-pressed={sfMode}
                      onClick={toggleSfMode}>
                {sfMode ? (sfReady ? tr('■ Stop vs Stockfish') : tr('Loading…')) : tr('🤖 vs Stockfish')}
              </button>
            </div>


            {anMode && (
              <div data-testid="sf-lines" className="spv-lines">
                {!anLines[1] && <div className="spv-lines-wait">{tr("Thinking…")}</div>}
                {/* Top 3 engine lines, in MultiPV order: line 1 is the best. */}
                {[1, 2, 3].map((i) => {
                  const ln = anLines[i];
                  if (!ln) return null;
                  const ev = ln.mate != null
                    ? `M${Math.abs(ln.mate)}`
                    : ln.cp != null ? `${ln.cp > 0 ? '+' : ''}${(ln.cp / 100).toFixed(2)}` : '';
                  return (
                    <div key={i} className={`spv-line${i === 1 ? ' is-best' : ''}`}>
                      <span className="spv-line-ev">{ev}</span>
                      <span className="spv-line-san">{ln.san}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {sfMode && (
              <>
                <div className="spv-levels" role="group" aria-label={tr("Level")}>
                  {['easy', 'medium', 'hard'].map(lvl => (
                    <button key={lvl} type="button" className="spv-level" aria-pressed={sfLevel === lvl} onClick={() => setSfLevel(lvl)}>
                      {tr(lvl.charAt(0).toUpperCase() + lvl.slice(1))}
                    </button>
                  ))}
                </div>
                <p className="usp-vs">
                  {tr("You play")} <b>{humanColor}</b> {tr("· Stockfish plays")} <b className="is-sf">{humanColor === 'white' ? 'black' : 'white'}</b>
                  {sfThinking && <span className="spv-vs-think">{tr("● thinking")}</span>}
                </p>
              </>
            )}

            {/* Written notes (a saved text that isn't just moves) — moves in it
                stay clickable. The creator can swap it for the board's moves. */}
            {currentPuzzle?.solution && !recordable && !offPosition && (
              <section data-testid="rec-prose" className="spv-note">
                <h3 className="spv-note-title">{tr("Notes")}</h3>
                <div className="spv-note-text">
                  <SolutionText
                    text={currentPuzzle.solution}
                    startFen={currentPuzzle.fen}
                    accentColor="rgb(var(--accent-rgb))"
                    onPlayLine={(seq) => analysis.playLine(seq)}
                  />
                </div>
                {isCreator && (
                  <div className="usp-note-hint">
                    {tr("Because these are written notes, your board moves aren't saved automatically here.")}
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={replaceWithBoardLine}>
                      {tr("Replace with the moves on the board")}
                    </button>
                  </div>
                )}
              </section>
            )}

            {offPosition && (
              <p className="usp-off" data-testid="edited-note">
                🔧 {tr("Your edited position — not saved.")} <button type="button" className="usp-off-btn" onClick={resetPosition}>↺ {tr("Back to the study position")}</button>
              </p>
            )}

            <StudyMovesCard
              tree={analysis.tree}
              currentId={analysis.tree.currentId}
              accentColor="rgb(var(--accent-rgb))"
              fill
              onSelect={(nid) => analysis.goTo(nid)}
              onComment={canRecord && !sfMode ? startComment : undefined}
              onFirst={() => analysis.toStart()}
              onPrev={moveBackward}
              onNext={moveForward}
              onLast={moveToEnd}
              emptyText={canRecord
                ? tr('Play moves on the board — they are saved automatically. Go back and play a different move to add a sideline.')
                : tr('No moves yet — make a move on the board.')}
              headExtra={canRecord ? (
                <span data-testid="rec-strip" className="usp-rec">
                  <span className={`usp-rec-status${recStatus === 'error' ? ' is-error' : ''}`}>{recText}</span>
                  <button type="button" className="usp-rec-btn" aria-pressed={recOn && !sfMode} onClick={() => setRecOn(v => !v)}
                          title={recOn ? tr('Pause saving your moves') : tr('Resume saving your moves')}>
                    <span className="usp-rec-dot" aria-hidden="true" />
                    {recOn && !sfMode ? 'REC' : tr('PAUSED')}
                  </button>
                </span>
              ) : (
                <span className="spv-turn" data-turn={whiteToMove ? 'w' : 'b'}>
                  <span className="spv-turn-king" aria-hidden="true">{whiteToMove ? '♔' : '♚'}</span>
                  {whiteToMove ? tr('White to move') : tr('Black to move')}
                </span>
              )}
              footExtra={canRecord && analysis.hasMoves ? (
                <span className="usp-foot-btns">
                  {analysis.tree.currentId !== analysis.tree.rootId && (
                    <button type="button" className="usp-foot-btn" onClick={deleteFromHere}>{tr("Delete from here")}</button>
                  )}
                  <button type="button" className="usp-foot-btn" onClick={clearRecording}>{tr("Clear all")}</button>
                </span>
              ) : null}
            />

            {/* Creator-only: comment on the selected move; it shows right after
                that move in the moves card and is saved with the moves. */}
            {canRecord && currentPuzzle?._id && !sfMode && (
              <div className="usp-comment" data-testid="comment-box">
                {commentFor && analysis.tree.nodes[commentFor] ? (
                  <>
                    <div className="usp-comment-label">{tr("Comment after")} <b>{moveLabel(commentFor)}</b></div>
                    <textarea
                      className="ui-textarea usp-comment-input"
                      autoFocus
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveComment(); }}
                      placeholder={tr("e.g. White takes the centre.")}
                      aria-label={tr("Comment")}
                      rows={3}
                    />
                    <div className="usp-comment-btns">
                      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={saveComment}>{tr("✓ Save")}</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setCommentFor(null)}>{tr("Cancel")}</button>
                    </div>
                  </>
                ) : analysis.tree.currentId === analysis.tree.rootId && !analysis.current?.comment ? (
                  // At the start nothing is selected — commenting here used to
                  // put every comment at the top. Point at the moves instead.
                  <p className="usp-comment-tip">
                    {tr("💬 To add a comment, click a move in the list (or play one) — the comment appears right after that move.")}
                  </p>
                ) : (
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => startComment()}>
                    💬 {analysis.current?.comment ? tr('Edit comment') : tr('Comment')} {tr("on")} {moveLabel(analysis.tree.currentId)}
                  </button>
                )}
              </div>
            )}
            </>)}
          </div>
        </aside>
      </div>
      {createModal}
    </div>
  );
};

export default UserStudyPuzzleView;
