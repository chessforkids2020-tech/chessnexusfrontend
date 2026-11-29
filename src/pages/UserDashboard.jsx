// src/pages/UserDashboard.jsx
import React, { useEffect, useState, useRef } from "react";
import ReactDOM from "react-dom";
import ReactConfetti from 'react-confetti';
import api, { resolveApiAssetUrl } from '../api';
import AskCoachPanel from '../components/AskCoachPanel';
import ThemeScope from '../components/ThemeScope';
import { trackEvent } from '../lib/analytics';
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import './UserDashboard.css';
import DetailedRaceStatsModal from "../components/DetailedRaceStatsModal";
import ActivityTracker from "../components/ActivityTracker";
import BestRacers from "../components/BestRacers";
import AllGamesTab from "../components/dashboard/AllGamesTab";
import ActivityTab from "../components/dashboard/ActivityTab";
import GuideHub from '../components/dashboard/GuideHub';
import KnightBadge from "../components/KnightBadge";
import FoundingBadge from "../components/FoundingBadge";
import { useIsFoundingSupporter } from "../context/SupporterContext";
import UserAvatar from "../components/UserAvatar";
import StreakMilestoneModal from "../components/StreakMilestoneModal";
import StreakReminderModal from "../components/StreakReminderModal";
import CoffeeCta from "../components/CoffeeCta";
import { t as tr } from '../i18n/LanguageContext';

// ─── Badge Tracks: Starter → Gold → Platinum ────────────────────────────────
const TRACKS = [
  {
    id: 'puzzles', icon: '🧩', name: 'Daily Puzzles',
    badges: [
      { id: 'puzzle_starter', tier: 'starter', emoji: '🧩', name: tr('First Move'),      threshold: tr('Solve 1 puzzle') },
      { id: 'puzzle_gold',    tier: 'gold',    emoji: '🥇', name: tr('Puzzle Pro'),       threshold: tr('25 puzzles (~5 days)') },
      { id: 'puzzle_plat',    tier: 'plat',    emoji: '💎', name: tr('Puzzle Legend'),    threshold: tr('300 puzzles (~2 months)') },
    ],
  },
  {
    id: 'rating', icon: '⭐', name: 'Competition',
    badges: [
      { id: 'rating_starter', tier: 'starter', emoji: '⭐', name: tr('Rising'),           threshold: tr('Reach 1250 points') },
      { id: 'rating_gold',    tier: 'gold',    emoji: '🥇', name: tr('Sharp Mind'),       threshold: tr('Reach 1350 points') },
      { id: 'rating_plat',    tier: 'plat',    emoji: '💎', name: tr('Chess King'),       threshold: tr('Reach 1700 points') },
    ],
  },
  {
    id: 'race', icon: '🏎️', name: 'Speed Race',
    badges: [
      { id: 'race_starter',   tier: 'starter', emoji: '🏁', name: tr('Racer'),            threshold: tr('Play any race') },
      { id: 'race_gold',      tier: 'gold',    emoji: '🥇', name: tr('Speed Demon'),      threshold: tr('Score 200+ in Individual Race') },
      { id: 'race_plat',      tier: 'plat',    emoji: '💎', name: tr('Arena Champion'),   threshold: tr('Score 400+ in Arena Race') },
    ],
  },
  {
    id: 'streak', icon: '🔥', name: 'Streak',
    badges: [
      { id: 'streak_starter', tier: 'starter', emoji: '🔥', name: tr('On Fire'),       threshold: tr('2 perfect days in a row') },
      { id: 'streak_gold',    tier: 'gold',    emoji: '🥇', name: tr('Grinder'),       threshold: tr('4 perfect days in a row') },
      { id: 'streak_plat',    tier: 'plat',    emoji: '💎', name: tr('Iron Will'),     threshold: tr('7 perfect days in a row') },
    ],
  },
  {
    id: 'focus', icon: '🎯', name: 'Monthly Focus',
    badges: [
      { id: 'focus_starter',  tier: 'starter', emoji: '🎯', name: tr('Focused'),      threshold: tr('Complete 5 Focus days') },
      { id: 'focus_gold',     tier: 'gold',    emoji: '🥇', name: tr('Consistent'),   threshold: tr('Complete 2 full Focus months (no absence)') },
      { id: 'focus_plat',     tier: 'plat',    emoji: '💎', name: tr('Dedicated'),    threshold: tr('Complete 4 full Focus months (no absence)') },
    ],
  },
  {
    id: 'tournament', icon: '🏆', name: 'Tournament',
    badges: [
      { id: 'tournament_starter', tier: 'starter', emoji: '🏅', name: tr('Competitor'),  threshold: tr('3 games without losing') },
      { id: 'tournament_gold',    tier: 'gold',    emoji: '🥇', name: tr('Veteran'),      threshold: tr('6 games without losing') },
      { id: 'tournament_plat',    tier: 'plat',    emoji: '💎', name: tr('Champion'),     threshold: tr('10 games without losing') },
    ],
  },
];

// ─── Badge Unlock Popup (confetti + congrats card) ─────────────────────────
function BadgeUnlockPopup({ badgeInfo, onClose, remaining }) {
  const [winSize, setWinSize] = React.useState({ width: window.innerWidth, height: window.innerHeight });
  // recycle=true → keep generating pieces; recycle=false → let existing pieces fall off naturally (no freeze)
  const [recycle, setRecycle] = React.useState(true);

  React.useEffect(() => {
    const handleResize = () => setWinSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    // After 4s stop spawning new pieces — existing ones will drift off screen smoothly
    const timer = setTimeout(() => setRecycle(false), 4000);
    return () => {
      window.removeEventListener('resize', handleResize);
      clearTimeout(timer);
    };
  }, []);

  const tierLabel = badgeInfo.tier === 'plat' ? '💎 Platinum' : badgeInfo.tier === 'gold' ? '🥇 Gold' : '⭐ Starter';
  const tierClass = badgeInfo.tier === 'plat' ? 'popup-tier-plat' : badgeInfo.tier === 'gold' ? 'popup-tier-gold' : 'popup-tier-starter';

  return (
    <div className="badge-popup-overlay" onClick={onClose}>
      <ReactConfetti
        width={winSize.width}
        height={winSize.height}
        run={true}
        recycle={recycle}
        numberOfPieces={200}
        gravity={0.25}
        style={{ position: 'fixed', top: 0, left: 0, zIndex: 9999, pointerEvents: 'none' }}
      />
      <div className="badge-popup-card" onClick={e => e.stopPropagation()}>
        <div className="badge-popup-sparkle">✨</div>
        <div className="badge-popup-congrats">{tr("Congratulations!")}</div>
        <div className="badge-popup-headline">{tr("You unlocked a new badge!")}</div>
        <div className="badge-popup-emoji">{badgeInfo.emoji}</div>
        <div className="badge-popup-name">{badgeInfo.name}</div>
        <div className={`badge-popup-tier ${tierClass}`}>{tierLabel}</div>
        <div className="badge-popup-threshold">{badgeInfo.threshold}</div>
        {remaining > 0 && (
          <div className="badge-popup-more">+{remaining} {tr("more badge")}{remaining > 1 ? 's' : ''} {tr("unlocked!")}</div>
        )}
        <button className="badge-popup-btn" onClick={onClose}>
          {remaining > 0 ? tr('Next →') : tr('Awesome! 🎉')}
        </button>
      </div>
    </div>
  );
}

// Public "Coach" badge — shown for verified coaches next to the joined date.
// Gold/teal so it reads distinctly from the purple "enrolled-with-a-coach" chip.
function CoachBadge() {
  return (
    // Sizing (font-size/padding/gap) lives in CSS as .welcome-coach-badge so the
    // mobile rules can shrink it — an inline font-size cannot be beaten by a
    // media query. Colours stay inline; nothing needs to override those.
    <span
      title={tr("Verified coach on Chess Nexus")}
      className="welcome-coach-badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        borderRadius: 'var(--radius-md)',
        fontWeight: 700,
        color: 'var(--color-text)',
        background: 'var(--color-white-a07)',
        border: '1px solid var(--color-white-a13)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      }}
    >
      <span className="welcome-coach-badge-cap">🎓</span>
      {tr("Coach")}
      <span
        aria-hidden
        title={tr("Verified")}
        className="welcome-coach-badge-tick"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 'var(--radius-circle)',
          // Near-opaque success fill; the glyph on top uses the page background
          // so it stays legible whichever theme is active.
          background: 'var(--color-success)',
          color: 'var(--color-bg)',
          fontWeight: 900,
          lineHeight: 1,
        }}
      >
        ✓
      </span>
    </span>
  );
}

