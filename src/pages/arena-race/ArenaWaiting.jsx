import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import PlayerName from '../../components/PlayerName';
import { useAuth } from '../../contexts/AuthContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arena-race.css';

export default function ArenaWaiting() {
  useTopicTitles(); // re-render once topic titles load
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [roomData, setRoomData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingRace, setStartingRace] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [playersPage, setPlayersPage] = useState(0);

  const PAGE_SIZE = 10;

  // Get user ID (could be _id or id depending on auth context)
  const userId = user?._id || user?.id;

  // Check if current user is the host (compare as strings to handle ObjectId vs string)
  const isHost = roomData?.isUserCreated && 
    roomData?.hostId && 
    userId && 
    String(roomData.hostId) === String(userId);

  const canHostStartNow = roomData?.canStartNow !== false;

  const formatCountdown = (target) => {
    if (!target) return '';
    const t = new Date(target).getTime();
    const diff = t - nowMs;
    if (diff <= 0) return '00:00:00';
    const total = Math.floor(diff / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Debug log to check values
  useEffect(() => {
    if (roomData && user) {
      console.log({
        isUserCreated: roomData.isUserCreated,
        hostId: roomData.hostId,
        odUserId: userId,
        userObject: user,
        isHost: roomData?.isUserCreated && userId && String(roomData?.hostId) === String(userId)
      });
    }
  }, [roomData, user, userId]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const canStartRace = isHost && 
    roomData?.status === 'waiting' && 
    (roomData?.playerCount ?? 0) >= 2 && 
    canHostStartNow;

  // Reset to first page when the player list changes
  useEffect(() => {
    setPlayersPage(0);
  }, [roomData?.players?.length]);

  // Auto-trigger race start when countdown hits zero
  useEffect(() => {
    if (roomData?.status === 'waiting' && roomData?.startMode === 'auto' && roomData?.plannedStartTime) {
      const t = new Date(roomData.plannedStartTime).getTime();
      if (t <= nowMs && !startingRace) {
        console.log('⏰ [ArenaWaiting] Countdown reached zero, triggering auto-start...');
        fetchRoomData();
      }
    }
  }, [nowMs, roomData?.status, roomData?.startMode, roomData?.plannedStartTime, startingRace]);

  // Handle host starting the race
  const handleStartRace = async () => {
    if (!isHost || startingRace) return;
    
    setStartingRace(true);
    try {
      const response = await api.post(`/api/arena/host/start/${roomId}`);
      if (response.data.ok) {
        // Socket will handle redirect via 'raceStarted' event
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to start race');
      setStartingRace(false);
    }
  };

  // Copy room code to clipboard
  const handleCopyRoomId = () => {
    // writeText can reject (no permission / insecure origin); don't throw.
    Promise.resolve(navigator.clipboard?.writeText(roomId))
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!roomId) {
      setError(tr('Invalid room ID'));
      setLoading(false);
      return;
    }

    fetchRoomData();
    
    // Enhanced real-time event listeners for better reliability
    socket.on('playerJoined', (data) => {
      console.log('📨 [ArenaWaiting] Player joined:', data);
      fetchRoomData();
    });
    
    // New enhanced event with full player list
    socket.on('arenaPlayersUpdate', (data) => {
      console.log('📨 [ArenaWaiting] Players update:', data);
      setRoomData(prev => prev ? {
        ...prev,
        players: data.players
      } : null);
    });
    
    // Confirmation that we joined the arena room
    socket.on('arenaRoomJoined', (data) => {
      console.log('✅ [ArenaWaiting] Successfully joined arena room:', data);
    });
    
    // Handle room join errors
    socket.on('arenaRoomError', (data) => {
      console.error('❌ [ArenaWaiting] Arena room error:', data);
      setError(data.message || 'Failed to join waiting room');
    });

    socket.on('raceStarted', () => {
      navigate(`/arena/race/${roomId}`);
    });

    // Join socket room with retry logic
    joinSocketRoom();
    
    // Backup polling for missed updates (reduced frequency)
    const pollInterval = setInterval(async () => {
      try {
        const response = await api.get(`/api/arena/waiting/${roomId}`);
        if (response.data.status === 'active') {
          navigate(`/arena/race/${roomId}`);
        }
      } catch (err) {
        if (err.response && err.response.status === 404) {
          clearInterval(pollInterval);
          setError(tr('Room not found — it may have been deleted by the administrator'));
          setTimeout(() => navigate('/arena'), 4000);
        }
      }
    }, 10000); // Reduced to 10 seconds since we have real-time updates

    const onRoomDeleted = (data) => {
      if (data && data.roomId === roomId) {
        setError(tr('Room has been deleted by the administrator'));
        clearInterval(pollInterval);
        setTimeout(() => navigate('/arena'), 3000);
      }
    };
    socket.on('roomDeleted', onRoomDeleted);

    return () => {
      socket.emit('leave:arena', { roomId, userId: user?._id });
      socket.off('playerJoined');
      socket.off('arenaPlayersUpdate');
      socket.off('arenaRoomJoined');
      socket.off('arenaRoomError');
      socket.off('raceStarted');
      socket.off('roomDeleted', onRoomDeleted);
      clearInterval(pollInterval);
    };
  }, [roomId]);

  const fetchRoomData = async () => {
    if (!roomId) {
      setError(tr('Invalid room ID'));
      setLoading(false);
      return;
    }
    
    try {
      const response = await api.get(`/api/arena/waiting/${roomId}`);
      setRoomData(response.data);
      
      if (response.data.status === 'active') {
        navigate(`/arena/race/${roomId}`);
        return;
      }
      
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load room data');
    } finally {
      setLoading(false);
    }
  };

  const joinSocketRoom = () => {
    // Enhanced socket room joining with retry and logging
    console.log(`🔌 [ArenaWaiting] Attempting to join arena room: arena:${roomId}`);
    
    const attemptJoin = () => {
      if (socket.connected) {
        socket.emit('joinArenaRoom', `arena:${roomId}`);
        console.log(`✅ [ArenaWaiting] Emitted joinArenaRoom for arena:${roomId}`);
      } else {
        console.warn(`⚠️ [ArenaWaiting] Socket not connected, retrying in 1 second...`);
        setTimeout(attemptJoin, 1000);
      }
    };
    
    attemptJoin();
    
    // Also listen for reconnection events
    socket.on('connect', () => {
      console.log(`🔄 [ArenaWaiting] Socket reconnected, rejoining room`);
      socket.emit('joinArenaRoom', `arena:${roomId}`);
    });
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const getStatusDisplay = () => {
    if (!roomData) return null;

    switch (roomData.status) {
      case 'waiting': {
        const isAuto = roomData?.startMode === 'auto';
        const countdown = roomData?.plannedStartTime ? formatCountdown(roomData.plannedStartTime) : null;

        const waitText = roomData?.plannedStartTime
          ? tr("Starts in {countdown}", { countdown: countdown })
          : (isAuto ? tr('Auto starts when scheduled') : tr('Host starts manually'));

        // Different message for user-created races vs admin races
        if (roomData.isUserCreated) {
          if (isHost) {
            return {
              icon: '👑',
              text: tr('You are the Host'),
              subtext: isAuto && countdown ? tr("Starts in {countdown}", { countdown: countdown }) : waitText,
              tone: 'accent'
            };
          } else {
            return {
              icon: '⏳',
              text: tr('Waiting for Host to Start'),
              subtext: isAuto && countdown ? tr("Starts in {countdown}", { countdown: countdown }) : waitText,
              tone: 'warning'
            };
          }
        }
        
        // Chess Nexus Hosted (Admin Race)
        if (isAuto && roomData?.plannedStartTime) {
          return {
            icon: '⏰',
            text: tr('Chess Nexus Hosted Race'),
            subtext: tr("STARTS IN {countdown}", { countdown: countdown }),
            tone: 'accent'
          };
        }

        return {
          icon: '⏳',
          text: tr('Chess Nexus Hosted Race'),
          subtext: isAuto ? tr('PLANNED TIME TO START') : tr('Waiting for Chess Nexus to start the race'),
          tone: 'warning'
        };
      }
      case 'active':
        return {
          icon: '🏁',
          text: tr('Race Started!'),
          subtext: tr('Redirecting to race...'),
          tone: 'success'
        };
      default:
        return {
          icon: '❓',
          text: tr('Unknown Status'),
          subtext: tr('Please refresh the page'),
          tone: 'muted'
        };
    }
  };

  if (loading) {
    return (
      <div className="ui-page arn-page">
        <div className="arn-wrap">
          <div className="ui-card arn-state">
            <div className="arn-spinner" aria-hidden="true" />
            <p className="arn-state-text">{tr("Loading room...")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page arn-page">
        <div className="arn-wrap">
          <div className="ui-card arn-state">
            <div className="ui-alert ui-alert-error arn-alert" role="alert">❌ {error}</div>
            <button type="button" className="ui-btn ui-btn-primary" onClick={fetchRoomData}>{tr("Retry")}</button>
          </div>
        </div>
      </div>
    );
  }

  const statusDisplay = getStatusDisplay();
  const playerCount = roomData?.playerCount ?? 0;

  const allPlayers = roomData?.players || [];
  const totalPages = Math.ceil(allPlayers.length / PAGE_SIZE) || 1;
  const safePlayersPage = Math.min(playersPage, totalPages - 1);
  const pagedPlayers = allPlayers.slice(safePlayersPage * PAGE_SIZE, (safePlayersPage + 1) * PAGE_SIZE);
  const startIndex = safePlayersPage * PAGE_SIZE;

  return (
    <div className="ui-page arn-page">
      <div className="arn-wrap">
        {/* Status + room code + host start */}
        <section className="ui-card arn-banner" data-tone={statusDisplay?.tone || 'muted'}>
          <div className="arn-banner-title">
            <span className="arn-banner-icon" aria-hidden="true">{statusDisplay?.icon}</span>
            <h1 className="arn-banner-text">{statusDisplay?.text}</h1>
          </div>
          <p className="arn-banner-sub">{statusDisplay?.subtext}</p>

          <div className="arn-share">
            <span className="arn-label">{tr("Room Code:")}</span>
            <span className="arn-code">{roomId}</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" data-copied={copied ? 'true' : 'false'} onClick={handleCopyRoomId}>
              {copied ? tr('✓ Copied!') : tr('📋 Copy')}
            </button>
          </div>

          {isHost && roomData?.status === 'waiting' && (
            <div className="arn-host">
              {playerCount < 2 && (
                <div className="ui-alert ui-alert-error arn-alert" role="alert">
                  {tr("⚠️ Arena Race cannot start with only")} {playerCount} {tr("player. At least 2 players must join.")}
                </div>
              )}
              {roomData?.scheduledStartFailed && playerCount < 2 && (
                <div className="ui-alert ui-alert-error arn-alert" role="alert">
                  {tr("❌ Arena Race can't run with one user. The scheduled start time has passed. Waiting for more players to join...")}
                </div>
              )}
              <button
                type="button"
                className="ui-btn ui-btn-primary ui-btn-lg arn-start-btn"
                onClick={handleStartRace}
                disabled={!canStartRace || startingRace}
              >
                {startingRace ? tr('🔄 Starting...') : tr('🚀 Start Race')}
              </button>
              <p className="arn-host-note">
                {playerCount} {tr("player")}{playerCount !== 1 ? 's' : ''} {tr("joined")}
                {playerCount < 2 && <span className="arn-host-need"> {tr("(need at least 2)")}</span>}
              </p>
              {roomData?.plannedStartTime && playerCount >= 2 && (
                <p className="arn-host-note arn-host-note--key">
                  {canHostStartNow
                    ? tr('Scheduled time reached. You can start now.')
                    : tr("Start available in {v0}", { v0: formatCountdown(roomData.plannedStartTime) })}
                </p>
              )}
            </div>
          )}
        </section>

        <div className="arn-lobby">
          {/* Room facts */}
          <section className="ui-card arn-lobby-facts">
            <div className="arn-stats arn-stats--stack">
              <div className="arn-stat"><span className="arn-label">📚 {tr("Topic")}</span><span className="arn-stat-val">{getTopicTitle(roomData?.topic)}</span></div>
              <div className="arn-stat"><span className="arn-label">⏱️ {tr("Duration")}</span><span className="arn-stat-val">{roomData?.timeLimit} {tr("min")}</span></div>
              <div className="arn-stat"><span className="arn-label">👥 {tr("Players")}</span><span className="arn-stat-val">{roomData?.playerCount}</span></div>
              <div className="arn-stat arn-stat--wide">
                <span className="arn-label">🗓️ {tr("Planned Start")}</span>
                <span className="arn-stat-val">
                  {roomData?.plannedStartTime ? new Date(roomData.plannedStartTime).toLocaleString() : tr('Start anytime')}
                </span>
                {roomData?.plannedStartTime && roomData?.status === 'waiting' && (
                  <span className="arn-stat-extra">
                    {roomData?.startMode === 'auto' ? tr('Auto start') : tr('Manual start')} · {formatCountdown(roomData.plannedStartTime)}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Players */}
          <section className="ui-card arn-players-card">
            <div className="arn-players-head">
              <h2 className="arn-h2">👥 {tr("Players (")}{playerCount})</h2>
              {allPlayers.length > 0 && (
                <span className="arn-players-range">
                  {startIndex + 1}–{Math.min(startIndex + PAGE_SIZE, allPlayers.length)} {tr("of")} {allPlayers.length}
                </span>
              )}
            </div>

            {pagedPlayers.length === 0 ? (
              <p className="arn-empty">{tr("👤 No players yet")}</p>
            ) : (
              <ol className="arn-players">
                {pagedPlayers.map((player, i) => {
                  const absIndex = startIndex + i;
                  const isMe = userId && String(player.userId) === String(userId);
                  const isReady = player.status === 'ready';
                  return (
                    <li key={player.userId || absIndex} className="arn-player" data-me={isMe ? 'true' : 'false'}>
                      <span className="arn-player-num">{absIndex + 1}</span>
                      <span className="arn-avatar" aria-hidden="true">
                        {(player.displayName || player.username || 'U').charAt(0).toUpperCase()}
                      </span>
                      <span className="arn-player-name">
                        <PlayerName displayName={player.displayName} username={player.username} userId={player.userId} />
                        {isMe && <span className="arn-you">{tr("You")}</span>}
                      </span>
                      <span className="arn-status" data-state={isReady ? 'live' : undefined}>{player.status || tr('waiting')}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {totalPages > 1 && (
              <nav className="arn-pager" aria-label={tr("Players pages")}>
                <button type="button" className="arn-page-btn" onClick={() => setPlayersPage(p => Math.max(0, p - 1))} disabled={safePlayersPage === 0}>
                  {tr("‹ Prev")}
                </button>
                {Array.from({ length: totalPages }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    className="arn-page-btn arn-page-num"
                    aria-current={i === safePlayersPage ? 'page' : undefined}
                    onClick={() => setPlayersPage(i)}
                  >
                    {i + 1}
                  </button>
                ))}
                <button type="button" className="arn-page-btn" onClick={() => setPlayersPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePlayersPage === totalPages - 1}>
                  {tr("Next ›")}
                </button>
              </nav>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
