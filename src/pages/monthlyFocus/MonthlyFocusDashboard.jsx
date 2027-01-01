// src/pages/monthlyFocus/MonthlyFocusDashboard.jsx
import React, { useEffect, useState } from "react";
import api from '../../api';
import socket from '../../socket';
import { Link, useParams } from "react-router-dom";
import canvasConfetti from 'canvas-confetti';
import { MonthlyFocusAwards } from './MonthlyFocusList';
import '../../css/monthly-focus-list.css';
import '../../css/monthly-focus-dashboard.css';
import { t as tr } from '../../i18n/LanguageContext';

// The theme's accent / success / warning as hex, for canvas-confetti (it
// cannot read CSS variables). Falls back to fixed colours.
const themeColors = () => {
  const el = document.querySelector('.mfd-page') || document.documentElement;
  const cs = getComputedStyle(el);
  const hex = (name) => {
    const v = cs.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
    if (v.length !== 3 || v.some(n => Number.isNaN(n))) return null;
    return '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
  };
  const list = ['--accent-rgb', '--success-rgb', '--warning-rgb'].map(hex).filter(Boolean);
  return list.length ? [...list, '#ffffff'] : ['#22d3ee', '#22c55e', '#f59e0b', '#ffffff'];
};



// Web Audio API success chime — no external package needed
const playSuccessSound = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.13);
      gain.gain.setValueAtTime(0.22, ctx.currentTime + i * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.13 + 0.32);
      osc.start(ctx.currentTime + i * 0.13);
      osc.stop(ctx.currentTime + i * 0.13 + 0.4);
    });
  } catch { /* audio unavailable */ }
};

// Fanfare / clap sound for badge unlock
const playBadgeSound = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Rising triumphant chord + clap bursts
    const chordFreqs = [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5];
    chordFreqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.07);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.07 + 0.5);
      osc.start(ctx.currentTime + i * 0.07);
      osc.stop(ctx.currentTime + i * 0.07 + 0.6);
    });
    // Clap-like noise bursts
    for (let c = 0; c < 4; c++) {
      const bufSize = ctx.sampleRate * 0.05;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let j = 0; j < bufSize; j++) data[j] = (Math.random() * 2 - 1) * 0.15;
      const src = ctx.createBufferSource();
      const gainN = ctx.createGain();
      src.buffer = buf;
      src.connect(gainN); gainN.connect(ctx.destination);
      gainN.gain.setValueAtTime(1, ctx.currentTime + 0.55 + c * 0.18);
      gainN.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55 + c * 0.18 + 0.08);
      src.start(ctx.currentTime + 0.55 + c * 0.18);
    }
  } catch { /* audio unavailable */ }
};

