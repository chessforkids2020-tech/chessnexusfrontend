import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import CoachChatFab, { openCoachChat } from '../../components/coach/CoachChatFab';
import CoachNotificationBell from '../../components/coach/CoachNotificationBell';
import CoachHelpMenu from '../../components/coach/CoachHelpMenu';
import CoachKpis from '../../components/coach/CoachKpis';
import ExpiryReminder from '../../components/ExpiryReminder';
import '../../css/coach-ui.css';
import '../../css/coach-dashboard.css';

import { Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale, LinearScale,
  BarElement, LineElement, PointElement,
  Tooltip, Legend, Filler
} from 'chart.js';
import { t as tr } from '../../i18n/LanguageContext';
ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Tooltip, Legend, Filler);

function assignmentIcon(type = '') {
  if (/puzzle|tactic/.test(type)) return '🧩';
  if (/endgame/.test(type)) return '♜';
  if (/game|review|blunder/.test(type)) return '⚔️';
  if (/study|course|lesson/.test(type)) return '📚';
  if (/opening|repertoire/.test(type)) return '📖';
  return '📝';
}

// "Today" / "Yesterday" / "3 days ago", then a short date.
function relativeDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 864e5);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return tr("{days} days ago", { days: days });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

// ── Chart colours come from the active App Theme ──────────────────────
// Chart.js draws on a canvas, so it can't use CSS classes: read the theme's
// "r g b" variables (styles/tokens/themes.css) at render time instead.
function themeRgb(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v ? v.split(/\s+/).join(',') : fallback;
  } catch { return fallback; }
}
function chartPalette() {
  return {
    accent: themeRgb('--accent-rgb', '6,182,212'),
    accent2: themeRgb('--accent-2-rgb', '139,92,246'),
    success: themeRgb('--success-rgb', '16,185,129'),
    warning: themeRgb('--warning-rgb', '245,158,11'),
    danger: themeRgb('--danger-rgb', '248,113,113'),
  };
}
const dayLabels = (data) => data.map(d => {
  const dt = new Date(d.date + 'T00:00:00');
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
});

// Attendance only (study activity is in the engagement chart beside it).
function buildChartData(data) {
  const c = chartPalette();
  const bar = (label, key, rgb, a) => ({
    type: 'bar', label, data: data.map(d => d[key]),
    backgroundColor: `rgba(${rgb},${a})`, borderWidth: 0, borderRadius: 3,
    stack: 'att', yAxisID: 'y', order: 2,
  });
  return {
    labels: dayLabels(data),
    datasets: [
      bar(tr('✓ Present'), 'present', c.success, 0.8),
      bar(tr('↺ Catch-up'), 'catchup', c.warning, 0.75),
      bar(tr('✗ Absent'), 'absent', c.danger, 0.5),
    ],
  };
}

function baseOptions(days, yTitle) {
  const ink = 'rgba(228,228,231,';
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 700, easing: 'easeOutQuart' },
    plugins: {
      legend: { labels: { color: ink + '0.7)', font: { size: 11 }, boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded' } },
      tooltip: {
        backgroundColor: 'rgba(12,12,16,0.96)', titleColor: '#fafafa',
        bodyColor: ink + '0.85)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, padding: 10, cornerRadius: 8,
      },
    },
    scales: {
      x: {
        stacked: true, grid: { display: false },
        ticks: { color: ink + '0.45)', font: { size: 10 }, maxTicksLimit: days <= 7 ? 7 : 10 },
      },
      y: {
        stacked: true, position: 'left', beginAtZero: true,
        grid: { color: 'rgba(255,255,255,0.06)' }, border: { display: false },
        ticks: { color: ink + '0.45)', font: { size: 10 }, stepSize: 1 },
        title: { display: true, text: yTitle, color: ink + '0.35)', font: { size: 10 } },
      },
    },
  };
}
const buildChartOptions = (data, days) => baseOptions(days, tr('Classes'));

