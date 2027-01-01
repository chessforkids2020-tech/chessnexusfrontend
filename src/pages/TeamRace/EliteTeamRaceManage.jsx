import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import { useAuth } from '../../contexts/AuthContext';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

function EliteTeamRaceManage() {
  useTopicTitles(); // re-render once topic titles load
  const { raceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const currentUserId = user?.id || user?._id;

  const [race, setRace]               = useState(null);
  const [teams, setTeams]             = useState([]);
  const [users, setUsers]             = useState([]);
  const [loading, setLoading]         = useState(true);
  const [showTeamModal, setShowTeamModal]           = useState(false);
  const [showAssignModal, setShowAssignModal]         = useState(false);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [newTeam, setNewTeam]           = useState({ teamName: '', maxPlayers: 20 });
  const [assignData, setAssignData]     = useState({ userId: '', position: 1 });
  const [bulkAssignData, setBulkAssignData] = useState([]);
  const [timeLeft, setTimeLeft]         = useState(0);
  const timerRef = useRef(null);

  // ── Bootstrap ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!raceId) { navigate('/elite/team-race'); return; }
    fetchRaceDetails();
    fetchTeams();
    fetchUsers();

    socket.emit('joinTeamRace', { raceId });

    socket.on('teamPlayerJoined', (data) => {
      if (data.teams) setTeams(data.teams);
      else fetchTeams();
    });

    return () => {
      socket.off('teamPlayerJoined');
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [raceId]);

  // ── Countdown timer ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (race?.status === 'running' && race.startTime) {
      const elapsed = Math.floor((Date.now() - new Date(race.startTime)) / 1000);
      const remaining = Math.max(0, race.duration - elapsed);
      setTimeLeft(remaining);
      if (remaining > 0) {
        timerRef.current = setInterval(() => {
          setTimeLeft(p => { if (p <= 1) { clearInterval(timerRef.current); return 0; } return p - 1; });
        }, 1000);
      }
    } else {
      setTimeLeft(0);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [race]);

  // ── API helpers ───────────────────────────────────────────────────────────────
  const fetchRaceDetails = async () => {
    try {
      const res = await api.get(`/api/team-race/${raceId}`);
      setRace(res.data);
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  const fetchTeams = async () => {
    try {
      const res = await api.get(`/api/admin/team-race/${raceId}/teams`);
      const raw = Array.isArray(res.data) ? res.data : (res.data?.teams || []);
      setTeams(raw.map(t => ({ ...t, players: t.players || [] })));
    } catch { setTeams([]); }
  };

  const fetchUsers = async () => {
    try {
      const res = await api.get('/api/admin/users');
      setUsers((res.data || []).filter(u => u.role === 'user'));
    } catch { /* ignore */ }
  };

  // ── Handlers ──────────────────────────────────────────────────────────────────
  const handleCreateTeam = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/admin/team-race/${raceId}/teams`, newTeam);
      setShowTeamModal(false);
      setNewTeam({ teamName: '', maxPlayers: 20 });
      await fetchTeams();
      alert(tr('Team created!'));
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleAssignUser = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/admin/team-race/${raceId}/assign`, {
        teamId: selectedTeam._id,
        userId: assignData.userId,
        position: parseInt(assignData.position),
      });
      await fetchTeams();
      setShowAssignModal(false);
      setAssignData({ userId: '', position: 1 });
      alert(tr('User assigned!'));
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleBulkAssign = async (e) => {
    e.preventDefault();
    if (!bulkAssignData.length) { alert(tr('Add at least one assignment')); return; }
    try {
      const res = await api.post(`/api/admin/team-race/${raceId}/bulk-assign`, {
        teamId: selectedTeam._id,
        assignments: bulkAssignData,
      });
      await fetchTeams();
      setShowBulkAssignModal(false);
      setBulkAssignData([]);
      alert(tr("{v0} users assigned.", { v0: res.data?.successCount || 0 }));
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleRemoveUser = async (teamId, userId) => {
    if (!confirm(tr('Remove this user?'))) return;
    try {
      await api.delete(`/api/admin/team-race/${raceId}/teams/${teamId}/users/${userId}`);
      await fetchTeams();
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleStartRace = async () => {
    if (!confirm(tr('Open the lobby so users can join teams?'))) return;
    try {
      await api.post(`/api/admin/team-race/${raceId}/start`);
      await fetchRaceDetails();
      alert(tr('Lobby is open!'));
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleRunRace = async () => {
    if (!confirm(tr('Begin the race? Timer starts for everyone.'))) return;
    try {
      await api.post(`/api/admin/team-race/${raceId}/run`);
      await fetchRaceDetails();
      alert(tr('Race is running!'));
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const handleFinishRace = async () => {
    if (!confirm(tr('Finish the race?'))) return;
    try {
      await api.post(`/api/admin/team-race/${raceId}/finish`);
      await fetchRaceDetails();
      alert(tr('Race finished!'));
      navigate(`/elite/team-race/${raceId}/results`);
    } catch (err) { alert(err.response?.data?.message || tr('Server error')); }
  };

  const openAssignModal = (team) => {
    setSelectedTeam(team);
    const pos = team.players.length ? Math.max(...team.players.map(p => p.position)) + 1 : 1;
    setAssignData({ userId: '', position: pos });
    setShowAssignModal(true);
  };

  const openBulkModal = (team) => {
    setSelectedTeam(team);
    setBulkAssignData([]);
    setShowBulkAssignModal(true);
  };

  const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  // ── Render ────────────────────────────────────────────────────────────────────
  const stateCard = (body) => (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap"><div className="ui-card tmr-state">{body}</div></div>
    </div>
  );
  if (loading) return stateCard(<><div className="tmr-spinner" aria-hidden="true" /><p>{tr("Loading…")}</p></>);
  if (!race) return stateCard(<><p>{tr("Race not found.")}</p><button type="button" onClick={() => navigate('/elite/team-race')} className="ui-btn ui-btn-secondary">{tr("← Back to Races")}</button></>);

  // Only the creator can manage this race; admins bypass this check
  const creatorId = race.createdBy?._id || race.createdBy;
  if (user?.role === 'elite' && String(creatorId) !== String(currentUserId)) {
    return stateCard(<>
      <div className="tmr-state-icon" aria-hidden="true">🔒</div>
      <h2 className="tmr-state-title">{tr("Access Denied")}</h2>
      <p>{tr("You can only manage races")} <strong className="tmr-strong">{tr("you created")}</strong>.</p>
      <button type="button" onClick={() => navigate('/elite/team-race')} className="ui-btn ui-btn-secondary">{tr("← Back to Races")}</button>
    </>);
  }

  const timerPct = race.duration ? (timeLeft / race.duration) * 100 : 100;
  const urgency = timerPct > 50 ? 'ok' : timerPct > 20 ? 'warn' : 'low';
  const STATE = { waiting: 'soon', running: 'live' };
  const freeUsers = users.filter(u => !teams.some(t => t.players.some(p => (p.userId?._id || p.userId) === u._id)));
  const setBulk = (i, key, value) => { const upd = [...bulkAssignData]; upd[i] = { ...upd[i], [key]: value }; setBulkAssignData(upd); };

  const modal = (open, onClose, id, title, body, wide) => open && (
    <div className="tmr-modal-back" role="presentation" onClick={onClose}>
      <div className={`ui-card tmr-modal${wide ? ' tmr-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} onClick={e => e.stopPropagation()}>
        <div className="tmr-modal-head">
          <h2 id={id} className="tmr-h2">{title}</h2>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label={tr("Cancel")} onClick={onClose}>✕</button>
        </div>
        {body}
      </div>
    </div>
  );

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap">
        <button type="button" onClick={() => navigate('/elite/team-race')} className="ui-btn ui-btn-ghost ui-btn-sm tmr-back">{tr("← Back")}</button>

        <header className="ui-card tmr-manage-head">
          <div className="tmr-head tmr-min">
            <h1 className="tmr-title">💎 {race.raceName}</h1>
            <div className="tmr-facts-row">
              <span className="tmr-chip">🎯 {getTopicTitle(race.topic)}</span>
              <span className="tmr-chip">⏱ {Math.floor(race.duration / 60)} {tr("min")}</span>
              <span className="tmr-status" data-state={STATE[race.status]}>
                {race.status === 'running' && <span className="tmr-live-dot" aria-hidden="true" />}{race.status}
              </span>
              {race.scheduledStartTime && race.status !== 'running' && race.status !== 'finished' && (
                <span className="tmr-chip">📅 {new Date(race.scheduledStartTime).toLocaleString()}</span>
              )}
            </div>
          </div>
          {race.status === 'running' && (
            <div className="tmr-timer tmr-timer--inline" data-urgency={urgency}>
              <span className="tmr-label">{tr("Time Left")}</span>
              <span className="tmr-timer-val">⏱️ {formatTime(timeLeft)}</span>
            </div>
          )}
          <div className="tmr-btn-row tmr-manage-actions">
            {race.status === 'created' && <button type="button" onClick={handleStartRace} className="ui-btn ui-btn-primary">{tr("🚀 Open Lobby")}</button>}
            {race.status === 'waiting' && <button type="button" onClick={handleRunRace} className="ui-btn ui-btn-primary">{tr("▶️ Begin Race")}</button>}
            {race.status === 'running' && <button type="button" onClick={handleFinishRace} className="ui-btn ui-btn-danger">{tr("🏁 Finish Race")}</button>}
            {(race.status === 'finished' || race.status === 'running') && (
              <button type="button" onClick={() => navigate(`/elite/team-race/${raceId}/results`)} className="ui-btn ui-btn-secondary">{tr("📊 Results")}</button>
            )}
          </div>
        </header>

        <section className="tmr-section">
          <div className="tmr-section-head">
            <h2 className="tmr-h2">{tr("Teams (")}{teams.length})</h2>
            <button type="button" onClick={() => setShowTeamModal(true)} className="ui-btn ui-btn-primary ui-btn-sm" disabled={race.status === 'finished'}>{tr("➕ Add Team")}</button>
          </div>

          {teams.length === 0 ? (
            <div className="ui-card tmr-state"><p>{tr("No teams yet. Click")} <strong>{tr("Add Team")}</strong> {tr("to create one.")}</p></div>
          ) : (
            <div className="tmr-team-grid">
              {teams.map((team, i) => (
                <div key={team._id} className="ui-card tmr-team" data-team={(i % 4) + 1}>
                  <div className="tmr-team-head">
                    <h3 className="tmr-team-name"><span className="tmr-team-dot" aria-hidden="true" />{team.teamName}</h3>
                    <span className="tmr-count"><b>{team.players.length}</b>/{team.maxPlayers}</span>
                  </div>
                  {team.players.length === 0 ? (
                    <div className="tmr-no-members">{tr("No players yet")}</div>
                  ) : (
                    <ul className="tmr-members">
                      {team.players.slice().sort((a, b) => a.position - b.position).map(player => {
                        const name = player.userId?.displayName || player.userId?.username || '—';
                        return (
                          <li key={player.userId?._id || player.userId} className="tmr-member">
                            <span className="tmr-member-pos">#{player.position}</span>
                            <span className="tmr-member-name">{name}</span>
                            <button type="button" className="tmr-x" aria-label={`${tr("Remove this user?")} ${name}`}
                              onClick={() => handleRemoveUser(team._id, player.userId?._id || player.userId)} disabled={race.status === 'finished'}>✕</button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="tmr-btn-row tmr-admin-actions">
                    <button type="button" onClick={() => openAssignModal(team)} className="ui-btn ui-btn-secondary ui-btn-sm"
                      disabled={team.players.length >= team.maxPlayers || race.status === 'finished'}>{tr("➕ Assign")}</button>
                    <button type="button" onClick={() => openBulkModal(team)} className="ui-btn ui-btn-ghost ui-btn-sm"
                      disabled={team.players.length >= team.maxPlayers || race.status === 'finished'}>{tr("📋 Bulk")}</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {modal(showTeamModal, () => setShowTeamModal(false), 'tmr-eteam-title', tr("🏟️ Create Team"), (
        <form className="tmr-form" onSubmit={handleCreateTeam}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="tmr-etname">{tr("Team Name *")}</label>
            <input id="tmr-etname" type="text" className="ui-input" required placeholder={tr("e.g., Blue Dragons")}
              value={newTeam.teamName} onChange={e => setNewTeam({ ...newTeam, teamName: e.target.value })} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="tmr-etmax">{tr("Max Players")}</label>
            <input id="tmr-etmax" type="number" className="ui-input" min="1" max="20"
              value={newTeam.maxPlayers} onChange={e => setNewTeam({ ...newTeam, maxPlayers: parseInt(e.target.value) || 1 })} />
          </div>
          <div className="tmr-btn-row tmr-modal-actions">
            <button type="button" onClick={() => setShowTeamModal(false)} className="ui-btn ui-btn-ghost">{tr("Cancel")}</button>
            <button type="submit" className="ui-btn ui-btn-primary">{tr("Create")}</button>
          </div>
        </form>
      ))}

      {selectedTeam && modal(showAssignModal, () => setShowAssignModal(false), 'tmr-eassign-title', <>{tr("👤 Assign to")} {selectedTeam.teamName}</>, (
        <form className="tmr-form" onSubmit={handleAssignUser}>
          <div className="ui-field">
            <label className="ui-label" htmlFor="tmr-eauser">{tr("User *")}</label>
            <select id="tmr-eauser" className="ui-select" required value={assignData.userId}
              onChange={e => setAssignData({ ...assignData, userId: e.target.value })}>
              <option value="">{tr("Choose user…")}</option>
              {freeUsers.map(u => <option key={u._id} value={u._id}>{u.displayName || u.username}</option>)}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor="tmr-eapos">{tr("Position *")}</label>
            <input id="tmr-eapos" type="number" className="ui-input" required min="1" max={selectedTeam.maxPlayers}
              value={assignData.position} onChange={e => setAssignData({ ...assignData, position: parseInt(e.target.value) })} />
            <p className="ui-hint">{tr("Position determines which puzzle set this player gets")}</p>
          </div>
          <div className="tmr-btn-row tmr-modal-actions">
            <button type="button" onClick={() => setShowAssignModal(false)} className="ui-btn ui-btn-ghost">{tr("Cancel")}</button>
            <button type="submit" className="ui-btn ui-btn-primary">{tr("Assign")}</button>
          </div>
        </form>
      ))}

      {selectedTeam && modal(showBulkAssignModal, () => setShowBulkAssignModal(false), 'tmr-ebulk-title', <>{tr("📋 Bulk Assign to")} {selectedTeam.teamName}</>, (
        <form className="tmr-form" onSubmit={handleBulkAssign}>
          <div className="tmr-bulk-rows">
            {bulkAssignData.map((a, i) => (
              <div key={i} className="tmr-bulk-row">
                <div className="ui-field">
                  <label className="ui-label" htmlFor={`tmr-ebu-${i}`}>{tr("User")} {i + 1}</label>
                  <select id={`tmr-ebu-${i}`} className="ui-select" required value={a.userId} onChange={e => setBulk(i, 'userId', e.target.value)}>
                    <option value="">{tr("Choose…")}</option>
                    {freeUsers.map(u => <option key={u._id} value={u._id}>{u.displayName || u.username}</option>)}
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor={`tmr-ebp-${i}`}>{tr("Pos")}</label>
                  <input id={`tmr-ebp-${i}`} type="number" className="ui-input" required min="1" max={selectedTeam.maxPlayers}
                    value={a.position} onChange={e => setBulk(i, 'position', parseInt(e.target.value))} />
                </div>
                <button type="button" className="tmr-x tmr-x--row" aria-label={`${tr("User")} ${i + 1}: ✕`}
                  onClick={() => setBulkAssignData(bulkAssignData.filter((_, idx) => idx !== i))}>✕</button>
              </div>
            ))}
          </div>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm tmr-back"
            onClick={() => setBulkAssignData([...bulkAssignData, { userId: '', position: bulkAssignData.length + 1 }])}>
            {tr("➕ Add Row")}
          </button>
          <div className="tmr-btn-row tmr-modal-actions">
            <button type="button" onClick={() => setShowBulkAssignModal(false)} className="ui-btn ui-btn-ghost">{tr("Cancel")}</button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={!bulkAssignData.length}>
              {tr("Assign")} {bulkAssignData.length} {tr("User")}{bulkAssignData.length !== 1 ? 's' : ''}
            </button>
          </div>
        </form>
      ), true)}
    </div>
  );
}

export default EliteTeamRaceManage;

