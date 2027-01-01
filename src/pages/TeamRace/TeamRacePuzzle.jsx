import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import Chessboard from '../../components/Chessboard';
import { RACE_MOVE_MS } from '../../contexts/GamePrefsContext';
import { introOf, holdThen, later, INTRO_MOVE_MS } from '../../utils/puzzleIntro';
import io from 'socket.io-client';
import api from '../../api';
import PlayerName from '../../components/PlayerName';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

// Module-level cache to persist across component remounts
const raceCache = {
  initialized: {},  // Track initialized races by raceId
  sockets: {},      // Store active socket connections
  data: {}          // Store race data
};

function TeamRacePuzzle() {
  const { raceId } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [resultId, setResultId] = useState(null);
  const [puzzles, setPuzzles] = useState([]);
  const puzzlesRef = useRef([]);
  const [currentPuzzleIndex, setCurrentPuzzleIndex] = useState(0);
  const [game, setGame] = useState(new Chess());
  const gameRef = useRef(new Chess());
  // The bot's opening move (utils/puzzleIntro): the board is locked while it plays.
  const introingRef = useRef(false);
  const introTimersRef = useRef([]);
  useEffect(() => () => introTimersRef.current.forEach(cancel => cancel()), []);
  const [userMoves, setUserMoves] = useState([]);
  const [puzzleStartTime, setPuzzleStartTime] = useState(Date.now());
  const [score, setScore] = useState(0);
  const [duration, setDuration] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [, setPointsPerPuzzle] = useState(10);
  const [teamName, setTeamName] = useState('');
  const [position, setPosition] = useState(0);
  const [socket, setSocket] = useState(null);
  const timerRef = useRef(null);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const socketTimeoutRef = useRef(null);
  const socketInitializedRef = useRef(false);
  const offsetRef = useRef(0); // serverTime - clientTime offset in ms
  const resultIdRef = useRef(null);
  const [raceStartTime, setRaceStartTime] = useState(null);
  const [playerColor, setPlayerColor] = useState('white');
  const [lastMove, setLastMove] = useState(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState([]);
  const [playerLeaderboard, setPlayerLeaderboard] = useState([]);
  const [myUserId, setMyUserId] = useState('');
  const [playerLbPage, setPlayerLbPage] = useState(0);
  // Board size. Phones + iPads (<= 1024px, stacked): edge to edge, sized from
  // the viewport (85% of the height keeps the timer visible). Desktop: the
  // board fills its middle column, capped by the screen height. The default
  // board draws a coordinate gutter (b·1.0275 + 2), so solve for the total.
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const isMobile = viewport.w <= 1024;
  const boardRoomRef = useRef(null);
  const [boardRoom, setBoardRoom] = useState(0);
  useEffect(() => {
    const update = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('orientationchange', update); };
  }, []);
  useEffect(() => {
    const el = boardRoomRef.current;
    if (isMobile || !el) return;
    const measure = () => setBoardRoom(el.clientWidth);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  });
  const boardWidth = isMobile
    ? Math.max(260, Math.min(viewport.w, Math.floor(viewport.h * 0.85)))
    : Math.max(300, Math.min(820, Math.floor(((boardRoom || 560) - 2) / 1.0275), Math.floor((viewport.h - 60) / 1.0275)));

  useEffect(() => {
    // CRITICAL: Use module-level cache to prevent infinite loop across remounts
    if (raceCache.initialized[raceId]) {
      // Restore cached data if available
      if (raceCache.data[raceId]) {
        const cached = raceCache.data[raceId];
        if (cached.puzzles) {
          setPuzzles(cached.puzzles);
          puzzlesRef.current = cached.puzzles;
        }
        if (cached.resultId) {
          setResultId(cached.resultId);
          resultIdRef.current = cached.resultId;
        }
        if (cached.duration) setDuration(cached.duration);
        if (cached.timeLeft) setTimeLeft(cached.timeLeft);
        if (cached.teamName) setTeamName(cached.teamName);
        if (cached.position) setPosition(cached.position);
        if (cached.pointsPerPuzzle) setPointsPerPuzzle(cached.pointsPerPuzzle);
        if (cached.game) {
          setGame(cached.game);
          gameRef.current = cached.game;
        }
        setLoading(false);
        startedRef.current = true;
      }
      // Reuse existing socket if available
      if (raceCache.sockets[raceId] && raceCache.sockets[raceId].connected) {
        setSocket(raceCache.sockets[raceId]);
      }
      return;
    }
    
    // Mark as initialized immediately to prevent loops
    raceCache.initialized[raceId] = true;
    socketInitializedRef.current = true;
    
    const API = import.meta.env.VITE_API_URL || window.location.origin;
    const token = localStorage.getItem('authToken');
    
    const newSocket = io(API, { auth: { token }, transports: ['websocket', 'polling'] });
    setSocket(newSocket);
    raceCache.sockets[raceId] = newSocket;

    // Wait for socket to connect before starting race
    newSocket.on('connect', () => {
      startRace(newSocket);
      
      // Request initial leaderboard
      fetchLeaderboard();

      // Request server time sync for accurate countdown
      newSocket.emit('requestTimeSync', { raceId });
    });

    // Time sync info from server (sent when joining the room or on demand)
    newSocket.on('teamRaceTime', (data) => {
      if (data && data.serverTime) {
        offsetRef.current = data.serverTime - Date.now();
      }
      if (data && data.startTime) {
        setRaceStartTime(data.startTime);
      }
      if (data && data.duration) {
        setDuration(data.duration);
      }
    });

    newSocket.on('error', () => {
    });

    newSocket.on('connect_error', () => {
    });

    // Fallback: Start race after 3 seconds even if socket doesn't connect
    socketTimeoutRef.current = setTimeout(() => {
      if (!startedRef.current) {
        startRace(null);
      }
    }, 3000);

    // Race finished event
    newSocket.on('teamRaceFinished', (data) => {
      if (data.raceId === raceId) {
        handleFinish();
      }
    });

    // Optimized: Socket-based puzzle submission response (no HTTP roundtrip)
    newSocket.on('puzzleSubmitted', (data) => {
      if (data.success) {
        setScore(data.currentScore);
      }
    });

    // Listen for live leaderboard updates
    newSocket.on('teamLeaderboardUpdate', (data) => {
      if (data.raceId === raceId) {
        setLiveLeaderboard(data.leaderboard || []);
        setPlayerLeaderboard(data.playerLeaderboard || []);
      }
    });

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (socketTimeoutRef.current) clearTimeout(socketTimeoutRef.current);
    };
  }, [raceId]);

  // Periodic leaderboard refresh every 5 seconds as fallback
  useEffect(() => {
    const leaderboardInterval = setInterval(() => {
      if (!loading && timeLeft > 0) {
        fetchLeaderboard();
      }
    }, 5000);

    return () => clearInterval(leaderboardInterval);
  }, [raceId, loading, timeLeft]);

  // When tab visibility changes, force a time sync tick so UI is correct immediately
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (raceStartTime && duration) {
          const now = Date.now() + (offsetRef.current || 0);
          const startMs = new Date(raceStartTime).getTime();
          const elapsed = Math.floor((now - startMs) / 1000);
          const remaining = Math.max(0, (duration || 0) - elapsed);
          setTimeLeft(remaining);
        }
        // also request time sync from server to recalibrate offset
        if (socket && socket.connected) {
          socket.emit('requestTimeSync', { raceId });
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [raceStartTime, duration, socket, raceId]);

  const fetchLeaderboard = async () => {
    try {
      const res = await api.get(`/api/team-race/${raceId}/leaderboard`);
      setLiveLeaderboard(res.data.leaderboard || []);
      setPlayerLeaderboard(res.data.playerLeaderboard || []);
    } catch { /* ignore */ }
  };

  
  

  useEffect(() => {
    if (!raceStartTime || !duration) return;

    const tick = () => {
      const now = Date.now() + (offsetRef.current || 0);
      const startMs = new Date(raceStartTime).getTime();
      const elapsed = Math.floor((now - startMs) / 1000);
      const remaining = Math.max(0, (duration || 0) - elapsed);
      setTimeLeft(remaining);
      if (remaining <= 0) {
        handleFinish();
      }
    };

    // Immediate tick then interval
    tick();
    timerRef.current = setInterval(tick, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [raceStartTime, duration]);


  const startRace = async (socketConnection) => {
    if (!raceId) {
      navigate('/dashboard');
      return;
    }

    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    if (socketTimeoutRef.current) {
      clearTimeout(socketTimeoutRef.current);
    }
    
    try {
      // First fetch race details to get pointsPerPuzzle
      const raceResponse = await api.get(`/api/team-race/${raceId}`);
      const raceData = raceResponse.data;
      setPointsPerPuzzle(raceData.pointsPerPuzzle || 10);

      const res = await api.post(`/api/team-race/${raceId}/start`);
      const data = res.data;
      
      setResultId(data.resultId);
      resultIdRef.current = data.resultId;
      setPuzzles(data.puzzles);
      puzzlesRef.current = data.puzzles;
      
      setDuration(data.duration);
      
      const timeRemaining = data.timeLeft !== undefined ? data.timeLeft : data.duration;
      setTimeLeft(timeRemaining);
      setRaceStartTime(data.startTime);
      
      setPosition(data.position);
      
      setTeamName(data.teamName);
      if (data.userId) setMyUserId(String(data.userId));
      
      // Cache the data
      raceCache.data[raceId] = {
        puzzles: data.puzzles,
        resultId: data.resultId,
        duration: data.duration,
        timeLeft: timeRemaining,
        teamName: data.teamName,
        position: data.position,
        pointsPerPuzzle: raceData.pointsPerPuzzle || 10
      };
      
      const sock = socketConnection || socket;
      if (sock && sock.connected) {
        sock.emit('joinTeamRace', { raceId, userId: data.userId });
      }
      
      // Fetch leaderboard after race starts (result now exists)
      fetchLeaderboard();
      
      const startIndex = data.currentPuzzleIndex !== undefined ? data.currentPuzzleIndex : 0;
      if (data.puzzles && data.puzzles.length > 0) {
        try {
          loadPuzzle(startIndex, data.puzzles);
        } catch (err) {
          alert('Error loading puzzle: ' + err.message);
          setLoading(false);
          return;
        }
        setLoading(false);
        startedRef.current = true;
      } else {
        setLoading(false);
      }
    } catch (err) {
      const errorMessage = err.response?.data?.message || err.message || tr('Unknown error');
      
      // Check if race has finished - redirect to results
      if (err.response?.data?.raceFinished) {
        navigate(`/team-race/${raceId}/results`);
        return;
      }
      
      alert(tr("Failed to start race: {errorMessage}", { errorMessage: errorMessage }));
      
      if (err.response?.status === 404 && errorMessage === 'You are not in a team') {
        setLoading(false);
        navigate(`/team-race/${raceId}/select-team`);
      } else {
        setLoading(false);
        navigate(`/team-race/${raceId}/lobby`);
      }
    }
  };

  const loadPuzzle = (index, puzzleList = puzzles) => {
    
    if (index >= puzzleList.length) {
      handleFinish();
      return;
    }

    const merged = puzzleList[index];
    const puzzleDoc = merged.puzzleDoc || merged;

    try {
      const newGame = new Chess(puzzleDoc.fen);
      
      // Safety check: ensure game is not in checkmate/stalemate
      if (newGame.isGameOver()) {
        loadPuzzle(index + 1, puzzleList);
        return;
      }
      
      const solution = puzzleDoc.solution || [];
      const resumeUserMovesStr = merged.userMoves || '';
      const resumeUserMovesArr = resumeUserMovesStr ? resumeUserMovesStr.split(/\s+/).filter(Boolean) : [];

      // Racer puzzles are USER-FIRST: solution[0] is the player's move and the
      // side to move in the FEN is the solver. The side never changes mid-puzzle.
      const playerSide = newGame.turn() === 'w' ? 'white' : 'black';

      // All moves the user is expected to make (even-indexed: 0, 2, 4…)
      const allExpectedUserMoves = solution.filter((_, idx) => idx % 2 === 0);

      // If stored userMoves already covers the full solution (puzzle completed but index
      // wasn't incremented yet because the socket event was lost on reload), skip ahead.
      if (resumeUserMovesArr.length > 0 && resumeUserMovesArr.length >= allExpectedUserMoves.length) {
        loadPuzzle(index + 1, puzzleList);
        return;
      }

    if (resumeUserMovesArr.length === 0) {
      // USER-FIRST: do NOT pre-play solution[0] (that's the user's own move).
      // The board opens on Lichess's position and plays the bot's opening move
      // when the puzzle knows it; otherwise it shows the FEN as-is.
      introTimersRef.current.forEach(cancel => cancel());
      introTimersRef.current = [];
      const intro = introOf({ ...puzzleDoc, fen: newGame.fen() });
      introingRef.current = !!intro;
      setLastMove(null);

      // Set game and reset userMoves for new puzzle
      setGame(intro ? new Chess(intro.startFen) : newGame);
      gameRef.current = newGame;
      if (intro) {
        introTimersRef.current.push(holdThen(() => {
          setGame(newGame);
          setLastMove({ from: intro.from, to: intro.to });
          introTimersRef.current.push(later(() => { introingRef.current = false; }, INTRO_MOVE_MS));
        }));
      }
      if (raceCache.data[raceId]) {
        raceCache.data[raceId].game = newGame;
      }
      setPlayerColor(playerSide);
      setCurrentPuzzleIndex(index);
      setUserMoves([]);
      setPuzzleStartTime(Date.now());
    } else {
      // Resuming puzzle — replay stored moves to reconstruct the board position
      try {
        const resumedGame = new Chess(puzzleDoc.fen);
        let lastMoveData = null;

        // USER-FIRST: user move i is at solution index 2i, the opponent's reply
        // after it at index 2i+1. (No pre-played opponent move 0.)
        for (let i = 0; i < resumeUserMovesArr.length; i++) {
          const userMoveUCI = resumeUserMovesArr[i];
          // apply user move
          let mUser = null;
          try {
            mUser = resumedGame.move({
              from: userMoveUCI.slice(0,2),
              to: userMoveUCI.slice(2,4),
              promotion: userMoveUCI.length > 4 ? userMoveUCI[4] : undefined
            }, { sloppy: true });
          } catch {
            try {
              mUser = resumedGame.move(userMoveUCI, { sloppy: true });
            } catch { /* ignore */ }
          }
          if (mUser) lastMoveData = { from: mUser.from, to: mUser.to };

          // apply opponent move after user's move if exists
          const oppIndex = (i * 2) + 1;
          if (solution[oppIndex]) {
            try { 
              const mOpp = resumedGame.move(solution[oppIndex], { sloppy: true }); 
              if (mOpp) lastMoveData = { from: mOpp.from, to: mOpp.to };
            } catch { /* ignore */ }
          }
        }

        // If resume left the game in a finished state, skip to the next puzzle
        if (resumedGame.isGameOver()) {
          loadPuzzle(index + 1, puzzleList);
          return;
        }

        setGame(resumedGame);
        gameRef.current = resumedGame;
        if (raceCache.data[raceId]) {
          raceCache.data[raceId].game = resumedGame;
        }
        setLastMove(lastMoveData);
        setUserMoves(resumeUserMovesArr);
        if (merged.timeSpent) {
          setPuzzleStartTime(Date.now() - (merged.timeSpent * 1000));
        } else {
          setPuzzleStartTime(Date.now());
        }
        // Use playerSide (from solution[0]) — NOT resumedGame.turn() which may be
        // the opponent's turn if the last resume move had no opponent response to follow.
        setPlayerColor(playerSide);
        setCurrentPuzzleIndex(index);
      } catch {
        // Fall back to loading fresh puzzle on error
        loadPuzzle(index + 1, puzzleList);
        return;
      }
    }
    
    } catch {
      // Skip problematic puzzle
      loadPuzzle(index + 1, puzzleList);
      return;
    }
  };

  const handleMove = (from, to, promotion) => {
    if (introingRef.current) return false;   // the bot's opening move is still playing
    const currentPuzzleMerged = puzzles[currentPuzzleIndex];
    const currentPuzzle = currentPuzzleMerged?.puzzleDoc || currentPuzzleMerged;
    if (!currentPuzzle) return false;

    // Position BEFORE the user's move — used to resolve the stored expected move
    // to UCI from the same position (same approach as TimedRace).
    const preMoveFen = game.fen();

    const gameCopy = new Chess(preMoveFen);
    const move = gameCopy.move({ from, to, promotion: promotion || 'q' });

    if (!move) return false;

    const uciMove = move.from + move.to + (move.promotion || '');

    const newUserMoves = [...userMoves, uciMove];
    setUserMoves(newUserMoves);
    setGame(gameCopy);
    setLastMove({ from: move.from, to: move.to });

    const solution = currentPuzzle?.solution || [];
    // USER-FIRST: the user's moves are at even solution indices (0, 2, 4…);
    // opponent replies are odd (1, 3, 5…). Must match the resume logic above —
    // using odd here compared the user's move against the opponent's reply, so a
    // correct first move "failed" → 0 points and skipped to the next puzzle.
    const expectedUserMoves = solution.filter((_, idx) => idx % 2 === 0);

    // Resolve THIS move's expected solution move to UCI from the pre-move FEN.
    // The stored move may be SAN ("Rb1#", "a1=Q") or UCI ("b2b1"), so a raw
    // string compare against the user's UCI would wrongly fail on SAN puzzles —
    // exactly how TimedRace normalizes it.
    const expectedRaw = expectedUserMoves[newUserMoves.length - 1];
    const expectedMoveUCI = (() => {
      if (!expectedRaw) return '';
      const pre = new Chess(preMoveFen);
      let m = null;
      try { m = pre.move(expectedRaw, { sloppy: true }); } catch { m = null; }
      if (!m && expectedRaw.length >= 4) {
        try {
          m = pre.move({
            from: expectedRaw.slice(0, 2),
            to: expectedRaw.slice(2, 4),
            promotion: expectedRaw[4] || undefined
          });
        } catch { m = null; }
      }
      return m ? (m.from + m.to + (m.promotion || '')).toLowerCase() : '';
    })();

    // Lichess rule: accept the stored move, OR any move that delivers immediate
    // checkmate (covers "multiple ways to mate" — alternate mates are valid).
    const isAltMate = gameCopy.isCheckmate();
    const moveMatches = !!expectedMoveUCI && uciMove.toLowerCase() === expectedMoveUCI;

    if (isAltMate || moveMatches) {
      if (isAltMate || newUserMoves.length === expectedUserMoves.length) {
        const timeSpent = Math.floor((Date.now() - puzzleStartTime) / 1000);
        submitPuzzle(true, newUserMoves.join(' '), timeSpent);
        
        // Lichess-style: brief pause so the user registers the solve, then advance
        setTimeout(() => {
          loadPuzzle(currentPuzzleIndex + 1);
        }, 250);
      } else {
        setTimeout(() => {
          // USER-FIRST: after N user moves (indices 0,2,…,2N-2), the opponent's
          // reply is the next move at index 2N-1.
          const opponentMoveIndex = (newUserMoves.length * 2) - 1;
          const solution = currentPuzzle.solution || [];
          if (opponentMoveIndex >= 0 && opponentMoveIndex < solution.length) {
            const opponentMove = solution[opponentMoveIndex];
            const newGame = new Chess(gameCopy.fen());
            const oppMoveResult = newGame.move(opponentMove, { sloppy: true });
            if (oppMoveResult) {
              setGame(newGame);
              setLastMove({ from: oppMoveResult.from, to: oppMoveResult.to });
            }
          }
        }, 140);
      }
    } else {
      const timeSpent = Math.floor((Date.now() - puzzleStartTime) / 1000);
      submitPuzzle(false, newUserMoves.join(' '), timeSpent);
      
      // Brief pause so the user registers the wrong move, then next puzzle instantly
      setTimeout(() => {
        loadPuzzle(currentPuzzleIndex + 1);
      }, 120);
    }

    return true;
  };

  const submitPuzzle = async (solved, moves, timeSpent) => {
    if (socket && socket.connected) {
      socket.emit('submitTeamPuzzle', {
        resultId,
        puzzleIndex: currentPuzzleIndex,
        userMoves: moves,
        solved,
        timeSpent
      });
    } else {
      try {
        const res = await api.post('/api/team-race/submit-puzzle', {
          resultId,
          puzzleIndex: currentPuzzleIndex,
          userMoves: moves,
          solved,
          timeSpent
        });

        setScore(res.data.currentScore);
      } catch { /* ignore */ }
    }
  };

  const handleFinish = async () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);

    const rid = resultIdRef.current || resultId;
    try {
      if (rid) {
        await api.post('/api/team-race/finish', { resultId: rid });
      }
    } catch {
      // Ignore errors — race is over regardless
    } finally {
      navigate(`/team-race/${raceId}/results`);
    }
  };

  const handleSkipPuzzle = () => {
    const timeSpent = Math.floor((Date.now() - puzzleStartTime) / 1000);
    // Submit as unsolved/wrong
    submitPuzzle(false, userMoves.join(' '), timeSpent);
    
    // Load next puzzle almost immediately
    setTimeout(() => {
      loadPuzzle(currentPuzzleIndex + 1);
    }, 120);
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // ok > 50% · warn > 20% · low (data-urgency on the timer)
  const timerUrgency = () => {
    const percentage = duration ? (timeLeft / duration) * 100 : 100;
    if (percentage > 50) return 'ok';
    if (percentage > 20) return 'warn';
    return 'low';
  };

  const stateCard = (body) => (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap tmr-wrap--narrow">
        <div className="ui-card tmr-state">{body}</div>
      </div>
    </div>
  );

  if (loading && !startedRef.current) {
    return stateCard(<>
      <div className="tmr-spinner" aria-hidden="true" />
      <h2 className="tmr-state-title">{tr("Starting Team Race...")}</h2>
      <p>{tr("Connecting to server and loading puzzles")}</p>
    </>);
  }

  if (loading) {
    return stateCard(<><div className="tmr-spinner" aria-hidden="true" /><h2 className="tmr-state-title">{tr("Loading race...")}</h2></>);
  }

  if (!puzzles || puzzles.length === 0) {
    if (startedRef.current) {
      return stateCard(<>
        <div className="tmr-spinner" aria-hidden="true" />
        <h2 className="tmr-state-title">{tr("Loading puzzles...")}</h2>
        <p>{tr("Race started, waiting for puzzle data")}</p>
      </>);
    }
    return stateCard(<>
      <h2 className="tmr-state-title">{tr("No puzzles available")}</h2>
      <button type="button" onClick={() => navigate('/team-race')} className="ui-btn ui-btn-secondary">{tr("Back to Races")}</button>
    </>);
  }

  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`);
  const teamsSorted = [...liveLeaderboard].sort((a, b) => b.totalScore - a.totalScore);
  const PL_PER_PAGE = 10;
  const plTotal = Math.max(1, Math.ceil(playerLeaderboard.length / PL_PER_PAGE));
  const safePlPage = Math.min(playerLbPage, plTotal - 1);
  const pageLb = playerLeaderboard.slice(safePlPage * PL_PER_PAGE, safePlPage * PL_PER_PAGE + PL_PER_PAGE);
  const myRankIdx = myUserId ? playerLeaderboard.findIndex(p => String(p.userId) === myUserId) : -1;
  const myOnPage = pageLb.some(p => String(p.userId) === myUserId);
  const myPlayer = myRankIdx >= 0 ? playerLeaderboard[myRankIdx] : null;

  const leaderboards = (
    <div className="tmr-race-lbs">
      <section className="ui-card tmr-table-card">
        <h3 className="tmr-card-title">{tr("🏆 Team Leaderboard")}</h3>
        <table className="tmr-table tmr-table--compact">
          <thead><tr><th>#</th><th>{tr("Team")}</th><th className="tmr-num">{tr("Pts")}</th><th className="tmr-num">{tr("Active")}</th></tr></thead>
          <tbody>
            {teamsSorted.map((team, index) => (
              <tr key={team.teamId || index} data-me={team.teamName === teamName ? 'true' : undefined}>
                <td className="tmr-rank">{medal(index)}</td>
                <td className="tmr-cell-name">{team.teamName}</td>
                <td className="tmr-num tmr-score">{team.totalScore}</td>
                <td className="tmr-num">{team.activePlayers}/{team.totalPlayers}</td>
              </tr>
            ))}
            {liveLeaderboard.length === 0 && <tr><td colSpan="4" className="tmr-empty-cell">{tr("No data yet")}</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="ui-card tmr-table-card">
        <h3 className="tmr-card-title">🎯 {tr("Top Players")}{playerLeaderboard.length > 0 ? ` (${playerLeaderboard.length})` : ''}</h3>
        <table className="tmr-table tmr-table--compact">
          <thead><tr><th>#</th><th>{tr("Player")}</th><th className="tmr-num">{tr("Pts")}</th></tr></thead>
          <tbody>
            {pageLb.map((player, i) => (
              <tr key={player.userId || i} data-me={myUserId && String(player.userId) === myUserId ? 'true' : undefined}>
                <td className="tmr-rank">{medal(safePlPage * PL_PER_PAGE + i)}</td>
                <td className="tmr-cell-name"><PlayerName displayName={player.displayName} username={player.username} userId={player.userId} /></td>
                <td className="tmr-num tmr-score">{player.totalScore}</td>
              </tr>
            ))}
            {myPlayer && !myOnPage && (
              <tr data-me="true" className="tmr-pinned">
                <td className="tmr-rank">{medal(myRankIdx)}</td>
                <td className="tmr-cell-name">📍 <PlayerName displayName={myPlayer.displayName} username={myPlayer.username} userId={myPlayer.userId} /></td>
                <td className="tmr-num tmr-score">{myPlayer.totalScore}</td>
              </tr>
            )}
            {playerLeaderboard.length === 0 && <tr><td colSpan="3" className="tmr-empty-cell">{tr("No data yet")}</td></tr>}
          </tbody>
        </table>
        {plTotal > 1 && (
          <div className="tmr-pager">
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" aria-label={tr("‹ Prev")} onClick={() => setPlayerLbPage(p => Math.max(0, p - 1))} disabled={safePlPage === 0}>‹</button>
            <span className="tmr-pager-info">{safePlPage + 1}/{plTotal}</span>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" aria-label={tr("Next ›")} onClick={() => setPlayerLbPage(p => Math.min(plTotal - 1, p + 1))} disabled={safePlPage === plTotal - 1}>›</button>
          </div>
        )}
      </section>
    </div>
  );

  const info = (
    <section className="ui-card tmr-race-info">
      <div className="tmr-timer" data-urgency={timerUrgency()}>
        <span className="tmr-timer-val">{formatTime(timeLeft)}</span>
        <span className="tmr-label">{tr("Time Left")}</span>
      </div>
      <dl className="tmr-race-stats">
        <div><dt>{tr("To Move:")}</dt><dd>{playerColor === 'white' ? `⚪ ${tr('White')}` : `⚫ ${tr('Black')}`}</dd></div>
        <div><dt>{tr("Your Position:")}</dt><dd>#{position}</dd></div>
        <div><dt>{tr("Your Points:")}</dt><dd className="tmr-race-points">{score}</dd></div>
      </dl>
      {teamName && <span className="tmr-chip tmr-race-team">👥 {teamName}</span>}
      <button type="button" onClick={handleSkipPuzzle} className="ui-btn ui-btn-secondary ui-btn-block">
        {tr("⏭️ Skip Puzzle")}
      </button>
    </section>
  );

  const board = (
    <Chessboard
      transitionDuration={RACE_MOVE_MS}
      position={(game || gameRef.current).fen()}
      onDrop={handleMove}
      orientation={playerColor}
      boardWidth={boardWidth}
      draggable={true}
      lastMove={lastMove}
    />
  );

  return (
    <div className="ui-page tmr-page tmr-page--bare tmr-page--race" data-layout={isMobile ? 'stacked' : 'side'}>
      {isMobile ? (
        <div className="tmr-race-stack">
          {info}
          <div className="board-fullbleed tmr-board-full">{board}</div>
          {leaderboards}
        </div>
      ) : (
        <div className="tmr-race-grid">
          {leaderboards}
          <div ref={boardRoomRef} className="tmr-board-room">{board}</div>
          {info}
        </div>
      )}
    </div>
  );
}

export default TeamRacePuzzle;
