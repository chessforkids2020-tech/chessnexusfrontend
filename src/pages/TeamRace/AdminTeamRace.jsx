import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import api from '../../api';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import '../../css/team-race.css';

function AdminTeamRace() {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const [races, setRaces] = useState([]);
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [, setSocket] = useState(null);
  const [liveLeaderboards, setLiveLeaderboards] = useState({});
  const [activeRaceId, setActiveRaceId] = useState(null);
  const [showLiveLeaderboard, setShowLiveLeaderboard] = useState(false);
  const [newRace, setNewRace] = useState({
    raceName: '',
    duration: 600, // 10 minutes default
    topic: '',
    pointsPerPuzzle: 10,
    puzzlesPerPosition: 500, // Same puzzle count for all positions
    scheduledStartTime: '',
    botCount: 0
  });

  useEffect(() => {
    fetchRaces();
    fetchTopics();
    initializeSocket();
  }, []);

  const initializeSocket = () => {
    const API = import.meta.env.VITE_API_URL || window.location.origin;
    // JWT token sent via socket auth for authentication
    const token = localStorage.getItem('authToken');
    const newSocket = io(API, { 
      auth: { token },
      transports: ['websocket', 'polling'] 
    });

    newSocket.on('connect', async () => {
      // Verify server-side auth before joining the admin monitoring room
      // (axios: the body is res.data — the old fetch-style res.ok / res.json()
      // never matched, so the admin room was never joined)
      try {
        const res = await api.get(`/api/auth/me`);
        const me = res.data?.user || res.data;
        if (me?.role === 'admin') {
          newSocket.emit('joinAdminTeamRaces');
        }
      } catch { /* no live updates; the list still works */ }
    });

    // Listen for live leaderboard updates
    newSocket.on('teamLeaderboardUpdate', (data) => {
      setLiveLeaderboards(prev => ({
        ...prev,
        [data.raceId]: data.leaderboard
      }));
    });

    // Listen for race status updates
    newSocket.on('teamRaceStatusUpdate', (data) => {
      setRaces(prev => prev.map(race =>
        race._id === data.raceId ? { ...race, status: data.status, startTime: data.startTime } : race
      ));
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  };

  const fetchRaces = async () => {
    try {
      const res = await api.get(`/api/admin/team-race`);
      setRaces(res.data);
    } catch { /* empty list */ } finally {
      setLoading(false);
    }
  };

  const fetchTopics = async () => {
    try {
      const res = await api.get(`/api/public/racer/topics`);
      setTopics(res.data);
    } catch { /* "No topics found" */ }
  };

  const fetchLiveLeaderboard = async (raceId) => {
    try {
      const res = await api.get(`/api/admin/team-race/${raceId}/leaderboard`);
      setLiveLeaderboards(prev => ({
        ...prev,
        [raceId]: res.data.leaderboard
      }));
    } catch { /* socket updates fill it in */ }
  };

  const handleCreateRace = async (e) => {
    e.preventDefault();
    try {
      const raceData = {
        ...newRace
      };

      // Always treat scheduledStartTime input as IST (UTC+5:30), explicitly convert to UTC
      // regardless of the browser's local timezone setting.
      if (raceData.scheduledStartTime) {
        const [dp, tp] = raceData.scheduledStartTime.split('T');
        const [yr, mo, dy] = dp.split('-').map(Number);
        const [hr, mn] = tp.split(':').map(Number);
        raceData.scheduledStartTime = new Date(Date.UTC(yr, mo - 1, dy, hr - 5, mn - 30)).toISOString();
      }

      const res = await api.post(`/api/admin/team-race`, raceData);

      const race = res.data;
      setRaces([race, ...races]);
      setShowCreateModal(false);
      setNewRace({ 
        raceName: '', 
        duration: 600, 
        topic: '', 
        pointsPerPuzzle: 10, 
        puzzlesPerPosition: 500,
        scheduledStartTime: '',
        botCount: 0
      });
      alert('Race created successfully!');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleDeleteRace = async (raceId) => {
    if (!confirm('Are you sure you want to delete this race?')) return;

    try {
      await api.delete(`/api/admin/team-race/${raceId}`);
      setRaces(races.filter(r => r._id !== raceId));
      alert('Race deleted successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };



  const STATUS = {
    created: { state: undefined, label: 'Created' },
    waiting: { state: 'soon', label: 'Waiting' },
    running: { state: 'live', label: 'Running' },
    finished: { state: undefined, label: 'Finished' },
  };
  const statusChip = (status) => {
    const b = STATUS[status] || STATUS.created;
    return (
      <span className="tmr-status" data-state={b.state}>
        {b.state === 'live' && <span className="tmr-live-dot" aria-hidden="true" />}{b.label}
      </span>
    );
  };

  const deleteAll = async () => {
    if (!window.confirm(`Are you sure you want to delete ALL ${races.length} team races? This action cannot be undone!`)) return;
    try {
      await Promise.all(races.map(race => api.delete(`/api/admin/team-race/${race._id}`)));
      alert(`Successfully deleted ${races.length} team races`);
      setRaces([]);
    } catch {
      alert('Failed to delete races. Please check the console for details.');
    }
  };

  const setNum = (key, fallback) => (e) => setNewRace({ ...newRace, [key]: parseInt(e.target.value) || fallback });

  if (loading) {
    return (
      <div className="ui-page tmr-page tmr-page--bare">
        <div className="tmr-wrap">
          <div className="ui-card tmr-state"><div className="tmr-spinner" aria-hidden="true" /><p>Loading...</p></div>
        </div>
      </div>
    );
  }

  const live = activeRaceId ? liveLeaderboards[activeRaceId] : null;

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap">
        <button type="button" onClick={() => navigate('/admin')} className="ui-btn ui-btn-ghost ui-btn-sm tmr-back">← Back to Admin</button>

        <header className="tmr-head-row">
          <div className="tmr-head">
            <h1 className="tmr-title">🏁 Team Race Management</h1>
            <p className="tmr-sub">Create team races and manage their teams.</p>
          </div>
          <div className="tmr-btn-row">
            <button type="button" onClick={() => setShowCreateModal(true)} className="ui-btn ui-btn-primary">➕ Create New Race</button>
            {races.length > 0 && (
              <button type="button" onClick={deleteAll} className="ui-btn ui-btn-danger">🗑️ Delete All Races</button>
            )}
          </div>
        </header>

        {races.length === 0 ? (
          <div className="ui-card tmr-state">
            <div className="tmr-state-icon" aria-hidden="true">🏁</div>
            <p>No team races created yet. Click "Create New Race" to get started!</p>
          </div>
        ) : (
          <div className="tmr-admin-list">
            {races.map(race => (
              <div key={race._id} className="ui-card tmr-admin-race">
                <div className="tmr-admin-race-head">
                  <h3 className="tmr-race-name">{race.raceName}</h3>
                  {statusChip(race.status)}
                </div>
                <dl className="tmr-facts">
                  <div className="tmr-fact"><dt>Topic</dt><dd>{getTopicTitle(race.topic)}</dd></div>
                  <div className="tmr-fact"><dt>Duration</dt><dd>{Math.floor(race.duration / 60)} minutes</dd></div>
                  <div className="tmr-fact"><dt>Points</dt><dd>{race.pointsPerPuzzle} per puzzle</dd></div>
                  <div className="tmr-fact"><dt>Puzzles</dt><dd>{
                    race.positionPuzzleCounts && Object.keys(race.positionPuzzleCounts).length > 0
                      ? Object.entries(race.positionPuzzleCounts).map(([pos, count]) => `Pos ${pos}: ${count}`).join(', ')
                      : `${race.puzzlesPerPosition} per position`
                  }</dd></div>
                  <div className="tmr-fact"><dt>Created</dt><dd>{new Date(race.createdAt).toLocaleDateString()}</dd></div>
                  {race.scheduledStartTime && (
                    <div className="tmr-fact"><dt>Scheduled (IST)</dt><dd>{new Date(race.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</dd></div>
                  )}
                  {liveLeaderboards[race._id] && (
                    <div className="tmr-fact"><dt>Live Teams</dt><dd>{liveLeaderboards[race._id].length}</dd></div>
                  )}
                </dl>
                <div className="tmr-btn-row tmr-admin-actions">
                  <button type="button" onClick={() => navigate(`/admin/team-race/${race._id}`)} className="ui-btn ui-btn-primary ui-btn-sm">⚙️ Manage</button>
                  {race.status === 'running' && (
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm"
                      onClick={async () => { setActiveRaceId(race._id); setShowLiveLeaderboard(true); await fetchLiveLeaderboard(race._id); }}>
                      📊 Live View
                    </button>
                  )}
                  <button type="button" onClick={() => handleDeleteRace(race._id)} className="ui-btn ui-btn-danger ui-btn-sm" disabled={race.status === 'running'}>🗑️ Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreateModal && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowCreateModal(false)}>
          <div className="ui-card tmr-modal" role="dialog" aria-modal="true" aria-labelledby="tmr-create-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-create-title" className="tmr-h2">Create New Team Race</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label="Close" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>
            <form className="tmr-form" onSubmit={handleCreateRace}>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-name">Race Name *</label>
                <input id="tmr-name" type="text" className="ui-input" value={newRace.raceName} required placeholder="e.g., Friday Night Blitz"
                  onChange={e => setNewRace({ ...newRace, raceName: e.target.value })} />
              </div>
              <div className="tmr-form-row">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tmr-dur">Duration (seconds) *</label>
                  <input id="tmr-dur" type="number" className="ui-input" value={newRace.duration} required min="60" placeholder="600" onChange={setNum('duration', 600)} />
                  <p className="ui-hint">{Math.floor(newRace.duration / 60)} minutes</p>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tmr-pts">Points Per Puzzle *</label>
                  <input id="tmr-pts" type="number" className="ui-input" value={newRace.pointsPerPuzzle} required min="1" placeholder="10" onChange={setNum('pointsPerPuzzle', 10)} />
                </div>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-topic">Topic *</label>
                <select id="tmr-topic" className="ui-select" value={newRace.topic} required disabled={topics.length === 0}
                  onChange={e => setNewRace({ ...newRace, topic: e.target.value })}>
                  <option value="">{topics.length === 0 ? 'No topics found' : 'Select Topic'}</option>
                  {topics.map(topic => (
                    <option key={topic.id} value={topic.id}>{topic.icon} {topic.title} ({topic.puzzles} puzzles)</option>
                  ))}
                </select>
                {topics.length === 0 && <p className="ui-hint tmr-hint-danger">No topics are available. Please contact admin.</p>}
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-ppp">Puzzles per Position *</label>
                <input id="tmr-ppp" type="number" className="ui-input" value={newRace.puzzlesPerPosition} required min="1" max="10000" placeholder="500" onChange={setNum('puzzlesPerPosition', 500)} />
                <p className="ui-hint">All positions will receive the same number of unique puzzles (e.g., 500 puzzles per position)</p>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-when">Scheduled Start Time — IST (Optional)</label>
                <input id="tmr-when" type="datetime-local" className="ui-input" value={newRace.scheduledStartTime}
                  onChange={e => setNewRace({ ...newRace, scheduledStartTime: e.target.value })} />
                <p className="ui-hint">Enter time in Indian Standard Time (IST). The race will start automatically at this time.</p>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-bots">🤖 Filler players (0–10)</label>
                <input id="tmr-bots" type="number" className="ui-input" value={newRace.botCount} min="0" max="10" placeholder="0"
                  onChange={e => setNewRace({ ...newRace, botCount: Math.min(10, Math.max(0, parseInt(e.target.value) || 0)) })} />
                <p className="ui-hint">Filler players automatically solve puzzles during the race. Only add them if no real players are in that position.</p>
              </div>
              <div className="tmr-btn-row tmr-modal-actions">
                <button type="button" onClick={() => setShowCreateModal(false)} className="ui-btn ui-btn-ghost">Cancel</button>
                <button type="submit" className="ui-btn ui-btn-primary">Create Race</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLiveLeaderboard && activeRaceId && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowLiveLeaderboard(false)}>
          <div className="ui-card tmr-modal tmr-modal--wide" role="dialog" aria-modal="true" aria-labelledby="tmr-live-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-live-title" className="tmr-h2">🏆 Live Team Race Leaderboard</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label="Close" onClick={() => setShowLiveLeaderboard(false)}>✕</button>
            </div>
            {live ? (
              <div className="tmr-table-scroll">
                <table className="tmr-table">
                  <thead><tr><th>Rank</th><th>Team</th><th className="tmr-num">Score</th><th className="tmr-num">Players</th><th>Status</th></tr></thead>
                  <tbody>
                    {[...live].sort((a, b) => b.totalScore - a.totalScore).map((team, index) => (
                      <tr key={team.teamId}>
                        <td className="tmr-rank">{index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`}</td>
                        <td className="tmr-cell-name">{team.teamName}</td>
                        <td className="tmr-num tmr-score">{team.totalScore}</td>
                        <td className="tmr-num">{team.activePlayers}/{team.totalPlayers}</td>
                        <td><span className="tmr-status" data-state={team.status === 'running' ? 'live' : undefined}>{team.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="tmr-hint">No live data available yet. Leaderboard will appear once teams start playing.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminTeamRace;
