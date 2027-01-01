import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../api';
import socket from '../socket';
import StudentAssignments from '../components/StudentAssignments';
import StudentCourses from '../components/StudentCourses';
import CoachChat from '../components/coach/CoachChat';
import ClassLeaderboard from '../components/coach/ClassLeaderboard';
import AskCoachPanel from '../components/AskCoachPanel';
import { DAY_NAMES, DAY_FULL, localTimeLabel, localDow, soonestClass, classesOnLocalDate } from '../utils/istSchedule';
import './MyCoachPortal.css';
import { t as tr } from '../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../utils/topicTitles';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function curSym(c) { return c === 'USD' ? '$' : c === 'EUR' ? '€' : '₹'; }


// Single source of truth for the page's sections. The desktop tab strip and the
// mobile ☰ menu both render from this, so a tab can never exist in one and be
// missing from the other.
const MCP_TABS = [
  { id: 'overview',    icon: '📊', text: tr('Overview') },
  { id: 'assignments', icon: '📋', text: tr('Assignments') },
  { id: 'activities',  icon: '🎯', text: tr('Activities') },
  { id: 'messages',    icon: '💬', text: tr('Messages') },
  { id: 'schedule',    icon: '📅', text: tr('Schedule') },
  { id: 'courses',     icon: '📚', text: tr('Syllabus') },
  { id: 'leaderboard', icon: '🏆', text: tr('Leaderboard') },
  { id: 'player',      icon: '👤', text: tr('Player') },
  { id: 'attendance',  icon: '📝', text: tr('Attendance') },
  { id: 'payments',    icon: '💰', text: tr('Payments') },
];

