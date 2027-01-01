import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arena-race.css';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

export default function ArenaJoin() {
  useTopicTitles(); // re-render once topic titles load
  const [roomCode, setRoomCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [joinedRooms, setJoinedRooms] = useState([]);
  const [publicRaces, setPublicRaces] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [recentRaces, setRecentRaces] = useState([]);
  const [timers, setTimers] = useState({});
  const [nowTick, setNowTick] = useState(Date.now());
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  // Tick every second so race countdowns stay live
  React.useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Pre-fill room code from URL parameter
  React.useEffect(() => {
    const code = searchParams.get('code');
    if (code) {
      setRoomCode(code.toUpperCase());
    }
  }, [searchParams]);

  // Fetch public admin races
  const fetchPublicRaces = async () => {
    try {
      setLoadingPublic(true);
      const response = await api.get('/api/arena/public');
      setPublicRaces(response.data.races || []);
    } catch (err) {
      console.error('Fetch public races error:', err);
    } finally {
      setLoadingPublic(false);
    }
  };

  const fetchRecentRaces = async () => {
    try {
      const response = await api.get('/api/arena/recent');
      setRecentRaces(response.data.races || []);
    } catch {
      // silently ignore
    }
  };

  // Fetch joined rooms on component load
  React.useEffect(() => {
    const fetchJoinedRooms = async () => {
      try {
        setLoadingRooms(true);
        const response = await api.get('/api/arena/joined-rooms');
        const rooms = response.data.rooms || [];

        if (rooms.length > 0) {
          const mostRecent = rooms.reduce((best, cur) => {
            const curJoined = cur.userProgress && cur.userProgress.joinedAt ? new Date(cur.userProgress.joinedAt) : (cur.createdAt ? new Date(cur.createdAt) : (cur.startedAt ? new Date(cur.startedAt) : null));
            const bestJoined = best.userProgress && best.userProgress.joinedAt ? new Date(best.userProgress.joinedAt) : (best.createdAt ? new Date(best.createdAt) : (best.startedAt ? new Date(best.startedAt) : null));

            if (!bestJoined) return cur;
            if (!curJoined) return best;
            return curJoined > bestJoined ? cur : best;
          }, rooms[0]);

          setJoinedRooms([mostRecent]);
        } else {
          setJoinedRooms([]);
        }
      } catch { /* none to show */ } finally {
        setLoadingRooms(false);
      }
    };

    if (user) {
      fetchJoinedRooms();
      fetchPublicRaces();
      fetchRecentRaces();
    }
  }, [user]);

  // Update countdown timers every second
  React.useEffect(() => {
    const interval = setInterval(() => {
      const newTimers = {};
      const expiredRoomIds = new Set();
      joinedRooms.forEach(room => {
        if (room.userProgress && room.userProgress.status === 'finished') {
          expiredRoomIds.add(room.roomId);
          return;
        }

        if (room.status === 'active' && room.timeRemaining > 0) {
          const updated = Math.max(0, room.timeRemaining - (Object.keys(timers).length > 0 ? 1 : 0));
          newTimers[room.roomId] = updated;
          if (updated === 0) expiredRoomIds.add(room.roomId);
        } else if (room.status === 'active') {
          newTimers[room.roomId] = 0;
          expiredRoomIds.add(room.roomId);
        }

        if (room.status === 'completed') {
          expiredRoomIds.add(room.roomId);
        }
      });

      if (expiredRoomIds.size > 0) {
        expiredRoomIds.forEach((roomId) => {
          api.post('/api/arena/leave', { roomId }).catch(() => {});
        });

        setJoinedRooms(prev => prev.filter(r => !expiredRoomIds.has(r.roomId)));
        Object.keys(newTimers).forEach(id => {
          if (expiredRoomIds.has(id)) delete newTimers[id];
        });
      }

      if (Object.keys(newTimers).length > 0) {
        setTimers(newTimers);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [joinedRooms, timers]);

  const handleJoin = async () => {
    if (loading) return;

    if (!roomCode.trim()) {
      setError(tr('Please enter a room code'));
      return;
    }

    if (!user) {
      setError(tr('Please log in first'));
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const response = await api.post('/api/arena/join', {
        roomId: roomCode.trim().toUpperCase(),
        userId: user._id,
        username: user.username
      });

      if (response.data.alreadyJoined) {
        if (response.data.status === 'active') {
          navigate(`/arena/race/${response.data.roomId}`);
        } else {
          navigate(`/arena/waiting/${response.data.roomId}`);
        }
        return;
      }

      setSuccess('Successfully joined the race!');

      setTimeout(() => {
        navigate(`/arena/waiting/${roomCode.trim().toUpperCase()}`);
      }, 1500);

    } catch (err) {
      setError(err.response?.data?.message || 'Failed to join race');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleJoin();
    }
  };

  const handleRejoinRoom = async (roomId) => {
    if (loading) return;

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const response = await api.post('/api/arena/join', { roomId });

      if (response.data.ok) {
        if (response.data.status === 'active' || response.data.status === 'completed') {
          navigate(`/arena/race/${roomId}`);
        } else {
          navigate(`/arena/waiting/${roomId}`);
        }
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to rejoin room');
      setTimeout(() => setError(''), 3000);
    } finally {
      setLoading(false);
    }
  };

  const formatTimeRemaining = (seconds) => {
    if (!seconds || seconds <= 0) return '0:00';
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  };

  // Display name without the trailing date (e.g. "– 23 Jun 2026").
  const cleanName = (name, topic) =>
    (name || tr("{topic} Race", { topic })).replace(/\s*[–-]\s*\d{1,2}\s+\w+\s+\d{4}\s*$/, '').trim();

  const fmtCountdown = (ms) => {
    if (ms <= 0) return tr('Starting now');
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  };

  const finishedAgo = (finishedAt) => {
    const diff = Date.now() - new Date(finishedAt).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return tr('just now');
    if (mins < 60) return tr("{mins}m ago", { mins: mins });
    const h = Math.floor(mins / 60);
    return h < 24 ? tr("{h}h ago", { h: h }) : tr("{v0}d ago", { v0: Math.floor(h / 24) });
  };

  const sortedPublic = [...publicRaces].sort((a, b) =>
    (a.plannedStartTime ? new Date(a.plannedStartTime) : 0) -
    (b.plannedStartTime ? new Date(b.plannedStartTime) : 0)
  );

  return (
    <div className="ui-page arn-page">
      <div className="arn-wrap">
        <header className="arn-head">
          <h1 className="arn-title">{tr("🏎️ Race Arena")}</h1>
          <p className="arn-sub">{tr("Join competitive puzzle racing and challenge your skills")}</p>
        </header>

        {/* Your active room */}
        {loadingRooms && (
          <div className="ui-card arn-state">
            <div className="arn-state-icon" aria-hidden="true">⏳</div>
            <p className="arn-state-text">{tr("Loading your active rooms...")}</p>
          </div>
        )}

        {!loadingRooms && joinedRooms.length > 0 && (
          <section className="arn-section">
            <h2 className="arn-h2">🎯 {tr("Your Active Rooms")}</h2>
            {joinedRooms.map(room => {
              const timeRemaining = timers[room.roomId] !== undefined ? timers[room.roomId] : room.timeRemaining;
              const isCompleted = room.status === 'completed' || timeRemaining === 0 || (room.userProgress && room.userProgress.status === 'finished');
              const isActive = room.status === 'active';
              const urgency = timeRemaining <= 60 ? 'danger' : timeRemaining <= 300 ? 'warning' : 'ok';

              return (
                <article key={room.roomId} className="ui-card arn-room" data-done={isCompleted ? 'true' : 'false'}>
                  <div className="arn-room-head">
                    <span className="arn-room-icon" aria-hidden="true">🔥</span>
                    <div className="arn-min">
                      <div className="arn-label">{tr("ROOM CODE")}</div>
                      <div className="arn-code">{room.roomId}</div>
                    </div>
                  </div>

                  <div className="arn-stats">
                    <div className="arn-stat"><span className="arn-label">{tr("Topic")}</span><span className="arn-stat-val">📚 {getTopicTitle(room.topic) || 'N/A'}</span></div>
                    <div className="arn-stat"><span className="arn-label">{tr("Players")}</span><span className="arn-stat-val">👥 {room.playerCount}</span></div>
                    <div className="arn-stat"><span className="arn-label">{tr("Time Limit")}</span><span className="arn-stat-val">⏱️ {room.timeLimit} {tr("min")}</span></div>
                  </div>

                  {room.userProgress && (
                    <div className="arn-progress">
                      <div className="arn-label">{tr("📊 Your Progress")}</div>
                      {/* Position only — the "/N" told the user the race length. */}
                      <div className="arn-progress-row"><span>{tr("Current Puzzle")}</span><strong>{room.userProgress.currentPuzzleIndex + 1}</strong></div>
                      <div className="arn-progress-row"><span>{tr("Score")}</span><strong>⭐ {room.userProgress.score}</strong></div>
                      <div className="arn-progress-row"><span>{tr("Solved")}</span><strong>✅ {room.userProgress.puzzlesSolved}</strong></div>
                    </div>
                  )}

                  {isActive && (
                    <div className="arn-timer" data-urgency={urgency}>
                      <div className="arn-label">{tr("⏳ Time Remaining")}</div>
                      <div className="arn-timer-val">{formatTimeRemaining(timeRemaining)}</div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="ui-btn ui-btn-primary ui-btn-block"
                    onClick={() => handleRejoinRoom(room.roomId)}
                    disabled={loading || isCompleted}
                  >
                    {isCompleted ? tr('🏁 Finished') : loading ? tr('⏳ Joining...') : tr('🚀 Rejoin Race')}
                  </button>
                </article>
              );
            })}
          </section>
        )}

        {/* Today's arena races */}
        {!loadingPublic && sortedPublic.length > 0 && (
          <section className="arn-section">
            <div className="arn-section-head">
              <h2 className="arn-h2">🏁 {tr("Today's Arena Races")}</h2>
              <span className="arn-chip">{sortedPublic.length} {tr("race")}{sortedPublic.length !== 1 ? 's' : ''} {tr("today")}</span>
            </div>
            <div className="arn-race-grid">
              {sortedPublic.map(race => {
                const startMs = race.plannedStartTime ? new Date(race.plannedStartTime).getTime() : null;
                const diffMs = startMs ? startMs - nowTick : null;
                const isLive = race.status === 'active' || (diffMs !== null && diffMs <= 0);
                const isSoon = !isLive && diffMs !== null && diffMs > 0 && diffMs < 30 * 60 * 1000;
                const state = isLive ? 'live' : isSoon ? 'soon' : 'scheduled';

                return (
                  <article key={race.roomId} className="ui-card arn-race" data-state={state}>
                    <div className="arn-race-head">
                      <div className="arn-grow">
                        <h3 className="arn-race-name">{cleanName(race.name, getTopicTitle(race.topic))}</h3>
                        <div className="arn-race-code">{tr("ROOM:")} {race.roomId}</div>
                      </div>
                      {isLive && <span className="arn-status" data-state="live"><span className="arn-live-dot" aria-hidden="true" />{tr("LIVE")}</span>}
                      {isSoon && <span className="arn-status" data-state="soon">{tr("SOON")}</span>}
                      {!isLive && !isSoon && <span className="arn-status">{tr("SCHEDULED")}</span>}
                    </div>

                    {startMs && (
                      <div className="arn-countdown">
                        <span className="arn-label">{isLive ? tr('In progress') : tr('Starts in')}</span>
                        <span className="arn-countdown-val">{isLive ? tr('🚀 Now') : fmtCountdown(diffMs)}</span>
                      </div>
                    )}

                    <div className="arn-facts">
                      <span>📚 <b>{race.topicTitle || getTopicTitle(race.topic)}</b></span>
                      <span>⏱️ <b>{race.timeLimit} {tr("min")}</b></span>
                      <span>👥 <b>{race.playerCount} {tr("joined")}</b></span>
                    </div>

                    <button
                      type="button"
                      className={`ui-btn ui-btn-block ${isLive || isSoon ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                      onClick={() => {
                        if (isLive) {
                          // Race is active — join and go directly to race room
                          api.post('/api/arena/join', { roomId: race.roomId })
                            .then(r => navigate(r.data.status === 'active' ? `/arena/race/${race.roomId}` : `/arena/waiting/${race.roomId}`))
                            .catch(() => navigate(`/arena/race/${race.roomId}`));
                        } else {
                          handleRejoinRoom(race.roomId);
                        }
                      }}
                    >
                      {isLive ? tr('🚀 Join Now — Live!') : isSoon ? tr('⚡ Join — Starting Soon') : tr('👀 Preview & Wait')}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Join | Create */}
        <div className="arn-two">
          <section className="ui-card arn-box">
            <h2 className="arn-h2 arn-h2--center">🎫 {tr("Join Arena")}</h2>
            <p className="arn-box-text">{tr("Enter the 6-character room code")}</p>
            <input
              type="text"
              className="arn-code-input"
              placeholder={tr("ABC123")}
              aria-label={tr("Room code")}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              onKeyDown={handleKeyPress}
              maxLength={6}
              disabled={loading}
            />
            {error && <div className="ui-alert ui-alert-error arn-alert" role="alert">❌ {error}</div>}
            {success && <div className="ui-alert ui-alert-success arn-alert" role="status">✅ {success}</div>}
            <button
              type="button"
              className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block"
              onClick={handleJoin}
              disabled={loading || !roomCode.trim()}
            >
              {loading ? tr('⏳ Joining Race...') : tr('🏁 Join Race')}
            </button>
          </section>

          <section className="ui-card arn-box">
            <h2 className="arn-h2 arn-h2--center">🏁 {tr("Create Arena")}</h2>
            <p className="arn-box-text">
              {tr("Host your own puzzle race! Choose a topic, set the time limit, and invite your friends.")}
            </p>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block arn-box-btn" onClick={() => navigate('/arena/create')}>
              {tr("🚀 Create New Race")}
            </button>
            <p className="arn-hint">{tr("👑 You'll be the host and can start the race when everyone joins")}</p>
          </section>
        </div>

        {/* Recently finished */}
        {recentRaces.length > 0 && (
          <section className="arn-section">
            <h2 className="arn-h2">🏆 {tr("Recently Finished Arena Races")}</h2>
            <div className="arn-recent-grid">
              {recentRaces.map(race => (
                <article key={race._id} className="arn-recent">
                  <div className="arn-recent-name">{cleanName(race.name, getTopicTitle(race.topic))}</div>
                  <div className="arn-facts">
                    <span>📚 <b>{getTopicTitle(race.topic)}</b></span>
                    <span>👥 <b>{race.playerCount} {tr("players")}</b></span>
                    <span>⏱️ <b>{race.timeLimit} {tr("min")}</b></span>
                  </div>
                  <div className="arn-recent-when">{tr("Finished")} {finishedAgo(race.finishedAt)}</div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
