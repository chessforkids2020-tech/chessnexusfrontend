// src/pages/SocialHubPage.jsx
//
// Social Hub: /social, /players, /invite, /friends, /clubs and /social/chat.
// Built on the shared theme components (css/ui.css) plus css/social-hub.css,
// so every app theme styles it like Settings and Contact. No inline styles:
// the only style attribute left is the progress-bar width, which is data.
import React, { useEffect, useState, useCallback } from 'react';
import PlayerName from '../components/PlayerName';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api';
import Chat from './Chat';
import BestRacers from '../components/BestRacers';
import MonthlyFocusLeaderboard from './monthlyFocus/MonthlyFocusLeaderboard';
import AboutFeatureCTA from '../components/marketing/AboutFeatureCTA';
import UserAvatar from '../components/UserAvatar';
import '../css/social-hub.css';
import { t as tr } from '../i18n/LanguageContext';

// ── helpers ──────────────────────────────────────────────────────────────────
function initials(name) {
  return (name || '?')[0].toUpperCase();
}

const TIER_META = {
  none:       { label: tr('No tier yet'),  tone: 'muted' },
  mentor:     { label: tr('⭐ Mentor'),     tone: 'accent' },
  ambassador: { label: tr('🌟 Ambassador'), tone: 'accent-2' },
};

const AVATAR_META = {
  none:   { label: tr('No unlock yet'),    tone: 'muted' },
  basic:  { label: tr('🖼️ Basic Avatars'), tone: 'accent' },
  custom: { label: tr('📷 Custom Photo'),  tone: 'success' },
  '3d':   { label: tr('🎭 3D Models'),     tone: 'accent-2' },
};

const MEDALS = ['🥇', '🥈', '🥉'];

function Loading() {
  return <div className="soc-loading" role="status" aria-label={tr('Loading…')}><span className="ui-spinner" /></div>;
}

