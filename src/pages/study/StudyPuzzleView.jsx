import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import Chessboard from '../../components/Chessboard';
import useSquareEvals from '../../hooks/useSquareEvals';
import FenCopyBar from '../../components/FenCopyBar';
import StudyEditBoard from '../../components/study/StudyEditBoard';
import { useBoardEditor, pieceCode } from '../../components/study/useBoardEditor';
import { usePieceTheme } from '../../contexts/PieceThemeContext';
import StudyMovesCard from '../../components/StudyMovesCard';
import { useAnalysisTree } from '../../hooks/useAnalysisTree';
import { parseSolutionTree } from '../../utils/solutionLine';

import { Chess } from 'chess.js';
import '../../css/study-puzzle.css';
import { t as tr } from '../../i18n/LanguageContext';

// ── Full-screen board layout budget ────────────────────────────────────────
// This route renders OUTSIDE UserLayout (see App.jsx), so there is no sidebar
// to subtract — the whole viewport belongs to the study. Sized by arithmetic
// over these constants rather than by measuring the DOM, so the board is right
// on the first paint with no resize flash.
const SHELL_W = 0;             // no persistent sidebar on this route
const PAGE_PAD_X = 16;         // page horizontal padding, per side
const PAGE_PAD_TOP = 4;
const PAGE_PAD_BOTTOM = 4;
const LEFT_W = 200;            // positions list column — its minimum; CSS widens it (up to 320) into space the board leaves free
const RIGHT_W = 300;           // solution / moves column — its minimum; CSS widens it (up to 600) into space the board leaves free
const COL_GAP = 12;
const BOARD_CARD_CHROME = 0;   // the board has no card around it
// The rank/file labels are drawn INSIDE the squares (coordinatesInside), so
// no gutter is reserved around the board: every pixel goes to the board.
const COORD_GUTTER = 0;
// The tool row sits BELOW the full-height board: the board is not shrunk for
// it, the page scrolls the few pixels to reach it (side columns stay put).
const BELOW_BOARD = 0;

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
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


