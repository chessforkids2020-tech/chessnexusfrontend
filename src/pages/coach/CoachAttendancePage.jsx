import { useState, useEffect, useCallback, Fragment } from 'react';
import api from '../../api';
import CoachChatFab from '../../components/coach/CoachChatFab';
import '../../css/coach-attendance.css';
import { t as tr } from '../../i18n/LanguageContext';

// ─── The coach's own calendar ────────────────────────────────────────────────
// Attendance follows the COACH'S time zone (their browser's), not Indian time and
// not UTC. A class day is a plain calendar date: the server stores it as that date
// at 00:00 UTC, so such dates are always SHOWN as that date (timeZone 'UTC' below),
// whatever zone the viewer is in. Real moments (when something was entered) are
// shown on the coach's own clock.
const MY_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
const todayLocal = () => new Date().toLocaleDateString('en-CA');                       // YYYY-MM-DD on the coach's clock
const fmtDate    = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'UTC', dateStyle: 'medium' });   // a calendar date
const fmtMoment  = (d) => new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' });                     // a moment, on the coach's clock
const monthName = (y, m) => new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });

// ─── Status badge ────────────────────────────────────────────────────────────
const StatusBadge = ({ s }) => {
  const tone = s === 'Present' ? 'ok' : s === 'Absent' ? 'no' : 'warn';
  return <span className="cap-badge" data-tone={tone}>{s}</span>;
};

