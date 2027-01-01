// src/pages/UserDashboard.jsx
// The player dashboard (/dashboard) and, with the same layout, a player's public
// profile (/player/:displayName). Styles: css/user-dashboard.css (prefix ud-).
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import api from '../api';
import AskCoachPanel from '../components/AskCoachPanel';
import ThemeScope from '../components/ThemeScope';
import { trackEvent } from '../lib/analytics';

// Numbers roll up from 0 when the dashboard opens (skipped for reduced motion).
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Ratings are plain numbers (1340); pass commas for totals like XP (1,240).
function CountUp({ value, ms = 900, commas = false }) {
  const target = Number(value);
  const [shown, setShown] = useState(() => (Number.isFinite(target) && !reduceMotion() ? 0 : target));
  useEffect(() => {
    if (!Number.isFinite(target) || reduceMotion()) { const id = requestAnimationFrame(() => setShown(target)); return () => cancelAnimationFrame(id); }
    let raf, t0;
    const step = (t) => {
      if (t0 == null) t0 = t;
      const k = Math.min(1, (t - t0) / ms);
      setShown(Math.round(target * (1 - Math.pow(1 - k, 3)))); // ease-out
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  if (!Number.isFinite(target)) return value;
  return commas ? shown.toLocaleString() : String(shown);
}
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import '../css/user-dashboard.css';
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
import { confettiBurst } from '../utils/themeConfetti';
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
const TIER_LABEL = { plat: '💎 Platinum', gold: '🥇 Gold', starter: '⭐ Starter' };

// Escape closes a popup.
function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

// A popup portalled to <body>, so no ancestor's stacking context can trap it.
function Modal({ title, onClose, wide = false, center = false, children, label }) {
  useEscape(onClose);
  return ReactDOM.createPortal(
    <div className="ud-modal-back" onClick={onClose}>
      <div className={`ui-card ud-modal${wide ? ' ud-modal--wide' : ''}${center ? ' ud-modal--center' : ''}`}
        role="dialog" aria-modal="true" aria-label={label || title} onClick={e => e.stopPropagation()}>
        {title ? (
          <div className="ud-modal-head">
            <h2 className="ud-modal-title">{title}</h2>
            <button type="button" className="ud-modal-x" onClick={onClose} aria-label={tr("Close")}>✕</button>
          </div>
        ) : (
          <button type="button" className="ud-modal-x ud-modal-x--corner" onClick={onClose} aria-label={tr("Close")}>✕</button>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}

// ─── Badge Unlock Popup (confetti + congrats card) ─────────────────────────
function BadgeUnlockPopup({ badgeInfo, onClose, remaining }) {
  useEffect(() => confettiBurst({ ms: 3500 }), [badgeInfo.id]);
  return (
    <Modal onClose={onClose} center label={tr("You unlocked a new badge!")}>
      <div className="ud-unlock">
        <div className="ud-unlock-sparkle" aria-hidden="true">✨</div>
        <div className="ud-unlock-congrats">{tr("Congratulations!")}</div>
        <h2 className="ud-unlock-head">{tr("You unlocked a new badge!")}</h2>
        <div className="ud-unlock-emoji" aria-hidden="true">{badgeInfo.emoji}</div>
        <div className="ud-unlock-name">{badgeInfo.name}</div>
        <div className="ud-tier" data-tier={badgeInfo.tier}>{TIER_LABEL[badgeInfo.tier]}</div>
        <div className="ud-unlock-threshold">{badgeInfo.threshold}</div>
        {remaining > 0 && (
          <div className="ud-unlock-more">+{remaining} {tr("more badge")}{remaining > 1 ? 's' : ''} {tr("unlocked!")}</div>
        )}
        <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={onClose}>
          {remaining > 0 ? tr('Next →') : tr('Awesome! 🎉')}
        </button>
      </div>
    </Modal>
  );
}

// Public "Coach" badge — shown for verified coaches next to the joined date.
function CoachBadge() {
  return (
    <span className="ud-coach" title={tr("Verified coach on Chess Nexus")}>
      <span aria-hidden="true">🎓</span>
      {tr("Coach")}
      <span className="ud-coach-tick" aria-hidden="true" title={tr("Verified")}>✓</span>
    </span>
  );
}

function BadgeWall({ badges, userId, isPublicView = false }) {
  const [showAll, setShowAll] = useState(false);
  const [newlyUnlocked, setNewlyUnlocked] = useState([]);
  const [popupIndex, setPopupIndex] = useState(0);

  useEffect(() => {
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

  const handlePopupClose = React.useCallback(() => {
    if (popupIndex < newlyUnlocked.length - 1) {
      setPopupIndex(popupIndex + 1);
    } else {
      setNewlyUnlocked([]);
      setPopupIndex(0);
    }
  }, [popupIndex, newlyUnlocked.length]);

  const earnedSet = new Set(badges);
  const allBadges = TRACKS.flatMap(t => t.badges);
  const earnedFlat = allBadges.filter(b => earnedSet.has(b.id));
  const lockedFlat = allBadges.filter(b => !earnedSet.has(b.id));
  const previewBadges = earnedFlat.length >= 6
    ? earnedFlat.slice(0, 6)
    : [...earnedFlat, ...lockedFlat.slice(0, 6 - earnedFlat.length)];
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

      <section className="ui-card ud-badges">
        <div className="ud-card-head">
          <div className="ud-card-title-row">
            <span className="ud-card-icon" aria-hidden="true">🏅</span>
            <h2 className="ud-card-title">{tr("My Achievements")}</h2>
          </div>
          <div className="ud-badges-tools">
            <span className="ud-count">{earnedFlat.length}/{allBadges.length}</span>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setShowAll(s => !s)} aria-expanded={showAll}>
              {showAll ? tr('Show Less') : tr('Show All')}
            </button>
          </div>
        </div>

        {showAll ? (
          <div className="ud-tracks">
            {TRACKS.map(track => (
              <div key={track.id} className="ud-track">
                <div className="ud-track-label"><span aria-hidden="true">{track.icon}</span>{track.name}</div>
                <div className="ud-track-steps">
                  {track.badges.map((badge, i) => {
                    const earned = earnedSet.has(badge.id);
                    const prevEarned = i === 0 || earnedSet.has(track.badges[i - 1].id);
                    const state = earned ? 'earned' : (prevEarned ? 'next' : 'locked');
                    return (
                      <React.Fragment key={badge.id}>
                        {i > 0 && <span className="ud-step-link" data-filled={earnedSet.has(track.badges[i - 1].id)} aria-hidden="true" />}
                        <div className="ud-step" data-tier={badge.tier} data-state={state}>
                          <div className="ud-step-emoji" aria-hidden="true">{badge.emoji}</div>
                          <div className="ud-step-name">{badge.name}</div>
                          <div className="ud-step-status">
                            {earned
                              ? (badge.tier === 'starter' ? '✓ Done' : TIER_LABEL[badge.tier])
                              : (state === 'next' ? `→ ${badge.threshold}` : badge.threshold)}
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
          <div className="ud-badge-grid">
            {previewBadges.map(badge => {
              const earned = earnedSet.has(badge.id);
              return (
                <div key={badge.id} className="ud-badge" data-earned={earned} title={badge.threshold}>
                  <div className="ud-badge-emoji" aria-hidden="true">{badge.emoji}</div>
                  <div className="ud-badge-name">{badge.name}</div>
                  <div className="ud-badge-status">{earned ? '✓' : '🔒'}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

// The Nexus title (NS / NX / NC) as it appears before a name. The trailing
// space is a real space, not a margin, so "NC bb" survives copy and screen
// readers. Renders nothing when there is no title.
function NexusTitle({ title }) {
  if (!title) return null;
  return <><span className="ud-ntitle nexus-title">{title}</span>{' '}</>;
}

// ─── XP Wallet ───────────────────────────────────────────────────────────────
function XpWallet({ wallet }) {
  const total = wallet?.total || 0;
  const [showHelp, setShowHelp] = useState(false);
  const closeHelp = React.useCallback(() => setShowHelp(false), []);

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
    <div className="ud-xp">
      <span className="ud-xp-icon" aria-hidden="true">👛</span>
      <div className="ud-xp-body">
        <div className="ud-xp-head">
          <span className="ud-xp-label">{tr("XP Wallet")}</span>
          <button type="button" className="ud-xp-help" aria-label={tr("How do I earn XP?")} aria-expanded={showHelp}
            onClick={() => setShowHelp(v => !v)}>?</button>
        </div>
        <div className="ud-xp-val">
          <span className="ud-xp-num"><CountUp value={total} commas /></span>
          <span className="ud-xp-unit">{"XP"}</span>
        </div>
      </div>

      {showHelp && (
        <Modal title={tr("How you earn XP")} onClose={closeHelp}>
          <div className="ud-modal-body">
            <ul className="ud-xp-rows">
              {helpRows.map(r => (
                <li key={r.icon} className="ud-xp-row">
                  <span className="ud-xp-row-ic" aria-hidden="true">{r.icon}</span>
                  <span className="ud-xp-row-text">{r.text}</span>
                  <span className="ud-xp-row-xp">{r.xp}</span>
                </li>
              ))}
            </ul>
            <p className="ud-modal-note">
              {tr("XP is separate from Monthly Focus XP — it tracks how active you are across the app.")}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Ratings strip ───────────────────────────────────────────────────────────
// Bullet / blitz / rapid / classical Elo, then the Replay Training points total
// (an accumulating score, not an Elo). The +/- changes are the signed-in
// player's own, so a visitor to someone else's profile never sees them.
const RATING_CATS = [
  { key: 'bullet',    label: tr('Bullet'),    icon: '⚡' },
  { key: 'blitz',     label: tr('Blitz'),     icon: '🔥' },
  { key: 'rapid',     label: tr('Rapid'),     icon: '🐇' },
  { key: 'classical', label: tr('Classical'), icon: '🐢' },
];

function StatsBar({ ratings, showDeltas }) {
  const [ratingDeltas, setRatingDeltas] = useState({});

  useEffect(() => {
    if (!showDeltas) return;
    api.get('/api/user/rating-changes')
      .then(res => setRatingDeltas(res.data || {}))
      .catch(() => {});
  }, [showDeltas]);

  return (
    <section className="ui-card ud-ratings" aria-label={tr("Ratings")}>
      {RATING_CATS.map(c => {
        const delta = showDeltas ? ratingDeltas[c.key] : null;
        const hasDelta = delta != null && delta !== 0;
        return (
          <div key={c.key} className="ud-rating">
            <span className="ud-rating-icon" aria-hidden="true">{c.icon}</span>
            <span className="ud-rating-val">
              <span className="ud-rating-num"><CountUp value={ratings?.[c.key] ?? 1200} /></span>
              {hasDelta && <span className="ud-delta" data-dir={delta > 0 ? 'up' : 'down'}>{delta > 0 ? '+' : ''}{delta}</span>}
            </span>
            <span className="ud-rating-label">{c.label}</span>
          </div>
        );
      })}
      <Link to="/replay-training" className="ud-rating ud-rating--link" title={tr("Replay Training")}>
        <span className="ud-rating-icon" aria-hidden="true">🎬</span>
        <span className="ud-rating-val"><span className="ud-rating-num"><CountUp value={ratings?.replay ?? 0} /></span></span>
        <span className="ud-rating-label">{tr("Replay")}</span>
      </Link>
    </section>
  );
}

// ─── Today Strip ────────────────────────────────────────────────────────────
// Slim band under the ratings: the practice streak, the weekly report it earns,
// help, and the student's coach links. A status bar, not a nav.
function TodayStrip() {
  const [streak, setStreak] = useState(null);   // { current, today, daysToNextReport }
  const [report, setReport] = useState(null);   // latest generated report, or null
  const [hasAdminCoach, setHasAdminCoach] = useState(false);
  const [hasPrivateCoach, setHasPrivateCoach] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const [milestone, setMilestone] = useState(null);  // streak count to celebrate
  const [reminder, setReminder] = useState(null);    // daily nudge toward the next report
  const [me, setMe] = useState(null);                // for the username prompt
  const [repairBusy, setRepairBusy] = useState(false);
  // Price, so the unlock chip can state the cost up front.
  const [reportPrice, setReportPrice] = useState(null);
  // A report already queued/running — don't keep offering "Unlock".
  const [jobRunning, setJobRunning] = useState(false);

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
      setStreak(s => (s ? { ...s, current: d.current ?? s.current, repair: d.repair ?? s.repair } : s));
    } catch (err) {
      alert(err?.response?.data?.message || 'Could not restore your streak.');
      api.get('/api/user/streak').then(r2 => setStreak(r2.data || null)).catch(() => {});
    } finally {
      setRepairBusy(false);
    }
  }, [streak, repairBusy]);

  useEffect(() => {
    let alive = true;
    const loadMe = () => api.get('/api/auth/me')
      .then(r => { if (alive) setMe(r.data?.user || r.data || null); })
      .catch(() => {});

    api.get('/api/coach-attendance/my/coaches')
      .then(res => {
        if (!alive) return;
        const list = res.data || [];
        setHasAdminCoach(list.some(c => c.isAdmin));
        setHasPrivateCoach(list.some(c => !c.isAdmin));
      })
      .catch(() => {});

    // The PRACTICE streak — days meeting the full bar, not days with a page view.
    api.get('/api/user/streak')
      .then(res => {
        if (!alive) return;
        const s = res.data || null;
        setStreak(s);
        // Daily nudge, once per (server IST) day, scoped by user id because
        // coaches sign into many student accounts on one browser.
        const istDate = s?.today?.istDate;
        if (!s?.reportDue && istDate) {
          const uid = s?.userId || 'me';
          const seenKey = `streakReminderSeen:${uid}:${istDate}`;
          if (!localStorage.getItem(seenKey)) {
            try {
              const prefix = `streakReminderSeen:${uid}:`;
              for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && k.startsWith(prefix) && k !== seenKey) localStorage.removeItem(k);
              }
            } catch { /* private mode / quota — not worth failing over */ }
            localStorage.setItem(seenKey, '1');
            setReminder(s);
            loadMe();
          }
        }
        // Whether a report is owed is the SERVER's call (reportDue). The
        // "seen" key is set only when the student acts (generate / "Maybe
        // later"), so someone short of XP keeps the offer until they can pay.
        if (s?.reportDue) {
          const uid = s?.userId || 'me';
          const key = `streakMilestoneSeen:${uid}:${s.milestoneDay}`;
          if (!localStorage.getItem(key)) {
            setMilestone(s.milestoneDay || s.current);
            loadMe();
          }
        }
      })
      .catch(() => {});

    // Most recent report — stays readable until the next one is generated.
    api.get('/api/streak-report/latest')
      .then(res => { if (alive) setReport(res.data?.report || null); })
      .catch(() => {});
    api.get('/api/streak-report/price')
      .then(res => { if (alive) setReportPrice(res.data || null); })
      .catch(() => {});
    api.get('/api/streak-report/status')
      .then(res => { if (alive) setJobRunning(!!res.data?.job); })
      .catch(() => {});

    return () => { alive = false; };
  }, []);

  // Don't render an empty bar before the streak loads.
  if (streak === null) return null;

  const chips = [];
  // ONE chip for the streak AND the weekly report it earns. Its action follows
  // the report's state: being prepared → unlock (earned) → open → "?" (how-to).
  const n = streak?.current || 0;
  const reportDue = streak?.reportDue && !jobRunning;
  const streakTone = n > 0 ? 'done' : undefined;
  const streakTxt = (
    <>
      <span className="ud-flame" aria-hidden="true">🔥</span>
      <span className="ud-chip-text"><strong>{n}</strong>{tr("-day streak")}</span>
      <span className="ud-chip-sep" aria-hidden="true">·</span>
    </>
  );
  if (jobRunning) {
    chips.push(
      <span key="streak" className="ud-chip">
        {streakTxt}<span className="ud-chip-text">{tr("Weekly report — being prepared…")}</span>
      </span>
    );
  } else if (reportDue) {
    chips.push(
      <button key="streak" type="button" className="ud-chip" data-tone="warn"
        onClick={() => {
          setMilestone(streak?.milestoneDay || streak?.current);
          if (!me) api.get('/api/auth/me').then(r => setMe(r.data?.user || r.data || null)).catch(() => {});
        }}>
        {streakTxt}
        <span className="ud-chip-text">
          {tr("Unlock weekly report")}{reportPrice && !reportPrice.free ? tr(" · {price} XP", { price: reportPrice.price }) : ''}
        </span>
        <span className="ud-chip-go" aria-hidden="true">→</span>
      </button>
    );
  } else if (report) {
    chips.push(
      <Link key="streak" to={`/streak-report/${report.id}`} className="ud-chip" data-tone={streakTone}>
        {streakTxt}<span className="ud-chip-text">{tr("Weekly report")}</span>
        <span className="ud-chip-go" aria-hidden="true">→</span>
      </Link>
    );
  } else {
    chips.push(
      <button key="streak" type="button" className="ud-chip" data-tone={streakTone}
        onClick={() => setShowHow(v => !v)} aria-expanded={showHow}
        title={n > 0
          ? tr("{daysToNextReport} more day(s) until your next report", { daysToNextReport: streak?.daysToNextReport })
          : tr('Practise today to start a streak')}>
        {streakTxt}<span className="ud-chip-text">{tr("Weekly report")}</span>
        <span className="ud-chip-go" aria-hidden="true">?</span>
      </button>
    );
  }

  // Missed yesterday but the run is otherwise alive? Offer to buy it back.
  if (streak?.repair?.eligible) {
    const r = streak.repair;
    const left = Math.max(0, (r.maxPerBlock || 0) - (r.usedInBlock || 0));
    chips.push(
      <button key="streak-repair" type="button" className="ud-chip" data-tone="warn"
        disabled={repairBusy} onClick={onRepair}
        title={tr("Buy back {istDate} for {cost} XP — {left} of {maxPerBlock} left in this 5-day block", { istDate: r.istDate, cost: r.cost, left: left, maxPerBlock: r.maxPerBlock })}>
        <span aria-hidden="true">🧭</span>
        <span className="ud-chip-text">
          {repairBusy ? tr('Restoring…') : <>{tr("Missed yesterday — restore for")} <strong>{r.cost}</strong> {"XP"}</>}
        </span>
      </button>
    );
  }

  chips.push(
    <Link key="help" to="/help" className="ud-chip">
      <span aria-hidden="true">💡</span><span className="ud-chip-text">{tr("Help")}</span>
    </Link>
  );
  // "My Classes" → students of the ADMIN (academy) coaches → /attendance
  // "My Coach"   → students of every other coach           → /my-coach
  if (hasAdminCoach) {
    chips.push(
      <Link key="myclasses" to="/attendance" className="ud-chip">
        <span aria-hidden="true">🎓</span><span className="ud-chip-text">{tr("My Classes")}</span>
        <span className="ud-chip-go" aria-hidden="true">→</span>
      </Link>
    );
  }
  if (hasPrivateCoach) {
    chips.push(
      <Link key="mycoach" to="/my-coach" className="ud-chip">
        <span aria-hidden="true">🎓</span><span className="ud-chip-text">{tr("My Coach")}</span>
        <span className="ud-chip-go" aria-hidden="true">→</span>
      </Link>
    );
  }

  return (
    <>
      <div className="ud-today">{chips}</div>
      {showHow && <StreakHowTo progress={streak?.today} onClose={() => setShowHow(false)} />}
      {milestone && (
        <StreakMilestoneModal
          streak={milestone}
          user={me}
          onClose={() => setMilestone(null)}
          // Marked "seen" only on a REAL decision — generated, or "Maybe later".
          onDismiss={() => {
            try {
              const uid = streak?.userId || 'me';
              const day = streak?.milestoneDay || milestone;
              localStorage.setItem(`streakMilestoneSeen:${uid}:${day}`, '1');
            } catch { /* private mode — modal simply shows again */ }
          }}
          onGenerated={() => setJobRunning(true)}
        />
      )}
      {/* The reward wins over the reminder when both could show. */}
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

// "How do I get a report?" — lists what a day costs and ticks off what is done.
function StreakHowTo({ progress, onClose }) {
  const done = progress?.done || { puzzles: 0, games: 0, endgames: 0 };
  const need = progress?.required || { puzzles: 10, games: 1, endgames: 1 };
  const rows = [
    { key: 'puzzles',  icon: '🧩', label: 'puzzles', to: '/training/healthy-mix',
      note: tr('Healthy Mix, themes, pieces or rating — all count') },
    { key: 'games',    icon: '⚔️', label: tr('game — Chess Nexus, Chess.com or Lichess'),
      to: '/arenatournament', note: tr('blitz, rapid or classical') },
    { key: 'endgames', icon: '👑', label: tr('endgame against the computer'), to: '/study/endgames' },
  ];

  return (
    <section className="ui-card ud-howto">
      <div className="ud-howto-head">
        <span>{tr("Practise 5 days to earn your report")}</span>
        <button type="button" className="ud-modal-x" onClick={onClose} aria-label={tr("Close")}>✕</button>
      </div>
      <p className="ud-howto-sub">{tr("Every day needs all three:")}</p>
      <ul className="ud-howto-list">
        {rows.map(r => {
          const have = done[r.key] || 0;
          const want = need[r.key] || 1;
          const ok = have >= want;
          return (
            <li key={r.key} className="ud-howto-item" data-done={ok}>
              <span className="ud-howto-ic" aria-hidden="true">{ok ? '✓' : r.icon}</span>
              <Link to={r.to} className="ud-howto-link">
                <b>{want}</b> {r.label}
                {r.note && <span className="ud-howto-note"> ({r.note})</span>}
              </Link>
              <span className="ud-howto-count">{Math.min(have, want)}/{want}</span>
            </li>
          );
        })}
      </ul>
      <p className="ud-howto-foot">
        {tr("Games you play on Chess.com and Lichess are counted when your report is generated.")}
        {' '}Make sure your Chess.com and Lichess usernames are saved in{' '}
        <Link to="/settings?tab=profile">{tr("Settings → Profile")}</Link>
        {tr(", or those games cannot be included.")}
      </p>
    </section>
  );
}

// ─── Floating dock ──────────────────────────────────────────────────────────
// The dashboard's sections, switched from a dock pinned to the bottom of the
// screen. The view lives in the URL (?view=) so refresh/back keep it.
const DOCK_VIEWS = [
  { id: 'home',     icon: '🏠', label: tr('Home') },
  { id: 'activity', icon: '📈', label: tr('Activity') },
  { id: 'guide',    icon: '🧭', label: tr('Guide') },
  // Links out: the full Puzzle and Tournament dashboards.
  { id: 'puzzles',  icon: '🧩', label: tr('Puzzles') },
  { id: 'tournie',  icon: '🏟️', label: tr('Tournie') },
  { id: 'coach',    icon: '🎓', label: tr('Coach') },
];

// "NEW" badge on the Guide button until this user opens the Guide once (per
// user id), and never after GUIDE_NEW_UNTIL.
const GUIDE_NEW_UNTIL = new Date('2027-01-31T23:59:59+05:30').getTime();
const guideSeenKey = (uid) => `guideNewSeen:${uid}`;

function DashDock({ views, active, onChange, badges = {} }) {
  // Lets the app-wide Schedule button lift itself above the dock.
  useEffect(() => {
    document.body.classList.add('has-dash-dock');
    return () => document.body.classList.remove('has-dash-dock');
  }, []);
  // Portalled to <body>: inside the page an ancestor's stacking context kept
  // the dock under the site footer no matter how high its own z-index was.
  return ReactDOM.createPortal(
    <nav className="ud-dock" aria-label={tr("Dashboard sections")}>
      {views.map(v => (
        <button
          key={v.id}
          type="button"
          className="ud-dock-btn"
          data-new={badges[v.id] ? 'true' : undefined}
          aria-current={active === v.id ? 'page' : undefined}
          onClick={() => onChange(v.id)}
        >
          <span className="ud-dock-ic" aria-hidden="true">{v.icon}</span>
          <span className="ud-dock-lb">{v.label}</span>
          {badges[v.id] && <span className="ud-dock-new" aria-label={tr("New")}>{tr("NEW")}</span>}
        </button>
      ))}
    </nav>,
    document.body
  );
}

// Convert country name → 2-letter ISO code (case-insensitive)
const COUNTRY_CODES = {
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
function getCountryCode(country) {
  if (!country) return '';
  const trimmed = country.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  if (COUNTRY_CODES[trimmed]) return COUNTRY_CODES[trimmed];
  const lower = trimmed.toLowerCase();
  const key = Object.keys(COUNTRY_CODES).find(k => k.toLowerCase() === lower);
  return key ? COUNTRY_CODES[key] : '';
}

// A flag <img> from flagcdn.com — Windows has no emoji flag glyphs.
function CountryFlag({ country }) {
  const code = getCountryCode(country);
  if (!code) return null;
  return (
    <img
      className="ud-flag"
      src={`https://flagcdn.com/${code.toLowerCase()}.svg`}
      alt={code}
      onError={(e) => { e.currentTarget.hidden = true; }}
    />
  );
}

// ─── Monthly Focus ───────────────────────────────────────────────────────────
function getMonthlyFocusBadge(completedDays, perfectDays) {
  if (!completedDays || completedDays === 0) return null;
  if (completedDays >= 7 && perfectDays >= 5) return { emoji: '🏆', name: tr('Champion') };
  if (perfectDays >= 5) return { emoji: '👑', name: tr('Perfect') };
  if (completedDays >= 7) return { emoji: '🎯', name: tr('Achiever') };
  if (completedDays >= 5) return { emoji: '🔥', name: tr('Dedicated') };
  if (completedDays >= 3) return { emoji: '⭐', name: tr('Active') };
  return { emoji: '🌱', name: tr('Beginner') };
}

// With `publicData` (visitor view) the panel shows the VIEWED player's stats
// from /api/public/profile; otherwise it fetches the signed-in player's own.
function MonthlyFocusPanel({ publicData = null }) {
  const [data, setData] = useState(publicData);
  const [mfLoading, setMfLoading] = useState(!publicData);
  const currentMonthLabel = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

  useEffect(() => {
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
  const officialFocuses = focuses.filter(isOfficial);
  const officialWithStats = officialFocuses.filter(f => statsMap[f._id]);
  const eliteWithStats = focuses.filter(f => !isOfficial(f) && statsMap[f._id]);
  const tableRows = [...officialWithStats, ...eliteWithStats];
  const hasAnything = officialFocuses.length > 0 || tableRows.length > 0;

  return (
    <section className="ui-card ud-mf">
      <div className="ud-card-head">
        <div className="ud-card-title-row">
          <span className="ud-card-icon" aria-hidden="true">🎯</span>
          <div>
            <h2 className="ud-card-title">{tr("Monthly Focus Challenge")}</h2>
            <p className="ud-card-sub">{currentMonthLabel}</p>
          </div>
        </div>
        <Link to="/monthly-focus" className="ui-btn ui-btn-ghost ui-btn-sm">{tr("View All →")}</Link>
      </div>
      {!hasAnything && <p className="ud-empty-text">{tr("No Monthly Focus challenge active this month.")}</p>}

      {officialWithStats.map(focus => {
        const s = statsMap[focus._id];
        const badge = getMonthlyFocusBadge(s.completedDays, s.perfectDays);
        const stats = [
          { icon: '🏅', label: tr("Rank"), value: s.rank ? `#${s.rank}` : '—' },
          { icon: '⚡', label: tr("XP Earned"), value: s.focusXp ?? 0 },
          { icon: '🧠', label: tr("Skill Score"), value: s.skillScore ?? 0 },
          { icon: '🎖️', label: tr("Badge"), value: badge ? `${badge.emoji} ${badge.name}` : '—' },
          { icon: '✨', label: tr("Perfect Days"), value: s.perfectDays ?? 0 },
        ];
        return (
          <div key={focus._id} className="ud-mf-official">
            <span className="ud-mf-tag">{tr("🏛️ ChessNexus Official")}</span>
            <p className="ud-mf-name">{focus.title}</p>
            <div className="ud-mf-stats">
              {stats.map(st => (
                <div key={st.label} className="ud-mf-stat">
                  <span className="ud-mf-stat-icon" aria-hidden="true">{st.icon}</span>
                  <span className="ud-mf-stat-val">{st.value}</span>
                  <span className="ud-mf-stat-label">{st.label}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {officialWithStats.length === 0 && officialFocuses.length > 0 && (
        <div className="ui-alert ui-alert-info">
          {tr("🏛️ An official Monthly Focus challenge is active this month!")}{' '}
          <Link to="/monthly-focus" className="ud-link">{tr("Join now →")}</Link>
        </div>
      )}

      {tableRows.length > 0 && (
        <div className="ud-table-card ud-scroll">
          <table className="ud-table">
            <thead>
              <tr>
                <th>{tr("Challenge")}</th>
                <th className="ud-num">{tr("Rank")}</th>
                <th className="ud-num">{"XP"}</th>
                <th className="ud-num">{tr("Skill Score")}</th>
                <th>{tr("Badge")}</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map(focus => {
                const s = statsMap[focus._id];
                const off = isOfficial(focus);
                const badge = getMonthlyFocusBadge(s.completedDays, s.perfectDays);
                const creator = off ? tr('ChessNexus') : (focus.createdBy?.displayName || focus.createdBy?.username || tr('Elite'));
                return (
                  <tr key={focus._id}>
                    <td>
                      <Link to="/monthly-focus" className="ud-mf-link">
                        {off && <span aria-hidden="true">🏛️</span>}
                        <span>{focus.title}</span>
                        <span className="ud-mf-creator">{tr("by")} {creator}</span>
                      </Link>
                    </td>
                    <td className="ud-num ud-strong">{s.rank ? `#${s.rank}` : '—'}</td>
                    <td className="ud-num">{s.focusXp ?? 0}</td>
                    <td className="ud-num">{s.skillScore ?? 0}</td>
                    <td>{badge ? `${badge.emoji} ${badge.name}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const CROWNS = {
  bronze:   tr('Bronze Crown'),
  silver:   tr('Silver Crown'),
  gold:     tr('Gold Crown'),
  platinum: tr('Platinum Crown'),
  gem:      tr('Gem Crown'),
};

// Focus Champion + Marathon + Team Battle + Arena Crown, beside the name.
function Trophies({ user }) {
  const mt = user.marathonTrophies || { first: 0, second: 0, third: 0 };
  const marathon = [
    { key: 'first',  img: 'marathonfirst',  label: tr('Marathon Champion · 1st Place'), count: mt.first },
    { key: 'second', img: 'marathonsecond', label: tr('Marathon Runner-up · 2nd Place'), count: mt.second },
    { key: 'third',  img: 'marathonthird',  label: tr('Marathon · 3rd Place'), count: mt.third },
  ].filter(m => m.count > 0);
  const teamBattle = user.teamBattleTrophies || 0;
  const crown = CROWNS[user.arenaCrownTier] ? user.arenaCrownTier : null;

  const groups = [];
  if (user.isFocusChampion) {
    groups.push(
      <span key="focus" className="ud-tip-wrap" tabIndex={0}>
        <img src="/monthlyfocuschampion.png" alt={tr("Monthly Focus Champion")} className="ud-trophy-img" />
        <span className="ud-tip" role="tooltip">
          <span className="ud-tip-title">{tr("🏆 Monthly Focus Champion")}</span>
          <span>
            {tr("Awarded for achieving 5 or more")} <strong>{tr("perfect days")}</strong> {tr("in the Monthly Focus Challenge.")}
            {' '}A perfect day means completing all required tasks without missing anything.
          </span>
        </span>
      </span>
    );
  }
  if (marathon.length) {
    groups.push(
      <span key="marathon" className="ud-trophy-group">
        {marathon.map(m => (
          <span key={m.key} className="ud-trophy" title={`${m.label}${m.count > 1 ? ` ×${m.count}` : ''}`}>
            <img src={`/arenadashboardcrowns/${m.img}.png`} alt={m.label} className="ud-trophy-img" />
            {m.count > 1 && <span className="ud-trophy-count">×{m.count}</span>}
          </span>
        ))}
      </span>
    );
  }
  if (teamBattle > 0) {
    groups.push(
      <span key="team" className="ud-trophy" title={`Team Battle Champion${teamBattle > 1 ? ` ×${teamBattle}` : ''}`}>
        <img src="/arenadashboardcrowns/teambattle.png" alt={tr("Team Battle Champion")} className="ud-trophy-img" />
        {teamBattle > 1 && <span className="ud-trophy-count">×{teamBattle}</span>}
      </span>
    );
  }
  if (crown) {
    groups.push(
      <span key="crown" className="ud-crown" data-tier={crown}>
        <span className="ud-crown-icon" aria-hidden="true">👑</span>
        <span className="ud-crown-label">{CROWNS[crown]}</span>
      </span>
    );
  }
  if (!groups.length) return null;
  return (
    <div className="ud-trophies">
      {groups.map((g, i) => (
        <React.Fragment key={g.key}>
          {i > 0 && <span className="ud-trophy-sep" aria-hidden="true" />}
          {g}
        </React.Fragment>
      ))}
    </div>
  );
}

export default function UserDashboard() {
  const { displayName: routeDisplayName } = useParams();
  const [user, setUser] = useState(null);
  // Founding Supporter → permanent 👑 instead of the ☕. Hooks run unconditionally.
  const isFounder = useIsFoundingSupporter(user?.username, user?.displayName, user?._id || user?.id);

  // Name length → size bucket for the heading (CSS can't measure text).
  const nameLen = (user?.displayName || user?.username || '').length;
  const nameSize = nameLen <= 8 ? 'short' : nameLen <= 14 ? 'mid' : nameLen <= 22 ? 'long' : 'xlong';
  const [badges, setBadges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [isStudent, setIsStudent] = useState(false); // accepted a coach request
  const [profileLinkCopied, setProfileLinkCopied] = useState(false);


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
  const activeView = dockViews.some(v => v.id === requestedView && v.id !== 'puzzles' && v.id !== 'tournie') ? requestedView : 'home';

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

  const [publicView, setPublicView] = useState(null); // another player's profile data
  // The profile owner's app theme, so their profile renders in their colours.
  const [profileThemeId, setProfileThemeId] = useState(null);
  const navigate = useNavigate();
  const isPublicView = Boolean(routeDisplayName);
  const isViewerLoggedIn = Boolean(localStorage.getItem('authToken'));

  useEffect(() => {
    if (isPublicView && routeDisplayName) trackEvent('profile_viewed', { profile: routeDisplayName });
  }, [isPublicView, routeDisplayName]);

  // Whether the viewer has accepted a coach request (is an active student).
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
    if (v === 'puzzles') {
      navigate(isPublicView ? `/player/${encodeURIComponent(routeDisplayName)}/puzzle-dashboard` : '/puzzle-dashboard');
      return;
    }
    if (v === 'tournie') {
      navigate(isPublicView ? `/arena-tournament-dashboard/${encodeURIComponent(routeDisplayName)}` : '/arena-tournament-dashboard');
      return;
    }
    if (v === 'coach' && coachTarget) { navigate(coachTarget); return; }
    if (v === activeView) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const next = new URLSearchParams(searchParams);
    if (v === 'home') next.delete('view'); else next.set('view', v);
    setSearchParams(next, { replace: true });
    window.scrollTo({ top: 0 });
  };
  // A student who already has a coach never sees the join page.
  useEffect(() => {
    if (activeView === 'coach' && coachTarget) navigate(coachTarget, { replace: true });
  }, [activeView, coachTarget, navigate]);

  // Fetch user and badge data
  useEffect(() => {
    // ── Public view: /api/public/profile/:displayName ─────────────────────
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
          // SPREAD FIRST, then override only what differs for a spectator, so
          // new API fields (e.g. nexusTitle) are never silently dropped.
          setUser({
            ...data,
            _id: data.username, // no real _id is exposed publicly
            id: data.username,
            isCoach: !!data.isCoach,
            coachVerified: !!data.coachVerified,
            ratings: data.ratings || {},
            marathonTrophies: data.marathonTrophies || { first: 0, second: 0, third: 0 },
            teamBattleTrophies: data.teamBattleTrophies || 0,
            coffeeSupporter: !!data.coffeeSupporter,
            xpWallet: data.xpWallet || { total: 0, bySource: {} },
            enrolled: false, // never show student attendance on a public profile
          });
          setBadges(data.badges || []);
          setProfileThemeId(data.uiTheme || null);
          setPublicView({
            activity: data.activity || { activeDates: [], stats: { totalDays: 0, currentStreak: 0, totalMinutes: 0 } },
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

    // ── Own dashboard ─────────────────────────────────────────────────────
    // No token at all → the guest view (BestRacers), no API call.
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
  }, [navigate, isPublicView, routeDisplayName]);

  const copyProfileLink = () => {
    const link = `${window.location.origin}/player/${encodeURIComponent(user.displayName || user.username)}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    setProfileLinkCopied(true);
    setTimeout(() => setProfileLinkCopied(false), 2500);
  };

  const races = user ? [
    { icon: '🏃‍♂️', label: tr('Individual Race'), value: user.highestTimedRaceScore || 0, type: 'timedRace' },
    { icon: '🏟️',   label: tr('Arena Race'),      value: user.highestArenaRaceScore || 0, type: 'arenaRace' },
    { icon: '👥',   label: tr('Team Race'),       value: user.highestTeamRaceScore || 0,  type: 'teamRace' },
  ] : [];

  return (
    // A public profile is shown in ITS OWNER'S theme; the signed-in dashboard
    // stays in the viewer's own. ThemeScope passes through until it is known.
    <ThemeScope themeId={isPublicView ? profileThemeId : null}>
    <div className="ui-page ud-page">
      <div className="ud-wrap">

        {/* The Guide tab is the player's training plan — no profile header. */}
        {user && activeView !== 'guide' && (
          <header className="ui-card ud-hero">
            <div className="ud-avatar">
              {user.activeLego && !(user.profilePhotoUrl || user.activeAvatarUrl) && !user.active3dModel ? (
                <div className="ud-avatar-lego" aria-hidden="true">🧱</div>
              ) : (
                <UserAvatar user={user} size={120} live />
              )}
            </div>
            <div className="ud-id">
              <h1 className="ud-name" data-len={nameSize}>
                <span className="ud-name-text"><NexusTitle title={user.nexusTitle} />{user.displayName}</span>
                {/* A Founding Supporter's permanent 👑 wins; a titled supporter
                    already has letters, so never also an icon. */}
                {isFounder
                  ? <FoundingBadge size={26} />
                  : (user.coffeeSupporter && !user.nexusTitle && <KnightBadge size="lg" />)}
                {user.role === 'elite' && (
                  <span className="ud-elite" title={tr("Elite")}>💎<span className="ud-elite-text"> {tr("Elite")}</span></span>
                )}
                {/* On phones the flag sits beside the name; on wider screens in the row below. */}
                {user.country && <span className="ud-name-flag" title={user.country} aria-hidden="true"><CountryFlag country={user.country} /></span>}
              </h1>
              {isPublicView ? (
                <p className="ud-meta">
                  {user.country && <span className="ud-pill"><CountryFlag country={user.country} />{user.country}</span>}
                  {user.chessExperience && <span className="ud-pill">{user.chessExperience}</span>}
                  {user.memberSince && <span className="ud-pill">{tr("📅 Member since")} {new Date(user.memberSince).getFullYear()}</span>}
                  {user.isCoach && user.coachVerified && <CoachBadge />}
                </p>
              ) : (
                <p className="ud-meta">
                  <button type="button" className="ud-pill ud-pill--share" data-copied={profileLinkCopied} onClick={copyProfileLink}
                    title={profileLinkCopied ? tr('Profile link copied') : tr('Copy a link to your public profile')}
                    aria-label={profileLinkCopied ? tr('Profile link copied') : tr('Share profile')}>
                    {profileLinkCopied ? '✓' : '🔗'}
                  </button>
                  {user.memberSince && <span className="ud-pill">{tr("📅 Joined")} {new Date(user.memberSince).getFullYear()}</span>}
                  {user.isCoach && user.coachVerified && <CoachBadge />}
                  {user.country && <span className="ud-meta-flag" title={user.country} aria-label={user.country}><CountryFlag country={user.country} /></span>}
                </p>
              )}
              {user.biography && <p className="ud-bio">“{user.biography}”</p>}
            </div>
            <Trophies user={user} />
          </header>
        )}

        {user && (
          <>
            {/* Home stays mounted (just hidden) so the streak strip and the
                activity tracker don't refetch on every switch. */}
            <div className="ud-home" hidden={activeView !== 'home'}>
              <StatsBar ratings={user.ratings} showDeltas={!isPublicView} />

              {!isPublicView && <TodayStrip />}

              <div className="ud-two">
                <ActivityTracker publicData={publicView?.activity || null} />
                <aside className="ui-card ud-side">
                  <XpWallet wallet={user.xpWallet} />
                  <h2 className="ud-side-title">{tr("🏆 Highest Race Points")}</h2>
                  {races.map(r => (
                    <button key={r.type} type="button" className="ud-race-row" onClick={() => openRaceModal(r.type)}>
                      <span className="ud-race-icon" aria-hidden="true">{r.icon}</span>
                      <span className="ud-race-body">
                        <span className="ud-race-label">{r.label}</span>
                        <span className="ud-race-val"><CountUp value={r.value} commas /></span>
                      </span>
                      <span className="ud-race-go" aria-hidden="true">→</span>
                    </button>
                  ))}
                </aside>
              </div>

              <MonthlyFocusPanel
                publicData={isPublicView ? (publicView?.monthlyFocus || { focuses: [], statsMap: {} }) : null}
              />

              <BadgeWall badges={badges} userId={user._id || user.id || 'me'} isPublicView={isPublicView} />
            </div>

            {/* ── Activity: lifetime totals + last-30-days feed, then every game ── */}
            {isVisited('activity') && (
              <div className="ud-view" hidden={activeView !== 'activity'}>
                <ActivityTab who={user._id || user.id || user.username} />
                <AllGamesTab who={user._id || user.id || user.username} />
              </div>
            )}

            {/* ── Guide: Nexus Guide (your training buddy) ── */}
            {isVisited('guide') && (
              <div className="ud-view" hidden={activeView !== 'guide'}>
                {!isPublicView && isViewerLoggedIn && <GuideHub />}
              </div>
            )}

            {/* ── Coach: only students WITHOUT a coach land here. Wait for the
                coach list so a student with a coach never sees the form flash. ── */}
            {activeView === 'coach' && !isPublicView && (
              <div className="ud-view">
                {myCoaches && !coachTarget
                  ? <AskCoachPanel />
                  : <div className="ud-state"><span className="ud-spinner" aria-hidden="true" />{tr("Opening your coach page…")}</div>}
              </div>
            )}

            <DashDock views={dockViews} active={activeView} onChange={selectView} badges={{ guide: !guideSeen }} />

            <DetailedRaceStatsModal
              isOpen={raceModalOpen}
              onClose={() => setRaceModalOpen(false)}
              raceType={raceModalType}
              timeLimit={raceModalType === 'timedRace' ? 5 : raceModalType === 'arenaRace' ? 15 : 30}
              displayName={isPublicView ? routeDisplayName : undefined}
            />
          </>
        )}

        {/* Guest highlights (no account) */}
        {!isViewerLoggedIn && !isPublicView && <BestRacers />}

        {loading && (
          <div className="ui-card ud-state" role="status">
            <span className="ud-spinner" aria-hidden="true" />
            {tr("Loading dashboard... Please wait.")}
            <p className="ud-state-sub">{tr("If this takes too long, check your internet connection.")}</p>
          </div>
        )}

        {err && (
          <div className="ui-card ud-state" role="alert">
            <div className="ud-state-icon" aria-hidden="true">⚠️</div>
            <p className="ud-state-msg">{err}</p>
            <button type="button" onClick={() => window.location.reload()} className="ui-btn ui-btn-primary">{tr("🔁 Retry")}</button>
          </div>
        )}

      </div>
    </div>
    </ThemeScope>
  );
}
