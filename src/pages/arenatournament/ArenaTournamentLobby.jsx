import React, { useState, useEffect, useContext, useRef } from 'react';
import PlayerName from '../../components/PlayerName';
import { useParams, useNavigate } from 'react-router-dom';
import socket from '../../socket-jwt';
import api from '../../api';
import TournamentChat from '../../components/TournamentChat';
import { AuthContext } from '../../contexts/AuthContext';
import '../../css/arena.css';
import { t as tr } from '../../i18n/LanguageContext';

// Crown tiers: colour comes from css/arena.css ([data-tier]).
const CROWN_TIERS = {
  gold:     { emoji: '👑', label: tr('Gold Crown') },
  platinum: { emoji: '👑', label: tr('Platinum Crown') },
  gem:      { emoji: '💎', label: tr('Gem Crown') },
};

export default function ArenaTournamentLobby() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const user = auth?.user || null;

  const [tournament, setTournament] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [myParticipant, setMyParticipant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [timeUntilStart, setTimeUntilStart] = useState('');
  const [timeUntilEnd, setTimeUntilEnd] = useState('');
  const [isCreator, setIsCreator] = useState(false);
  const [starting, setStarting] = useState(false);
  const [joining, setJoining] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [earlyBirdToast, setEarlyBirdToast] = useState(false);
  const [carryBonusToast, setCarryBonusToast] = useState(0);
  const [carryExpiredToast, setCarryExpiredToast] = useState(false);
  const [participantPage, setParticipantPage] = useState(0);
  const PAGE_SIZE = 10;
  const [showTeamPicker, setShowTeamPicker] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [teamCounts, setTeamCounts] = useState({});
  // Phones / iPad portrait: chat opens as a bottom sheet from a floating button.
  const [chatOpen, setChatOpen] = useState(false);
  // Ref to always hold latest loadTournamentData — prevents stale-closure bug in socket handlers
  const loadTournamentDataRef = useRef(null);
  // Ref mirroring the latest tournament so the 1s countdown interval reads live
  // status/actualStartTime/endTime (not the value captured when the effect ran).
  const tournamentRef = useRef(null);
  useEffect(() => { tournamentRef.current = tournament; }, [tournament]);

  useEffect(() => {
    if (!socket.connected) {
      socket.connect();
    }

    loadTournamentData();
    socket.emit('joinArenaTournamentLobby', { tournamentId });

    // Rejoin tournament lobby on reconnection (socket.on('connect') fires on both initial connect and reconnect in Socket.IO v4)
    const handleReconnect = () => {
      socket.emit('joinArenaTournamentLobby', { tournamentId });
    };
    socket.on('connect', handleReconnect);

    socket.on('tournamentLobbyJoined', (data) => {
      setTournament(data.tournament);
      setParticipants(data.participants);
      setMyParticipant(data.myParticipant);
      setOnlineUserIds(data.onlineUserIds || []);
      const userId = user?.id || user?._id;
      setIsCreator(data.tournament.creatorId === userId);
      setLoading(false);
    });

    socket.on('participantJoined', () => { loadTournamentDataRef.current?.(); });
    socket.on('tournamentStarted', () => { navigate(`/arenatournament/live/${tournamentId}`); });
    socket.on('tournamentError', (data) => { setError(data.message); setLoading(false); });
    socket.on('tournamentOnlineStatus', (data) => { setOnlineUserIds(data.onlineUserIds || []); });
    socket.on('tournamentDeleted', (data) => {
      alert(data?.message || 'This tournament was deleted by an admin.');
      navigate('/arenatournament');
    });

    const interval = setInterval(() => {
      if (tournament?.scheduledStartTime) {
        const diff = new Date(tournament.scheduledStartTime).getTime() - Date.now();
        if (diff <= 0) {
          setTimeUntilStart('Starting soon...');
          if (tournament.status === 'scheduled' && isCreator && !starting) {
            handleStartTournament();
          }
        } else {
          const hours = Math.floor(diff / (1000 * 60 * 60));
          const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
          const seconds = Math.floor((diff % (1000 * 60)) / 1000);
          setTimeUntilStart(`${hours}h ${minutes}m ${seconds}s`);
        }
      }

      // "Ends in" countdown while the tournament is active. End = endTime if the
      // server has set it, otherwise (start + configured duration). Read from the
      // ref so live status/start/end are used, not the stale captured value.
      const liveT = tournamentRef.current;
      if (liveT?.status === 'active') {
        let endMs = liveT.endTime ? new Date(liveT.endTime).getTime() : null;
        if (!endMs) {
          const startBase = liveT.actualStartTime || liveT.scheduledStartTime;
          const dur = liveT.tournamentDuration;
          if (startBase && dur) {
            const durMs = ((dur.hours || 0) * 60 + (dur.minutes || 0)) * 60 * 1000;
            endMs = new Date(startBase).getTime() + durMs;
          }
        }
        if (endMs) {
          const eDiff = endMs - Date.now();
          if (eDiff <= 0) {
            setTimeUntilEnd('Ending soon...');
          } else {
            const h = Math.floor(eDiff / (1000 * 60 * 60));
            const m = Math.floor((eDiff % (1000 * 60 * 60)) / (1000 * 60));
            const s = Math.floor((eDiff % (1000 * 60)) / 1000);
            setTimeUntilEnd(`${h}h ${m}m ${s}s`);
          }
        } else {
          setTimeUntilEnd('');
        }
      }
    }, 1000);

    const statusCheckInterval = setInterval(() => { loadTournamentData(); }, 30000);

    return () => {
      socket.emit('leaveArenaTournamentLobby', { tournamentId });
      socket.off('tournamentLobbyJoined');
      socket.off('participantJoined');
      socket.off('tournamentStarted');
      socket.off('tournamentError');
      socket.off('tournamentOnlineStatus');
      socket.off('connect', handleReconnect);
      socket.off('tournamentDeleted');
      clearInterval(interval);
      clearInterval(statusCheckInterval);
    };
  }, [tournamentId, tournament?.scheduledStartTime]);

  const loadTournamentData = async () => {
    try {
      const response = await api.get(`/api/arenatournament/details/${tournamentId}`);
      if (response.status === 304 || !response.data || !response.data.tournament) {
        setLoading(false);
        return;
      }
      setTournament(response.data.tournament);
      setParticipants(response.data.participants || []);
      const userId = user?.id || user?._id;
      const myP = (response.data.participants || []).find(p => String(p.userId) === String(userId));
      setMyParticipant(myP);
      setIsCreator(response.data.tournament.creatorId === userId);

      const tournament = response.data.tournament;
      if (tournament.status === 'scheduled' && new Date(tournament.scheduledStartTime) < new Date()) {
        if (tournament.creatorId === userId) { handleStartTournament(); }
      }
      if (tournament.status === 'finished') {
        navigate(`/arenatournament/leaderboard/${tournamentId}`);
        setLoading(false);
        return;
      }
      if (tournament.endTime && new Date(tournament.endTime) < new Date()) {
        navigate(`/arenatournament/leaderboard/${tournamentId}`);
        setLoading(false);
        return;
      }
      setLoading(false);
      return response.data.tournament;
    } catch {
      setError(tr('Failed to load tournament'));
      setLoading(false);
      return null;
    }
  };
  // Keep ref up-to-date every render so socket handlers never use stale closure
  loadTournamentDataRef.current = loadTournamentData;

  const handleStartTournament = () => {
    setStarting(true);
    socket.emit('startArenaTournament', { tournamentId });
  };

  const openTeamPicker = async () => {
    setShowTeamPicker(true);
    setSelectedTeamId(null);
    try {
      const lb = await api.get(`/api/arenatournament/leaderboard/${tournamentId}`);
      const counts = {};
      if (lb.data.teamLeaderboard) {
        lb.data.teamLeaderboard.forEach(t => { counts[t.teamId] = t.memberCount; });
      }
      setTeamCounts(counts);
    } catch { setTeamCounts({}); }
  };

  const handleJoinTournament = async () => {
    if (tournament?.tournamentType === 'team_battle') { openTeamPicker(); return; }
    setJoining(true);
    setError('');
    try {
      const response = await api.post('/api/arenatournament/join', { tournamentId });
      if (response.data.success) {
        if (response.data.earlyBirdBonus) { setEarlyBirdToast(true); setTimeout(() => setEarlyBirdToast(false), 4000); }
        if (response.data.carryBonusApplied > 0) { setCarryBonusToast(response.data.carryBonusApplied); setTimeout(() => setCarryBonusToast(0), 4000); }
        if (response.data.carryExpired) { setCarryExpiredToast(true); setTimeout(() => setCarryExpiredToast(false), 4000); }
        const latestTournament = await loadTournamentData();
        socket.emit('joinArenaTournamentLobby', { tournamentId });
        // If tournament is already live, navigate immediately (no waiting for button)
        if (latestTournament?.status === 'active') {
          navigate(`/arenatournament/live/${tournamentId}`);
          return;
        }
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to join tournament');
    } finally {
      setJoining(false);
    }
  };

  // Withdraw (before the start only): the Join button's other half.
  const [withdrawing, setWithdrawing] = useState(false);
  const handleWithdraw = async () => {
    if (withdrawing || !window.confirm(tr('Withdraw from this tournament? You can join again before it starts.'))) return;
    setWithdrawing(true);
    setError('');
    try {
      await api.post('/api/arenatournament/withdraw', { tournamentId });
      setMyParticipant(null);
      await loadTournamentData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to withdraw');
    } finally {
      setWithdrawing(false);
    }
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  if (loading) {
    return (
      <div className="ui-page ar-page">
        <div className="ar-state">
          <span className="ui-spinner" />
          <div>{tr("Loading tournament...")}</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page ar-page">
        <div className="ui-empty">
          <div className="ui-empty-icon">⚠️</div>
          <h2 className="ui-empty-title">{tr("Error")}</h2>
          <p className="ar-err">{error}</p>
          <button type="button" onClick={() => navigate('/arenatournament')} className="ui-btn ui-btn-secondary">
            {tr("Back to Tournaments")}
          </button>
        </div>
      </div>
    );
  }

  const isTeam = tournament?.tournamentType === 'team_battle';
  const isMarathon = tournament?.tournamentType === 'bullet_blitz_marathon';
  const status = tournament?.status;
  const statusBadge = status === 'active'
    ? { cls: 'ui-badge-success', label: tr('● LIVE') }
    : status === 'lobby'
      ? { cls: 'ui-badge-accent', label: tr('READY') }
      : { cls: 'ui-badge-warning', label: tr('SCHEDULED') };
  const typeChip = isTeam
    ? { tone: 'violet', label: `${tr("⚔️ Team Battle ·")} ${tournament.teamCount} ${tr("teams")}` }
    : tournament?.tournamentType === 'chess960'
      ? { tone: 'success', label: tr("🎲 Chess960 — Random Positions") }
      : isMarathon
        ? { tone: 'warning', label: tr("⚡ Bullet Blitz Marathon") }
        : null;
  const canStart = isCreator && !tournament?.isAutoScheduled && (status === 'scheduled' || status === 'lobby' || (status === 'active' && !tournament?.actualStartTime));
  const closeTeamPicker = () => { setShowTeamPicker(false); setSelectedTeamId(null); };
  const selectedTeam = selectedTeamId ? (tournament?.teams || []).find(t => t.teamId === selectedTeamId) : null;
  const totalPages = Math.ceil(participants.length / PAGE_SIZE);

  const joinSelectedTeam = async () => {
    if (!selectedTeamId || joining) return;
    setJoining(true);
    setError('');
    try {
      const response = await api.post('/api/arenatournament/join', { tournamentId, teamId: selectedTeamId });
      if (response.data.success) {
        closeTeamPicker();
        if (response.data.earlyBirdBonus) { setEarlyBirdToast(true); setTimeout(() => setEarlyBirdToast(false), 4000); }
        if (response.data.carryBonusApplied > 0) { setCarryBonusToast(response.data.carryBonusApplied); setTimeout(() => setCarryBonusToast(0), 4000); }
        if (response.data.carryExpired) { setCarryExpiredToast(true); setTimeout(() => setCarryExpiredToast(false), 4000); }
        const latestTournamentTeam = await loadTournamentData();
        socket.emit('joinArenaTournamentLobby', { tournamentId });
        if (latestTournamentTeam?.status === 'active') {
          navigate(`/arenatournament/live/${tournamentId}`);
          return;
        }
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to join tournament');
    } finally {
      setJoining(false);
    }
  };

  // Rating shown beside each name: the rating when they joined. A marathon
  // flips bullet → blitz at phase 2. Chess960 has no rating.
  const ratingFor = (p) => {
    if (tournament?.tournamentType === 'chess960') return null;
    const inBlitzPhase = isMarathon && (tournament?.currentPhase ?? 0) >= 1;
    const value = isMarathon ? (inBlitzPhase ? p.blitzRatingAtJoin : p.bulletRatingAtJoin) : p.ratingAtJoin;
    if (value == null) return null;
    const label = isMarathon ? (inBlitzPhase ? 'Blitz rating when joined' : 'Bullet rating when joined') : 'Rating when joined';
    return { value, label };
  };

  return (
    <div className="ui-page ar-page">
      {/* ── Team picker ── */}
      {showTeamPicker && isTeam && (
        <div className="ar-modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) closeTeamPicker(); }}>
          <div className="ui-card ar-modal" role="dialog" aria-modal="true" aria-label={tr("Choose Your Team")}>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm ar-modal-x" aria-label={tr("Close")} onClick={closeTeamPicker}>✕</button>
            <div className="ar-modal-head">
              <span className="ar-modal-ico" aria-hidden="true">⚔️</span>
              <div>
                <h2 className="ar-modal-title">{tr("Choose Your Team")}</h2>
                <p className="ar-muted">{tr("Pick a team to join the battle")}</p>
              </div>
            </div>

            <div className="ar-teamopts">
              {(tournament.teams || []).map(team => {
                const count = teamCounts[team.teamId] || 0;
                const isFull = count >= 30;
                return (
                  /* team colour and fill are data: passed as --team / --fill */
                  <button
                    type="button"
                    key={team.teamId}
                    className="ar-teamopt"
                    style={{ '--team': team.color, '--fill': `${Math.min((count / 30) * 100, 100)}%` }}
                    data-selected={selectedTeamId === team.teamId ? 'true' : undefined}
                    data-full={isFull ? 'true' : undefined}
                    disabled={isFull}
                    onClick={() => setSelectedTeamId(team.teamId)}
                  >
                    <span className="ar-teamopt-name"><span className="ar-team-dot" />{team.teamName}</span>
                    <span className="ar-teamopt-bar"><span /></span>
                    <span className="ar-teamopt-count">{isFull ? tr('🔒 Full') : `${count} / 30 players`}</span>
                  </button>
                );
              })}
            </div>

            {selectedTeam && (
              <div className="ar-teamopt-pick" style={{ '--team': selectedTeam.color }}>
                <span className="ar-team-dot" />
                <span>{tr("Joining as")} <strong className="ar-team">{selectedTeam.teamName}</strong></span>
              </div>
            )}

            <div className="ar-modal-actions">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={closeTeamPicker}>{tr("Cancel")}</button>
              <button type="button" className="ui-btn ui-btn-primary ar-grow" disabled={!selectedTeamId || joining} onClick={joinSelectedTeam}>
                {joining ? '⏳ Joining...' : selectedTeam ? tr("⚔️ Join {v0}", { v0: selectedTeam.teamName }) : 'Select a Team First'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Toasts ── */}
      <div className="ar-toasts" aria-live="polite">
        {earlyBirdToast && (
          <div className="ar-toast" data-tone="warning"><span aria-hidden="true">🐦</span>{tr("Early Bird Bonus!")} <b>{tr("+3 points")}</b> {tr("for joining early!")}</div>
        )}
        {carryBonusToast > 0 && (
          <div className="ar-toast" data-tone="violet"><span aria-hidden="true">🎁</span>{tr("Carry Bonus Applied!")} <b>+{carryBonusToast} {tr("pts")}</b> {tr("from previous tournament!")}</div>
        )}
        {carryExpiredToast && (
          <div className="ar-toast" data-tone="fg"><span aria-hidden="true">⚠️</span>{tr("Your carry bonus has expired!")}</div>
        )}
      </div>

      <div className="ar-wrap ar-lobby">
        {/* ── Hero ── */}
        <section className="ui-card ar-hero">
          <div className="ar-hero-main">
            <p className="ui-eyebrow">🏟️ {tr("Arena lobby")}</p>
            <h1 className="ar-title">{tournament?.name}</h1>
            <div className="ar-meta">
              <span className={`ui-badge ${statusBadge.cls}`}>{statusBadge.label}</span>
              {typeChip && <span className="ar-chip" data-tone={typeChip.tone}>{typeChip.label}</span>}
            </div>

            <div className="ar-tiles">
              <div className="ar-tile" data-tone={isMarathon ? 'warning' : 'accent'}>
                <div className="ar-tile-label">{tr("Time Control")}</div>
                {isMarathon ? (
                  <>
                    <div className="ar-tile-value">{tr("⚡ Marathon")}</div>
                    <div className="ar-tile-sub">{tr("45 mins:")} 2+1 → {tr("45 mins:")} 3+2</div>
                  </>
                ) : (
                  <div className="ar-tile-value">{tournament?.timeControl.minutes}+{tournament?.timeControl.increment || 0}</div>
                )}
              </div>
              <div className="ar-tile" data-tone="success">
                <div className="ar-tile-label">{tr("Duration")}</div>
                <div className="ar-tile-value">
                  {tournament?.tournamentDuration.hours > 0 && `${tournament?.tournamentDuration.hours}h `}
                  {tournament?.tournamentDuration.minutes}{tr("min")}
                </div>
              </div>
              <div className="ar-tile" data-tone="violet">
                <div className="ar-tile-label">{tr("Participants")}</div>
                <div className="ar-tile-value">{participants.length}</div>
              </div>
              <div className="ar-tile" data-tone="accent">
                <div className="ar-tile-label">{tr("Join Code")}</div>
                <div className="ar-tile-value ar-code">{tournament?.joinCode}</div>
              </div>
            </div>

            {tournament?.description && (
              <blockquote className="ar-desc">“{tournament.description}”</blockquote>
            )}
          </div>

          <div className="ar-hero-side">
            {status === 'scheduled' && (
              <div className="ar-count" data-tone="warning">
                <div className="ar-count-label">{tr("Tournament starts in")}</div>
                <div className="ar-count-value">{timeUntilStart}</div>
                <div className="ar-count-sub">{formatDate(tournament?.scheduledStartTime)}</div>
              </div>
            )}
            {status === 'active' && timeUntilEnd && (
              <div className="ar-count" data-tone="success">
                <div className="ar-count-label">{tr("Tournament ends in")}</div>
                <div className="ar-count-value">{timeUntilEnd}</div>
              </div>
            )}

            {canStart && (
              <div className="ar-action">
                <p className="ar-note" data-tone="warning">
                  {status === 'lobby'
                    ? 'Tournament is ready to start! Click to begin the tournament.'
                    : status === 'active'
                      ? "Tournament is active but hasn't started yet. Click to start now."
                      : new Date(tournament?.scheduledStartTime) < new Date()
                        ? "The tournament should have started automatically. If it hasn't, you can start it manually."
                        : 'The tournament will start automatically at the scheduled time, or you can start it early.'}
                </p>
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" onClick={handleStartTournament} disabled={starting}>
                  {starting ? tr('Starting...') : tr('Start Tournament Now')}
                </button>
              </div>
            )}

            {status === 'active' && myParticipant && (
              <div className="ar-action">
                <p className="ar-note" data-tone="success">{tr("🏆 Tournament is live! Click below to join the action.")}</p>
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" onClick={() => navigate(`/arenatournament/live/${tournamentId}`)}>
                  {tr("🎯 Go to Live Tournament")}
                </button>
              </div>
            )}

            {!myParticipant && status !== 'finished' && (
              <div className="ar-action">
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" onClick={handleJoinTournament} disabled={joining}>
                  {joining ? tr('Joining...') : tr('🎯 Join Tournament')}
                </button>
              </div>
            )}

            {myParticipant && status !== 'active' && status !== 'finished' && (
              <div className="ar-action">
                <p className="ar-note" data-tone="success">✅ {tr("You're in! The games start automatically — you can leave this page and come back.")}</p>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg ui-btn-block ar-withdraw" onClick={handleWithdraw} disabled={withdrawing}>
                  {withdrawing ? tr('Withdrawing...') : tr('Withdraw from Tournament')}
                </button>
              </div>
            )}

            {/* Back to the tournament list. Leaving keeps your entry — come back any time. */}
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-block ar-back" onClick={() => navigate('/arenatournament')}>
              ← {tr("Back to Tournaments")}
            </button>
          </div>
        </section>

        {/* ── Teams (team battle) ── */}
        {isTeam && tournament.teams?.length > 0 && (
          <div className="ar-teams">
            {tournament.teams.map(team => {
              const count = participants.filter(p => p.teamId === team.teamId).length;
              const isMyTeam = myParticipant?.teamId === team.teamId;
              return (
                /* team colour is data: passed as --team */
                <div key={team.teamId} className="ar-teamcard" style={{ '--team': team.color }} data-mine={isMyTeam ? 'true' : undefined}>
                  <div className="ar-teamcard-head">
                    <span className="ar-team-dot" />
                    <span className="ar-team ar-name">{team.teamName}</span>
                    {isMyTeam && <span className="ar-team-chip">{tr("You")}</span>}
                  </div>
                  <div className="ar-teamcard-count">{count}</div>
                  <div className="ar-muted">{tr("player")}{count !== 1 ? 's' : ''}</div>
                </div>
              );
            })}
          </div>
        )}

        <div className="ar-lobby-grid" data-chat={participants.length > 0 ? 'true' : undefined}>
          {/* ── Players ── */}
          <section className="ui-card ar-players">
            <div className="ar-players-head">
              <h2 className="ar-players-title">{tr("Players")} <span className="ar-count-pill">{participants.length}</span></h2>
              {participants.length > 0 && (
                <span className="ar-muted">
                  {participants.length > PAGE_SIZE
                    ? tr("{v0}–{v1} of {length}", { v0: participantPage * PAGE_SIZE + 1, v1: Math.min((participantPage + 1) * PAGE_SIZE, participants.length), length: participants.length })
                    : tr("{length} joined", { length: participants.length })}
                </span>
              )}
            </div>

            {participants.length === 0 ? (
              <div className="ui-empty">
                <div className="ui-empty-icon">👤</div>
                <div className="ui-empty-title">{tr("No players yet")}</div>
                <p className="ar-muted">{tr("Share the join code to invite players")}</p>
              </div>
            ) : (
              <>
                <div className="ar-prow ar-prow-head" data-team={isTeam ? 'true' : undefined}>
                  <span className="ar-prank">#</span>
                  <span>{tr("Player")}</span>
                  {isTeam && <span>{tr("Team")}</span>}
                </div>

                {participants.slice(participantPage * PAGE_SIZE, (participantPage + 1) * PAGE_SIZE).map((p, idx) => {
                  const rank = participantPage * PAGE_SIZE + idx + 1;
                  const isMe = String(p.userId) === String(myParticipant?.userId);
                  const isOnline = onlineUserIds.includes(p.userId) || onlineUserIds.includes(String(p.userId));
                  const tier = CROWN_TIERS[p.crownTierAtJoin] ? p.crownTierAtJoin : undefined;
                  const rating = ratingFor(p);
                  return (
                    <div
                      key={p._id}
                      className="ar-prow"
                      data-team={isTeam ? 'true' : undefined}
                      data-me={isMe ? 'true' : undefined}
                      data-tier={tier}
                      /* team colour is data: passed as --team */
                      style={p.teamColor ? { '--team': p.teamColor } : undefined}
                    >
                      <span className="ar-prank" data-top={rank <= 3 ? rank : undefined}>{rank}</span>
                      <span className="ar-player">
                        <span className={isOnline ? 'ar-online' : 'ar-offline'} title={isOnline ? 'Online' : 'Offline'} />
                        {tier && <span className="ar-crown-ico" title={CROWN_TIERS[tier].label}>{CROWN_TIERS[tier].emoji}</span>}
                        <span className="ar-name" data-tier={tier}>
                          <PlayerName displayName={p.displayName} username={p.username} userId={p.userId} />
                        </span>
                        {rating && <span className="ar-prating" title={rating.label}>{rating.value}</span>}
                        <span className="ar-grow" />
                        {isMe && <span className="ar-you">{tr("you")}</span>}
                        {p.earlyBirdBonus && <span title={tr("Early Bird +3 pts")}>🐦</span>}
                        {p.carryBonusApplied > 0 && <span title={tr("Carry Bonus +{carryBonusApplied} pts", { carryBonusApplied: p.carryBonusApplied })}>🎁</span>}
                      </span>
                      {isTeam && (
                        <span>
                          {p.teamColor ? <span className="ar-team-chip"><span className="ar-team-dot" />{p.teamName}</span> : <span className="ar-muted">—</span>}
                        </span>
                      )}
                    </div>
                  );
                })}

                {totalPages > 1 && (
                  <div className="ar-pager">
                    <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" aria-label={tr("Previous page")}
                      onClick={() => setParticipantPage(p => Math.max(0, p - 1))} disabled={participantPage === 0}>‹</button>
                    {Array.from({ length: totalPages }, (_, pg) => (
                      <button type="button" key={pg} className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm ar-page-btn"
                        data-active={pg === participantPage ? 'true' : undefined} onClick={() => setParticipantPage(pg)}>{pg + 1}</button>
                    ))}
                    <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" aria-label={tr("Next page")}
                      onClick={() => setParticipantPage(p => Math.min(totalPages - 1, p + 1))} disabled={participantPage === totalPages - 1}>›</button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* ── Chat: beside the players on desktop; a bottom sheet on phones / iPad portrait ── */}
          {participants.length > 0 && (
            <>
              {chatOpen && <button type="button" className="ar-sheet-backdrop" aria-label={tr("Close")} onClick={() => setChatOpen(false)} />}
              <aside className="ar-lobby-chat" data-open={chatOpen ? 'true' : undefined}>
                <div className="ar-sheet-head">
                  <span>{tr("Tournament Chat")}</span>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" aria-label={tr("Close")} onClick={() => setChatOpen(false)}>✕</button>
                </div>
                <TournamentChat tournamentId={tournamentId} />
              </aside>
              {!chatOpen && (
                <button type="button" className="ar-chat-fab" aria-label={tr("Tournament Chat")} onClick={() => setChatOpen(true)}>💬</button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