export default function MonthlyFocusDashboard() {
  const { focusId } = useParams(); // comes from /monthly-focus/:focusId
  const [currentFocus, setCurrentFocus] = useState(null);
  const [userProgress, setUserProgress] = useState(null);
  const [focusLeaderboard, setFocusLeaderboard] = useState([]);
  const [userRank, setUserRank] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showXpAnimation, setShowXpAnimation] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [showMilestoneAlert, setShowMilestoneAlert] = useState(false);
  const [, setCountdownTick] = useState(0); // Force re-render for countdown
  const [showConfetti, setShowConfetti] = useState(false);
  const [activityFeed, setActivityFeed] = useState([]);
  const [badgePopup, setBadgePopup] = useState(null); // { key, icon, name, desc }

  useEffect(() => {
    const fetchFocusData = async () => {
      try {
        setLoading(true);
        
        // Fetch all active focuses
        const focusRes = await api.get(`/api/public/monthly-focus/current`);
        const focuses = focusRes.data.focuses || (focusRes.data.focus ? [focusRes.data.focus] : []);

        // Resolve which focus to show.
        // - If the URL has an explicit :focusId, always use that one.
        // - Otherwise (plain /monthly-focus), DON'T just grab the newest active
        //   focus — when several are active in the same month that picks an
        //   empty challenge and hides the leaderboard for the one the user
        //   actually played. Instead, prefer the active focus the user has
        //   already participated in, falling back to the newest only if none.
        let thisFocus = null;
        if (focusId) {
          thisFocus = focuses.find(f => f._id === focusId) || null;
        } else if (focuses.length === 1) {
          thisFocus = focuses[0];
        } else if (focuses.length > 1) {
          // Check the user's progress in each active focus; pick the first one
          // they've made progress in (focuses are already newest-first).
          const progressChecks = await Promise.all(
            focuses.map(f =>
              api.get(`/api/public/monthly-focus/my-progress?focusId=${f._id}`)
                .then(r => {
                  const p = r.data?.progress;
                  const completed = Array.isArray(p?.completedDays)
                    ? p.completedDays.length
                    : (p?.dayProgress?.length || 0);
                  return { f, completed };
                })
                .catch(() => ({ f, completed: 0 }))
            )
          );
          const participated = progressChecks.find(p => p.completed > 0);
          thisFocus = participated ? participated.f : focuses[0];
        }
        setCurrentFocus(thisFocus);

        if (thisFocus) {
          const id = thisFocus._id;
          // Fetch user's progress for this focus
          const progressRes = await api.get(`/api/public/monthly-focus/my-progress?focusId=${id}`);
          setUserProgress(progressRes.data.progress);
          // Fetch leaderboard for this focus
          const leaderboardRes = await api.get(`/api/public/monthly-focus/leaderboard?focusId=${id}`);
          setFocusLeaderboard(leaderboardRes.data.leaderboard);
          setUserRank(leaderboardRes.data.userRank);
        }
        
        setError(null);
      } catch (err) {
        console.error('Focus fetch error:', err);
        setError(err?.response?.data?.message || 'Failed to load monthly focus data');
      } finally {
        setLoading(false);
      }
    };

    fetchFocusData();
  }, [focusId]);

  // Re-fetch progress & leaderboard when user switches active challenge
  // (removed — navigation now handled via route /monthly-focus/:focusId)

  // Socket listeners for real-time updates
  useEffect(() => {
    if (!socket.connected) {
      socket.connect();
    }

    const handleXpEarned = (data) => {
      setEarnedXp(data.amount);
      setShowXpAnimation(true);
      setUserProgress(prev => prev ? ({ ...prev, xpEarned: (prev.xpEarned || 0) + data.amount }) : prev);
      // 🎉 Confetti + Sound on completion
      setShowConfetti(true);
      playSuccessSound();
      setTimeout(() => setShowXpAnimation(false), 3000);
      setTimeout(() => setShowConfetti(false), 4500);
      if (data.milestone) {
        setShowMilestoneAlert(true);
        setTimeout(() => setShowMilestoneAlert(false), 6000);
      }
      // Refresh progress to update streak & dayProgress
      const focusParam = focusId ? `?focusId=${focusId}` : '';
      api.get(`/api/public/monthly-focus/my-progress${focusParam}`)
        .then(r => setUserProgress(r.data.progress))
        .catch(() => {});
    };

    const handleProgressUpdate = (data) => {
      setUserProgress(data.progress);
      setUserRank(data.newRank);
    };

    const handleActivity = (data) => {
      setActivityFeed(prev => [{ ...data, id: Date.now() + Math.random() }, ...prev].slice(0, 8));
    };

    // New monthly challenge activated by admin — re-fetch
    const handleFocusActivated = () => {
      const id = focusId || currentFocus?._id;
      Promise.all([
        api.get('/api/public/monthly-focus/current'),
        id ? api.get(`/api/public/monthly-focus/my-progress?focusId=${id}`) : Promise.resolve({ data: { progress: null } }),
        id ? api.get(`/api/public/monthly-focus/leaderboard?focusId=${id}`) : Promise.resolve({ data: { leaderboard: [], userRank: null } }),
      ]).then(([focusRes, progressRes, leaderboardRes]) => {
        const focuses = focusRes.data.focuses || (focusRes.data.focus ? [focusRes.data.focus] : []);
        const thisFocus = id ? focuses.find(f => f._id === id) : focuses[0];
        setCurrentFocus(thisFocus || null);
        setUserProgress(progressRes.data.progress);
        setFocusLeaderboard(leaderboardRes.data.leaderboard);
        setUserRank(leaderboardRes.data.userRank);
      }).catch(() => {});
    };

    socket.on('focus_xp_earned', handleXpEarned);
    socket.on('focus_progress_updated', handleProgressUpdate);
    socket.on('focus_activity', handleActivity);
    socket.on('monthly_focus_activated', handleFocusActivated);

    return () => {
      socket.off('focus_xp_earned', handleXpEarned);
      socket.off('focus_progress_updated', handleProgressUpdate);
      socket.off('focus_activity', handleActivity);
      socket.off('monthly_focus_activated', handleFocusActivated);
    };
  }, []);

  // Countdown timer - updates every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdownTick(t => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Confetti burst when a task is completed (focus_xp_earned)
  useEffect(() => {
    if (!showConfetti) return;
    canvasConfetti({ particleCount: 180, spread: 100, origin: { y: 0.55 }, colors: themeColors(), ticks: 220 });
  }, [showConfetti]);

  // Fireworks burst when badge popup appears
  useEffect(() => {
    if (!badgePopup) return;
    const colors = themeColors();
    const end = Date.now() + 2200;
    const frame = () => {
      canvasConfetti({
        particleCount: 6,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.85 },
        colors,
        startVelocity: 45,
        ticks: 120,
      });
      canvasConfetti({
        particleCount: 6,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.85 },
        colors,
        startVelocity: 45,
        ticks: 120,
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, [badgePopup]);

  // Badge unlock detection — shows popup once per badge per focus month
  useEffect(() => {
    if (!userProgress || !currentFocus) return;

    const completedDays = userProgress.completedDays?.length || 0;
    const perfectDays = (userProgress.dayProgress || []).filter(d => d.isPerfect).length;
    const focusId = currentFocus._id || currentFocus.id;

    // Decode JWT to get userId so badge-seen keys are per-account, not per-browser
    let userId = 'guest';
    try {
      const token = localStorage.getItem('authToken');
      if (token) {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = payload.userId || payload.id || payload.sub || 'guest';
      }
    } catch { /* bad token: stay guest */ }

    const BADGE_DEFS = [
      { key: 'champion',  icon: '🏆', name: tr('Champion'),  desc: tr('All 7 days completed + 5 perfect scores!'), check: () => perfectDays >= 5 && completedDays >= 7 },
      { key: 'perfect',   icon: '👑', name: tr('Perfect'),   desc: tr('Perfect score on 5 or more days!'),          check: () => perfectDays >= 5 },
      { key: 'achiever',  icon: '🎯', name: tr('Achiever'),  desc: tr('All 7 days completed — full week warrior!'), check: () => completedDays >= 7 },
      { key: 'dedicated', icon: '🔥', name: tr('Dedicated'), desc: tr('5 days done — you\'re on fire!'),            check: () => completedDays >= 5 },
      { key: 'active',    icon: '⭐', name: tr('Active'),    desc: tr('3 days completed — showing up daily!'),     check: () => completedDays >= 3 },
      { key: 'beginner',  icon: '🌱', name: tr('Beginner'),  desc: tr('You started your focus journey!'),           check: () => completedDays >= 1 },
    ];

    for (const badge of BADGE_DEFS) {
      if (!badge.check()) continue;
      const storageKey = `focus_badge_seen_${userId}_${focusId}_${badge.key}`;
      if (!localStorage.getItem(storageKey)) {
        localStorage.setItem(storageKey, '1');
        setBadgePopup(badge);
        playBadgeSound();
        break; // Show highest unlocked badge that hasn't been seen yet
      }
    }
  }, [userProgress, currentFocus]);

  // Helper function to check if day is currently running
  const isDayRunning = (day) => {
    if (!day.isStarted || !day.endTime) return false;
    return new Date() < new Date(day.endTime);
  };

  // Helper function to format countdown
  const formatCountdown = (endTime) => {
    const remaining = new Date(endTime) - new Date();
    if (remaining <= 0) return { text: tr('Ended'), expired: true };
    
    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((remaining % (1000 * 60)) / 1000);
    
    return { 
      text: `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`,
      expired: false,
      hours,
      minutes,
      seconds
    };
  };

  const getDayStatus = (dayNumber) => {
    if (!userProgress) return 'available';
    return userProgress.completedDays?.includes(dayNumber) ? 'completed' : 'available';
  };

  const claimMilestoneReward = async () => {
    try {
      const focusParam = currentFocus?._id ? `?focusId=${currentFocus._id}` : '';
      await api.post(`/api/public/monthly-focus/claim-milestone${focusParam}`);
      setShowMilestoneAlert(false);
      // Refresh progress
      const progressRes = await api.get(`/api/public/monthly-focus/my-progress${focusParam}`);
      setUserProgress(progressRes.data.progress);
    } catch (err) {
      console.error('Claim reward error:', err);
    }
  };

  // ── Derived values for new features ────────────────────────────────
  const streakCurrent = userProgress?.streaks?.current || 0;
  const streakLongest = userProgress?.streaks?.longest || 0;
  const completedCount = userProgress?.completedDays?.length || 0;
  const dayProgressArr = userProgress?.dayProgress || [];
  const perfectCount = dayProgressArr.filter(d => d.isPerfect).length;
  const todayDay = currentFocus?.days?.find(d => isDayRunning(d));
  const todayCompleted = todayDay ? getDayStatus(todayDay.dayNumber) === 'completed' : false;

  const getCurrentBadge = () => {
    if (perfectCount >= 5 && completedCount >= 7) return { icon: '🏆', name: tr('Champion'),  cls: 'champion'  };
    if (perfectCount >= 5)  return { icon: '👑', name: tr('Perfect'),   cls: 'perfect'   };
    if (completedCount >= 7) return { icon: '🎯', name: tr('Achiever'),  cls: 'achiever'  };
    if (completedCount >= 5) return { icon: '🔥', name: tr('Dedicated'), cls: 'dedicated' };
    if (completedCount >= 3) return { icon: '⭐', name: tr('Active'),    cls: 'active'    };
    if (completedCount >= 1) return { icon: '🌱', name: tr('Beginner'),  cls: 'beginner'  };
    return null;
  };

  const getNextBadge = () => {
    if (completedCount === 0) return null;
    if (completedCount < 3)  return { icon: '⭐', name: tr('Active'),    need: 3 - completedCount, field: 'days'         };
    if (completedCount < 5)  return { icon: '🔥', name: tr('Dedicated'), need: 5 - completedCount, field: 'days'         };
    if (completedCount < 7)  return { icon: '🎯', name: tr('Achiever'),  need: 7 - completedCount, field: 'days'         };
    if (perfectCount < 5)    return { icon: '👑', name: tr('Perfect'),   need: 5 - perfectCount,   field: tr('perfect days') };
    return null;
  };

  const TYPE_LABEL = {
    puzzles: '🧩 Puzzles',
    find_mistakes: '🔍 Find Mistakes',
    tactics_identification: '🎯 Tactics ID',
  };
  const heat = streakCurrent >= 10 ? 3 : streakCurrent >= 5 ? 2 : streakCurrent >= 1 ? 1 : 0;
  const currentBadge = getCurrentBadge();
  const nextBadge = getNextBadge();

  if (loading) {
    return (
      <div className="ui-page mfd-page">
        <div className="mfd-wrap">
          <div className="ui-card mfd-state">
            <div className="mfd-spinner" aria-hidden="true" />
            <p>{tr("Loading Monthly Focus...")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page mfd-page">
        <div className="mfd-wrap">
          <div className="ui-card mfd-state mfd-state--error" role="alert">
            <h2 className="mfd-state-title">{tr("⚠️ Error")}</h2>
            <p>{error}</p>
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => window.location.reload()}>{tr("Retry")}</button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentFocus) {
    return (
      <div className="ui-page mfx-page mfd-page">
        <div className="mfd-wrap">
          <section className="ui-card mfd-none">
            <span className="mfd-chip">{tr("⏳ Coming Soon")}</span>
            <h2 className="mfd-none-title">{tr("🎯 No Active Challenge Right Now")}</h2>
            <p className="mfd-none-text">
              {tr("The next Monthly Focus challenge is on its way!")}<br />
              {tr("Check out what's waiting for you below — and come back ready to compete.")}
            </p>
            <Link to="/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back to Dashboard")}</Link>
          </section>
          <MonthlyFocusAwards />
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page mfd-page">
      {/* 🎖️ Badge Unlock Popup */}
      {badgePopup && (
        <div className="mfd-overlay" onClick={() => setBadgePopup(null)}>
          <div
            className="ui-card mfd-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mfd-popup-name"
            onClick={e => e.stopPropagation()}
          >
            <div className="mfd-popup-icon" aria-hidden="true">{badgePopup.icon}</div>
            <div className="mfd-popup-eyebrow">{tr("Badge Unlocked!")}</div>
            <h2 id="mfd-popup-name" className="mfd-popup-name">{badgePopup.name}</h2>
            <p className="mfd-popup-desc">{badgePopup.desc}</p>
            <div className="mfd-popup-dots" aria-hidden="true"><span /><span /><span /></div>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={() => setBadgePopup(null)}>
              {tr("🎉 Awesome!")}
            </button>
          </div>
        </div>
      )}

      {/* XP toast */}
      {showXpAnimation && (
        <div className="mfd-xp-toast" role="status">+{earnedXp} {tr("XP ✨")}</div>
      )}

      <div className="mfd-wrap">
        {/* Milestone Alert */}
        {showMilestoneAlert && (
          <div className="ui-alert ui-alert-success mfd-milestone" role="status">
            <span>{tr("🎉 Milestone Reached! +75 XP Bonus Available!")}</span>
            <button type="button" onClick={claimMilestoneReward} className="ui-btn ui-btn-primary ui-btn-sm">
              {tr("Claim Reward")}
            </button>
          </div>
        )}

        <Link to="/monthly-focus" className="ui-btn ui-btn-ghost ui-btn-sm mfd-back">{tr("← All Challenges")}</Link>

        {/* Header: title + 3 stats */}
        <section className="ui-card mfd-hero">
          <div className="mfd-hero-text">
            <h1 className="mfd-title">🎯 {currentFocus.title}</h1>
            {currentFocus.theme && <p className="mfd-theme">{currentFocus.theme}</p>}
          </div>
          <div className="mfd-stats">
            <div className="mfd-stat">
              <span className="mfd-stat-label">{tr("🧠 Skill Score")}</span>
              <span className="mfd-stat-value">{userProgress?.skillScore || 0}</span>
              <span className="mfd-stat-unit">{tr("Rating")}</span>
            </div>
            <div className="mfd-stat">
              <span className="mfd-stat-label">{tr("🏅 Focus XP")}</span>
              <span className="mfd-stat-value">{userProgress?.totalXp || 0}</span>
              <span className="mfd-stat-unit">{"XP"}</span>
            </div>
            <div className="mfd-stat">
              <span className="mfd-stat-label">{tr("🏆 Focus Rank")}</span>
              <span className="mfd-stat-value mfd-stat-value--accent">#{userRank || '-'}</span>
              <span className="mfd-stat-unit">{tr("of")} {focusLeaderboard.length}</span>
            </div>
          </div>
        </section>

        {/* 🔥 Streak */}
        <section className="ui-card mfd-streak">
          <div className="mfd-streak-nums">
            <span className="mfd-fire" data-heat={heat} aria-hidden="true">🔥</span>
            <div className="mfd-streak-num-box">
              <div className="mfd-streak-num">{streakCurrent}</div>
              <div className="mfd-streak-label">{tr("Day Streak")}</div>
            </div>
            <div className="mfd-streak-divider" />
            <div className="mfd-streak-num-box">
              <div className="mfd-streak-num mfd-streak-num--best">{streakLongest}</div>
              <div className="mfd-streak-label">{tr("Best Ever")}</div>
            </div>
          </div>
          <div className="mfd-streak-week">
            <div className="mfd-streak-label">{tr("THIS WEEK")}</div>
            <div className="mfd-dots">
              {[1,2,3,4,5,6,7].map(d => (
                <div key={d} className="mfd-dot" data-on={d <= streakCurrent ? 'true' : 'false'}>
                  {d <= streakCurrent ? '🔥' : d}
                </div>
              ))}
            </div>
          </div>
          <div className="mfd-streak-msg">
            {todayDay && !todayCompleted && streakCurrent > 0 && (
              <span className="mfd-streak-warn">
                {tr("⚠️ Complete today to keep your")} {streakCurrent}{tr("-day streak!")}
              </span>
            )}
            {streakCurrent === 0 && (
              <span>{tr("🚀 Start your streak — complete today's task!")}</span>
            )}
            {streakCurrent > 0 && (!todayDay || todayCompleted) && (
              <span className="mfd-streak-safe">{tr("🔥 Your streak is safe today!")}</span>
            )}
          </div>
        </section>

        {/* 🎯 Today's Mission */}
        {todayDay ? (
          <section className="ui-card mfd-mission" data-state={todayCompleted ? 'done' : 'active'}>
            <div className="mfd-mission-text">
              <div className="mfd-eyebrow">{tr("📅 TODAY’S MISSION  ·  Day")} {todayDay.dayNumber}</div>
              <h2 className="mfd-mission-title">{todayDay.title}</h2>
              <div className="mfd-pills">
                {TYPE_LABEL[todayDay.taskType] && <span className="mfd-chip">{TYPE_LABEL[todayDay.taskType]}</span>}
                <span className="mfd-chip mfd-chip--xp">+{todayDay.xpReward} {tr("XP")}</span>
                {streakCurrent > 0 && <span className="mfd-chip">{tr("🔥 ×1.2 Streak")}</span>}
              </div>
            </div>
            <div className="mfd-mission-side">
              {todayCompleted ? (
                <div className="mfd-mission-done">
                  <span aria-hidden="true">✅</span>
                  <span>{tr("Completed!")}</span>
                </div>
              ) : (
                <>
                  {todayDay.endTime && (
                    <div className="mfd-timer">
                      <div className="mfd-timer-label">{tr("CLOSES IN")}</div>
                      <div className="mfd-timer-val">{formatCountdown(todayDay.endTime).text}</div>
                    </div>
                  )}
                  <Link to={`/monthly-focus/task/${todayDay.dayNumber}?focusId=${currentFocus._id}`} className="ui-btn ui-btn-primary ui-btn-lg mfd-mission-btn">
                    {tr("▶ Start Now")}
                  </Link>
                </>
              )}
            </div>
          </section>
        ) : currentFocus?.days?.length > 0 && (
          <section className="ui-card mfd-mission" data-state="locked">
            <span className="mfd-mission-lock" aria-hidden="true">🔒</span>
            <div className="mfd-mission-text">
              <div className="mfd-eyebrow">{tr("TODAY’S MISSION")}</div>
              <p className="mfd-mission-wait">{tr("Admin hasn’t opened today’s task yet — check back soon!")}</p>
            </div>
          </section>
        )}

        {/* 📅 Daily Tasks */}
        <section className="mfd-section">
          <h2 className="mfd-h2">{tr("📅 Daily Tasks")}</h2>
          <div className="mfd-tasks">
            {currentFocus.days?.length > 0 ? currentFocus.days.map((day) => {
              const status = getDayStatus(day.dayNumber);
              const running = isDayRunning(day);
              const countdown = day.endTime ? formatCountdown(day.endTime) : null;
              const state = status === 'completed' ? 'done' : running ? 'running' : day.isStarted ? 'ended' : 'waiting';
              const late = day.isStarted && !running && status !== 'completed';

              return (
                <article key={day.dayNumber} className="ui-card mfd-task" data-state={state}>
                  <div className="mfd-task-head">
                    <span className="mfd-task-day">{tr("Day")} {day.dayNumber}</span>
                    <span className="mfd-task-icon" aria-hidden="true">
                      {status === 'completed' ? '✅' : running ? '🔴' : day.isStarted ? '⏹️' : '🔒'}
                    </span>
                  </div>

                  {running && countdown && (
                    <div className="mfd-task-timer">
                      <span className="mfd-timer-label">{tr("TIME REMAINING")}</span>
                      <span className="mfd-task-timer-val">{countdown.text}</span>
                    </div>
                  )}
                  {!day.isStarted && (
                    <div className="mfd-task-note">{tr("⏳ Waiting for Admin to Start")}</div>
                  )}
                  {late && (
                    <div className="mfd-task-note mfd-task-note--late">{tr("⏱️ Time's Up - Complete for 5 XP")}</div>
                  )}

                  <h3 className="mfd-task-title">{day.title}</h3>
                  {TYPE_LABEL[day.taskType] && <span className="mfd-chip mfd-task-type">{TYPE_LABEL[day.taskType]}</span>}

                  <div className="mfd-task-foot">
                    <span className="mfd-task-xp">
                      +{late ? 5 : day.xpReward} {tr("XP")}
                      {day.timerEnabled && <span className="mfd-task-timer-icon" title={tr("Timed")}>⏱️</span>}
                    </span>
                    {status === 'available' && running && (
                      <Link to={`/monthly-focus/task/${day.dayNumber}?focusId=${currentFocus._id}`} className="ui-btn ui-btn-primary ui-btn-sm">
                        {tr("Start Now!")}
                      </Link>
                    )}
                    {status === 'available' && !running && !day.isStarted && (
                      <span className="mfd-chip">{tr("Coming Soon")}</span>
                    )}
                    {status === 'available' && day.isStarted && !running && (
                      <Link to={`/monthly-focus/task/${day.dayNumber}?focusId=${currentFocus._id}`} className="ui-btn ui-btn-secondary ui-btn-sm">
                        {tr("Do for 5 XP")}
                      </Link>
                    )}
                    {status === 'completed' && (
                      <span className="mfd-done">{tr("✓ Done")}</span>
                    )}
                  </div>
                </article>
              );
            }) : (
              <div className="ui-card mfd-empty">{tr("No days created yet. Check back soon!")}</div>
            )}
          </div>
        </section>

        {/* 🎖️ Achievement Badges */}
        <section className="ui-card mfd-badges">
          <div className="mfd-card-head">
            <h2 className="mfd-h2">{tr("🎖️ Achievement Badges")}</h2>
            {currentBadge && (
              <span className="mfd-current-badge">{currentBadge.icon} {currentBadge.name}</span>
            )}
          </div>
          <div className="mfd-badge-grid">
            {[
              { icon: '🌱', name: tr('Beginner'),  req: tr('1+ days'),            unlocked: completedCount >= 1 },
              { icon: '⭐', name: tr('Active'),    req: tr('3+ days'),            unlocked: completedCount >= 3 },
              { icon: '🔥', name: tr('Dedicated'), req: tr('5+ days'),            unlocked: completedCount >= 5 },
              { icon: '🎯', name: tr('Achiever'),  req: tr('All 7 days'),         unlocked: completedCount >= 7 },
              { icon: '👑', name: tr('Perfect'),   req: tr('5 perfect days'),     unlocked: perfectCount >= 5 },
              { icon: '🏆', name: tr('Champion'),  req: tr('7 days + 5 perfect'), unlocked: perfectCount >= 5 && completedCount >= 7 },
            ].map(badge => (
              <div key={badge.name} className="mfd-badge" data-on={badge.unlocked ? 'true' : 'false'}>
                <div className="mfd-badge-icon" aria-hidden="true">{badge.icon}</div>
                <div className="mfd-badge-name">{badge.name}</div>
                <div className="mfd-badge-req">{badge.req}</div>
                {badge.unlocked && <div className="mfd-badge-earned">{tr("✓ Earned")}</div>}
              </div>
            ))}
          </div>
          {nextBadge && (
            <p className="mfd-next">
              🎯 {nextBadge.need} {tr("more")} {nextBadge.field === 'days' && nextBadge.need === 1 ? tr('day') : nextBadge.field} {tr("to unlock")} {nextBadge.icon} <strong>{nextBadge.name}</strong>
            </p>
          )}
        </section>

        {/* 📊 Performance + 🏆 Top Performers */}
        <div className="mfd-row">
          <section className="ui-card mfd-perf">
            <h2 className="mfd-h2">{tr("📊 Your Performance")}</h2>
            <p className="mfd-sub">{tr("Score accuracy per completed day")}</p>
            <div className="mfd-bars">
              {[1,2,3,4,5,6,7].map(day => {
                const dp = dayProgressArr.find(d => d.dayNumber === day);
                const pct = dp ? Math.round(dp.scorePercentage || 0) : 0;
                const step = Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
                return (
                  <div key={day} className="mfd-bar-col">
                    <div className="mfd-bar-pct">{dp ? `${pct}%` : ''}</div>
                    <div className="mfd-bar-track">
                      <div
                        className="mfd-bar-fill"
                        data-pct={step}
                        data-kind={dp?.isPerfect ? 'perfect' : dp ? 'done' : 'empty'}
                      />
                    </div>
                    <div className="mfd-bar-label">D{day}</div>
                    <div className="mfd-bar-star" aria-hidden="true">{dp?.isPerfect ? '⭐' : ''}</div>
                  </div>
                );
              })}
            </div>
            {completedCount === 0 && (
              <p className="mfd-sub mfd-perf-empty">{tr("Complete your first task to see your performance chart!")}</p>
            )}
          </section>

          <section className="ui-card mfd-top">
            <h2 className="mfd-h2">{tr("🏆 Top Performers")}</h2>
            <p className="mfd-sub">{tr("This month's leading students")}</p>
            <ol className="mfd-top-list">
              {focusLeaderboard.length > 0 ? focusLeaderboard.slice(0, 8).map((u, i) => (
                <li key={u.userId} className="mfd-top-item" data-top={i < 3 ? 'true' : 'false'}>
                  <span className="mfd-top-rank">
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}
                  </span>
                  <span className="mfd-top-text">
                    <span className="mfd-top-name">{u.displayName || u.username}</span>
                    <span className="mfd-top-days">{u.completedDays} {tr("day")}{u.completedDays !== 1 ? 's' : ''}</span>
                  </span>
                  <span className="mfd-top-xp">{u.focusXp || u.totalScore || 0} {tr("XP")}</span>
                </li>
              )) : (
                <li className="mfd-top-empty">{tr("No entries yet — be the first!")}</li>
              )}
            </ol>

            {activityFeed.length > 0 && (
              <div className="mfd-live">
                <span className="mfd-live-dot" aria-hidden="true" />
                <span className="mfd-live-label">{tr("Live:")}</span>
                <span key={activityFeed[0].id} className="mfd-live-text">
                  <strong>{activityFeed[0].username}</strong> {activityFeed[0].message}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* Navigation */}
        <nav className="mfd-nav">
          <Link to="/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back to Dashboard")}</Link>
          <Link to="/monthly-focus/leaderboard" className="ui-btn ui-btn-primary">{tr("View Leaderboard →")}</Link>
        </nav>
      </div>
    </div>
  );
}
