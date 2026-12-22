import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import CoachChatFab, { openCoachChat } from '../../components/coach/CoachChatFab';
import CoachNotificationBell from '../../components/coach/CoachNotificationBell';
import CoachHelpMenu from '../../components/coach/CoachHelpMenu';
import ExpiryReminder from '../../components/ExpiryReminder';
import './CoachDashboard.css';
import './CoachOnboarding.css'; // shared button styles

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
  if (/game|review|blunder/.test(type)) return '♟';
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

// ── Pure helpers for chart config ─────────────────────────────────────
function buildChartData(data) {
  const labels = data.map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  });
  const hasStudy = data.some(d => d.studyMins > 0);
  const datasets = [
    {
      type: 'bar', label: tr('✓ Present'),
      data: data.map(d => d.present),
      backgroundColor: 'rgba(16,185,129,0.78)', borderWidth: 0,
      stack: 'att', yAxisID: 'y', order: 2
    },
    {
      type: 'bar', label: tr('↺ Catch-up'),
      data: data.map(d => d.catchup),
      backgroundColor: 'rgba(245,158,11,0.75)', borderWidth: 0,
      stack: 'att', yAxisID: 'y', order: 2
    },
    {
      type: 'bar', label: tr('✗ Absent'),
      data: data.map(d => d.absent),
      backgroundColor: 'rgba(248,113,113,0.45)', borderWidth: 0,
      stack: 'att', yAxisID: 'y', order: 2
    }
  ];
  if (hasStudy) {
    datasets.push({
      type: 'line', label: tr('Study (min)'),
      data: data.map(d => d.studyMins),
      borderColor: '#06b6d4', backgroundColor: 'rgba(6,182,212,0.07)',
      yAxisID: 'y2', tension: 0.4, fill: true,
      pointRadius: data.length <= 7 ? 4 : 2, pointHoverRadius: 5, order: 1
    });
  }
  return { labels, datasets };
}

function buildChartOptions(data, days) {
  const hasStudy = data.some(d => d.studyMins > 0);
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: 'rgba(226,232,240,0.65)', font: { size: 11 }, boxWidth: 12 } },
      tooltip: {
        backgroundColor: 'rgba(12,12,20,0.95)', titleColor: '#f1f5f9',
        bodyColor: 'rgba(226,232,240,0.8)', borderColor: 'rgba(255,255,255,0.08)', borderWidth: 1
      }
    },
    scales: {
      x: {
        stacked: true,
        grid: { color: 'rgba(255,255,255,0.04)' },
        ticks: { color: 'rgba(226,232,240,0.45)', font: { size: 10 }, maxTicksLimit: days <= 7 ? 7 : 10 }
      },
      y: {
        stacked: true, position: 'left',
        grid: { color: 'rgba(255,255,255,0.06)' },
        ticks: { color: 'rgba(226,232,240,0.45)', font: { size: 10 }, stepSize: 1 },
        title: { display: true, text: tr('Classes'), color: 'rgba(226,232,240,0.35)', font: { size: 10 } },
        beginAtZero: true
      },
      ...(hasStudy ? {
        y2: {
          position: 'right',
          grid: { drawOnChartArea: false },
          ticks: { color: 'rgba(6,182,212,0.6)', font: { size: 10 } },
          title: { display: true, text: tr('Study min'), color: 'rgba(6,182,212,0.4)', font: { size: 10 } },
          beginAtZero: true
        }
      } : {})
    }
  };
}

// ── Engagement chart: distinct students/day per category ──────────────
function buildEngagementData(data) {
  const labels = data.map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  });
  const cat = (label, key, color) => ({
    type: 'bar', label, data: data.map(d => d[key] || 0),
    backgroundColor: color, borderWidth: 0, stack: 'eng', order: 2,
  });
  return {
    labels,
    datasets: [
      cat('🧩 Puzzles', 'puzzles', 'rgba(6,182,212,0.8)'),
      cat('♟ Games', 'games', 'rgba(139,92,246,0.8)'),
      cat('📚 Studies', 'studies', 'rgba(16,185,129,0.8)'),
      cat('📝 Assignments', 'assignments', 'rgba(245,158,11,0.8)'),
    ],
  };
}

