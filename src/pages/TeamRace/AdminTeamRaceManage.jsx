import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import '../../css/team-race.css';

function AdminTeamRaceManage() {
  useTopicTitles(); // re-render once topic titles load
  const { raceId } = useParams();
  const navigate = useNavigate();
  const [race, setRace] = useState(null);
  const [teams, setTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [newTeam, setNewTeam] = useState({ teamName: '', maxPlayers: 10 });
  const [assignData, setAssignData] = useState({ userId: '', position: 1 });
  const [bulkAssignData, setBulkAssignData] = useState([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const timerRef = useRef(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [serverNowMs, setServerNowMs] = useState(Date.now());

  useEffect(() => {
    if (!raceId) {
      navigate('/admin');
      return;
    }

    fetchRaceDetails();
    fetchTeams();
    fetchUsers();

    // Join race room for live updates and request authoritative time
    socket.emit('joinTeamRace', { raceId });
    socket.emit('requestTimeSync', { raceId });

    const onTeamRaceTime = (data) => {
      if (!data) return;
      if (data.raceId && String(data.raceId) !== String(raceId)) return;
      const serverTime = data.serverTime ? new Date(data.serverTime).getTime() : Date.now();
      const offset = serverTime - Date.now();
      setServerOffsetMs(offset);
      setServerNowMs(Date.now() + offset);
      if (data.startTime || data.status) {
        setRace(prev => ({ ...(prev || {}), startTime: data.startTime || prev?.startTime, status: data.status || prev?.status }));
      }
    };
    socket.on('teamRaceTime', onTeamRaceTime);

    // Listen for player joins - update teams directly from event
    socket.on('teamPlayerJoined', (data) => {
      if (data.teams) {
        setTeams(data.teams);
      } else {
        // Fallback to API if teams not in event
        fetchTeams();
      }
    });

    return () => {
      socket.off('teamPlayerJoined');
      socket.off('teamRaceTime', onTeamRaceTime);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [raceId]); // Only depend on raceId to avoid infinite loop

  // Timer countdown effect
  useEffect(() => {
    if (race && race.status === 'running' && race.startTime) {
      // Calculate initial time left
      const now = new Date();
      const raceStartTime = new Date(race.startTime);
      const elapsedSeconds = Math.floor((now - raceStartTime) / 1000);
      const remainingTime = Math.max(0, race.duration - elapsedSeconds);
      setTimeLeft(remainingTime);

      // Start countdown
      if (remainingTime > 0) {
        timerRef.current = setInterval(() => {
          setTimeLeft(prev => {
            if (prev <= 1) {
              clearInterval(timerRef.current);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      }
    } else {
      setTimeLeft(0);
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [race]);

  const fetchRaceDetails = async () => {
    try {
      const response = await api.get(`/api/team-race/${raceId}`);
      setRace(response.data);
    } catch { /* "Race not found" */ } finally {
      setLoading(false);
    }
  };

  const fetchTeams = async () => {
    try {
      const response = await api.get(`/api/admin/team-race/${raceId}/teams`);
      const data = response.data;
      
      // Handle different possible response structures
      let teamsArray;
      if (Array.isArray(data)) {
        teamsArray = data;
      } else if (data && Array.isArray(data.teams)) {
        teamsArray = data.teams;
      } else if (data && typeof data === 'object') {
        teamsArray = [];
      } else {
        teamsArray = [];
      }
      
      // Ensure all teams have players array
      const teamsWithPlayers = teamsArray.map(team => ({
        ...team,
        players: team.players || []
      }));
      setTeams(teamsWithPlayers);
    } catch {
      setTeams([]);
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await api.get('/api/admin/users');
      const data = response.data;
      setUsers((data || []).filter(u => u.role === 'user'));
    } catch { /* the user pickers stay empty */ }
  };

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/admin/team-race/${raceId}/teams`, newTeam);
      setShowTeamModal(false);
      setNewTeam({ teamName: '', maxPlayers: 10 });
      // Refresh teams list from server
      await fetchTeams();
      alert('Team created successfully!');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleAssignUser = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/admin/team-race/${raceId}/assign`, {
        teamId: selectedTeam._id,
        userId: assignData.userId,
        position: parseInt(assignData.position)
      });
      await fetchTeams();
      setShowAssignModal(false);
      setAssignData({ userId: '', position: 1 });
      alert('User assigned successfully!');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleBulkAssignUsers = async (e) => {
    e.preventDefault();
    if (bulkAssignData.length === 0) {
      alert('Please add at least one user assignment');
      return;
    }

    try {
      // axios: the counts are in res.data (they were read off the response itself)
      const { data } = await api.post(`/api/admin/team-race/${raceId}/bulk-assign`, {
        teamId: selectedTeam._id,
        assignments: bulkAssignData
      });

      await fetchTeams();
      setShowBulkAssignModal(false);
      setBulkAssignData([]);

      const successMsg = `Bulk assignment completed!\n${data.successCount} users assigned successfully.`;
      const errorMsg = data.errorCount > 0 ? `\n${data.errorCount} assignments failed.` : '';
      alert(successMsg + errorMsg);
    } catch (err) {
      const data = err.response?.data || {};
      alert(data.message || 'Server error');
    }
  };

  const addBulkAssignment = () => {
    setBulkAssignData([...bulkAssignData, { userId: '', position: bulkAssignData.length + 1 }]);
  };

  const updateBulkAssignment = (index, field, value) => {
    const updated = [...bulkAssignData];
    updated[index][field] = field === 'position' ? parseInt(value) : value;
    setBulkAssignData(updated);
  };

  const removeBulkAssignment = (index) => {
    setBulkAssignData(bulkAssignData.filter((_, i) => i !== index));
  };

  const handleRemoveUser = async (teamId, userId) => {
    if (!confirm('Remove this user from the team?')) return;

    try {
      await api.delete(`/api/admin/team-race/${raceId}/teams/${teamId}/users/${userId}`);
      await fetchTeams();
      alert('User removed successfully');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleStartRace = async () => {
    if (!confirm('Start the race and open lobby for users?')) return;

    try {
      await api.post(`/api/admin/team-race/${raceId}/start`);
      await fetchRaceDetails();
      alert('Race started! Users can now join teams.');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleRunRace = async () => {
    if (!confirm('Begin the race? Timer will start for all participants.')) return;

    try {
      await api.post(`/api/admin/team-race/${raceId}/run`);
      await fetchRaceDetails();
      alert('Race is now running!');
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const handleFinishRace = async () => {
    if (!confirm('Finish the race and calculate results?')) return;

    try {
      await api.post(`/api/admin/team-race/${raceId}/finish`);
      await fetchRaceDetails();
      alert('Race finished! View results.');
      navigate(`/admin/team-race/${raceId}/results`);
    } catch (err) {
      alert(err.response?.data?.message || 'Server error');
    }
  };

  const openAssignModal = (team) => {
    if (!team || !team.players) return;
    setSelectedTeam(team);
    setShowAssignModal(true);
    
    // Calculate next available position
    const positions = team.players.map(p => p.position);
    const nextPosition = positions.length > 0 ? Math.max(...positions) + 1 : 1;
    setAssignData({ userId: '', position: nextPosition });
  };

  const openBulkAssignModal = (team) => {
    if (!team) return;
    setSelectedTeam(team);
    setShowBulkAssignModal(true);
    setBulkAssignData([]); // Start with empty bulk assignments
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatCountdown = (target) => {
    if (!target) return '';
    const t = new Date(target).getTime();
    const now = serverOffsetMs ? serverNowMs : Date.now();
    const diff = t - now;
    if (diff <= 0) return '00:00:00';
    const total = Math.floor(diff / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // keep serverNowMs ticking
  useEffect(() => {
    const t = setInterval(() => {
      if (serverOffsetMs) setServerNowMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => clearInterval(t);
  }, [serverOffsetMs]);

  const timerUrgency = () => {
    if (!race) return 'ok';
    const percentage = (timeLeft / race.duration) * 100;
    if (percentage > 50) return 'ok';
    if (percentage > 20) return 'warn';
    return 'low';
  };

  const stateCard = (body) => (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap"><div className="ui-card tmr-state">{body}</div></div>
    </div>
  );
  if (loading) return stateCard(<><div className="tmr-spinner" aria-hidden="true" /><p>Loading...</p></>);
  if (!race) return stateCard(<><p>Race not found</p><button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/admin/team-race')}>← Back</button></>);

  const freeUsers = users.filter(u => !teams.some(t => (t.players || []).some(p => p.userId._id === u._id)));
  const STATE = { waiting: 'soon', running: 'live' };

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap">
        <button type="button" onClick={() => navigate('/admin/team-race')} className="ui-btn ui-btn-ghost ui-btn-sm tmr-back">← Back</button>

        <header className="ui-card tmr-manage-head">
          <div className="tmr-head tmr-min">
            <h1 className="tmr-title">🏁 {race.raceName}</h1>
            <div className="tmr-facts-row">
              <span className="tmr-chip">📚 {getTopicTitle(race.topic)}</span>
              <span className="tmr-chip">⏱️ {Math.floor(race.duration / 60)} min</span>
              <span className="tmr-status" data-state={STATE[race.status]}>
                {race.status === 'running' && <span className="tmr-live-dot" aria-hidden="true" />}{race.status}
              </span>
              {race.scheduledStartTime && race.status === 'created' && (
                <span className="tmr-chip">📅 {new Date(race.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>
              )}
            </div>
          </div>
          {race.scheduledStartTime && race.status !== 'running' && race.status !== 'finished' && (
            <div className="tmr-timer tmr-timer--inline">
              <span className="tmr-label">Starts in</span>
              <span className="tmr-timer-val">{formatCountdown(race.scheduledStartTime)}</span>
            </div>
          )}
          {race.status === 'running' && (
            <div className="tmr-timer tmr-timer--inline" data-urgency={timeLeft <= 60 ? 'low' : timerUrgency()}>
              <span className="tmr-label">Time left</span>
              <span className="tmr-timer-val">⏱️ {formatTime(timeLeft)}</span>
            </div>
          )}
          <div className="tmr-btn-row tmr-manage-actions">
            {race.status === 'created' && <button type="button" onClick={handleStartRace} className="ui-btn ui-btn-primary">🚀 Start Race (Open Lobby)</button>}
            {race.status === 'waiting' && <button type="button" onClick={handleRunRace} className="ui-btn ui-btn-primary">▶️ Begin Race</button>}
            {race.status === 'running' && <button type="button" onClick={handleFinishRace} className="ui-btn ui-btn-danger">🏁 Finish Race</button>}
            {(race.status === 'finished' || race.status === 'running') && (
              <button type="button" onClick={() => navigate(`/admin/team-race/${raceId}/results`)} className="ui-btn ui-btn-secondary">📊 View Results</button>
            )}
          </div>
        </header>

        <section className="tmr-section">
          <div className="tmr-section-head">
            <h2 className="tmr-h2">Teams</h2>
            <button type="button" onClick={() => setShowTeamModal(true)} className="ui-btn ui-btn-primary ui-btn-sm">➕ Add Team</button>
          </div>

          {teams.length === 0 ? (
            <div className="ui-card tmr-state"><p>No teams created yet. Click "Add Team" to start.</p></div>
          ) : (
            <div className="tmr-team-grid">
              {teams.map((team, i) => team ? (
                <div key={team._id} className="ui-card tmr-team" data-team={(i % 4) + 1}>
                  <div className="tmr-team-head">
                    <h3 className="tmr-team-name"><span className="tmr-team-dot" aria-hidden="true" />{team.teamName}</h3>
                    <span className="tmr-count"><b>{(team.players || []).length}</b>/{team.maxPlayers} players</span>
                  </div>
                  {(team.players || []).length === 0 ? (
                    <div className="tmr-no-members">No players yet</div>
                  ) : (
                    <ul className="tmr-members">
                      {[...team.players].sort((a, b) => a.position - b.position).map(player => (
                        <li key={player.userId._id} className="tmr-member">
                          <span className="tmr-member-pos">#{player.position}</span>
                          <span className="tmr-member-name">{player.userId.displayName || player.userId.username}</span>
                          <button type="button" className="tmr-x" aria-label={`Remove ${player.userId.displayName || player.userId.username}`}
                            onClick={() => handleRemoveUser(team._id, player.userId._id)} disabled={race.status === 'finished'}>✕</button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="tmr-btn-row tmr-admin-actions">
                    <button type="button" onClick={() => openAssignModal(team)} className="ui-btn ui-btn-secondary ui-btn-sm"
                      disabled={(team.players || []).length >= team.maxPlayers || race.status === 'finished'}>➕ Assign User</button>
                    <button type="button" onClick={() => openBulkAssignModal(team)} className="ui-btn ui-btn-ghost ui-btn-sm"
                      disabled={(team.players || []).length >= team.maxPlayers || race.status === 'finished'}>📋 Bulk Assign</button>
                  </div>
                </div>
              ) : null)}
            </div>
          )}
        </section>
      </div>

      {showTeamModal && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowTeamModal(false)}>
          <div className="ui-card tmr-modal" role="dialog" aria-modal="true" aria-labelledby="tmr-team-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-team-title" className="tmr-h2">Create New Team</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label="Close" onClick={() => setShowTeamModal(false)}>✕</button>
            </div>
            <form className="tmr-form" onSubmit={handleCreateTeam}>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-tname">Team Name *</label>
                <input id="tmr-tname" type="text" className="ui-input" value={newTeam.teamName} required placeholder="e.g., Blue Dragons"
                  onChange={e => setNewTeam({ ...newTeam, teamName: e.target.value })} />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-tmax">Max Players *</label>
                <input id="tmr-tmax" type="number" className="ui-input" value={newTeam.maxPlayers} required min="1" max="20"
                  onChange={e => setNewTeam({ ...newTeam, maxPlayers: parseInt(e.target.value) || 1 })} />
              </div>
              <div className="tmr-btn-row tmr-modal-actions">
                <button type="button" onClick={() => setShowTeamModal(false)} className="ui-btn ui-btn-ghost">Cancel</button>
                <button type="submit" className="ui-btn ui-btn-primary">Create Team</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAssignModal && selectedTeam && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowAssignModal(false)}>
          <div className="ui-card tmr-modal" role="dialog" aria-modal="true" aria-labelledby="tmr-assign-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-assign-title" className="tmr-h2">Assign User to {selectedTeam.teamName}</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label="Close" onClick={() => setShowAssignModal(false)}>✕</button>
            </div>
            <form className="tmr-form" onSubmit={handleAssignUser}>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-auser">Select User *</label>
                <select id="tmr-auser" className="ui-select" value={assignData.userId} required
                  onChange={e => setAssignData({ ...assignData, userId: e.target.value })}>
                  <option value="">Choose user...</option>
                  {freeUsers.map(user => <option key={user._id} value={user._id}>{user.displayName || user.username}</option>)}
                </select>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="tmr-apos">Position *</label>
                <input id="tmr-apos" type="number" className="ui-input" value={assignData.position} required min="1" max={selectedTeam.maxPlayers}
                  onChange={e => setAssignData({ ...assignData, position: parseInt(e.target.value) })} />
                <p className="ui-hint">Position determines puzzle set assignment</p>
              </div>
              <div className="tmr-btn-row tmr-modal-actions">
                <button type="button" onClick={() => setShowAssignModal(false)} className="ui-btn ui-btn-ghost">Cancel</button>
                <button type="submit" className="ui-btn ui-btn-primary">Assign User</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkAssignModal && selectedTeam && (
        <div className="tmr-modal-back" role="presentation" onClick={() => setShowBulkAssignModal(false)}>
          <div className="ui-card tmr-modal tmr-modal--wide" role="dialog" aria-modal="true" aria-labelledby="tmr-bulk-title" onClick={e => e.stopPropagation()}>
            <div className="tmr-modal-head">
              <h2 id="tmr-bulk-title" className="tmr-h2">Bulk Assign Users to {selectedTeam.teamName}</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-modal-x" aria-label="Close" onClick={() => setShowBulkAssignModal(false)}>✕</button>
            </div>
            <form className="tmr-form" onSubmit={handleBulkAssignUsers}>
              {bulkAssignData.length === 0 && <p className="tmr-hint">Press “Add User” to add the first assignment.</p>}
              <div className="tmr-bulk-rows">
                {bulkAssignData.map((assignment, index) => (
                  <div key={index} className="tmr-bulk-row">
                    <div className="ui-field">
                      <label className="ui-label" htmlFor={`tmr-bu-${index}`}>User {index + 1}</label>
                      <select id={`tmr-bu-${index}`} className="ui-select" value={assignment.userId} required
                        onChange={e => updateBulkAssignment(index, 'userId', e.target.value)}>
                        <option value="">Choose user...</option>
                        {freeUsers.map(user => <option key={user._id} value={user._id}>{user.displayName || user.username}</option>)}
                      </select>
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor={`tmr-bp-${index}`}>Position</label>
                      <input id={`tmr-bp-${index}`} type="number" className="ui-input" value={assignment.position} required min="1" max={selectedTeam.maxPlayers}
                        onChange={e => updateBulkAssignment(index, 'position', e.target.value)} />
                    </div>
                    <button type="button" onClick={() => removeBulkAssignment(index)} className="tmr-x tmr-x--row" aria-label={`Remove user ${index + 1}`}>✕</button>
                  </div>
                ))}
              </div>
              <button type="button" onClick={addBulkAssignment} className="ui-btn ui-btn-secondary ui-btn-sm tmr-back">➕ Add User</button>
              <div className="tmr-btn-row tmr-modal-actions">
                <button type="button" onClick={() => setShowBulkAssignModal(false)} className="ui-btn ui-btn-ghost">Cancel</button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={bulkAssignData.length === 0}>
                  Assign {bulkAssignData.length} User{bulkAssignData.length !== 1 ? 's' : ''}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminTeamRaceManage;
