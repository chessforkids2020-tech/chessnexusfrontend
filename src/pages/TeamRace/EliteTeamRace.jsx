import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

const EliteTeamRace = () => {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const [races, setRaces] = useState([]);
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRace, setNewRace] = useState({
    raceName: '',
    duration: 600,
    topic: '',
    pointsPerPuzzle: 10,
    puzzlesPerPosition: 500,
    scheduledStartTime: '',
    botCount: 0
  });

  useEffect(() => {
    fetchRaces();
    fetchTopics();
  }, []);

  const fetchRaces = async () => {
    try {
      const response = await api.get('/api/admin/team-race');
      // Backend returns a plain array
      const data = response.data;
      setRaces(Array.isArray(data) ? data : (data.races || []));
    } catch (err) {
      console.error('Failed to fetch races:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTopics = async () => {
    try {
      const response = await api.get('/api/arena/topics');
      setTopics(response.data.topics || response.data || []);
    } catch (err) {
      console.error('Failed to fetch topics:', err);
    }
  };

  const handleCreateRace = async (e) => {
    e.preventDefault();
    if (!newRace.topic) {
      alert(tr('Please select a topic'));
      return;
    }
    try {
      const payload = { ...newRace };
      if (!payload.scheduledStartTime) delete payload.scheduledStartTime;
      await api.post('/api/admin/team-race', payload);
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
      fetchRaces();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create race');
    }
  };

  const handleDeleteRace = async (raceId) => {
    if (!window.confirm(tr('Are you sure you want to delete this race?'))) return;
    try {
      await api.delete(`/api/admin/team-race/${raceId}`);
      setRaces(prev => prev.filter(r => r._id !== raceId));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete race');
    }
  };

  const STATE = { waiting: 'soon', running: 'live' };
  const setNum = (key, fallback) => (e) => setNewRace({ ...newRace, [key]: parseInt(e.target.value) || fallback });

  if (loading) {
    return (
      <div className="ui-page tmr-page tmr-page--bare">
        <div className="tmr-wrap"><div className="ui-card tmr-state"><div className="tmr-spinner" aria-hidden="true" /><p>{tr("Loading…")}</p></div></div>
      </div>
    );
  }

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap">
        <button type="button" onClick={() => navigate('/team-race')} className="ui-btn ui-btn-ghost ui-btn-sm tmr-back">{tr("← Back")}</button>

        <header className="tmr-head-row">
          <div className="tmr-head">
            <h1 className="tmr-title">{tr("💎 Elite Team Races")}</h1>
            <p className="tmr-sub">{tr("Create and manage team race events for your community")}</p>
          </div>
          <button type="button" onClick={() => setShowCreateModal(true)} className="ui-btn ui-btn-primary">{tr("➕ Create Race")}</button>
        </header>

        {races.length === 0 ? (
          <div className="ui-card tmr-state">
            <div className="tmr-state-icon" aria-hidden="true">🏁</div>
            <p>{tr("No races yet. Click")} <strong>{tr("Create Race")}</strong> {tr("to get started.")}</p>
          </div>
        ) : (
          <div className="tmr-admin-list">
            {races.map(race => (
              <div key={race._id} className="ui-card tmr-admin-race">
                <div className="tmr-admin-race-head">
                  <h3 className="tmr-race-name">{race.raceName}</h3>
                  <span className="tmr-status" data-state={STATE[race.status]}>
                    {race.status === 'running' && <span className="tmr-live-dot" aria-hidden="true" />}{race.status}
                  </span>
                </div>
                <dl className="tmr-facts">
                  <div className="tmr-fact"><dt>{tr("Topic:")}</dt><dd>{getTopicTitle(race.topic)}</dd></div>
                  <div className="tmr-fact"><dt>{tr("Duration:")}</dt><dd>{Math.floor(race.duration / 60)} {tr("min")}</dd></div>
                  <div className="tmr-fact"><dt>{tr("Points:")}</dt><dd>{race.pointsPerPuzzle}{tr("/puzzle")}</dd></div>
                  <div className="tmr-fact"><dt>{tr("Puzzles:")}</dt><dd>
                    {race.positionPuzzleCounts && Object.keys(race.positionPuzzleCounts).length > 0
                      ? Object.entries(race.positionPuzzleCounts).map(([p, c]) => tr("Pos {p}: {c}", { p: p, c: c })).join(', ')
                      : tr("{puzzlesPerPosition} per position", { puzzlesPerPosition: race.puzzlesPerPosition })}
                  </dd></div>
                  <div className="tmr-fact"><dt>{tr("Created:")}</dt><dd>{new Date(race.createdAt).toLocaleDateString()}</dd></div>
                  {race.scheduledStartTime && (
                    <div className="tmr-fact"><dt>{tr("Scheduled:")}</dt><dd>{new Date(race.scheduledStartTime).toLocaleString()}</dd></div>
                  )}
                </dl>
                <div className="tmr-btn-row tmr-admin-actions">
                  <button type="button" onClick={() => navigate(`/elite/team-race/${race._id}`)} className="ui-btn ui-btn-primary ui-btn-sm">{tr("⚙️ Manage Teams")}</button>
                  <button type="button" onClick={() => handleDeleteRace(race._id)} className="ui-btn ui-btn-danger ui-btn-sm" disabled={race.status === 'running'}>{tr("🗑️ Delete")}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreateModal && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowCreateModal(false)}>
          <div className="ui-card tmr-modal" role="dialog" aria-modal="true" aria-labelledby="tmr-ecreate-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-ecreate-title" className="tmr-h2">{tr("✨ Create Team Race")}</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label={tr("Cancel")} onClick={() => setShowCreateModal(false)}>✕</button>
            </div>
            <form className="tmr-form" onSubmit={handleCreateRace}>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-ename">{tr("Race Name *")}</label>
                <input id="tmr-ename" type="text" className="ui-input" required placeholder={tr("e.g., Friday Night Blitz")}
                  value={newRace.raceName} onChange={e => setNewRace({ ...newRace, raceName: e.target.value })} />
              </div>
              <div className="tmr-form-row">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tmr-edur">{tr("Duration (seconds) *")}</label>
                  <input id="tmr-edur" type="number" className="ui-input" required min="60" placeholder="600" value={newRace.duration} onChange={setNum('duration', 600)} />
                  <p className="ui-hint">{Math.floor(newRace.duration / 60)} {tr("minutes")}</p>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tmr-epts">{tr("Points Per Puzzle *")}</label>
                  <input id="tmr-epts" type="number" className="ui-input" required min="1" placeholder="10" value={newRace.pointsPerPuzzle} onChange={setNum('pointsPerPuzzle', 10)} />
                </div>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-etopic">{tr("Topic *")}</label>
                <select id="tmr-etopic" className="ui-select" required disabled={topics.length === 0}
                  value={newRace.topic} onChange={e => setNewRace({ ...newRace, topic: e.target.value })}>
                  <option value="">{topics.length === 0 ? tr('No topics found') : tr('Select Topic')}</option>
                  {topics.map(t => (
                    <option key={t.id} value={t.id}>{t.icon} {t.title} ({t.puzzleCount} {tr("puzzles)")}</option>
                  ))}
                </select>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-eppp">{tr("Puzzles per Position *")}</label>
                <input id="tmr-eppp" type="number" className="ui-input" required min="1" max="10000" placeholder="500"
                  value={newRace.puzzlesPerPosition} onChange={setNum('puzzlesPerPosition', 500)} />
                <p className="ui-hint">{tr("Each position gets this many unique puzzles")}</p>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-ewhen">{tr("Scheduled Start Time (Optional)")}</label>
                <input id="tmr-ewhen" type="datetime-local" className="ui-input" value={newRace.scheduledStartTime}
                  onChange={e => setNewRace({ ...newRace, scheduledStartTime: e.target.value })} />
                <p className="ui-hint">{tr("Race auto-starts at this time (your local time)")}</p>
              </div>
              <div className="tmr-btn-row tmr-modal-actions">
                <button type="button" onClick={() => setShowCreateModal(false)} className="ui-btn ui-btn-ghost">{tr("Cancel")}</button>
                <button type="submit" className="ui-btn ui-btn-primary">{tr("Create Race")}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default EliteTeamRace;