// ─── Download bar (attendance + payments CSV) ─────────────────────────────────
function DownloadBar() {
  const [players, setPlayers] = useState([]);
  const [range, setRange]     = useState('1');   // '1' = this month, '6' = past 6 months
  const [student, setStudent] = useState('all'); // 'all' or a studentId
  const [busy, setBusy]       = useState('');

  useEffect(() => {
    api.get('/api/coach-attendance/players')
      .then(r => setPlayers((r.data || []).filter(p => p.studentId)))
      .catch(() => setPlayers([]));
  }, []);

  // Download a CSV through axios so the auth token is sent (a plain link can't).
  const download = async (kind) => {
    setBusy(kind);
    try {
      const url = `/api/coach-attendance/${kind}/export.csv?months=${range}&studentId=${student}&tz=${encodeURIComponent(MY_TZ)}`;
      const res = await api.get(url, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `${kind}-${range}mo.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    } catch {
      alert(tr('Could not download. Try again.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="cap-card">
      <h3 className="cap-h2"><span className="cap-h-icon" aria-hidden="true">⬇️</span>{tr("⬇️ Download reports").replace(/^⬇️\s*/u, '')}</h3>
      <div className="cap-dl">
        <div className="ui-field cap-dl-field">
          <label className="ui-label" htmlFor="cap-dl-range">{tr("Period")}</label>
          <select id="cap-dl-range" className="ui-select" value={range} onChange={e => setRange(e.target.value)}>
            <option value="1">{tr("This month")}</option>
            <option value="6">{tr("Past 6 months")}</option>
          </select>
        </div>
        <div className="ui-field cap-dl-field">
          <label className="ui-label" htmlFor="cap-dl-student">{tr("Student")}</label>
          <select id="cap-dl-student" className="ui-select" value={student} onChange={e => setStudent(e.target.value)}>
            <option value="all">{tr("All students")}</option>
            {players.map(p => (
              <option key={p._id} value={p.studentId}>{p.studentName}</option>
            ))}
          </select>
        </div>
        <div className="cap-dl-btns">
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy === 'attendance'} onClick={() => download('attendance')}>
            {busy === 'attendance' ? 'Preparing…' : '📝 Attendance CSV'}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={busy === 'payments'} onClick={() => download('payments')}>
            {busy === 'payments' ? 'Preparing…' : '💰 Payments CSV'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────
export default function CoachAttendancePage() {
  const [tab, setTab] = useState('dashboard');

  return (
    <section className="ui-theme ui-page cap">
      <div className="ui-container cap-wrap">
        <header className="cap-top">
          <h1 className="cap-h1">
            <span className="cap-h1-icon" aria-hidden="true">📋</span>
            {tr("📋 Coach Attendance").replace(/^📋\s*/u, '')}
          </h1>
          <p className="cap-sub">{tr("Track your students' classes, payments and progress")}</p>
        </header>

        <div className="ui-tablist cap-tabs" role="tablist" aria-label={tr("Coach Attendance")}>
          {[
            { id: 'dashboard', label: tr('📊 Dashboard') },
            { id: 'players',   label: tr('👥 Students') },
            { id: 'attendance',label: tr('📝 Attendance') },
            { id: 'payments',  label: tr('💰 Payments') },
            { id: 'requests',  label: tr('📋 Requests') },
            { id: 'history',   label: tr('📚 History') },
          ].map(t => (
            <button key={t.id} type="button" role="tab" className="ui-tabitem"
              aria-selected={tab === t.id}
              data-tour={t.id === 'players' ? 'attendance-students' : undefined}
              onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="cap-body">
          {tab === 'dashboard'  && <TabDashboard />}
          {tab === 'players'    && <TabPlayers />}
          {tab === 'attendance' && <TabAttendance />}
          {tab === 'payments'   && <TabPayments />}
          {tab === 'requests'   && <TabRequests />}
          {tab === 'history'    && <TabHistory />}
        </div>
      </div>

      {/* Floating message button (opens coach chat popup). */}
      <CoachChatFab />
    </section>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: DASHBOARD
// ════════════════════════════════════════════════════════════════════════════
function TabDashboard() {
  const now = new Date();
  const [year,  setYear]  = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData]   = useState(null);
  const [loading, setLoading] = useState(true);
  // Sortable monthly summary: key + direction.
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });

  // Derived per-row values (attended = present + catch-up; % of monthly quota).
  const rowVals = (s) => {
    const attended = (s.present || 0) + (s.catchUp || 0);
    const pct = s.classesPerMonth > 0 ? Math.round((attended / s.classesPerMonth) * 100) : null;
    return { attended, pct };
  };

  const toggleSort = (key) =>
    setSort(prev => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });

  const sortedSummary = (() => {
    // Students on break are excluded from the monthly summary — they've dropped out
    // of the active roster (like Mark Attendance and the Players tab), and live only
    // in the Payments tab. Showing them here (even with a badge) was confusing.
    const rows = (data?.summary || []).filter(s => !s.onBreak);
    const { key, dir } = sort;
    const val = (s) => {
      const { attended, pct } = rowVals(s);
      switch (key) {
        case 'name':      return (s.studentName || '').toLowerCase();
        case 'attended':  return attended;
        case 'remaining': return s.remaining || 0;
        case 'paid':      return s.paid ? 1 : 0;
        case 'pct':       return pct == null ? -1 : pct;
        default:          return 0;
      }
    };
    rows.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va < vb) return dir === 'asc' ? -1 : 1;
      if (va > vb) return dir === 'asc' ? 1 : -1;
      return 0;
    });
    return rows;
  })();

  const sortArrow = (key) => sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get(`/api/coach-attendance/attendance/summary?year=${year}&month=${month}&tz=${encodeURIComponent(MY_TZ)}`);
      setData(r.data);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { load(); }, [load]);

  // Also fetch top stats
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api.get('/api/coach-attendance/dashboard', { params: { tz: MY_TZ } }).then(r => setStats(r.data)).catch(() => {});
  }, []);

  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12); }
    else setMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) { setYear(y => y + 1); setMonth(1); }
    else setMonth(m => m + 1);
  };

  return (
    <div className="cap-stack">
      <DownloadBar />
      {stats && (
        <div className="cap-stat-row">
          <div className="cap-stat">
            <div className="cap-stat-num">{stats.totalPlayers}</div>
            <div className="cap-stat-lbl">{tr("Total Students")}</div>
          </div>
          <div className="cap-stat">
            <div className="cap-stat-num" data-tone="ok">{stats.paidThisMonth}</div>
            <div className="cap-stat-lbl">{tr("Paid This Month")}</div>
          </div>
          <div className="cap-stat">
            <div className="cap-stat-num">{stats.classesToday}</div>
            <div className="cap-stat-lbl">{tr("Classes Today")}</div>
          </div>
        </div>
      )}

      <div className="cap-card">
        <div className="cap-month-head">
          <button type="button" className="cap-icon-btn" onClick={prevMonth} aria-label={tr("Previous month")}>‹</button>
          <h3 className="cap-month">{monthName(year, month)}</h3>
          <button type="button" className="cap-icon-btn" onClick={nextMonth} aria-label={tr("Next month")}>›</button>
        </div>

        {loading ? (
          <p className="cap-muted">{tr("Loading…")}</p>
        ) : !data || !sortedSummary.length ? (
          <p className="cap-muted">{tr("No enrolled students found.")}</p>
        ) : (
          <div className="cap-table-wrap">
            <table className="cap-table">
              <thead><tr>
                <th className="cap-th-sort" onClick={() => toggleSort('name')}>{tr("Student")}{sortArrow('name')}</th>
                <th className="cap-th-sort" onClick={() => toggleSort('attended')} title={tr("Present + Catch-up this month")}>{tr("Classes")}{sortArrow('attended')}</th>
                <th className="cap-th-sort" onClick={() => toggleSort('remaining')}>{tr("Remaining")}{sortArrow('remaining')}</th>
                <th className="cap-th-sort" onClick={() => toggleSort('paid')}>{tr("Fees")}{sortArrow('paid')}</th>
                <th className="cap-th-sort" onClick={() => toggleSort('pct')} title={tr("Attended ÷ classes per month")}>{tr("Attendance %")}{sortArrow('pct')}</th>
              </tr></thead>
              <tbody>
                {sortedSummary.map(s => {
                  const { attended, pct } = rowVals(s);
                  return (
                    <tr key={s.studentId}>
                      <td className="cap-td-player">{s.studentName}</td>
                      <td><span className="cap-td-present">{attended}</span></td>
                      <td>{s.remaining}</td>
                      <td>
                        <span className="cap-pill" data-tone={s.paid ? 'ok' : 'no'}>
                          {s.paid ? tr('Paid') : tr('Unpaid')}
                        </span>
                      </td>
                      <td>
                        {pct == null ? <span className="cap-muted">—</span> : (
                          <span className="cap-pct">
                            <progress className="cap-bar" value={Math.min(pct, 100)} max={100} />
                            <span className="cap-pct-num">{pct}%</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: PLAYERS
// ════════════════════════════════════════════════════════════════════════════
function TabPlayers() {
  const [players, setPlayers]   = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error,   setError]     = useState('');
  const [search,  setSearch]    = useState('');
  const [editing, setEditing]   = useState(null);   // linkId being edited
  const [form, setForm]         = useState({});
  const [saving, setSaving]     = useState(false);
  const [msg, setMsg]           = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await api.get('/api/coach-attendance/players');
      setPlayers(r.data);
    } catch (e) {
      setError(e?.response?.data?.error || tr("Could not load students ({v0})", { v0: e?.response?.status || tr('network error') }));
      setPlayers([]);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const startEdit = (p) => {
    setEditing(p._id);
    setForm({
      classesPerMonth: p.classesPerMonth || 0,
      fees: p.fees || 0,
      currency: p.currency || 'INR',
      classType: p.classType || 'Private',
      enrollmentDate: p.enrollmentDate ? p.enrollmentDate.slice(0, 10) : ''
    });
    setMsg('');
  };

  const saveEnroll = async (linkId) => {
    setSaving(true);
    try {
      await api.put(`/api/coach-attendance/players/${linkId}/enroll`, form);
      setMsg(tr('Saved!'));
      await load();
      setTimeout(() => { setEditing(null); setMsg(''); }, 800);
    } catch (e) {
      setMsg(e?.response?.data?.error || 'Error saving');
    } finally {
      setSaving(false);
    }
  };

  // Put a player on break. They drop out of this tab (and out of Mark Attendance)
  // and appear in the Payments tab, which is where Rejoin lives.
  const putOnBreak = async (linkId) => {
    try {
      await api.put(`/api/coach-attendance/players/${linkId}/break`);
      await load();
    } catch (e) {
      alert(e?.response?.data?.error || 'Error');
    }
  };

  // Remove a player from the roster. This is the SOFT delete on the coach-student
  // link (active:false + archivedAt) — attendance and payment history are kept,
  // and the coach's student count is decremented. It is not a data wipe.
  const removePlayer = async (p) => {
    const name = p.studentName || tr('this student');
    if (!window.confirm(
      tr("Remove {name} from your roster?\\n\\n", { name: name }) +
      `Their past attendance and payments are kept, but they will no longer ` +
      `appear here and you can't mark them present.`
    )) return;
    try {
      await api.delete(`/api/coach/students/${p._id}`);
      if (editing === p._id) setEditing(null);
      await load();
    } catch (e) {
      alert(e?.response?.data?.message || e?.response?.data?.error || 'Could not remove student');
    }
  };

  // Students on break live in the Payments tab (with a Rejoin button), not here.
  const onBreakCount = players.filter(p => p.onBreak).length;
  const filtered = players.filter(p =>
    !p.onBreak && (
      p.studentName.toLowerCase().includes(search.toLowerCase()) ||
      (p.studentUsername || '').toLowerCase().includes(search.toLowerCase())
    )
  );

  if (loading) return <p className="cap-muted">{tr("Loading students…")}</p>;

  return (
    <div className="cap-stack">
      <div className="cap-toolbar">
        <input className="ui-input cap-search" placeholder={tr("Search students…")} value={search}
          onChange={e => setSearch(e.target.value)} aria-label={tr("Search students…")} />
        <span className="cap-muted">
          {players.filter(p => p.enrolled && !p.onBreak).length} {tr("active")}
          {onBreakCount > 0 && tr(", {onBreakCount} on break", { onBreakCount: onBreakCount })}
        </span>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={load}>{tr("↻ Refresh")}</button>
      </div>

      {onBreakCount > 0 && (
        <p className="cap-note">
          ⏸ {onBreakCount} {tr("student")}{onBreakCount === 1 ? '' : 's'} {tr("on break — rejoin them from the")} <strong className="cap-strong">{tr("Payments")}</strong> {tr("tab.")}
        </p>
      )}

      {error && (
        <div className="ui-alert ui-alert-error">
          ⚠ {error} {tr("— make sure the backend server is running with the latest code.")}
        </div>
      )}

      {!error && !filtered.length && (
        <div className="cap-card">
          <div className="ui-empty cap-empty">
            <div className="ui-empty-icon" aria-hidden="true">👥</div>
            <div className="ui-empty-title">{tr("No students found. Add students via the main Coach Dashboard first.")}</div>
          </div>
        </div>
      )}

      {!!filtered.length && (
        <div className="cap-table-wrap">
          <table className="cap-table">
            <thead><tr>
              <th>{tr("Student")}</th>
              <th>{tr("Status")}</th>
              <th>{tr("Classes/mo")}</th>
              <th>{tr("Fee")}</th>
              <th>{tr("Type")}</th>
              <th>{tr("Since")}</th>
              <th className="cap-th-right">{tr("Actions")}</th>
            </tr></thead>
            <tbody>
              {filtered.map(p => (
                <Fragment key={p._id}>
                  <tr data-open={editing === p._id ? '1' : undefined}>
                    <td>
                      <div className="cap-td-player">{p.studentName}</div>
                      <div className="cap-sub-line">@{p.studentUsername || '—'}</div>
                    </td>
                    <td>
                      {p.enrolled
                        ? <span className="cap-pill" data-tone="ok">{tr("Enrolled")}</span>
                        : <span className="cap-muted">{tr("Not enrolled")}</span>}
                    </td>
                    <td>{p.enrolled ? p.classesPerMonth : <span className="cap-muted">—</span>}</td>
                    <td>{p.enrolled ? `${p.currency} ${(p.fees || 0).toLocaleString()}` : <span className="cap-muted">—</span>}</td>
                    <td>{p.classType || tr('Private')}</td>
                    <td>{p.enrollmentDate ? fmtDate(p.enrollmentDate) : <span className="cap-muted">—</span>}</td>
                    <td>
                      <div className="cap-row-actions">
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm"
                          onClick={() => editing === p._id ? setEditing(null) : startEdit(p)}>
                          {editing === p._id ? 'Cancel' : p.enrolled ? 'Edit' : 'Enroll'}
                        </button>
                        {/* Break moves the player to the Payments tab, where Rejoin lives. */}
                        {p.enrolled && (
                          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm cap-warn" onClick={() => putOnBreak(p._id)}>{tr("Break")}</button>
                        )}
                        <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => removePlayer(p)}>{tr("Delete")}</button>
                      </div>
                    </td>
                  </tr>

                  {/* Inline enrollment editor, expanded under the player's row. */}
                  {editing === p._id && (
                    <tr className="cap-row-edit">
                      <td colSpan={7}>
                        <div className="cap-enroll-form">
                          <div className="cap-form-grid">
                            <div className="ui-field">
                              <label className="ui-label">{tr("Classes / Month")}</label>
                              <input type="number" className="ui-input" min="0" value={form.classesPerMonth}
                                onChange={e => setForm(f => ({ ...f, classesPerMonth: e.target.value }))} />
                            </div>
                            <div className="ui-field">
                              <label className="ui-label">{tr("Monthly Fee")}</label>
                              <div className="cap-money">
                                <select className="ui-select cap-cur" value={form.currency} aria-label={tr("Currency")}
                                  onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                                  <option>{"INR"}</option><option>{"USD"}</option><option>{"EUR"}</option><option>{"GBP"}</option>
                                </select>
                                <input type="number" className="ui-input" min="0" value={form.fees}
                                  onChange={e => setForm(f => ({ ...f, fees: e.target.value }))} />
                              </div>
                            </div>
                            <div className="ui-field">
                              <label className="ui-label">{tr("Class Type")}</label>
                              <select className="ui-select" value={form.classType}
                                onChange={e => setForm(f => ({ ...f, classType: e.target.value }))}>
                                <option>{tr("Private")}</option><option>{tr("Group")}</option><option>{tr("Online")}</option>
                              </select>
                            </div>
                            <div className="ui-field">
                              <label className="ui-label">{tr("Enrollment Date")}</label>
                              <input type="date" className="ui-input" value={form.enrollmentDate}
                                onChange={e => setForm(f => ({ ...f, enrollmentDate: e.target.value }))} />
                            </div>
                          </div>
                          <div className="cap-actions">
                            <button type="button" className="ui-btn ui-btn-primary" disabled={saving} onClick={() => saveEnroll(p._id)}>
                              {saving ? tr('Saving…') : tr('Save Enrollment')}
                            </button>
                            {msg && <span className="cap-msg" data-tone={msg === tr('Saved!') ? 'ok' : 'no'}>{msg}</span>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Paste-to-mark attendance ─────────────────────────────────────────────────
// Two-step, safe-by-design: (1) paste names + pick a status → "Preview" asks the
// server for the exact plan (no writes); (2) review the plan → "Confirm & Mark"
// applies it. Matching is exact (display name OR username); ambiguous / unknown
// names are never marked. Only the chosen date is affected.
const OUTCOME_META = {
  will_mark: { label: tr('Will mark'), tone: 'ok',    icon: '✓' },
  marked:    { label: tr('Marked'),    tone: 'ok',    icon: '✓' },
  already:   { label: tr('Already'),   tone: 'info',  icon: '•' },
  on_break:  { label: tr('On break'),  tone: 'warn',  icon: '⏸' },
  full:      { label: tr('Both classes full'), tone: 'warn', icon: '⚠' },
  ambiguous: { label: tr('Ambiguous'), tone: 'no',    icon: '⚠' },
  not_found: { label: tr('Not found'), tone: 'no',    icon: '✗' },
  duplicate: { label: tr('Duplicate'), tone: 'muted', icon: '↺' },
};

function PasteMarker({ selDate, onApplied }) {
  const [open, setOpen]       = useState(false);
  const [status, setStatus]   = useState('Present');
  // Each status keeps its OWN pasted list. Switching Present → Absent must NOT
  // carry over the names you typed for Present.
  const [texts, setTexts]     = useState({ Present: '', Absent: '', 'Catch-up': '' });
  const [preview, setPreview] = useState(null);   // server dry-run response
  const [applied, setApplied] = useState(null);   // server apply response (what was actually written)
  const [busy, setBusy]       = useState(false);
  const [msg, setMsg]         = useState('');

  const text = texts[status];
  const setText = (val) =>
    setTexts(prev => ({ ...prev, [status]: typeof val === 'function' ? val(prev[status]) : val }));

  // Split pasted text into names: one per line, also allow comma separation.
  const parseNames = (raw) =>
    raw.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);

  // Any time the inputs that affect the plan change, invalidate a stale preview
  // so a coach can never confirm a plan that doesn't match what's on screen.
  const invalidate = () => { if (preview) setPreview(null); if (applied) setApplied(null); };

  // Changing the chosen date (e.g. to a previous day) must invalidate a preview
  // that was built for the old date — the plan only makes sense for one date.
  useEffect(() => { setPreview(null); setApplied(null); setMsg(''); }, [selDate]);

  const doPreview = async () => {
    const names = parseNames(text);
    if (!names.length) { setMsg(tr('Paste at least one name.')); return; }
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/api/coach-attendance/attendance/bulk-paste', {
        date: selDate, status, names, dryRun: true,
      });
      setPreview(r.data);
    } catch (e) {
      setMsg(e?.response?.data?.error || 'Could not build preview.');
    } finally {
      setBusy(false);
    }
  };

  const doApply = async () => {
    const names = parseNames(text);
    if (!names.length) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/api/coach-attendance/attendance/bulk-paste', {
        date: selDate, status, names, dryRun: false,
      });
      // The server now returns the TRUE per-row result (marked vs skipped), so we
      // display it as-is rather than assuming the plan succeeded.
      setApplied(r.data);
      setMsg(tr("✓ Marked {created} student(s) as {status} on {selDate}.", { created: r.data.created, status: status, selDate: selDate }));
      setPreview(null);
      setText('');
      onApplied && onApplied();   // refresh the live attendance rows + summary below
    } catch (e) {
      setMsg(e?.response?.data?.error || 'Could not apply.');
    } finally {
      setBusy(false);
    }
  };

  const s = preview?.summary;

  const resultTable = (rows) => (
    <div className="cap-table-wrap">
      <table className="cap-table cap-table-narrow">
        <thead><tr><th>{tr("Pasted")}</th><th>{tr("Matched student")}</th><th>{tr("Result")}</th></tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const meta = OUTCOME_META[r.outcome] || { label: r.outcome, tone: 'muted', icon: '•' };
            return (
              <tr key={i}>
                <td>{r.input}</td>
                <td>{r.studentName || <span className="cap-muted">—</span>}</td>
                <td className="cap-outcome" data-tone={meta.tone}>
                  {meta.icon} {r.message || meta.label}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="cap-paste">
      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm cap-paste-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        {open ? '▾' : '▸'} {tr("📋 Paste names to mark attendance")}
      </button>

      {open && (
        <div className="cap-paste-body">
          <p className="cap-hint">
            {tr("Paste student names (one per line). They’ll be marked")} <strong className="cap-strong">{tr("only for")} {selDate}</strong>.
            Names are matched exactly to a student’s display name or username — anything that doesn’t
            match is shown but never marked. Review the preview before confirming.
          </p>

          {/* Status selector — this box decides the status applied to all pasted names */}
          <div className="cap-seg" role="group" aria-label={tr("Status")}>
            {['Present', 'Absent', 'Catch-up'].map(st => (
              <button key={st} type="button"
                className="cap-seg-btn"
                data-kind={st.toLowerCase().replace('-up', 'up')}
                aria-pressed={status === st}
                onClick={() => { setStatus(st); setPreview(null); setApplied(null); setMsg(''); }}>
                {tr("Paste")} {st} {tr("here")}
              </button>
            ))}
          </div>

          <textarea
            className="ui-textarea cap-paste-text"
            placeholder={tr("Paste {status} names here — one per line\\nAarav Kumar\\npriya_2015\\n…", { status: status })}
            value={text}
            onChange={e => { setText(e.target.value); invalidate(); }}
          />

          {/* Two-step flow hint — Preview first, then Confirm. Keeps coaches from
              thinking "Preview" did the marking (it doesn't — it only shows the plan). */}
          <p className="cap-hint">
            {!preview
              ? <>① <strong className="cap-strong">{tr("Preview match")}</strong> {tr("to check the names → ② then a")} <strong className="cap-strong">Confirm &amp; mark</strong> {tr("button appears to save.")}</>
              : <>{tr("Review the plan below, then click")} <strong className="cap-ok">Confirm &amp; mark</strong> {tr("to actually save it.")}</>}
          </p>

          <div className="cap-actions">
            {!preview ? (
              <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={doPreview}>
                {busy ? tr('Checking…') : tr('🔍 Step 1 — Preview match')}
              </button>
            ) : (
              <>
                <button type="button" className="ui-btn ui-btn-primary" disabled={busy || (s?.willMark ?? 0) === 0} onClick={doApply}>
                  {busy ? tr('Marking…') : tr("✓ Step 2 — Confirm & mark {v0} as {status}", { v0: s?.willMark ?? 0, status: status })}
                </button>
                <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={() => setPreview(null)}>
                  {tr("Edit list")}
                </button>
              </>
            )}
            {msg && <span className="cap-msg" data-tone={msg.startsWith('✓') ? 'ok' : 'no'}>{msg}</span>}
          </div>

          {preview && (
            <div className="cap-paste-result">
              <div className="cap-paste-sum">
                <span className="cap-sum" data-tone="ok">{tr("Will mark:")} <strong>{s.willMark}</strong></span>
                <span className="cap-sum" data-tone="info">{tr("Already:")} <strong>{s.already}</strong></span>
                {s.notFound > 0 && <span className="cap-sum" data-tone="no">{tr("Not found:")} <strong>{s.notFound}</strong></span>}
                {s.ambiguous > 0 && <span className="cap-sum" data-tone="no">{tr("Ambiguous:")} <strong>{s.ambiguous}</strong></span>}
                {s.onBreak > 0 && <span className="cap-sum" data-tone="warn">{tr("On break:")} <strong>{s.onBreak}</strong></span>}
                {s.full > 0 && <span className="cap-sum" data-tone="warn">{tr("Classes full:")} <strong>{s.full}</strong></span>}
                {s.duplicate > 0 && <span className="cap-sum" data-tone="muted">{tr("Duplicates:")} <strong>{s.duplicate}</strong></span>}
              </div>
              {resultTable(preview.results)}
            </div>
          )}

          {/* AFTER applying: show exactly what was written, so the coach has clear
              confirmation without hunting through the player list below. */}
          {applied && (
            <div className="cap-paste-result">
              <div className="cap-done">
                {tr("✓ Done —")} {applied.created} {tr("marked as")} {applied.status} {tr("on")} {applied.date}
              </div>
              {resultTable(applied.results)}
              <p className="cap-hint">
                {tr("These marks are now saved and shown in the list below.")}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: ATTENDANCE
// ════════════════════════════════════════════════════════════════════════════
function TabAttendance() {
  const [selDate, setSelDate]   = useState(todayLocal());
  const [players, setPlayers]   = useState([]);
  const [records, setRecords]   = useState([]);   // records for selDate
  const [saving,  setSaving]    = useState('');   // studentId being saved

  const loadPlayers = useCallback(async () => {
    try {
      const r = await api.get('/api/coach-attendance/players');
      // Show all active students — enrollment (fees/classType) is optional, not a gate
      setPlayers(r.data.filter(p => !p.onBreak));
    } catch {
      setPlayers([]);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    try {
      const r = await api.get(`/api/coach-attendance/attendance/date/${selDate}`);
      setRecords(r.data);
    } catch {
      setRecords([]);
    }
  }, [selDate]);

  useEffect(() => { loadPlayers(); }, [loadPlayers]);
  useEffect(() => { loadRecords(); }, [loadRecords]);

  // Every entry this student has on the selected day, oldest first. A student can
  // have any number (second class, make-up lesson) — same as the admin's Teacher
  // Attendance. Records written before `slot` existed are treated as slot 1.
  const entriesFor = (studentId) =>
    records
      .filter(r => r.studentId.toString() === studentId.toString())
      .sort((a, b) => (a.slot || 1) - (b.slot || 1));

  // Map studentId → name for the confirmation log (records don't carry names).
  const nameFor = (studentId) => {
    const p = players.find(x => x.studentId?.toString() === studentId?.toString());
    return p?.studentName || tr('Student');
  };
  // Entries the coach marked for this date, newest edit first (for the log).
  const markedLog = [...records]
    .filter(r => r.status)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  const fmtEntryTime = (r) => {
    const t = r.updatedAt || r.createdAt;
    if (!t) return '';
    return new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };

  // Add another entry for this student today. Omitting `slot` tells the server to
  // append the next one, so pressing "+ Present" twice logs two classes rather
  // than overwriting the first — exactly how the admin's Teacher Attendance works.
  const addEntry = async (studentId, status) => {
    setSaving(`${studentId}-add`);
    try {
      await api.post('/api/coach-attendance/attendance/mark', { studentId, date: selDate, status });
      await loadRecords();
    } catch (e) {
      alert(e?.response?.data?.error || 'Error marking attendance');
    } finally {
      setSaving('');
    }
  };

  // Remove one entry (the × on a chip).
  const removeEntry = async (studentId, recordId) => {
    setSaving(`${studentId}-del`);
    try {
      await api.delete(`/api/coach-attendance/attendance/${recordId}`);
      await loadRecords();
    } catch (e) {
      alert(e?.response?.data?.error || 'Error removing entry');
    } finally {
      setSaving('');
    }
  };

  const istNow = new Date().toLocaleString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });   // the coach's own today

  return (
    <div className="cap-stack">
      <div className="cap-card">
        <div className="cap-date-row">
          <div className="ui-field cap-date-field">
            <label className="ui-label" htmlFor="cap-date">{tr("Date")}{MY_TZ ? ` (${MY_TZ})` : ''}</label>
            <input id="cap-date" type="date" className="ui-input" value={selDate}
              onChange={e => setSelDate(e.target.value)} />
          </div>
          <div className="cap-muted">
            Today: <span className="cap-strong">{istNow}</span>
          </div>
        </div>

        {/* Paste-to-mark: paste a list of names, preview the plan, then apply.
            Marks ONLY the selected date above. Nothing is written until you
            review the preview and click Confirm. */}
        <PasteMarker selDate={selDate} onApplied={loadRecords} />
      </div>

      {!players.length ? (
        <div className="cap-card">
          <div className="ui-empty cap-empty">
            <div className="ui-empty-icon" aria-hidden="true">📝</div>
            <div className="ui-empty-title">{tr("No students found. Add students in the main Coach Dashboard, then come back here.")}</div>
          </div>
        </div>
      ) : (
        <div className="cap-card">
          <h3 className="cap-card-title">{tr("Mark Attendance —")} {new Date(selDate + 'T00:00:00').toLocaleDateString('en-IN', { dateStyle: 'full' })}</h3>
          <div className="cap-att-list">
            {players.filter(p => !p.onBreak).map(p => {
              const entries = entriesFor(p.studentId);
              const busy = saving.startsWith(`${p.studentId}-`);
              return (
                <div key={p._id} className="cap-att-row" data-marked={entries.length ? '1' : undefined}>
                  <div className="cap-att-who">
                    <div className="cap-att-avatar">{(p.studentName || '?')[0].toUpperCase()}</div>
                    <div className="cap-att-name">{p.studentName}</div>
                  </div>

                  <div className="cap-att-mark">
                    {/* One set of buttons. Each press ADDS an entry for today. */}
                    <div className="cap-att-btns">
                      {['Present', 'Absent', 'Catch-up'].map(s => (
                        <button key={s} type="button" disabled={busy}
                          className="cap-att-btn"
                          data-kind={s.toLowerCase().replace('-up', 'up')}
                          onClick={() => addEntry(p.studentId, s)}>
                          + {s}
                        </button>
                      ))}
                      {busy && <span className="ui-spinner cap-att-busy" aria-label={tr("Saving…")} />}
                    </div>

                    {/* Today's entries — a chip per class, with a × to remove it. */}
                    {entries.length > 0 && (
                      <div className="cap-att-entries">
                        {entries.map(r => (
                          <span key={r._id} className="cap-att-chip">
                            <StatusBadge s={r.status} />
                            <span className="cap-att-chip-time">
                              {new Date(r.createdAt || r.date).toLocaleTimeString('en-IN', {
                                hour: '2-digit', minute: '2-digit',
                              })}
                            </span>
                            <button type="button" className="cap-att-chip-x" title={tr("Remove this entry")}
                              aria-label={tr("Remove this entry")}
                              disabled={busy}
                              onClick={() => removeEntry(p.studentId, r._id)}>×</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="cap-att-summary">
            <span>{tr("Present:")} <strong className="cap-td-present">{records.filter(r => r.status === 'Present').length}</strong></span>
            <span>{tr("Absent:")} <strong className="cap-td-absent">{records.filter(r => r.status === 'Absent').length}</strong></span>
            <span>{tr("Catch-up:")} <strong className="cap-td-catchup">{records.filter(r => r.status === 'Catch-up').length}</strong></span>
          </div>

          {/* Confirmation log — what you marked for this date + when you entered it,
              so you can double-check attendance was recorded correctly. */}
          {markedLog.length > 0 && (
            <div className="cap-att-log">
              <h4 className="cap-h4">{tr("✓ Marked entries for this date")}</h4>
              <div className="cap-table-wrap">
                <table className="cap-table cap-table-narrow">
                  <thead><tr>
                    <th>{tr("Student")}</th>
                    <th>{tr("Status")}</th>
                    <th>{"Class"}</th>
                    <th>{tr("Entered")}</th>
                  </tr></thead>
                  <tbody>
                    {markedLog.map(r => (
                      <tr key={r._id}>
                        <td className="cap-td-player">{nameFor(r.studentId)}</td>
                        <td><StatusBadge s={r.status} /></td>
                        <td>{tr("Class")} {r.slot || 1}</td>
                        <td className="cap-muted">{fmtEntryTime(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: PAYMENTS
// ════════════════════════════════════════════════════════════════════════════
function TabPayments() {
  const [players,  setPlayers]  = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving,   setSaving]   = useState(false);
  const [msg,      setMsg]      = useState('');
  const [filterP,  setFilterP]  = useState('');

  const [form, setForm] = useState({
    studentId: '', amount: '', currency: 'INR',
    datePaid: todayLocal(), fromDate: '', untilDate: '', notes: ''
  });

  const load = async () => {
    setLoading(true);
    try {
      const [pr, pl] = await Promise.all([
        api.get('/api/coach-attendance/payments'),
        api.get('/api/coach-attendance/players')
      ]);
      setPayments(pr.data);
      // Every enrolled player, on break or not — going on break sets `onBreak`
      // but leaves `enrolled` true, so break students stay in this list and
      // playerName() can still resolve them for the break payments table.
      setPlayers(pl.data.filter(p => p.enrolled));
    } catch {
      setPayments([]);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  // Active roster drives the "Add payment" form and the filter dropdown — you
  // don't normally record a new payment against a student who's on break.
  const activePlayers = players.filter(p => !p.onBreak);
  const breakPlayers  = players.filter(p => p.onBreak);
  const breakIds = new Set(breakPlayers.map(p => p.studentId.toString()));

  const playerName = (id) => {
    const p = players.find(x => x.studentId.toString() === id.toString());
    return p ? p.studentName : id;
  };

  // Bring a student back from break. They reappear in the Players tab and can be
  // marked present again. Lives here because break students are only listed here.
  const rejoin = async (linkId) => {
    try {
      await api.put(`/api/coach-attendance/players/${linkId}/rejoin`);
      await load();
    } catch (e) {
      alert(e?.response?.data?.error || 'Could not rejoin player');
    }
  };

  const handleAdd = async () => {
    if (!form.studentId || !form.amount || !form.datePaid || !form.fromDate || !form.untilDate) {
      setMsg(tr('All fields required.')); return;
    }
    setSaving(true); setMsg('');
    try {
      await api.post('/api/coach-attendance/payments', form);
      setMsg(tr('Payment saved!'));
      setShowForm(false);
      setForm({ studentId: '', amount: '', currency: 'INR', datePaid: todayLocal(), fromDate: '', untilDate: '', notes: '' });
      await load();
    } catch (e) {
      setMsg(e?.response?.data?.error || 'Error');
    } finally {
      setSaving(false);
    }
  };

  const del = async (id) => {
    if (!window.confirm(tr('Delete this payment record?'))) return;
    try {
      await api.delete(`/api/coach-attendance/payments/${id}`);
      await load();
    } catch (e) {
      alert(e?.response?.data?.error || 'Error');
    }
  };

  const filtered = filterP
    ? payments.filter(p => p.studentId.toString() === filterP)
    : payments;

  // Split so a student on break doesn't muddle the active roster's history.
  const activePayments = filtered.filter(p => !breakIds.has(p.studentId.toString()));
  const breakPayments  = filtered.filter(p =>  breakIds.has(p.studentId.toString()));

  return (
    <div className="cap-stack">
      <div className="cap-note-box">
        💰 <strong className="cap-strong">{tr("Parents pay you directly.")}</strong> {tr("In ChessNexus you simply track and verify these")}{' '}
        payments yourself — the payment stays entirely between you and the parent. It goes straight to
        your account: no middleman, no delays, no deductions.
      </div>
      <div className="cap-toolbar">
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => { setShowForm(s => !s); setMsg(''); }} aria-expanded={showForm}>
          {showForm ? tr('✕ Cancel') : tr('+ Add Payment')}
        </button>
        <select className="ui-select cap-filter" value={filterP} aria-label={tr("All Students")}
          onChange={e => setFilterP(e.target.value)}>
          <option value="">{tr("All Students")}</option>
          {players.map(p => (
            <option key={p._id} value={p.studentId}>
              {p.studentName}{p.onBreak ? tr(' (on break)') : ''}
            </option>
          ))}
        </select>
      </div>

      {showForm && (
        <div className="cap-card" data-open="1">
          <h3 className="cap-card-title">{tr("Record Payment")}</h3>
          <div className="cap-form-grid">
            <div className="ui-field">
              <label className="ui-label">{tr("Student *")}</label>
              <select className="ui-select" value={form.studentId}
                onChange={e => {
                  const p = players.find(x => x.studentId.toString() === e.target.value);
                  setForm(f => ({ ...f, studentId: e.target.value, currency: p?.currency || f.currency, amount: p?.fees || f.amount }));
                }}>
                <option value="">{tr("Select student…")}</option>
                {activePlayers.map(p => <option key={p._id} value={p.studentId}>{p.studentName}</option>)}
              </select>
            </div>
            <div className="ui-field">
              <label className="ui-label">{tr("Amount *")}</label>
              <div className="cap-money">
                <select className="ui-select cap-cur" value={form.currency} aria-label={tr("Currency")}
                  onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                  <option>{"INR"}</option><option>{"USD"}</option><option>{"EUR"}</option><option>{"GBP"}</option>
                </select>
                <input type="number" className="ui-input" min="0" placeholder="0" value={form.amount}
                  onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
              </div>
            </div>
            <div className="ui-field">
              <label className="ui-label">{tr("Date Paid *")}</label>
              <input type="date" className="ui-input" value={form.datePaid}
                onChange={e => setForm(f => ({ ...f, datePaid: e.target.value }))} />
            </div>
            <div className="ui-field">
              <label className="ui-label">{tr("Covers From *")}</label>
              <input type="date" className="ui-input" value={form.fromDate}
                onChange={e => setForm(f => ({ ...f, fromDate: e.target.value }))} />
            </div>
            <div className="ui-field">
              <label className="ui-label">{tr("Covers Until *")}</label>
              <input type="date" className="ui-input" value={form.untilDate}
                onChange={e => setForm(f => ({ ...f, untilDate: e.target.value }))} />
            </div>
            <div className="ui-field">
              <label className="ui-label">{tr("Notes")}</label>
              <input type="text" className="ui-input" placeholder={tr("Optional note")} value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="cap-actions">
            <button type="button" className="ui-btn ui-btn-primary" disabled={saving} onClick={handleAdd}>
              {saving ? tr('Saving…') : tr('✓ Save Payment')}
            </button>
            {msg && <span className="cap-msg" data-tone={msg.includes('!') ? 'ok' : 'no'}>{msg}</span>}
          </div>
        </div>
      )}
      {!showForm && msg && <div className={`ui-alert ${msg.includes('!') ? 'ui-alert-success' : 'ui-alert-error'}`}>{msg}</div>}

      {/* All payments from the active roster. */}
      <div className="cap-card">
        <h3 className="cap-card-title">{tr("Payment History")}</h3>
        {loading ? <p className="cap-muted">{tr("Loading…")}</p> : !activePayments.length ? (
          <p className="cap-muted">{tr("No payment records found.")}</p>
        ) : (
          <PaymentTable rows={activePayments} playerName={playerName} onDelete={del} />
        )}
      </div>

      {/* Students on break, and any payments they made. Kept separate so the
          active roster's history stays clean. */}
      {!loading && breakPlayers.length > 0 && (
        <div className="cap-card">
          <h3 className="cap-card-title">{tr("⏸ Students on break")}</h3>

          <div className="cap-table-wrap">
            <table className="cap-table">
              <thead><tr>
                <th>{tr("Student")}</th><th>{tr("Classes/mo")}</th><th>{tr("Fee")}</th><th>{tr("Type")}</th><th>{tr("Since")}</th>
                <th className="cap-th-right">{tr("Actions")}</th>
              </tr></thead>
              <tbody>
                {breakPlayers.map(p => (
                  <tr key={p._id}>
                    <td><span className="cap-td-player">{p.studentName}</span></td>
                    <td>{p.classesPerMonth}</td>
                    <td>{p.currency} {(p.fees || 0).toLocaleString()}</td>
                    <td>{p.classType || tr('Private')}</td>
                    <td>{p.enrollmentDate ? fmtDate(p.enrollmentDate) : <span className="cap-muted">—</span>}</td>
                    <td>
                      <div className="cap-row-actions">
                        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => rejoin(p._id)}>{tr("Rejoin")}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="cap-h4">
            {tr("Payments from students on break")}
          </h4>
          {!breakPayments.length ? (
            <p className="cap-muted">{tr("No payments recorded for students on break.")}</p>
          ) : (
            <PaymentTable rows={breakPayments} playerName={playerName} onDelete={del} />
          )}
        </div>
      )}
    </div>
  );
}

// Shared payment table — used for both the active roster and students on break.
function PaymentTable({ rows, playerName, onDelete }) {
  return (
    <div className="cap-table-wrap">
      <table className="cap-table">
        <thead><tr>
          <th>{tr("Student")}</th><th>{tr("Amount")}</th><th>{tr("Date Paid")}</th>
          <th>{tr("Covers From")}</th><th>{tr("Covers Until")}</th><th>{tr("Notes")}</th><th><span className="cap-sr">{tr("Actions")}</span></th>
        </tr></thead>
        <tbody>
          {rows.map(p => (
            <tr key={p._id}>
              <td className="cap-td-player">{playerName(p.studentId)}</td>
              <td className="cap-amount">{p.currency} {p.amount.toLocaleString()}</td>
              <td>{fmtDate(p.datePaid)}</td>
              <td>{fmtDate(p.fromDate)}</td>
              <td>{fmtDate(p.untilDate)}</td>
              <td className="cap-td-notes">{p.notes || '—'}</td>
              <td className="cap-td-right">
                <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => onDelete(p._id)}>{tr("Del")}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: REQUESTS
// ════════════════════════════════════════════════════════════════════════════
function TabRequests() {
  const [requests, setRequests] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [filter,   setFilter]   = useState('pending');
  const [acting,   setActing]   = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const params = filter !== 'all' ? `?status=${filter}` : '';
      const r = await api.get(`/api/coach-attendance/requests${params}`);
      setRequests(r.data);
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [filter]);

  const resolve = async (id, status) => {
    setActing(id);
    try {
      await api.put(`/api/coach-attendance/requests/${id}`, { status });
      await load();
    } catch (e) {
      alert(e?.response?.data?.error || 'Error');
    } finally {
      setActing('');
    }
  };

  return (
    <div className="cap-stack">
      <div className="cap-seg" role="group" aria-label={tr("Status")}>
        {['pending', 'approved', 'rejected', 'all'].map(s => (
          <button key={s} type="button" className="cap-seg-btn" aria-pressed={filter === s}
            onClick={() => setFilter(s)}>
            {s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      <div className="cap-card">
        {loading ? <p className="cap-muted">{tr("Loading…")}</p> : !requests.length ? (
          <div className="ui-empty cap-empty">
            <div className="ui-empty-icon" aria-hidden="true">📋</div>
            <div className="ui-empty-title">{tr("No")} {filter !== 'all' ? filter : ''} {tr("payment requests.")}</div>
          </div>
        ) : (
          <div className="cap-req-list">
            {requests.map(r => (
              <div key={r._id} className="cap-req-item" data-status={r.status}>
                <div className="cap-req-info">
                  <div className="cap-req-name">{r.studentName}</div>
                  <div className="cap-req-detail">
                    <strong className="cap-amount">{r.currency} {r.amount.toLocaleString()}</strong>
                    {r.forMonth && ` · ${r.forMonth}`}
                    {r.message && <span className="cap-muted"> · "{r.message}"</span>}
                  </div>
                  {(r.fromDate || r.untilDate || r.paidDate) && (
                    <div className="cap-sub-line">
                      {(r.fromDate || r.untilDate) && (
                        <>{tr("Period:")} {r.fromDate ? fmtDate(r.fromDate) : '—'} – {r.untilDate ? fmtDate(r.untilDate) : '—'}</>
                      )}
                      {r.paidDate && <> · Paid {fmtDate(r.paidDate)}</>}
                    </div>
                  )}
                  <div className="cap-sub-line">{tr("Submitted")} {fmtMoment(r.createdAt)}</div>
                </div>
                <div className="cap-req-actions">
                  <span className="cap-badge" data-tone={r.status === 'pending' ? 'warn' : r.status === 'approved' ? 'ok' : 'no'}>
                    {r.status}
                  </span>
                  {r.status === 'pending' && (
                    <>
                      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={acting === r._id}
                        onClick={() => resolve(r._id, 'approved')}>{tr("Approve")}</button>
                      <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" disabled={acting === r._id}
                        onClick={() => resolve(r._id, 'rejected')}>{tr("Reject")}</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAB: HISTORY
// ════════════════════════════════════════════════════════════════════════════
function TabHistory() {
  const [players, setPlayers]   = useState([]);
  const [selId,   setSelId]     = useState('');
  const [history, setHistory]   = useState([]);
  const [loading, setLoading]   = useState(false);

  useEffect(() => {
    api.get('/api/coach-attendance/players')
      .then(r => setPlayers(r.data.filter(p => p.enrolled)))
      .catch(() => {});
  }, []);

  const load = async (sid) => {
    setLoading(true);
    try {
      const r = await api.get(`/api/coach-attendance/attendance/history/${sid}?limit=90`);
      setHistory(r.data);
    } catch {
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  const onSelect = (e) => {
    const sid = e.target.value;
    setSelId(sid);
    if (sid) load(sid);
    else setHistory([]);
  };

  const selPlayer = players.find(p => p.studentId.toString() === selId);

  // Group by month
  const grouped = {};
  for (const rec of history) {
    const d = new Date(rec.date);   // a calendar date stored at 00:00 UTC: read it in UTC
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(rec);
  }

  return (
    <div className="cap-stack">
      <div className="ui-field cap-hist-pick">
        <label className="ui-label" htmlFor="cap-hist-sel">{tr("Select Student")}</label>
        <select id="cap-hist-sel" className="ui-select" value={selId} onChange={onSelect}>
          <option value="">{tr("Choose a student…")}</option>
          {players.map(p => <option key={p._id} value={p.studentId}>{p.studentName}</option>)}
        </select>
      </div>

      {selPlayer && (
        <div className="cap-card">
          <div className="cap-facts">
            <div className="cap-fact"><span className="cap-fact-label">{tr("Student:")}</span> <strong className="cap-strong">{selPlayer.studentName}</strong></div>
            <div className="cap-fact"><span className="cap-fact-label">{tr("Classes/mo:")}</span> <strong className="cap-strong">{selPlayer.classesPerMonth}</strong></div>
            <div className="cap-fact"><span className="cap-fact-label">{tr("Type:")}</span> <strong className="cap-strong">{selPlayer.classType}</strong></div>
            {selPlayer.enrollmentDate && <div className="cap-fact"><span className="cap-fact-label">{tr("Since:")}</span> <strong className="cap-strong">{fmtDate(selPlayer.enrollmentDate)}</strong></div>}
          </div>
        </div>
      )}

      {loading && <p className="cap-muted">{tr("Loading…")}</p>}

      {!loading && !selId && (
        <div className="cap-card">
          <div className="ui-empty cap-empty">
            <div className="ui-empty-icon" aria-hidden="true">📚</div>
            <div className="ui-empty-title">{tr("Choose a student…")}</div>
          </div>
        </div>
      )}

      {!loading && selId && !history.length && (
        <p className="cap-muted">{tr("No attendance records found for this student.")}</p>
      )}

      {Object.entries(grouped).sort((a, b) => b[0].localeCompare(a[0])).map(([key, recs]) => {
        const [y, m] = key.split('-');
        const present  = recs.filter(r => r.status === 'Present').length;
        const absent   = recs.filter(r => r.status === 'Absent').length;
        const catchUp  = recs.filter(r => r.status === 'Catch-up').length;

        return (
          <div key={key} className="cap-card">
            <div className="cap-hist-month-hdr">
              <span className="cap-hist-month">{monthName(y, m)}</span>
              <span className="cap-td-present">{present}P</span>
              <span className="cap-td-absent">{absent}A</span>
              <span className="cap-td-catchup">{catchUp}C</span>
            </div>
            <div className="cap-hist-grid">
              {recs.sort((a, b) => new Date(a.date) - new Date(b.date)).map(rec => (
                <div key={rec._id} className="cap-hist-cell" data-s={rec.status.toLowerCase().replace('-', '')}>
                  <div className="cap-hist-day">{new Date(rec.date).getUTCDate()}</div>
                  <div className="cap-hist-s">{rec.status === 'Catch-up' ? 'CU' : rec.status.charAt(0)}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