const StudyPuzzleView = () => {
  const { studyId, chapterId } = useParams();
  const navigate = useNavigate();
  
  const [puzzles, setPuzzles] = useState([]);
  const [currentPuzzleIndex, setCurrentPuzzleIndex] = useState(0);
  // Lichess-style move tree, same as the user study page: the admin's solution
  // is the mainline (extra solutions are sidelines) and every move a user plays
  // is added as a sideline. The board always shows the tree's current node.
  const analysis = useAnalysisTree(new Chess().fen());
  const { current: currentNode } = analysis;
  const chess = useMemo(() => new Chess(currentNode.fen), [currentNode.fen]);
  // A solution that isn't readable as moves (written notes) is shown as text.
  const [solutionNotes, setSolutionNotes] = useState('');
  const [studyTitle, setStudyTitle] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isMobile, setIsMobile] = useState(false);
  const [showPuzzleList, setShowPuzzleList] = useState(false);
  const [boardOrientation, setBoardOrientation] = useState('white');
  const [boardWidth, setBoardWidth] = useState(380);

  // Stockfish mode
  const [sfMode, setSfMode] = useState(false);

  // Square evals: click a piece → each square it can reach shows the eval after
  // that move (shared stockfishService). Off while playing vs Stockfish.
  // Remembered under the same key as the other study / analysis boards.
  const [squaresOn, setSquaresOn] = useState(() => {
    try { return localStorage.getItem('gaSquareEvals') === 'true'; } catch { return false; }
  });
  const toggleSquares = () => setSquaresOn(prev => {
    const next = !prev;
    try { localStorage.setItem('gaSquareEvals', String(next)); } catch { /* ignore */ }
    return next;
  });
  const squaresLive = squaresOn && !sfMode;
  const { squareEvals, onSelectionChange } = useSquareEvals(currentNode.fen, squaresLive);
  const [sfReady, setSfReady] = useState(false);
  const [sfThinking, setSfThinking] = useState(false);
  const [humanColor, setHumanColor] = useState('white');
  const [sfLevel, setSfLevel] = useState('medium');

  // ── Analysis mode (evaluate the CURRENT position; does not play moves) ──
  const [anMode, setAnMode] = useState(false);
  // Top-3 engine lines, keyed by MultiPV index: { 1: {cp|mate, san}, 2: …, 3: … }.
  // Keyed rather than an array because Stockfish emits each line separately and
  // out of order, so we overwrite per index and render whatever we have.
  const [anLines, setAnLines] = useState({});
  const [anDepth, setAnDepth] = useState(0);

  // Resizing refs
  const chessboardRef = useRef(null);

  // Stockfish refs
  const sfWorkerRef = useRef(null);
  const sfReadyRef = useRef(false);
  const sfModeRef = useRef(false);
  const sfThinkingRef = useRef(false);
  const humanColorRef = useRef('white');
  // Analysis uses its OWN worker so it never competes with the play-vs-Stockfish
  // engine (two `go` commands on one worker cancel each other).
  const anWorkerRef = useRef(null);
  const anModeRef = useRef(false);
  const anFenRef = useRef('');   // FEN the current search is running on (SAN + POV)
  // This engine build crashes ("RuntimeError: unreachable") if a new search is
  // started while one with MultiPV 3 is still running. So a new position waits
  // in anPendingFenRef until the engine answers 'bestmove'.
  const anSearchingRef = useRef(false);
  const anPendingFenRef = useRef(null);


  useEffect(() => {
    fetchData();
  }, [studyId, chapterId]);

  useEffect(() => {
    const checkScreenSize = () => {
      const mobile = window.innerWidth <= 1024;
      setIsMobile(mobile);
    };
    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  useEffect(() => {
  }, [boardOrientation]);

  // Responsive board size — proportional to viewport so all screens look consistent
  useEffect(() => {
    const updateBoardSize = () => {
      const width = window.innerWidth;
      // Phones & tablets: one column, so the board takes the full width
      // (page padding 2×12 + card chrome; small boards draw their coordinates
      // inside the squares, so no gutter), but never taller than the screen
      // under the top bar.
      if (width <= 1024) {
        setBoardWidth(Math.max(260, Math.min(720, width - 24 - BOARD_CARD_CHROME, window.innerHeight - 90)));
      } else {
        // FULL-SCREEN BOARD (chess.com style).
        //
        // The page is now exactly one viewport tall and does not scroll, so the
        // board takes every pixel of height the layout is not already using.
        // The old version capped the board at 900, subtracted a 170px sidebar
        // that this route does not render, and measured `top` on a scrolling
        // page — all of which shrank the board for no reason.
        const centre = width - SHELL_W - PAGE_PAD_X * 2 - LEFT_W - RIGHT_W - COL_GAP * 2
          - BOARD_CARD_CHROME - COORD_GUTTER;
        const byHeight = window.innerHeight - PAGE_PAD_TOP - PAGE_PAD_BOTTOM - BOARD_CARD_CHROME - COORD_GUTTER - BELOW_BOARD;
        setBoardWidth(Math.max(360, Math.floor(Math.min(centre, byHeight))));
      }
    };
    
    updateBoardSize();
    // Nothing is measured from the DOM any more — the budget is pure arithmetic
    // over the layout constants — so one pass plus resize is enough.
    window.addEventListener('resize', updateBoardSize);
    window.addEventListener('orientationchange', updateBoardSize);
    return () => {
      window.removeEventListener('resize', updateBoardSize);
      window.removeEventListener('orientationchange', updateBoardSize);
    };
  }, []);

  const fetchData = async () => {
    try {
      const studyResponse = await api.get('/api/study/all');
      const study = studyResponse.data.find(s => s._id === studyId);
      if (study) {
        setStudyTitle(study.title);
      }

      const chaptersResponse = await api.get(`/api/study/${studyId}/chapters`);
      const chapter = chaptersResponse.data.find(c => c._id === chapterId);
      if (chapter) setChapterTitle(chapter.title);

      const puzzlesResponse = await api.get(`/api/study/chapters/${chapterId}/puzzles`);
      
      setPuzzles(puzzlesResponse.data || []);
      if ((puzzlesResponse.data || []).length > 0) {
        loadPuzzle(puzzlesResponse.data[0]);
      }

      api.post('/api/study/view', { studyId, chapterId }).catch(() => {});
    } catch {
      setError(tr('Failed to load positions'));
    } finally {
      setLoading(false);
    }
  };

  const loadPuzzle = (puzzle) => {
    setEditing(false); // a new puzzle closes the position editor
    // Reset SF mode when switching puzzles
    if (sfModeRef.current) {
      if (sfWorkerRef.current) { sfWorkerRef.current.terminate(); sfWorkerRef.current = null; }
      sfReadyRef.current = false; sfModeRef.current = false; sfThinkingRef.current = false;
      setSfMode(false); setSfReady(false); setSfThinking(false);
    }
    // Every solution the admin wrote goes into the tree: the first is the
    // mainline, the others become sidelines. A solution that is written notes
    // rather than moves is shown as text under the moves card.
    const sols = (puzzle.puzzleSolutions || []).map(x => (x?.pgn || '').trim()).filter(Boolean);
    const kids = [];
    const notes = [];
    for (const pgn of sols) {
      const parsed = parseSolutionTree(pgn, puzzle.puzzleFen);
      if (parsed && parsed.children?.length) kids.push(...parsed.children);
      else notes.push(pgn);
    }
    setSolutionNotes(notes.join('\n\n'));
    try {
      const c = new Chess(puzzle.puzzleFen);
      setBoardOrientation(c.turn() === 'b' ? 'black' : 'white');
      analysis.load(c.fen(), { children: kids });
    } catch {
      setBoardOrientation('white');
      analysis.load(new Chess().fen(), null);
    }
  };

  // Same move advances; a different move from a past position starts a sideline.
  const handleMove = (sourceSquare, targetSquare, promotion) => (
    !!analysis.playMove({ from: sourceSquare, to: targetSquare, promotion: promotion || 'q' })
  );

  const moveBackward = () => analysis.back();
  const moveForward = () => analysis.forward();
  // ⏭ — follow the current line (first children) to its end.
  const moveToEnd = () => {
    let n = analysis.tree.nodes[analysis.tree.currentId];
    while (n?.children.length) n = analysis.tree.nodes[n.children[0]];
    if (n) analysis.goTo(n.id);
  };
  const lastMove = (currentNode.from && currentNode.to)
    ? { from: currentNode.from, to: currentNode.to } : null;

  const selectPuzzle = (index) => {
    setCurrentPuzzleIndex(index);
    loadPuzzle(puzzles[index]);
    if (isMobile) setShowPuzzleList(false);
  };

  // ── Edit position, right here ─────────────────────────────────────────────
  // The board becomes editable and the right card shows the piece tools; "Study
  // this position" loads the result as a fresh line. Nothing leaves the page.
  const [editing, setEditing] = useState(false);
  const [editChess, setEditChess] = useState(null);
  const [editErr, setEditErr] = useState('');
  const setEditFen = (fen) => { const c = looseChess(fen); if (c) { setEditChess(c); setEditErr(''); } };
  // The edit board's tool, drag & drop and animations.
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
    setEditChess(looseChess(currentNode.fen));
    editor.setTool(undefined);
    setEditErr('');
    setEditing(true);
  };
  const studyEdited = () => {
    const res = playableFen(editChess.fen());
    if (res.error) { setEditErr(tr(res.error)); return; }
    analysis.load(res.fen, null);
    setEditing(false);
  };

  const resetPosition = () => {
    if (puzzles[currentPuzzleIndex]) {
      loadPuzzle(puzzles[currentPuzzleIndex]);
    }
  };

  // ── Stockfish Mode ────────────────────────────────────────────────────────

  // Cleanup SF worker on unmount
  useEffect(() => {
    return () => { if (sfWorkerRef.current) sfWorkerRef.current.terminate(); };
  }, []);

  const stopSfWorker = () => {
    if (sfWorkerRef.current) { sfWorkerRef.current.terminate(); sfWorkerRef.current = null; }
    sfReadyRef.current = false;
    sfModeRef.current = false;
    sfThinkingRef.current = false;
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardOrientation]);

  // Pick your colour vs Stockfish. The board turns to your side; if it is now
  // Stockfish's turn, the effect below makes its move.
  const chooseHumanColor = (c) => {
    humanColorRef.current = c;
    setHumanColor(c);
    setBoardOrientation(c);
  };

  // When sfReady changes or the board position changes: if it's SF's turn, fire
  useEffect(() => {
    if (!sfMode || !sfReady || sfThinkingRef.current) return;
    if (chess.isGameOver()) return;
    const sfColor = humanColorRef.current === 'white' ? 'b' : 'w';
    if (chess.turn() !== sfColor) return;

    const capturedFen = chess.fen();
    const depth = sfLevel === 'easy' ? 4 : sfLevel === 'hard' ? 16 : 10;

    const timer = setTimeout(() => {
      if (!sfModeRef.current || !sfReadyRef.current || sfThinkingRef.current) return;
      if (chess.fen() !== capturedFen) return; // position changed, abort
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
          // The engine's reply goes into the move tree; the board follows.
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
  }, [currentNode.fen, sfReady, sfMode, humanColor]);

  /* ── Analysis mode ─────────────────────────────
     Evaluates the position on the board and streams depth / score / best line.
     Read-only — it never plays a move. */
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
  // ─────────────────────────────────────────────────────────────────────────

  
  

  // Positions list: shared by the desktop column and the phone sheet.
  const positionsList = (
    <ol className="spv-list">
      {puzzles.map((puzzle, index) => (
        <li key={puzzle._id}>
          <button type="button" className="spv-pos" aria-current={index === currentPuzzleIndex ? 'true' : undefined}
                  onClick={() => selectPuzzle(index)}>
            <span className="spv-pos-n">{index + 1}</span>
            <span className="spv-pos-name">{puzzle.name || tr("Position {v0}", { v0: index + 1 })}</span>
          </button>
        </li>
      ))}
    </ol>
  );
  const backToChapters = (
    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon spv-back"
            onClick={() => navigate(`/study/learn/${studyId}`)}
            aria-label={tr("Back to Chapters")} title={tr("Back to Chapters")}>←</button>
  );

  if (loading) {
    return (
      <div className="ui-theme spv-page">
        <div className="spv-state" role="status"><span className="ui-spinner" /> {tr("Loading positions...")}</div>
      </div>
    );
  }

  if (error || puzzles.length === 0) {
    return (
      <div className="ui-theme spv-page">
        <div className="spv-state">
          {backToChapters}
          <div className="ui-alert ui-alert-error" role="alert">{error || tr("No positions in this chapter yet")}</div>
        </div>
      </div>
    );
  }

  const currentPuzzle = puzzles[currentPuzzleIndex];
  const whiteToMove = chess.turn() === 'w';

  return (
    <div className="ui-theme spv-page">
      {/* Phones & tablets: back, where you are, and the positions button. */}
      <header className="spv-top">
        {backToChapters}
        <h1 className="spv-sr">{[studyTitle, chapterTitle].filter(Boolean).join(' — ')}</h1>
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
            <div className="spv-sheet-in">{positionsList}</div>
          </div>
        </>
      )}

      <div className="spv-main">
        {/* Desktop: back, titles and the positions list. */}
        <aside className="ui-card spv-left" aria-label={tr("Positions")}>
          <div className="spv-left-in">
            <div className="spv-left-head">
              {backToChapters}
              <span className="spv-left-title" title={chapterTitle}>{chapterTitle}</span>
            </div>
            {positionsList}
          </div>
        </aside>

        {/* The board, its FEN and the controls. */}
        <div className="spv-center">
          <div className="spv-board" ref={chessboardRef}>
            <div className="spv-board-in">
              {editing && editChess ? (
                <StudyEditBoard editor={editor} orientation={boardOrientation} boardWidth={boardWidth} />
              ) : (
              <Chessboard
                position={currentNode.fen}
                lastMove={lastMove}
                onDrop={handleMove}
                boardWidth={boardWidth}
                draggable={true}
                orientation={boardOrientation}
                coordinatesInside
                squareEvals={squaresLive ? squareEvals : undefined}
                onSelectionChange={squaresLive ? onSelectionChange : undefined}
                desktopHeightRatio={1}
                coordinateScale={boardWidth > 560 ? 0.6 : 1}
              />
              )}
            </div>
          </div>

          {/* Tools under the board: square evals, reset, edit, copy FEN. */}
          {!editing && (
            <div className="spv-bar">
              <button type="button" className="spv-chip spv-bar-chip" data-tone="accent" aria-pressed={squaresLive}
                      disabled={sfMode} onClick={toggleSquares}
                      title={sfMode ? tr("Off while playing vs Stockfish") : tr("Click a piece to see the evaluation of every square it can go to")}>
                🎯 {tr("Square evals")} {squaresLive ? tr('On') : tr('Off')}
              </button>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm spv-bar-btn" onClick={resetPosition} title={tr("Reset")} aria-label={tr("Reset")}>
                ↺<span className="spv-bar-l"> {tr("Reset")}</span>
              </button>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm spv-bar-btn" onClick={startEdit}
                      title={tr("Set up a position on this board")} aria-label={tr("Edit position")}>
                🔧<span className="spv-bar-l"> {tr("Edit position")}</span>
              </button>
              <FenCopyBar fen={chess.fen()} themed asButton className="spv-bar-btn spv-copy" />
            </div>
          )}
        </div>

        {/* Engine, whose move, the moves and the admin's notes. */}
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
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setEditFen(START_FEN)}>♟ {tr("Start position")}</button>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setBoardOrientation(o => (o === 'white' ? 'black' : 'white'))}>⇅ {tr("Flip")}</button>
                </div>

                {editErr && <p className="ui-alert ui-alert-error spv-edit-err" role="alert">⚠ {editErr}</p>}

                <div className="spv-edit-go">
                  <button type="button" className="ui-btn ui-btn-primary" onClick={studyEdited}>▶ {tr("Study this position")}</button>
                  <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditing(false)}>{tr("Cancel")}</button>
                </div>
              </section>
            ) : (<>
            {/* ── Engine row: Stockfish on/off (evaluates the position, plays
                nothing) + play vs Stockfish, side by side ── */}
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
                <div className="spv-side" role="group" aria-label={tr("You play")}>
                  <span className="spv-side-l">{tr("You play")}</span>
                  {['white', 'black'].map(c => (
                    <button key={c} type="button" className="spv-level" aria-pressed={humanColor === c}
                            disabled={sfThinking} onClick={() => chooseHumanColor(c)}>
                      {c === 'white' ? `♔ ${tr("White")}` : `♚ ${tr("Black")}`}
                    </button>
                  ))}
                  {sfThinking && <span className="spv-vs-think">{tr("● thinking")}</span>}
                </div>
              </>
            )}

            {/* Turn Indicator */}
            {/* One moves card (like the user study page): the admin's solution is
                the mainline, extra solutions and the user's own moves are
                sidelines. */}
            <StudyMovesCard
              tree={analysis.tree}
              currentId={analysis.tree.currentId}
              accentColor="rgb(var(--accent-rgb))"
              onSelect={(nid) => analysis.goTo(nid)}
              onFirst={() => analysis.toStart()}
              onPrev={moveBackward}
              onNext={moveForward}
              onLast={moveToEnd}
              emptyText={tr("No moves yet — make a move on the board.")}
              fill
              footExtra={
                <span className="spv-turn" data-turn={whiteToMove ? 'w' : 'b'}>
                  <span className="spv-turn-king" aria-hidden="true">{whiteToMove ? '♔' : '♚'}</span>
                  {whiteToMove ? tr('White to move') : tr('Black to move')}
                </span>
              }
            />

            {/* A solution written as notes rather than moves. */}
            {solutionNotes && (
              <section className="spv-note">
                <h3 className="spv-note-title">{tr("Notes")}</h3>
                <div className="spv-note-text is-pre">{solutionNotes}</div>
              </section>
            )}

            {/* The admin's explanation for each solution line, if written. */}
            {(currentPuzzle.puzzleSolutions || []).filter(x => x?.description?.trim()).map((x, i, arr) => (
              <section key={i} className="spv-note">
                <h3 className="spv-note-title">{arr.length > 1 ? tr("Explanation {v0}", { v0: i + 1 }) : tr('Explanation')}</h3>
                <div className="spv-note-text">{x.description}</div>
              </section>
            ))}

            {/* Admin studies only. Shown only when the admin wrote one — leaving
                the description blank in Admin → Study Management hides it. */}
            {currentPuzzle.puzzleDescription?.trim() && (
              <section className="spv-note">
                <h3 className="spv-note-title">{tr("Description")}</h3>
                <div className="spv-note-text">{currentPuzzle.puzzleDescription}</div>
              </section>
            )}
            </>)}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default StudyPuzzleView;
