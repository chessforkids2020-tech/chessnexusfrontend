import React, { useState, useEffect, useRef, useContext, useMemo } from 'react';
import PlayerName from '../../components/PlayerName';
import { useParams, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import Chessboard from '../../components/Chessboard';
import socket from '../../socket-jwt';
import api from '../../api';
import TournamentChat from '../../components/TournamentChat';
import { AuthContext } from '../../contexts/AuthContext';
import { playArenaSound } from '../../utils/arenaSound';
import useArenaBoardSize from './useArenaBoardSize';
import '../../css/arena.css';
import '../../css/arena-live.css';
import { t as tr } from '../../i18n/LanguageContext';

// ── Chess960 castling helpers ─────────────────────────────────────────────────
function parseFenBoard960(fen) {
  const board = {};
  const rows = fen.split(' ')[0].split('/');
  for (let rank = 0; rank < 8; rank++) {
    let file = 0;
    for (const ch of rows[rank]) {
      if (isNaN(parseInt(ch))) {
        board[String.fromCharCode(97 + file) + (8 - rank)] = ch;
        file++;
      } else {
        file += parseInt(ch);
      }
    }
  }
  return board;
}

function applyCastle960(fen, kingFrom, rookFrom, isKingside) {
  const parts = fen.split(' ');
  const board = parseFenBoard960(fen);
  const rank = kingFrom[1];
  const kingPiece = rank === '1' ? 'K' : 'k';
  const rookPiece = rank === '1' ? 'R' : 'r';
  if (board[kingFrom] !== kingPiece || board[rookFrom] !== rookPiece) return null;
  const kingDest = (isKingside ? 'g' : 'c') + rank;
  const rookDest = (isKingside ? 'f' : 'd') + rank;
  delete board[kingFrom];
  delete board[rookFrom];
  board[kingDest] = kingPiece;
  board[rookDest] = rookPiece;
  // Reconstruct FEN piece-placement string
  let piecePart = '';
  for (let r = 7; r >= 0; r--) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = board[String.fromCharCode(97 + f) + (r + 1)];
      if (p) { if (empty) { piecePart += empty; empty = 0; } piecePart += p; }
      else empty++;
    }
    if (empty) piecePart += empty;
    if (r > 0) piecePart += '/';
  }
  const turn = parts[1] === 'w' ? 'b' : 'w';
  const half = parseInt(parts[4] || '0') + 1;
  const full = parseInt(parts[5] || '1') + (turn === 'w' ? 1 : 0);
  return `${piecePart} ${turn} - - ${half} ${full}`;
}

// Crown tiers: colours come from css/arena.css ([data-tier]); only the emoji
// and label live here.
const CROWN_TIERS = {
  gold:     { emoji: '👑', label: tr('Gold Crown') },
  platinum: { emoji: '👑', label: tr('Platinum Crown') },
  gem:      { emoji: '💎', label: tr('Gem Crown') },
};

