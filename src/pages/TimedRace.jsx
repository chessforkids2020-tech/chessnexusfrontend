import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Chess } from 'chess.js';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import api from '../api';
import Chessboard from '../components/Chessboard';
import { RACE_MOVE_MS } from '../contexts/GamePrefsContext';
import { introOf, holdThen, later, INTRO_MOVE_MS } from '../utils/puzzleIntro';
import { t as tr } from '../i18n/LanguageContext';
import '../css/timed-race.css';

export default function TimedRace() {
  const [searchParams] = useSearchParams();
  const topicId = searchParams.get('topic') || 'mixed';
  const timeParam = searchParams.get('time') || '5';
  // When launched from a coach Puzzle Rush assignment, report the result back.
  const assignmentId = searchParams.get('assignment') || null;
  const initialTime = parseInt(timeParam) * 60;
  const [timeLeft, setTimeLeft] = useState(initialTime);
  const [isActive, setIsActive] = useState(false);
  const [, setPuzzlesSolved] = useState(0);
  const [currentPuzzle, setCurrentPuzzle] = useState(1);
  const [score, setScore] = useState(0);
  const [currentPuzzleData, setCurrentPuzzleData] = useState(null);
  const [currentPosition, setCurrentPosition] = useState('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  const [moveIndex, setMoveIndex] = useState(0);
  // Board orientation is fixed to the solver's side for the whole puzzle
  // (the FEN's side-to-move, since racer puzzles are user-first). Computing it
  // per-move from the FEN would flip the board every half-move.
  const [userSide, setUserSide] = useState('white');
  const chessRef = useRef(null);
  const [availablePuzzles, setAvailablePuzzles] = useState([]);
  const [isMobile, setIsMobile] = useState(false);
  // Viewport dimensions, so the phone board re-sizes on rotate (see updateSize).
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 0,
    h: typeof window !== 'undefined' ? window.innerHeight : 0,
  }));
  // Desktop: the board fills its column, capped by the screen height.
  const desktopBoardRef = useRef(null);
  const [boardRoom, setBoardRoom] = useState(0);
  // Phones AND tablets (<= 1024px, the stacked layout): edge to edge, sized
  // from the VIEWPORT like Daily Puzzles and Healthy Mix — the board IS the
  // page at this size. 85% of the height keeps the timer and score visible.
  // The .board-fullbleed class on the wrapper cancels the page gutters.
  const phoneBoardWidth = viewport.w > 0 && viewport.w <= 1024
    ? Math.max(260, Math.min(viewport.w, Math.floor(viewport.h * 0.85)))
    : null;
  // The default board draws a coordinate gutter on top of its width
  // (b + 0.0275·b + 2), so solve for a board whose total fits the room.
  const desktopBoardWidth = (() => {
    const byWidth = Math.floor(((boardRoom || 560) - 2) / 1.0275);
    const byHeight = Math.floor((viewport.h - 96) / 1.0275);
    return Math.max(300, Math.min(820, byWidth, byHeight));
  })();
  const boardWidth = isMobile ? (phoneBoardWidth ?? 360) : desktopBoardWidth;
  const [raceCompleted, setRaceCompleted] = useState(false);
  const [noPuzzlesAvailable, setNoPuzzlesAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [currentTopic, setCurrentTopic] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [maxStreak, setMaxStreak] = useState(0);
  const [boardAnimDuration, setBoardAnimDuration] = useState(RACE_MOVE_MS);
  // The bot's opening move (utils/puzzleIntro): highlighted until the user's
  // first move; the board is locked while it plays.
  const [setupLast, setSetupLast] = useState(null);
  const introingRef = useRef(false);
  const introTimersRef = useRef([]);
  useEffect(() => () => introTimersRef.current.forEach(cancel => cancel()), []);
  const isFetchingMoreRef = useRef(false);

  const currentAttemptStart = useRef(null);
  const navigate = useNavigate();

  const loadPuzzle = useCallback((puzzleIndex, puzzles = availablePuzzles) => {
    const puzzle = puzzles[puzzleIndex - 1];
    if (!puzzle) return;

    setCurrentPuzzleData(puzzle);
    const defaultFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const fenToUse = typeof puzzle.fen === 'string' && puzzle.fen ? puzzle.fen : defaultFen;
    let chess;
    try {
      chess = new Chess(fenToUse);
    } catch {
      chess = new Chess(defaultFen);
    }

    // Racer puzzles are USER-FIRST: solution[0] is the player's move and the
    // side to move in the FEN is the solver. So we show the position as-is and
    // the user plays first (moveIndex 0). Orientation is fixed to the solver's
    // side for the whole puzzle (don't recompute per-move — that flips it).
    const solverSide = chess.fen().split(' ')[1] === 'b' ? 'black' : 'white';
    setUserSide(solverSide);

    chessRef.current = chess;
    currentAttemptStart.current = Date.now();
    setMoveIndex(0);
    setBoardAnimDuration(0);
    setTimeout(() => setBoardAnimDuration(RACE_MOVE_MS), 120);

    // Open on Lichess's position and let the board play the bot's move; the
    // user's time on this puzzle starts once it has landed.
    introTimersRef.current.forEach(cancel => cancel());
    introTimersRef.current = [];
    const intro = introOf({ ...puzzle, fen: chess.fen() });
    introingRef.current = !!intro;
    if (!intro) {
      setSetupLast(null);
      setCurrentPosition(chess.fen());
      return;
    }
    setSetupLast(null);
    setCurrentPosition(intro.startFen);
    introTimersRef.current.push(holdThen(() => {
      setCurrentPosition(chess.fen());
      setSetupLast({ from: intro.from, to: intro.to });
      introTimersRef.current.push(later(() => {
        introingRef.current = false;
        currentAttemptStart.current = Date.now();
      }, INTRO_MOVE_MS));
    }));
  }, [availablePuzzles]);

  useEffect(() => {
    const fetchPuzzles = async () => {
      try {
        const requestTopic = topicId === 'mixed' ? 'racer-mixed' : topicId;
        const response = await api.get('/api/public/racer/puzzles', {
          params: { topic: requestTopic, limit: 150, random: true }
        });
        
        let puzzles = response.data || [];
        
        puzzles = puzzles.slice();
        for (let i = puzzles.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [puzzles[i], puzzles[j]] = [puzzles[j], puzzles[i]];
        }
        setAvailablePuzzles(puzzles);
        setNoPuzzlesAvailable(puzzles.length === 0);
        setLoading(false);
        if (puzzles.length > 0) {
          loadPuzzle(1, puzzles);
        }
      } catch (error) {
        console.error('[TimedRace] Error fetching puzzles:', error);
        console.error('[TimedRace] Error details:', {
          message: error.message,
          response: error.response?.data,
          status: error.response?.status,
          url: error.config?.url
        });
        setAvailablePuzzles([]);
        setNoPuzzlesAvailable(true);
        setLoading(false);
      }
    };

    if (topicId) {
      fetchPuzzles();
    }
  }, [topicId]);

  useEffect(() => {
    const fetchTopic = async () => {
      try {
        const response = await api.get('/api/public/racer/topics');
        const topics = response.data || [];
        const topic = topics.find(t => t.id === topicId);
        if (topic) {
          setCurrentTopic(topic);
        }
      } catch { /* topic name is optional */ }
    };

    if (topicId) {
      fetchTopic();
    }
  }, [topicId]);

  useEffect(() => {
    const fetchLeaderboard = async () => {
      if (!topicId) return;
      
      try {
        const response = await api.get(`/api/public/racer/leaderboard/${topicId}`);
        setLeaderboard(response.data || []);
      } catch {
        setLeaderboard([]);
      }
    };

    fetchLeaderboard();
  }, [topicId]);

  useEffect(() => {
    if (availablePuzzles.length > 0 && !isActive && !loading && !noPuzzlesAvailable && timeLeft === initialTime) {
      setIsActive(true);
    }
  }, [availablePuzzles, isActive, loading, noPuzzlesAvailable, timeLeft, initialTime]);

  const handleMove = (sourceSquare, targetSquare, promotion) => {
    if (!currentPuzzleData || !currentPuzzleData.solution) return false;
    if (introingRef.current) return false;   // the bot's opening move is still playing
    const chess = chessRef.current;
    const solutionMoves = Array.isArray(currentPuzzleData.solution)
      ? currentPuzzleData.solution
      : (typeof currentPuzzleData.solution === 'string'
        ? currentPuzzleData.solution.split(/[, ]+/).filter(Boolean)
        : []);

    const expectedMove = solutionMoves[moveIndex];
    if (!expectedMove) {
      recordAttempt(true);
      goToNextPuzzle();
      return true;
    }

    // Capture the position BEFORE the user's move so we can resolve the stored
    // expected move to UCI from the same position.
    const preMoveFen = chess.fen();

    // Resolve the expected move to UCI. The stored move can be SAN ("Rb1#",
    // "a1=Q") or UCI ("b2b1") — NEVER assume 4 chars means UCI (SAN mates like
    // "Rb1#" are also 4 chars).
    const expectedMoveUCI = (() => {
      const pre = new Chess(preMoveFen);
      let m = pre.move(expectedMove, { sloppy: true });
      if (!m && expectedMove.length >= 4) {
        try {
          m = pre.move({
            from: expectedMove.slice(0, 2),
            to: expectedMove.slice(2, 4),
            promotion: expectedMove[4] || undefined
          });
        } catch { m = null; }
      }
      return m ? (m.from + m.to + (m.promotion || '')).toLowerCase() : '';
    })();

    // Now APPLY the user's move on the real board. If it's illegal, it's simply
    // not accepted (don't penalise — the user can try again).
    let moveObj = null;
    try {
      moveObj = chess.move({ from: sourceSquare, to: targetSquare, promotion: promotion || 'q' });
    } catch { moveObj = null; }
    if (!moveObj) return false;

    // The user's move in full UCI (incl. promotion suffix, e.g. "e7e8q").
    const userMoveUCI = (moveObj.from + moveObj.to + (moveObj.promotion || '')).toLowerCase();

    // Lichess rule: accept the stored move, OR any move that delivers immediate
    // checkmate (covers "multiple ways to mate").
    const isAltMate = chess.isCheckmate();
    const isCorrect = isAltMate || (!!expectedMoveUCI && userMoveUCI === expectedMoveUCI);

    if (!isCorrect) {
      // Wrong move — undo it, record a fail, advance to next puzzle.
      chess.undo();
      recordAttempt(false);
      goToNextPuzzle();
      return true;
    }

    setCurrentPosition(chess.fen());

    // An alternate mate ends the puzzle immediately, even mid-line.
    if (isAltMate) {
      recordAttempt(true);
      goToNextPuzzle();
      return true;
    }
    let nextMoveIndex = moveIndex + 1;

    if (nextMoveIndex >= solutionMoves.length) {
      recordAttempt(isCorrect);
      goToNextPuzzle();
      return true;
    }

    const botMoveSan = solutionMoves[nextMoveIndex];
    if (botMoveSan) {
      // Clean the move notation by removing check/checkmate symbols
      const cleanMoveSan = botMoveSan.replace(/[+#]$/, '');
      let botMoveObj = null;
      try {
        botMoveObj = chess.move(cleanMoveSan, { sloppy: true });
        if (!botMoveObj && cleanMoveSan.length === 4) {
          botMoveObj = chess.move({ from: cleanMoveSan.slice(0,2), to: cleanMoveSan.slice(2,4), promotion: 'q' });
        }
      } catch {
        // Skip this bot move and continue
        nextMoveIndex++;
        setMoveIndex(nextMoveIndex);
        return true;
      }
      if (botMoveObj) {
        nextMoveIndex++;
        setCurrentPosition(chess.fen());
      }
    }

    setMoveIndex(nextMoveIndex);

    if (nextMoveIndex >= solutionMoves.length) {
      recordAttempt(isCorrect);
      goToNextPuzzle();
    }

    return true;
  };

  const recordAttempt = (correct) => {
    const now = Date.now();
    const start = currentAttemptStart.current || now;
    const timeTakenSec = Math.round((now - start) / 1000);
    const attempt = {
      puzzleId: currentPuzzleData?._id,
      title: currentPuzzleData?.title,
      correct: !!correct,
      timeTakenSec
    };
    setAttempts(prev => [...prev, attempt]);
    if (correct) {
      setPuzzlesSolved(prev => prev + 1);
      setScore(prev => prev + 10);
      setMaxStreak(prev => Math.max(prev, prev + 1));
    }
  };

  const fetchMorePuzzles = async (currentLength) => {
    if (isFetchingMoreRef.current) return;
    isFetchingMoreRef.current = true;
    try {
      const requestTopic = topicId === 'mixed' ? 'racer-mixed' : topicId;
      const limit = 50;
      const skip = currentLength;
      
      const response = await api.get('/api/public/racer/puzzles', {
        params: { topic: requestTopic, limit, skip, random: true }
      });
      
      let newPuzzles = response.data || [];
      if (newPuzzles.length > 0) {
        newPuzzles = newPuzzles.slice();
        for (let i = newPuzzles.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [newPuzzles[i], newPuzzles[j]] = [newPuzzles[j], newPuzzles[i]];
        }
        
        setAvailablePuzzles(prev => [...prev, ...newPuzzles]);
      }
    } catch { /* keep racing with what we have */ } finally {
      isFetchingMoreRef.current = false;
    }
  };

  const goToNextPuzzle = () => {
    if (currentPuzzle < availablePuzzles.length) {
      const nextPuzzle = currentPuzzle + 1;
      setCurrentPuzzle(nextPuzzle);
      
      if (!isFetchingMoreRef.current && availablePuzzles.length - nextPuzzle < 20) {
        fetchMorePuzzles(availablePuzzles.length);
      }
    } else {
      setRaceCompleted(true);
      setIsActive(false);
    }
  };

  useEffect(() => {
    if (raceCompleted || (!isActive && timeLeft === 0)) {
      let attemptsForResult = [...attempts];
      const currentPuzzleId = currentPuzzleData?._id;
      const lastAttemptPuzzleId = attemptsForResult.length > 0 ? attemptsForResult[attemptsForResult.length - 1].puzzleId : null;
      if (currentPuzzleId && lastAttemptPuzzleId !== currentPuzzleId) {
        const now = Date.now();
        const start = currentAttemptStart.current || now;
        const timeTakenSec = Math.round((now - start) / 1000);
        attemptsForResult.push({ puzzleId: currentPuzzleId, title: currentPuzzleData?.title, correct: false, timeTakenSec });
      }

      const totalCorrect = attemptsForResult.filter(a => a.correct).length;
      const totalWrong = attemptsForResult.filter(a => !a.correct).length;
      const resultData = {
        points: score,
        attempts: attemptsForResult,
        totalCorrect,
        totalWrong,
        maxStreak
      };
      // If this race was a coach Puzzle Rush assignment, report the result, then
      // go back to the assignments page instead of the generic results screen.
      if (assignmentId) {
        api.post(`/api/coach/my-assignments/${assignmentId}/submit-rush`, {
          solved: totalCorrect,
          wrong: totalWrong,
          score,
          maxStreak,
        }).catch(() => { /* non-blocking */ })
          .finally(() => {
            navigate(`/racer-results?topic=${topicId}&time=${timeParam}&assignment=${assignmentId}`, { state: { results: resultData } });
          });
      } else {
        navigate(`/racer-results?topic=${topicId}&time=${timeParam}`, { state: { results: resultData } });
      }
    }
  }, [raceCompleted, isActive, timeLeft, attempts, score, maxStreak, currentPuzzleData, navigate, topicId, timeParam, assignmentId]);

  useEffect(() => {
    const updateSize = () => {
      setIsMobile(window.innerWidth <= 1024);
      // Track the viewport too, not just the mobile/desktop flag. The phone
      // board is sized from innerWidth/innerHeight, and a rotate that stays
      // within the same layout would not change `isMobile` — so without this the component
      // never re-renders and the board keeps its old (wrong) size.
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);


  useEffect(() => {
    if (availablePuzzles.length > 0 && currentPuzzle <= availablePuzzles.length) {
      const puzzleToLoad = availablePuzzles[currentPuzzle - 1];
      if (puzzleToLoad && puzzleToLoad._id !== currentPuzzleData?._id) {
        loadPuzzle(currentPuzzle, availablePuzzles);
      }
    }
  }, [currentPuzzle, availablePuzzles, loadPuzzle, currentPuzzleData]);

  // Measure the desktop board column (it only exists in the desktop layout).
  useEffect(() => {
    const el = desktopBoardRef.current;
    if (isMobile || !el) return;
    const measure = () => setBoardRoom(el.clientWidth);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [isMobile]);

  useEffect(() => {
    let interval = null;
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft(timeLeft => timeLeft - 1);
      }, 1000);
    } else if (timeLeft === 0) {
      setIsActive(false);
    }
    return () => clearInterval(interval);
  }, [isActive, timeLeft]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const startRace = () => {
    setIsActive(true);
  };

  const resetRace = () => {
    setTimeLeft(initialTime);
    setIsActive(false);
    setPuzzlesSolved(0);
    setCurrentPuzzle(1);
    setScore(0);
    setRaceCompleted(false);
    setNoPuzzlesAvailable(false);
    if (availablePuzzles.length > 0) {
      loadPuzzle(1, availablePuzzles);
    }
  };

  const whiteToMove = !!currentPosition && currentPosition.split(' ')[1] === 'w';
  const lowTime = timeLeft < 60;

  // Board, or a message in its place (loading / no puzzles / all done).
  const renderBoard = (coordinatesInside) => {
    const note = (icon, title, lines) => (
      <div className="trc-note">
        <div className="trc-note-icon" aria-hidden="true">{icon}</div>
        <strong className="trc-note-title">{title}</strong>
        {lines}
      </div>
    );
    if (loading) {
      return note('⏳', tr("Loading puzzles..."), <small>{tr("Please wait while we prepare your race.")}</small>);
    }
    if (noPuzzlesAvailable) {
      return note('🔍', tr("No puzzles available"), <>
        <span>{tr("This topic doesn't have any puzzles yet.")}</span>
        <small>{tr("Please choose a different topic.")}</small>
        <Link to="/choose-topic" className="ui-btn ui-btn-secondary ui-btn-sm trc-note-btn">{tr("← Choose another topic")}</Link>
      </>);
    }
    if (raceCompleted) {
      return note('🎉', tr("Congratulations!"), <>
        <span>{tr("You've completed all")} {availablePuzzles.length} {tr("puzzles!")}</span>
        <small>{tr("Final Score:")} {score} {tr("points")}</small>
      </>);
    }
    if (currentPuzzleData) {
      return (
        <Chessboard
          key={currentPuzzleData?._id || `p-${currentPuzzle}`}
          position={currentPosition}
          onDrop={isActive ? handleMove : undefined}
          boardWidth={boardWidth}
          orientation={userSide}
          transitionDuration={boardAnimDuration}
          lastMove={moveIndex === 0 ? setupLast : undefined}
          coordinatesInside={coordinatesInside}
        />
      );
    }
    return note('🏆', tr("Chess Puzzle Area"), <small>{tr("Loading puzzle...")}</small>);
  };

  const timerTile = (
    <div className="trc-tile trc-timer" data-low={lowTime ? 'true' : 'false'} role="timer" aria-label={tr("Time left")}>
      <div className="trc-timer-val">{formatTime(timeLeft)}</div>
    </div>
  );

  const scoreTile = (label) => (
    <div className="trc-tile trc-score">
      <div className="trc-turn" data-side={whiteToMove ? 'white' : 'black'}>
        {whiteToMove ? tr('⚪ White to Move') : tr('⚫ Black to Move')}
      </div>
      <div className="trc-score-val">{score}</div>
      <div className="trc-label">{label}</div>
    </div>
  );

  const racers = leaderboard.length > 0 && (
    <div className="trc-racers">
      <div className="trc-racers-title">{tr("🏆 Top Racers")}</div>
      <ol className="trc-racers-list">
        {leaderboard.slice(0, 5).map((player, index) => (
          <li key={index} className="trc-racer" data-top={index < 3 ? 'true' : 'false'}>
            <span className="trc-racer-rank">#{player.rank}</span>
            <span className="trc-racer-name">{player.name}</span>
            <span className="trc-racer-pts">{player.points}</span>
          </li>
        ))}
      </ol>
    </div>
  );

  const buttons = (
    <div className="trc-actions">
      {!isActive && timeLeft === initialTime && !loading && !noPuzzlesAvailable && (
        <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={startRace}>
          {tr("🚀 Start Race")}
        </button>
      )}
      {!isActive && timeLeft < initialTime && !loading && !noPuzzlesAvailable && (
        <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={startRace}>
          {tr("▶️ Resume Race")}
        </button>
      )}
      <button type="button" className="ui-btn ui-btn-secondary ui-btn-block" onClick={resetRace}>
        {tr("🔄 Reset Race")}
      </button>
    </div>
  );

  const topicLine = (
    <div className="trc-topic">
      <span className="trc-topic-name">
        {currentTopic ? `${currentTopic.icon || '⚡'} ${currentTopic.title}` : tr('⚡ Timed Race')}
      </span>
      <span className="trc-topic-time">{timeParam} {tr("min")}</span>
    </div>
  );

  return (
    <div className="ui-page trc-page" data-layout={isMobile ? 'stacked' : 'side'}>
      {isMobile ? (
        // Phones & tablets: timer / score → board (edge to edge) → racers → buttons
        <div className="trc-stack">
          <div className="trc-stats-row">
            {timerTile}
            {scoreTile(tr("Score"))}
          </div>

          <div className="board-fullbleed trc-board-full">
            {renderBoard(true)}
          </div>

          {racers && <div className="ui-card trc-card">{racers}</div>}
          <div className="ui-card trc-card">
            {topicLine}
            {buttons}
          </div>
        </div>
      ) : (
        // Desktop: panel | board
        <div className="trc-grid">
          <aside className="ui-card trc-panel">
            {topicLine}
            {timerTile}
            {scoreTile(tr("Current Score"))}
            {racers}
            {buttons}
          </aside>

          <section className="ui-card trc-board-card">
            <div ref={desktopBoardRef} className="trc-board-room">
              {renderBoard(false)}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