function buildEngagementOptions(data, days) {
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: 'rgba(226,232,240,0.65)', font: { size: 11 }, boxWidth: 12 } },
      tooltip: {
        backgroundColor: 'rgba(12,12,20,0.95)', titleColor: '#f1f5f9',
        bodyColor: 'rgba(226,232,240,0.8)', borderColor: 'rgba(255,255,255,0.08)', borderWidth: 1
      }
    },
    scales: {
      x: { stacked: true, grid: { color: 'rgba(255,255,255,0.04)' },
        ticks: { color: 'rgba(226,232,240,0.45)', font: { size: 10 }, maxTicksLimit: days <= 7 ? 7 : 10 } },
      y: { stacked: true, grid: { color: 'rgba(255,255,255,0.06)' },
        ticks: { color: 'rgba(226,232,240,0.45)', font: { size: 10 }, stepSize: 1 },
        title: { display: true, text: tr('Students'), color: 'rgba(226,232,240,0.35)', font: { size: 10 } },
        beginAtZero: true }
    }
  };
}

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
  const [addForm, setAddForm] = useState({ studentUsername: '', studentName: '', studentEmail: '', groupTag: '', notes: '' });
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
    if (!addForm.studentUsername && !addForm.studentName) {
      setAddError(tr('Enter the student\'s username (preferred) or their name.'));
      return;
    }
    setAdding(true);
    try {
      const res = await api.post('/api/coach/students', addForm);
      setShowAdd(false);
      setAddForm({ studentUsername: '', studentName: '', studentEmail: '', groupTag: '', notes: '' });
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
    return <div className="coach-loading">{tr("Loading your coach dashboard…")}</div>;
  }

  if (error) {
    return <div className="coach-error">⚠️ {error}</div>;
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

  return (
    <div className="coach-dash">
      {showRenewal && (
        <ExpiryReminder
          daysRemaining={cs.daysRemaining}
          what={cs.reason === 'exit_trial' ? 'academy trial' : 'coach plan'}
          to="/coach/subscription"
          ctaLabel={cs.reason === 'exit_trial' ? 'Set up your plan' : 'Renew now'}
        />
      )}
      {/* Live update notice — appears without a reload, fades after 4s. */}
      {toast && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 100,
          background: 'rgba(6,182,212,0.15)', border: '1px solid rgba(6,182,212,0.4)',
          color: '#67e8f9', borderRadius: 'var(--radius-md)', padding: '11px 16px',
          fontSize: 14, fontWeight: 600, backdropFilter: 'blur(10px)',
          boxShadow: '0 12px 30px rgba(0,0,0,0.4)', maxWidth: '90vw',
        }}>
          {toast}
        </div>
      )}
      <div className="coach-dash-header">
        <div className="cd-hero-id">
          <div className="cd-hero-avatar" aria-hidden="true">
            {(summary?.coachProfile?.coachName || 'C').charAt(0).toUpperCase()}
          </div>
          <div>
            <h1>
              {tr("Welcome Coach,")} {summary?.coachProfile?.coachName || tr('Coach')} 👋
              {summary?.coachProfile?.verified && (
                <span className="coach-verified-badge" title={tr("Verified by the Nexus team")}>{tr("🎓 Verified Coach")}</span>
              )}
            </h1>
            <p className="coach-dash-sub">
              {summary?.coachProfile?.coachType === 'academy'
                ? summary?.coachProfile?.academyName
                : tr("Individual coach · {v0}", { v0: summary?.coachProfile?.coachCountry || '' })}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <CoachNotificationBell />
          {/* Help sits NEXT TO Profile because that is where a coach looks when
              something is wrong. Report a bug, ask for a feature, or book a call
              — all three already existed, just nowhere a coach would find them
              mid-lesson. */}
          <CoachHelpMenu />
          <Link to="/coach/profile" className="btn-ghost">{tr("👤 Profile")}</Link>
        </div>
      </div>

      {/* ── Stat cards ──────────────────────── */}
      <div className="coach-stat-row">
        <div className="coach-stat-card cd-stat cd-stat--cyan">
          <span className="cd-stat-icon" aria-hidden="true">👥</span>
          <div className="stat-label">{tr("Students")}</div>
          <div className="stat-value">{count} <span className="stat-cap">/ {max}</span></div>
          <div className="stat-bar"><div style={{ width: `${Math.min(100, (count / max) * 100)}%` }} /></div>
          <div className="stat-foot">{remaining} {tr("slots remaining")}</div>
        </div>
        <div className="coach-stat-card cd-stat cd-stat--amber">
          <span className="cd-stat-icon" aria-hidden="true">📝</span>
          <div className="stat-label">{tr("Active assignments")}</div>
          <div className="stat-value">{summary?.assignmentsCount || 0}</div>
          <Link to="/coach/assignments" className="stat-link">{tr("View all →")}</Link>
        </div>
        <div className="coach-stat-card cd-stat cd-stat--violet">
          <span className="cd-stat-icon" aria-hidden="true">🎯</span>
          <div className="stat-label">{tr("Activities")}</div>
          <div className="stat-value">{summary?.activitiesCount || 0}</div>
          <Link to="/coach/activities" className="stat-link">{tr("View all →")}</Link>
        </div>
        <div className="coach-stat-card cd-stat cd-stat--green">
          <span className="cd-stat-icon" aria-hidden="true">⚡</span>
          <div className="stat-label">{tr("Active students")}</div>
          <div className="stat-value">
            {summary?.activeStudents || 0} <span className="stat-cap">/ {count}</span>
          </div>
          <div className="stat-foot">{tr("active in the last 7 days")}</div>
        </div>
      </div>

      {/* ── Class overview: two charts side by side ─────────────── */}
      <div className="coach-section">
        <div className="coach-section-head">
          <h2><span className="cd-h-icon" aria-hidden="true">📊</span>{tr("Class overview")}</h2>
          <div className="cd-seg" role="group" aria-label={tr("Chart range")}>
            {[7, 30, 90].map(d => (
              <button
                key={d}
                className={`cd-seg-btn ${chartDays === d ? 'active' : ''}`}
                aria-pressed={chartDays === d}
                onClick={() => setChartDays(d)}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="coach-charts-grid">
          {/* Engagement: how many students did each activity */}
          <div className="coach-chart-panel">
            <div className="coach-chart-title">{tr("🔥 Student engagement")} <span>{tr("· students active per day")}</span></div>
            <div className="coach-chart-wrap">
              {chartLoading ? (
                <p className="coach-chart-placeholder">{tr("Loading…")}</p>
              ) : engData.every(d => !d.puzzles && !d.games && !d.studies && !d.assignments) ? (
                <p className="coach-chart-placeholder">
                  {tr("No student activity yet — puzzles, games, studies and completed assignments will show here.")}
                </p>
              ) : (
                <Bar data={buildEngagementData(engData)} options={buildEngagementOptions(engData, chartDays)} />
              )}
            </div>
          </div>

          {/* Attendance: present / catch-up / absent */}
          <div className="coach-chart-panel">
            <div className="coach-chart-title">{tr("📋 Attendance")} <span>{tr("· present · catch-up · absent")}</span></div>
            <div className="coach-chart-wrap">
              {chartLoading ? (
                <p className="coach-chart-placeholder">{tr("Loading…")}</p>
              ) : chartData.every(d => d.present === 0 && d.absent === 0 && d.catchup === 0 && d.studyMins === 0) ? (
                <p className="coach-chart-placeholder">
                  {tr("No attendance yet — mark it in the")} <Link to="/coach/attendance">{tr("Attendance")}</Link> {tr("tab.")}
                </p>
              ) : (
                <Bar data={buildChartData(chartData)} options={buildChartOptions(chartData, chartDays)} />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Students section ─────────────────── */}
      <div className="coach-section">
        <div className="coach-section-head">
          <h2><span className="cd-h-icon" aria-hidden="true">👥</span>{tr("Your students")}</h2>
          <button
            className="btn-primary"
            data-tour="add-student"
            onClick={() => setShowAdd(true)}
            disabled={remaining <= 0}
            title={remaining <= 0 ? tr('Upgrade your plan to add more students') : ''}
          >
            {tr("＋ Add student")}
          </button>
        </div>

        <p className="coach-add-hint" style={{ fontSize: '13px', color: '#a78bfa', margin: '-4px 0 12px' }}>
          {tr("Enroll a student in attendance — the student will receive your assignments.")}
        </p>

        {addNotice && (
          <div
            className="coach-empty"
            style={{ background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.3)', color: '#c4b5fd', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>🎓 {addNotice}</span>
            <button onClick={() => setAddNotice('')} style={{ background: 'none', border: 'none', color: '#a78bfa', cursor: 'pointer', fontSize: '16px' }}>✕</button>
          </div>
        )}

        {/* Requests STUDENTS sent to this coach. Rendered above the outgoing
            list because these need an action from the coach, whereas outgoing
            ones are just waiting. */}
        {incoming.length > 0 && (
          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '4px 0 8px' }}>
              {tr("🙋 Student requests (")}{incoming.length})
            </div>
            <div className="coach-students-grid">
              {incoming.map(r => {
                const u = r.studentId;
                const name = u?.displayName || u?.username || r.studentName || tr('Student');
                return (
                  <div key={r._id} className="coach-student-card cd-req-card cd-req-card--in">
                    <div className="cd-req-head">
                      <span className="cd-req-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                      <div>
                        <div className="coach-student-name">{name}</div>
                        <div className="cd-req-sub cd-req-sub--in">{tr("asked to join your students")}</div>
                      </div>
                    </div>
                    {/* What the student wrote. Shown BEFORE the buttons on
                        purpose: accepting a stranger with no idea who they are
                        is exactly what this flow exists to prevent. */}
                    {r.requestNote && (
                      <div style={{
                        margin: '8px 0 10px', padding: '9px 11px', borderRadius: 'var(--radius-md)',
                        background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.09)',
                        fontSize: 12.5, lineHeight: 1.55, color: '#cbd5e1', whiteSpace: 'pre-wrap',
                      }}>
                        “{r.requestNote}”
                      </div>
                    )}
                    <div className="cd-req-actions">
                      {/* Message first. The coach can now open a 1:1 with a
                          PENDING applicant (see coachContactableIdSet on the
                          server), so they can ask questions before deciding
                          rather than accepting a stranger sight unseen. */}
                      {u?._id && (
                        <button className="btn-ghost" style={{ padding: '6px 14px', fontSize: 13, borderColor: 'rgba(6,182,212,0.45)', color: '#67e8f9' }}
                          onClick={() => messageApplicant(u._id, name)}>{tr("💬 Message")}</button>
                      )}
                      <button className="btn-primary" style={{ padding: '6px 14px', fontSize: 13 }}
                        onClick={() => answerIncoming(r._id, 'approve')}>{tr("Accept")}</button>
                      <button className="btn-ghost" style={{ padding: '6px 14px', fontSize: 13 }}
                        onClick={() => answerIncoming(r._id, 'decline')}>{tr("Decline")}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Pending requests — sent, waiting for the student to approve. These reserve a slot. */}
        {pending.length > 0 && (
          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#a78bfa', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '4px 0 8px' }}>
              {tr("⏳ Pending requests (")}{pending.length})
            </div>
            <div className="coach-students-grid">
              {pending.map(p => {
                const u = p.studentId;
                const name = u?.displayName || u?.username || p.studentName || tr('Student');
                return (
                  <div key={p._id} className="coach-student-card cd-req-card cd-req-card--out">
                    <div className="cd-req-head">
                      <span className="cd-req-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
                      <div>
                        <div className="coach-student-name">{name}</div>
                        <div className="cd-req-sub cd-req-sub--out">{tr("Waiting for approval…")}</div>
                      </div>
                    </div>
                    <div className="cd-req-actions">
                      <button className="btn-ghost" onClick={() => cancelPending(p._id)}>{tr("Cancel request")}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {students.length === 0 && (
          <div className="coach-empty">
            {tr("No students yet. Click")} <strong>{tr("Add student")}</strong> {tr("to invite your first one.")}
          </div>
        )}

        {/* Search + batch filter. Only worth showing once the roster is big
            enough to scroll — under 8 students you can see everyone at once. */}
        {students.length >= 8 && (
          <div className="coach-roster-tools">
            <input
              className="coach-roster-search"
              type="search"
              value={studentSearch}
              onChange={e => setStudentSearch(e.target.value)}
              placeholder={tr("Search students by name or username…")}
              aria-label={tr("Search students")}
            />
            {batches.length > 0 && (
              <select
                className="coach-roster-batch"
                value={batchFilter}
                onChange={e => setBatchFilter(e.target.value)}
                aria-label={tr("Filter by batch")}
              >
                <option value="">{tr("All batches")}</option>
                {batches.map(b => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
            <span className="coach-roster-count">
              {visibleStudents.length === students.length
                ? tr("{length} students", { length: students.length })
                : tr("{length} of {v1} students", { length: visibleStudents.length, v1: students.length })}
            </span>
            {(q || batchFilter) && (
              <button
                type="button"
                className="coach-roster-clear"
                onClick={() => { setStudentSearch(''); setBatchFilter(''); }}
              >
                {tr("Clear")}
              </button>
            )}
          </div>
        )}

        {/* A search that matches nobody must say so — an empty table reads as
            "your students vanished". */}
        {students.length > 0 && visibleStudents.length === 0 && (
          <div className="coach-empty">
            {tr("No students match “")}{studentSearch || batchFilter}”.
          </div>
        )}

        {visibleStudents.length > 0 && (
          <div className="coach-students-table-wrap">
            <table className="coach-students-table">
              <thead>
                <tr>
                  <th className="cst-player">{tr("Student")}</th>
                  <th className="cst-num">{tr("Puzzle")}</th>
                  <th className="cst-num">{tr("Bullet")}</th>
                  <th className="cst-num">{tr("Blitz")}</th>
                  <th className="cst-num">{tr("Rapid")}</th>
                  <th className="cst-actions">{tr("Actions")}</th>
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
                      <td className="cst-player">
                        <div className="cst-player-cell">
                          <div className="cst-avatar">
                            {u?.profilePhotoUrl
                              ? <img src={u.profilePhotoUrl} alt={name} />
                              : <span>{name.charAt(0).toUpperCase()}</span>}
                          </div>
                          <div className="cst-player-meta">
                            <div className="cst-name">{name}</div>
                            <div className="cst-sub">
                              {u?.username && <>@{u.username}</>}
                              {s.groupTag && <span className="cst-tag">{s.groupTag}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="cst-num">{u?.liveRating ?? '—'}</td>
                      <td className="cst-num">{r.bullet ?? '—'}</td>
                      <td className="cst-num">{r.blitz ?? '—'}</td>
                      <td className="cst-num">{r.rapid ?? '—'}</td>
                      <td className="cst-actions">
                        <div className="cst-btns">
                          {profileKey ? (
                            <Link
                              to={`/player/${encodeURIComponent(profileKey)}`}
                              className="cst-btn cst-btn-profile"
                              title={tr("Open student's public profile")}
                            >{tr("Profile")}</Link>
                          ) : (
                            <span className="cst-btn cst-btn-disabled" title={tr("No linked account yet")}>{tr("Profile")}</span>
                          )}
                          <Link
                            to={`/coach/students/${s._id}`}
                            className="cst-btn cst-btn-progress"
                            title={tr("View this student's progress")}
                          >{tr("Progress")}</Link>
                          <button
                            className="cst-btn cst-btn-delete"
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
      </div>

      {/* ── Recent assignments ──────────────── */}
      {summary?.recentAssignments?.length > 0 && (
        <div className="coach-section">
          <div className="coach-section-head">
            <h2><span className="cd-h-icon" aria-hidden="true">📝</span>{tr("Recent assignments")}</h2>
            <Link to="/coach/assignments" className="btn-ghost">{tr("See all")}</Link>
          </div>
          <div className="coach-assignment-list">
            {summary.recentAssignments.map(a => (
              <div key={a._id} className="coach-assignment-row">
                <span className="cd-assign-icon" aria-hidden="true">{assignmentIcon(a.assignmentType)}</span>
                <div className="cd-assign-main">
                  <div className="assign-title">{a.title}</div>
                  <div className="assign-meta">
                    {a.assignmentType.replace(/_/g, ' ')} · {a.studentIds.length} {tr("student")}{a.studentIds.length === 1 ? '' : 's'}
                    {a.targetCount ? tr(" · {targetCount} puzzles", { targetCount: a.targetCount }) : ''}
                  </div>
                </div>
                <div className="assign-date" title={new Date(a.createdAt).toLocaleString()}>
                  {relativeDay(a.createdAt)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Floating message button (opens coach chat popup). */}
      <CoachChatFab />

      {/* ── Add Student Modal ───────────────── */}
      {showAdd && (
        <div className="coach-modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="coach-modal" onClick={e => e.stopPropagation()}>
            <h2>{tr("Add a student")}</h2>
            <p className="modal-hint">
              {tr("If your student already has a chess account here, enter their username — they will be linked instantly and their progress will sync.")}
            </p>
            <form onSubmit={addStudent}>
              <label className="field">
                <span>{tr("Username (preferred)")}</span>
                <input
                  type="text"
                  value={addForm.studentUsername}
                  onChange={e => setAddForm({ ...addForm, studentUsername: e.target.value })}
                  placeholder={tr("e.g. magnus_2018")}
                />
              </label>
              <div className="modal-divider">{tr("— or add manually —")}</div>
              <label className="field">
                <span>{tr("Student name")}</span>
                <input
                  type="text"
                  value={addForm.studentName}
                  onChange={e => setAddForm({ ...addForm, studentName: e.target.value })}
                  placeholder={tr("Full name")}
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span>{tr("Email (optional)")}</span>
                  <input
                    type="email"
                    value={addForm.studentEmail}
                    onChange={e => setAddForm({ ...addForm, studentEmail: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{tr("Group / batch tag")}</span>
                  <input
                    type="text"
                    value={addForm.groupTag}
                    onChange={e => setAddForm({ ...addForm, groupTag: e.target.value })}
                    placeholder={tr("e.g. Sunday morning")}
                  />
                </label>
              </div>
              <label className="field">
                <span>{tr("Coach notes (private)")}</span>
                <textarea
                  rows={2}
                  value={addForm.notes}
                  onChange={e => setAddForm({ ...addForm, notes: e.target.value })}
                  placeholder={tr("Anything you want to remember about this student")}
                />
              </label>

              {addError && (
                <div className="form-error">
                  {addError}
                  {addErrorUpgrade && <> <Link to="/coach/subscription">{tr("View plans →")}</Link></>}
                </div>
              )}

              <div className="modal-actions">
                <button type="button" className="btn-ghost" onClick={() => setShowAdd(false)} disabled={adding}>
                  {tr("Cancel")}
                </button>
                <button type="submit" className="btn-primary" disabled={adding}>
                  {adding ? tr('Adding…') : tr('Add student')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time "you're a verified coach" welcome popup */}
      {showVerifiedPopup && (
        <div className="coach-modal-overlay" onClick={dismissVerifiedPopup}>
          <div className="coach-modal coach-verified-modal" onClick={e => e.stopPropagation()}>
            <div className="coach-verified-modal-icon">🎓</div>
            <h2>{tr("You're a verified coach!")}</h2>
            <p>
              {tr("The Nexus team has verified your account — welcome aboard. You now carry the")}
              <strong> {tr("🎓 Verified Coach")}</strong> {tr("badge.")}
            </p>
            <p className="coach-verified-modal-note">
              ChessNexus is <strong>{tr("free for coaches")}</strong>. To keep it fair for everyone,
              {tr("please make sure you use")} <strong>{tr("only one coach account")}</strong>{tr(". Duplicate")}
              coach accounts may be removed.
            </p>
            <button className="btn-primary" onClick={dismissVerifiedPopup}>
              {tr("Got it — let's coach ♟️")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