export default function ArenaTournamentLive() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const user = auth?.user || null;
  
  const [tournament, setTournament] = useState(null);
  const [myParticipant, setMyParticipant] = useState(null);
  const [currentGame, setCurrentGame] = useState(null);
  const [gameState, setGameState] = useState(null);
  const [myColor, setMyColor] = useState(null);
  const [opponent, setOpponent] = useState('');
  const [opponentId, setOpponentId] = useState(null);   // for their rating beside the clock
  const [loading, setLoading] = useState(true);
  const [waitingForPairing, setWaitingForPairing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [pausedCount, setPausedCount] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [pairingEnabled, setPairingEnabled] = useState(true);
  const [leaderboard, setLeaderboard] = useState([]);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [showGameEndPopup, setShowGameEndPopup] = useState(false);
  const [gameEndData, setGameEndData] = useState(null);
  const [comebackSurgeToast, setComebackSurgeToast] = useState(null); // null | 'fired' | 'ready'
  const [crownToast, setCrownToast] = useState(null); // null | 'gold' | 'platinum' | 'gem'
  const [carryBonusToast, setCarryBonusToast] = useState(0);
  const [carryExpiredToast] = useState(false); // nothing sets it yet
  // The chess COLUMN, measured directly. Sizing the board from window.innerWidth
  // ignored the fact that the board sits in a 1fr middle column between two 0.7fr
  // panels, so on a wide screen the board grew past its column and slid under the
  // right-hand card. Measuring the container is the only thing that cannot drift
  // out of step with the CSS grid.
  const chessColRef = useRef(null);
  const { boardWidth, maxBoard, onResize: onBoardResize, minBoard, isDesktop } = useArenaBoardSize(chessColRef, !loading);
  const [whiteTimeRemaining, setWhiteTimeRemaining] = useState(null);
  const [blackTimeRemaining, setBlackTimeRemaining] = useState(null);
  const [lastMove, setLastMove] = useState(null);
  // Move review: null = following the live position; a number = viewing that ply
  // (half-move index) of the moves already played. Purely local — never affects
  // the live game. Any new live move auto-returns to the live position.
  const [reviewPly, setReviewPly] = useState(null);
  // Tracked move history of the CURRENT game: [{ san, fen, from, to }], one per
  // half-move. Rebuilt by diffing each new gameState against the last (chessRef
  // uses .load() which wipes chess.js history, so we can't use it here).
  // startFen is index 0's "before" position.
  const [moveHistory, setMoveHistory] = useState([]);
  const historyStartFenRef = useRef(null); // FEN before move 1 of this game
  
  const [teamLeaderboard, setTeamLeaderboard] = useState([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const chatOpenRef = useRef(false);

  // Bullet Blitz Marathon state
  const [marathonPhase, setMarathonPhase] = useState(0); // 0 = bullet, 1 = blitz
  const [marathonPhasePending, setMarathonPhasePending] = useState(false);
  const [marathonPhaseBanner, setMarathonPhaseBanner] = useState(null); // string message to flash
  
  const chessRef = useRef(new Chess());
  const lastProcessedFenRef = useRef('');
  const currentGameRef = useRef(null);
  const gameStartFenRef = useRef(null); // Chess960 starting FEN for manual castling
  const chessboardPremoveRef = useRef(null); // mirrors Chessboard's queued premove for instant firing
  const userRef = useRef(user);
  const isPausedRef = useRef(false);
  const pairingEnabledRef = useRef(true);
  const myParticipantRef = useRef(null);
  const carryToastShownRef = useRef(false);
  const clockIntervalRef = useRef(null);
  const timeoutRetryRef = useRef(null); // repeatedly notifies server until a flagged game actually ends
  const firstMoveIntervalRef = useRef(null);
  const firstMovePhaseRef = useRef(2); // 0=White not moved, 1=Black not moved, 2=both moved
  const pairingRetryTimerRef = useRef(null);

  // Sync chatOpenRef and clear unread count when chat is opened
  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  // Count incoming chat messages while chat panel is closed
  useEffect(() => {
    const handleIncoming = () => {
      if (!chatOpenRef.current) setUnreadChat(v => v + 1);
    };
    socket.on('arenaTournamentChatMessage', handleIncoming);
    return () => socket.off('arenaTournamentChatMessage', handleIncoming);
  }, []);

  const [firstMoveCountdown, setFirstMoveCountdown] = useState(null); // seconds remaining
  const [drawOfferState, setDrawOfferState] = useState(null); // null | 'sent' | 'incoming'
  // Sound is always on: the 🔔 toggle was removed from the action row. (Its old
  // saved 'arenaSound' = 'off' is ignored, so nobody is left muted with no
  // button to unmute.)
  const soundEnabledRef = useRef(true);

  // Keep refs in sync with state
  useEffect(() => {
    currentGameRef.current = currentGame;
  }, [currentGame]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);


  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    pairingEnabledRef.current = pairingEnabled;
  }, [pairingEnabled]);

  useEffect(() => {
    myParticipantRef.current = myParticipant;
  }, [myParticipant]);

  // Fire the timeout to the server and keep retrying until the game actually ends.
  // The server validates timeouts against its own clock (lastMoveAt); small client/server
  // drift can make a single emit get silently rejected, leaving the loss popup stuck.
  // Retrying every second guarantees the flag lands as soon as the server agrees.
  const notifyTimeout = (timedOutColor) => {
    const gameId = currentGameRef.current;
    if (!gameId) return;
    // Emit immediately, then keep retrying.
    socket.emit('arenaTournamentTimeout', { gameId, timedOutColor });
    if (timeoutRetryRef.current) return; // already retrying
    timeoutRetryRef.current = setInterval(() => {
      const gid = currentGameRef.current;
      // Stop once the game is gone (ended/cleared) — the gameEnded handler clears currentGame.
      if (!gid) {
        clearInterval(timeoutRetryRef.current);
        timeoutRetryRef.current = null;
        return;
      }
      socket.emit('arenaTournamentTimeout', { gameId: gid, timedOutColor });
    }, 1000);
  };

  // Stop the timeout retry loop (called when a game ends or is cleared).
  const stopTimeoutRetry = () => {
    if (timeoutRetryRef.current) {
      clearInterval(timeoutRetryRef.current);
      timeoutRetryRef.current = null;
    }
  };

  // Live game clock - ticks every second for the player whose turn it is
  useEffect(() => {
    // Clear any existing interval
    if (clockIntervalRef.current) {
      clearInterval(clockIntervalRef.current);
      clockIntervalRef.current = null;
    }

    // Only run clock when there's an active game with time values
    if (!currentGame || !gameState || whiteTimeRemaining === null || blackTimeRemaining === null) {
      return;
    }

    // Determine whose turn it is from the chess position
    const turn = chessRef.current.turn(); // 'w' or 'b'

    clockIntervalRef.current = setInterval(() => {
      if (turn === 'w') {
        setWhiteTimeRemaining(prev => {
          if (prev === null || prev <= 0) {
            if (prev !== null && prev <= 0 && currentGameRef.current) {
              clearInterval(clockIntervalRef.current);
              clockIntervalRef.current = null;
              notifyTimeout('white');
            }
            return 0;
          }
          return prev - 100;
        });
      } else {
        setBlackTimeRemaining(prev => {
          if (prev === null || prev <= 0) {
            if (prev !== null && prev <= 0 && currentGameRef.current) {
              clearInterval(clockIntervalRef.current);
              clockIntervalRef.current = null;
              notifyTimeout('black');
            }
            return 0;
          }
          return prev - 100;
        });
      }
    }, 100);

    return () => {
      if (clockIntervalRef.current) {
        clearInterval(clockIntervalRef.current);
        clockIntervalRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentGame, gameState, whiteTimeRemaining === null, blackTimeRemaining === null]);

  useEffect(() => {
    console.log('⚡ [ArenaTournamentLive] Component mounted, Tournament ID:', tournamentId);
    
    if (!socket.connected) {
      console.log('🔌 [ArenaTournamentLive] Connecting socket...');
      socket.connect();
    } else {
      console.log('✅ [ArenaTournamentLive] Socket already connected');
    }

    loadTournamentData();
    
    console.log('📤 [ArenaTournamentLive] Emitting joinArenaTournamentLobby');
    socket.emit('joinArenaTournamentLobby', { tournamentId });

    // Rejoin tournament lobby on reconnection (socket.on('connect') fires on both initial connect and reconnect in Socket.IO v4)
    const handleReconnect = () => {
      console.log('🔄 [ArenaTournamentLive] Socket reconnected, rejoining tournament lobby');
      socket.emit('joinArenaTournamentLobby', { tournamentId });
    };
    socket.on('connect', handleReconnect);

    socket.on('tournamentLobbyJoined', async (data) => {
      setTournament(data.tournament);
      setMyParticipant(data.myParticipant);
      setPairingEnabled(data.tournament.pairingEnabled);
      setOnlineUserIds(data.onlineUserIds || []);
      setPausedCount(data.pausedCount || 0);
      // Restore marathon phase state on reconnect/rejoin
      if (data.tournament.tournamentType === 'bullet_blitz_marathon') {
        setMarathonPhase(data.tournament.currentPhase || 0);
        setMarathonPhasePending(data.tournament.phaseTransitionPending || false);
      }

      // Show carry bonus toasts once on first join
      if (!carryToastShownRef.current && data.myParticipant) {
        carryToastShownRef.current = true;
        if (data.myParticipant.carryBonusApplied > 0) {
          setCarryBonusToast(data.myParticipant.carryBonusApplied);
          setTimeout(() => setCarryBonusToast(0), 4000);
        }
      }
      
      if (data.myParticipant && data.myParticipant.currentGameId) {
        await loadGameData(data.myParticipant.currentGameId);
      } else if (data.myParticipant && data.tournament.status === 'active' && data.tournament.pairingEnabled && !isPausedRef.current) {
        setTimeout(() => {
          if (!isPausedRef.current && pairingEnabledRef.current) {
            socket.emit('requestArenaTournamentPairing', { tournamentId });
            setWaitingForPairing(true);
          }
        }, 500);
      }
      
      setLoading(false);
    });

    socket.on('arenaTournamentGameStarted', (data) => {
      console.log('♟️ [ArenaTournamentLive] Game started!', data);
      
      // Determine if this game is for this user
      const curUser = userRef.current;
      const userId = curUser?.id || curUser?._id;
      const isWhitePlayer = data.whitePlayerId === userId;
      const isBlackPlayer = data.blackPlayerId === userId;
      
      // Only process if this user is part of the game
      if (!isWhitePlayer && !isBlackPlayer) {
        console.log('🚫 [ArenaTournamentLive] Game not for this user');
        return;
      }
      
      const myColor = isWhitePlayer ? 'white' : 'black';
      const opponentName = isWhitePlayer ? (data.blackPlayerDisplayName || data.blackPlayerUsername) : (data.whitePlayerDisplayName || data.whitePlayerUsername);
      
      console.log('🎨 [ArenaTournamentLive] Playing as:', myColor);
      console.log('🎯 [ArenaTournamentLive] Opponent:', opponentName);
      
      setCurrentGame(data.gameId);
      setMyColor(myColor);
      setOpponent(opponentName);
      setOpponentId(String(isWhitePlayer ? data.blackPlayerId : data.whitePlayerId));
      setWaitingForPairing(false);
      // Cancel any pending auto-pairing retry since we are now in a game
      if (pairingRetryTimerRef.current) {
        clearTimeout(pairingRetryTimerRef.current);
        pairingRetryTimerRef.current = null;
      }
      setWhiteTimeRemaining(data.whiteTimeRemaining);
      setBlackTimeRemaining(data.blackTimeRemaining);
      
      try {
        chessRef.current = new Chess(data.startFen || undefined);
        console.log('♟️ [ArenaTournamentLive] Chess960 startFen:', data.startFen, '→ loaded FEN:', chessRef.current.fen());
      } catch (e) {
        console.error('⚠️ [ArenaTournamentLive] Failed to load startFen, falling back to standard:', e);
        chessRef.current = new Chess();
      }
      setGameState(chessRef.current.fen());
      setLastMove(null);

      setDrawOfferState(null);
      if (soundEnabledRef.current) playArenaSound('gameStart');

      // Start White's 60s first-move countdown
      firstMovePhaseRef.current = 0;
      clearInterval(firstMoveIntervalRef.current);
      setFirstMoveCountdown(60);
      firstMoveIntervalRef.current = setInterval(() => {
        setFirstMoveCountdown(prev => {
          if (prev === null || prev <= 1) {
            clearInterval(firstMoveIntervalRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    });

    socket.on('waitingForOpponent', ({ cooldownMs } = {}) => {
      setWaitingForPairing(true);
      // Auto-retry after cooldown expires (or every 5s while waiting for a free opponent)
      if (pairingRetryTimerRef.current) clearTimeout(pairingRetryTimerRef.current);
      const retryDelay = cooldownMs ? cooldownMs + 500 : 5000;
      pairingRetryTimerRef.current = setTimeout(() => {
        pairingRetryTimerRef.current = null;
        if (!isPausedRef.current && pairingEnabledRef.current && !currentGameRef.current) {
          socket.emit('requestArenaTournamentPairing', { tournamentId });
        }
      }, retryDelay);
    });

    socket.on('arenaTournamentMove', (data) => {
      // Only update if it's a move in the current game and from opponent
      const curGame = currentGameRef.current;
      const curUser = userRef.current;
      console.log('📥 [ArenaTournamentLive] arenaTournamentMove received, gameId:', data.gameId, 'currentGame:', curGame);
      if (data.gameId !== curGame) return;
      
      // Performance: Skip if we already processed this FEN (e.g. from our own optimistic update)
      if (data.fen === lastProcessedFenRef.current) return;
      lastProcessedFenRef.current = data.fen;

      if (data.playerId === (curUser?.id || curUser?._id)) return;
      
      console.log('📥 [ArenaTournamentLive] Applying opponent move, FEN:', data.fen);

      // Advance first-move phase based on opponent's move
      if (firstMovePhaseRef.current === 0) {
        // White (opponent) just made their first move — clear White countdown, start Black's
        firstMovePhaseRef.current = 1;
        clearInterval(firstMoveIntervalRef.current);
        setFirstMoveCountdown(60);
        firstMoveIntervalRef.current = setInterval(() => {
          setFirstMoveCountdown(prev => {
            if (prev === null || prev <= 1) {
              clearInterval(firstMoveIntervalRef.current);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      } else if (firstMovePhaseRef.current === 1) {
        // Black (opponent) just made their first move — clear Black countdown
        firstMovePhaseRef.current = 2;
        clearInterval(firstMoveIntervalRef.current);
        setFirstMoveCountdown(null);
      }

      chessRef.current.load(data.fen);

      // ── Instant premove (Lichess-style) ──────────────────────────────────
      // If the player queued a premove while the opponent was thinking,
      // fire it immediately in this same event handler — no React render cycle
      // gap, no extra round-trip before the board updates.
      const pendingPremove = chessboardPremoveRef.current;
      if (pendingPremove) {
        chessboardPremoveRef.current = null; // consume it
        let premoveFired = false;

        // Chess960 castling premove (king → rook notation)
        if (gameStartFenRef.current) {
          const fp = chessRef.current.get(pendingPremove.from);
          const tp = chessRef.current.get(pendingPremove.to);
          if (fp?.type === 'k' && tp?.type === 'r' && fp.color === tp.color) {
            const isKingside = pendingPremove.to.charCodeAt(0) > pendingPremove.from.charCodeAt(0);
            const castleFen = applyCastle960(data.fen, pendingPremove.from, pendingPremove.to, isKingside);
            if (castleFen) {
              chessRef.current.load(castleFen);
              lastProcessedFenRef.current = castleFen;
              setGameState(castleFen);
              if (data.move) setLastMove({ from: data.move.from, to: data.move.to });
              if (soundEnabledRef.current) playArenaSound('move');
              socket.emit('arenaTournamentMove', { gameId: curGame, move: { from: pendingPremove.from, to: pendingPremove.to } });
              setWhiteTimeRemaining(data.whiteTimeRemaining);
              setBlackTimeRemaining(data.blackTimeRemaining);
              premoveFired = true;
            }
          }
        }

        // Standard move premove
        if (!premoveFired) {
          try {
            const moveData = pendingPremove.promotion
              ? { from: pendingPremove.from, to: pendingPremove.to, promotion: pendingPremove.promotion }
              : { from: pendingPremove.from, to: pendingPremove.to };
            const move = chessRef.current.move(moveData);
            if (move) {
              const premoveFen = chessRef.current.fen();
              lastProcessedFenRef.current = premoveFen;
              setGameState(premoveFen);
              if (data.move) setLastMove({ from: data.move.from, to: data.move.to });
              if (soundEnabledRef.current) playArenaSound('move');
              socket.emit('arenaTournamentMove', { gameId: curGame, move: moveData });
              setWhiteTimeRemaining(data.whiteTimeRemaining);
              setBlackTimeRemaining(data.blackTimeRemaining);
              premoveFired = true;
            }
          } catch { /* premove was illegal against new position — fall through */ }
        }

        if (premoveFired) return;

        // Premove turned out to be illegal — restore opponent's position
        chessRef.current.load(data.fen);
      }
      // ─────────────────────────────────────────────────────────────────────

      setGameState(data.fen);
      if (data.move) {
        setLastMove({ from: data.move.from, to: data.move.to });
      }
      setWhiteTimeRemaining(data.whiteTimeRemaining);
      setBlackTimeRemaining(data.blackTimeRemaining);
    });

    socket.on('arenaTournamentMoveSuccess', (data) => {
      // Confirmation of our own move from server
      const curGame = currentGameRef.current;
      console.log('📥 [ArenaTournamentLive] arenaTournamentMoveSuccess received, gameId:', data.gameId, 'currentGame:', curGame);
      if (data.gameId !== curGame) return;
      
      // Performance: Skip if we already processed this FEN (optimistic update)
      if (data.fen === lastProcessedFenRef.current) {
        // Still update times though
        setWhiteTimeRemaining(data.whiteTimeRemaining);
        setBlackTimeRemaining(data.blackTimeRemaining);
        return;
      }
      lastProcessedFenRef.current = data.fen;
      
      console.log('📥 [ArenaTournamentLive] Move confirmed by server, FEN:', data.fen);
      chessRef.current.load(data.fen);
      setGameState(data.fen);
      // lastMove is already set in handleMove for our own moves
      setWhiteTimeRemaining(data.whiteTimeRemaining);
      setBlackTimeRemaining(data.blackTimeRemaining);
    });

    socket.on('arenaTournamentGameEnded', (data) => {
      console.log('🏁 [ArenaTournamentLive] Game ended:', data);
      
      // Check if this game involves the current user
      const curUser = userRef.current;
      const userId = curUser?.id || curUser?._id;
      const isMyGame = data.whitePlayerId === userId || data.blackPlayerId === userId;
      
      // Only process if this is the user's game
      if (!isMyGame) {
        console.log('🚫 [ArenaTournamentLive] Game ended event not for this user');
        return;
      }
      
      // Clear game state immediately
      stopTimeoutRetry();
      setCurrentGame(null);
      setGameState(null);
      setLastMove(null);
      setMyColor(null);
      setOpponent('');
      setOpponentId(null);
      setWhiteTimeRemaining(null);
      setBlackTimeRemaining(null);
      setWaitingForPairing(false);

      // Clear first-move countdown
      clearInterval(firstMoveIntervalRef.current);
      setFirstMoveCountdown(null);
      firstMovePhaseRef.current = 2;
      
      // Show custom popup instead of alert
      setGameEndData(data);
      setShowGameEndPopup(true);

      // Comeback surge toast
      const surgeUid = curUser?.id || curUser?._id;
      const isWinner = (data.result === 'white_won' && String(data.whitePlayerId) === String(surgeUid)) ||
                       (data.result === 'black_won' && String(data.blackPlayerId) === String(surgeUid));
      if (isWinner) {
        if (data.comebackBonus > 0) {
          setComebackSurgeToast('fired');
          setTimeout(() => setComebackSurgeToast(null), 5000);
        }
        if (data.crownBonus > 0) {
          const loserCrown = data.result === 'white_won' ? data.blackPlayerCrownTier : data.whitePlayerCrownTier;
          setCrownToast(loserCrown || 'gold');
          setTimeout(() => setCrownToast(null), 5000);
        }
      }
      
      // Auto-hide popup after 7 seconds
      setTimeout(() => {
        setShowGameEndPopup(false);
        setGameEndData(null);
      }, 7000);
      
      loadTournamentData();

      // Auto-pair for next game after a short delay unless paused
      setTimeout(() => {
        if (!isPausedRef.current && pairingEnabledRef.current && myParticipantRef.current) {
          socket.emit('requestArenaTournamentPairing', { tournamentId });
          setWaitingForPairing(true);
        }
      }, 2000);

      // Sound
      const uid = userId;
      if (soundEnabledRef.current) {
        if (data.result === 'draw') playArenaSound('draw');
        else if ((data.result === 'white_won' && data.whitePlayerId === uid) ||
                 (data.result === 'black_won' && data.blackPlayerId === uid)) playArenaSound('win');
        else playArenaSound('lose');
      }
    });

    socket.on('tournamentPairingStopped', (data) => {
      setPairingEnabled(false);
      alert(data.message);
    });

    socket.on('tournamentEnded', (data) => {
      setLeaderboard(data.leaderboard);
      navigate(`/arenatournament/leaderboard/${tournamentId}`);
    });

    socket.on('arenaTournamentDrawOffered', (data) => {
      const curUser = userRef.current;
      const uid = curUser?.id || curUser?._id;
      if (data.offeredByUserId === uid) {
        setDrawOfferState('sent');
      } else if (data.offeredToUserId === uid) {
        setDrawOfferState('incoming');
        if (soundEnabledRef.current) playArenaSound('move');
      }
    });

    socket.on('arenaTournamentDrawDeclined', () => {
      setDrawOfferState(null);
    });

    socket.on('arenaTournamentDrawCancelled', () => {
      setDrawOfferState(null);
    });

    socket.on('pairingUnavailable', () => {
      setWaitingForPairing(false);
      alert(tr('Pairing is currently unavailable'));
    });

    // Server refused pairing because this user is paused. Just reconcile UI;
    // don't surface an alert — this happens whenever a stray request slips in.
    socket.on('pairingPaused', () => {
      setWaitingForPairing(false);
      setIsPaused(true);
      isPausedRef.current = true;
    });

    // Bullet Blitz Marathon phase events
    socket.on('marathonPhaseTransitionPending', (data) => {
      setMarathonPhasePending(true);
      setWaitingForPairing(false);
      setMarathonPhaseBanner(data.message || 'Phase 1 complete! Finish your game — Blitz phase coming...');
    });

    socket.on('marathonPhaseChanged', (data) => {
      setMarathonPhase(1);
      setMarathonPhasePending(false);
      setMarathonPhaseBanner('⚡ BLITZ PHASE! Time control is now 3+2');
      // Update tournament timeControl so new pairings show correct time
      setTournament(prev => prev ? { ...prev, timeControl: data.timeControl, currentPhase: 1 } : prev);
    });

    socket.on('alreadyInGame', (data) => {
      loadGameData(data.gameId);
    });

    socket.on('gameError', (data) => {
      alert(`Error: ${data.message}`);
    });

    socket.on('tournamentLeaderboardUpdate', () => {
      loadTournamentData();
    });

    socket.on('teamLeaderboardUpdate', (data) => {
      if (data.teamLeaderboard) setTeamLeaderboard(data.teamLeaderboard);
    });

    socket.on('tournamentOnlineStatus', (data) => {
      setOnlineUserIds(data.onlineUserIds || []);
    });

    socket.on('pausedCountUpdate', (data) => {
      setPausedCount(data.pausedCount || 0);
    });

    socket.on('tournamentDeleted', (data) => {
      alert(data?.message || 'This tournament was deleted by an admin.');
      navigate('/arenatournament');
    });

    const interval = setInterval(() => {
      if (tournament?.endTime) {
        const now = Date.now();
        const end = new Date(tournament.endTime).getTime();
        const diff = end - now;

        if (diff <= 0) {
          setTimeRemaining('Tournament ending...');
          setTimeout(() => {
            console.log('🏆 [ArenaTournamentLive] Tournament time has expired, redirecting to leaderboard...');
            navigate(`/arenatournament/leaderboard/${tournamentId}`);
          }, 3000);
        } else {
          const hours = Math.floor(diff / (1000 * 60 * 60));
          const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
          const seconds = Math.floor((diff % (1000 * 60)) / 1000);
          setTimeRemaining(`${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`);
        }
      }
    }, 1000);

    return () => {
      socket.emit('leaveArenaTournamentLobby', { tournamentId });
      socket.off('tournamentLobbyJoined');
      socket.off('arenaTournamentGameStarted');
      socket.off('waitingForOpponent');
      if (pairingRetryTimerRef.current) {
        clearTimeout(pairingRetryTimerRef.current);
        pairingRetryTimerRef.current = null;
      }
      socket.off('arenaTournamentMove');
      socket.off('arenaTournamentMoveSuccess');
      socket.off('arenaTournamentGameEnded');
      socket.off('tournamentPairingStopped');
      socket.off('tournamentEnded');
      socket.off('pairingUnavailable');
      socket.off('pairingPaused');
      socket.off('alreadyInGame');
      socket.off('gameError');
      socket.off('tournamentLeaderboardUpdate');
      socket.off('tournamentOnlineStatus');
      socket.off('pausedCountUpdate');
      socket.off('tournamentDeleted');
      socket.off('connect', handleReconnect);
      socket.off('arenaTournamentDrawOffered');
      socket.off('arenaTournamentDrawDeclined');
      socket.off('arenaTournamentDrawCancelled');
      socket.off('marathonPhaseTransitionPending');
      socket.off('marathonPhaseChanged');
      clearInterval(interval);
      clearInterval(firstMoveIntervalRef.current);
      if (timeoutRetryRef.current) {
        clearInterval(timeoutRetryRef.current);
        timeoutRetryRef.current = null;
      }
    };
  }, [tournamentId, tournament?.endTime, user?.id, user?._id]);

  const loadTournamentData = async () => {
    try {
      const response = await api.get(`/api/arenatournament/details/${tournamentId}`);

      // Handle 304 / missing response body gracefully
      if (response.status === 304 || !response.data || !response.data.tournament) {
        setLoading(false);
        return;
      }

      setTournament(response.data.tournament);
      
      if (response.data.tournament.status === 'finished') {
        console.log('🏆 [ArenaTournamentLive] Tournament is finished, redirecting to leaderboard...');
        navigate(`/arenatournament/leaderboard/${tournamentId}`);
        setLoading(false);
        return;
      }

      if (response.data.tournament.endTime && new Date(response.data.tournament.endTime) < new Date()) {
        console.log('🏆 [ArenaTournamentLive] Tournament end time has passed, redirecting to leaderboard...');
        navigate(`/arenatournament/leaderboard/${tournamentId}`);
        setLoading(false);
        return;
      }
      
      const userId = user?.id || user?._id;
      const myP = (response.data.participants || []).find(p => String(p.userId) === String(userId));
      setMyParticipant(myP);
      
      const sortedParticipants = [...(response.data.participants || [])].sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.gamesPlayed - a.gamesPlayed;
      });
      setLeaderboard(sortedParticipants);

      // Seed team leaderboard from REST on initial load (socket fires after game ends only)
      if (response.data.tournament.tournamentType === 'team_battle') {
        try {
          const lb = await api.get(`/api/arenatournament/leaderboard/${tournamentId}`);
          if (lb.data.teamLeaderboard) setTeamLeaderboard(lb.data.teamLeaderboard);
        } catch { /* non-critical */ }
      }

      // Only set loading false here if we don't expect to load a game via socket soon
      // If we are a participant, we wait for tournamentLobbyJoined to load game data
      if (!myP) {
        setLoading(false);
      }
    } catch (err) {
      console.error('Error loading tournament:', err);
      setLoading(false);
    }
  };

  const loadGameData = async (gameId) => {
    try {
      console.log('🎮 [ArenaTournamentLive] Loading game data for game:', gameId);
      
      const gameResponse = await api.get(`/api/arenatournament/game/${gameId}`);
      const gameData = gameResponse.data;
      
      console.log('🎮 [ArenaTournamentLive] Game data loaded:', gameData);
      
      if (gameData.status !== 'active') {
        console.log('🏁 [ArenaTournamentLive] Game is already finished, not loading');
        setCurrentGame(null);
        setGameState(null);
        return;
      }
      
      setCurrentGame(gameId);
      
      let myColor = null;
      let opponent = '';
      const userId = user?.id || user?._id;
      
      if (String(gameData.whitePlayerId) === String(userId)) {
        myColor = 'white';
        opponent = gameData.blackPlayerDisplayName || gameData.blackPlayerUsername;
      } else if (String(gameData.blackPlayerId) === String(userId)) {
        myColor = 'black';
        opponent = gameData.whitePlayerDisplayName || gameData.whitePlayerUsername;
      }
      
      setMyColor(myColor);
      setOpponent(opponent);
      setOpponentId(myColor === 'white' ? String(gameData.blackPlayerId) : myColor === 'black' ? String(gameData.whitePlayerId) : null);

      if (gameData.fen) {
        lastProcessedFenRef.current = gameData.fen;
        // For chess960 games, initialize chessRef with the starting FEN so move validation works correctly
        if (gameData.startFen) {
          chessRef.current = new Chess(gameData.startFen);
          gameStartFenRef.current = gameData.startFen;
        } else {
          gameStartFenRef.current = null;
        }
        chessRef.current.load(gameData.fen);
        setGameState(gameData.fen);

        // Seed the review move-history for THIS game (start FEN + all played moves),
        // so back/forward works immediately — incl. after a mid-game reconnect.
        {
          const seedStart = gameData.startFen || tr('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
          historyStartFenRef.current = seedStart;
          const seeded = [];
          if (gameData.moves && gameData.moves.length > 0) {
            const tempChess = new Chess(gameData.startFen || undefined);
            for (const san of gameData.moves) {
              const r = tempChess.move(san, { sloppy: true });
              if (!r) break;
              seeded.push({ san: r.san, fen: tempChess.fen(), from: r.from, to: r.to });
            }
            const last = seeded[seeded.length - 1];
            if (last) setLastMove({ from: last.from, to: last.to });
          }
          setMoveHistory(seeded);
          setReviewPly(null);
        }
      } else {
        chessRef.current = new Chess();
        historyStartFenRef.current = chessRef.current.fen();
        setMoveHistory([]);
        setReviewPly(null);
        setGameState(chessRef.current.fen());
      }

      // Initialize player timers
      if (gameData.whiteTimeRemaining !== undefined && gameData.blackTimeRemaining !== undefined) {
        let wTime = gameData.whiteTimeRemaining;
        let bTime = gameData.blackTimeRemaining;
        
        // If the game is active, subtract elapsed time since last move to keep clock synced
        if (gameData.status === 'active' && gameData.lastMoveAt) {
          const now = gameData.serverTime ? new Date(gameData.serverTime).getTime() : Date.now();
          const elapsed = now - new Date(gameData.lastMoveAt).getTime();
          const turn = chessRef.current.turn();
          if (turn === 'w') {
            wTime = Math.max(0, wTime - elapsed);
          } else {
            bTime = Math.max(0, bTime - elapsed);
          }
        }
        
        setWhiteTimeRemaining(wTime);
        setBlackTimeRemaining(bTime);
      }
      
      console.log('🎮 [ArenaTournamentLive] Game initialized - Color:', myColor, 'Opponent:', opponent);
    } catch (error) {
      console.error('❌ [ArenaTournamentLive] Error loading game data:', error);
    }
  };

  const handleRequestPairing = () => {
    if (!myParticipant) {
      alert(tr('You must be a participant in this tournament to play games.'));
      return;
    }
    
    if (!pairingEnabled) {
      alert(tr('Pairing has been disabled. Tournament is ending soon.'));
      return;
    }
    
    setWaitingForPairing(true);
    socket.emit('requestArenaTournamentPairing', { tournamentId });
  };

  const handlePause = () => {
    setIsPaused(true);
    isPausedRef.current = true;
    setWaitingForPairing(false);
    socket.emit('pauseArenaTournamentPairing', { tournamentId });
  };

  const handleResume = () => {
    setIsPaused(false);
    isPausedRef.current = false;
    // Tell the server to clear the paused flag BEFORE requesting pairing.
    // The server's pairing handler refuses paused users, so resume must be explicit.
    socket.emit('resumeArenaTournamentPairing', { tournamentId });
    handleRequestPairing();
  };

  // Chess960: compute which rook squares the king can castle to (for dot indicators)
  const chess960ExtraMoves = useMemo(() => {
    if (!gameStartFenRef.current || !gameState) return [];
    try {
      const startBoard = parseFenBoard960(gameStartFenRef.current);
      const currBoard = parseFenBoard960(gameState);
      const isWhiteTurn = gameState.split(' ')[1] === 'w';
      const kChar = isWhiteTurn ? 'K' : 'k';
      const rChar = isWhiteTurn ? 'R' : 'r';
      // Find king's starting square
      const kingStartSq = Object.keys(startBoard).find(sq => startBoard[sq] === kChar);
      if (!kingStartSq || currBoard[kingStartSq] !== kChar) return [];
      const rankChar = kingStartSq[1];
      // Find rooks that are still on their starting squares
      return Object.keys(startBoard)
        .filter(sq => startBoard[sq] === rChar && sq[1] === rankChar && currBoard[sq] === rChar)
        .map(rookSq => ({ from: kingStartSq, to: rookSq }));
    } catch { return []; }
  }, [gameState]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Move review (go back/forward through moves already played) ──────────────
  // Keep the move history in sync by diffing each new live FEN against the last
  // tracked one and finding the single legal move that connects them. Decoupled
  // from chessRef (which .load()s and has no history) and from every move path.
  useEffect(() => {
    if (!gameState) return;
    setMoveHistory(prev => {
      // Determine the position we're advancing FROM.
      const startFen = historyStartFenRef.current;
      const lastFen = prev.length ? prev[prev.length - 1].fen : startFen;
      if (!lastFen) {
        // First time we see a position with no seeded start — treat it as the start.
        historyStartFenRef.current = gameState;
        return [];
      }
      if (gameState === lastFen) return prev; // no change
      // Find the legal move from lastFen that yields gameState (1-ply advance).
      try {
        const c = new Chess(lastFen);
        for (const mv of c.moves({ verbose: true })) {
          const t = new Chess(lastFen);
          const done = t.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
          if (done && t.fen() === gameState) {
            return [...prev, { san: done.san, fen: gameState, from: done.from, to: done.to }];
          }
        }
      } catch { /* fall through */ }
      // Couldn't connect by a single move (e.g. a jump / new game) — resync:
      // start a fresh history anchored at this FEN.
      historyStartFenRef.current = gameState;
      return [];
    });
  }, [gameState]);

  const reviewPositions = useMemo(() => {
    const fens = [historyStartFenRef.current || gameState];
    const lasts = [null];
    const sans = [];
    for (const m of moveHistory) {
      fens.push(m.fen);
      lasts.push({ from: m.from, to: m.to });
      sans.push(m.san);
    }
    return { fens, lasts, sans };
  }, [moveHistory, gameState]);

  const totalPlies = moveHistory.length;
  const reviewing = reviewPly !== null;
  // What the board actually shows: the reviewed ply, or the live position.
  const displayFen = reviewing ? (reviewPositions.fens[reviewPly] ?? gameState) : gameState;
  const displayLastMove = reviewing ? (reviewPositions.lasts[reviewPly] ?? null) : lastMove;

  // Keep the current move visible in the notation strip. On mobile that strip
  // is a single sideways-scrolling line, so without this the newest moves run
  // off the right edge and the player is left looking at the opening. Also
  // follows the cursor while stepping back and forth through a review.
  const movesStripRef = useRef(null);
  useEffect(() => {
    const strip = movesStripRef.current;
    if (!strip) return;
    const active = strip.querySelector('[data-active-move="1"]');
    if (!active) return;
    // `nearest` so it never scrolls the PAGE — only the strip itself.
    active.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [totalPlies, reviewPly]);

  // Leaderboard: keep YOUR row in view. It scrolls to you when the page opens
  // and whenever your rank changes; in between the player can scroll the list
  // anywhere and it stays put (score updates that don't move you don't jump it).
  // Only the list scrolls — never the page.
  const lbScrollRef = useRef(null);
  const myLbIndex = leaderboard.findIndex(p => p.userId === myParticipant?.userId);
  useEffect(() => {
    const box = lbScrollRef.current;
    if (!box || myLbIndex < 0) return;
    const row = box.querySelector('.at-live-lrow[data-me="true"]');
    if (!row) return;
    const offset = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, offset - (box.clientHeight - row.offsetHeight) / 2), behavior: 'smooth' });
  }, [myLbIndex, loading]);

  // A new live move arrived (gameState changed) → snap back to live so the player
  // never sits on an old position while it's their turn.
  useEffect(() => { setReviewPly(null); }, [gameState]);

  // Navigation (clamped). Entering review from live starts at the previous ply.
  const goReviewStart = () => setReviewPly(0);
  const goReviewBack = () => setReviewPly(p => Math.max(0, (p === null ? totalPlies : p) - 1));
  const goReviewFwd = () => setReviewPly(p => {
    if (p === null) return null;
    const next = p + 1;
    return next >= totalPlies ? null : next; // reaching the end returns to live
  });
  const goReviewLive = () => setReviewPly(null);

  // Arrow keys navigate the move history on the board (← back, → forward,
  // ↑ first, ↓ live). Ignored while typing in an input (e.g. chat).
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      if (totalPlies <= 0) return;
      if (e.key === 'ArrowLeft') { goReviewBack(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { goReviewFwd(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { goReviewStart(); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { goReviewLive(); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalPlies]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleMove = (from, to, promo) => {
    console.log('♟️ [ArenaTournamentLive] Move attempted:', from, '→', to);

    if (!myParticipant) {
      console.warn('⚠️ [ArenaTournamentLive] User is not a participant');
      return false;
    }

    if (!currentGame || !gameState) {
      console.warn('⚠️ [ArenaTournamentLive] No active game');
      return false;
    }

    // Chess960 castling: king dragged onto own rook — apply manually
    if (gameStartFenRef.current) {
      const fromPiece = chessRef.current.get(from);
      const toPiece = chessRef.current.get(to);
      if (fromPiece?.type === 'k' && toPiece?.type === 'r' && fromPiece.color === toPiece.color) {
        const isKingside = to.charCodeAt(0) > from.charCodeAt(0);
        const newFen = applyCastle960(chessRef.current.fen(), from, to, isKingside);
        if (newFen) {
          chessRef.current.load(newFen);
          lastProcessedFenRef.current = newFen;
          setGameState(newFen);
          const rank = from[1];
          setLastMove({ from, to: (isKingside ? 'g' : 'c') + rank });
          if (soundEnabledRef.current) playArenaSound('move');
          socket.emit('arenaTournamentMove', { gameId: currentGame, move: { from, to } });
          return true;
        }
        return false;
      }
    }

    // Check if this is a pawn promotion move
    const piece = chessRef.current.get(from);
    const toRank = to[1];
    const isPromotion = piece?.type === 'p' && (toRank === '8' || toRank === '1');

    // Try the move with or without promotion
    const moveData = isPromotion ? { from, to, promotion: promo || 'q' } : { from, to };
    // chess.js v1 throws on an illegal move instead of returning null.
    let move = null;
    try { move = chessRef.current.move(moveData); } catch { move = null; }

    if (!move) {
      console.warn('⚠️ [ArenaTournamentLive] Invalid move');
      return false;
    }
    
    console.log('✅ [ArenaTournamentLive] Valid move:', move);
    
    // Update board immediately for the player who made the move
    const newFen = chessRef.current.fen();
    lastProcessedFenRef.current = newFen;
    setGameState(newFen);
    setLastMove({ from, to });

    // Advance first-move phase for own moves
    if (firstMovePhaseRef.current === 0) {
      // I (White) just made my first move — clear White countdown, start Black's
      firstMovePhaseRef.current = 1;
      clearInterval(firstMoveIntervalRef.current);
      setFirstMoveCountdown(60);
      firstMoveIntervalRef.current = setInterval(() => {
        setFirstMoveCountdown(prev => {
          if (prev === null || prev <= 1) {
            clearInterval(firstMoveIntervalRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (firstMovePhaseRef.current === 1) {
      // I (Black) just made my first move — clear Black countdown
      firstMovePhaseRef.current = 2;
      clearInterval(firstMoveIntervalRef.current);
      setFirstMoveCountdown(null);
    }
    
    if (soundEnabledRef.current) playArenaSound('move');
    console.log('📤 [ArenaTournamentLive] Emitting arenaTournamentMove');
    socket.emit('arenaTournamentMove', {
      gameId: currentGame,
      move: moveData
    });
    
    return true;
  };

  // Helper function to format time — shows tenths of seconds when under 10s (GM bullet precision)
  const formatTime = (milliseconds) => {
    if (milliseconds === null || milliseconds === undefined) return '--:--';
    if (milliseconds < 0) return '0.0';
    const totalSeconds = milliseconds / 1000;
    if (totalSeconds < 10) {
      // Show S.T format (tenths) for critical time
      const s = Math.floor(totalSeconds);
      const tenths = Math.floor((totalSeconds - s) * 10);
      return `${s}.${tenths}`;
    }
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleResign = () => {
    if (!myParticipant) return;
    if (!currentGame) return;
    
    console.log('🏳️ [ArenaTournamentLive] Resign button clicked');
    
    if (confirm(tr('Are you sure you want to resign?'))) {
      console.log('📤 [ArenaTournamentLive] Emitting resignArenaTournamentGame');
      socket.emit('resignArenaTournamentGame', { gameId: currentGame });
    } else {
      console.log('❌ [ArenaTournamentLive] Resignation cancelled');
    }
  };

  if (loading) {
    return (
      <div className="at-live-page ar-page">
        <div className="ar-state">
          <span className="ui-spinner" />
          <div>{tr("Loading tournament...")}</div>
        </div>
      </div>
    );
  }

  const isTeam = tournament?.tournamentType === 'team_battle';
  const myRank = myParticipant
    ? (() => { const r = leaderboard.findIndex(p => p.userId === myParticipant.userId) + 1; return r > 0 ? `#${r}` : '—'; })()
    : '—';

  // Tournament clock + "your stats / teams". Phones/tablets show them in the
  // panel under the board; desktop shows them in the left column above the
  // leaderboard, so the panel beside the board is just the game.
  // (Layout — including "hide on tablet/mobile" — lives in css/arena-live.css,
  // never inline: an inline display would beat the media queries.)
  const timerBlock = (
    <div className="at-live-right-timer">
      <div className="at-live-timer-label">{tr("Time Remaining")}</div>
      <div className="at-live-timer-value">{timeRemaining || '0:00:00'}</div>
    </div>
  );
  const tourneyBlocks = (
    <>
      <div className="ui-card at-live-stats">
        <h3 className="at-live-stats-title">{tr("Your Stats")}</h3>
        {isTeam ? (
          <div className="at-live-stats-grid" data-team="true">
            <div className="at-live-stat" data-tone="accent">
              <div className="at-live-stat-label">{tr("Score")}</div>
              <div className="at-live-stat-value">{myParticipant ? myParticipant.score : '0'}</div>
            </div>
            <div className="at-live-stat" data-tone="fg">
              <div className="at-live-stat-label">{tr("Games")}</div>
              <div className="at-live-stat-value">{myParticipant ? myParticipant.gamesPlayed : '0'}</div>
            </div>
          </div>
        ) : (
          <div className="at-live-stats-grid">
            <div className="at-live-stat" data-tone="accent">
              <div className="at-live-stat-label">{tr("Score")}</div>
              <div className="at-live-stat-value">{myParticipant ? myParticipant.score : '0'}</div>
            </div>
            <div className="at-live-stat" data-tone="warning">
              <div className="at-live-stat-label">{tr("Rank")}</div>
              <div className="at-live-stat-value">{myRank}</div>
            </div>
            <div className="at-live-stat" data-tone="success">
              <div className="at-live-stat-label">{tr("Wins")}</div>
              <div className="at-live-stat-value">{myParticipant ? (myParticipant.wins ?? 0) : '0'}</div>
            </div>
            <div className="at-live-stat" data-tone="danger">
              <div className="at-live-stat-label">{tr("Losses")}</div>
              <div className="at-live-stat-value">{myParticipant ? (myParticipant.losses ?? 0) : '0'}</div>
            </div>
          </div>
        )}
      </div>

      {/* Team scores (team battle only) */}
      {isTeam && teamLeaderboard.length > 0 && (
        <div className="ui-card at-live-card at-live-teams">
          <div className="at-live-card-head">
            <h3 className="at-live-card-title">{tr("⚔️ Teams")}</h3>
            <span className="ar-muted">{teamLeaderboard.length} {tr("teams")}</span>
          </div>
          <div className="at-live-trow at-live-row-head">
            <span>{tr("Rank")}</span><span>{tr("Team")}</span><span className="ar-right">{tr("Score")}</span>
          </div>
          {teamLeaderboard.map((team, i) => {
            const isMyTeam = myParticipant?.teamId === team.teamId;
            return (
              /* team colour is data: passed as --team */
              <div key={team.teamId} className="at-live-trow" style={{ '--team': team.color }} data-mine={isMyTeam ? 'true' : undefined}>
                <span className="at-live-trank">{['🥇', '🥈', '🥉'][i] || `#${i + 1}`}</span>
                <span className="ar-player">
                  <span className="ar-team-dot" />
                  <span className="ar-name at-live-tname">{team.teamName}</span>
                  {isMyTeam && <span className="ar-team-chip">{tr("You")}</span>}
                </span>
                <span className="at-live-tscore">{team.totalScore}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  // DESKTOP (lichess layout): the players sit in the game panel to the RIGHT of
  // the board — opponent at the top, you at the bottom, each with a big clock;
  // the clock that is running is lit. Phones/tablets keep the rows above and
  // below the board.
  const sideToMove = (gameState || '').split(' ')[1] === 'b' ? 'black' : 'white';
  // The ONE rating shown for a participant — same as the leaderboard row: the
  // rating they joined with (the phase's rating in a marathon), moved by every
  // game played here. null for Chess960 (unrated) or when unknown.
  const liveRatingOf = (p) => {
    if (!p || tournament?.tournamentType === 'chess960') return null;
    const isMarathon = tournament?.tournamentType === 'bullet_blitz_marathon';
    const inBlitzPhase = isMarathon && (tournament?.currentPhase ?? 0) >= 1;
    const shown = isMarathon
      ? (inBlitzPhase ? p.blitzRatingAtJoin : p.bulletRatingAtJoin)
      : p.ratingAtJoin;
    if (shown == null) return null;
    return shown + Math.round((p.tournamentRating ?? 1200) - 1200);
  };

  const renderSidePlayer = (isOpp) => {
    const color = isOpp ? (myColor === 'white' ? 'black' : 'white') : myColor;
    const secs = color === 'white' ? whiteTimeRemaining : blackTimeRemaining;   // ms
    const running = sideToMove === color;
    const low = secs !== null && secs <= 30000;
    const pid = isOpp ? opponentId : String(user?.id || user?._id || '');
    const rating = pid ? liveRatingOf(leaderboard.find(p => String(p.userId) === pid)) : null;
    return (
      <div className={`ui-card at-live-side-player${isOpp ? ' opp' : ' me'}`}>
        <div className={`at-live-side-clock${running ? ' running' : ''}${running && low ? ' low' : ''}`}>
          {formatTime(secs)}
        </div>
        <div className="at-live-side-name">
          <span className={`at-live-side-dot ${color}`} />
          <span className="at-live-side-name-text">
            {isOpp ? (opponent || tr('Opponent')) : (user?.displayName || tr('You'))}
          </span>
          {rating != null && <span className="at-live-side-rating">{rating}</span>}
        </div>
      </div>
    );
  };

  // Phones/tablets: a player strip above (opponent) / below (you) the board.
  const renderRowPlayer = (isOpp) => {
    const color = isOpp ? (myColor === 'white' ? 'black' : 'white') : myColor;
    return (
      <div className="at-live-prow" data-me={isOpp ? undefined : 'true'}>
        <div className="at-live-pname">
          <span className="at-live-pname-text">{isOpp ? (opponent || tr('Opponent')) : (user?.displayName || tr('You'))}</span>
          <span className="at-live-pcolor" data-color={color}>
            <i />{color === 'white' ? 'White' : 'Black'}
          </span>
        </div>
        <div className="at-live-pclock">⏱ {formatTime(color === 'white' ? whiteTimeRemaining : blackTimeRemaining)}</div>
      </div>
    );
  };

  const drawResponse = (accept) => { socket.emit('respondArenaDraw', { gameId: currentGame, accept }); setDrawOfferState(null); };
  const firstMoveIsMine = (firstMovePhaseRef.current === 0 && myColor === 'white') ||
                          (firstMovePhaseRef.current === 1 && myColor === 'black');
  const crownToastTier = crownToast && CROWN_TIERS[crownToast] ? crownToast : null;

  return (
    <div className="at-live-page ar-page">
      {/* ── Toasts ── */}
      <div className="ar-toasts" aria-live="polite">
        {comebackSurgeToast === 'fired' && (
          <div className="ar-toast" data-tone="orange"><span aria-hidden="true">🔥</span>{tr("COMEBACK SURGE! Win scored")} <b>{tr("+4 pts")}</b></div>
        )}
        {crownToastTier && (
          <div className="ar-toast" data-tone="violet" data-tier={crownToastTier}>
            <span className="ar-crown-ico" aria-hidden="true">{CROWN_TIERS[crownToastTier].emoji}</span>
            {tr("CROWN SLAYER! Beat a")} {CROWN_TIERS[crownToastTier].label} {tr("holder")} <b>{tr("+4 pts")}</b>
          </div>
        )}
        {carryBonusToast > 0 && (
          <div className="ar-toast" data-tone="violet"><span aria-hidden="true">🎁</span>{tr("Carry Bonus!")} <b>+{carryBonusToast} {tr("pts")}</b> {tr("applied from previous tournament!")}</div>
        )}
        {carryExpiredToast && (
          <div className="ar-toast" data-tone="fg"><span aria-hidden="true">⚠️</span>{tr("Your carry bonus has expired!")}</div>
        )}
      </div>

      {/* --at-board: the board + its 1px frame (from the measured board size).
          On desktop the board column is exactly this wide and the side panels
          exactly this tall, so all three columns share one top and bottom. */}
      <div className="at-live-grid" style={{ '--at-board': `${boardWidth + 2}px` }}>
        {/* Phones/tablets: tournament clock above the board */}
        <div className="at-live-mobile-timer">
          <span className="at-live-mobile-timer-label">{tr("⏰ Time Remaining")}</span>
          <span className="at-live-mobile-timer-value">{timeRemaining || '0:00:00'}</span>
        </div>

        {/* Marathon phase banner — full width */}
        {tournament?.tournamentType === 'bullet_blitz_marathon' && (
          <div className="at-live-phase" data-tone={marathonPhasePending ? 'warning' : marathonPhase === 1 ? 'accent' : 'danger'}>
            <div className="at-live-phase-main">
              <span className="at-live-phase-ico" aria-hidden="true">{marathonPhasePending ? '⏳' : marathonPhase === 1 ? '⚡' : '🔫'}</span>
              <div>
                <div className="at-live-phase-title">
                  {marathonPhasePending
                    ? 'Phase Transition — Finish Your Game!'
                    : marathonPhase === 1
                      ? 'BLITZ PHASE  ·  3+2'
                      : 'BULLET PHASE  ·  2+1'}
                </div>
                {marathonPhaseBanner && <div className="ar-muted">{marathonPhaseBanner}</div>}
              </div>
            </div>
            <div className="at-live-phase-steps">
              <span data-tone="danger" data-on={marathonPhase === 0 && !marathonPhasePending ? 'true' : undefined}>{tr("Phase 1 (45m): 2+1")}</span>
              <span>→</span>
              <span data-tone="accent" data-on={marathonPhase === 1 ? 'true' : undefined}>{tr("Phase 2 (45m): 3+2")}</span>
            </div>
          </div>
        )}

        {/* LEFT — leaderboard (grid-area: chat). Desktop: clock + stats above it. */}
        <div className="at-live-chat">
          {isDesktop && <div className="at-live-left-info">{timerBlock}{tourneyBlocks}</div>}
          <div className="ui-card at-live-chat-inner">
            <div className="at-live-card-head">
              <h3 className="at-live-card-title">{tr("🏆 Leaderboard")}</h3>
              <span className="ar-muted">{leaderboard.length} {tr("players")}</span>
            </div>
            <div className="at-live-lrow at-live-row-head">
              <span>{tr("Rank")}</span><span>{tr("Player")}</span><span className="ar-right">{tr("Score")}</span>
            </div>
            <div className="at-live-lb-scroll" ref={lbScrollRef}>
              {leaderboard.map((p, index) => {
                const tier = CROWN_TIERS[p.crownTierAtJoin] ? p.crownTierAtJoin : undefined;
                const isMe = p.userId === myParticipant?.userId;
                // ONE rating, matching the lobby: the rating they joined with
                // (the phase's rating in a marathon), moved by every game played
                // here — tournamentRating starts at 1200 for everyone, so its
                // drift from 1200 is the net change. ▲/▼ shows the direction.
                // Chess960 has no rating.
                let rating = null;
                if (tournament?.tournamentType !== 'chess960') {
                  const isMarathon = tournament?.tournamentType === 'bullet_blitz_marathon';
                  const inBlitzPhase = isMarathon && (tournament?.currentPhase ?? 0) >= 1;
                  const shown = isMarathon ? (inBlitzPhase ? p.blitzRatingAtJoin : p.bulletRatingAtJoin) : p.ratingAtJoin;
                  if (shown != null) {
                    const net = Math.round((p.tournamentRating ?? 1200) - 1200);
                    const label = isMarathon ? (inBlitzPhase ? 'Blitz rating when joined' : 'Bullet rating when joined') : 'Rating when joined';
                    rating = { live: shown + net, net, title: `${label}: ${shown}` };
                  }
                }
                return (
                  <div key={p._id} className="at-live-lrow" data-me={isMe ? 'true' : undefined} data-tier={tier}>
                    <span className="at-live-lrank" data-top={index < 3 ? 'true' : undefined}>{index + 1}</span>
                    <span className="ar-player at-live-lname">
                      {onlineUserIds.includes(p.userId) && <span className="ar-online" title={tr("Online")} />}
                      {tier && <span className="ar-crown-ico" title={CROWN_TIERS[tier].label}>{CROWN_TIERS[tier].emoji}</span>}
                      <span className="ar-name ar-grow" data-tier={tier}><PlayerName displayName={p.displayName} username={p.username} userId={p.userId} /></span>
                      {rating && (
                        <span className="at-live-lrating" title={rating.title} data-dir={rating.net > 0 ? 'up' : rating.net < 0 ? 'down' : undefined}>
                          {rating.live}{rating.net > 0 ? '▲' : rating.net < 0 ? '▼' : ''}
                        </span>
                      )}
                      {p.earlyBirdBonus && <span title={tr("Early Bird: +3 pts")}>🐦</span>}
                      {p.carryBonusApplied > 0 && <span title={tr("Carry Bonus: +{carryBonusApplied} pts", { carryBonusApplied: p.carryBonusApplied })}>🎁</span>}
                      {p.comebackSurgeActive && <span title={tr("Comeback Surge ready!")}>⚡</span>}
                      {isMe && <span className="ar-you">{tr("You")}</span>}
                    </span>
                    <span className="at-live-lscore">{p.score}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Floating chat button + overlay. On desktop during a game the chat
            button lives in the game panel's action row instead — floating
            bottom-right it sat on top of your clock. */}
        {!(isDesktop && currentGame && gameState) && (
          <button type="button" className="at-live-chat-fab" onClick={() => setChatOpen(v => !v)} title={chatOpen ? tr('Close chat') : tr('Open chat')}>
            {chatOpen ? '✕' : '💬'}
            {/* Label hidden on phones (small circle there). */}
            {!chatOpen && <span className="at-live-chat-fab-label">{"Chat"}</span>}
            {!chatOpen && unreadChat > 0 && <span className="at-live-chat-fab-badge">{unreadChat > 99 ? '99+' : unreadChat}</span>}
          </button>
        )}

        {chatOpen && (
          <div className="ui-card at-live-chat-overlay">
            {/* Its own close bar: the panel can cover the button that opened it. */}
            <div className="at-live-chat-overlay-head">
              <span>💬 {tr("Chat")}</span>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" onClick={() => setChatOpen(false)} title={tr("Close chat")} aria-label={tr("Close chat")}>✕</button>
            </div>
            <div className="at-live-chat-overlay-body">
              <TournamentChat tournamentId={tournamentId} hideHeader />
            </div>
          </div>
        )}

        {/* CHESS — grid-area: chess (col 2 on desktop) */}
        <div className="at-live-chess" ref={chessColRef}>
          {currentGame && gameState ? (
            <div className="at-live-play">
              {/* First-move 60s countdown (desktop: in the game panel) */}
              {!isDesktop && firstMoveCountdown !== null && (
                <div className="at-live-alert" data-tone={firstMoveIsMine ? 'danger' : 'warning'}>
                  <span>{firstMoveIsMine ? `⚠️ Make your first move or you forfeit!` : `⏳ Opponent must make their first move`}</span>
                  <strong data-low={firstMoveCountdown <= 10 ? 'true' : undefined}>{firstMoveCountdown}s</strong>
                </div>
              )}

              {/* Opponent above the board (phones/tablets) */}
              {!isDesktop && renderRowPlayer(true)}

              <div className="at-live-board">
                <Chessboard
                  allowAutoQueen
                  position={displayFen}
                  onDrop={handleMove}
                  orientation={myColor}
                  lastMove={displayLastMove}
                  draggable={!reviewing}
                  boardWidth={boardWidth}
                  onResize={onBoardResize}
                  minBoardWidth={minBoard}
                  maxBoardWidth={maxBoard}
                  showCoordinates
                  coordinatesInside
                  coordinateScale={isDesktop ? 0.75 : 1}
                  // The page sizes the board to the full height itself; the
                  // board's own 92%-of-viewport cap would leave gaps round it.
                  desktopHeightRatio={0.99}
                  allowPremove={!reviewing}
                  playerColor={myColor}
                  extraLegalMoves={reviewing ? [] : chess960ExtraMoves}
                  onPremoveChange={(p) => { chessboardPremoveRef.current = p; }}
                />
              </div>

              {/* You below the board (phones/tablets) */}
              {!isDesktop && renderRowPlayer(false)}

              {/* Draw offers (desktop: in the game panel) */}
              {!isDesktop && drawOfferState === 'incoming' && (
                <div className="at-live-alert" data-tone="success">
                  <span>{tr("🤝 Opponent offers a draw")}</span>
                  <span className="at-live-alert-btns">
                    <button type="button" className="ui-btn ui-btn-sm ar-tone-btn" data-tone="success" onClick={() => drawResponse(true)}>{tr("Accept")}</button>
                    <button type="button" className="ui-btn ui-btn-sm ar-tone-btn" data-tone="danger" onClick={() => drawResponse(false)}>{tr("Decline")}</button>
                  </span>
                </div>
              )}
              {!isDesktop && drawOfferState === 'sent' && (
                <div className="at-live-alert" data-tone="warning" data-center="true">{tr("⏳ Draw offer sent — waiting for opponent...")}</div>
              )}
            </div>
          ) : (
            <div className="at-live-wait">
              <img src="/logo- no name.png" alt={tr("ChessNexus Logo")} className="at-live-wait-logo" />
              <h3 className="at-live-wait-title" data-paused={isPaused ? 'true' : undefined}>
                {isPaused ? tr('⏸ Paused') : waitingForPairing ? tr('Searching for opponent...') : tr('Finding opponent...')}
              </h3>
              <p className="at-live-wait-text">
                {isPaused
                  ? 'You are paused. Click Resume to get paired automatically.'
                  : waitingForPairing
                    ? 'Please wait while we find you an opponent'
                    : pairingEnabled
                      ? 'Auto-pairing is active'
                      : 'Pairing has been disabled. Tournament is ending soon.'}
              </p>
              <div className="at-live-wait-actions">
                {myParticipant && pairingEnabled && (
                  isPaused ? (
                    <button type="button" className="ui-btn ui-btn-lg ar-tone-btn" data-tone="success" onClick={handleResume}>{tr("▶ Resume")}</button>
                  ) : (
                    <button type="button" className="ui-btn ui-btn-lg ar-tone-btn" data-tone="warning" onClick={handlePause}>{tr("⏸ Pause")}</button>
                  )
                )}
                <button type="button" className="ui-btn ui-btn-lg ui-btn-secondary" onClick={() => navigate(`/arenatournament/lobby/${tournamentId}`)}>
                  {tr("← Back to Lobby")}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT — grid-area: right */}
        <div className="at-live-right">

          {!isDesktop && timerBlock}

          {/* DESKTOP game panel, lichess style: opponent (clock + name) at the
              top, then the alerts, controls and moves, you at the bottom. */}
          {isDesktop && currentGame && gameState && renderSidePlayer(true)}
          {isDesktop && currentGame && gameState && firstMoveCountdown !== null && (
            <div className={`at-live-side-alert ${firstMoveIsMine ? 'danger' : 'warning'}`}>
              <span>{firstMoveIsMine ? tr('⚠️ Make your first move or you forfeit!') : tr('⏳ Opponent must make their first move')}</span>
              <strong>{firstMoveCountdown}s</strong>
            </div>
          )}
          {isDesktop && currentGame && gameState && drawOfferState === 'incoming' && (
            <div className="at-live-side-alert success">
              <span>{tr("🤝 Opponent offers a draw")}</span>
              <span className="at-live-alert-btns">
                <button type="button" onClick={() => drawResponse(true)} className="at-live-side-alert-btn ok">{tr("Accept")}</button>
                <button type="button" onClick={() => drawResponse(false)} className="at-live-side-alert-btn no">{tr("Decline")}</button>
              </span>
            </div>
          )}
          {isDesktop && currentGame && gameState && drawOfferState === 'sent' && (
            <div className="at-live-side-alert warning">{tr("⏳ Draw offer sent — waiting for opponent...")}</div>
          )}
          {isDesktop && !(currentGame && gameState) && (
            <div className="at-live-side-waiting">{tr("Your next game will appear here.")}</div>
          )}

          {/* Action buttons — only during a game. Order: Back, Pause, Draw, Resign, Chat.
              Phones: they stretch to fill the row; desktop: 40px icon buttons. */}
          {currentGame && gameState && (
            <div className="at-live-actions">
              {/* Back to Lobby — a word, not an arrow: an arrow read as "undo move". */}
              <button type="button" className="at-live-act" data-word="true" onClick={() => navigate(`/arenatournament/lobby/${tournamentId}`)} title={tr("Back to Lobby")}>{tr("Back")}</button>
              <button
                type="button"
                className="at-live-act"
                data-tone={isPaused ? 'warning' : undefined}
                onClick={isPaused ? handleResume : handlePause}
                title={isPaused ? tr('Resume auto-pairing for next game') : tr('Pause auto-pairing after this game')}
              >{isPaused ? '▶' : '⏸'}</button>
              {drawOfferState !== 'sent' && drawOfferState !== 'incoming' && (
                <button type="button" className="at-live-act" data-tone="success" onClick={() => { socket.emit('offerArenaDraw', { gameId: currentGame }); }} title={tr("Offer Draw")}>🤝</button>
              )}
              <button type="button" className="at-live-act" data-tone="danger" onClick={handleResign} title={tr("Resign")}>🏳️</button>
              {/* Desktop: chat toggle (replaces the floating button there). */}
              {isDesktop && (
                <button type="button" className="at-live-act" data-tone="accent" data-on={chatOpen ? 'true' : undefined} onClick={() => setChatOpen(v => !v)} title={chatOpen ? tr('Close chat') : tr('Open chat')}>
                  {chatOpen ? '✕' : '💬'}
                  {!chatOpen && unreadChat > 0 && <span className="at-live-chat-fab-badge">{unreadChat > 99 ? '99+' : unreadChat}</span>}
                </button>
              )}
            </div>
          )}

          {/* MOVES — notation + review controls. Purely local; stepping back/forward
              never affects the live game (a new move snaps back to live). */}
          {currentGame && gameState && totalPlies > 0 && (
            <div className="ui-card at-live-moves-card">
              <div className="at-live-moves-head">
                <span className="at-live-stat-label">{tr("Moves")}</span>
                <span className="at-live-moves-state" data-review={reviewing ? 'true' : undefined}>
                  {reviewing ? `${reviewPly}/${totalPlies}` : tr('● Live')}
                </span>
              </div>

              {/* Notation — click a move to jump. Desktop: a paired-column table;
                  phones: one sideways-scrolling line. The switch is CSS-only
                  (.at-live-moves), so there is one render path for the moves. */}
              <div ref={movesStripRef} className="at-live-moves">
                {(() => {
                  const sans = reviewPositions.sans || [];
                  // Each ply's color from the FEN BEFORE it (fens[i] is before sans[i]).
                  const items = sans.map((san, i) => ({
                    san, ply: i + 1,
                    white: (reviewPositions.fens[i] || '').split(' ')[1] !== 'b',
                  }));
                  const activePly = reviewing ? reviewPly : totalPlies;
                  const cell = (it) => it == null
                    // Placeholder for the missing half of a pair (keeps the desktop
                    // columns aligned; hidden on phones).
                    ? <span className="at-live-move-gap">…</span>
                    : <span
                        className="at-live-move"
                        onClick={() => setReviewPly(it.ply >= totalPlies ? null : it.ply)}
                        // Marks the move the auto-scroll should keep in view.
                        data-active-move={it.ply === activePly ? '1' : undefined}
                      >{it.san}</span>;
                  // Group into rows keyed by move number (white then black).
                  const rows = [];
                  let idx = 0;
                  while (idx < items.length) {
                    const first = items[idx];
                    if (first.white) {
                      const black = items[idx + 1] && !items[idx + 1].white ? items[idx + 1] : null;
                      rows.push({ no: rows.length + 1, w: first, b: black });
                      idx += black ? 2 : 1;
                    } else {
                      // Black moved first (mid-game start) — white cell empty.
                      rows.push({ no: rows.length + 1, w: null, b: first });
                      idx += 1;
                    }
                  }
                  return rows.map(r => (
                    <div key={r.no} className="at-live-move-row">
                      <span className="at-live-move-no">{r.no}.</span>
                      <span className="at-live-move-cell">{cell(r.w)}</span>
                      <span className="at-live-move-cell">{cell(r.b)}</span>
                    </div>
                  ));
                })()}
              </div>

              {/* Compact review controls. */}
              <div className="at-live-review">
                {(() => {
                  const atStart = reviewing && reviewPly <= 0;
                  return (
                    <>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goReviewStart} disabled={atStart} title={tr("First (↑)")}>⏮</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goReviewBack} disabled={atStart} title={tr("Back (←)")}>◀</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goReviewFwd} disabled={!reviewing} title={tr("Forward (→)")}>▶</button>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={goReviewLive} disabled={!reviewing} title={tr("Live (↓)")}>⏭</button>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {!isDesktop && tourneyBlocks}

          {/* Paused players */}
          {pausedCount > 0 && (
            <div className="ar-note at-live-paused" data-tone="warning">
              ⏸ {pausedCount} {tr("player")}{pausedCount !== 1 ? 's' : ''} {tr("paused")}
            </div>
          )}

          {/* DESKTOP: you, pinned to the bottom of the game panel. */}
          {isDesktop && currentGame && gameState && renderSidePlayer(false)}
        </div>
      </div>

      {/* ── Game end popup ── */}
      {showGameEndPopup && gameEndData && (
        <div className="ar-modal-backdrop at-live-end-backdrop">
          <div className="ui-card at-live-end" role="dialog" aria-modal="true">
            <h2 className="at-live-end-title">{gameEndData.result === 'draw' ? 'Game Drawn!' : 'Game Over'}</h2>

            <div className="at-live-end-vs">
              <div className="at-live-end-side" data-win={gameEndData.winner === 'white' ? 'true' : undefined}>
                <div className="at-live-end-name"><PlayerName displayName={gameEndData.whitePlayerDisplayName} username={gameEndData.whitePlayerUsername} /></div>
                <div className="ar-muted">{tr("White")}</div>
              </div>
              <div className="at-live-end-mid">{gameEndData.result === 'draw' ? '=' : 'VS'}</div>
              <div className="at-live-end-side" data-win={gameEndData.winner === 'black' ? 'true' : undefined}>
                <div className="at-live-end-name"><PlayerName displayName={gameEndData.blackPlayerDisplayName} username={gameEndData.blackPlayerUsername} /></div>
                <div className="ar-muted">{tr("Black")}</div>
              </div>
            </div>

            <div className="at-live-end-result">
              <div className="at-live-end-winner">
                {gameEndData.result === 'white_won' ? <><PlayerName displayName={gameEndData.whitePlayerDisplayName} username={gameEndData.whitePlayerUsername} /> {tr("Won!")}</> :
                 gameEndData.result === 'black_won' ? <><PlayerName displayName={gameEndData.blackPlayerDisplayName} username={gameEndData.blackPlayerUsername} /> {tr("Won!")}</> :
                 'Draw!'}
              </div>
              <div className="at-live-end-reason">
                {gameEndData.reason === 'no_first_move_white'
                  ? 'Forfeit — White did not make the first move in time'
                  : gameEndData.reason === 'no_first_move_black'
                  ? 'Forfeit — Black did not make the first move in time'
                  : gameEndData.reason || 'Game ended'}
              </div>
            </div>

            {/* Streak badge */}
            {(() => {
              const uid = user?.id || user?._id;
              const isWinner = (gameEndData.result === 'white_won' && String(gameEndData.whitePlayerId) === String(uid)) ||
                               (gameEndData.result === 'black_won' && String(gameEndData.blackPlayerId) === String(uid));
              const myStreak = isWinner
                ? (gameEndData.result === 'white_won' ? gameEndData.whiteStreak : gameEndData.blackStreak)
                : 0;
              const bonus = isWinner ? (gameEndData.streakBonus || 0) : 0;
              if (!isWinner || !myStreak) return null;
              return (
                <div className="ar-note at-live-end-streak" data-tone="warning">
                  🔥 {myStreak}{tr("-game win streak!")}
                  {bonus > 0 && <span className="ar-win"> +{bonus} bonus pts</span>}
                  {(gameEndData.comebackBonus || 0) > 0 && <span className="at-live-end-surge"> {tr("⚡ COMEBACK SURGE! +4 pts")}</span>}
                </div>
              );
            })()}

            {/* Auto-pairing status */}
            {myParticipant && pairingEnabled && (
              <div className="at-live-end-pairing">
                {isPaused
                  ? <div className="at-live-end-paused">{tr("⏸ Paused — click Resume to get paired")}</div>
                  : <div className="ar-muted">{tr("⚡ Finding next opponent automatically...")}</div>}
                <div className="at-live-end-btns">
                  {isPaused ? (
                    <button type="button" className="ui-btn ar-tone-btn" data-tone="success" onClick={() => { setShowGameEndPopup(false); setGameEndData(null); handleResume(); }}>{tr("▶ Resume")}</button>
                  ) : (
                    <button type="button" className="ui-btn ar-tone-btn" data-tone="warning" onClick={() => { setShowGameEndPopup(false); setGameEndData(null); handlePause(); }}>{tr("⏸ Pause")}</button>
                  )}
                  <button type="button" className="ui-btn ui-btn-secondary" onClick={() => { setShowGameEndPopup(false); setGameEndData(null); }}>{tr("Close")}</button>
                </div>
              </div>
            )}

            <div className="ar-muted">{tr("Returning to lobby in 7 seconds...")}</div>
          </div>
        </div>
      )}
    </div>
  );
}
