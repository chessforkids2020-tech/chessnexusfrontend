import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import socket from '../../socket-jwt';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import PlayerName from '../../components/PlayerName';
import '../../css/arena.css';
import { t as tr } from '../../i18n/LanguageContext';

// Crown tiers: colour comes from css/arena.css ([data-tier]).
const CROWN_TIERS = {
  gold:     { emoji: '👑', label: tr('Gold Crown') },
  platinum: { emoji: '👑', label: tr('Platinum Crown') },
  gem:      { emoji: '💎', label: tr('Gem Crown') },
};
const TROPHY = { 1: '/arenatrophies/arenafirst.png', 2: '/arenatrophies/arenasecond.png', 3: '/arenatrophies/arenathird.png' };
const TROPHY_ALT = { 1: tr('1st Place Trophy'), 2: tr('2nd Place Trophy'), 3: tr('3rd Place Trophy') };
const TYPE_CHIP = {
  team_battle: { tone: 'violet', label: tr('⚔️ Team Battle') },
  chess960: { tone: 'success', label: tr('🎲 Chess960') },
  bullet_blitz_marathon: { tone: 'warning', label: tr('⚡ Marathon') },
};

function containsBlockedLink(text) {
  if (!text) return false;
  return /(?:https?:\/\/|www\.|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+(?:\/\S*)?)/i.test(text);
}

function CrownBadge({ tier, size = 'sm' }) {
  const c = CROWN_TIERS[tier];
  if (!c) return null;
  return (
    <span className="ar-crown" data-tier={tier} data-size={size} title={c.label}>
      {c.emoji} {c.label}
    </span>
  );
}