// ── Engagement chart: distinct students/day per category ──────────────
function buildEngagementData(data) {
  const c = chartPalette();
  const cat = (label, key, rgb) => ({
    type: 'bar', label, data: data.map(d => d[key] || 0),
    backgroundColor: `rgba(${rgb},0.8)`, borderWidth: 0, borderRadius: 3, stack: 'eng', order: 2,
  });
  return {
    labels: dayLabels(data),
    datasets: [
      cat(tr('🧩 Puzzles'), 'puzzles', c.accent),
      // Games and assignments use fixed hues: in gold themes accent-2 and
      // warning are both gold too, and four near-identical bars can't be read.
      cat(tr('⚔️ Games'), 'games', '167,139,250'),
      cat(tr('📚 Studies'), 'studies', c.success),
      cat(tr('📝 Assignments'), 'assignments', '244,114,182'),
    ],
  };
}
const buildEngagementOptions = (data, days) => baseOptions(days, tr('Students'));

// Small line icon for the top bar's Profile button (follows currentColor).
const ProfileIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>
  </svg>
);

export default function CoachDashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [coachStatus, setCoachStatus] = useState(null); // /api/coach/status (has access + sponsored)
  const [students, setStudents] = useState([]);
  // Roster search. A coach on the top plan can have 150 students, and the table
  // was a single unfiltered scroll — finding one child meant hunting by eye.
  // Filtering is client-side because the full roster is already loaded.
  const [studentSearch, setStudentSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');   // '' = all batches
  const [pending, setPending] = useState([]);
  // Requests students sent to THIS coach, waiting on the coach to accept.
  const [incoming, setIncoming] = useState([]);
  const [error, setError] = useState('');
  const [showVerifiedPopup, setShowVerifiedPopup] = useState(false); // one-time verified welcome
  const [toast, setToast] = useState('');   // transient live-update notice

  // Add student modal
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState({ studentUsername: '' });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [addErrorUpgrade, setAddErrorUpgrade] = useState(false); // 402: student cap hit — offer plans link
  const [addNotice, setAddNotice] = useState(''); // "request sent" confirmation

  // Activity + engagement charts (share the day-range toggle).
  const [chartData, setChartData] = useState([]);
  const [engData, setEngData] = useState([]);
  const [chartDays, setChartDays] = useState(30);
  const [chartLoading, setChartLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChartLoading(true);
    Promise.all([
      api.get(`/api/coach/activity-chart?days=${chartDays}`).then(r => r.data).catch(() => []),
      api.get(`/api/coach/engagement-chart?days=${chartDays}`).then(r => r.data).catch(() => []),
    ]).then(([act, eng]) => {
      if (cancelled) return;
      setChartData(act);
      setEngData(eng);
    }).finally(() => { if (!cancelled) setChartLoading(false); });
    return () => { cancelled = true; };
  }, [chartDays]); // eslint-disable-line

  const loadAll = async () => {
    setLoading(true);
    try {
      const status = await api.get('/api/coach/status');
      if (!status.data?.isCoach) {
        navigate('/coach/onboarding', { replace: true });
        return;
      }
      setCoachStatus(status.data);
      // One-time "you're a verified coach" welcome — verified but not yet seen.
      const cp = status.data?.coachProfile;
      if (cp?.verified && !cp?.verifiedNoticeSeenAt) setShowVerifiedPopup(true);
      const [dash, studs, pend, inc] = await Promise.all([
        api.get('/api/coach/dashboard'),
        api.get('/api/coach/students'),
        api.get('/api/coach/students/pending'),
        api.get('/api/coach/student-requests').catch(() => ({ data: { requests: [] } })),
      ]);
      setSummary(dash.data);
      setStudents(studs.data?.students || []);
      setPending(pend.data?.pending || []);
      setIncoming(inc.data?.requests || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line

  // Live updates — a student approving/declining your request refreshes the
  // roster in place, no reload. The server emits to this coach's `user-<id>`
  // room only, so one coach never sees another's events.
  useEffect(() => {
    if (!socket.connected) socket.connect();

    const onApproved = (d) => {
      setToast(tr("✓ {v0} joined your roster", { v0: d?.studentName || tr('A student') }));
      loadAll();
    };
    const onDeclined = (d) => {
      setToast(tr("{v0} declined your request", { v0: d?.studentName || tr('A student') }));
      loadAll();
    };

    // A student ASKING to join — the server already emits this; without a
    // listener the request only appeared after a manual reload.
    const onRequested = (d) => {
      setToast(tr("{v0} asked to join your students", { v0: d?.studentName || tr('A student') }));
      loadAll();
    };

    socket.on('coach:studentApproved', onApproved);
    socket.on('coach:studentDeclined', onDeclined);
    socket.on('coach:studentRequested', onRequested);
    return () => {
      socket.off('coach:studentApproved', onApproved);
      socket.off('coach:studentDeclined', onDeclined);
      socket.off('coach:studentRequested', onRequested);
    };
  }, []); // eslint-disable-line

  // Auto-dismiss the live toast.
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const dismissVerifiedPopup = async () => {
    setShowVerifiedPopup(false);
    try { await api.post('/api/coach/verified-notice-seen'); } catch { /* best-effort */ }
  };

  const addStudent = async (e) => {
    e.preventDefault();
    setAddError('');
    setAddErrorUpgrade(false);
    if (!addForm.studentUsername.trim()) {
      setAddError(tr("Enter the student's username."));
      return;
    }
    setAdding(true);
    try {
      const res = await api.post('/api/coach/students', { studentUsername: addForm.studentUsername.trim() });
      setShowAdd(false);
      setAddForm({ studentUsername: '' });
      setAddNotice(res.data?.message || 'Request sent — waiting for the student to approve.');
      await loadAll();
    } catch (err) {
      setAddError(err.response?.data?.message || 'Could not add student.');
      setAddErrorUpgrade(err.response?.status === 402 && !!err.response?.data?.requiresUpgrade);
    } finally {
      setAdding(false);
    }
  };

  // Accept or decline a request a STUDENT sent. On accept the student joins the
  // roster, so refresh the list rather than guessing the new row's shape.
  // Open a 1:1 chat with someone who has ASKED to join but is not accepted yet.
  // The server allows this for pending applicants specifically so a coach can
  // vet them first.
  const messageApplicant = async (studentId, name) => {
    try {
      const res = await api.post('/api/chat/coach/start', { studentId });
      // Open the chat straight onto this person's thread, so the coach lands in
      // a ready compose box instead of having to find them in the list.
      openCoachChat(res.data?._id);
    } catch (err) {
      alert(err.response?.data?.message || tr("Could not open a chat with {name}.", { name: name }));
    }
  };

  const answerIncoming = async (linkId, action) => {
    try {
      await api.post(`/api/coach/student-requests/${linkId}/${action}`);
      setIncoming(prev => prev.filter(r => r._id !== linkId));
      if (action === 'approve') loadAll();
    } catch (err) {
      alert(err.response?.data?.message || tr("Failed to {action} the request.", { action: action }));
    }
  };

  const cancelPending = async (linkId) => {
    try {
      await api.delete(`/api/coach/students/${linkId}`);
      setPending(prev => prev.filter(p => p._id !== linkId));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to cancel request.');
    }
  };

  const removeStudent = async (linkId) => {
    if (!window.confirm(tr('Remove this student from your roster?'))) return;
    try {
      await api.delete(`/api/coach/students/${linkId}`);
      setStudents(prev => prev.filter(s => s._id !== linkId));
      loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to remove student.');
    }
  };

  if (loading) {
    return (
      <section className="ui-theme ui-page cdb">
        <div className="ui-container">
          <div className="cdb-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading your coach dashboard…")}</div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="ui-theme ui-page cdb">
        <div className="ui-container">
          <div className="ui-alert ui-alert-error" role="alert">⚠️ {error}</div>
        </div>
      </section>
    );
  }

  const max = summary?.maxStudents || 0;
  const count = students.length;
  const remaining = Math.max(0, max - count);

  // Every batch currently in use, for the filter dropdown.
  const batches = [...new Set(students.map(s => s.groupTag).filter(Boolean))].sort();

  // Match on the same fields a coach would think to type: the name they gave the
  // student, the student's own display name, and their username.
  const q = studentSearch.trim().toLowerCase();
  const visibleStudents = students.filter(s => {
    if (batchFilter && s.groupTag !== batchFilter) return false;
    if (!q) return true;
    const u = s.studentId;
    return [s.studentName, u?.displayName, u?.username, s.studentUsername, s.groupTag]
      .some(v => (v || '').toLowerCase().includes(q));
  });

  // Renewal reminder — only for individual coaches on a real paid plan (not
  // academy-sponsored: their billing is the academy's concern, not theirs).
  const cs = coachStatus?.access;
  const showRenewal = cs && !coachStatus?.coachSubscription?.sponsoredByAcademy
    && cs.reason !== 'free' && cs.reason !== 'elite_free' && cs.reason !== 'privileged' && cs.reason !== 'comped'
    && cs.reason !== 'promo' // COACH FREE PROMO: nothing expires, nothing to renew
    && !cs.downgraded;

  const coachName = summary?.coachProfile?.coachName || tr('Coach');

  return (
    <section className="ui-theme ui-page cdb">
      <div className="ui-container cdb-wrap">
        {showRenewal && (
          <ExpiryReminder
            daysRemaining={cs.daysRemaining}
            what={cs.reason === 'exit_trial' ? 'academy trial' : 'coach plan'}
            to="/coach/subscription"
            ctaLabel={cs.reason === 'exit_trial' ? 'Set up your plan' : 'Renew now'}
          />
        )}

        {/* Live update notice — appears without a reload, fades after 4s. */}
        {toast && <div className="cdb-toast" role="status">{toast}</div>}

        {/* Top bar: avatar + greeting + verified tick, icon buttons on the right. */}
        <header className="cdb-top">
          <div className="cdb-id">
            <div className="cdb-avatar" aria-hidden="true">{coachName.charAt(0).toUpperCase()}</div>
            <div className="cdb-id-text">
              <span className="cdb-greet">{tr("Welcome back, coach")}</span>
              <h1 className="cdb-name">
                {coachName}
                {summary?.coachProfile?.verified && (
                  <span className="cdb-tick" title={tr("Verified by the Nexus team")} aria-label={tr("Verified by the Nexus team")} role="img">
                    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                )}
              </h1>
            </div>
          </div>
          <div className="cdb-top-actions">
            <CoachNotificationBell />
            {/* Help sits next to Profile: report a bug, ask for a feature, book a call. */}
            <CoachHelpMenu iconOnly />
            <Link to="/coach/profile" className="cui-icon-btn" title={tr("Profile")} aria-label={tr("Profile")}>{ProfileIcon}</Link>
          </div>
        </header>

        {/* Key numbers — one slim bar. */}
        <CoachKpis
          count={count}
          max={max}
          assignments={summary?.assignmentsCount || 0}
          activities={summary?.activitiesCount || 0}
          active={summary?.activeStudents || 0}
        />

        {/* ── Class overview: two charts side by side ── */}
        <section className="cdb-card cdb-rise" data-i="1">
          <div className="cdb-head">
            <h2 className="cdb-h2"><span className="cdb-h-icon" aria-hidden="true">📊</span>{tr("Class overview")}</h2>
            <div className="cdb-seg" role="group" aria-label={tr("Chart range")}>
              {[7, 30, 90].map(d => (
                <button
                  key={d}
                  type="button"
                  className="cdb-seg-btn"
                  aria-pressed={chartDays === d}
                  onClick={() => setChartDays(d)}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div className="cdb-charts">
            <div className="cdb-chart">
              <p className="cdb-chart-title">{tr("🔥 Student engagement")} <span>{tr("· students active per day")}</span></p>
              <div className="cdb-chart-box">
                {chartLoading ? (
                  <p className="cdb-chart-empty"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</p>
                ) : engData.every(d => !d.puzzles && !d.games && !d.studies && !d.assignments) ? (
                  <p className="cdb-chart-empty">
                    {tr("No student activity yet — puzzles, games, studies and completed assignments will show here.")}
                  </p>
                ) : (
                  <Bar data={buildEngagementData(engData)} options={buildEngagementOptions(engData, chartDays)} />
                )}
              </div>
            </div>

            <div className="cdb-chart">
              <p className="cdb-chart-title">{tr("📋 Attendance")} <span>{tr("· present · catch-up · absent")}</span></p>
              <div className="cdb-chart-box">
                {chartLoading ? (
                  <p className="cdb-chart-empty"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</p>
                ) : chartData.every(d => !d.present && !d.absent && !d.catchup) ? (
                  <p className="cdb-chart-empty">
                    {tr("No attendance yet — mark it in the")} <Link to="/coach/attendance" className="ui-link">{tr("Attendance")}</Link> {tr("tab.")}
                  </p>
                ) : (
                  <Bar data={buildChartData(chartData)} options={buildChartOptions(chartData, chartDays)} />
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ── Students ── */}
        <section className="cdb-card cdb-rise" data-i="2">
          <div className="cdb-head">
            <div className="cdb-head-text">
              <h2 className="cdb-h2"><span className="cdb-h-icon" aria-hidden="true">👥</span>{tr("Your students")}</h2>
              <p className="cdb-hint">{tr("Enroll a student in attendance — the student will receive your assignments.")}</p>
            </div>
            <button
              type="button"
              className="cdb-btn-main"
              data-tour="add-student"
              onClick={() => setShowAdd(true)}
              disabled={remaining <= 0}
              title={remaining <= 0 ? tr('Upgrade your plan to add more students') : ''}
            >
              {tr("＋ Add student")}
            </button>
          </div>

          {addNotice && (
            <div className="ui-alert ui-alert-info cdb-notice" role="status">
              <span>🎓 {addNotice}</span>
              <button type="button" className="cdb-notice-x" onClick={() => setAddNotice('')} aria-label={tr("Close")}>✕</button>
            </div>
          )}

          {/* Requests STUDENTS sent — above the outgoing list, because these need
              an action from the coach. */}
          {incoming.length > 0 && (
            <div className="cdb-group">
              <p className="cdb-group-title" data-tone="success">{tr("🙋 Student requests")} <b>{incoming.length}</b></p>
              <div className="cdb-reqs">
                {incoming.map(r => {
                  const u = r.studentId;
                  const name = u?.displayName || u?.username || r.studentName || tr('Student');
                  return (
                    <div key={r._id} className="cdb-req" data-kind="in">
                      <div className="cdb-req-head">
                        <span className="cdb-req-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                        <div className="cdb-req-who">
                          <div className="cdb-req-name">{name}</div>
                          <div className="cdb-req-sub">{tr("asked to join your students")}</div>
                        </div>
                      </div>
                      {/* What the student wrote, BEFORE the buttons: accepting a
                          stranger with no idea who they are is what this prevents. */}
                      {r.requestNote && <blockquote className="cdb-req-note">“{r.requestNote}”</blockquote>}
                      <div className="cdb-req-actions">
                        {u?._id && (
                          <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => messageApplicant(u._id, name)}>{tr("💬 Message")}</button>
                        )}
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => answerIncoming(r._id, 'approve')}>{tr("Accept")}</button>
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => answerIncoming(r._id, 'decline')}>{tr("Decline")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sent, waiting for the student to approve. These reserve a slot. */}
          {pending.length > 0 && (
            <div className="cdb-group">
              <p className="cdb-group-title">{tr("⏳ Pending requests")} <b>{pending.length}</b></p>
              <div className="cdb-reqs">
                {pending.map(p => {
                  const u = p.studentId;
                  const name = u?.displayName || u?.username || p.studentName || tr('Student');
                  return (
                    <div key={p._id} className="cdb-req" data-kind="out">
                      <div className="cdb-req-head">
                        <span className="cdb-req-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                        <div className="cdb-req-who">
                          <div className="cdb-req-name">{name}</div>
                          <div className="cdb-req-sub">{tr("Waiting for approval…")}</div>
                        </div>
                      </div>
                      <div className="cdb-req-actions">
                        <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => cancelPending(p._id)}>{tr("Cancel request")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {students.length === 0 && (
            <div className="ui-empty cdb-empty">
              <span className="ui-empty-icon" aria-hidden="true">🎓</span>
              <p className="ui-empty-title">{tr("No students yet")}</p>
              <p className="ui-text-small">{tr("Click")} <strong>{tr("Add student")}</strong> {tr("to invite your first one.")}</p>
            </div>
          )}

          {/* Search + batch filter, once the roster is big enough to scroll. */}
          {students.length >= 8 && (
            <div className="cdb-tools">
              <input
                className="ui-input cdb-search"
                type="search"
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                placeholder={tr("Search students by name or username…")}
                aria-label={tr("Search students")}
              />
              {batches.length > 0 && (
                <select
                  className="ui-select cdb-batch"
                  value={batchFilter}
                  onChange={e => setBatchFilter(e.target.value)}
                  aria-label={tr("Filter by batch")}
                >
                  <option value="">{tr("All batches")}</option>
                  {batches.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              )}
              <span className="cdb-count">
                {visibleStudents.length === students.length
                  ? tr("{length} students", { length: students.length })
                  : tr("{length} of {v1} students", { length: visibleStudents.length, v1: students.length })}
              </span>
              {(q || batchFilter) && (
                <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => { setStudentSearch(''); setBatchFilter(''); }}>
                  {tr("Clear")}
                </button>
              )}
            </div>
          )}

          {/* A search that matches nobody must say so. */}
          {students.length > 0 && visibleStudents.length === 0 && (
            <p className="cdb-nomatch">{tr("No students match “")}{studentSearch || batchFilter}”.</p>
          )}

          {visibleStudents.length > 0 && (
            <div className="cdb-table-wrap">
              <table className="cdb-table">
                <thead>
                  <tr>
                    <th className="cdb-col-player">{tr("Student")}</th>
                    <th className="cdb-col-num">{tr("Puzzle")}</th>
                    <th className="cdb-col-num">{tr("Bullet")}</th>
                    <th className="cdb-col-num">{tr("Blitz")}</th>
                    <th className="cdb-col-num">{tr("Rapid")}</th>
                    <th className="cdb-col-actions">{tr("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStudents.map(s => {
                    const u = s.studentId;
                    const name = s.studentName || u?.displayName || u?.username || tr('Unnamed');
                    const r = s.ratings || {};
                    // Public profile is keyed by displayName; fall back to username.
                    const profileKey = u?.displayName || u?.username;
                    return (
                      <tr key={s._id}>
                        <td className="cdb-col-player">
                          <div className="cdb-player">
                            <div className="cdb-player-avatar">
                              {u?.profilePhotoUrl
                                ? <img src={u.profilePhotoUrl} alt={name} />
                                : <span>{name.charAt(0).toUpperCase()}</span>}
                            </div>
                            <div className="cdb-player-meta">
                              <div className="cdb-player-name">{name}</div>
                              <div className="cdb-player-sub">
                                {u?.username && <>@{u.username}</>}
                                {s.groupTag && <span className="cdb-tag">{s.groupTag}</span>}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="cdb-col-num" data-label={tr("Puzzle")}>{u?.liveRating ?? '—'}</td>
                        <td className="cdb-col-num" data-label={tr("Bullet")}>{r.bullet ?? '—'}</td>
                        <td className="cdb-col-num" data-label={tr("Blitz")}>{r.blitz ?? '—'}</td>
                        <td className="cdb-col-num" data-label={tr("Rapid")}>{r.rapid ?? '—'}</td>
                        <td className="cdb-col-actions">
                          <div className="cdb-row-btns">
                            {profileKey ? (
                              <Link
                                to={`/player/${encodeURIComponent(profileKey)}`}
                                className="ui-btn ui-btn-sm ui-btn-ghost"
                                target="_blank"
                                rel="noopener noreferrer"
                                title={tr("Open student's public profile")}
                              >{tr("Profile")}</Link>
                            ) : (
                              <span className="ui-btn ui-btn-sm ui-btn-ghost cdb-btn-off" title={tr("No linked account yet")}>{tr("Profile")}</span>
                            )}
                            <Link
                              to={`/coach/students/${s._id}`}
                              className="ui-btn ui-btn-sm ui-btn-secondary"
                              target="_blank"
                              rel="noopener noreferrer"
                              title={tr("View this student's progress")}
                            >{tr("Progress")}</Link>
                            <button
                              type="button"
                              className="ui-btn ui-btn-sm ui-btn-danger"
                              onClick={() => removeStudent(s._id)}
                              title={tr("Remove from roster")}
                            >{tr("Delete")}</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ── Recent assignments ── */}
        {summary?.recentAssignments?.length > 0 && (
          <section className="cdb-card cdb-rise" data-i="3">
            <div className="cdb-head">
              <h2 className="cdb-h2"><span className="cdb-h-icon" aria-hidden="true">📝</span>{tr("Recent assignments")}</h2>
              <Link to="/coach/assignments" className="ui-btn ui-btn-sm ui-btn-secondary">{tr("See all")}</Link>
            </div>
            <div className="cdb-assigns">
              {summary.recentAssignments.map((a, i) => (
                <div key={a._id} className="cdb-assign" data-i={Math.min(i, 5)}>
                  <span className="cdb-assign-icon" aria-hidden="true">{assignmentIcon(a.assignmentType)}</span>
                  <div className="cdb-assign-main">
                    <div className="cdb-assign-title">{a.title}</div>
                    <div className="cdb-assign-meta">
                      {a.assignmentType.replace(/_/g, ' ')} · {a.studentIds.length} {tr("student")}{a.studentIds.length === 1 ? '' : 's'}
                      {a.targetCount ? tr(" · {targetCount} puzzles", { targetCount: a.targetCount }) : ''}
                    </div>
                  </div>
                  <div className="cdb-assign-date" title={new Date(a.createdAt).toLocaleString()}>
                    {relativeDay(a.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Floating message button (opens coach chat popup). */}
      <CoachChatFab />

      {/* ── Add student modal ── */}
      {showAdd && (
        <div className="cdb-overlay" onClick={() => setShowAdd(false)}>
          <div className="cdb-modal" role="dialog" aria-modal="true" aria-labelledby="cdb-add-title" onClick={e => e.stopPropagation()}>
            <h2 id="cdb-add-title" className="cdb-modal-title">{tr("Add a student")}</h2>
            <p className="cdb-modal-sub">
              {tr("If your student already has a chess account here, enter their username — they will be linked instantly and their progress will sync.")}
            </p>
            <form className="ui-form" onSubmit={addStudent}>
              {/* Username only: the server links a student ONLY by their
                  ChessNexus username. Batch and notes are set on the student's page. */}
              <label className="ui-field">
                <span className="ui-label">{tr("Student's username")}</span>
                <input
                  type="text"
                  className="ui-input"
                  value={addForm.studentUsername}
                  onChange={e => setAddForm({ ...addForm, studentUsername: e.target.value })}
                  placeholder={tr("e.g. magnus_2018")}
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                />
                <span className="ui-hint cdb-warn">
                  {tr("Type it exactly as it is on the student's account, including capital letters. Even a small mistake and the student won't be found.")}
                </span>
              </label>

              {addError && (
                <div className="ui-alert ui-alert-error" role="alert">
                  <span>
                    {addError}
                    {addErrorUpgrade && <> <Link to="/coach/subscription" className="ui-link">{tr("View plans →")}</Link></>}
                  </span>
                </div>
              )}

              <div className="cdb-modal-actions">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setShowAdd(false)} disabled={adding}>
                  {tr("Cancel")}
                </button>
                <button type="submit" className="cdb-btn-main" disabled={adding}>
                  {adding ? tr('Adding…') : tr('Add student')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time "you're a verified coach" welcome popup */}
      {showVerifiedPopup && (
        <div className="cdb-overlay" onClick={dismissVerifiedPopup}>
          <div className="cdb-modal cdb-modal-center" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <div className="cdb-verified-icon" aria-hidden="true">🎓</div>
            <h2 className="cdb-modal-title">{tr("You're a verified coach!")}</h2>
            <p className="cdb-modal-sub">
              {tr("The Nexus team has verified your account — welcome aboard. You now carry the")}
              <strong> {tr("🎓 Verified Coach")}</strong> {tr("badge.")}
            </p>
            <p className="cdb-modal-note">
              {tr("ChessNexus is")} <strong>{tr("free for coaches")}</strong>{tr(". To keep it fair for everyone, please make sure you use")}{' '}
              <strong>{tr("only one coach account")}</strong>{tr(". Duplicate coach accounts may be removed.")}
            </p>
            <button type="button" className="cdb-btn-main" onClick={dismissVerifiedPopup}>
              {tr("Got it — let's coach ♞")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
