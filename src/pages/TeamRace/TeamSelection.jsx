import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import socket from '../../socket';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../api';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import PlayerName from '../../components/PlayerName';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

function TeamSelection() {
  useTopicTitles(); // re-render once topic titles load
  const { raceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [race, setRace] = useState(null);
  const [teams, setTeams] = useState([]);
  const [userTeam, setUserTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    
    if (!raceId || raceId === 'undefined') {
      navigate('/dashboard');
      return;
    }

    fetchRaceDetails();
    fetchTeams();

    // Join race room for real-time updates
    socket.emit('joinTeamRace', { raceId });

    // Listen for race starting
    socket.on('teamRaceRunning', (data) => {
      if (data.raceId === raceId) {
        
        // Only redirect if user is already in a team
        const currentUserId = user?.id || user?._id;
        if (currentUserId && teams.length > 0) {
          const myTeam = teams.find(team => 
            team.players.some(p => {
              const playerId = p.userId?._id || p.userId?.id || p.userId;
              return String(playerId) === String(currentUserId);
            })
          );
          
          if (myTeam) {
            navigate(`/team-race/${raceId}/race`);
          } else {
            // Race started but user not in a team yet - update race state so they can still join
            fetchRaceDetails();
          }
        } else {
          fetchRaceDetails();
        }
      }
    });

    // Listen for player joined - update teams directly from event
    socket.on('teamPlayerJoined', (data) => {
      if (data.teams) {
        setTeams(data.teams);
      } else {
        // Fallback to API if teams not in event
        fetchTeams();
      }
    });

    // Listen for new team created - add to teams list
    socket.on('teamCreated', (data) => {
      if (data.team) {
        setTeams(prevTeams => {
          // Check if team already exists
          const exists = prevTeams.find(t => t._id === data.team._id);
          if (!exists) {
            return [...prevTeams, data.team];
          }
          return prevTeams;
        });
      }
    });

    return () => {
      socket.off('teamRaceRunning');
      socket.off('teamPlayerJoined');
      socket.off('teamCreated');
    };
  }, [raceId, user]);

  const fetchRaceDetails = async () => {
    if (!raceId || raceId === 'undefined') {
      return;
    }
    
    try {
      const response = await api.get(`/api/team-race/${raceId}`);
      setRace(response.data);
    } catch { /* stays null → "Race not found" */ }
  };

  const fetchTeams = async () => {
    if (!raceId || raceId === 'undefined') {
      return;
    }
    
    try {
      const response = await api.get(`/api/team-race/${raceId}/teams`);
      const data = response.data;
      if (Array.isArray(data)) {
        setTeams(data);
        
        // Check if user is already in a team
        // Note: user object has 'id' field, not '_id'
        const currentUserId = user?.id || user?._id;
        if (currentUserId) {
          const myTeam = data.find(team => {
            return team.players.some(p => {
              const playerId = p.userId?._id || p.userId?.id || p.userId;
              return String(playerId) === String(currentUserId);
            });
          });
          setUserTeam(myTeam);
        }
      } else {
        setTeams([]);
      }
    } catch {
      setTeams([]);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinTeam = async (teamId) => {
    if (joining) return;
    setJoining(true);

    try {
      const response = await api.post(`/api/team-race/${raceId}/join-team`, { teamId });
      const data = response.data;
      if (race?.status === 'running') {
        // Race already running - go straight to puzzle page
        navigate(`/team-race/${raceId}/race`);
      } else {
        alert(tr("Successfully joined team! You are at position #{position}", { position: data.position }));
        navigate(`/team-race/${raceId}/lobby`);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to join team');
    } finally {
      setJoining(false);
    }
  };

  const stateCard = (body) => (
    <div className="ui-page tmr-page">
      <div className="tmr-wrap">
        <div className="ui-card tmr-state">{body}</div>
      </div>
    </div>
  );

  if (loading) {
    return stateCard(<><div className="tmr-spinner" aria-hidden="true" /><p>{tr("Loading teams...")}</p></>);
  }

  if (!race) {
    return stateCard(<>
      <div className="tmr-state-icon" aria-hidden="true">🏁</div>
      <p>{tr("Race not found")}</p>
      <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/team-race')}>{tr("← Back to Races")}</button>
    </>);
  }

  const minPlayers = teams.length > 1 ? Math.min(...teams.map(t => t.players.length)) : 0;

  return (
    <div className="ui-page tmr-page">
      <div className="tmr-wrap">
        <header className="tmr-head-row">
          <div className="tmr-head">
            <h1 className="tmr-title">🏁 {race.raceName}</h1>
            <div className="tmr-facts-row">
              <span className="tmr-chip">📚 {getTopicTitle(race.topic)}</span>
              <span className="tmr-chip">⏱️ {Math.floor(race.duration / 60)} {tr("min")}</span>
              <span className="tmr-chip">⭐ {race.pointsPerPuzzle} {tr("pts/puzzle")}</span>
            </div>
          </div>
          <div className="tmr-btn-row">
            <button type="button" onClick={() => navigate('/team-race')} className="ui-btn ui-btn-ghost ui-btn-sm">
              {tr("← Back to Races")}
            </button>
            {userTeam && (
              <button type="button" onClick={() => navigate(`/team-race/${raceId}/lobby`)} className="ui-btn ui-btn-primary ui-btn-sm">
                {tr("🚪 Go to Lobby")}
              </button>
            )}
          </div>
        </header>

        {race.status === 'running' && !userTeam && (
          <div className="ui-alert ui-alert-warning" role="status">{tr("🏃 Race is live! Join a team now to start solving puzzles.")}</div>
        )}
        {userTeam && (
          <div className="ui-alert ui-alert-success" role="status">
            {tr("✅ You are already in")} <strong>{userTeam.teamName}</strong> {tr("team!")}
          </div>
        )}

        <section className="tmr-section">
          <div className="tmr-head">
            <h2 className="tmr-h2">{tr("Choose Your Team")}</h2>
            <p className="tmr-hint">{tr("Select a team to join the race. Players compete together to achieve the highest team score!")}</p>
          </div>

          {teams.length === 0 ? (
            <div className="ui-card tmr-state">
              <p>{tr("No teams available yet. Please wait for the admin to create teams.")}</p>
            </div>
          ) : (
            <div className="tmr-team-grid">
              {teams.map((team, i) => {
                const isFull = team.players.length >= team.maxPlayers;
                const isUserInThisTeam = !!userTeam && userTeam._id === team._id;
                const isTooUnbalanced = teams.length > 1 && !isUserInThisTeam && team.players.length >= minPlayers + 2;
                const cannotJoin = isFull || race.status === 'finished' || (userTeam && !isUserInThisTeam) || isTooUnbalanced;
                const members = [...team.players].sort((a, b) => a.position - b.position);

                return (
                  <div key={team._id} className="ui-card tmr-team" data-team={(i % 4) + 1}
                    data-mine={isUserInThisTeam ? 'true' : undefined}
                    data-dim={(isFull || isTooUnbalanced) && !isUserInThisTeam ? 'true' : undefined}>
                    <div className="tmr-team-head">
                      <h3 className="tmr-team-name"><span className="tmr-team-dot" aria-hidden="true" />{team.teamName}</h3>
                      <span className="tmr-count"><b>{team.players.length}</b> / {team.maxPlayers}</span>
                    </div>

                    {isTooUnbalanced && (
                      <div className="tmr-warn">{tr("⚖️ Team too large — please join a smaller team")}</div>
                    )}

                    {members.length === 0 ? (
                      <div className="tmr-no-members">{tr("Be the first to join!")}</div>
                    ) : (
                      <ul className="tmr-members">
                        {members.slice(0, 5).map(player => (
                          <li key={player.userId._id} className="tmr-member">
                            <span className="tmr-member-pos">#{player.position}</span>
                            <span className="tmr-member-name">
                              <PlayerName displayName={player.userId.displayName} username={player.userId.username} userId={player.userId._id} />
                            </span>
                          </li>
                        ))}
                        {members.length > 5 && (
                          <li className="tmr-member-more">+{members.length - 5} {tr("more")}</li>
                        )}
                      </ul>
                    )}

                    <button type="button" onClick={() => handleJoinTeam(team._id)}
                      className={`ui-btn ui-btn-block ${isUserInThisTeam || cannotJoin ? 'ui-btn-secondary' : 'ui-btn-primary'}`}
                      disabled={cannotJoin || joining}>
                      {isUserInThisTeam ? tr('✅ You are in this team')
                        : isFull ? tr('✓ Team Full')
                        : isTooUnbalanced ? tr('⚖️ Join a smaller team')
                        : joining ? tr('Joining...')
                        : tr('➕ Join Team')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default TeamSelection;