export default function ArenaTournamentLeaderboard() {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const auth = useAuth();
  const user = auth?.user || null;

  // Coach assignment tie-in: the student may have arrived here from a coach's
  // "play this tournament" assignment. We learn the assignment id either from
  // the URL (?assignment=) or from the stash set when they joined (keyed by
  // tournament id). When present + the tournament has ended, we show a
  // "Submit assignment" button powered by mySummary below.
  const assignmentId = searchParams.get('assignment')
    || (() => { try { return sessionStorage.getItem(`assignmentForTournament:${tournamentId}`) || ''; } catch { return ''; } })();
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignDone, setAssignDone] = useState(false);
  const [assignResult, setAssignResult] = useState(null);
  const [assignError, setAssignError] = useState('');

  const [tournament, setTournament] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [teamLeaderboard, setTeamLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [myRank, setMyRank] = useState(null);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [showConfetti, setShowConfetti] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [mySummary, setMySummary] = useState(null);
  // Phones/iPad portrait: details + chat open as a bottom sheet instead of
  // sitting above the trophies. null | 'details' | 'chat'.
  const [mobilePanel, setMobilePanel] = useState(null);
  const [seenChat, setSeenChat] = useState(0);
  const chatEndRef = useRef(null);

  useEffect(() => {
    
    if (!socket.connected) socket.connect();

    loadLeaderboard();
    loadChatMessages();
    loadMySummary();

    socket.emit('joinArenaTournamentLobby', { tournamentId });

    // Rejoin tournament lobby on reconnection (socket.on('connect') fires on both initial connect and reconnect in Socket.IO v4)
    const handleReconnect = () => {
      socket.emit('joinArenaTournamentLobby', { tournamentId });
    };
    socket.on('connect', handleReconnect);

    socket.on('tournamentLobbyJoined', (data) => {
      setOnlineUserIds(data.onlineUserIds || []);
    });

    socket.on('tournamentOnlineStatus', (data) => {
      setOnlineUserIds(data.onlineUserIds || []);
    });

    socket.on('tournamentLeaderboardUpdate', () => {
      loadLeaderboard();
    });

    socket.on('tournamentEnded', () => {
      loadLeaderboard();
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 10000);
    });

    const handleChatMessage = (data) => {
      setChatMessages(prev => {
        // Avoid duplicate messages
        if (prev.some(m => String(m._id) === String(data._id))) return prev;
        return [...prev, data];
      });
    };
    socket.on('arenaTournamentChatMessage', handleChatMessage);

    return () => {
      socket.emit('leaveArenaTournamentLobby', { tournamentId });
      socket.off('tournamentLobbyJoined');
      socket.off('tournamentOnlineStatus');
      socket.off('tournamentLeaderboardUpdate');
      socket.off('tournamentEnded');
      socket.off('connect', handleReconnect);
      socket.off('arenaTournamentChatMessage', handleChatMessage);
    };
  }, [tournamentId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const loadLeaderboard = async () => {
    try {
      const response = await api.get(`/api/arenatournament/leaderboard/${tournamentId}`);
      
      setTournament(response.data.tournament);
      setLeaderboard(response.data.leaderboard);
      if (response.data.teamLeaderboard) setTeamLeaderboard(response.data.teamLeaderboard);
      
      const userId = user?.id || user?._id;
      const myIndex = response.data.leaderboard.findIndex(p => String(p.userId) === String(userId));
      if (myIndex !== -1) {
        const rank = myIndex + 1;
        setMyRank(rank);
      }
      
      setLoading(false);
    } catch {
      setError(tr('Failed to load leaderboard'));
      setLoading(false);
    }
  };



  const loadChatMessages = async () => {
    if (!user) return; // guests don't see chat
    try {
      const response = await api.get(`/api/arenatournament/${tournamentId}/chat`);
      const apiMessages = response.data.messages || [];
      // Merge with any socket-received messages, dedup by _id
      setChatMessages(prev => {
        const apiIds = new Set(apiMessages.map(m => String(m._id)));
        const socketOnly = prev.filter(m => !apiIds.has(String(m._id)));
        return [...apiMessages, ...socketOnly].sort(
          (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
        );
      });
    } catch {
      // chat is optional — keep the page working without it
    }
  };

  const loadMySummary = async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (!token) return;
      const response = await api.get(`/api/arenatournament/${tournamentId}/my-summary`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMySummary(response.data);
    } catch {
      // not a participant or tournament not found — silently ignore
    }
  };

  const sendMessage = () => {
    const text = newMessage.trim();
    if (text && user && !containsBlockedLink(text)) {
      socket.emit('sendArenaTournamentChatMessage', {
        tournamentId,
        message: text,
        username: user.username || user.displayName
      });
      setNewMessage('');
    }
  };

  const submitAssignment = async () => {
    if (!assignmentId || assignSubmitting || assignDone) return;
    setAssignError('');
    setAssignSubmitting(true);
    try {
      // The server pulls the authoritative participant row itself; we just tell
      // it which tournament (covers code-only assignments with no pinned id).
      const res = await api.post(`/api/coach/my-assignments/${assignmentId}/submit-tournament`, { tournamentId });
      setAssignResult(res.data || null);
      setAssignDone(true);
      try { sessionStorage.removeItem(`assignmentForTournament:${tournamentId}`); } catch { /* ignore */ }
    } catch (err) {
      setAssignError(err.response?.data?.message || 'Could not submit. Make sure you played in this tournament.');
    } finally {
      setAssignSubmitting(false);
    }
  };

  const hasBlockedLink = containsBlockedLink(newMessage);

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  };

  const getMedalEmoji = (rank) => {
    if (rank === 1) return '🥇';
    if (rank === 2) return '🥈';
    if (rank === 3) return '🥉';
    return null;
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
          <p className="ar-muted">{error}</p>
          <button type="button" onClick={() => navigate('/arenatournament')} className="ui-btn ui-btn-secondary">
            {tr("Back to Tournaments")}
          </button>
        </div>
      </div>
    );
  }

  const meId = String(user?.id || user?._id || '');
  const isTeam = tournament?.tournamentType === 'team_battle';
  const typeChip = TYPE_CHIP[tournament?.tournamentType];
  const finished = tournament?.status === 'finished';
  const topThree = leaderboard.slice(0, 3);
  const unreadChat = mobilePanel === 'chat' ? 0 : Math.max(0, chatMessages.length - seenChat);
  const closePanel = () => {
    if (mobilePanel === 'chat') setSeenChat(chatMessages.length);
    setMobilePanel(null);
  };

  // Podium entries (players, or teams for a team battle), drawn 2nd · 1st · 3rd.
  const podium = (isTeam ? teamLeaderboard.slice(0, 3) : topThree).map((e, i) => ({ e, place: i + 1 }));
  const podiumOrder = [podium[1], podium[0], podium[2]].filter(Boolean);

  const summaryStats = mySummary ? [
    { label: tr('Score'), value: mySummary.score, tone: 'accent' },
    { label: tr('Games'), value: mySummary.gamesPlayed, tone: 'fg' },
    { label: tr('Wins'), value: mySummary.wins, tone: 'success' },
    { label: tr('Losses'), value: mySummary.losses, tone: 'danger' },
    { label: tr('Draws'), value: mySummary.draws, tone: 'warning' },
    { label: tr('Best Streak'), value: `${mySummary.maxStreak ?? 0}🔥`, tone: 'orange' },
    { label: tr('Total Moves'), value: mySummary.totalMovesPlayed, tone: 'violet' },
    { label: tr('Rank'), value: myRank ? `#${myRank}` : '—', tone: 'warning' },
  ] : [];

  return (
    <div className="ui-page ar-page">
      {showConfetti && <Confetti />}

      <div className="ar-wrap">
        <div className="ar-layout">
          {/* Left column on desktop; a bottom sheet on phones / iPad portrait */}
          {mobilePanel && <button type="button" className="ar-sheet-backdrop" aria-label={tr("Close")} onClick={closePanel} />}
          <aside className="ar-side" data-panel={mobilePanel || undefined}>
            <div className="ar-sheet-head">
              <span>{mobilePanel === 'chat' ? tr("Tournament Chat") : tr("Tournament Details")}</span>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" aria-label={tr("Close")} onClick={closePanel}>✕</button>
            </div>

            <section className="ui-card ar-card ar-details">
              <h3 className="ar-card-title">{tr("Tournament Details")}</h3>
              <dl className="ar-dl">
                <div className="ar-dl-row"><dt>{tr("Name")}</dt><dd>{tournament?.name}</dd></div>
                <div className="ar-dl-row">
                  <dt>{tr("Status")}</dt>
                  <dd><span className={`ui-badge ${finished ? 'ui-badge-success' : 'ui-badge-warning'}`}>{tournament?.status?.toUpperCase()}</span></dd>
                </div>
                {tournament?.endTime && (
                  <div className="ar-dl-row"><dt>{tr("Ended")}</dt><dd>{formatDate(tournament.endTime)}</dd></div>
                )}
                <div className="ar-dl-row"><dt>{tr("Participants")}</dt><dd>{leaderboard.length}</dd></div>
                {typeChip && (
                  <div className="ar-dl-row"><dt>{tr("Type")}</dt><dd><span className="ar-chip" data-tone={typeChip.tone}>{typeChip.label}</span></dd></div>
                )}
                <div className="ar-dl-row">
                  <dt>{tr("Tournament Games")}</dt>
                  <dd>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => navigate(`/arenatournament/games/${tournamentId}`)}>
                      {tr("Show Games")}
                    </button>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="ui-card ar-card ar-chat">
              <h3 className="ar-card-title">{tr("Tournament Chat")}</h3>
              {user ? (
                <>
                  <div className="ar-chat-list">
                    {chatMessages.length === 0 ? (
                      <div className="ar-chat-empty">{tr("No messages yet. Start the conversation!")}</div>
                    ) : (
                      chatMessages.map((msg, idx) => (
                        <div key={String(msg._id) || idx} className="ar-chat-msg">
                          <span className="ar-chat-who">{msg.displayName || msg.username || 'Anonymous'}:</span>
                          <span className="ar-chat-text">{msg.message}</span>
                        </div>
                      ))
                    )}
                    <div ref={chatEndRef} />
                  </div>
                  <div className="ar-chat-form">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                      placeholder={tr("Type a message...")}
                      className="ui-input"
                    />
                    <button type="button" onClick={sendMessage} className="ui-btn ui-btn-primary" disabled={!newMessage.trim() || hasBlockedLink}>
                      {tr("Send")}
                    </button>
                  </div>
                  {hasBlockedLink && <div className="ar-err">{tr("Links are not allowed in chat messages.")}</div>}
                </>
              ) : (
                <div className="ar-chat-login">
                  💬 <a href="/login">{tr("Log in")}</a> {tr("to join the tournament chat.")}
                </div>
              )}
            </section>
          </aside>

          <main className="ar-main">
            <header className="ar-head">
              <p className="ui-eyebrow">🏆 {finished ? tr("Final results") : tr("Standings")}</p>
              <h1 className="ar-title">{tournament?.name}</h1>
              <div className="ar-meta">
                {typeChip && <span className="ar-chip" data-tone={typeChip.tone}>{typeChip.label}</span>}
                <span>{tr("{n} players", { n: leaderboard.length })}</span>
                {tournament?.endTime && <><span className="ar-meta-dot">·</span><span>{formatDate(tournament.endTime)}</span></>}
              </div>
            </header>

            {/* Podium — trophies stand on steps: 2nd · 1st · 3rd */}
            {podiumOrder.length > 0 && (
              <div>
                <div className="ar-podium">
                  {podiumOrder.map(({ e, place }) => (
                    <div key={place} className="ar-spot" data-place={place}>
                      <img className="ar-spot-trophy" src={TROPHY[place]} alt={TROPHY_ALT[place]} />
                      <div className="ar-spot-name">
                        {isTeam ? (
                          <>
                            {/* team colour is data: passed as --team */}
                            <span className="ar-team ar-name" style={{ '--team': e.color }}>{e.teamName}</span>
                            <span className="ar-spot-sub">{e.memberCount} {tr("players")}</span>
                          </>
                        ) : (
                          <>
                            <span className="ar-name" data-tier={CROWN_TIERS[e.crownTierAtJoin] ? e.crownTierAtJoin : undefined}>
                              <PlayerName displayName={e.displayName} username={e.username} userId={e.userId} />
                            </span>
                            {String(e.userId) === meId && <span className="ar-you">{tr("You")}</span>}
                            <CrownBadge tier={e.crownTierAtJoin} />
                          </>
                        )}
                      </div>
                      <div className="ar-spot-score">{isTeam ? e.totalScore : e.score} {tr("pts")}</div>
                      <div className="ar-spot-step">{place}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Phones / iPad portrait: details open in a sheet */}
            <div className="ar-details-row">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setMobilePanel('details')}>
                ℹ️ {tr("Tournament details")}
              </button>
            </div>

            {/* Coach assignment — students who came from a coach's assignment */}
            {assignmentId && mySummary && (
              <section className="ui-card ar-card ar-assign" data-tone="violet">
                <h3 className="ar-assign-title">{tr("🏆 Coach Assignment")}</h3>
                {assignDone ? (
                  <div className="ar-ok">
                    {tr("✓ Assignment submitted to your coach!")}
                    {assignResult && (
                      <div className="ar-muted">
                        {assignResult.score} pts · {assignResult.wins}W-{assignResult.losses}L-{assignResult.draws}D · {assignResult.gamesPlayed} games{assignResult.rank > 0 ? tr(" · rank #{rank}", { rank: assignResult.rank }) : ''}
                        {assignResult.allMet ? tr(' · 🎯 all goals met!') : ''}
                      </div>
                    )}
                  </div>
                ) : finished ? (
                  <>
                    <div className="ar-muted">{tr("This tournament has ended. Submit your result to complete the assignment.")}</div>
                    <div>
                      <button type="button" onClick={submitAssignment} disabled={assignSubmitting} className="ui-btn ui-btn-primary">
                        {assignSubmitting ? tr('Submitting…') : tr('✅ Submit assignment to coach')}
                      </button>
                    </div>
                    {assignError && <div className="ar-err">{assignError}</div>}
                  </>
                ) : (
                  <div className="ar-muted">{tr("Keep playing! You can submit this assignment from here once the tournament ends.")}</div>
                )}
              </section>
            )}

            {/* Your summary */}
            {mySummary && (
              <section className="ui-card ar-card">
                <h3 className="ar-card-title">{tr("📊 Your Summary —")} {mySummary.tournamentName || tournament?.name}</h3>
                <div className="ar-stats">
                  {summaryStats.map(({ label, value, tone }) => (
                    <div key={label} className="ar-stat" data-tone={tone}>
                      <div className="ar-stat-label">{label}</div>
                      <div className="ar-stat-value">{value}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Team standings (team battle — all teams, 4th and below too) */}
            {isTeam && teamLeaderboard.length > 0 && (
              <section className="ui-card ar-table-card">
                <h3 className="ar-table-title">{tr("⚔️ Team — Final Standings")}</h3>
                <table className="ar-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th className="ar-left">{tr("Team")}</th>
                      <th>{tr("Players")}</th>
                      <th className="ar-right">{tr("Score")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teamLeaderboard.map((team, i) => (
                      <tr key={team.teamId}>
                        <td className="ar-rank">{['🥇', '🥈', '🥉'][i] || i + 1}</td>
                        <td className="ar-left">
                          {/* team colour is data: passed as --team */}
                          <span className="ar-player" style={{ '--team': team.color }}>
                            <span className="ar-team-dot" />
                            <span className="ar-team ar-name">{team.teamName}</span>
                          </span>
                        </td>
                        <td className="ar-muted">{team.memberCount}</td>
                        <td className="ar-right ar-score">{team.totalScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {/* Players */}
            <section className="ui-card ar-table-card">
              <table className="ar-table">
                <thead>
                  <tr>
                    <th>{tr("Rank")}</th>
                    <th className="ar-left">{tr("Player")}</th>
                    {isTeam && <th className="ar-extra">{tr("Team")}</th>}
                    {/* Chess960 has no rating. */}
                    {tournament?.tournamentType !== 'chess960' && <th>{tr("Rating")}</th>}
                    <th className="ar-extra">W</th>
                    <th className="ar-extra">L</th>
                    <th className="ar-extra">D</th>
                    <th className="ar-extra">{tr("Games")}</th>
                    <th className="ar-right">{tr("Score")}</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((participant, index) => {
                    const rank = index + 1;
                    const isMe = String(participant.userId) === meId;
                    const tier = CROWN_TIERS[participant.crownTierAtJoin] ? participant.crownTierAtJoin : undefined;
                    return (
                      <tr key={participant._id} data-me={isMe ? 'true' : undefined}>
                        <td className="ar-rank">{getMedalEmoji(rank) || rank}</td>
                        <td className="ar-left">
                          <span className="ar-player">
                            {onlineUserIds.includes(participant.userId) && <span className="ar-online" title={tr("Online")} />}
                            <span className="ar-name" data-tier={tier}>
                              <PlayerName displayName={participant.displayName} username={participant.username} userId={participant.userId} />
                            </span>
                            {isMe && <span className="ar-you">{tr("You")}</span>}
                            <CrownBadge tier={participant.crownTierAtJoin} />
                          </span>
                        </td>
                        {isTeam && (
                          <td className="ar-extra">
                            {participant.teamColor ? (
                              /* team colour is data: passed as --team */
                              <span className="ar-team-chip" style={{ '--team': participant.teamColor }}>
                                <span className="ar-team-dot" />
                                {participant.teamName}
                              </span>
                            ) : '—'}
                          </td>
                        )}
                        {tournament?.tournamentType !== 'chess960' && (
                          <td>
                            {/* Real rating at the end of the tournament + change. Marathon: bullet and blitz. */}
                            {participant.finalRatings
                              ? ['bullet', 'blitz'].filter(c => participant.finalRatings[c]?.final != null).map(c => (
                                  <RatingEnd key={c} label={c === 'bullet' ? tr('Bullet') : tr('Blitz')} r={participant.finalRatings[c]} />
                                ))
                              : <RatingEnd r={{ start: participant.startRating, final: participant.finalRating ?? participant.ratingAtJoin, change: participant.ratingChange || 0 }} />}
                          </td>
                        )}
                        <td className="ar-extra ar-win">{participant.wins}</td>
                        <td className="ar-extra ar-loss">{participant.losses}</td>
                        <td className="ar-extra ar-draw">{participant.draws}</td>
                        <td className="ar-extra">{participant.gamesPlayed}</td>
                        <td className="ar-right ar-score">{participant.score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </main>
        </div>
      </div>

      {/* Phones / iPad portrait: floating chat button */}
      {!mobilePanel && (
        <button type="button" className="ar-chat-fab" aria-label={tr("Tournament Chat")} onClick={() => setMobilePanel('chat')}>
          💬
          {unreadChat > 0 && <span className="ar-chat-fab-badge">{unreadChat > 99 ? '99+' : unreadChat}</span>}
        </button>
      )}
    </div>
  );
}

// One "1534 +18" rating line for the result table. Hover shows start → end.
function RatingEnd({ r, label }) {
  if (r?.final == null) return <span className="ar-muted">—</span>;
  const ch = r.change || 0;
  const tip = r.start != null && r.start !== r.final ? `${label ? label + ': ' : ''}${r.start} → ${r.final}` : label || undefined;
  return (
    <span className="ar-rating" title={tip}>
      {label && <span className="ar-rating-label">{label}</span>}
      <span className="ar-rating-value">{r.final}</span>
      <span className="ar-rating-change" data-dir={ch > 0 ? 'up' : ch < 0 ? 'down' : 'same'}>
        {ch > 0 ? `+${ch}` : ch < 0 ? `−${Math.abs(ch)}` : '±0'}
      </span>
    </span>
  );
}

// Confetti: 27 pieces; positions, colours and timing live in css/arena.css.
function Confetti() {
  return <div className="ar-confetti" aria-hidden="true">{Array.from({ length: 27 }, (_, i) => <i key={i} />)}</div>;
}