function Empty({ icon, children, action }) {
  return (
    <div className="ui-empty">
      {icon && <div className="ui-empty-icon" aria-hidden>{icon}</div>}
      <p className="ui-text-small">{children}</p>
      {action}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  SHARED PIECES
// ════════════════════════════════════════════════════════════════════════════
// Avatar — the shared UserAvatar (photo / basic / 3D / initials) with an
// optional online dot. The wrapper takes the avatar's own size.
function PlayerAvatar({ user, name, size = 40, online }) {
  return (
    <span className="soc-ava">
      <UserAvatar user={user} displayName={name} size={size} />
      {online && <span className="soc-ava-dot" aria-label={tr('online')} />}
    </span>
  );
}

function RankBadge({ rank }) {
  return rank <= 3
    ? <span className="soc-rank is-medal">{MEDALS[rank - 1]}</span>
    : <span className="soc-rank">{rank}</span>;
}

function LeaderRow({ rank, name, sub, score, scoreLabel, tone = 'accent', user, avatarSize = 36, username, displayName, userId, highlight }) {
  // With player identifiers, render through PlayerName so the supporter
  // badge appears; otherwise fall back to the plain name.
  const canBadge = username != null || displayName != null || userId != null;
  return (
    <div className={`soc-row${highlight ?? rank === 1 ? ' is-top' : ''}`} data-tone={tone}>
      <RankBadge rank={rank} />
      {avatarSize > 0 && <PlayerAvatar user={user} name={name} size={avatarSize} />}
      <div className="soc-row-info">
        <div className="soc-row-name" title={typeof name === 'string' ? name : undefined}>
          {canBadge
            ? <PlayerName linkToProfile displayName={displayName ?? (typeof name === 'string' ? name : undefined)} username={username} userId={userId} />
            : name}
        </div>
        {sub && <div className="soc-row-sub">{sub}</div>}
      </div>
      {score != null && (
        <div className="soc-score">
          {score}{scoreLabel && <span className="soc-score-unit">{scoreLabel}</span>}
        </div>
      )}
    </div>
  );
}

function PanelHead({ icon, title, subtitle, live }) {
  return (
    <div className="soc-phead">
      <div className="soc-phead-icon" aria-hidden>{icon}</div>
      <div className="soc-phead-text">
        <h2 className="soc-phead-title">
          {title}
          {live && <span className="soc-live">{tr("LIVE")}</span>}
        </h2>
        {subtitle && <p className="soc-phead-sub">{subtitle}</p>}
      </div>
    </div>
  );
}

function ArenaLeaderCol({ icon, title, rows, tone, showRating = false, startRank = 0 }) {
  return (
    <div className="soc-arena">
      <div className="soc-arena-head"><span aria-hidden>{icon}</span>{title}</div>
      {rows.length === 0 ? (
        <p className="soc-none">{tr("No tournaments this week")}</p>
      ) : (
        <div className="soc-list">
          {rows.map((r, i) => (
            <LeaderRow
              key={r._id || i}
              rank={startRank + i + 1}
              name={r.displayName || r.username || tr('Player')}
              displayName={r.displayName}
              username={r.username}
              userId={r._id || r.userId}
              // Rating-bearing cards show the player's category Elo under the name.
              sub={showRating ? `${r.rating ?? '—'}` : undefined}
              score={r.score}
              scoreLabel="pts"
              tone={tone}
              user={r}
              avatarSize={28}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  PLAYERS TAB
// ════════════════════════════════════════════════════════════════════════════
const EMPTY_ARENA = { bullet: [], blitz: [], rapid: [], teamBullet: [], teamBlitz: [], teamRapid: [], chess960: [], marathon: [] };

function PlayersTab() {
  const navigate = useNavigate();
  const [active, setActive]   = useState([]);
  const [daily, setDaily]     = useState([]);
  const [arena, setArena]     = useState(EMPTY_ARENA);
  const [arenaTab, setArenaTab] = useState('standard'); // best-arena card active tab
  const [adminFocusId, setAdminFocusId] = useState(null); // active admin Monthly Focus
  const [loading, setLoading] = useState(true);

  // ── Player search ──────────────────────────────────────────────────────────
  const [search, setSearch]   = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get(`/api/friends/search?q=${encodeURIComponent(q)}`);
        setResults(Array.isArray(res.data) ? res.data : []);
      } catch { setResults([]); }
      finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const openProfile = (u) => {
    navigate(`/player/${encodeURIComponent(u.displayName || u.username)}`);
  };

  // Lightweight poll just for the daily-puzzle ratings so they update in real time
  const fetchDaily = useCallback(async () => {
    try {
      const r = await api.get('/api/public/leaderboard/daily-puzzle');
      return Array.isArray(r.data) ? r.data : [];
    } catch { return null; }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get('/api/social/most-active').then(r => r.data).catch(() => []),
      fetchDaily(),
      api.get('/api/social/arena-weekly-leaders').then(r => r.data).catch(() => EMPTY_ARENA),
      api.get('/api/public/monthly-focus/current').then(r => r.data).catch(() => null),
    ]).then(([a, d, ar, mf]) => {
      if (!alive) return;
      setActive(Array.isArray(a) ? a : []);
      setDaily(Array.isArray(d) ? d : []);
      setArena(ar || EMPTY_ARENA);
      // Pick the admin-run Monthly Focus (same logic as the old homepage card).
      const all = mf ? (mf.focuses || (mf.focus ? [mf.focus] : [])) : [];
      const adminFocus = all.find(f => f.createdBy?.role === 'admin' || !f.createdBy);
      if (adminFocus) setAdminFocusId(adminFocus._id);
    }).finally(() => { if (alive) setLoading(false); });

    // Refresh daily-puzzle ratings every 20s for near real-time updates
    const id = setInterval(async () => {
      const d = await fetchDaily();
      if (alive && d) setDaily(d);
    }, 20000);

    return () => { alive = false; clearInterval(id); };
  }, [fetchDaily]);

  if (loading) return <Loading />;

  const { bullet = [], blitz = [], rapid = [], teamBullet = [], teamBlitz = [], teamRapid = [], chess960 = [], marathon = [] } = arena || {};

  const ARENA_TABS = [
    { id: 'standard', label: tr('Standard Arena'),        icon: '⚔️' },
    { id: 'team',     label: tr('Team Battle'),           icon: '🛡️' },
    { id: 'chess960', label: tr('Chess960'),              icon: '♟️' },
    { id: 'marathon', label: tr('Bullet Blitz Marathon'), icon: '💥' },
  ];

  const solverRow = (u, i, offset) => (
    <LeaderRow
      key={u.username || (i + offset)}
      rank={u.rank || i + offset + 1}
      name={u.displayName || u.username}
      displayName={u.displayName}
      username={u.username}
      userId={u._id || u.userId}
      sub={u.todayDelta ? tr("▲ +{todayDelta} today", { todayDelta: u.todayDelta }) : tr('puzzle rating')}
      score={u.rating}
      tone="accent"
      user={u}
    />
  );

  return (
    <>
      {/* ── Player search ── */}
      <div className="soc-search">
        <input
          className="ui-input"
          type="search"
          placeholder={tr("🔍 Search players by name or @username…")}
          aria-label={tr("Search players")}
          value={search}
          onChange={e => setSearch(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {search.trim().length >= 2 && (
          <div className="soc-search-results">
            {searching ? (
              <p className="soc-none">{tr("Searching…")}</p>
            ) : results.length === 0 ? (
              <p className="soc-none">{tr("No players found.")}</p>
            ) : (
              results.map(u => (
                <button key={u._id} type="button" className="soc-search-row" onClick={() => openProfile(u)}>
                  <PlayerAvatar user={u} size={34} />
                  <span className="soc-row-info">
                    <span className="soc-row-name" title={u.displayName}>
                      <PlayerName displayName={u.displayName} username={u.username} userId={u._id} />
                    </span>
                    {/* Never the username (it is private): display name + friend count only. */}
                    <span className="soc-row-sub">{u.friendCount || 0} {u.friendCount === 1 ? tr("friend") : tr("friends")}</span>
                  </span>
                  <span className="soc-search-go">{tr("View →")}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="soc-players">

        {/* ── Most Active Users ── */}
        <aside className="ui-card soc-card" data-tone="danger">
          <PanelHead icon="🔥" title={tr("Most Active")} subtitle={tr("Busiest players this week")} />
          {active.length === 0 ? (
            <p className="soc-none">{tr("No activity yet this week.")}</p>
          ) : (
            <div className="soc-list">
              {active.slice(0, 15).map((u, i) => (
                <div key={u._id || i} className={`soc-row${i === 0 ? ' is-top' : ''}`}>
                  <span className="soc-rank">{i + 1}</span>
                  <PlayerAvatar user={u} size={36} online={u.isOnline} />
                  <div className="soc-row-info">
                    <div className="soc-row-name" title={u.displayName || u.username || ''}>
                      <PlayerName linkToProfile displayName={u.displayName} username={u.username} userId={u._id} />
                    </div>
                    <div className="soc-row-sub">
                      {u.isOnline
                        ? <span className="soc-online">{tr("● online")}</span>
                        : tr("this week")}
                    </div>
                  </div>
                  <div className="soc-tally">
                    <span className="soc-tally-n">{u.activityCount}</span>
                    <span className="soc-tally-l">{tr("actions")}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* ── Best Players ── */}
        <div className="soc-best">

          {/* Top 10 Daily Puzzle Solvers — two columns of five */}
          <section className="ui-card soc-card" data-tone="accent">
            <PanelHead icon="🧩" title={tr("Top Puzzle Solvers")} subtitle={tr("Highest-rated real players · updates live")} live />
            {daily.length === 0 ? (
              <p className="soc-none">{tr("No solvers yet.")}</p>
            ) : (
              <div className="soc-split">
                <div className="soc-list">{daily.slice(0, 5).map((u, i) => solverRow(u, i, 0))}</div>
                <div className="soc-list">{daily.slice(5, 10).map((u, i) => solverRow(u, i, 5))}</div>
              </div>
            )}
          </section>

          {/* Best Racers (shared component) */}
          <section className="ui-card soc-card" data-tone="success">
            <PanelHead icon="🏁" title={tr("Best Racers")} subtitle={tr("Top scores across race formats")} />
            <div className="soc-embed"><BestRacers compact /></div>
          </section>

          <div className="soc-cta">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/arenatournament')}>{tr("🏆 Browse Tournaments")}</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/race')}>{tr("⚡ Start a Race")}</button>
          </div>
        </div>

        {/* Monthly Focus — Top Players (full width) */}
        <section className="ui-card soc-card soc-full" data-tone="warning">
          <PanelHead icon="🏆" title={tr("Monthly Focus — Top Players")} subtitle={tr("This month's focus-challenge leaders")} />
          <div className="soc-embed">
            <MonthlyFocusLeaderboard compact limit={5} focusId={adminFocusId} />
          </div>
          <div className="soc-center">
            <Link to="/monthly-focus/leaderboard" className="ui-btn ui-btn-secondary">
              {tr("View full leaderboard →")}
            </Link>
          </div>
        </section>

        {/* Best Arena Players This Week — full width, 4 tabs */}
        <section className="ui-card soc-card soc-full" data-tone="accent-2">
          <PanelHead icon="🏆" title={tr("Best Arena Players — This Week")} subtitle={tr("Top point-scorers in this week's tournaments")} />

          <div className="soc-seg" role="group" aria-label={tr("Arena type")}>
            {ARENA_TABS.map(t => (
              <button
                key={t.id}
                type="button"
                className="soc-seg-btn"
                aria-pressed={arenaTab === t.id}
                onClick={() => setArenaTab(t.id)}
              >
                <span aria-hidden>{t.icon}</span>{t.label}
              </button>
            ))}
          </div>

          {arenaTab === 'standard' && (
            // Standard arena split into 3 time-control cards, each with its
            // own category rating (bullet / blitz / rapid).
            <div className="soc-arena-grid">
              <ArenaLeaderCol icon="🚀" title={tr("Bullet Arena")} rows={bullet} tone="danger"  showRating />
              <ArenaLeaderCol icon="⚡" title={tr("Blitz Arena")}  rows={blitz}  tone="accent"  showRating />
              <ArenaLeaderCol icon="⏱️" title={tr("Rapid Arena")}  rows={rapid}  tone="success" showRating />
            </div>
          )}
          {arenaTab === 'team' && (
            <div className="soc-arena-grid">
              <ArenaLeaderCol icon="🚀" title={tr("Bullet Team")} rows={teamBullet} tone="danger"  showRating />
              <ArenaLeaderCol icon="⚡" title={tr("Blitz Team")}  rows={teamBlitz}  tone="accent"  showRating />
              <ArenaLeaderCol icon="⏱️" title={tr("Rapid Team")}  rows={teamRapid}  tone="success" showRating />
            </div>
          )}
          {arenaTab === 'chess960' && (
            // Top 15 (users + bots), 3 cards of 5, continuous ranks. No rating.
            <div className="soc-arena-grid">
              <ArenaLeaderCol icon="♟️" title={tr("Top 1–5")}   rows={chess960.slice(0, 5)}   tone="accent-2" startRank={0} />
              <ArenaLeaderCol icon="♟️" title={tr("Top 6–10")}  rows={chess960.slice(5, 10)}  tone="accent-2" startRank={5} />
              <ArenaLeaderCol icon="♟️" title={tr("Top 11–15")} rows={chess960.slice(10, 15)} tone="accent-2" startRank={10} />
            </div>
          )}
          {arenaTab === 'marathon' && (
            <div className="soc-arena-grid">
              <ArenaLeaderCol icon="💥" title={tr("Top 1–5")}   rows={marathon.slice(0, 5)}   tone="warning" startRank={0} />
              <ArenaLeaderCol icon="💥" title={tr("Top 6–10")}  rows={marathon.slice(5, 10)}  tone="warning" startRank={5} />
              <ArenaLeaderCol icon="💥" title={tr("Top 11–15")} rows={marathon.slice(10, 15)} tone="warning" startRank={10} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  INVITE TAB
// ════════════════════════════════════════════════════════════════════════════
const AVATAR_TIERS = [
  { need: 0,  icon: '🔒', label: tr('No unlock yet'), tone: 'muted',    tier: 'none'   },
  { need: 5,  icon: '🖼️', label: tr('Basic'),         tone: 'accent',   tier: 'basic'  },
  { need: 15, icon: '📷', label: tr('Custom Photo'),  tone: 'success',  tier: 'custom' },
  { need: 45, icon: '🎭', label: tr('3D Model'),      tone: 'accent-2', tier: '3d'     },
];

const HOW_IT_WORKS = [
  tr('Copy your unique invite link and share it with friends.'),
  tr('They sign up using your link — you see them instantly in the list above.'),
  tr('When they play 10+ games or solve 10+ puzzles they become Active.'),
  tr('5 active invites = ⭐ Mentor tier. 25 active invites = 🌟 Ambassador.'),
  tr('Invite milestones also unlock avatar customization tiers.'),
];

function InviteTab({ user }) {
  const [myData, setMyData]     = useState(null);
  const [leaderboard, setLb]    = useState([]);
  const [invites, setInvites]   = useState([]);
  const [copied, setCopied]     = useState(false);
  const [loading, setLoading]   = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [me, lb, inv] = await Promise.all([
        api.get('/api/referral/me'),
        api.get('/api/referral/leaderboard'),
        api.get('/api/referral/invites'),
      ]);
      setMyData(me.data);
      setLb(lb.data);
      setInvites(inv.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const copyLink = async () => {
    if (!myData?.referralLink) return;
    await navigator.clipboard.writeText(myData.referralLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (loading) return <Loading />;

  const total       = myData?.totalReferrals   ?? 0;
  const active      = myData?.activeReferrals  ?? 0;
  const quality     = myData?.inviteQualityScore ?? 0;
  const mentorTier  = myData?.mentorTier        ?? 'none';
  const avatarTier  = myData?.unlockedAvatarTier ?? 'none';
  const tierMeta    = TIER_META[mentorTier]  || TIER_META.none;
  const avatarMeta  = AVATAR_META[avatarTier] || AVATAR_META.none;

  const nextMentorAt  = mentorTier === 'none' ? 5 : mentorTier === 'mentor' ? 25 : null;
  const mentorPct     = nextMentorAt ? Math.min((active / nextMentorAt) * 100, 100) : 100;
  const nextAvatarAt  = avatarTier === 'none' ? 5 : avatarTier === 'basic' ? 15 : avatarTier === 'custom' ? 45 : null;
  const avatarPct     = nextAvatarAt ? Math.min((total / nextAvatarAt) * 100, 100) : 100;

  return (
    <div className="soc-invite">

      {/* ── Leaderboard ── */}
      <aside className="ui-card soc-card soc-invite-side">
        <h2 className="soc-card-title">{tr("🏆 Top Inviters")}</h2>
        {leaderboard.length === 0 ? (
          <p className="soc-none">{tr("No entries yet")}</p>
        ) : (
          <div className="soc-list">
            {leaderboard.slice(0, 25).map((entry, i) => {
              const isMe = entry.username === user?.username;
              return (
                <LeaderRow
                  key={entry._id || i}
                  rank={i + 1}
                  name={<><PlayerName displayName={entry.displayName} username={entry.username} userId={entry._id} />{isMe ? tr(' (you)') : ''}</>}
                  score={entry.activeReferrals}
                  avatarSize={0}
                  highlight={isMe}
                />
              );
            })}
          </div>
        )}
      </aside>

      {/* ── Main ── */}
      <div className="soc-invite-main">

        {/* Referral link */}
        <section className="ui-card soc-card">
          <h2 className="soc-card-title">{tr("Your Invite Link")}</h2>
          <div className="soc-ref">
            <span className="soc-ref-link">{myData?.referralLink || '—'}</span>
            <button type="button" className="ui-btn ui-btn-primary" onClick={copyLink}>
              {copied ? tr('✓ Copied!') : tr('📋 Copy')}
            </button>
          </div>
          <p className="ui-hint">
            {tr("Share this link — when someone signs up through it and becomes active, you earn rewards.")}
          </p>
        </section>

        {/* Stats */}
        <div className="soc-stats">
          <div className="ui-stat">
            <p className="ui-stat-value">{total}</p>
            <p className="ui-stat-label">{tr("Total Invited")}</p>
          </div>
          <div className="ui-stat">
            <p className="ui-stat-value" data-tone="success">{active}</p>
            <p className="ui-stat-label">{tr("Active")}</p>
          </div>
          <div className="ui-stat">
            <p className="ui-stat-value" data-tone="accent-2">{quality}</p>
            <p className="ui-stat-label">{tr("Quality Score")}</p>
          </div>
        </div>

        {/* Mentor tier */}
        <section className="ui-card soc-card">
          <h2 className="soc-card-title">{tr("Mentor Status")}</h2>
          <div className="soc-between">
            <span className="soc-tier" data-tone={tierMeta.tone}>{tierMeta.label}</span>
            {nextMentorAt && <span className="soc-meta">{active} / {nextMentorAt} {tr("active")}</span>}
          </div>
          {nextMentorAt ? (
            <div className="soc-progress" role="progressbar" aria-valuenow={Math.round(mentorPct)} aria-valuemin={0} aria-valuemax={100}>
              {/* width is data (progress), the one inline style on this page */}
              <div className="soc-progress-fill" style={{ width: `${mentorPct}%` }} />
            </div>
          ) : (
            <p className="soc-tone-text" data-tone="success">{tr("Maximum tier reached! 🌟")}</p>
          )}
          <div className="soc-notes">
            <span>{tr("⭐ Mentor → 5 active invites")}</span>
            <span>{tr("🌟 Ambassador → 25 active invites")}</span>
          </div>
        </section>

        {/* Avatar tier */}
        <section className="ui-card soc-card">
          <h2 className="soc-card-title">{tr("Avatar Unlocks")}</h2>
          <div className="soc-between">
            <p className="soc-tone-text" data-tone={avatarMeta.tone}>{avatarMeta.label}</p>
            {nextAvatarAt && <span className="soc-meta">{total} / {nextAvatarAt} {tr("invited")}</span>}
          </div>
          {nextAvatarAt ? (
            <div className="soc-progress" role="progressbar" aria-valuenow={Math.round(avatarPct)} aria-valuemin={0} aria-valuemax={100}>
              <div className="soc-progress-fill is-alt" style={{ width: `${avatarPct}%` }} />
            </div>
          ) : (
            <p className="soc-tone-text" data-tone="accent-2">{tr("All avatar tiers unlocked! 🎭")}</p>
          )}
          <div className="soc-tiers">
            {AVATAR_TIERS.map(({ need, icon, label, tone, tier }) => {
              const unlocked = tier === 'none' ? avatarTier === 'none' : total >= need;
              const isCurrent = avatarTier === tier;
              const cls = `soc-tier-row${isCurrent ? ' is-current' : ''}${!unlocked ? ' is-locked' : ''}`;
              return (
                <div key={tier} className={cls} data-tone={tone}>
                  <span className="soc-tier-icon" aria-hidden>{icon}</span>
                  <div className="soc-row-info">
                    <div className="soc-tier-name">{label}</div>
                    {need > 0 && (
                      <div className="soc-tier-need">{need} {tr("invited")} {unlocked ? '✓' : ''}</div>
                    )}
                  </div>
                  {isCurrent && <span className="soc-tier-now">{tr("Current")}</span>}
                </div>
              );
            })}
          </div>
        </section>

        {/* Invited list */}
        <section className="ui-card soc-card">
          <h2 className="soc-card-title">{tr("People You Invited (")}{invites.length})</h2>
          {invites.length === 0 ? (
            <Empty icon="📬">{tr("No one yet — share your link!")}</Empty>
          ) : (
            invites.map((inv, i) => (
              <div key={inv.id || i} className="soc-person">
                <span className="soc-initial" aria-hidden>{initials(inv.user?.displayName || inv.user?.username || 'User')}</span>
                <div className="soc-person-info">
                  <div className="soc-name">
                    {inv.user ? <PlayerName displayName={inv.user.displayName} username={inv.user.username} userId={inv.user._id} /> : tr('Deleted User')}
                  </div>
                </div>
                {inv.status === 'active'
                  ? <span className="ui-badge ui-badge-success">{tr('✓ Active')}</span>
                  : inv.status === 'request_pending'
                    ? <span className="ui-badge ui-badge-accent">{tr('📜 Requested')}</span>
                    : <span className="ui-badge ui-badge-warning">{tr('⏳ Pending')}</span>}
              </div>
            ))
          )}
        </section>

        {/* How it works */}
        <section className="ui-card soc-card">
          <h2 className="soc-card-title">{tr("How It Works")}</h2>
          <ol className="soc-steps">
            {HOW_IT_WORKS.map((text, i) => (
              <li key={i} className="soc-step">
                <span className="soc-step-num">{i + 1}</span>
                <p className="soc-step-text">{text}</p>
              </li>
            ))}
          </ol>
        </section>

      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  FRIENDS TAB
// ════════════════════════════════════════════════════════════════════════════
const FRIEND_TABS = [
  { id: 'friends',  label: tr('My Friends') },
  { id: 'requests', label: tr('Requests') },
  { id: 'find',     label: tr('Find People') },
];
const ONLINE_MS = 5 * 60 * 1000; // 5 minutes = "online"

function FriendsTab() {
  const navigate = useNavigate();
  const [subTab, setSubTab]       = useState('friends');
  const [friends, setFriends]     = useState([]);
  const [requests, setRequests]   = useState([]);
  const [search, setSearch]       = useState('');
  const [results, setResults]     = useState([]);
  const [statusMap, setStatusMap] = useState({});
  const [timer, setTimer]         = useState(null);

  const fetchFriends = useCallback(async () => {
    try {
      const [f, r] = await Promise.all([
        api.get('/api/friends'),
        api.get('/api/friends/requests'),
      ]);
      setFriends(f.data);
      setRequests(r.data);
    } catch (err) { console.error(err); }
  }, []);

  useEffect(() => { fetchFriends(); }, [fetchFriends]);

  // Debounced search
  useEffect(() => {
    if (timer) clearTimeout(timer);
    if (!search.trim() || search.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      try {
        const res = await api.get(`/api/friends/search?q=${encodeURIComponent(search.trim())}`);
        setResults(res.data);
        const map = {};
        await Promise.all(res.data.map(async u => {
          try { const s = await api.get(`/api/friends/status/${u._id}`); map[u._id] = s.data; } catch { /* skip: status stays unknown */ }
        }));
        setStatusMap(map);
      } catch (err) { console.error(err); }
    }, 350);
    setTimer(t);
  }, [search]); // eslint-disable-line

  const sendRequest = async (userId) => {
    try {
      const res = await api.post('/api/friends/request', { userId });
      setStatusMap(prev => ({ ...prev, [userId]: { status: 'pending', iAmRequester: true, friendshipId: res.data.friendshipId } }));
    } catch (err) { alert(err.response?.data?.message || tr('Failed to send request')); }
  };

  const acceptRequest = async (id) => {
    try { await api.post(`/api/friends/accept/${id}`); await fetchFriends(); }
    catch (err) { alert(err.response?.data?.message || tr('Failed')); }
  };

  const declineRequest = async (id) => {
    try { await api.post(`/api/friends/decline/${id}`); setRequests(p => p.filter(r => r.friendshipId !== id)); }
    catch (err) { alert(err.response?.data?.message || tr('Failed')); }
  };

  const unfriend = async (id) => {
    if (!window.confirm(tr('Remove this friend?'))) return;
    try { await api.delete(`/api/friends/${id}`); setFriends(p => p.filter(f => f.friendshipId !== id)); }
    catch (err) { alert(err.response?.data?.message || tr('Failed')); }
  };

  return (
    <section className="ui-card soc-card">

      {/* Sub-tabs */}
      <div className="soc-seg" role="group" aria-label={tr("Friends")}>
        {FRIEND_TABS.map(t => (
          <button key={t.id} type="button" className="soc-seg-btn" aria-pressed={subTab === t.id} onClick={() => setSubTab(t.id)}>
            {t.label}
            {t.id === 'requests' && requests.length > 0 && <span className="soc-count">{requests.length}</span>}
          </button>
        ))}
      </div>

      {/* My Friends */}
      {subTab === 'friends' && (
        friends.length === 0 ? (
          <Empty icon="👋">{tr("No friends yet.")} {tr("Use \"Find People\" to add friends!")}</Empty>
        ) : (
          friends.map(f => {
            const isOnline = f.user?.lastActivity && (Date.now() - new Date(f.user.lastActivity)) < ONLINE_MS;
            return (
              <div key={f.friendshipId} className="soc-person">
                <PlayerAvatar user={f.user} size={42} online={isOnline} />
                <div className="soc-person-info">
                  <div className="soc-name">
                    <PlayerName displayName={f.user?.displayName} username={f.user?.username} userId={f.user?._id} />
                    {isOnline && <span className="soc-online">{tr("● online")}</span>}
                  </div>
                </div>
                <div className="soc-actions">
                  <button
                    type="button"
                    className="ui-btn ui-btn-primary ui-btn-sm"
                    title={tr("Play a private game with this friend")}
                    onClick={() => navigate('/games?friend=1')}
                  >{tr("🔥 Play")}</button>
                  <button
                    type="button"
                    className="ui-btn ui-btn-secondary ui-btn-sm"
                    title={tr("Open chat")}
                    onClick={() => navigate(`/social/chat?userId=${f.user?._id}`)}
                  >{tr("💬 Chat")}</button>
                  <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => unfriend(f.friendshipId)}>{tr("Unfriend")}</button>
                </div>
              </div>
            );
          })
        )
      )}

      {/* Requests */}
      {subTab === 'requests' && (
        requests.length === 0 ? (
          <Empty icon="📭">{tr("No pending friend requests.")}</Empty>
        ) : (
          requests.map(r => (
            <div key={r.friendshipId} className="soc-person">
              <PlayerAvatar user={r.user} size={42} />
              <div className="soc-person-info">
                <div className="soc-name"><PlayerName displayName={r.user?.displayName} username={r.user?.username} userId={r.user?._id} /></div>
              </div>
              <div className="soc-actions">
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => acceptRequest(r.friendshipId)}>{tr("Accept")}</button>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => declineRequest(r.friendshipId)}>{tr("Decline")}</button>
              </div>
            </div>
          ))
        )
      )}

      {/* Find People */}
      {subTab === 'find' && (
        <>
          <input
            type="search"
            placeholder={tr("Search by username or display name…")}
            aria-label={tr("Search people")}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="ui-input soc-mb"
            autoFocus
          />
          {search.trim().length > 0 && search.trim().length < 2 && (
            <p className="ui-hint">{tr("Type at least 2 characters…")}</p>
          )}
          {results.map(u => {
            const st = statusMap[u._id];
            return (
              <div key={u._id} className="soc-person">
                <PlayerAvatar user={u} size={42} />
                <div className="soc-person-info">
                  <div className="soc-name"><PlayerName displayName={u.displayName} username={u.username} userId={u._id} /></div>
                  <div className="soc-sub">{u.friendCount || 0} {tr("friends")}</div>
                </div>
                {!st || st.status === 'none' ? (
                  <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => sendRequest(u._id)}>{tr("+ Add")}</button>
                ) : st.status === 'accepted' ? (
                  <span className="ui-badge ui-badge-success">{tr("✓ Friends")}</span>
                ) : st.status === 'pending' ? (
                  <span className="ui-badge ui-badge-warning">{st.iAmRequester ? tr('Sent') : tr('Respond ↑')}</span>
                ) : null}
              </div>
            );
          })}
          {search.trim().length >= 2 && results.length === 0 && (
            <p className="soc-none">{tr("No users found.")}</p>
          )}
        </>
      )}
    </section>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  CLUBS TAB
// ════════════════════════════════════════════════════════════════════════════
function ClubCard({ club, mine, showMemberChip, onOpen }) {
  return (
    <button type="button" className={`ui-card ui-card-interactive soc-club${mine ? ' is-mine' : ''}`} onClick={onOpen}>
      <span className="soc-club-head">
        <span className="soc-club-name">{club.name}</span>
        {showMemberChip && <span className="ui-badge ui-badge-accent">{tr("✓ Member")}</span>}
      </span>
      <span className="soc-club-desc">{club.description || tr('No description')}</span>
      <span className="soc-club-meta">👥 {club.memberCount} {tr("members")}</span>
    </button>
  );
}

function ClubsTab() {
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch]         = useState('');
  const [clubs, setClubs]           = useState([]);
  const [myClubs, setMyClubs]       = useState([]);
  const [total, setTotal]           = useState(0);
  const [page, setPage]             = useState(1);
  const [pages, setPages]           = useState(1);
  const [loading, setLoading]       = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin]     = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', description: '', isPrivate: false });
  const [joinCode, setJoinCode]     = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Auto-open join modal when invite link contains ?code=
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    if (code) {
      setJoinCode(code.toUpperCase());
      setShowJoin(true);
      // Remove ?code= from URL without reloading
      window.history.replaceState({}, '', location.pathname);
    }
  }, [location.search]);

  const fetchClubs = useCallback(async () => {
    setLoading(true);
    try {
      const [all, mine] = await Promise.all([
        api.get(`/api/clubs?search=${encodeURIComponent(search)}&page=${page}`),
        api.get('/api/clubs/mine'),
      ]);
      setClubs(all.data.clubs);
      setTotal(all.data.total);
      setPages(all.data.pages);
      setMyClubs(mine.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [search, page]);

  useEffect(() => { fetchClubs(); }, [fetchClubs]);
  useEffect(() => { setPage(1); }, [search]);

  const createClub = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/clubs', createForm);
      setShowCreate(false);
      setCreateForm({ name: '', description: '', isPrivate: false });
      navigate(`/clubs/${res.data.club._id}`);
    } catch (err) { alert(err.response?.data?.message || tr('Failed to create club')); }
    finally { setSubmitting(false); }
  };

  const joinClub = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/api/clubs/join', { joinCode: joinCode.trim() });
      setShowJoin(false);
      setJoinCode('');
      navigate(`/clubs/${res.data.clubId}`);
    } catch (err) { alert(err.response?.data?.message || tr('Invalid join code')); }
    finally { setSubmitting(false); }
  };

  return (
    <>
      {/* Action bar */}
      <div className="soc-toolbar">
        <input
          type="search"
          placeholder={tr("Search clubs…")}
          aria-label={tr("Search clubs…")}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="ui-input"
        />
        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowJoin(true)}>{tr("🔑 Join with Code")}</button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => setShowCreate(true)}>{tr("+ Create Club")}</button>
      </div>

      {/* My Clubs */}
      {myClubs.length > 0 && (
        <>
          <h2 className="soc-section">{tr("My Clubs")}</h2>
          <div className="soc-clubs">
            {myClubs.map(c => (
              <ClubCard key={c._id} club={c} mine onOpen={() => navigate(`/clubs/${c._id}`)} />
            ))}
          </div>
        </>
      )}

      {/* Browse */}
      <h2 className="soc-section">
        {tr("Browse Clubs")}
        {total > 0 && <span className="soc-section-count">({total})</span>}
      </h2>

      {loading ? (
        <Loading />
      ) : clubs.length === 0 ? (
        <Empty
          icon="🏰"
          action={<button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setShowCreate(true)}>{tr("Create the first one!")}</button>}
        >
          {tr("No clubs found.")}
        </Empty>
      ) : (
        <>
          <div className="soc-clubs">
            {clubs.map(c => (
              <ClubCard key={c._id} club={c} mine={c.isMember} showMemberChip={c.isMember} onOpen={() => navigate(`/clubs/${c._id}`)} />
            ))}
          </div>
          {pages > 1 && (
            <nav className="soc-pag" aria-label={tr("Pages")}>
              {Array.from({ length: pages }, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  type="button"
                  className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon"
                  aria-current={p === page ? 'page' : undefined}
                  onClick={() => setPage(p)}
                >{p}</button>
              ))}
            </nav>
          )}
        </>
      )}

      {/* Create Club Modal */}
      {showCreate && (
        <div className="soc-modal-bg" onClick={() => setShowCreate(false)}>
          <div className="ui-card soc-modal" role="dialog" aria-modal="true" aria-labelledby="soc-create-title" onClick={e => e.stopPropagation()}>
            <h2 className="ui-card-title" id="soc-create-title">{tr("Create a Club")}</h2>
            <p className="ui-text-small">{tr("Give your club a name and an optional description.")}</p>
            <form onSubmit={createClub} className="soc-form">
              <input
                placeholder={tr("Club name *")}
                aria-label={tr("Club name *")}
                value={createForm.name}
                onChange={e => setCreateForm({ ...createForm, name: e.target.value })}
                className="ui-input"
                required
                maxLength={50}
              />
              <textarea
                placeholder={tr("Description (optional)")}
                aria-label={tr("Description (optional)")}
                value={createForm.description}
                onChange={e => setCreateForm({ ...createForm, description: e.target.value })}
                className="ui-textarea"
                maxLength={300}
              />
              {/* Visibility */}
              <div>
                <span className="ui-label">{tr("Visibility")}</span>
                <div className="ui-choice-group">
                  <button
                    type="button"
                    className="ui-choice"
                    aria-pressed={!createForm.isPrivate}
                    onClick={() => setCreateForm(f => ({ ...f, isPrivate: false }))}
                  >
                    <span className="ui-choice-title">🌍 {tr("Public")}</span>
                    <span className="ui-choice-sub">{tr("Anyone can find & join")}</span>
                  </button>
                  <button
                    type="button"
                    className="ui-choice"
                    aria-pressed={createForm.isPrivate}
                    onClick={() => setCreateForm(f => ({ ...f, isPrivate: true }))}
                  >
                    <span className="ui-choice-title">🔒 {tr("Private")}</span>
                    <span className="ui-choice-sub">{tr("Invite link only")}</span>
                  </button>
                </div>
              </div>
              <div className="soc-modal-actions">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowCreate(false)}>{tr("Cancel")}</button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={submitting}>
                  {submitting ? tr('Creating…') : tr('Create Club')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join Modal */}
      {showJoin && (
        <div className="soc-modal-bg" onClick={() => setShowJoin(false)}>
          <div className="ui-card soc-modal" role="dialog" aria-modal="true" aria-labelledby="soc-join-title" onClick={e => e.stopPropagation()}>
            <h2 className="ui-card-title" id="soc-join-title">{tr("Join with Code")}</h2>
            <p className="ui-text-small">{tr("Enter the 8-character code shared by a club member.")}</p>
            <form onSubmit={joinClub} className="soc-form">
              <input
                placeholder={tr("JOIN CODE")}
                aria-label={tr("JOIN CODE")}
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase())}
                className="ui-input soc-code"
                required
              />
              <div className="soc-modal-actions">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowJoin(false)}>{tr("Cancel")}</button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={submitting}>
                  {submitting ? tr('Joining…') : tr('Join Club')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

// ════════════════════════════════════════════════════════════════════════════
//  MAIN — Social Hub Page
// ════════════════════════════════════════════════════════════════════════════
const TABS = [
  { id: 'players', label: tr('👤 Players'),          path: '/players' },
  { id: 'invite',  label: tr('🔓 Invite to Unlock'), path: '/invite'  },
  { id: 'friends', label: tr('👥 Friends'),          path: '/friends' },
  { id: 'clubs',   label: tr('🏰 Clubs'),            path: '/clubs'   },
];

const SUBTITLES = {
  players: tr("See who's most active and the best players across the app"),
  friends: tr('Add friends, accept requests, challenge them to races'),
  clubs:   tr('Create and join clubs to connect with your group'),
  invite:  tr('Invite players to unlock exclusive features and earn recognition'),
};

function NewsButton() {
  const navigate = useNavigate();
  // Newsletter is public (no login), so guests get the door too.
  return (
    <button type="button" className="ui-btn ui-btn-secondary" title={tr("What's new in Chess Nexus")} onClick={() => navigate('/newsletter')}>
      {tr("🆕 New Updates")}
    </button>
  );
}

export default function SocialHubPage() {
  const { pathname } = useLocation();
  const navigate     = useNavigate();
  const { user, unreadCount } = useAuth();

  const isGuest = user?.role === 'guest';

  // Most-active club (for the header pill). /api/clubs/mine returns clubs sorted
  // most-active first (by their chat's last-activity time), so [0] is the winner.
  const [topClub, setTopClub] = useState(null);
  useEffect(() => {
    if (isGuest) return;
    let alive = true;
    (async () => {
      try {
        const res = await api.get('/api/clubs/mine');
        if (alive && Array.isArray(res.data) && res.data.length) setTopClub(res.data[0]);
      } catch { /* silent — pill just won't show */ }
    })();
    return () => { alive = false; };
  }, [isGuest]);

  const activeTab = pathname.startsWith('/social/chat') ? 'chat'
                  : pathname.startsWith('/players')   ? 'players'
                  : pathname.startsWith('/friends')   ? 'friends'
                  : pathname.startsWith('/clubs')     ? 'clubs'
                  : pathname.startsWith('/invite')    ? 'invite'
                  : 'players'; // /social and default

  // On the Chat tab, show ONLY the chat box — no hub header, tabs or CTA.
  if (!isGuest && activeTab === 'chat') {
    return <div className="ui-theme soc-page soc-chat-page"><Chat /></div>;
  }

  return (
    <div className="ui-theme ui-page soc-page">
      <div className="ui-container">

        <div className="soc-head">
          <header className="ui-page-header">
            <p className="ui-eyebrow">{tr("Community")}</p>
            <div className="soc-title-row">
              <h1 className="ui-page-title">{tr("Social Hub")}</h1>
              {!isGuest && (
                <button type="button" className="soc-support" onClick={() => navigate('/nexus-supporter')}>
                  <span aria-hidden>♞</span>{tr("Support ChessNexus")}
                </button>
              )}
            </div>
            <p className="ui-page-subtitle">{SUBTITLES[activeTab]}</p>
          </header>

          <div className="soc-head-actions">
            {!isGuest && topClub && (
              <button
                type="button"
                className="ui-btn ui-btn-secondary soc-club-pill"
                title={`${tr('Jump to')} ${topClub.name}${topClub.monthlyMessages ? ` (${topClub.monthlyMessages} ${tr('messages')})` : ''}`}
                onClick={() => navigate(`/clubs/${topClub._id}`)}
              >
                <span aria-hidden>🏆</span>
                <span className="soc-club-pill-text">
                  <span className="soc-club-pill-label">{tr("Most active club")}</span>
                  <span className="soc-club-pill-name">{topClub.name}</span>
                </span>
              </button>
            )}
            <NewsButton />
            {!isGuest && (
              <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/social/chat')}>
                {tr("💬 Chat")}
                {unreadCount > 0 && <span className="soc-count">{unreadCount}</span>}
              </button>
            )}
          </div>
        </div>

        {isGuest ? (
          <>
            {/* Guests get a read-only look at the community — the Players tab
                (social proof). Friends / Clubs / Chat / Invite need an account. */}
            <div className="soc-guest">
              <p className="soc-guest-text">
                <span className="soc-guest-icon" aria-hidden>👋</span>
                <span>{tr("You're browsing as a guest. Create a free account to add friends, join clubs, chat, and climb these leaderboards yourself.")}</span>
              </p>
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => navigate('/login', { state: { message: tr('Create a free account to join the community.') } })}
              >
                {tr("Log In / Sign Up — It's Free")}
              </button>
            </div>
            <PlayersTab />
          </>
        ) : (
          <>
            <div className="ui-tablist soc-tabs" role="tablist" aria-label={tr("Social Hub")}>
              {TABS.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="ui-tabitem"
                  aria-selected={activeTab === tab.id}
                  onClick={() => navigate(tab.path)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'players' && <PlayersTab />}
            {activeTab === 'invite'  && <InviteTab user={user} />}
            {activeTab === 'friends' && <FriendsTab />}
            {activeTab === 'clubs'   && <ClubsTab />}
          </>
        )}

        <AboutFeatureCTA links={[{ label: tr("About Social Hub"), to: "/chess-community" }]} />
      </div>
    </div>
  );
}
