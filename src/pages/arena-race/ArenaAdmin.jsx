import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../../css/arena-race.css';
import api from '../../api';
import DebugPanel from '../../components/DebugPanel';
import ConfirmDialog from '../../components/ConfirmDialog';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

const API = import.meta.env.VITE_API_URL || window.location.origin;

export default function ArenaAdmin() {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const [topics, setTopics] = useState([]);
  const [races, setRaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [raceSettings, setRaceSettings] = useState(null);
  const [cleanupStats, setCleanupStats] = useState(null);
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [formData, setFormData] = useState({
    raceName: '',
    topic: '',
    timeLimit: 10,
    puzzleCount: 5,
    pointsPerPuzzle: 10,
    timeBonus: 5,
    timeBonusThreshold: 30,
    startMode: 'manual',
    plannedStartTime: '',
    botCount: 0,
  });

  useEffect(() => {
    loadRaceSettings();
    fetchTopics();
    fetchRaces();
    fetchCleanupStats();
  }, []);

  const loadRaceSettings = () => {
    try {
      const saved = localStorage.getItem('raceSettings');
      if (saved) {
        const parsed = JSON.parse(saved);
        setRaceSettings(parsed);
        // Update form defaults with race settings
        setFormData(prev => ({
          ...prev,
          timeLimit: parsed.defaultDuration || 10,
          puzzleCount: Math.min(parsed.pointsPerPuzzle || 5, 100), // Use points as rough estimate for puzzle count
          pointsPerPuzzle: parsed.pointsPerPuzzle || 10,
          timeBonus: parsed.timeBonus || 0,
          timeBonusThreshold: parsed.timeBonusThreshold || 30,
        }));
      }
    } catch { /* keep defaults */ }
  };

  const fetchTopics = async () => {
    try {
      const response = await api.get(`/api/public/racer/topics`);
      setTopics(response.data || []);
    } catch { /* topic list stays empty */ }
  };

  const fetchRaces = async () => {
    try {
      const response = await api.get(`/api/admin/arena`);
      setRaces(response.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load races');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    return d.toLocaleString('en-IN', { 
      timeZone: 'Asia/Kolkata',
      month: 'short', 
      day: 'numeric', 
      hour: '2-digit', 
      minute: '2-digit' 
    }) + ' IST';
  };

  const createRace = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    try {
      // Convert plannedStartTime from IST (UTC+5:30) to UTC explicitly
      let plannedStartTimeUTC = formData.plannedStartTime;
      if (formData.plannedStartTime && formData.startMode === 'auto') {
        const [dp, tp] = formData.plannedStartTime.split('T');
        const [yr, mo, dy] = dp.split('-').map(Number);
        const [hr, mn] = tp.split(':').map(Number);
        plannedStartTimeUTC = new Date(Date.UTC(yr, mo - 1, dy, hr - 5, mn - 30)).toISOString();
      }
      const response = await api.post(`/api/admin/arena`, {
        ...formData,
        plannedStartTime: plannedStartTimeUTC,
        pointsPerPuzzle: raceSettings?.pointsPerPuzzle || 10,
        timeBonus: formData.timeBonus || raceSettings?.timeBonus || 0,
        timeBonusThreshold: formData.timeBonusThreshold || raceSettings?.timeBonusThreshold || 30
      });
      setSuccess(`Race created successfully! Room code: ${response.data.roomId}`);
      setFormData({
        raceName: '',
        topic: '',
        timeLimit: raceSettings?.defaultDuration || 10,
        puzzleCount: Math.min(raceSettings?.pointsPerPuzzle || 5, 100),
        pointsPerPuzzle: raceSettings?.pointsPerPuzzle || 10,
        timeBonus: raceSettings?.timeBonus || 0,
        timeBonusThreshold: raceSettings?.timeBonusThreshold || 30,
        startMode: 'manual',
        plannedStartTime: '',
        botCount: 0,
      });
      fetchRaces();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create race');
    }
  };

  const startRace = async (roomId) => {
    try {
      await api.post(`/api/admin/arena/start/${roomId}`, {});
      setSuccess('Race started successfully!');
      fetchRaces();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start race');
    }
  };

  const deleteRace = async (roomId) => {
    if (window.debugLog) window.debugLog('button', `Delete button clicked for arena race: ${roomId}`);
    const confirmed = await window.confirmDialog('Are you sure you want to delete this race?');
    if (!confirmed) {
      if (window.debugLog) window.debugLog('info', 'Delete cancelled by user');
      return;
    }

    try {
      if (window.debugLog) window.debugLog('api', `DELETE ${API}/api/admin/arena/delete/${roomId}`);
      await api.delete(`/api/admin/arena/delete/${roomId}`);
      if (window.debugLog) window.debugLog('success', 'Arena race deleted successfully');
      setSuccess('Race deleted successfully!');
      fetchRaces();
    } catch (err) {
      if (window.debugLog) window.debugLog('error', 'Delete failed', err.response?.data || err.message);
      setError(err.response?.data?.message || 'Failed to delete race');
    }
  };

  const fetchCleanupStats = async () => {
    try {
      const res = await api.get(`/api/admin/arena/cleanup/stats`);
      setCleanupStats(res.data);
    } catch {
      setError('Failed to load cleanup stats');
    }
  };

  const runCleanup = async () => {
    if (!window.confirm('This will permanently delete all Arena Race records older than 3 months. Continue?')) return;
    setCleanupRunning(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/api/admin/arena/cleanup/run`);
      if (res.data.deleted) {
        setSuccess(`Cleanup done! Deleted ${res.data.deleted.rooms} races, ${res.data.deleted.results} results (before ${new Date(res.data.cutoffDate).toDateString()})`);
      } else {
        setSuccess(res.data.message || 'Nothing to clean up');
      }
      fetchRaces();
      fetchCleanupStats();
    } catch (err) {
      setError(err.response?.data?.message || 'Cleanup failed');
    } finally {
      setCleanupRunning(false);
    }
  };

  const viewWaitingRoom = (roomId) => {
    navigate(`/admin/arena/waiting/${roomId}`);
  };

  const viewLiveLeaderboard = (roomId) => {
    navigate(`/admin/arena/live/${roomId}`);
  };

  // waiting → amber, active → green (live), finished → grey
  const statusState = (status) => status === 'waiting' ? 'soon' : status === 'active' ? 'live' : undefined;

  const deleteAllRaces = async () => {
    if (window.debugLog) window.debugLog('button', 'Delete All Arena Races button clicked');
    const confirmed = await window.confirmDialog(`Are you sure you want to delete ALL ${races.length} races? This action cannot be undone!`);
    if (!confirmed) {
      if (window.debugLog) window.debugLog('info', 'Delete all arena races cancelled by user');
      return;
    }
    if (window.debugLog) window.debugLog('api', `Deleting all ${races.length} arena races from ${API}`);
    try {
      setError('');
      setSuccess('');
      await Promise.all(races.map(race => api.delete(`/api/admin/arena/delete/${race.roomId}`)));
      if (window.debugLog) window.debugLog('success', `All ${races.length} arena races deleted`);
      setSuccess(`Successfully deleted ${races.length} races`);
      setRaces([]);
    } catch (err) {
      if (window.debugLog) window.debugLog('error', 'Delete all arena races error', err.response?.data || err.message);
      setError(err.response?.data?.message || 'Failed to delete races');
    }
  };

  const numField = (label, key, { min, max, fallback, hint, value }) => (
    <div className="ui-field">
      <label className="ui-label" htmlFor={`arn-${key}`}>{label}</label>
      <input
        id={`arn-${key}`}
        type="number"
        className="ui-input"
        min={min}
        max={max}
        value={value ?? formData[key]}
        onChange={(e) => setFormData({ ...formData, [key]: parseInt(e.target.value) || fallback })}
        required
      />
      {hint && <p className="ui-hint">{hint}</p>}
    </div>
  );

  if (loading) {
    return (
      <div className="ui-page arn-page arn-page--race">
        <div className="arn-wrap">
          <div className="ui-card arn-state">
            <div className="arn-spinner" aria-hidden="true" />
            <p className="arn-state-text">Loading race arena...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page arn-page arn-page--race">
      <div className="arn-wrap">
        <a href="/admin" className="ui-btn ui-btn-ghost ui-btn-sm arn-back">← Back to Admin</a>

        <header className="arn-head">
          <h1 className="arn-title">🏁 Race Arena Admin</h1>
          <p className="arn-sub">Create and manage race arenas for competitive chess puzzles</p>
        </header>

        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}
        {success && <div className="ui-alert ui-alert-success" role="status">{success}</div>}

        <section className="ui-card arn-form-card">
          <h2 className="arn-h2">➕ Create New Race</h2>

          {raceSettings && (
            <div className="arn-note">
              <strong className="arn-note-title">⚙️ Race Settings (Customizable per race):</strong>
              You can customize scoring settings for each race below, or use the global defaults from the Racer Management page.
            </div>
          )}

          <form className="arn-form" onSubmit={createRace}>
            <div className="arn-admin-form-grid">
              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-raceName">Race Name</label>
                <input id="arn-raceName" type="text" className="ui-input" placeholder="Enter race name (optional)"
                  value={formData.raceName} onChange={(e) => setFormData({ ...formData, raceName: e.target.value })} />
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-topicSel">Topic</label>
                <select id="arn-topicSel" className="ui-select" value={formData.topic}
                  onChange={(e) => setFormData({ ...formData, topic: e.target.value })} required>
                  <option value="">Select a topic</option>
                  {topics.map(topic => (
                    <option key={topic.id} value={topic.id}>{topic.title}</option>
                  ))}
                </select>
              </div>

              {numField('Time Limit (minutes)', 'timeLimit', { min: 1, max: 60, fallback: 10 })}
              {numField('Number of Puzzles', 'puzzleCount', { min: 1, max: 1000, fallback: 5 })}
              {numField('Points per Puzzle', 'pointsPerPuzzle', { min: 1, max: 100, fallback: 10,
                value: formData.pointsPerPuzzle || raceSettings?.pointsPerPuzzle || 10,
                hint: 'Base points awarded for each correct puzzle (1-100)' })}
              {numField('Time Bonus Points', 'timeBonus', { min: 0, max: 50, fallback: 0,
                value: formData.timeBonus || raceSettings?.timeBonus || 0,
                hint: 'Bonus points for solving quickly (0-50)' })}
              {numField('Time Bonus Threshold (seconds)', 'timeBonusThreshold', { min: 5, max: 300, fallback: 30,
                value: formData.timeBonusThreshold || raceSettings?.timeBonusThreshold || 30,
                hint: 'Time limit to earn bonus points (5-300 seconds)' })}

              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-startMode">Start Mode</label>
                <select id="arn-startMode" className="ui-select" value={formData.startMode}
                  onChange={(e) => setFormData({ ...formData, startMode: e.target.value })}>
                  <option value="manual">Manual Start</option>
                  <option value="auto">Automatic Start</option>
                </select>
                <p className="ui-hint">Auto start begins the race at the scheduled time</p>
              </div>

              {formData.startMode === 'auto' && (
                <div className="ui-field">
                  <label className="ui-label" htmlFor="arn-planned">Planned Start Time</label>
                  <input id="arn-planned" type="datetime-local" className="ui-input" value={formData.plannedStartTime}
                    onChange={(e) => setFormData({ ...formData, plannedStartTime: e.target.value })}
                    required={formData.startMode === 'auto'} />
                  <p className="ui-hint">Enter time in Indian Standard Time (IST). Race starts automatically at this time.</p>
                </div>
              )}

              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-bots">🤖 Filler players (0–10)</label>
                <input id="arn-bots" type="number" className="ui-input" min="0" max="10" value={formData.botCount}
                  onChange={(e) => setFormData({ ...formData, botCount: Math.min(10, Math.max(0, parseInt(e.target.value) || 0)) })} />
                <p className="ui-hint">Filler players automatically solve puzzles during the race. Only add if the race needs padding (0 = none).</p>
              </div>
            </div>

            <button type="submit" className="ui-btn ui-btn-primary ui-btn-lg arn-admin-create">🚀 Create Race</button>
          </form>
        </section>

        <section className="arn-section">
          <div className="arn-section-head arn-section-head--split">
            <h2 className="arn-h2">📋 Active Races ({races.length})</h2>
            <div className="arn-btn-row">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={fetchRaces}>🔄 Refresh</button>
              {races.length > 0 && (
                <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={deleteAllRaces}>🗑️ Delete All Races</button>
              )}
            </div>
          </div>

          {races.length === 0 ? (
            <div className="ui-card arn-state">
              <h3 className="arn-state-title">No races yet</h3>
              <p className="arn-state-text">Create your first race arena above to get started!</p>
            </div>
          ) : (
            <section className="ui-card arn-table-card">
              <div className="arn-table-scroll">
                <table className="arn-table arn-table--admin">
                  <thead>
                    <tr>
                      <th>Race Name</th>
                      <th>Time Limit</th>
                      <th>Start Mode</th>
                      <th>Scheduled Time</th>
                      <th>Players</th>
                      <th>Room ID</th>
                      <th>Waiting Room</th>
                      <th>Actions</th>
                      <th>Delete</th>
                    </tr>
                  </thead>
                  <tbody>
                    {races.map((race) => (
                      <tr key={race.roomId}>
                        <td>
                          <div className="arn-cell-name">{race.name || 'Unnamed Race'}</div>
                          <div className="arn-cell-sub">{getTopicTitle(race.topic)}</div>
                        </td>
                        <td className="arn-nowrap">{race.timeLimit} min</td>
                        <td><span className="arn-cell-mode" data-auto={race.startMode === 'auto' ? 'true' : 'false'}>{race.startMode || 'manual'}</span></td>
                        <td className="arn-nowrap">{race.plannedStartTime ? formatDate(race.plannedStartTime) : '—'}</td>
                        <td>
                          <div className="arn-cell-name">{race.players?.length || 0}</div>
                          <span className="arn-status" data-state={statusState(race.status)}>{race.status}</span>
                        </td>
                        <td className="arn-cell-code">{race.roomId}</td>
                        <td>
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => viewWaitingRoom(race.roomId)}>👀 View</button>
                        </td>
                        <td>
                          {race.status === 'waiting' && (
                            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => startRace(race.roomId)}
                              disabled={race.players && race.players.length === 0}>🚀 Start</button>
                          )}
                          {race.status === 'active' && (
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => viewLiveLeaderboard(race.roomId)}>📊 Live</button>
                          )}
                          {race.status === 'completed' && (
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => viewLiveLeaderboard(race.roomId)}>📊 Results</button>
                          )}
                        </td>
                        <td>
                          <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => deleteRace(race.roomId)}>🗑️ Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </section>

        {/* ── 3-Month Auto-Cleanup Panel ── */}
        <section className="ui-card arn-cleanup">
          <div className="arn-section-head arn-section-head--split">
            <div className="arn-min">
              <h2 className="arn-h2">🧹 Data Retention — 3-Month Rolling Window</h2>
              <p className="arn-cleanup-text">
                Arena Race records are kept for the current month + 2 previous months. Older <em>completed</em> races are deleted automatically every 24 hours.
              </p>
            </div>
            <div className="arn-btn-row">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={fetchCleanupStats}>🔍 Check Stats</button>
              <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={runCleanup} disabled={cleanupRunning}>
                {cleanupRunning ? 'Cleaning...' : '🗑️ Run Cleanup Now'}
              </button>
            </div>
          </div>

          {cleanupStats && (
            <>
              <div className="arn-stats">
                <div className="arn-stat arn-stat--big"><span className="arn-big-val">{cleanupStats.keptCount}</span><span className="arn-label">Races Kept</span></div>
                <div className="arn-stat arn-stat--big">
                  <span className="arn-big-val" data-low={cleanupStats.eligibleForDeletion > 0 ? 'true' : 'false'}>{cleanupStats.eligibleForDeletion}</span>
                  <span className="arn-label">Ready to Delete</span>
                </div>
                <div className="arn-stat arn-stat--big"><span className="arn-stat-val">{new Date(cleanupStats.cutoffDate).toDateString()}</span><span className="arn-label">Cutoff Date</span></div>
              </div>
              <div className="arn-month-chips">
                {cleanupStats.breakdown.map((m, i) => (
                  <span key={i} className="arn-status" data-state={m.willBeDeleted ? 'delete' : undefined}>
                    {m.month}: {m.count} {m.willBeDeleted ? '(will delete)' : '(kept)'}
                  </span>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      <ConfirmDialog />
    </div>
  );
}
