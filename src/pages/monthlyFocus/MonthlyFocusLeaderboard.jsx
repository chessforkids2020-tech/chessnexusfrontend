// src/pages/monthlyFocus/MonthlyFocusLeaderboard.jsx
import React, { useEffect, useState } from "react";
import PlayerName from '../../components/PlayerName';
import api from '../../api';
import socket from '../../socket';
import { Link } from "react-router-dom";
import '../../css/monthly-focus-leaderboard.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function MonthlyFocusLeaderboard({ compact = false, limit = null, focusId = null }) {
  const [currentFocus, setCurrentFocus] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [userRank, setUserRank] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [timeFilter] = useState('current'); // current, all-time (no switch in the UI yet)
  const [focusInfo, setFocusInfo] = useState(null);

  useEffect(() => {
    const fetchLeaderboardData = async () => {
      try {
        setLoading(true);
        
        // Fetch current monthly focus
        const focusRes = await api.get('/api/public/monthly-focus/current');
        setCurrentFocus(focusRes.data.focus);
        
        // Fetch leaderboard based on filter (and optional focusId)
        const focusParam = focusId ? `&focusId=${focusId}` : '';
        const leaderboardRes = await api.get(`/api/public/monthly-focus/leaderboard?filter=${timeFilter}${focusParam}`);
        setLeaderboard(leaderboardRes.data.leaderboard);
        setUserRank(leaderboardRes.data.userRank);
        setUserStats(leaderboardRes.data.userStats);
        setFocusInfo(leaderboardRes.data.focusInfo);
        
        setError(null);
      } catch (err) {
        console.error('Leaderboard fetch error:', err);
        setError(err?.response?.data?.message || 'Failed to load leaderboard data');
      } finally {
        setLoading(false);
      }
    };

    fetchLeaderboardData();
  }, [timeFilter, focusId]);

  // Socket listeners for real-time leaderboard updates
  useEffect(() => {
    if (!socket.connected) {
      socket.connect();
    }

    const handleLeaderboardUpdate = (data) => {
      if (data.type === 'monthly_focus') {
        setLeaderboard(data.leaderboard);
        setUserRank(data.userRank);
      }
    };

    socket.on('leaderboard_updated', handleLeaderboardUpdate);

    return () => {
      socket.off('leaderboard_updated', handleLeaderboardUpdate);
    };
  }, []);

  const getRankIcon = (position) => {
    switch (position) {
      case 1: return '🥇';
      case 2: return '🥈';
      case 3: return '🥉';
      default: return `#${position}`;
    }
  };

  const getCompletionBadge = (completedDays, perfectDays) => {
    if (perfectDays >= 5) return { icon: '🏆', text: tr('Champion'), class: 'champion' };
    if (completedDays >= 7) return { icon: '🎯', text: tr('Achiever'), class: 'achiever' };
    if (perfectDays > 0) return { icon: '👑', text: tr('Perfect'), class: 'perfect' };
    if (completedDays >= 5) return { icon: '🔥', text: tr('Dedicated'), class: 'dedicated' };
    if (completedDays >= 3) return { icon: '⭐', text: tr('Active'), class: 'active' };
    return { icon: '🌱', text: tr('Beginner'), class: 'beginner' };
  };

  const totalDays = focusInfo?.totalDays || currentFocus?.days?.length || 7;

  // One rankings table, used by the full page and by compact mode
  // (Social Hub embeds it with compact + limit).
  const renderTable = (rows, { animate = false } = {}) => (
    <div className="mflb-table" role="table" aria-label={tr("Complete Rankings")}>
      <div className="mflb-tr mflb-thead" role="row">
        <div role="columnheader">{tr("Rank")}</div>
        <div role="columnheader">{tr("User")}</div>
        <div role="columnheader" className="mflb-num">{tr("Focus XP")}</div>
        <div role="columnheader" className="mflb-num">{tr("Skill Score")}</div>
        <div role="columnheader">{tr("Progress")}</div>
        <div role="columnheader">{tr("Status")}</div>
      </div>
      {rows.map((user, index) => {
        const position = index + 1;
        const badge = getCompletionBadge(user.completedDays, user.perfectDays);
        const isCurrentUser = !!userStats && String(user.userId) === String(userStats.userId);
        return (
          <div
            key={user.userId}
            className="mflb-tr mflb-row"
            role="row"
            data-me={isCurrentUser ? 'true' : 'false'}
            data-top={position <= 3 ? 'true' : 'false'}
            data-animate={animate ? 'true' : 'false'}
          >
            <div role="cell" className="mflb-rank">{getRankIcon(position)}</div>
            <div role="cell" className="mflb-user">
              <span className="mflb-name"><PlayerName displayName={user.displayName} username={user.username} /></span>
              {isCurrentUser && <span className="mflb-you">{tr("YOU")}</span>}
            </div>
            <div role="cell" className="mflb-num mflb-xp">
              {user.focusXp} {tr("XP")}
            </div>
            <div role="cell" className="mflb-num mflb-score">
              {user.skillScore || 0} {tr("pts")}
            </div>
            <div role="cell" className="mflb-prog">
              <span className="mflb-prog-text">{user.completedDays}/{totalDays}</span>
              <progress className="mflb-progress" value={Math.min(user.completedDays || 0, totalDays)} max={totalDays} />
            </div>
            <div role="cell" className="mflb-status">
              <span className="mflb-badge" data-badge={badge.class}>{badge.icon} {badge.text}</span>
            </div>
          </div>
        );
      })}
    </div>
  );

  // ── Compact mode: just the table, no page chrome ────────
  if (compact) {
    if (loading) return <p className="mflb-compact-note">{tr("Loading...")}</p>;
    if (error || leaderboard.length === 0) return <p className="mflb-compact-note">{tr("No data yet for this month.")}</p>;
    const rows = limit ? leaderboard.slice(0, limit) : leaderboard;
    return <div className="mflb-compact">{renderTable(rows)}</div>;
  }

  if (loading) {
    return (
      <div className="ui-page mflb-page">
        <div className="mflb-wrap">
          <div className="ui-card mflb-state">
            <div className="mflb-spinner" aria-hidden="true" />
            <p>{tr("Loading leaderboard...")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page mflb-page">
        <div className="mflb-wrap">
          <div className="ui-card mflb-state mflb-state--error" role="alert">
            <h2 className="mflb-state-title">{tr("⚠️ Error")}</h2>
            <p>{error}</p>
            <Link to="/monthly-focus" className="ui-btn ui-btn-primary">{tr("Back to Focus")}</Link>
          </div>
        </div>
      </div>
    );
  }

  const myBadge = userStats ? getCompletionBadge(userStats.completedDays, userStats.perfectDays) : null;
  const podium = leaderboard.slice(0, 3);

  return (
    <div className="ui-page mflb-page">
      <div className="mflb-wrap">
        <header className="mflb-head">
          <Link to="/monthly-focus" className="ui-btn ui-btn-ghost ui-btn-sm mflb-back">{tr("← Back to Focus Dashboard")}</Link>
          <h1 className="mflb-title">{tr("🏆 Monthly Focus Leaderboard")}</h1>
          {focusInfo?.title && (
            <p className="mflb-sub">
              {focusInfo.title}
              {focusInfo.isHistorical && <span className="mflb-chip">{tr("Last challenge")}</span>}
            </p>
          )}
        </header>

        {/* Your performance */}
        {userStats && (
          <section className="ui-card mflb-me">
            <h2 className="mflb-h2">{tr("Your Performance")}</h2>
            <div className="mflb-stats">
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Current Rank")}</span>
                <span className="mflb-stat-value mflb-stat-value--accent">
                  {userRank ? tr("{userRank} of {length}", { userRank: userRank, length: leaderboard.length }) : tr('Unranked')}
                </span>
              </div>
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Focus XP")}</span>
                <span className="mflb-stat-value">{userStats.focusXp || 0} {tr("XP")}</span>
              </div>
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Skill Score")}</span>
                <span className="mflb-stat-value">{userStats.skillScore || 0} {tr("pts")}</span>
              </div>
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Completed Days")}</span>
                <span className="mflb-stat-value">{userStats.completedDays || 0}/{totalDays}</span>
              </div>
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Perfect Days")}</span>
                <span className="mflb-stat-value">👑 {userStats.perfectDays || 0}</span>
              </div>
              <div className="mflb-stat">
                <span className="mflb-stat-label">{tr("Status")}</span>
                <span className="mflb-badge" data-badge={myBadge.class}>{myBadge.icon} {myBadge.text}</span>
              </div>
            </div>
          </section>
        )}

        {/* Top 3 podium */}
        {podium.length > 0 && (
          <section className="mflb-section">
            <h2 className="mflb-h2">{tr("🏆 Top Performers")}</h2>
            <div className="mflb-podium" data-count={podium.length}>
              {podium.map((user, index) => {
                const position = index + 1;
                const badge = getCompletionBadge(user.completedDays, user.perfectDays);
                return (
                  <article key={user.userId} className="ui-card mflb-place" data-place={position}>
                    <div className="mflb-place-medal" aria-label={`#${position}`}>{getRankIcon(position)}</div>
                    <h3 className="mflb-place-name"><PlayerName displayName={user.displayName} username={user.username} /></h3>
                    <div className="mflb-place-xp">{user.focusXp} {tr("XP")}</div>
                    <div className="mflb-place-score">{user.skillScore || 0} {tr("pts")}</div>
                    <span className="mflb-badge" data-badge={badge.class}>{badge.icon} {badge.text}</span>
                    <progress className="mflb-progress mflb-place-progress" value={Math.min(user.completedDays || 0, totalDays)} max={totalDays} />
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Full rankings */}
        <section className="ui-card mflb-full">
          <h2 className="mflb-h2">{tr("Complete Rankings")}</h2>
          {leaderboard.length > 0 ? renderTable(leaderboard, { animate: true }) : (
            <div className="mflb-empty">
              <h3 className="mflb-empty-title">{tr("📊 No participants yet")}</h3>
              <p className="mflb-empty-text">{tr("Be the first to join this month's focus challenge!")}</p>
              <Link to="/monthly-focus" className="ui-btn ui-btn-primary">{tr("Start Your Journey")}</Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