function BadgeWall({ badges, userId, isPublicView = false }) {
  const [showAll, setShowAll] = React.useState(false);
  const [newlyUnlocked, setNewlyUnlocked] = React.useState([]);
  const [popupIndex, setPopupIndex] = React.useState(0);

  React.useEffect(() => {
    // Only the logged-in owner of the dashboard sees congratulations popups.
    if (isPublicView) return;
    if (!badges || badges.length === 0 || !userId) return;
    const storageKey = `seenBadges_v1_${userId}`;
    const seen = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]'));
    const fresh = badges.filter(id => !seen.has(id));
    localStorage.setItem(storageKey, JSON.stringify(badges));
    if (fresh.length > 0) {
      setNewlyUnlocked([...fresh].reverse());
      setPopupIndex(0);
    }
  }, [badges, userId, isPublicView]);

  const handlePopupClose = () => {
    if (popupIndex < newlyUnlocked.length - 1) {
      setPopupIndex(i => i + 1);
    } else {
      setNewlyUnlocked([]);
      setPopupIndex(0);
    }
  };

  const earnedSet = new Set(badges);
  const totalEarned = TRACKS.reduce((n, t) => n + t.badges.filter(b => earnedSet.has(b.id)).length, 0);
  const totalBadges = TRACKS.reduce((n, t) => n + t.badges.length, 0);

  const allFlat = TRACKS.flatMap(t => t.badges);
  const earnedFlat = allFlat.filter(b => earnedSet.has(b.id));
  const lockedFlat = allFlat.filter(b => !earnedSet.has(b.id));
  const previewBadges = earnedFlat.length >= 6
    ? earnedFlat.slice(0, 6)
    : [...earnedFlat, ...lockedFlat.slice(0, 6 - earnedFlat.length)];

  const allBadges = TRACKS.flatMap(t => t.badges);
  const currentPopupBadge = newlyUnlocked.length > 0
    ? allBadges.find(b => b.id === newlyUnlocked[popupIndex])
    : null;

  return (
    <>
      {currentPopupBadge && (
        <BadgeUnlockPopup
          badgeInfo={currentPopupBadge}
          onClose={handlePopupClose}
          remaining={newlyUnlocked.length - popupIndex - 1}
        />
      )}

      <div className="badge-wall-section">
        <div className="badge-wall-header">
          <h2 className="badge-wall-title">{tr("🏅 My Achievements")}</h2>
          <div className="badge-wall-header-actions">
            <span className="badge-wall-footer-count">{totalEarned}/{totalBadges}</span>
            <button className="badge-wall-toggle" onClick={() => setShowAll(s => !s)}>
              {showAll ? tr('Show Less') : tr('Show All')}
            </button>
          </div>
        </div>

        {showAll ? (
          <div className="badge-tracks">
            {TRACKS.map(track => (
              <div key={track.id} className="badge-track">
                <div className="badge-track-label">
                  <span className="badge-track-icon">{track.icon}</span>
                  <span className="badge-track-name">{track.name}</span>
                </div>
                <div className="badge-track-steps">
                  {track.badges.map((badge, i) => {
                    const earned = earnedSet.has(badge.id);
                    const prevEarned = i === 0 || earnedSet.has(track.badges[i - 1].id);
                    const isNext = !earned && prevEarned;
                    return (
                      <React.Fragment key={badge.id}>
                        {i > 0 && (
                          <div className={`badge-connector${earnedSet.has(track.badges[i - 1].id) ? ' connector-filled' : ''}`} />
                        )}
                        <div className={`badge-step badge-step-${badge.tier}${earned ? ' badge-step-earned' : ''}${isNext ? ' badge-step-next' : ''}`}>
                          <div className="badge-step-emoji">{badge.emoji}</div>
                          <div className="badge-step-name">{badge.name}</div>
                          <div className="badge-step-status">
                            {earned
                              ? (badge.tier === 'plat' ? '💎 Platinum' : badge.tier === 'gold' ? '🥇 Gold' : '✓ Done')
                              : (isNext ? `→ ${badge.threshold}` : badge.threshold)
                            }
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="badge-wall-preview">
            {previewBadges.map(badge => {
              const earned = earnedSet.has(badge.id);
              return (
                <div key={badge.id} className={`badge-preview-item${earned ? ' badge-preview-earned' : ' badge-preview-locked'}`}>
                  <div className="badge-preview-emoji">{badge.emoji}</div>
                  <div className="badge-preview-name">{badge.name}</div>
                  <div className="badge-preview-status">{earned ? '✓' : '🔒'}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

// ─── Watch My Games Card ────────────────────────────────────────────────────
// The Nexus title (NS / NX / NC) as it appears before a name.
//
// The trailing space is a real space in the markup, NOT a CSS margin. A margin
// looks identical on screen but vanishes the moment the text is copied, read by
// a screen reader, or serialised anywhere — which is how "NC bb" became "NCbb".
//
// Renders nothing at all when there is no title, so the caller can drop it
// inline without guarding every use.
function NexusTitle({ title, size = 26 }) {
  if (!title) return null;
  return (
    <>
      <span className="nexus-title" style={{ fontSize: size }}>{title}</span>{' '}
    </>
  );
}

function WatchGamesCard({ displayName }) {
  const [gamesInfo, setGamesInfo] = React.useState(null);
  React.useEffect(() => {
    if (!displayName) return;
    setGamesInfo(null); // reset whenever we switch to a different player
    const API_URL = import.meta.env.VITE_API_URL || '';
    fetch(`${API_URL}/api/public/player-games/${encodeURIComponent(displayName)}`)
      .then(r => r.json())
      .then(data => {
        if (data && !data.message) {
          setGamesInfo({ totalCount: data.totalCount || 0, lastPlayedAt: data.lastPlayedAt });
        }
      })
      .catch(() => {});
  }, [displayName]);

  if (!gamesInfo || gamesInfo.totalCount === 0) return null;

  const lastPlayed = gamesInfo.lastPlayedAt
    ? new Date(gamesInfo.lastPlayedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
    : null;

  return (
    <div className="watch-games-section">
      <div className="watch-games-card">
        <div className="watch-games-icon">♟</div>
        <div className="watch-games-info">
          <h3 className="watch-games-title">{tr("Watch My Games")}</h3>
          <div className="watch-games-stats">
            <span className="watch-games-count">{gamesInfo.totalCount} {tr("games saved")}</span>
            {lastPlayed && (
              <span className="watch-games-last">{tr("Last played:")} {lastPlayed}</span>
            )}
          </div>
        </div>
        <Link to={`/player/${encodeURIComponent(displayName)}/games`} style={{ textDecoration: 'none' }}>
          <button className="watch-games-btn">{tr("▶ Watch")}</button>
        </Link>
      </div>
    </div>
  );
}

// ─── XP Wallet ───────────────────────────────────────────────────────────────
// Standalone XP wallet block: total XP + "how to earn" popup.
// Rendered in the right-hand panel below Highest Race Points.
function XpWallet({ wallet }) {
  const total = wallet?.total || 0;
  const [showHelp, setShowHelp] = React.useState(false);

  const helpRows = [
    { icon: '🧩', text: tr('Every puzzle (daily, healthy mix, theme, rating, pieces)'), xp: tr('+5 XP') },
    { icon: '🎮', text: tr('Every game (Tic-Tac-Toe, Bingo)'), xp: tr('+2 XP') },
    { icon: '🏁', text: tr('Every race in the Race Hub (5–30 min races)'), xp: tr('+5 XP') },
    { icon: '🔍', text: tr('Every game analysis you run'), xp: tr('+3 XP') },
    { icon: '⚔️', text: tr('Every Arena Tournament game you play'), xp: tr('+5 XP') },
    { icon: '🤝', text: tr('Inviting a friend who joins'), xp: tr('+30 XP') },
    { icon: '💜', text: tr('Accepting a friend (both of you earn it)'), xp: tr('+2 XP') },
  ];

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 18,
      padding: '24px 24px', borderRadius: 'var(--radius-xl)',
      background: 'var(--color-accent-a06)',
      border: '1px solid var(--color-accent-a20)',
    }}>
      <span style={{ fontSize: 42, lineHeight: 1, flexShrink: 0 }}>👛</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--obsidian-accent, #06b6d4)' }}>
            {tr("XP Wallet")}
          </span>
          <button
            type="button"
            aria-label={tr("How do I earn XP?")}
            onClick={() => setShowHelp(v => !v)}
            style={{
              width: 20, height: 20, flexShrink: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              borderRadius: 'var(--radius-circle)', cursor: 'pointer',
              background: showHelp ? 'var(--obsidian-accent, #06b6d4)' : 'rgba(6,182,212,0.12)',
              border: '1px solid var(--color-accent-a30)',
              color: showHelp ? '#06121a' : 'var(--color-accent)',
              fontSize: 12, fontWeight: 800, padding: 0,
            }}
          >?</button>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontSize: 40, fontWeight: 800, lineHeight: 1, color: 'var(--obsidian-text, #f8fafc)' }}>
            {total.toLocaleString()}
          </span>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--obsidian-text-muted, var(--color-text-muted))' }}>{"XP"}</span>
        </div>
      </div>

      {/* How-to-earn popup */}
      {showHelp && ReactDOM.createPortal(
        <div
          onClick={() => setShowHelp(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-black-a50)', padding: 16 }}
        >
          <div
            role="dialog"
            onClick={e => e.stopPropagation()}
            style={{
              width: 'min(380px, calc(100vw - 32px))',
              background: 'var(--obsidian-surface, var(--color-surface))',
              WebkitBackdropFilter: 'blur(24px)', backdropFilter: 'blur(24px)',
              border: '1px solid var(--color-accent-a30)', borderRadius: 'var(--radius-lg)',
              boxShadow: '0 8px 32px var(--color-black-a50)', padding: '16px 18px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--obsidian-accent, #06b6d4)' }}>{tr("How you earn XP")}</span>
              <button type="button" onClick={() => setShowHelp(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', fontSize: 18, lineHeight: 1, padding: 2 }}>×</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {helpRows.map((r, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 16, width: 22, textAlign: 'center', flexShrink: 0 }}>{r.icon}</span>
                  <span style={{ flex: 1, fontSize: 12.5, color: 'var(--obsidian-text-muted, var(--color-text-muted))', lineHeight: 1.4 }}>{r.text}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--color-accent)', flexShrink: 0 }}>{r.xp}</span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--color-border)', fontSize: 11, color: 'var(--color-text-faint)', lineHeight: 1.5 }}>
              {tr("XP is separate from Monthly Focus XP — it tracks how active you are across the app.")}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ─── Game Ratings card ───────────────────────────────────────────────────────
// ─── Stats Bar ───────────────────────────────────────────────────────────────
// One horizontal card right below the welcome card.
// 5 sections: bullet / blitz / rapid / classical Elo ratings, then the
// Replay Training points total (an accumulating score, not an Elo).
function StatsBar({ ratings }) {
  const [ratingDeltas, setRatingDeltas] = React.useState({});

  React.useEffect(() => {
    api.get('/api/user/rating-changes')
      .then(res => setRatingDeltas(res.data || {}))
      .catch(() => {});
  }, []);

  const ratingCats = [
    { key: 'bullet',    label: tr('Bullet'),    icon: '⚡', color: 'var(--color-warning)' },
    { key: 'blitz',     label: tr('Blitz'),     icon: '🔥', color: 'var(--color-danger)' },
    { key: 'rapid',     label: tr('Rapid'),     icon: '🐇', color: 'var(--color-success)' },
    { key: 'classical', label: tr('Classical'), icon: '🐢', color: 'var(--color-accent-2)' },
  ];

  const divider = (
    <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--obsidian-border, var(--color-border))', flexShrink: 0 }} />
  );

  return (
    <div style={{
      position: 'relative',
      margin: '14px 0 6px',
      background: 'var(--obsidian-surface, var(--color-surface))',
      WebkitBackdropFilter: 'blur(20px)',
      backdropFilter: 'blur(20px)',
      border: '1px solid var(--obsidian-border, var(--color-border))',
      borderRadius: 'var(--radius-xl)',
      boxShadow: 'var(--obsidian-shadow, 0 8px 32px var(--color-black-a50))',
      display: 'flex',
      alignItems: 'stretch',
      overflow: 'hidden',
      minHeight: 90,
    }}>
      {/* Sections 1–4: rating cells */}
      {ratingCats.map((c, i) => (
        <React.Fragment key={c.key}>
          {(() => {
            const delta = ratingDeltas[c.key];
            const hasDelta = delta != null && delta !== 0;
            const isUp = delta > 0;
            return (
              <div style={{
                flex: '1 1 0', minWidth: 0,
                padding: '14px 12px',
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center',
                gap: 3,
                transition: 'background 0.15s',
              }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--color-white-a04)'}
                onMouseLeave={e => e.currentTarget.style.background = ''}
              >
                <span style={{ fontSize: 20 }}>{c.icon}</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                  <span style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, color: 'var(--color-text)' }}>
                    {ratings?.[c.key] ?? 1200}
                  </span>
                  {hasDelta && (
                    <span style={{ fontSize: 11, fontWeight: 800, color: isUp ? 'var(--color-success)' : 'var(--color-danger)', lineHeight: 1 }}>
                      {isUp ? '+' : ''}{delta}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: c.color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {c.label}
                </span>
              </div>
            );
          })()}
          {divider}
        </React.Fragment>
      ))}

      {/* Section 5: Replay Training points.
          Not an Elo — it only accumulates — so it has no delta and starts at 0
          rather than 1200, and it links straight into the trainer. */}
      <div
        onClick={() => { window.location.href = '/replay-training'; }}
        style={{
          flex: '1 1 0', minWidth: 0,
          padding: '14px 12px',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          gap: 3, cursor: 'pointer',
          transition: 'background 0.15s',
        }}
        onMouseEnter={e => e.currentTarget.style.background = 'var(--color-white-a04)'}
        onMouseLeave={e => e.currentTarget.style.background = ''}
      >
        <span style={{ fontSize: 20 }}>🎬</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
          <span style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, color: 'var(--color-text)' }}>
            {ratings?.replay ?? 0}
          </span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-accent)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {tr("Replay")}
        </span>
      </div>

    </div>
  );
}

// ─── Today Strip ────────────────────────────────────────────────────────────
// Slim band under the hero: the practice streak, the weekly report, and the
// student's coach links. Deliberately short - this is a status bar, not a nav.
//
// What used to be here and why it went:
//   - "Daily puzzles N/5" - puzzles are now part of the streak requirement, so
//     the streak chip covers it and two chips said the same thing.
//   - "Arena Tournaments" - a hardcoded link with no state. It rendered the same
//     text whether or not anything was running, so it told nobody anything; that
//     belongs in the nav, not a status strip.
function TodayStrip() {
  const [streak, setStreak] = React.useState(null);   // { current, today, daysToNextReport }
  const [report, setReport] = React.useState(null);   // latest generated report, or null
  const [hasAdminCoach, setHasAdminCoach] = React.useState(false);
  const [hasPrivateCoach, setHasPrivateCoach] = React.useState(false);
  const [showHow, setShowHow] = React.useState(false);
  const [milestone, setMilestone] = React.useState(null);  // streak count to celebrate
  const [reminder, setReminder] = React.useState(null);    // daily nudge toward the next report
  const [me, setMe] = React.useState(null);                // for the username prompt
  const [repairBusy, setRepairBusy] = React.useState(false);
  // Price, so the unlock chip can state the cost up front rather than only
  // revealing it once the modal is open.
  const [reportPrice, setReportPrice] = React.useState(null);
  // A report already queued/running. Without this the chip would keep offering
  // "Unlock" to someone who has already paid and is waiting on the analysis.
  const [jobRunning, setJobRunning] = React.useState(false);

  // Buy yesterday back with wallet XP. The server re-checks eligibility, the
  // cost and the per-block cap, so this only has to handle the outcome.
  const onRepair = React.useCallback(async () => {
    const r = streak?.repair;
    if (!r?.eligible || repairBusy) return;
    if (!window.confirm(
      tr("Restore your streak for {cost} XP?\\n\\n", { cost: r.cost }) +
      tr("This buys back {istDate}. You can restore at most {maxPerBlock} days ", { istDate: r.istDate, maxPerBlock: r.maxPerBlock }) +
      `out of every 5 — the other 3 have to be earned.`
    )) return;

    setRepairBusy(true);
    try {
      const res = await api.post('/api/user/streak/repair');
      const d = res.data || {};
      // Fold the fresh numbers straight in rather than refetching: the response
      // already carries the new streak and the updated repair status.
      setStreak(s => (s ? { ...s, current: d.current ?? s.current, repair: d.repair ?? s.repair } : s));
    } catch (err) {
      alert(err?.response?.data?.message || 'Could not restore your streak.');
      // Eligibility may have changed underneath us (another tab, or the day
      // rolled over) — resync so the chip reflects reality.
      api.get('/api/user/streak').then(r2 => setStreak(r2.data || null)).catch(() => {});
    } finally {
      setRepairBusy(false);
    }
  }, [streak, repairBusy]);

  React.useEffect(() => {
    let alive = true;

    api.get('/api/coach-attendance/my/coaches')
      .then(res => {
        if (!alive) return;
        const list = res.data || [];
        setHasAdminCoach(list.some(c => c.isAdmin));
        setHasPrivateCoach(list.some(c => !c.isAdmin));
      })
      .catch(() => {});

    // The PRACTICE streak - days meeting the full bar, not days with a page view.
    api.get('/api/user/streak')
      .then(res => {
        if (!alive) return;
        const s = res.data || null;
        setStreak(s);
        // Is a report owed? The SERVER decides (reportDue), by comparing
        // milestones passed against reports actually generated — not a
        // `current % 5` test here, which would silently skip a student who
        // reached day 5 and then practised again before opening the dashboard.
        // Daily nudge, ONCE PER DAY, whenever a report is not already owed.
        // Keyed by the server's IST date so it fires on the student's day
        // boundary rather than the browser's, and scoped by user id because
        // coaches sign into many student accounts on one browser.
        const istDate = s?.today?.istDate;
        if (!s?.reportDue && istDate) {
          const uid = s?.userId || 'me';
          const seenKey = `streakReminderSeen:${uid}:${istDate}`;
          if (!localStorage.getItem(seenKey)) {
            // Drop this user's older reminder keys — one per day would otherwise
            // accumulate forever in a browser a family shares.
            try {
              const prefix = `streakReminderSeen:${uid}:`;
              for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith(prefix) && k !== seenKey) localStorage.removeItem(k);
              }
            } catch { /* private mode / quota — not worth failing over */ }
            localStorage.setItem(seenKey, '1');
            setReminder(s);
            api.get('/api/auth/me')
              .then(r => { if (alive) setMe(r.data?.user || r.data || null); })
              .catch(() => {});
          }
        }

        if (s?.reportDue) {
          // Once per milestone per browser, so the modal is a reward and not a
          // nag on every page load. Scoped by user id: coaches sign into many
          // student accounts on one browser and a global key would leak
          // between them.
          //
          // The key is NOT set here. It is set when the student actually ACTS —
          // generates the report, or dismisses with "Maybe later" (see
          // onDismiss below). Marking it seen on mere RENDER was how a student
          // who hit day 5 while short of the XP price lost the reward for good:
          // the modal told them "you need 100 XP", set the key, and then never
          // reappeared once they had earned it. The unlock button lives ONLY in
          // this modal, so there was no other way back in.
          const uid = s?.userId || 'me';
          const key = `streakMilestoneSeen:${uid}:${s.milestoneDay}`;
          if (!localStorage.getItem(key)) {
            setMilestone(s.milestoneDay || s.current);
            api.get('/api/auth/me')
              .then(r => { if (alive) setMe(r.data?.user || r.data || null); })
              .catch(() => {});
          }
        }
      })
      .catch(() => {});

    // Most recent report. Stays available until the next one is generated, so a
    // student can always re-read the last one.
    api.get('/api/streak-report/latest')
      .then(res => { if (alive) setReport(res.data?.report || null); })
      .catch(() => { /* endpoint ships with the report itself; ignore until then */ });

    // Price for the unlock chip's label, and whether one is already being built.
    api.get('/api/streak-report/price')
      .then(res => { if (alive) setReportPrice(res.data || null); })
      .catch(() => {});
    api.get('/api/streak-report/status')
      .then(res => { if (alive) setJobRunning(!!res.data?.job); })
      .catch(() => {});

    return () => { alive = false; };
  }, []);

  // Don't render an empty bar before anything loads.
  if (streak === null && focus === null) return null;

  const chips = [];

  // ONE chip for the streak AND the weekly report it earns — they are the same
  // journey, and the dock below already holds the page links. Its action
  // follows the report's state:
  //   1. being generated  → "report being prepared…" (not clickable)
  //   2. EARNED, unclaimed → "Unlock weekly report · N XP" (reopens the offer —
  //      the milestone modal fires once per browser, so this is the way back in)
  //   3. a report is ready → opens it
  //   4. nothing yet       → "?" explains how to earn one
  const n = streak?.current || 0;
  const reportDue = streak?.reportDue && !jobRunning;
  const streakTxt = streak
    ? <><span className="today-chip-emoji">&#128293;</span><span className="today-chip-text"><strong>{n}</strong>{tr("-day streak")}</span><span className="today-chip-sep" aria-hidden="true">·</span></>
    : null;
  if (jobRunning) {
    chips.push(
      <span key="streak" className="today-chip today-chip--todo">
        {streakTxt}<span className="today-chip-text">{tr("Weekly report — being prepared…")}</span>
      </span>
    );
  } else if (reportDue) {
    chips.push(
      <button key="streak" type="button" className="today-chip today-chip--todo"
        onClick={() => {
          setMilestone(streak?.milestoneDay || streak?.current);
          if (!me) api.get('/api/auth/me').then(r => setMe(r.data?.user || r.data || null)).catch(() => {});
        }}>
        {streakTxt}
        <span className="today-chip-text">
          {tr("Unlock weekly report")}{reportPrice && !reportPrice.free ? tr(" · {price} XP", { price: reportPrice.price }) : ''}
        </span>
        <span className="today-chip-go">&rarr;</span>
      </button>
    );
  } else if (report) {
    chips.push(
      <Link key="streak" to={`/streak-report/${report.id}`} className={`today-chip ${n > 0 ? 'today-chip--done' : 'today-chip--todo'}`}>
        {streakTxt}<span className="today-chip-text">{tr("Weekly report")}</span>
        <span className="today-chip-go">&rarr;</span>
      </Link>
    );
  } else {
    chips.push(
      <button key="streak" type="button" className={`today-chip ${n > 0 ? 'today-chip--done' : 'today-chip--todo'}`}
        onClick={() => setShowHow(v => !v)} aria-expanded={showHow}
        title={n > 0
          ? tr("{daysToNextReport} more day(s) until your next report", { daysToNextReport: streak?.daysToNextReport })
          : tr('Practise today to start a streak')}>
        {streakTxt}<span className="today-chip-text">{tr("Weekly report")}</span>
        <span className="today-chip-go">?</span>
      </button>
    );
  }

  // Missed yesterday but the run is otherwise alive? Offer to buy it back.
  // Only rendered when the SERVER says it is eligible — the cost, the per-block
  // cap and the "is there a streak to save" test all live there.
  if (streak?.repair?.eligible) {
    const r = streak.repair;
    const left = Math.max(0, (r.maxPerBlock || 0) - (r.usedInBlock || 0));
    chips.push(
      <button key="streak-repair" type="button" className="today-chip today-chip--todo"
        disabled={repairBusy} onClick={onRepair}
        title={tr("Buy back {istDate} for {cost} XP — {left} of {maxPerBlock} left in this 5-day block", { istDate: r.istDate, cost: r.cost, left: left, maxPerBlock: r.maxPerBlock })}>
        <span className="today-chip-emoji">&#129517;</span>
        <span className="today-chip-text">
          {repairBusy ? tr('Restoring…') : <>{tr("Missed yesterday — restore for")} <strong>{r.cost}</strong> {"XP"}</>}
        </span>
      </button>
    );
  }

  // Help: it moved off the sidebar, and the dashboard is where people are when
  // they get stuck.
  chips.push(
    <Link key="help" to="/help" className="today-chip today-chip--todo">
      <span className="today-chip-emoji">&#128161;</span>
      <span className="today-chip-text">{tr("Help")}</span>
    </Link>
  );

  // Right after Help, where students have always found them (both were dropped
  // 2026-11-28 in favour of the dock's Coach tab; students lost the buttons —
  // restored 2026-11-29):
  //   "My Classes" → students of the ADMIN (academy) coaches → /attendance
  //   "My Coach"   → students of every other coach           → /my-coach
  if (hasAdminCoach) {
    chips.push(
      <Link key="myclasses" to="/attendance" className="today-chip today-chip--todo">
        <span className="today-chip-emoji">&#127891;</span>
        <span className="today-chip-text">{tr("My Classes")}</span>
        <span className="today-chip-go">&rarr;</span>
      </Link>
    );
  }
  if (hasPrivateCoach) {
    chips.push(
      <Link key="mycoach" to="/my-coach" className="today-chip today-chip--todo">
        <span className="today-chip-emoji">&#127891;</span>
        <span className="today-chip-text">{tr("My Coach")}</span>
        <span className="today-chip-go">&rarr;</span>
      </Link>
    );
  }

  if (chips.length === 0) return null;

  return (
    <>
      <div className="today-strip">{chips}</div>
      {showHow && <StreakHowTo progress={streak?.today} onClose={() => setShowHow(false)} />}
      {milestone && (
        <StreakMilestoneModal
          streak={milestone}
          user={me}
          onClose={() => setMilestone(null)}
          // Mark this milestone "seen" only on a REAL decision — generated, or
          // explicitly put off with "Maybe later". Closing because they cannot
          // afford it yet must leave the offer standing, so it reappears once
          // they have the XP. The chip below is the other way back in.
          onDismiss={() => {
            try {
              const uid = streak?.userId || 'me';
              const day = streak?.milestoneDay || milestone;
              localStorage.setItem(`streakMilestoneSeen:${uid}:${day}`, '1');
            } catch { /* private mode — modal simply shows again */ }
          }}
          // Flip the chip to "being prepared…" straight away, so closing the
          // modal does not drop the student back to an "Unlock" button for a
          // report they have just paid for.
          onGenerated={() => setJobRunning(true)}
        />
      )}
      {/* The milestone modal wins when both could show — being offered the
          report you just earned matters more than being reminded to keep
          going. */}
      {!milestone && reminder && (
        <StreakReminderModal
          streak={reminder.current}
          progress={reminder.today}
          milestone={reminder.milestone}
          user={me}
          onClose={() => setReminder(null)}
        />
      )}
    </>
  );
}

// "How do I get a report?" - shown when a student clicks the report chip and has
// no report yet. Lists what a day costs and ticks off what they have already done
// today, so it reads as progress rather than a list of demands.
function StreakHowTo({ progress, onClose }) {
  const done = progress?.done || { puzzles: 0, games: 0, endgames: 0 };
  const need = progress?.required || { puzzles: 10, games: 1, endgames: 1 };

  // Three requirements, not four. A study is a long sit-down and asking for one
  // EVERY day made the bar high enough that most students would break the streak
  // on an ordinary busy evening — and a reward nobody reaches is not a reward.
  const rows = [
    { key: 'puzzles',  icon: '\u{1F9E9}', label: 'puzzles', to: '/training/healthy-mix',
      note: tr('Healthy Mix, themes, pieces or rating — all count') },
    { key: 'games',    icon: '⚔️', label: tr('game — Chess Nexus, Chess.com or Lichess'),
      to: '/arenatournament', note: tr('blitz, rapid or classical') },
    { key: 'endgames', icon: '♟️', label: tr('endgame against the computer'), to: '/study/endgames' },
  ];

  return (
    <div className="streak-howto">
      <div className="streak-howto-head">
        <strong>{tr("Practise 5 days to earn your report")}</strong>
        <button type="button" className="streak-howto-x" onClick={onClose} aria-label={tr("Close")}>&times;</button>
      </div>
      <p className="streak-howto-sub">{tr("Every day needs all three:")}</p>
      <ul className="streak-howto-list">
        {rows.map(r => {
          const have = done[r.key] || 0;
          const want = need[r.key] || 1;
          const ok = have >= want;
          return (
            <li key={r.key} className={ok ? 'is-done' : ''}>
              <span className="streak-howto-ic">{ok ? '✓' : r.icon}</span>
              <Link to={r.to}>
                <b>{want}</b> {r.label}
                {r.note && <em> ({r.note})</em>}
              </Link>
              <span className="streak-howto-count">{Math.min(have, want)}/{want}</span>
            </li>
          );
        })}
      </ul>
      <p className="streak-howto-foot">
        {tr("Games you play on Chess.com and Lichess are counted when your report is generated.")}
        {' '}Make sure your Chess.com and Lichess usernames are saved in{' '}
        {/* Settings → Profile: the fields live in ProfilePanel, which
            SettingsPage renders under its 'profile' tab. ?tab=profile opens it
            directly rather than landing on Board themes. */}
        <Link to="/settings?tab=profile" className="streak-howto-link">
          {tr("Settings → Profile")}
        </Link>
        {tr(", or those games cannot be included.")}
      </p>
    </div>
  );
}

// ─── Floating dock ──────────────────────────────────────────────────────────
// The dashboard's sections, switched from a dock pinned to the bottom of the
// screen. The view lives in the URL (?view=) so refresh/back keep it.
const DOCK_VIEWS = [
  { id: 'home',     icon: '🏠', label: tr('Home') },
  { id: 'activity', icon: '📈', label: tr('Activity') },
  { id: 'puzzles',  icon: '🧩', label: 'Stats' },
  { id: 'guide',    icon: '🧭', label: tr('Guide') },
  { id: 'coach',    icon: '🎓', label: tr('Coach') },
];

// "NEW" badge on the Guide button after the Guide redesign. Shown until this
// user opens the Guide once (scoped per user id — coaches share one browser
// across many student accounts), and never after GUIDE_NEW_UNTIL.
const GUIDE_NEW_UNTIL = new Date('2027-01-31T23:59:59+05:30').getTime();
const guideSeenKey = (uid) => `guideNewSeen:${uid}`;

function DashDock({ views, active, onChange, badges = {} }) {
  // Lets the app-wide Schedule button (main.jsx) lift itself above the dock.
  useEffect(() => {
    document.body.classList.add('has-dash-dock');
    return () => document.body.classList.remove('has-dash-dock');
  }, []);
  // Portalled to <body>: inside the page an ancestor's stacking context kept
  // the dock under the site footer no matter how high its own z-index was.
  return ReactDOM.createPortal(
    <nav className="dash-dock" aria-label={tr("Dashboard sections")}>
      {views.map(v => (
        <button
          key={v.id}
          type="button"
          className={[active === v.id ? 'on' : '', badges[v.id] ? 'has-new' : ''].filter(Boolean).join(' ')}
          aria-current={active === v.id ? 'page' : undefined}
          onClick={() => onChange(v.id)}
        >
          <span className="dk-ic" aria-hidden="true">{v.icon}</span>
          <span className="dk-lb">{v.label}</span>
          {badges[v.id] && <span className="dk-new" aria-label={tr("New")}>{tr("NEW")}</span>}
        </button>
      ))}
    </nav>,
    document.body
  );
}

// ─── Puzzle trend (last 30 days) ────────────────────────────────────────────
// Rating line, one point per day, from the same /puzzle-stats/range data the
// Puzzle Stats card uses.
function PuzzleTrendCard({ stats }) {
  const s = stats?.series;
  const days = s?.rating?.length || 0;
  const W = 600, H = 150, PAD_L = 40, PAD_R = 10, PAD_T = 14, PAD_B = 8;
  const lineH = H - PAD_T - PAD_B;
  const plotW = W - PAD_L - PAD_R;

  let chart = null;
  if (days >= 2 && stats.attempts > 0) {
    const r = s.rating;
    const lo = Math.min(...r), hi = Math.max(...r);
    const span = Math.max(hi - lo, 10);
    const mid = (hi + lo) / 2;
    const top = mid + span / 2 + span * 0.1, bot = mid - span / 2 - span * 0.1;
    const x = i => PAD_L + (i / (days - 1)) * plotW;
    const y = v => PAD_T + (1 - (v - bot) / (top - bot)) * lineH;
    const line = r.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${x(days - 1).toFixed(1)},${PAD_T + lineH} L${PAD_L},${PAD_T + lineH} Z`;
    chart = (
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }} role="img"
        aria-label={tr("Puzzle rating over the last {days} days, from {v1} to {v2}", { days: days, v1: r[0], v2: r[days - 1] })}>
        <defs>
          <linearGradient id="ptc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[top, (top + bot) / 2, bot].map((v, i) => (
          <g key={i}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} stroke="var(--color-border)" strokeDasharray="3 4" />
            <text x={PAD_L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-text-faint)">{Math.round(v)}</text>
          </g>
        ))}
        <path d={area} fill="url(#ptc-fill)" />
        <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(days - 1)} cy={y(r[days - 1])} r="4.5" fill="var(--color-accent)" />
      </svg>
    );
  }

  const trend = stats?.trend ?? 0;
  const facts = [
    { label: tr('Rating'), value: stats?.rating ?? '—', extra: trend ? `${trend > 0 ? '+' : ''}${trend}` : null, extraColor: trend > 0 ? 'var(--color-success)' : 'var(--color-danger)' },
    { label: tr('Puzzles'), value: stats?.attempts ?? 0 },
    { label: tr('Solved'), value: stats?.solved ?? 0, color: 'var(--color-success)' },
    { label: tr('Accuracy'), value: stats?.attempts ? `${stats.accuracy}%` : '—', color: 'var(--color-accent-2)' },
  ];

  return (
    <div className="dash-panel ptc">
      <div className="ptc-head">
        <div>
          <div className="ptc-eyebrow">{tr("🧩 Puzzles · last 30 days")}</div>
          <div className="ptc-title">{tr("Puzzle rating")}</div>
        </div>
        <Link to="/puzzle-dashboard" className="ptc-link">{tr("Puzzle dashboard →")}</Link>
      </div>
      <div className="ptc-facts">
        {facts.map(f => (
          <div key={f.label}>
            <div className="ptc-fl">{f.label}</div>
            <div className="ptc-fv" style={f.color ? { color: f.color } : undefined}>
              {f.value}{f.extra && <small style={{ color: f.extraColor }}> {f.extra}</small>}
            </div>
          </div>
        ))}
      </div>
      {chart || <div className="ptc-empty">{tr("Solve a few puzzles and your 30-day graph appears here.")}</div>}
    </div>
  );
}

// ─── Tournament ratings (bullet / blitz / rapid / classical) ────────────────
// One line per rating category, one point per rated arena tournament game,
// from /api/user/tournament-rating-history. Categories never played in the
// window are left out.
const TRT_CATS = [
  { key: 'bullet',    label: tr('Bullet'),    color: 'var(--color-warning)' },
  { key: 'blitz',     label: tr('Blitz'),     color: 'var(--color-accent)' },
  { key: 'rapid',     label: tr('Rapid'),     color: 'var(--color-success)' },
  { key: 'classical', label: tr('Classical'), color: '#a78bfa' },
];
const TRT_RANGES = [{ id: 30, label: '30d' }, { id: 90, label: '90d' }, { id: 365, label: '1y' }];

function TournamentTrendCard({ arena }) {
  const [days, setDays] = useState(90);
  const [data, setData] = useState(null); // { days, series } for `days`
  useEffect(() => {
    let alive = true;
    api.get(`/api/user/tournament-rating-history?days=${days}`)
      .then(r => { if (alive) setData(r.data); })
      .catch(() => { if (alive) setData({ days, series: {} }); });
    return () => { alive = false; };
  }, [days]);

  const now = Date.now();
  const start = now - days * 86400000;
  const lines = TRT_CATS
    .map(c => ({ ...c, pts: (data?.series?.[c.key] || []).filter(p => p.r != null) }))
    .filter(c => c.pts.length > 0);

  const W = 600, H = 170, PAD_L = 40, PAD_R = 10, PAD_T = 12, PAD_B = 20;
  const plotW = W - PAD_L - PAD_R, plotH = H - PAD_T - PAD_B;
  let chart = null;
  if (lines.length) {
    const all = lines.flatMap(l => l.pts.map(p => p.r));
    const lo = Math.min(...all), hi = Math.max(...all);
    const span = Math.max(hi - lo, 20);
    const mid = (hi + lo) / 2;
    const top = mid + span * 0.6, bot = mid - span * 0.6;
    const x = t => PAD_L + (Math.max(0, t - start) / (now - start)) * plotW;
    const y = v => PAD_T + (1 - (v - bot) / (top - bot)) * plotH;
    const fmt = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    chart = (
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }} role="img"
        aria-label={`Tournament ratings over the last ${days} days: ${lines.map(l => `${l.label} ${l.pts[l.pts.length - 1].r}`).join(', ')}`}>
        {[top, mid, bot].map((v, i) => (
          <g key={i}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} stroke="var(--color-border)" strokeDasharray="3 4" />
            <text x={PAD_L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-text-faint)">{Math.round(v)}</text>
          </g>
        ))}
        <text x={PAD_L} y={H - 4} fontSize="10.5" fill="var(--color-text-faint)">{fmt(start)}</text>
        <text x={W - PAD_R} y={H - 4} textAnchor="end" fontSize="10.5" fill="var(--color-text-faint)">{tr("Today")}</text>
        {lines.map(l => {
          // Hold the latest rating flat to today, so every line ends at the right edge.
          const pts = [...l.pts, { t: now, r: l.pts[l.pts.length - 1].r }];
          const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.r).toFixed(1)}`).join(' ');
          const last = l.pts[l.pts.length - 1];
          return (
            <g key={l.key}>
              <path d={d} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {l.pts.length <= 60 && l.pts.slice(1).map((p, i) => (
                <circle key={i} cx={x(p.t)} cy={y(p.r)} r="2.6" fill={l.color}>
                  <title>{`${l.label} ${p.r} · ${fmt(p.t)}`}</title>
                </circle>
              ))}
              <circle cx={x(now)} cy={y(last.r)} r="4.5" fill={l.color} />
            </g>
          );
        })}
      </svg>
    );
  }

  const facts = [
    { label: tr('Tournaments'), value: arena?.totalTournaments ?? '—', color: 'var(--color-warning)' },
    { label: tr('Games'), value: arena?.totalGamesPlayed ?? '—', color: 'var(--color-accent)' },
    { label: tr('Carry pts'), value: arena?.arenaCarryPoints > 0 ? `+${arena.arenaCarryPoints}` : (arena ? 0 : '—'), color: 'var(--color-accent-2)' },
  ];

  return (
    <div className="dash-panel ptc">
      <div className="ptc-head">
        <div>
          <div className="ptc-eyebrow">{tr("🏟️ Tournaments · last")} {TRT_RANGES.find(r => r.id === days)?.label}</div>
          <div className="ptc-title">{tr("Tournament ratings")}</div>
        </div>
        <div className="trt-tools">
          <div className="trt-range" role="group" aria-label={tr("Time range")}>
            {TRT_RANGES.map(r => (
              <button key={r.id} type="button" className={days === r.id ? 'on' : ''} aria-pressed={days === r.id} onClick={() => setDays(r.id)}>{r.label}</button>
            ))}
          </div>
          <Link to="/arena-tournament-dashboard" className="ptc-link">{tr("Tournament dashboard →")}</Link>
        </div>
      </div>
      <div className="ptc-facts trt-facts">
        {facts.map(f => (
          <div key={f.label}>
            <div className="ptc-fl">{f.label}</div>
            <div className="ptc-fv" style={{ color: f.color }}>{f.value}</div>
          </div>
        ))}
      </div>
      {lines.length > 0 && (
        <div className="trt-legend">
          {lines.map(l => {
            const first = l.pts[0].r, last = l.pts[l.pts.length - 1].r;
            const ch = last - first;
            return (
              <span key={l.key}>
                <i style={{ background: l.color }} />{l.label} <b>{last}</b>
                {ch !== 0 && <small style={{ color: ch > 0 ? 'var(--color-success)' : 'var(--color-danger)' }}>{ch > 0 ? `+${ch}` : ch}</small>}
              </span>
            );
          })}
        </div>
      )}
      {chart || (
        <div className="ptc-empty">
          {data ? <>{tr("No rated tournament games in this period.")} <Link to="/arenatournament">{tr("Join a tournament")}</Link> {tr("and your rating graph appears here.")}</> : tr('Loading…')}
        </div>
      )}
    </div>
  );
}

// Convert country name → 2-letter ISO code (case-insensitive)
function getCountryCode(country) {
  if (!country) return '';
  const trimmed = country.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  const nameToCode = {
    'Afghanistan':'AF','Albania':'AL','Algeria':'DZ','Angola':'AO','Argentina':'AR',
    'Armenia':'AM','Australia':'AU','Austria':'AT','Azerbaijan':'AZ','Bahrain':'BH',
    'Bangladesh':'BD','Belarus':'BY','Belgium':'BE','Bolivia':'BO','Brazil':'BR',
    'Bulgaria':'BG','Cambodia':'KH','Canada':'CA','Chile':'CL','China':'CN',
    'Colombia':'CO','Croatia':'HR','Cuba':'CU','Czechia':'CZ','Czech Republic':'CZ',
    'Denmark':'DK','Ecuador':'EC','Egypt':'EG','England':'GB','Ethiopia':'ET',
    'Finland':'FI','France':'FR','Georgia':'GE','Germany':'DE','Ghana':'GH',
    'Greece':'GR','Hungary':'HU','Iceland':'IS','India':'IN','Indonesia':'ID',
    'Iran':'IR','Iraq':'IQ','Ireland':'IE','Israel':'IL','Italy':'IT',
    'Jamaica':'JM','Japan':'JP','Jordan':'JO','Kazakhstan':'KZ','Kenya':'KE',
    'Kuwait':'KW','Kyrgyzstan':'KG','Latvia':'LV','Lebanon':'LB','Lithuania':'LT',
    'Malaysia':'MY','Mexico':'MX','Moldova':'MD','Mongolia':'MN','Morocco':'MA',
    'Myanmar':'MM','Nepal':'NP','Netherlands':'NL','New Zealand':'NZ','Nigeria':'NG',
    'Norway':'NO','Pakistan':'PK','Paraguay':'PY','Peru':'PE','Philippines':'PH',
    'Poland':'PL','Portugal':'PT','Qatar':'QA','Romania':'RO','Russia':'RU',
    'Saudi Arabia':'SA','Senegal':'SN','Serbia':'RS','Singapore':'SG','Slovakia':'SK',
    'Slovenia':'SI','South Africa':'ZA','South Korea':'KR','Spain':'ES',
    'Sri Lanka':'LK','Sweden':'SE','Switzerland':'CH','Syria':'SY','Taiwan':'TW',
    'Tajikistan':'TJ','Tanzania':'TZ','Thailand':'TH','Tunisia':'TN','Turkey':'TR',
    'Turkmenistan':'TM','Uganda':'UG','Ukraine':'UA','United Arab Emirates':'AE',
    'UAE':'AE','United Kingdom':'GB','UK':'GB','United States':'US','USA':'US',
    'United States of America':'US','Uruguay':'UY','Uzbekistan':'UZ',
    'Venezuela':'VE','Vietnam':'VN','Yemen':'YE','Zimbabwe':'ZW',
  };
  return nameToCode[trimmed]
    || nameToCode[trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()]
    || (() => {
         const lower = trimmed.toLowerCase();
         const key = Object.keys(nameToCode).find(k => k.toLowerCase() === lower);
         return key ? nameToCode[key] : '';
       })();
}

// <CountryFlag /> — renders an <img> from flagcdn.com so flags display on Windows too
// (Windows Segoe UI Emoji has no country-flag glyphs, so Unicode flags fall back to letters)
function CountryFlag({ country, height = 14, style }) {
  const code = getCountryCode(country);
  if (!code) return null;
  return (
    <img
      src={`https://flagcdn.com/${code.toLowerCase()}.svg`}
      alt={code}
      height={height}
      style={{ display: 'inline-block', verticalAlign: 'middle', borderRadius: 'var(--radius-sm)', boxShadow: '0 0 1px var(--color-black-a35)', ...style }}
      onError={(e) => { e.currentTarget.style.display = 'none'; }}
    />
  );
}

// Convert country name or 2-letter ISO code → Unicode flag emoji (kept for fallback)
function getCountryFlag(country) {
  const code = getCountryCode(country);
  if (!code) return '';
  return [...code].map(c => String.fromCodePoint(c.charCodeAt(0) + 127397)).join('');
}


// ─── Monthly Focus Helpers ───────────────────────────────────────────────────
function getMonthlyFocusBadge(completedDays, perfectDays) {
  if (!completedDays || completedDays === 0) return null;
  if (completedDays >= 7 && perfectDays >= 5) return { emoji: '🏆', name: tr('Champion') };
  if (perfectDays >= 5) return { emoji: '👑', name: tr('Perfect') };
  if (completedDays >= 7) return { emoji: '🎯', name: tr('Achiever') };
  if (completedDays >= 5) return { emoji: '🔥', name: tr('Dedicated') };
  if (completedDays >= 3) return { emoji: '⭐', name: tr('Active') };
  return { emoji: '🌱', name: tr('Beginner') };
}

function MFStatCard({ icon, label, value, accent }) {
  return (
    <div className="mfp-stat-card" style={{ '--mfp-accent': accent }}>
      <div className="mfp-stat-icon">{icon}</div>
      <div className="mfp-stat-value">{value}</div>
      <div className="mfp-stat-label">{label}</div>
    </div>
  );
}

// When `publicData` is provided (spectator view), the panel renders the VIEWED
// user's monthly-focus stats supplied by /api/public/profile/:displayName.
// Otherwise it fetches the logged-in user's own stats.
function MonthlyFocusPanel({ publicData = null }) {
  const [data, setData] = useState(publicData);
  const [mfLoading, setMfLoading] = useState(!publicData);

  const currentMonthLabel = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

  useEffect(() => {
    // Spectator view: data comes from props, no fetch needed.
    if (publicData) { setData(publicData); setMfLoading(false); return; }

    let alive = true;
    const load = async () => {
      try {
        const cur = await api.get('/api/public/monthly-focus/current');
        const focuses = cur.data.focuses || (cur.data.focus ? [cur.data.focus] : []);
        if (!focuses.length) { if (alive) setMfLoading(false); return; }

        const statsArr = await Promise.all(
          focuses.map(f =>
            api.get(`/api/public/monthly-focus/leaderboard?focusId=${f._id}`)
              .then(r => ({ focusId: f._id, stats: r.data.userStats }))
              .catch(() => ({ focusId: f._id, stats: null }))
          )
        );
        const statsMap = {};
        statsArr.forEach(s => { statsMap[s.focusId] = s.stats; });
        if (alive) setData({ focuses, statsMap });
      } catch { /* silent */ }
      finally { if (alive) setMfLoading(false); }
    };
    load();
    return () => { alive = false; };
  }, [publicData]);

  if (mfLoading) return null;

  const isOfficial = f => !f.createdBy || f.createdBy?.role === 'admin';

  const focuses = data?.focuses || [];
  const statsMap = data?.statsMap || {};

  const officialFocuses   = focuses.filter(isOfficial);
  const eliteFocuses      = focuses.filter(f => !isOfficial(f));
  const officialWithStats = officialFocuses.filter(f => statsMap[f._id]);
  const eliteWithStats    = eliteFocuses.filter(f => statsMap[f._id]);
  const tableRows         = [...officialWithStats, ...eliteWithStats];

  const hasAnything = officialFocuses.length > 0 || tableRows.length > 0;

  return (
    <div className="mfp-section">
      <div className="mfp-header">
        <div className="mfp-header-left">
          <span className="mfp-header-icon">🎯</span>
          <div>
            <h2 className="mfp-title">{tr("Monthly Focus Challenge")}</h2>
            <p className="mfp-month">{currentMonthLabel}</p>
          </div>
        </div>
        <Link to="/monthly-focus" className="mfp-view-all">{tr("View All →")}</Link>
      </div>
      {!hasAnything && <p style={{ color: 'var(--color-text-faint)', fontSize: 13, margin: '8px 0 0' }}>{tr("No Monthly Focus challenge active this month.")}</p>}

      {/* Official challenge horizontal stat cards */}
      {officialWithStats.map(focus => {
        const s = data.statsMap[focus._id];
        const badge = getMonthlyFocusBadge(s.completedDays, s.perfectDays);
        return (
          <div key={focus._id} className="mfp-official-block">
            <div className="mfp-official-badge-label">{tr("🏛️ ChessNexus Official")}</div>
            <div className="mfp-official-focus-name">{focus.title}</div>
            <div className="mfp-stat-cards">
              <MFStatCard icon="🏅" label={tr("Rank")}         value={s.rank ? `#${s.rank}` : '—'}       accent="var(--color-warning)" />
              <MFStatCard icon="⚡" label={tr("XP Earned")}    value={s.focusXp ?? 0}                      accent="var(--color-accent)" />
              <MFStatCard icon="🧠" label={tr("Skill Score")}  value={s.skillScore ?? 0}                   accent="var(--color-accent-2)" />
              <MFStatCard icon="🎖️" label={tr("Badge")}        value={badge ? `${badge.emoji} ${badge.name}` : '—'} accent="var(--color-success)" />
              <MFStatCard icon="✨" label={tr("Perfect Days")} value={s.perfectDays ?? 0}                  accent="#e879f9" />
            </div>
          </div>
        );
      })}

      {/* Invite to join if official challenge active but user hasn't played */}
      {officialWithStats.length === 0 && officialFocuses.length > 0 && (
        <div className="mfp-join-invite">
          <span>{tr("🏛️ An official Monthly Focus challenge is active this month!")}</span>
          <Link to="/monthly-focus" className="mfp-join-link">{tr("Join now →")}</Link>
        </div>
      )}

      {/* Table: all participated focuses */}
      {tableRows.length > 0 && (
        <div className="mfp-table-wrap">
          <table className="mfp-table">
            <thead>
              <tr>
                <th>{tr("Challenge")}</th>
                <th>{tr("Rank")}</th>
                <th>{"XP"}</th>
                <th>{tr("Skill Score")}</th>
                <th>{tr("Badge")}</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map(focus => {
                const s = data.statsMap[focus._id];
                const off = isOfficial(focus);
                const badge = getMonthlyFocusBadge(s.completedDays, s.perfectDays);
                const creator = off ? tr('ChessNexus') : (focus.createdBy?.displayName || focus.createdBy?.username || tr('Elite'));
                return (
                  <tr key={focus._id} className={off ? 'mfp-row-official' : ''}>
                    <td>
                      <Link to={`/monthly-focus`} className="mfp-focus-name-link">
                        {off && <span className="mfp-official-dot">🏛️</span>}
                        <span>{focus.title}</span>
                        <span className="mfp-creator-tag">{tr("by")} {creator}</span>
                      </Link>
                    </td>
                    <td className="mfp-td-rank">{s.rank ? `#${s.rank}` : '—'}</td>
                    <td className="mfp-td-xp">{s.focusXp ?? 0}</td>
                    <td className="mfp-td-skill">{s.skillScore ?? 0}</td>
                    <td className="mfp-td-badge">{badge ? `${badge.emoji} ${badge.name}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function UserDashboard() {
  const { displayName: routeDisplayName } = useParams();
  const [user, setUser] = useState(null);
  // Founding Supporter → permanent 👑 instead of the ☕. Hook must run unconditionally
  // (rules of hooks), so it takes undefined while `user` is still loading.
  const isFounder = useIsFoundingSupporter(user?.username, user?.displayName, user?._id || user?.id);

  // Name length → size bucket for the welcome heading. CSS cannot measure text,
  // so the length picks the class and the stylesheet holds the actual sizes
  // (per breakpoint). Short names get to look big; long ones step down instead
  // of wrapping into an ugly stack or overflowing the card on a phone.
  const nameLen = (user?.displayName || user?.username || '').length;
  const nameSizeClass =
    nameLen <= 8  ? 'welcome-title--short' :
    nameLen <= 14 ? 'welcome-title--mid'   :
    nameLen <= 22 ? 'welcome-title--long'  :
                    'welcome-title--xlong';
  const [badges, setBadges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [isStudent, setIsStudent] = useState(false); // accepted a coach request
  const [hoveredCard, setHoveredCard] = useState(null);
  const [showSessionDebug, setShowSessionDebug] = useState(false);
  const [sessionDebug, setSessionDebug] = useState(null);
  const [keepOnExpiry, setKeepOnExpiry] = useState(localStorage.getItem('sessionDebugKeepOnExpiry') === 'true');
  const [animatedCards, setAnimatedCards] = useState(new Set());
  const [events, setEvents] = useState([]);
  const [dismissedNotifications, setDismissedNotifications] = useState(new Set(JSON.parse(localStorage.getItem('dismissedEventNotifications') || '[]')));
  const [profileLinkCopied, setProfileLinkCopied] = useState(false);
  const [showTrophyTooltip, setShowTrophyTooltip] = useState(false);
  // Dashboard tabs. Performance stats live on the page; tabs hold one focused
  // section each: Activity (heatmap) / Achievements / Games.
  // Default to 'activity' but remember the last tab a returning user was on.
  const [puzzleCardRange, setPuzzleCardRange] = useState('24h');
  const [puzzleCardStats24, setPuzzleCardStats24] = useState(null);
  const [puzzleCardStats7d, setPuzzleCardStats7d] = useState(null);
  const puzzleCardStats = puzzleCardRange === '7d' ? puzzleCardStats7d : puzzleCardStats24;
  useEffect(() => {
    if (!user) return;
    api.get('/api/public/puzzle-stats/range?range=24h').then(r => setPuzzleCardStats24(r.data)).catch(() => {});
    api.get('/api/public/puzzle-stats/range?range=7d').then(r => setPuzzleCardStats7d(r.data)).catch(() => {});
  }, [user]);



  const [ownArenaSummary, setOwnArenaSummary] = useState(null);
  useEffect(() => {
    if (!user || routeDisplayName) return;
    const dn = user.displayName || user.username;
    if (!dn) return;
    api.get(`/api/public/profile/${encodeURIComponent(dn)}`)
      .then(r => setOwnArenaSummary(r.data?.arenaSummary || null))
      .catch(() => {});
  }, [user, routeDisplayName]);

  const [raceModalOpen, setRaceModalOpen] = useState(false);
  const [raceModalType, setRaceModalType] = useState(null);
  const openRaceModal = (type) => { setRaceModalType(type); setRaceModalOpen(true); };
  // ── Dock views (?view=) ──
  // A visitor to /player/:name sees the profile views only — Guide and Coach
  // are about the viewer's own account.
  const [searchParams, setSearchParams] = useSearchParams();
  const dockViews = routeDisplayName
    ? DOCK_VIEWS.filter(v => v.id !== 'guide' && v.id !== 'coach')
    : DOCK_VIEWS;
  const requestedView = searchParams.get('view');
  const activeView = dockViews.some(v => v.id === requestedView) ? requestedView : 'home';
  // ── "NEW" badge on Guide ──
  const viewerUid = !routeDisplayName ? (user?._id || user?.id) : null;
  const [guideSeen, setGuideSeen] = useState(true);
  useEffect(() => {
    if (!viewerUid) return;
    let seen = Date.now() > GUIDE_NEW_UNTIL;
    if (!seen) { try { seen = localStorage.getItem(guideSeenKey(viewerUid)) === '1'; } catch { /* storage blocked */ } }
    if (!seen && activeView === 'guide') {
      seen = true;
      try { localStorage.setItem(guideSeenKey(viewerUid), '1'); } catch { /* storage blocked */ }
    }
    setGuideSeen(seen);
  }, [viewerUid, activeView]);
  // Views mount on first visit and then stay mounted (just hidden), so going
  // back to one doesn't refetch it.
  const [visitedViews, setVisitedViews] = useState(() => new Set([activeView]));
  useEffect(() => {
    setVisitedViews(prev => (prev.has(activeView) ? prev : new Set(prev).add(activeView)));
  }, [activeView]);
  const isVisited = (v) => v === activeView || visitedViews.has(v);

  // Who coaches this user decides where the Coach button goes:
  //   private coach (or an accepted coach request) → /my-coach
  //   admin coach only                           → Student Portal (/attendance)
  //   no coach                                   → the Coach view's join form
  const [myCoaches, setMyCoaches] = useState(null);
  useEffect(() => {
    if (routeDisplayName || !localStorage.getItem('authToken')) return;
    let alive = true;
    api.get('/api/coach-attendance/my/coaches')
      .then(r => { if (alive) setMyCoaches(Array.isArray(r.data) ? r.data : []); })
      .catch(() => { if (alive) setMyCoaches([]); });
    return () => { alive = false; };
  }, [routeDisplayName]);

  // 30-day puzzle series for the Puzzles & Arena graph (own dashboard only;
  // the public profile payload carries 24h/7d only).
  const [puzzleStats30d, setPuzzleStats30d] = useState(null);
  useEffect(() => {
    if (routeDisplayName || !localStorage.getItem('authToken') || !isVisited('puzzles')) return;
    if (puzzleStats30d) return;
    api.get('/api/public/puzzle-stats/range?range=30d').then(r => setPuzzleStats30d(r.data)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeDisplayName, activeView]);
  const [publicView, setPublicView] = useState(null); // when viewing another user's profile: { activity, trainingStats, arenaSummary }
  // The profile owner's app theme, so their profile renders in their colours
  // for whoever opens it. null until the fetch lands, and for owners who never
  // picked one — ThemeScope treats null as "use the viewer's theme".
  const [profileThemeId, setProfileThemeId] = useState(null);
  // Edit profile modal
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editCountry, setEditCountry] = useState('');
  const [editCurrentPw, setEditCurrentPw] = useState('');
  const [editNewPw, setEditNewPw] = useState('');
  const [editConfirmPw, setEditConfirmPw] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editMsg, setEditMsg] = useState(null); // { type: 'ok'|'err', text: string }
  const navigate = useNavigate();
  const isPublicView = Boolean(routeDisplayName);
  // Viewer is logged in only if they actually have a token
  const isViewerLoggedIn = Boolean(localStorage.getItem('authToken'));
  const cardRefs = useRef([]);

  // Track public profile views (once per profile)
  useEffect(() => {
    if (isPublicView && routeDisplayName) {
      trackEvent('profile_viewed', { profile: routeDisplayName });
    }
  }, [isPublicView, routeDisplayName]);

  // Whether the viewer has accepted a coach request (is an active student).
  // Gates the "Student Attendance" card. Skipped on public profile views.
  useEffect(() => {
    if (isPublicView) return;
    let alive = true;
    api.get('/api/coach/my-coaches')
      .then(res => { if (alive) setIsStudent(!!res.data?.isStudent); })
      .catch(() => {});
    return () => { alive = false; };
  }, [isPublicView]);

  const coachTarget = (() => {
    if (isPublicView) return null;
    const list = myCoaches || [];
    if (isStudent || list.some(c => !c.isAdmin)) return '/my-coach';
    if (list.some(c => c.isAdmin)) return '/attendance';
    return null;
  })();
  const selectView = (v) => {
    if (v === 'coach' && coachTarget) { navigate(coachTarget); return; }
    if (v === activeView) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const next = new URLSearchParams(searchParams);
    if (v === 'home') next.delete('view'); else next.set('view', v);
    setSearchParams(next, { replace: true });
    window.scrollTo({ top: 0 });
  };
  // A student who already has a coach never sees the join page: a ?view=coach
  // link (or the coach list arriving after they clicked) sends them on.
  useEffect(() => {
    if (activeView === 'coach' && coachTarget) navigate(coachTarget, { replace: true });
  }, [activeView, coachTarget, navigate]);


  // Intersection Observer for scroll animations
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const cardIndex = parseInt(entry.target.dataset.cardIndex);
            setAnimatedCards(prev => new Set([...prev, cardIndex]));
          }
        });
      },
      {
        threshold: 0.3,
        rootMargin: '0px 0px -50px 0px'
      }
    );

    cardRefs.current.forEach((ref) => {
      if (ref) observer.observe(ref);
    });

    return () => observer.disconnect();
  }, []);

  // Fetch user and badge data
  useEffect(() => {
    // ── Public view: fetch from /api/public/profile/:displayName ─────────────
    if (isPublicView) {
      const fetchPublic = async () => {
        setLoading(true);
        try {
          const apiBase = import.meta.env.VITE_API_URL || window.location.origin;
          const res = await fetch(`${apiBase}/api/public/profile/${encodeURIComponent(routeDisplayName)}`);
          if (res.status === 404) {
            setErr(tr("Player \"{routeDisplayName}\" not found.", { routeDisplayName: routeDisplayName }));
            setLoading(false);
            return;
          }
          if (!res.ok) throw new Error('Failed to load profile');
          const data = await res.json();
          // SPREAD FIRST, then override. This used to hand-copy ~25 named
          // fields, which meant every field the API added was silently dropped
          // here until someone remembered this list — `nexusTitle` was, so a
          // Nexus Coach showed as "NC bb" in every leaderboard and as a bare
          // "bb" on their own profile page. Spreading makes the public view
          // inherit new fields the way the own-dashboard path already does
          // (it just calls setUser(u)); the explicit keys below are only the
          // ones that genuinely differ for a spectator.
          setUser({
            ...data,
            _id: data.username, // use username as a stable identifier (no real _id is exposed publicly)
            id: data.username,
            displayName: data.displayName,
            username: data.username,
            role: data.role, // so role badges (e.g. 💎 Elite) show on the public/spectate profile
            isCoach: !!data.isCoach,
            coachVerified: !!data.coachVerified,
            country: data.country,
            liveRating: data.liveRating,
            ratings: data.ratings || {},
            highestTimedRaceScore: data.highestTimedRaceScore,
            highestArenaRaceScore: data.highestArenaRaceScore,
            highestTeamRaceScore: data.highestTeamRaceScore,
            profilePhotoUrl: data.profilePhotoUrl,
            activeAvatar: data.activeAvatar,
            activeAvatarUrl: data.activeAvatarUrl,
            activeLego: data.activeLego,
            active3dModel: data.active3dModel,
            arenaCrownTier: data.arenaCrownTier,
            marathonTrophies: data.marathonTrophies || { first: 0, second: 0, third: 0 },
            teamBattleTrophies: data.teamBattleTrophies || 0,
            chessExperience: data.chessExperience,
            chessComUsername: data.chessComUsername,
            lichessUsername: data.lichessUsername,
            memberSince: data.memberSince,
            coffeeSupporter: !!data.coffeeSupporter,
            xpWallet: data.xpWallet || { total: 0, bySource: {} }, // spectators see the full breakdown too
            enrolled: false, // never show student attendance on public profile
          });
          setBadges(data.badges || []);
          setProfileThemeId(data.uiTheme || null);
          setPublicView({
            activity: data.activity || { activeDates: [], stats: { totalDays: 0, currentStreak: 0, totalMinutes: 0 } },
            trainingStats: data.trainingStats || { correct: 0, wrong: 0 },
            arenaSummary: data.arenaSummary || { totalTournaments: 0, totalGamesPlayed: 0, arenaCrownTier: 'none', arenaCarryPoints: 0 },
            monthlyFocus: data.monthlyFocus || { focuses: [], statsMap: {} },
            puzzleStatsRange: data.puzzleStatsRange || null,
          });
          setErr(null);
        } catch (e) {
          setErr(e.message || 'Failed to load profile');
        } finally {
          setLoading(false);
        }
      };
      fetchPublic();
      return;
    }

    // ── Own dashboard: existing behavior ─────────────────────────────────────
    // If there's no token at all, show the guest view (BestRacers) — don't call the API
    if (!localStorage.getItem('authToken')) {
      setLoading(false);
      return;
    }

    const fetchData = async (retryCount = 0) => {
      setLoading(true);
      try {
        const userRes = await api.get('/api/auth/me', {
          headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
          timeout: 10000
        });

        if (userRes.data && userRes.data.user) {
          const u = userRes.data.user;
          setUser(u);
          setBadges(u.badges || u.earnedBadges || []);
        } else {
          throw new Error('Invalid user data structure');
        }
        setErr(null);
      } catch (e) {
        if (retryCount < 2 && (e.code === 'NETWORK_ERROR' || e.response?.status >= 500)) {
          setTimeout(() => fetchData(retryCount + 1), retryCount === 0 ? 800 : 2000);
          return;
        }

        if (e.response?.status === 401) {
          setErr(tr('Session expired. Please log in again.'));
          setTimeout(() => navigate('/login'), 3000);
        } else if (e.code === 'NETWORK_ERROR' || !navigator.onLine) {
          setErr(tr('Network connection issue. Please check your internet and try again.'));
        } else {
          setErr(e?.response?.data?.message || e.message || 'Failed to load dashboard');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [navigate, keepOnExpiry, isPublicView, routeDisplayName]);

  const COUNTRY_LIST = [
    'Afghanistan','Albania','Algeria','Angola','Argentina','Armenia','Australia','Austria',
    'Azerbaijan','Bahrain','Bangladesh','Belarus','Belgium','Bolivia','Brazil','Bulgaria',
    'Cambodia','Canada','Chile','China','Colombia','Croatia','Cuba','Czechia','Denmark',
    'Ecuador','Egypt','Ethiopia','Finland','France','Georgia','Germany','Ghana','Greece',
    'Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Israel','Italy',
    'Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kuwait','Kyrgyzstan','Latvia','Lebanon',
    'Lithuania','Malaysia','Mexico','Moldova','Mongolia','Morocco','Myanmar','Nepal',
    'Netherlands','New Zealand','Nigeria','Norway','Pakistan','Paraguay','Peru','Philippines',
    'Poland','Portugal','Qatar','Romania','Russia','Saudi Arabia','Senegal','Serbia',
    'Singapore','Slovakia','Slovenia','South Africa','South Korea','Spain','Sri Lanka',
    'Sweden','Switzerland','Syria','Taiwan','Tajikistan','Tanzania','Thailand','Tunisia',
    'Turkey','Turkmenistan','Uganda','Ukraine','United Arab Emirates','United Kingdom',
    'United States','Uruguay','Uzbekistan','Venezuela','Vietnam','Yemen','Zimbabwe',
  ];

  async function saveCountry(e) {
    e.preventDefault();
    if (!editCountry.trim()) return setEditMsg({ type: 'err', text: tr('Please select a country.') });
    setEditSaving(true);
    setEditMsg(null);
    try {
      const apiBase = import.meta.env.VITE_API_URL || window.location.origin;
      const res = await fetch(`${apiBase}/api/user/update-country`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ country: editCountry.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return setEditMsg({ type: 'err', text: data.message || tr('Failed to update country.') });
      setUser(prev => ({ ...prev, country: data.country }));
      setEditMsg({ type: 'ok', text: tr('Country updated!') });
    } catch {
      setEditMsg({ type: 'err', text: tr('Network error.') });
    } finally {
      setEditSaving(false);
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    if (!editCurrentPw || !editNewPw || !editConfirmPw) return setEditMsg({ type: 'err', text: tr('Fill all password fields.') });
    if (editNewPw.length < 6) return setEditMsg({ type: 'err', text: tr('New password must be at least 6 characters.') });
    if (editNewPw !== editConfirmPw) return setEditMsg({ type: 'err', text: tr('New passwords do not match.') });
    setEditSaving(true);
    setEditMsg(null);
    try {
      const apiBase = import.meta.env.VITE_API_URL || window.location.origin;
      const res = await fetch(`${apiBase}/api/user/change-password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ currentPassword: editCurrentPw, newPassword: editNewPw }),
      });
      const data = await res.json();
      if (!res.ok) return setEditMsg({ type: 'err', text: data.message || tr('Failed to change password.') });
      setEditMsg({ type: 'ok', text: tr('Password changed!') });
      setEditCurrentPw(''); setEditNewPw(''); setEditConfirmPw('');
    } catch {
      setEditMsg({ type: 'err', text: tr('Network error.') });
    } finally {
      setEditSaving(false);
    }
  }

  return (
    // A profile is shown in ITS OWNER'S theme, for everyone who opens it —
    // the owner and any visitor alike. Cards, buttons and badges follow
    // because they read --color-* tokens rather than fixed colours.
    //
    // Only in public-profile view (`/player/:name`). The signed-in dashboard is
    // your own app and stays in your own theme. Scoped to this container rather
    // than <html> so a visitor's sidebar keeps their colours: visiting a gold
    // profile should not make someone think their own settings changed.
    //
    // profileThemeId is null until the fetch lands, and ThemeScope renders a
    // passthrough for null — so the page paints in the viewer's theme first and
    // adopts the owner's once known, never flashing an unrelated palette.
    <ThemeScope themeId={isPublicView ? profileThemeId : null}>
    <div className="dashboard-container">
      <style>{`
        @keyframes bounce { 0%,20%,50%,80%,100%{transform:translateY(0);}40%{transform:translateY(-10px);}60%{transform:translateY(-5px);} }
        @keyframes slideIn { from{opacity:0;transform:scale(0.95);} to{opacity:1;transform:scale(1);} }
      `}</style>


      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div
          onClick={() => setShowEditProfile(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9000,
            background: 'var(--color-black-a65)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: '16px',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--obsidian-card, #1a1f2e)',
              border: '1px solid var(--obsidian-border, var(--color-white-a10))',
              borderRadius: 'var(--radius-xl)', padding: '28px 32px', width: '100%', maxWidth: '420px',
              animation: 'slideIn 0.18s ease',
            }}
          >
            <h2 style={{ margin: '0 0 20px', color: 'var(--obsidian-accent, #7dd3fc)', fontSize: '18px' }}>
              {tr("✏️ Edit Profile")}
            </h2>

            {/* Country */}
            <form onSubmit={saveCountry} style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', color: 'var(--color-text-muted)', fontSize: '13px', marginBottom: '6px' }}>
                {tr("Country")}
              </label>
              <select
                value={editCountry}
                onChange={e => setEditCountry(e.target.value)}
                style={{
                  width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-md)',
                  background: 'var(--color-white-a07)', color: 'var(--color-text)',
                  border: '1px solid var(--color-white-a13)', fontSize: '14px', marginBottom: '10px',
                }}
              >
                <option value="">{tr("— Select country —")}</option>
                {COUNTRY_LIST.map(c => (
                  <option key={c} value={c}>{getCountryFlag(c)} {c}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={editSaving}
                style={{
                  padding: '8px 20px', borderRadius: 'var(--radius-md)', fontSize: '13px', fontWeight: '600',
                  background: 'var(--obsidian-accent, #7dd3fc)', color: '#0f172a',
                  border: 'none', cursor: editSaving ? 'not-allowed' : 'pointer', opacity: editSaving ? 0.6 : 1,
                }}
              >
                {tr("Save Country")}
              </button>
            </form>

            <hr style={{ border: 'none', borderTop: '1px solid var(--color-white-a10)', margin: '0 0 20px' }} />

            {/* Change Password */}
            <form onSubmit={savePassword}>
              <label style={{ display: 'block', color: 'var(--color-text-muted)', fontSize: '13px', marginBottom: '10px', fontWeight: '600' }}>
                {tr("Change Password")}
              </label>
              {[
                { label: tr('Current password'), val: editCurrentPw, set: setEditCurrentPw },
                { label: tr('New password'), val: editNewPw, set: setEditNewPw },
                { label: tr('Confirm new password'), val: editConfirmPw, set: setEditConfirmPw },
              ].map(({ label, val, set }) => (
                <div key={label} style={{ marginBottom: '10px' }}>
                  <label style={{ display: 'block', color: 'var(--color-text-muted)', fontSize: '12px', marginBottom: '4px' }}>{label}</label>
                  <input
                    type="password"
                    value={val}
                    onChange={e => set(e.target.value)}
                    autoComplete="off"
                    style={{
                      width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-md)', boxSizing: 'border-box',
                      background: 'var(--color-white-a07)', color: 'var(--color-text)',
                      border: '1px solid var(--color-white-a13)', fontSize: '14px',
                    }}
                  />
                </div>
              ))}
              <button
                type="submit"
                disabled={editSaving}
                style={{
                  marginTop: '4px', padding: '8px 20px', borderRadius: 'var(--radius-md)', fontSize: '13px', fontWeight: '600',
                  background: 'var(--color-accent-2)', color: 'var(--color-text)',
                  border: 'none', cursor: editSaving ? 'not-allowed' : 'pointer', opacity: editSaving ? 0.6 : 1,
                }}
              >
                {tr("Change Password")}
              </button>
            </form>

            {editMsg && (
              <p style={{
                marginTop: '14px', padding: '8px 12px', borderRadius: 'var(--radius-md)', fontSize: '13px',
                background: editMsg.type === 'ok' ? 'rgba(20,184,166,0.15)' : 'var(--color-danger-a12)',
                color: editMsg.type === 'ok' ? '#2dd4bf' : 'var(--color-danger)',
                border: `1px solid ${editMsg.type === 'ok' ? 'rgba(45,212,191,0.3)' : 'var(--color-danger-a30)'}`,
              }}>
                {editMsg.type === 'ok' ? '✓ ' : '⚠ '}{editMsg.text}
              </p>
            )}

            <button
              onClick={() => setShowEditProfile(false)}
              style={{
                marginTop: '18px', width: '100%', padding: '8px', borderRadius: 'var(--radius-md)',
                background: 'transparent', color: 'var(--color-text-faint)',
                border: '1px solid var(--color-white-a10)', fontSize: '13px', cursor: 'pointer',
              }}
            >
              {tr("Close")}
            </button>
          </div>
        </div>
      )}

      <div className="main-content">

        {/* Event notifications now live in the sidebar bell (see data/notifications.js) */}

        {/* The Guide tab is the player's training plan — it opens straight on
            the level card, without the profile header. */}
        {user && activeView !== 'guide' && (
          <div className="welcome-section">
            <div className="welcome-avatar-col">
              <div className="welcome-avatar-wrap">
                {user.activeLego && !(user.profilePhotoUrl || user.activeAvatarUrl) && !user.active3dModel ? (
                  <div className="welcome-avatar-initials welcome-avatar-emoji">🧱</div>
                ) : (
                  <UserAvatar user={user} size={120} live />
                )}
              </div>
            </div>
            <div className="welcome-text">
              <h1 className={`welcome-title ${nameSizeClass}`}>
                {/* Just the name, own view and public view alike — no
                    "Welcome,". The greeting ate a line of the card and said
                    nothing; the name is the content. Phones already dropped it;
                    this is that everywhere. NexusTitle sits before the name, so
                    it reads "NC bb" the way a title does everywhere else. */}
                <NexusTitle title={user.nexusTitle} />{user.displayName}
                {/* A Founding Supporter's permanent 👑 wins. Otherwise the entry
                    tier gets the ♞ — but a titled supporter already has letters,
                    so they never also carry an icon. */}
                {isFounder
                  ? <FoundingBadge size={26} />
                  : (user.coffeeSupporter && !user.nexusTitle && <KnightBadge size={26} />)}
                {/* Styling lives in CSS (.welcome-elite), not inline: on phones
                    the pill is stripped back to a bare 💎 beside the name, and a
                    media query cannot override an inline style. */}
                {user.role === 'elite' && (
                  <span className="welcome-elite" title={tr("Elite")}>
                    💎<span className="welcome-elite-text"> {tr("Elite")}</span>
                  </span>
                )}
                {/* Flag beside the NAME on phones only. It is rendered twice —
                    here and in the pill row below — and CSS shows exactly one:
                    a single node cannot occupy both places, and moving it with
                    JS would need a resize listener that could flicker. The pill
                    row is tight on a phone, so freeing that slot keeps the
                    identity pills on one line. */}
                {user.country && (
                  <span
                    className="welcome-title-flag"
                    title={user.country}
                    aria-hidden="true"
                  >
                    <CountryFlag country={user.country} height={20} />
                  </span>
                )}
              </h1>
              {isPublicView ? (
                <p className="welcome-quote" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  {user.country && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <CountryFlag country={user.country} height={16} />
                      {user.country}
                    </span>
                  )}
                  {user.chessExperience && <span>• {user.chessExperience}</span>}
                  {user.memberSince && <span>• Member since {new Date(user.memberSince).getFullYear()}</span>}
                  {user.isCoach && user.coachVerified && <CoachBadge />}
                </p>
              ) : (
                <p className="welcome-quote welcome-meta-row">
                  {/* Share leads the row as a bare 🔗 — the label was redundant
                      next to the icon and pushed the identity pills along. The
                      tooltip and aria-label carry the meaning for anyone who
                      needs it; a tick replaces the icon once the link is copied. */}
                  <button
                    className={`welcome-meta-pill welcome-share-btn${profileLinkCopied ? ' is-copied' : ''}`}
                    onClick={() => {
                      const link = `${window.location.origin}/player/${encodeURIComponent(user.displayName || user.username)}`;
                      navigator.clipboard.writeText(link);
                      setProfileLinkCopied(true);
                      setTimeout(() => setProfileLinkCopied(false), 2500);
                    }}
                    title={profileLinkCopied ? tr('Profile link copied') : tr('Copy a link to your public profile')}
                    aria-label={profileLinkCopied ? tr('Profile link copied') : tr('Share profile')}
                  >
                    {profileLinkCopied ? '✓' : '🔗'}
                  </button>
                  {user.memberSince && (
                    <span className="welcome-meta-pill">{tr("📅 Joined")} {new Date(user.memberSince).getFullYear()}</span>
                  )}
                  {user.isCoach && user.coachVerified && <CoachBadge />}
                  {user.country && (
                    <span className="welcome-meta-flag" title={user.country} aria-label={user.country}>
                      <CountryFlag country={user.country} height={18} />
                    </span>
                  )}
                </p>
              )}
            </div>

            {user.biography && (
              <div className="welcome-bio">
                <p>“{user.biography}”</p>
              </div>
            )}

            {/* Right-side trophies: Focus Champion + Marathon + Team Battle + Arena Crown */}
            {(() => {
              const mt = user.marathonTrophies || { first: 0, second: 0, third: 0 };
              const hasMarathon = (mt.first + mt.second + mt.third) > 0;
              const teamBattleTrophies = user.teamBattleTrophies || 0;
              const hasTeamBattle = teamBattleTrophies > 0;
              const hasCrown = user.arenaCrownTier && user.arenaCrownTier !== 'none';
              if (!user.isFocusChampion && !hasMarathon && !hasTeamBattle && !hasCrown) return null;
              return (
              <div className="welcome-trophies-panel">
                {user.isFocusChampion && (
                  <div
                    className="focus-champion-trophy"
                    style={{ marginLeft: 0, padding: '0 3px' }}
                    onMouseEnter={() => setShowTrophyTooltip(true)}
                    onMouseLeave={() => setShowTrophyTooltip(false)}
                  >
                    <img
                      src="/monthlyfocuschampion.png"
                      alt={tr("Monthly Focus Champion")}
                      className="champion-trophy-img"
                    />
                    {showTrophyTooltip && (
                      <div className="champion-trophy-tooltip">
                        <span className="champion-trophy-tooltip-title">{tr("🏆 Monthly Focus Champion")}</span>
                        <span className="champion-trophy-tooltip-desc">
                          {tr("Awarded for achieving 5 or more")} <strong>{tr("perfect days")}</strong> {tr("in the Monthly Focus Challenge.")}
                          A perfect day means completing all required tasks without missing anything.
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {hasMarathon && (
                  <>
                    {user.isFocusChampion && (
                      <div className="welcome-trophy-divider" />
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 3px' }}>
                      {[
                        { key: 'first',  img: 'marathonfirst',  label: tr('Marathon Champion · 1st Place'), count: mt.first },
                        { key: 'second', img: 'marathonsecond', label: tr('Marathon Runner-up · 2nd Place'), count: mt.second },
                        { key: 'third',  img: 'marathonthird',  label: tr('Marathon · 3rd Place'), count: mt.third },
                      ].filter(m => m.count > 0).map(m => (
                        <span
                          key={m.key}
                          title={`${m.label}${m.count > 1 ? ` ×${m.count}` : ''}`}
                          style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
                        >
                          <img
                            src={`/arenadashboardcrowns/${m.img}.png`}
                            alt={m.label}
                            className="welcome-trophy-img"
                            style={{ objectFit: 'contain', display: 'block' }}
                          />
                          {m.count > 1 && (
                            <span style={{
                              position: 'absolute', bottom: '2px', right: '-2px',
                              minWidth: '18px', height: '18px', padding: '0 4px', borderRadius: 'var(--radius-pill)',
                              background: 'var(--color-black-a65)', border: '1px solid var(--color-white-a13)',
                              color: 'var(--color-warning)', fontSize: '11px', fontWeight: 800,
                              display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
                            }}>
                              ×{m.count}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {hasTeamBattle && (
                  <>
                    {(user.isFocusChampion || hasMarathon) && (
                      <div className="welcome-trophy-divider" />
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', padding: '0 3px' }}>
                      <span
                        title={`Team Battle Champion${teamBattleTrophies > 1 ? ` ×${teamBattleTrophies}` : ''}`}
                        style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
                      >
                        <img
                          src="/arenadashboardcrowns/teambattle.png"
                          alt={tr("Team Battle Champion")}
                          className="welcome-trophy-img"
                          style={{ objectFit: 'contain', display: 'block' }}
                        />
                        {teamBattleTrophies > 1 && (
                          <span style={{
                            position: 'absolute', bottom: '2px', right: '-2px',
                            minWidth: '18px', height: '18px', padding: '0 4px', borderRadius: 'var(--radius-pill)',
                            background: 'var(--color-black-a65)', border: '1px solid var(--color-white-a13)',
                            color: 'var(--color-accent-2)', fontSize: '11px', fontWeight: 800,
                            display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
                          }}>
                            ×{teamBattleTrophies}
                          </span>
                        )}
                      </span>
                    </div>
                  </>
                )}
                {(() => {
                  const tier = user.arenaCrownTier;
                  if (!tier || tier === 'none') return null;
                  const cs = {
                    bronze:   { color: '#c08457', label: tr('Bronze Crown') },
                    silver:   { color: 'var(--color-text)', label: tr('Silver Crown') },
                    gold:     { color: 'var(--color-warning)', label: tr('Gold Crown') },
                    platinum: { color: 'var(--color-text)', label: tr('Platinum Crown') },
                    gem:      { color: 'var(--color-accent-2)', label: tr('Gem Crown') },
                  }[tier];
                  if (!cs) return null;
                  return (
                    <>
                      {(user.isFocusChampion || hasMarathon || hasTeamBattle) && (
                        <div className="welcome-trophy-divider" />
                      )}
                      <div className="arena-crown-widget" style={{ padding: '0 3px' }}>
                        <span className={`arena-crown-trophy tier-${tier}`}>👑</span>
                        <span className="arena-crown-label" style={{ color: cs.color }}>
                          {cs.label}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
              );
            })()}
          </div>
        )}

        {/* ── Dock views. Home stays mounted (display:contents/none) so
            TodayStrip and the activity tracker don't refetch on every switch;
            the other views mount on first visit and then stay mounted. ── */}
        {user && (
          <>
            <div style={{ display: activeView === 'home' ? 'contents' : 'none' }}>
            {/* Stats Bar — 4 ratings (bullet / blitz / rapid / classical) */}
            <StatsBar ratings={user.ratings} />

            {!isPublicView && <TodayStrip />}

            {/* Two-column card: 65% Practice Activity | 35% right panel.
                The columns live in CSS (.dash-two-col), NOT inline: an inline
                gridTemplateColumns can't be overridden by a media query, so on a
                390px phone this stayed 2-up and squeezed Practice Activity into a
                ~65px column — that's what broke the text into one word per line. */}
            <div className="dash-two-col">
              <div style={{ overflow: 'hidden' }}>
                <ActivityTracker publicData={publicView?.activity || null} />
              </div>
              <div style={{
                background: 'var(--obsidian-surface-elevated, var(--color-surface))',
                border: '1px solid var(--obsidian-border, var(--color-border))',
                borderRadius: 'var(--radius-2xl)',
                padding: '20px 18px',
                boxShadow: 'var(--obsidian-shadow, 0 8px 32px var(--color-black-a50))',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}>
                {/* XP Wallet — above Highest Race Points */}
                {user && <XpWallet wallet={user.xpWallet} />}

                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--obsidian-accent, #06b6d4)', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 4 }}>
                  {tr("🏆 Highest Race Points")}
                </div>
                {[
                  { icon: '🏃‍♂️', label: tr('Individual Race'), value: user?.highestTimedRaceScore || 0, type: 'timedRace' },
                  { icon: '🏟️',   label: tr('Arena Race'),      value: user?.highestArenaRaceScore || 0, type: 'arenaRace' },
                  { icon: '👥',   label: tr('Team Race'),       value: user?.highestTeamRaceScore || 0,  type: 'teamRace' },
                ].map(r => (
                  <div
                    key={r.label}
                    onClick={() => openRaceModal(r.type)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14,
                      padding: '14px 16px', borderRadius: 'var(--radius-lg)', cursor: 'pointer',
                      background: 'var(--obsidian-panel, linear-gradient(180deg,var(--color-white-a04),var(--color-white-a04)))',
                      border: '1px solid var(--obsidian-border, var(--color-border))',
                      transition: 'transform 0.18s, border-color 0.18s, box-shadow 0.18s',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.transform = 'translateY(-3px)';
                      e.currentTarget.style.borderColor = 'var(--color-accent-a30)';
                      e.currentTarget.style.boxShadow = '0 8px 24px var(--color-accent-a20)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.transform = '';
                      e.currentTarget.style.borderColor = '';
                      e.currentTarget.style.boxShadow = '';
                    }}
                  >
                    <span style={{ fontSize: 28, lineHeight: 1, flexShrink: 0 }}>{r.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--obsidian-text-muted, var(--color-text-muted))', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                        {r.label}
                      </div>
                      <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1, color: 'var(--color-text)' }}>
                        {r.value.toLocaleString()}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--obsidian-text-muted, var(--color-text-faint))' }}>→</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Monthly Focus */}
            <MonthlyFocusPanel
              publicData={isPublicView ? (publicView?.monthlyFocus || { focuses: [], statsMap: {} }) : null}
            />

            {/* My Achievements */}
            <BadgeWall badges={badges} userId={user._id || user.id || 'me'} isPublicView={isPublicView} />
            </div>

            {/* ── Activity: lifetime totals + last-30-days feed, then every game ── */}
            {isVisited('activity') && (
              <div className="dash-view" hidden={activeView !== 'activity'}>
                <ActivityTab who={user._id || user.id || user.username} />
                <AllGamesTab who={user._id || user.id || user.username} />
              </div>
            )}

            {/* ── Puzzles & Arena ── */}
            {isVisited('puzzles') && (
            <div className="dash-view" hidden={activeView !== 'puzzles'}>
            {!isPublicView && <PuzzleTrendCard stats={puzzleStats30d} />}
            {!isPublicView && <TournamentTrendCard arena={ownArenaSummary} />}

            {/* Visitors only (the two cards above are own-dashboard only):
                Puzzle Stats | Tournament Stats.
                `display:flex` lives in CSS (.dash-triple) so a media query can
                stack it on phones. */}
            {isPublicView && (
            <div className="dash-triple" style={{
              background: 'var(--obsidian-surface-elevated, var(--color-surface))',
              border: '1px solid var(--obsidian-border, var(--color-border))',
              borderRadius: 'var(--radius-2xl)',
              boxShadow: 'var(--obsidian-shadow, 0 8px 32px var(--color-black-a50))',
              margin: '0 0 18px 0',
              overflow: 'hidden',
              position: 'relative',
            }}>
              {(() => {
                const ps = puzzleCardStats;
                const solved   = ps?.solved  ?? 0;
                const total    = ps?.attempts ?? 0;
                const pct      = total > 0 ? Math.round((solved / total) * 100) : 0;
                const rating   = ps?.rating   ?? (user?.liveRating || 1200);
                const trend    = ps?.trend    ?? null;
                const accuracy = ps?.accuracy ?? (total > 0 ? pct : null);
                const streak   = ps?.streak   ?? 0;
                const R = 78; const C = 2 * Math.PI * R;
                const offset   = C - (pct / 100) * C;
                const viewedDN = isPublicView ? routeDisplayName : null;
                const arena    = isPublicView ? publicView?.arenaSummary : ownArenaSummary;

                const mkSpark = (data, color) => {
                  if (!Array.isArray(data) || data.length < 2) return null;
                  const max = Math.max(...data); const min = Math.min(...data);
                  const allSame = max === min;
                  const span = allSame ? 1 : max - min;
                  const W = 100; const H = 22;
                  const stepX = W / (data.length - 1);
                  const y = v => allSame ? H / 2 : H - 3 - ((v - min) / span) * (H - 6);
                  const pts = data.map((v, i) => `${(i * stepX).toFixed(1)},${y(v).toFixed(1)}`);
                  return (
                    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', opacity: allSame ? 0.3 : 1 }} preserveAspectRatio="none" aria-hidden="true">
                      <path d={`M ${pts.join(' L ')}`} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                    </svg>
                  );
                };

                const arenaStats = [
                  { icon: '🏆', label: tr('Tournaments'), value: arena?.totalTournaments ?? '—', accent: 'var(--color-warning)', glow: 'var(--color-white-a04)' },
                  { icon: '⚔️',  label: tr('Games'),       value: arena?.totalGamesPlayed ?? '—',  accent: 'var(--color-accent)', glow: 'var(--color-white-a04)' },
                  { icon: '⚡',  label: tr('Carry Pts'),   value: arena?.arenaCarryPoints > 0 ? `+${arena.arenaCarryPoints}` : (arena ? '0' : '—'), accent: 'var(--color-accent-2)', glow: 'var(--color-white-a04)' },
                ];

                return (
                  <>
                    {/* ── Section 1: Puzzle Stats (circle + table) ── */}
                    <div style={{ flex: '1 1 0', minWidth: 0, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 8, position: 'relative', zIndex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 15 }}>🧩</span>
                          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-faint)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{tr("Puzzle Stats")}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <div style={{ display: 'flex', background: 'var(--color-black-a35)', borderRadius: 'var(--radius-md)', padding: 2, gap: 2 }}>
                            {['24h','7d'].map(r => (
                              <button key={r} onClick={() => setPuzzleCardRange(r)} style={{ border: 'none', cursor: 'pointer', padding: '2px 8px', borderRadius: 'var(--radius-sm)', fontSize: 10, fontWeight: 700, background: puzzleCardRange === r ? 'linear-gradient(135deg,var(--color-accent),var(--color-accent-2))' : 'transparent', color: puzzleCardRange === r ? '#04201f' : 'var(--color-text-faint)', transition: 'all 0.15s' }}>{r}</button>
                            ))}
                          </div>
                          <Link to={viewedDN ? `/player/${encodeURIComponent(viewedDN)}/puzzle-dashboard` : '/puzzle-dashboard'} style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 'var(--radius-sm)', background: 'linear-gradient(135deg,var(--color-accent),var(--color-accent-2))', color: '#04201f', fontWeight: 700, fontSize: 10, textDecoration: 'none' }}>{tr("Dashboard →")}</Link>
                        </div>
                      </div>
                      <div className="dash-ring-row" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        {/* Circle */}
                        <div style={{ position: 'relative', width: 170, height: 170, flexShrink: 0 }}>
                          <svg viewBox="0 0 170 170" width="170" height="170" style={{ transform: 'rotate(-90deg)' }}>
                            <circle cx="85" cy="85" r={R} fill="none" stroke="var(--color-border)" strokeWidth="11" />
                            <circle cx="85" cy="85" r={R} fill="none" stroke="var(--color-success)" strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={offset} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
                          </svg>
                          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                            <span style={{ fontSize: 36, fontWeight: 900, color: 'var(--color-text)', lineHeight: 1 }}>{solved}</span>
                            <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--color-text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr("solved")}</span>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-success)' }}>{pct}%</span>
                          </div>
                        </div>
                        {/* Stats rows */}
                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {[
                            { label: tr('Puzzle Rating'), value: rating, extra: trend > 0 ? `+${trend}` : trend < 0 ? `${trend}` : '—', extraColor: trend > 0 ? 'var(--color-success)' : trend < 0 ? 'var(--color-danger)' : 'rgba(203,213,225,0.3)', valueColor: 'var(--color-text)', spark: mkSpark(ps?.series?.rating, 'var(--color-text)') },
                            { label: tr('Accuracy'),      value: accuracy != null ? `${accuracy}%` : '—', extra: null, valueColor: 'var(--color-accent-2)', spark: mkSpark(ps?.series?.accuracy, 'var(--color-accent-2)') },
                            { label: tr('Best Streak'),   value: streak, extra: null, valueColor: 'var(--color-warning)', spark: mkSpark(ps?.series?.solved, 'var(--color-warning)') },
                          ].map((row, i) => (
                            <div key={i} className="dash-stat-row" style={{ display: 'grid', alignItems: 'center', gap: '0 8px' }}>
                              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-text-faint)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>{row.label}</span>
                              <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
                                <span style={{ fontSize: 17, fontWeight: 900, color: row.valueColor }}>{row.value}</span>
                                {row.extra && <span style={{ fontSize: 10, fontWeight: 700, color: row.extraColor }}>{row.extra}</span>}
                              </div>
                              <div style={{ minWidth: 0 }}>{row.spark}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Divider */}
                    <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--color-border)', flexShrink: 0, zIndex: 1 }} />

                    {/* ── Section 2: Tournament Stats ── */}
                    <div style={{ flex: '1 1 0', minWidth: 0, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12, position: 'relative', zIndex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 15 }}>🏟️</span>
                          <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-faint)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{tr("Tournament")}</span>
                        </div>
                        <Link to={isPublicView ? `/arena-tournament-dashboard/${encodeURIComponent(routeDisplayName)}` : '/arena-tournament-dashboard'} style={{ display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 'var(--radius-sm)', background: 'linear-gradient(135deg,var(--color-accent),var(--color-accent-2))', color: '#04201f', fontWeight: 700, fontSize: 10, textDecoration: 'none' }}>{tr("Dashboard →")}</Link>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {arenaStats.map((s, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 'var(--radius-lg)', background: s.glow, border: '1px solid rgba(148,163,184,0.08)' }}>
                            <span style={{ fontSize: 18 }}>{s.icon}</span>
                            <span style={{ flex: 1, fontSize: 11, fontWeight: 700, color: 'var(--color-text-faint)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{s.label}</span>
                            <span style={{ fontSize: 20, fontWeight: 900, color: s.accent }}>{s.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
            )}
            </div>
            )}

            {/* ── Guide: Nexus Guide (your training buddy) ── */}
            {isVisited('guide') && (
              <div className="dash-view" hidden={activeView !== 'guide'}>
                {!isPublicView && isViewerLoggedIn && <GuideHub />}
              </div>
            )}

            {/* ── Coach: only students WITHOUT a coach ever land here (the dock
                button and the effect above send everyone else to /my-coach or
                the Student Portal). Wait for the coach list before offering the
                join form so a student with a coach never sees it flash. ── */}
            {activeView === 'coach' && !isPublicView && (
              <div className="dash-view">
                {myCoaches && !coachTarget
                  ? <AskCoachPanel />
                  : <div className="ptc-empty">{tr("Opening your coach page…")}</div>}
              </div>
            )}

            <DashDock views={dockViews} active={activeView} onChange={selectView} badges={{ guide: !guideSeen }} />

            <DetailedRaceStatsModal
              isOpen={raceModalOpen}
              onClose={() => setRaceModalOpen(false)}
              raceType={raceModalType}
              timeLimit={raceModalType === 'timedRace' ? 5 : raceModalType === 'arenaRace' ? 10 : 30}
            />
          </>
        )}

        {/* Guest highlights (no account) — preserved from previous behavior */}
        {!isViewerLoggedIn && !isPublicView && <BestRacers />}

        {loading && (
          <div className="loading-card">
            <div className="loading-icon">⏳</div>
            {tr("Loading dashboard... Please wait.")}
            <div className="loading-subtitle">{tr("If this takes too long, check your internet connection.")}</div>
          </div>
        )}

        {err && (
          <div className="error-card">
            <div className="error-message">{err}</div>
            <button onClick={() => window.location.reload()} className="retry-button">{tr("🔁 Retry")}</button>
          </div>
        )}

      </div>
    </div>
    </ThemeScope>
  );
}