export default function MyCoachPortal() {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  // `?tab=messages` opens a tab directly (e.g. after "Ask my coach" on a game).
  const [tab, setTab] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return MCP_TABS.some(x => x.id === t) ? t : 'overview';
  });
  // Mobile tab menu (the ☰ beside the page title). The app rail's generic
  // burger is suppressed on this route — see StudyPuzzleSidebar's
  // hideMobileBurger — so this is the only ☰ on the page.
  const [tabMenuOpen, setTabMenuOpen] = useState(false);
  const [coaches, setCoaches] = useState([]);
  const [attendance, setAttendance] = useState({ records: [], stats: null });
  const [payments, setPayments] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [classes, setClasses] = useState([]);
  const [holidays, setHolidays] = useState([]); // [{ date:tr("YYYY-MM-DD"), labels:[] }]
  const [cursor, setCursor] = useState(new Date());
  // Month shown in the Schedule tab calendar (independent of attendance cursor).
  const [schedMonth, setSchedMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  // Day whose classes/holiday are shown in the calendar popover (or null).
  const [dayDetail, setDayDetail] = useState(null); // { dateLabel, classes:[{cls,time}], holiday }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Unread coach messages — badged on the Messages tab so the student notices.
  const [msgUnread, setMsgUnread] = useState(0);
  // Coach activities (private races) + unseen count for the Activities tab badge.
  const [activities, setActivities] = useState([]);
  const [activityUnseen, setActivityUnseen] = useState(0);
  // Which coach's class the Leaderboard tab is showing (only matters when the
  // student has more than one coach). Defaults to the first once they load.
  const [lbCoachId, setLbCoachId] = useState(null);

  // Class Payment request form (targets the student's coach via the link).
  const [payForm, setPayForm] = useState({ paidDate: '', fromDate: '', untilDate: '', amount: '' });
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payNotice, setPayNotice] = useState('');
  const [payError, setPayError] = useState('');

  const submitFees = async (coach) => {
    setPayError(''); setPayNotice('');
    if (!payForm.amount || Number(payForm.amount) <= 0) { setPayError(tr('Enter the amount you paid.')); return; }
    setPaySubmitting(true);
    try {
      await api.post('/api/coach-attendance/requests', {
        coachId: coach.coachId,
        amount: Number(payForm.amount),
        currency: coach.currency || 'INR',
        forMonth: payForm.fromDate ? new Date(payForm.fromDate).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '',
        paidDate: payForm.paidDate || undefined,
        fromDate: payForm.fromDate || undefined,
        untilDate: payForm.untilDate || undefined,
      });
      setPayNotice(tr("Sent to {coachName}. Your coach will review it.", { coachName: coach.coachName }));
      setPayForm({ paidDate: '', fromDate: '', untilDate: '', amount: '' });
    } catch (e) {
      setPayError(e.response?.data?.error || 'Could not submit your fees. Try again.');
    } finally {
      setPaySubmitting(false);
    }
  };

  // Core loader, extracted so the socket handler below can re-run it.
  //
  // `quiet` re-fetches WITHOUT touching the loading flag: a live refresh must
  // not flash the whole page back to "Loading…" while the student is reading
  // it. The screen simply updates in place.
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);

  const loadCore = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const [coachesRes, paymentsRes, assignmentsRes, scheduleRes] = await Promise.all([
        api.get('/api/coach-attendance/my/coaches'),
        api.get('/api/coach-attendance/my/payments'),
        api.get('/api/coach/my-assignments'),
        api.get('/api/coach-schedule/my').catch(() => ({ data: { classes: [], holidays: [] } })),
      ]);
      if (!aliveRef.current) return;
      const myCoaches = (coachesRes.data || []).filter(c => !c.isAdmin);
      setCoaches(myCoaches);
      setLbCoachId(prev => prev || myCoaches[0]?.coachId || null);
      setPayments(paymentsRes.data?.payments || []);
      setAssignments(assignmentsRes.data?.assignments || []);
      setClasses(scheduleRes.data?.classes || []);
      setHolidays(scheduleRes.data?.holidays || []);
      setError(null);
    } catch {
      // A failed BACKGROUND refresh keeps the data already on screen — showing
      // an error banner over content that is still perfectly usable would be
      // worse than silently trying again on the next event.
      if (aliveRef.current && !quiet) setError(tr('Could not load your coach records.'));
    } finally {
      if (aliveRef.current && !quiet) setLoading(false);
    }
  }, []);

  // Initial load: coaches + payments (don't depend on month).
  // Note on the ADMIN coach: loadCore filters it out, because admin-added
  // students manage their classes (attendance/fees/assignments) in the Student
  // Portal, not here. My Coach is only for PRIVATE coaches.
  useEffect(() => { loadCore(); }, [loadCore]);

  // Poll unread coach-message count for the Messages tab badge.
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await api.get('/api/chat/coach/unread-count');
        if (alive) setMsgUnread(res.data?.count || 0);
      } catch { /* ignore */ }
    };
    load();
    const id = setInterval(load, 30000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // The student's academy, if any — read off the activities already fetched
  // rather than with a second request. A student belongs to at most one academy
  // (their coach's), so the first academy-tagged activity identifies it.
  const studentAcademy = activities.find(a => a.academy)?.academy || null;

  // Poll coach activities (private races) for the Activities tab + its badge.
  const loadActivities = async () => {
    try {
      const res = await api.get('/api/coach-arena/my');
      setActivities(res.data?.activities || []);
      setActivityUnseen(res.data?.unseen || 0);
    } catch { /* ignore */ }
  };
  useEffect(() => {
    let alive = true;
    const run = async () => { if (alive) await loadActivities(); };
    run();
    const id = setInterval(run, 30000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // ── Live updates from the coach ────────────────────────────────────────────
  // The server emits `student:update` when a coach changes something this
  // student can see. We refetch quietly, so the page is simply CURRENT — no
  // toast, no badge, nothing announcing itself. From the student's side there
  // was never an "update": the schedule just says what it says.
  //
  // This replaces waiting on the 30s polls below (which stay as a safety net
  // for a dropped socket). The payload carries no content — it only says which
  // area changed, and the refetch goes through the normal authorized GETs.
  useEffect(() => {
    const onUpdate = (payload = {}) => {
      switch (payload.kind) {
        case 'activity':
          loadActivities();
          break;
        case 'assignment':
        case 'schedule':
        case 'classroom':
          // All three live in the core payload (assignments + schedule + the
          // coach list that carries the classroom link).
          loadCore({ quiet: true });
          break;
        case 'syllabus':
          // StudentCourses fetches its own list; it listens for this itself.
          break;
        default:
          break; // unknown kind — ignore rather than refetch everything
      }
    };
    socket.on('student:update', onUpdate);
    return () => { socket.off('student:update', onUpdate); };
  }, [loadCore]);

  // Opening the Messages tab marks threads read → clear the badge.
  useEffect(() => {
    if (tab === 'messages') setMsgUnread(0);
  }, [tab]);

  // Opening the Activities tab marks them seen → clear the badge.
  useEffect(() => {
    if (tab === 'activities' && activityUnseen > 0) {
      api.post('/api/coach-arena/my/seen').then(() => setActivityUnseen(0)).catch(() => {});
    }
  }, [tab]); // eslint-disable-line

  // Close the calendar day popover on tab or month change, and on Escape.
  useEffect(() => { setDayDetail(null); }, [tab, schedMonth]);
  useEffect(() => {
    if (!dayDetail) return;
    const onKey = (e) => { if (e.key === 'Escape') setDayDetail(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dayDetail]);

  // Attendance reloads whenever the month cursor changes
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const year = cursor.getFullYear();
        const month = cursor.getMonth() + 1;
        const res = await api.get(`/api/coach-attendance/my/attendance?year=${year}&month=${month}`);
        if (alive) setAttendance({ records: res.data?.records || [], stats: res.data?.stats || null });
      } catch {
        if (alive) setAttendance({ records: [], stats: null });
      }
    })();
    return () => { alive = false; };
  }, [cursor]);

  const shiftMonth = (d) => {
    const n = new Date(cursor);
    n.setMonth(n.getMonth() + d);
    setCursor(n);
  };

  const fmtDate = (s) => new Date(s).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: 'numeric',
  });

  // Day + month only: the year is redundant here because the month navigator
  // directly above this table already reads "August 2026".
  const fmtDayMonth = (s) => new Date(s).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata', month: 'short', day: 'numeric',
  });

  // When the coach actually recorded this entry — mirrors the coach's own
  // "Marked entries" table. `updatedAt` wins so an edited status shows the edit
  // time. Records predate `slot`/timestamps in a few cases, hence the guards.
  const fmtEntryTime = (r) => {
    // joinedAt (the real "walked into class" moment) wins when the record came
    // from a live class; otherwise fall back to when the coach marked it.
    const t = r.joinedAt || r.updatedAt || r.createdAt;
    if (!t) return '—';
    const d = new Date(t);
    const time = d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit',
    });
    // Same day as the class? Show the TIME only — repeating "30 Aug" beside a
    // Date column already reading "30 Aug" looks like a duplicated cell. The
    // date is added back only when the coach marked it on a DIFFERENT day,
    // which is the case actually worth seeing (a late or edited entry).
    const dayOf = (x) => new Date(x).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: 'numeric',
    });
    if (r.date && dayOf(r.date) === dayOf(t)) return time;
    return `${d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    })}, ${time}`;
  };

  // Soonest upcoming class, skipping any that land on a holiday date.
  const holidaySet = new Set(holidays.map(h => h.date));
  const nextClass = () => {
    const pad = (n) => String(n).padStart(2, '0');
    let from = Date.now();
    // Advance past holiday-day matches (bounded to avoid an infinite loop).
    for (let guard = 0; guard < 60; guard++) {
      const s = soonestClass(classes, from);
      if (!s) return null;
      const iso = `${s.when.getFullYear()}-${pad(s.when.getMonth() + 1)}-${pad(s.when.getDate())}`;
      if (!holidaySet.has(iso)) return s;
      // Advance past this occurrence AND the 60s "happening now" tolerance in
      // nextOccurrence, else we'd re-match the same instant and loop.
      from = s.when.getTime() + 2 * 60000; // skip this occurrence, look further
    }
    return null;
  };

  const statusClass = (st) =>
    st === 'Present' ? 'mcp-badge mcp-present'
    : st === 'Absent' ? 'mcp-badge mcp-absent'
    : 'mcp-badge mcp-catchup';

  // ── No coach linked ──
  if (!loading && coaches.length === 0) {
    return (
      <div className="mcp-page">
        <div className="mcp-empty">
          <div className="mcp-empty-icon">🎓</div>
          <h2 className="mcp-empty-title">{tr("No coach linked yet")}</h2>
          <p className="mcp-empty-desc">
            {tr("When your coach adds you and marks your attendance, it will appear here.")}
          </p>
          {/* Until now this was a dead end: it named the outcome but gave the
              student no way to reach it. They can now ask their coach directly. */}
          <AskCoachPanel />
          <Link to="/dashboard" className="mcp-empty-btn">{tr("← Back to Dashboard")}</Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mcp-page">
        <div className="mcp-loading">{tr("Loading your coach records…")}</div>
      </div>
    );
  }

  return (
    <div className="mcp-page">
      <div className="mcp-bg" />

      {/* The app menu is UserLayout's standard floating ☰ (top-left), the same
          one the dashboard uses — on mobile this page drops the slim rail so it
          gets that sidebar. The page's own tab menu (Overview / Schedule / …)
          is the separate ☰ below. */}
      <div className="mcp-header">
        {/* The student's academy crest, faded so it reads as a watermark rather
            than competing with the page title. Taken from the activities already
            loaded — no extra request just to show a logo. */}
        {studentAcademy?.logoUrl && (
          <img
            src={resolveApiAssetUrl(studentAcademy.logoUrl)}
            alt={studentAcademy.name || tr('Academy')}
            title={studentAcademy.name || tr('Academy')}
            className="mcp-academy-logo"
          />
        )}
        <div className="mcp-header-text">
          <h1 className="mcp-title">{tr("🎓 My Coach")}</h1>
          <p className="mcp-subtitle">Attendance & payments recorded by your coach</p>
        </div>
        {/* The desktop sidebar is hidden on this page, so this is the student's
            way back. On mobile the ☰ Menu button below still opens the full
            site nav, which is why this is desktop-only. */}
        <button
          type="button"
          className="mcp-back-btn"
          onClick={() => navigate('/dashboard')}
        >
          {tr("← Back to dashboard")}
        </button>
      </div>

      {error && <div className="mcp-error">{error}</div>}

      {/* ── MOBILE: ☰ tab menu ──────────────────────────────────────────
          Replaces the app rail's generic burger on this page. It lists every
          tab below, so the nine-tab strip does not have to be scrolled
          sideways on a phone. Hidden on desktop, where the strip fits. */}
      <div className="mcp-mobilebar">
        {/* Two DIFFERENT menus, so neither is a bare ☰: the left one is the
            site nav (labelled "Menu"), the right one is this page's sections
            and shows which you are in. UserLayout's floating ☰ is suppressed on
            this route — see SELF_MENU_PATHS — so there is no third icon. */}
        <button
          type="button"
          className="mcp-appmenu-btn"
          onClick={() => window.dispatchEvent(new Event('open-app-sidebar'))}
          aria-label={tr("Open site menu")}
        >
          ☰ <span className="mcp-appmenu-text">{tr("Menu")}</span>
        </button>

        <span className="mcp-mobilebar-sep" aria-hidden="true" />

        <button
          type="button"
          className="mcp-mobilebar-burger"
          onClick={() => setTabMenuOpen(true)}
          aria-label={tr("Open coach sections")}
        >
          <span className="mcp-mobilebar-current">
            {(MCP_TABS.find(t => t.id === tab) || MCP_TABS[0]).icon}{' '}
            {(MCP_TABS.find(t => t.id === tab) || MCP_TABS[0]).text}
          </span>
          <span className="mcp-mobilebar-caret" aria-hidden="true">▾</span>
        </button>

        {(msgUnread > 0 || activityUnseen > 0) && (
          <span className="mcp-mobilebar-dot" aria-label={tr("Unread items")} />
        )}
      </div>

      {tabMenuOpen && (
        <div className="mcp-sheet-overlay" onClick={() => setTabMenuOpen(false)}>
          <div className="mcp-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={tr("Coach sections")}>
            <div className="mcp-sheet-head">
              <span className="mcp-sheet-title">{tr("My Coach")}</span>
              <button className="mcp-sheet-close" onClick={() => setTabMenuOpen(false)} aria-label={tr("Close")}>×</button>
            </div>
            <div className="mcp-sheet-grid">
              {MCP_TABS.map(t => (
                <button
                  key={t.id}
                  className={`mcp-sheet-item ${tab === t.id ? 'is-active' : ''}`}
                  onClick={() => { setTab(t.id); setTabMenuOpen(false); }}
                >
                  <span className="mcp-sheet-item-icon">{t.icon}</span>
                  <span className="mcp-sheet-item-text">{t.text}</span>
                  {t.id === 'messages' && msgUnread > 0 && (
                    <span className="mcp-tab-badge">{msgUnread > 99 ? '99+' : msgUnread}</span>
                  )}
                  {t.id === 'activities' && activityUnseen > 0 && (
                    <span className="mcp-tab-badge">{activityUnseen > 99 ? '99+' : activityUnseen}</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mcp-tabs">
        {MCP_TABS.map(t => (
          <button
            key={t.id}
            className={`mcp-tab ${tab === t.id ? 'mcp-tab-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="mcp-tab-icon">{t.icon}</span>
            <span className="mcp-tab-text">{t.text}</span>
            {t.id === 'messages' && msgUnread > 0 && (
              <span className="mcp-tab-badge">{msgUnread > 99 ? '99+' : msgUnread}</span>
            )}
            {t.id === 'activities' && activityUnseen > 0 && (
              <span className="mcp-tab-badge">{activityUnseen > 99 ? '99+' : activityUnseen}</span>
            )}
          </button>
        ))}
      </div>

      {/* ── Activities (private coach races) ── */}
      {tab === 'activities' && (
        <div className="mcp-section">
          {activities.length === 0 ? (
            <div className="mcp-empty" style={{ padding: '32px 20px' }}>
              <div className="mcp-empty-icon">🎯</div>
              <h2 className="mcp-empty-title">{tr("No activities right now")}</h2>
              <p className="mcp-empty-desc">{tr("When your coach starts a class race, it shows up here for you to join.")}</p>
            </div>
          ) : (
            <div className="mcp-class-grid">
              {activities.map(a => {
                const isTournament = a.type === 'arena_tournament';
                const live = a.status === 'active' || a.status === 'pairing_stopped';
                const joinTournament = async () => {
                  try {
                    await api.post('/api/arenatournament/join', { tournamentId: a._id });
                    navigate(`/arenatournament/live/${a._id}`);
                  } catch (err) {
                    alert(err.response?.data?.error || 'Could not join this tournament.');
                  }
                };
                const joinRace = async () => {
                  try {
                    await api.post('/api/arena/join', { roomId: a.roomId });
                    navigate(`/arena/waiting/${a.roomId}`);
                  } catch (err) {
                    alert(err.response?.data?.error || 'Could not join this race.');
                  }
                };
                return (
                  <div key={a._id} className="mcp-class-card">
                    {/* A student in an academy is on the roster of BOTH their own
                        coach's activities and the academy-wide ones. This badge
                        is how they tell them apart — without it "Friday Blitz"
                        gives no clue who is running it. */}
                    {a.academy && (
                      <div className="mcp-academy-badge" title={tr("Run by {name}", { name: a.academy.name })}>
                        {a.academy.logoUrl
                          ? <img src={resolveApiAssetUrl(a.academy.logoUrl)} alt="" />
                          : <span>🏛️</span>}
                        <span className="mcp-academy-badge-name">{a.academy.name}</span>
                      </div>
                    )}
                    <div className="mcp-class-title">{isTournament ? '🏆' : '🏁'} {a.name || (isTournament ? 'Class Tournament' : 'Class Race')}</div>
                    <div className="mcp-class-coach">{isTournament ? 'Arena Tournament' : tr("{topic} · {timeLimit} min", { topic: getTopicTitle(a.topic), timeLimit: a.timeLimit })}</div>
                    <div className="mcp-class-time" style={{ marginTop: 6 }}>
                      {live
                        ? <span style={{ color: 'var(--color-danger)', fontWeight: 700 }}>{tr("🔴 Live now")}</span>
                        : <span style={{ color: 'var(--color-warning)', fontWeight: 700 }}>{tr("⏳ Waiting to start")}</span>}
                      {!a.seen && <span className="mcp-class-daychip" style={{ marginLeft: 8 }}>{"NEW"}</span>}
                    </div>
                    <button
                      className="mcp-join-btn"
                      style={{ marginTop: 10 }}
                      onClick={isTournament ? joinTournament : joinRace}
                    >
                      {live ? tr('Join now') : tr('Enter lobby')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Schedule (coach's weekly class calendar) ── */}
      {tab === 'schedule' && (
        <div className="mcp-section">
          {classes.length === 0 && holidays.length === 0 ? (
            <div className="mcp-empty" style={{ padding: '32px 20px' }}>
              <div className="mcp-empty-icon">📅</div>
              <h2 className="mcp-empty-title">{tr("No classes scheduled yet")}</h2>
              <p className="mcp-empty-desc">{tr("When your coach sets your class days and times, they'll show up here.")}</p>
            </div>
          ) : (
            <>
              {(() => {
                const next = nextClass();
                if (!next) return null;
                const when = next.when.toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' });
                return (
                  <div className="mcp-nextclass">
                    <div>
                      <div className="mcp-nextclass-label">{tr("⏰ Next class")}</div>
                      <div className="mcp-nextclass-when">{when} — {next.item.title} · {next.item.coachName}</div>
                    </div>
                    {next.item.meetingLink && (
                      <a href={next.item.meetingLink} target="_blank" rel="noopener noreferrer" className="mcp-join-btn">
                        {tr("Join")}
                      </a>
                    )}
                  </div>
                );
              })()}

              {/* Monthly calendar — class days glow brighter; holidays are marked */}
              {(() => {
                const y = schedMonth.getFullYear();
                const m = schedMonth.getMonth();
                const first = new Date(y, m, 1);
                const daysInMonth = new Date(y, m + 1, 0).getDate();
                const lead = first.getDay(); // blank cells before day 1
                const today = new Date();
                const isToday = (d) => today.getFullYear() === y && today.getMonth() === m && today.getDate() === d;
                const pad = (n) => String(n).padStart(2, '0');
                const holidayMap = {};
                for (const h of holidays) holidayMap[h.date] = h;
                const cells = [];
                for (let i = 0; i < lead; i++) cells.push(null);
                for (let d = 1; d <= daysInMonth; d++) cells.push(d);
                return (
                  <div className="mcp-cal">
                    <div className="mcp-cal-head">
                      <button className="mcp-cal-nav" onClick={() => setSchedMonth(new Date(y, m - 1, 1))} aria-label={tr("Previous month")}>‹</button>
                      <div className="mcp-cal-title">{MONTHS[m]} {y}</div>
                      <button className="mcp-cal-nav" onClick={() => setSchedMonth(new Date(y, m + 1, 1))} aria-label={tr("Next month")}>›</button>
                    </div>
                    <div className="mcp-cal-grid">
                      {DAY_NAMES.map(dn => <div key={dn} className="mcp-cal-dow">{dn}</div>)}
                      {cells.map((d, i) => {
                        if (d === null) return <div key={`b${i}`} className="mcp-cal-cell mcp-cal-empty" />;
                        const iso = `${y}-${pad(m + 1)}-${pad(d)}`;
                        const holiday = holidayMap[iso];
                        // On a holiday, the academy is closed — suppress class markers.
                        const dayClasses = holiday ? [] : classesOnLocalDate(classes, new Date(y, m, d));
                        const has = dayClasses.length > 0;
                        const clickable = !!holiday || has;
                        const cls = `mcp-cal-cell ${holiday ? 'mcp-cal-holiday' : has ? 'mcp-cal-has' : ''} ${isToday(d) ? 'mcp-cal-today' : ''} ${clickable ? 'mcp-cal-clickable' : ''}`;
                        const dateLabel = new Date(y, m, d).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
                        const openDetail = () => setDayDetail({ dateLabel, classes: dayClasses, holiday });
                        const inner = (
                          <>
                            <div className="mcp-cal-date">{d}</div>
                            {holiday ? (
                              <div className="mcp-cal-holtag">{tr("🎉 Holiday")}</div>
                            ) : (
                              <>
                                {dayClasses.slice(0, 2).map((dc, j) => (
                                  <div key={j} className="mcp-cal-class">{dc.time}</div>
                                ))}
                                {dayClasses.length > 2 && <div className="mcp-cal-more">+{dayClasses.length - 2}</div>}
                              </>
                            )}
                          </>
                        );
                        return clickable ? (
                          <button key={d} type="button" className={cls} onClick={openDetail} aria-label={`${dateLabel}${holiday ? ' — holiday' : `, ${dayClasses.length} class${dayClasses.length === 1 ? '' : 'es'}`}`}>
                            {inner}
                          </button>
                        ) : (
                          <div key={d} className={cls}>{inner}</div>
                        );
                      })}
                    </div>
                    <div className="mcp-cal-legend">
                      <span className="mcp-cal-legend-item"><span className="mcp-cal-swatch mcp-cal-swatch-class" /> {tr("Class day")}</span>
                      <span className="mcp-cal-legend-item"><span className="mcp-cal-swatch mcp-cal-swatch-holiday" /> {tr("Holiday (no class)")}</span>
                    </div>
                  </div>
                );
              })()}

              {/* Day detail popover — opens when a class/holiday day is tapped */}
              {dayDetail && (
                <div className="mcp-daypop-overlay" onClick={() => setDayDetail(null)}>
                  <div className="mcp-daypop" onClick={e => e.stopPropagation()}>
                    <div className="mcp-daypop-head">
                      <div className="mcp-daypop-date">{dayDetail.dateLabel}</div>
                      <button className="mcp-daypop-x" onClick={() => setDayDetail(null)} aria-label={tr("Close")}>✕</button>
                    </div>
                    {dayDetail.holiday ? (
                      <div className="mcp-daypop-holiday">
                        <div className="mcp-daypop-holicon">🎉</div>
                        <div className="mcp-daypop-holtitle">{tr("Holiday — no class")}</div>
                        {(dayDetail.holiday.labels || []).length > 0 && (
                          <div className="mcp-daypop-hollabels">
                            {dayDetail.holiday.labels.map((l, j) => <div key={j}>{l}</div>)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mcp-daypop-list">
                        {dayDetail.classes.map((dc, j) => (
                          <div key={j} className="mcp-daypop-class">
                            <div className="mcp-daypop-class-main">
                              <div className="mcp-daypop-class-title">{dc.cls.title}</div>
                              <div className="mcp-daypop-class-meta">
                                {dc.cls.coachName} · 🕒 {dc.time} · {dc.cls.durationMinutes} {tr("min")}
                              </div>
                            </div>
                            {dc.cls.meetingLink ? (
                              <a href={dc.cls.meetingLink} target="_blank" rel="noopener noreferrer" className="mcp-join-btn">
                                {tr("Join")}
                              </a>
                            ) : (
                              <span className="mcp-daypop-nolink">{tr("No link")}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="mcp-class-grid">
                {classes.map(c => (
                  <div key={c._id} className="mcp-class-card">
                    <div className="mcp-class-title">{c.title}</div>
                    <div className="mcp-class-coach">{c.coachName}</div>
                    <div className="mcp-class-days">
                      {[...new Set((c.days || []).map(d => localDow(d, c.timeUTC)))].map(ld => (
                        <span key={ld} className="mcp-class-daychip" title={DAY_FULL[ld]}>{DAY_NAMES[ld]}</span>
                      ))}
                    </div>
                    <div className="mcp-class-time">
                      🕒 {localTimeLabel((c.days || [])[0] ?? 1, c.timeUTC)} <span className="mcp-class-tz">{tr("your time")}</span>
                      <span className="mcp-class-dur"> · {c.durationMinutes} {tr("min")}</span>
                    </div>
                    {c.meetingLink ? (
                      <a href={c.meetingLink} target="_blank" rel="noopener noreferrer" className="mcp-join-btn" style={{ marginTop: 10 }}>
                        {tr("🔗 Join class")}
                      </a>
                    ) : (
                      <div className="mcp-class-nolink">{tr("No meeting link yet")}</div>
                    )}
                  </div>
                ))}
              </div>
              <p className="mcp-class-foot">{tr("All times shown in your local timezone.")}</p>
            </>
          )}
        </div>
      )}

      {/* ── Messages (coach ↔ student chat, read + reply only) ── */}
      {tab === 'messages' && (
        <div className="mcp-section">
          <CoachChat mode="student" />
        </div>
      )}

      {/* ── Player (enrollment profile) ── */}
      {tab === 'player' && (
        <div className="mcp-section">
          {coaches.map(c => (
            <div key={c.linkId} className="mcp-player-card">
              {/* Hero */}
              <div className="mcp-player-hero">
                <div className="mcp-player-avatar">👨‍🏫</div>
                <div className="mcp-player-hero-text">
                  <div className="mcp-player-coach">{c.coachName}</div>
                  <div className="mcp-player-sub">
                    {c.studentName || tr('Student')}
                    {c.onBreak && <span className="mcp-break-tag" style={{ marginLeft: 8 }}>{tr("On Break")}</span>}
                  </div>
                </div>
                <div className="mcp-player-code">
                  <span className="mcp-player-code-label">{tr("CODE")}</span>
                  <span className="mcp-player-code-val">{c.coachCode || '—'}</span>
                </div>
              </div>

              {/* Detail rows */}
              <div className="mcp-player-rows">
                <div className="mcp-player-row">
                  <span className="mcp-player-row-ic">📅</span>
                  <span className="mcp-player-row-label">{tr("Classes / month")}</span>
                  <span className="mcp-player-row-val">{c.classesPerMonth || 0}</span>
                </div>
                <div className="mcp-player-row">
                  <span className="mcp-player-row-ic">💸</span>
                  <span className="mcp-player-row-label">{tr("Monthly fees")}</span>
                  <span className="mcp-player-row-val">{curSym(c.currency)}{c.fees || 0}</span>
                </div>
                <div className="mcp-player-row">
                  <span className="mcp-player-row-ic">👥</span>
                  <span className="mcp-player-row-label">{tr("Class type")}</span>
                  <span className="mcp-player-row-val">{c.classType || 'Private'}</span>
                </div>
                <div className="mcp-player-row">
                  <span className="mcp-player-row-ic">🗓️</span>
                  <span className="mcp-player-row-label">{tr("Joined")}</span>
                  <span className="mcp-player-row-val">{c.enrollmentDate ? fmtDate(c.enrollmentDate) : '—'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Courses ── */}
      {tab === 'courses' && (
        <div className="mcp-section">
          <StudentCourses />
        </div>
      )}

      {/* ── Assignments ── */}
      {tab === 'assignments' && (
        <div className="mcp-section">
          <StudentAssignments only="private" onLoaded={setAssignments} />
        </div>
      )}

      {/* ── Leaderboard ──
          Scoped to ONE coach: the board ranks a class, and a student with two
          coaches has two different classes. Defaults to the first coach and
          offers a picker only when there is genuinely a choice. */}
      {tab === 'leaderboard' && (
        <div className="mcp-section">
          {coaches.length === 0 ? (
            <p style={{ color: 'var(--color-text-faint)' }}>
              {tr("You are not linked to a coach yet, so there is no class leaderboard.")}
            </p>
          ) : (
            <>
              {coaches.length > 1 && (
                <div className="mcp-tabs" style={{ marginBottom: 16 }}>
                  {coaches.map(c => (
                    <button
                      key={c.coachId}
                      className={`mcp-tab ${lbCoachId === c.coachId ? 'mcp-tab-active' : ''}`}
                      onClick={() => setLbCoachId(c.coachId)}
                    >
                      {c.coachName || tr('Coach')}
                    </button>
                  ))}
                </div>
              )}
              {(() => {
                const active = coaches.find(c => c.coachId === lbCoachId) || coaches[0];
                return (
                  <ClassLeaderboard
                    coachId={active.coachId}
                    coachName={active.coachName}
                  />
                );
              })()}
            </>
          )}
        </div>
      )}

      {/* ── Overview ── */}
      {tab === 'overview' && (
        <div className="mcp-section">
          {/* Next class hint (from the coach's schedule) */}
          {(() => {
            const next = nextClass();
            if (!next) return null;
            const when = next.when.toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' });
            return (
              <div className="mcp-nextclass" style={{ marginBottom: 20 }}>
                <div>
                  <div className="mcp-nextclass-label">{tr("⏰ Next class")}</div>
                  <div className="mcp-nextclass-when">{when} — {next.item.title} · {next.item.coachName}</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {next.item.meetingLink && (
                    <a href={next.item.meetingLink} target="_blank" rel="noopener noreferrer" className="mcp-join-btn">{tr("Join")}</a>
                  )}
                  <button className="mcp-join-btn" style={{ background: 'transparent', border: '1px solid rgba(139,92,246,0.5)', color: 'var(--color-accent-2)' }} onClick={() => setTab('schedule')}>
                    {tr("Full schedule")}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Assignment stats for the selected month */}
          {(() => {
            const inCursorMonth = (d) => {
              if (!d) return false;
              const dt = new Date(d);
              return dt.getMonth() === cursor.getMonth() && dt.getFullYear() === cursor.getFullYear();
            };
            const finishedThisMonth = assignments.filter(
              a => a.status === 'completed' && inCursorMonth(a.completedAt)
            ).length;
            const pending = assignments.filter(a => a.status !== 'completed').length;
            // Average accuracy across assignments that have an accuracy value
            // (puzzle assignments report accuracy; blunder/test don't).
            const withAcc = assignments.filter(a => (a.accuracy || 0) > 0);
            const avgAccuracy = withAcc.length
              ? Math.round(withAcc.reduce((s, a) => s + (a.accuracy || 0), 0) / withAcc.length)
              : 0;
            return (
              <>
              {/* The month is stated once here rather than repeated in three
                  card labels — "(August)" on each made the labels long enough
                  to wrap in a half-width mobile tile. */}
              <div className="mcp-stats-month">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</div>
              <div className="mcp-stat-row" style={{ marginBottom: 20 }}>
                <div className="mcp-stat">
                  <span className="mcp-stat-num">📋 {finishedThisMonth}</span>
                  <span className="mcp-stat-label">{tr("Assignments finished")}</span>
                </div>
                <div className="mcp-stat">
                  <span className="mcp-stat-num">⏳ {pending}</span>
                  <span className="mcp-stat-label">{tr("Pending assignments")}</span>
                </div>
                {/* Hidden on mobile (see .mcp-stat--accuracy): five tiles in a
                    two-column grid left a single tile alone on the last row.
                    Dropping this one gives an even 2x2; desktop still shows all
                    five in one line. Accuracy is the most derived of the five —
                    the other four are direct facts about the month. */}
                <div className="mcp-stat mcp-stat--accuracy">
                  <span className="mcp-stat-num">🎯 {avgAccuracy}%</span>
                  <span className="mcp-stat-label">{tr("Accuracy")}</span>
                </div>
                {/* Classes + Fees used to sit in a SECOND .mcp-stat-row below the
                    assignments list, which put five equivalent stats on two
                    rows. They are all overview numbers, so they belong in one
                    row — the grid wraps them on narrow screens. */}
                <div className="mcp-stat">
                  <span className="mcp-stat-num">
                    ✅ {attendance.stats ? attendance.stats.present + attendance.stats.catchUp : 0}
                  </span>
                  <span className="mcp-stat-label">{tr("Classes attended")}</span>
                </div>
                {/* Fees STATUS for the month being viewed, not a lifetime count of
                    records. A CoachPaymentRecord has no status field — the record
                    existing IS the payment, and fromDate..untilDate is the period
                    it covers — so the month is Paid when some record's period
                    overlaps it, Pending otherwise. */}
                {(() => {
                  const mStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
                  const mEnd   = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59);
                  const covering = payments.find(p => {
                    const from = p.fromDate ? new Date(p.fromDate) : null;
                    const until = p.untilDate ? new Date(p.untilDate) : null;
                    if (!from || !until) return false;
                    return from <= mEnd && until >= mStart;
                  });
                  return (
                    <div className="mcp-stat">
                      <span className={`mcp-stat-num ${covering ? 'mcp-paid' : 'mcp-pending'}`}>
                        {covering ? tr('✅ Paid') : tr('⏳ Pending')}
                      </span>
                      <span className="mcp-stat-label">{tr("Fees")}</span>
                    </div>
                  );
                })()}
              </div>
              </>
            );
          })()}

          {/* Assignments — NEW (not-yet-started) first, then in-progress. Finished
              assignments are NOT shown here (see the Assignments tab for those). */}
          {(() => {
            const rank = (s) => (s === 'pending' ? 0 : s === 'in_progress' ? 1 : 2);
            const sorted = [...assignments]
              .filter(a => a.status !== 'completed')
              .sort((a, b) => rank(a.status) - rank(b.status));
            const top = sorted.slice(0, 3); // show the most relevant few on Overview
            if (top.length === 0) return null;
            return (
              <div style={{ marginBottom: 20 }}>
                {top.map(a => {
                  const isNew = a.status === 'pending';
                  const isPgn = a.assignmentType === 'custom' && a.pgnTask;
                  const isTest = a.assignmentType === 'study_chapter';
                  const isRush = a.assignmentType === 'puzzle_rush';
                  const isArena = a.assignmentType === 'arena_tournament';
                  const cur = isPgn ? (a.foundCount || 0) : (a.progress || 0);
                  const tot = isPgn ? (a.pgnTask.findTarget || 0) : (a.targetCount || 0);
                  const pct = tot > 0 ? Math.min(100, Math.round((cur / tot) * 100)) : 0;
                  const canStart = (a.assignmentType === 'puzzle_topic' || a.assignmentType === 'custom' || isTest || isRush || isArena) && a.status !== 'completed';
                  return (
                    <div key={a._id} className={`mcp-current-assign ${isNew ? 'mcp-assign-new' : ''}`}>
                      <div className="mcp-current-assign-label">
                        {isNew ? '🆕 New assignment' : a.status === 'completed' ? '✓ Assignment' : '📋 Current assignment'}
                      </div>
                      <div className="mcp-current-assign-title">{a.title}</div>
                      <div className="mcp-current-assign-row">
                        {isTest
                          ? <span>Timed test{a.targetGrade > 0 ? <> {tr("· goal")} <strong>{a.targetGrade}%</strong></> : null}</span>
                          : isRush
                            ? <span>⚡ {a.rushTopicLabel || a.rushTopic || tr('Mixed')} · {a.rushMinutes || 5} min{a.rushTargetSolved > 0 ? <> {tr("· goal")} <strong>{a.rushTargetSolved}</strong></> : null}</span>
                            : isArena
                              ? <span>🏆 Arena tournament{a.arenaTournamentCode ? <> {tr("· code")} <strong>{a.arenaTournamentCode}</strong></> : null}</span>
                              : <span>{tr("Your progress:")} <strong>{cur}/{tot}{isPgn ? ' found' : ''}</strong></span>}
                        <span>{tr("Students done:")} <strong>{a.completedStudents}/{a.totalStudents}</strong></span>
                      </div>
                      {!isTest && !isRush && !isArena && <div className="mcp-assign-bar" style={{ marginTop: 8 }}><div style={{ width: `${pct}%` }} /></div>}
                      {canStart && (
                        <button className="mcp-assign-btn" style={{ marginTop: 12 }} onClick={() => setTab('assignments')}>
                          {a.assignmentType === 'custom'
                            ? (a.status === 'in_progress' ? 'Continue finding →' : 'Find the blunders →')
                            : isTest
                              ? (a.status === 'in_progress' ? 'Continue test →' : 'Take the test →')
                              : isRush
                                ? (a.status === 'in_progress' ? 'Race again →' : 'Start race →')
                                : isArena
                                  ? 'Join tournament →'
                                  : (a.status === 'in_progress' ? 'Continue assignment →' : 'Do assignment →')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

        </div>
      )}

      {/* ── Attendance ── */}
      {tab === 'attendance' && (
        <div className="mcp-section">
          <div className="mcp-month-nav">
            <button className="mcp-nav-btn" onClick={() => shiftMonth(-1)}>{tr("← Prev")}</button>
            <span className="mcp-month-label">{MONTHS[cursor.getMonth()]} {cursor.getFullYear()}</span>
            <button className="mcp-nav-btn" onClick={() => shiftMonth(1)}>{tr("Next →")}</button>
          </div>

          <div className="mcp-table-wrap">
            <table className="mcp-table">
              <thead>
                {/* Class column removed (it was always "Class 1" for most
                    students and told them nothing). Order per request:
                    Date · Marked · Coach · Status. */}
                <tr><th>{tr("Date")}</th><th>{tr("Marked")}</th><th>{tr("Coach")}</th><th>{tr("Status")}</th></tr>
              </thead>
              <tbody>
                {attendance.records.map((r, i) => (
                  <tr key={r._id || i}>
                    <td>{fmtDayMonth(r.date)}</td>
                    <td className="mcp-muted">{fmtEntryTime(r)}</td>
                    <td>{r.coachName}</td>
                    <td><span className={statusClass(r.status)}>{r.status}</span></td>
                  </tr>
                ))}
                {attendance.records.length === 0 && (
                  <tr><td colSpan="4" className="mcp-empty-row">{tr("No attendance recorded for this month")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Payments ── */}
      {tab === 'payments' && (
        <div className="mcp-section">
          {/* Class Payment request form */}
          {coaches.map(c => (
            <div key={c.linkId} className="mcp-coach-card" style={{ display: 'block', marginBottom: 18 }}>
              <div style={{ fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>{tr("💰 Class Payment —")} {c.coachName}</div>
              {payNotice && <div className="mcp-ok" style={{ color: 'var(--color-success)', marginBottom: 8 }}>✓ {payNotice}</div>}
              {payError && <div className="mcp-error" style={{ marginBottom: 8 }}>{payError}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <label className="mcp-pay-field">
                  <span>{tr("Student name")}</span>
                  <input type="text" value={c.studentName || ''} readOnly style={{ opacity: 0.7 }} />
                </label>
                <label className="mcp-pay-field">
                  <span>{tr("Paid date")}</span>
                  <input type="date" value={payForm.paidDate} onChange={e => setPayForm(f => ({ ...f, paidDate: e.target.value }))} />
                </label>
                <label className="mcp-pay-field">
                  <span>{tr("Payment from")}</span>
                  <input type="date" value={payForm.fromDate} onChange={e => setPayForm(f => ({ ...f, fromDate: e.target.value }))} />
                </label>
                <label className="mcp-pay-field">
                  <span>{tr("Payment till")}</span>
                  <input type="date" value={payForm.untilDate} onChange={e => setPayForm(f => ({ ...f, untilDate: e.target.value }))} />
                </label>
                <label className="mcp-pay-field">
                  <span>{tr("Amount (")}{curSym(c.currency)})</span>
                  <input type="number" min="1" value={payForm.amount} placeholder={String(c.fees || '')} onChange={e => setPayForm(f => ({ ...f, amount: e.target.value }))} />
                </label>
              </div>
              <button
                className="mcp-tab mcp-tab-active"
                style={{ marginTop: 12, cursor: paySubmitting ? 'wait' : 'pointer' }}
                disabled={paySubmitting}
                onClick={() => submitFees(c)}
              >
                {paySubmitting ? tr('Submitting…') : tr('Submit my fees')}
              </button>
            </div>
          ))}

          <div className="mcp-table-wrap">
            <table className="mcp-table">
              <thead>
                <tr><th>{tr("Period")}</th><th>{tr("Coach")}</th><th>{tr("Amount")}</th><th>{tr("Paid On")}</th></tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={p._id || i}>
                    <td>{fmtDate(p.fromDate)} – {fmtDate(p.untilDate)}</td>
                    <td>{p.coachName}</td>
                    <td>{curSym(p.currency)}{p.amount}</td>
                    <td>{fmtDate(p.datePaid)}</td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr><td colSpan="4" className="mcp-empty-row">{tr("No payment records yet")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
