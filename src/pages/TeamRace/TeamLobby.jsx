import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../api';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import PlayerName from '../../components/PlayerName';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

function TeamLobby() {
  useTopicTitles(); // re-render once topic titles load
  const { raceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [race, setRace] = useState(null);
  const [teams, setTeams] = useState([]);
  const [userTeam, setUserTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [, setSocket] = useState(null);
  const [raceStarted, setRaceStarted] = useState(false);
  const teamsRef = useRef(teams);
  const userTeamRef = useRef(userTeam);
  const raceRef = useRef(race);
  const navigatedRef = useRef(false);
  const [liveLeaderboard, setLiveLeaderboard] = useState([]);
  const [playerLeaderboard, setPlayerLeaderboard] = useState([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [playersPage, setPlayersPage] = useState(0);
  const PLAYERS_PER_PAGE = 20;
  const [countdown, setCountdown] = useState(null);
  const [playerLbPage, setPlayerLbPage] = useState(0);
  // ===== TEAM RACE DEBUG LOGGING =====
  // 🔍 - User team checking and redirection logic
  // 🚀 - Component lifecycle and socket setup
  // 📡 - API calls and data fetching
  // ✅ - Successful operations
  // ❌ - Errors and failures
  // 🔄 - State changes and retries
  // 🏁 - Race start events
  // 👥 - Team and player operations
  // 📋 - Race status and data
  // 🐛 - Debug panel output

  useEffect(() => {
    
    if (!raceId || raceId === 'undefined') {
      navigate('/dashboard');
      return;
    }

    const API = import.meta.env.VITE_API_URL || window.location.origin;
    const token = localStorage.getItem('authToken');
    const newSocket = io(API, { auth: { token }, transports: ['websocket', 'polling'] });
    setSocket(newSocket);

    newSocket.on('connect', () => {
      // Join race-specific socket room to receive events
      newSocket.emit('joinTeamRace', { raceId });
    });


    fetchRaceDetails();
    fetchTeams();

    // Socket listeners
    newSocket.on('teamRaceStarted', (data) => {
      if (data.raceId === raceId) {
        setRaceStarted(true);
        // Update refs
        raceRef.current = { ...race, status: 'running', startTime: data.startTime };

        // Update race status
        const updatedRace = { ...race, status: 'running', startTime: data.startTime };
        setRace(updatedRace);

        // Fetch initial leaderboard
        fetchLobbyLeaderboard();

        // Compute whether user is in a team using latest teams ref or state
        const currentUserId = user?.id || user?._id;
        const latestTeams = teamsRef.current || teams;
        const myTeamFromTeams = latestTeams.find(team => (team.players || []).some(p => String((p.userId && (p.userId._id || p.userId.id)) || p.userId) === String(currentUserId)));

        // set the user team if found
        if (myTeamFromTeams && !userTeamRef.current) {
          setUserTeam(myTeamFromTeams);
          userTeamRef.current = myTeamFromTeams;
        }

        // Now redirect if user is in a team
        if ((myTeamFromTeams || userTeamRef.current) && !navigatedRef.current) {
          navigatedRef.current = true;
          navigate(`/team-race/${raceId}/race`);
        } else if (!navigatedRef.current) {
          // Try to fetch teams (in case the client doesn't have them yet) so the userTeam will be set if possible
          fetchTeams();
        }
      }
    });

    // Listen for race running event (when admin clicks "Begin Race" -> "Run Race")
    newSocket.on('teamRaceRunning', (data) => {
      if (data.raceId === raceId) {
        setRaceStarted(true);
        // Update refs
        raceRef.current = { ...race, status: 'running', startTime: data.startTime };

        // Update race status
        const updatedRace = { ...race, status: 'running', startTime: data.startTime };
        setRace(updatedRace);

        // Fetch initial leaderboard
        fetchLobbyLeaderboard();

        // Compute whether user is in a team using latest teams ref or state
        const currentUserId = user?.id || user?._id;
        const latestTeams = teamsRef.current || teams;
        const myTeamFromTeams = latestTeams.find(team => (team.players || []).some(p => String((p.userId && (p.userId._id || p.userId.id)) || p.userId) === String(currentUserId)));

        // set the user team if found
        if (myTeamFromTeams && !userTeamRef.current) {
          setUserTeam(myTeamFromTeams);
          userTeamRef.current = myTeamFromTeams;
        }

        // Now redirect if user is in a team
        if ((myTeamFromTeams || userTeamRef.current) && !navigatedRef.current) {
          navigatedRef.current = true;
          navigate(`/team-race/${raceId}/race`);
        } else if (!navigatedRef.current) {
          // Try to fetch teams (in case the client doesn't have them yet) so the userTeam will be set if possible
          fetchTeams();
        }
      }
    });

    newSocket.on('teamPlayerJoined', (data) => {
      if (data.teams) {
        setTeams(data.teams || []);
        // update ref immediately
        teamsRef.current = data.teams || [];

        // Also check if the current user was added to a team and update userTeam
        const currentUserId = user?.id || user?._id;
        if (currentUserId) {
          const myTeam = data.teams.find(team => (team.players || []).some(p => String((p.userId && (p.userId._id || p.userId.id)) || p.userId) === String(currentUserId)));
          if (myTeam) {
            setUserTeam(myTeam);
            userTeamRef.current = myTeam;
            // If race is running, redirect
            if (race?.status === 'running' || raceRef.current?.status === 'running') {
              navigate(`/team-race/${raceId}/race`);
            }
          }
        }
      } else {
        // Fallback to API if teams not in event
        fetchTeams();
      }
    });

    // Listen for live leaderboard updates
    newSocket.on('teamLeaderboardUpdate', (data) => {
      if (data.raceId === raceId) {
        setLiveLeaderboard(data.leaderboard || []);
        setPlayerLeaderboard(data.playerLeaderboard || []);
        // Auto-show leaderboard when race starts
        if (data.leaderboard && data.leaderboard.length > 0 && race?.status === 'running') {
          setShowLeaderboard(true);
        }
      }
    });


    return () => {
      newSocket.disconnect();
    };
  }, [raceId, user]); // Add user as dependency

  // Keep refs updated whenever related state changes
  useEffect(() => { teamsRef.current = teams; }, [teams]);
  useEffect(() => { userTeamRef.current = userTeam; }, [userTeam]);
  useEffect(() => { raceRef.current = race; }, [race]);

  // Live countdown to scheduledStartTime
  useEffect(() => {
    if (!race || race.status !== 'waiting' || !race.scheduledStartTime) {
      setCountdown(null);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, new Date(race.scheduledStartTime).getTime() - Date.now());
      setCountdown(diff);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [race?.scheduledStartTime, race?.status]);

  // Check for redirect when race and teams are both loaded
  useEffect(() => {
    // When race is running and user is on a team, redirect (raceStarted flag not required)
    if (race && race.status === 'running' && user && userTeam) {
      checkUserTeamAndRedirect();
    }
  }, [race, user, raceStarted, userTeam]);


  const fetchTeams = async () => {
    try {
      const response = await api.get(`/api/team-race/${raceId}/teams`);
      const data = response.data;
      setTeams(data || []);
      teamsRef.current = data || [];

      // Find user's team using AuthContext user
      // Note: user object has 'id' field, not '_id'
      const currentUserId = user?.id || user?._id;
      
      if (currentUserId) {
        const myTeam = data.find(team => {
          const found = (team.players || []).some(p => {
            const playerUserId = p.userId?._id || p.userId?.id || p.userId;
            return String(playerUserId) === String(currentUserId);
          });
          return found;
        });
        setUserTeam(myTeam);
        userTeamRef.current = myTeam;

        // If race is currently running, redirect immediately
        if (myTeam && race?.status === 'running') {
          navigate(`/team-race/${raceId}/race`);
        }
      }
    } catch { /* keep what we have */ } finally {
      setLoading(false);
    }
  };

  const fetchRaceDetails = async () => {
    try {
      const response = await api.get(`/api/team-race/${raceId}`);
      setRace(response.data);
    } catch { /* stays null → "Unable to load race" */ }
  };

  const fetchLobbyLeaderboard = async () => {
    try {
      const response = await api.get(`/api/team-race/${raceId}/leaderboard`);
      const data = response.data;
      setLiveLeaderboard(data.leaderboard || []);
      setPlayerLeaderboard(data.playerLeaderboard || []);
      if (data.leaderboard && data.leaderboard.length > 0) {
        setShowLeaderboard(true);
      }
    } catch { /* the board shows once socket updates arrive */ }
  };

  const getUserId = () => {
    return user?.id || user?._id || null;
  };

  const getAllPlayers = () => {
    const allPlayers = [];
    teams.forEach(team => {
      (team.players || []).forEach(player => {
        allPlayers.push({
          ...player,
          teamName: team.teamName,
          teamId: team._id
        });
      });
    });
    return allPlayers.sort((a, b) => a.position - b.position);
  };

  const checkUserTeamAndRedirect = () => {

    if (!userTeam) {
      return;
    }

    if (race && race.status === 'running') {
      navigate(`/team-race/${raceId}/race`);
    }
  };

  const stateCard = (body) => (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap tmr-wrap--narrow">
        <div className="ui-card tmr-state">{body}</div>
      </div>
    </div>
  );

  if (loading) {
    return stateCard(<><div className="tmr-spinner" aria-hidden="true" /><p>{tr("Loading lobby...")}</p></>);
  }

  if (!race) {
    return stateCard(<>
      <h2 className="tmr-state-title">{tr("Unable to load race")}</h2>
      <button type="button" onClick={() => navigate('/team-race')} className="ui-btn ui-btn-secondary">{tr("← Back to Races")}</button>
    </>);
  }

  if (!userTeam) {
    // Send the player to team selection so they can join (even during a running race)
    return stateCard(<>
      <div className="tmr-state-icon" aria-hidden="true">👥</div>
      <h2 className="tmr-state-title">{tr("You haven't joined a team yet")}</h2>
      <p>
        {race.status === 'running'
          ? tr('The race is already running — you can still join a team and start playing!')
          : tr('Please select a team first')}
      </p>
      <div className="tmr-btn-row tmr-btn-row--center">
        <button type="button" onClick={() => navigate(`/team-race/${raceId}/teams`)} className="ui-btn ui-btn-primary">
          {race.status === 'running' ? tr('➕ Join a Team Now') : tr('← Select Team')}
        </button>
        <button type="button" onClick={() => navigate('/team-race')} className="ui-btn ui-btn-ghost">
          {tr("← Back to Races")}
        </button>
      </div>
    </>);
  }

  // Team colour = the team's place in the list (1–4, repeating)
  const teamNo = (teamId) => {
    const i = teams.findIndex(t => String(t._id) === String(teamId));
    return i < 0 ? undefined : (i % 4) + 1;
  };
  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`);
  const pad = (n) => String(n).padStart(2, '0');
  const myPosition = (userTeam.players || []).find(p => getUserId() && p.userId._id === getUserId())?.position || '?';

  const allPlayers = getAllPlayers();
  const totalPages = Math.max(1, Math.ceil(allPlayers.length / PLAYERS_PER_PAGE));
  const safePage = Math.min(playersPage, totalPages - 1);
  const pagePlayers = allPlayers.slice(safePage * PLAYERS_PER_PAGE, safePage * PLAYERS_PER_PAGE + PLAYERS_PER_PAGE);

  const PL_PER_PAGE = 10;
  const plTotal = Math.max(1, Math.ceil(playerLeaderboard.length / PL_PER_PAGE));
  const safePlPage = Math.min(playerLbPage, plTotal - 1);
  const pageLb = playerLeaderboard.slice(safePlPage * PL_PER_PAGE, safePlPage * PL_PER_PAGE + PL_PER_PAGE);
  const myId = String(user?.id || user?._id);
  const myRankIdx = playerLeaderboard.findIndex(p => String(p.userId) === myId);
  const myOnPage = pageLb.some(p => String(p.userId) === myId);
  const myPlayer = myRankIdx >= 0 ? playerLeaderboard[myRankIdx] : null;

  const banner = race.status === 'waiting'
    ? (countdown !== null && countdown > 0
      ? { tone: 'accent', text: <>{tr("🕐 Race starts in")} <span className="tmr-countdown">{pad(Math.floor(countdown / 3600000))}:{pad(Math.floor((countdown % 3600000) / 60000))}:{pad(Math.floor((countdown % 60000) / 1000))}</span></> }
      : countdown === 0
        ? { tone: 'success', text: tr("⚡ Starting now...") }
        : { tone: 'muted', text: tr("⏳ Waiting for admin to start the race...") })
    : race.status === 'running'
      ? { tone: 'success', text: tr("🏃 Race is running! Redirecting to puzzles...") }
      : { tone: 'accent', text: tr("🏃 Race is about to begin!") };

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap">
        <header className="tmr-head-row">
          <div className="tmr-head">
            <h1 className="tmr-title">🏁 {race.raceName} {tr("- Lobby")}</h1>
            <div className="tmr-facts-row">
              <span className="tmr-chip">📚 {getTopicTitle(race.topic)}</span>
              <span className="tmr-chip">⏱️ {Math.floor(race.duration / 60)} {tr("min")}</span>
              <span className="tmr-chip">⭐ {race.pointsPerPuzzle} {tr("pts/puzzle")}</span>
            </div>
          </div>
          {liveLeaderboard.length > 0 && (
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" aria-pressed={showLeaderboard}
              onClick={() => setShowLeaderboard(!showLeaderboard)}>
              {showLeaderboard ? tr('📊 Hide Leaderboard') : tr('📊 Show Leaderboard')}
            </button>
          )}
        </header>

        <div className="tmr-banner" data-tone={banner.tone} role="status">{banner.text}</div>

        {showLeaderboard && (liveLeaderboard.length > 0 || playerLeaderboard.length > 0) && (
          <div className="tmr-lb-two">
            <section className="ui-card tmr-table-card">
              <h3 className="tmr-card-title">{tr("🏆 Team Standings")}</h3>
              <div className="tmr-table-scroll">
                <table className="tmr-table">
                  <thead>
                    <tr><th>#</th><th>{tr("Team")}</th><th className="tmr-num">{tr("Score")}</th><th className="tmr-num">{tr("Players")}</th><th>{tr("Status")}</th></tr>
                  </thead>
                  <tbody>
                    {[...liveLeaderboard].sort((a, b) => b.totalScore - a.totalScore).map((team, index) => (
                      <tr key={team.teamId} data-me={String(team.teamId) === String(userTeam?._id) ? 'true' : undefined}>
                        <td className="tmr-rank">{medal(index)}</td>
                        <td><span className="tmr-team-tag" data-team={teamNo(team.teamId)}>{team.teamName}</span></td>
                        <td className="tmr-num tmr-score">{team.totalScore}</td>
                        <td className="tmr-num">{team.activePlayers}/{team.totalPlayers}</td>
                        <td><span className="tmr-status" data-state={team.status === 'racing' || team.status === 'active' ? 'live' : undefined}>{team.status}</span></td>
                      </tr>
                    ))}
                    {liveLeaderboard.length === 0 && (
                      <tr><td colSpan="5" className="tmr-empty-cell">{tr("Race hasn't started yet")}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="ui-card tmr-table-card">
              <h3 className="tmr-card-title">🎯 {tr("Top Players")}{playerLeaderboard.length > 0 ? ` (${playerLeaderboard.length})` : ''}</h3>
              <div className="tmr-table-scroll">
                <table className="tmr-table">
                  <thead><tr><th>#</th><th>{tr("Player")}</th><th className="tmr-num">{tr("Score")}</th></tr></thead>
                  <tbody>
                    {pageLb.map((player, i) => (
                      <tr key={player.userId} data-me={String(player.userId) === myId ? 'true' : undefined}>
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
                    {playerLeaderboard.length === 0 && (
                      <tr><td colSpan="3" className="tmr-empty-cell">{tr("No player data yet")}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {plTotal > 1 && (
                <div className="tmr-pager">
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setPlayerLbPage(p => Math.max(0, p - 1))} disabled={safePlPage === 0}>{tr("‹ Prev")}</button>
                  <span className="tmr-pager-info">{safePlPage + 1} / {plTotal}</span>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setPlayerLbPage(p => Math.min(plTotal - 1, p + 1))} disabled={safePlPage === plTotal - 1}>{tr("Next ›")}</button>
                </div>
              )}
            </section>
          </div>
        )}

        <div className="tmr-lobby">
          {/* Teams overview */}
          <section className="tmr-section">
            <h2 className="tmr-h2">{tr("📊 Teams Overview")}</h2>
            <div className="tmr-team-list">
              {teams.map((team, i) => {
                const mine = team._id === userTeam._id;
                const players = team.players || [];
                return (
                  <div key={team._id} className="tmr-team-sum" data-team={(i % 4) + 1} data-mine={mine ? 'true' : undefined}>
                    <div className="tmr-team-head">
                      <h3 className="tmr-team-name"><span className="tmr-team-dot" aria-hidden="true" />{team.teamName}</h3>
                      {mine
                        ? <span className="tmr-you">{tr("Your Team")}</span>
                        : <span className="tmr-count"><b>{players.length}</b>/{team.maxPlayers}</span>}
                    </div>
                    {mine && <span className="tmr-count">👥 <b>{players.length}</b>/{team.maxPlayers} {tr("Players")}</span>}
                    <div className="tmr-mini-players">
                      {players.slice(0, 3).map(player => (
                        <span key={player.userId._id} className="tmr-mini-player">
                          <PlayerName displayName={player.userId.displayName} username={player.userId.username} userId={player.userId._id} />
                        </span>
                      ))}
                      {players.length > 3 && <span className="tmr-member-more">+{players.length - 3} {tr("more")}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* All participants */}
          <section className="ui-card tmr-table-card">
            <div className="tmr-card-head">
              <h2 className="tmr-card-title">👥 {tr("All Participants")} ({allPlayers.length})</h2>
              {totalPages > 1 && <span className="tmr-pager-info">{tr("Page")} {safePage + 1} / {totalPages}</span>}
            </div>
            <div className="tmr-table-scroll">
              <table className="tmr-table">
                <thead><tr><th>#</th><th>{tr("Player")}</th><th>{tr("Team")}</th></tr></thead>
                <tbody>
                  {pagePlayers.map((player) => (
                    <tr key={`${player.teamId}-${player.userId._id}`} data-me={String(player.userId._id) === myId ? 'true' : undefined}>
                      <td className="tmr-rank">#{player.position}</td>
                      <td className="tmr-cell-name"><PlayerName displayName={player.userId.displayName} username={player.userId.username} userId={player.userId._id} /></td>
                      <td><span className="tmr-team-tag" data-team={teamNo(player.teamId)}>{player.teamName}</span></td>
                    </tr>
                  ))}
                  {pagePlayers.length === 0 && (
                    <tr><td colSpan="3" className="tmr-empty-cell">{tr("No participants yet")}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="tmr-pager">
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setPlayersPage(p => Math.max(0, p - 1))} disabled={safePage === 0}>{tr("← Prev")}</button>
                <div className="tmr-dots">
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button key={i} type="button" className="tmr-dot" aria-current={i === safePage ? 'page' : undefined}
                      aria-label={tr("Page") + ' ' + (i + 1)} onClick={() => setPlayersPage(i)} />
                  ))}
                </div>
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setPlayersPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePage === totalPages - 1}>{tr("Next →")}</button>
              </div>
            )}
          </section>
        </div>

        <div className="tmr-info-two">
          <section className="ui-card tmr-info-card">
            <h3 className="tmr-card-title">{tr("📋 Race Information")}</h3>
            <dl className="tmr-facts">
              <div className="tmr-fact"><dt>{tr("Topic:")}</dt><dd>{getTopicTitle(race.topic)}</dd></div>
              <div className="tmr-fact"><dt>{tr("Duration:")}</dt><dd>{Math.floor(race.duration / 60)} {tr("minutes")}</dd></div>
              <div className="tmr-fact"><dt>{tr("Points per Puzzle:")}</dt><dd>{race.pointsPerPuzzle}</dd></div>
            </dl>
          </section>
          <section className="ui-card tmr-info-card">
            <h3 className="tmr-card-title">{tr("🎯 How It Works")}</h3>
            <ul className="tmr-rules">
              <li>{tr("Each team competes simultaneously")}</li>
              <li>{tr("Players at the same position get the same puzzles")}</li>
              <li>{tr("Your position:")} <strong>#{myPosition}</strong></li>
              <li>{tr("Team score = Sum of all player scores")}</li>
              <li>{tr("Get ready when the admin starts the race!")}</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

export default TeamLobby;
