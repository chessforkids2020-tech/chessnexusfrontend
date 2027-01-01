// pages/academy/AcademyCoachDetail.jsx — /academy/coaches/:coachId
//
// Everything the academy head needs about ONE member coach: profile, roster,
// and month-by-month attendance / classes / fees / activity as calendars.
//
// One request feeds the whole page (/api/academy/coach/:id/detail?month=YYYY-MM),
// so switching month is a single fetch rather than one per panel.
import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const thisMonthKey = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const shiftMonth = (key, delta) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');

const CURRENCY_SYMBOL = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', AED: 'د.إ', SGD: 'S$' };

// Money held per currency. Currencies are listed side by side rather than
// summed — ₹ and $ cannot be added into one honest number.
const fmtMoney = (byCurrency) => {
  const by = byCurrency || {};
  const codes = Object.keys(by).filter(k => by[k] > 0);
  if (codes.length === 0) return '—';
  return codes.map(c => `${CURRENCY_SYMBOL[c] || c + ' '}${by[c].toLocaleString()}`).join(' + ');
};

// INR and USD as fixed compartments (matching the coaches table), with any
// other currency the coach actually used appended rather than dropped.
const FEE_COLUMNS = ['INR', 'USD'];
const MoneyCells = ({ byCurrency }) => {
  const by = byCurrency || {};
  const others = Object.keys(by).filter(k => !FEE_COLUMNS.includes(k) && by[k] > 0);
  return (
    <div className="acad-fee-cells">
      {FEE_COLUMNS.map(code => (
        <div key={code} className="acad-fee-cell" data-empty={by[code] ? undefined : ''}>
          <span className="acad-fee-cell-cur">{code}</span>
          <span className="acad-fee-cell-amt">
            {by[code] ? `${CURRENCY_SYMBOL[code]}${by[code].toLocaleString()}` : '—'}
          </span>
        </div>
      ))}
      {others.map(code => (
        <div key={code} className="acad-fee-cell">
          <span className="acad-fee-cell-cur">{code}</span>
          <span className="acad-fee-cell-amt">{CURRENCY_SYMBOL[code] || ''}{by[code].toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
};

// A month grid. `render(dayKey)` returns the cell's label + tone (and, for
// classes, an intensity level 1–4), so the same component draws attendance,
// classes, fees and activity. Colours live in css/academy.css (data-tone).
function MonthCalendar({ title, month, daysInMonth, firstWeekday, render, legend }) {
  const [y, m] = month.split('-').map(Number);
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(<div key={`b${i}`} className="acad-cal-cell acad-cal-blank" />);
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const { label, tone, level, title: cellTitle } = render(key) || {};
    cells.push(
      <div key={key} className="acad-cal-cell" title={cellTitle || key} data-tone={tone} data-level={level}>
        <span className="acad-cal-day">{day}</span>
        {label ? <span className="acad-cal-val">{label}</span> : null}
      </div>
    );
  }
  return (
    <div className="acad-cal">
      <div className="acad-cal-head">{title}</div>
      <div className="acad-cal-grid">
        {WEEKDAYS.map((d, i) => <div key={`w${i}`} className="acad-cal-wd">{d}</div>)}
        {cells}
      </div>
      {legend && <div className="acad-cal-legend">{legend}</div>}
    </div>
  );
}

// Simple horizontal bar (native <progress>) — no chart library on this page.
function Bar({ label, value, max, tone }) {
  return (
    <div className="acad-bar-row">
      <span className="acad-bar-label">{label}</span>
      <progress className="acad-bar" data-tone={tone} value={value} max={Math.max(1, max)} aria-label={label} />
      <span className="acad-bar-val">{value}</span>
    </div>
  );
}

export default function AcademyCoachDetail() {
  const { coachId } = useParams();
  const navigate = useNavigate();
  const [month, setMonth] = useState(thisMonthKey());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const res = await api.get(`/api/academy/coach/${coachId}/detail`, { params: { month } });
      setData(res.data);
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load this coach.');
    } finally { setLoading(false); }
  }, [coachId, month]);
  useEffect(() => { load(); }, [load]);

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-wrap">{children}</div>
    </section>
  );

  if (loading && !data) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading coach…")}</div>);
  if (err && !data) return frame(
    <>
      <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>
      <button type="button" className="ui-btn ui-btn-secondary acad-back" onClick={() => navigate('/academy/coaches')}>{tr("← Back to coaches")}</button>
    </>
  );
  if (!data) return null;

  const { coach, totals, calendars, students, fees, daysInMonth, firstWeekday } = data;
  const [yy, mm] = month.split('-').map(Number);
  const maxClasses = Math.max(1, ...Object.values(calendars.classesByDay || {}));
  const marked = totals.present + totals.absent + totals.catchup;
  const FEE_TONE = { approved: 'ok', rejected: 'bad' };

  return frame(
    <>
      <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost acad-back" onClick={() => navigate('/academy/coaches')}>
        {tr("← All coaches")}
      </button>

      {/* ── Profile ── */}
      <header className="acad-hero">
        {coach.photo
          ? <img src={coach.photo} alt="" className="acad-photo" />
          : <div className="acad-photo" data-none="" aria-hidden="true">{(coach.name || '?')[0].toUpperCase()}</div>}
        <div className="acad-hero-text">
          <h1 className="acad-h1">
            <span>
              {coach.title ? <span className="acad-hero-title">{coach.title}</span> : null}
              {coach.name}
              {coach.verified && <span className="acad-verified" title={tr("Verified")}>✓</span>}
            </span>
          </h1>
          <p className="acad-sub">
            @{coach.username}
            {coach.country ? ` · ${coach.country}` : ''}
            {coach.fideRating ? tr(" · FIDE {fideRating}", { fideRating: coach.fideRating }) : ''}
          </p>
          {coach.languages?.length > 0 && (
            <div className="acad-tags">
              {coach.languages.map(l => <span key={l} className="acad-tag">🗣 {l}</span>)}
            </div>
          )}
          {coach.specialization && <p className="acad-spec">{coach.specialization}</p>}
        </div>
      </header>

      {/* ── Month picker ── */}
      <div className="acad-month-bar">
        <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => setMonth(m => shiftMonth(m, -1))}>{tr("← Prev")}</button>
        <strong className="acad-month-label">{MONTHS[mm - 1]} {yy}</strong>
        <button
          type="button"
          className="ui-btn ui-btn-sm ui-btn-secondary"
          onClick={() => setMonth(m => shiftMonth(m, 1))}
          disabled={month >= thisMonthKey()}
        >
          {tr("Next →")}
        </button>
        {month !== thisMonthKey() && (
          <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost" onClick={() => setMonth(thisMonthKey())}>{tr("This month")}</button>
        )}
      </div>

      {/* ── Headline numbers ── (only the money is coloured; the rest stay plain) */}
      <div className="acad-stats">
        {[
          { label: tr('Students'), value: totals.students, sub: totals.onBreak ? tr("{onBreak} on break", { onBreak: totals.onBreak }) : tr('all active') },
          { label: tr('Classes this month'), value: totals.classes, sub: tr("{classHours}h taught", { classHours: totals.classHours }) },
          { label: tr('Attendance'), value: totals.attendanceRate == null ? '—' : `${totals.attendanceRate}%`, sub: tr("{present} present · {absent} absent", { present: totals.present, absent: totals.absent }) },
          { label: tr('Assignments set'), value: totals.assignments, sub: tr('this month') },
          { label: tr('Fees received'), value: fmtMoney(totals.approvedByCurrency), sub: tr("{feeApproved} approved", { feeApproved: totals.feeApproved }), tone: 'ok' },
        ].map(st => (
          <div key={st.label} className="acad-stat">
            <div className="acad-stat-label">{st.label}</div>
            <div className="acad-stat-value" data-tone={st.tone}>{st.value}</div>
            <div className="acad-stat-sub">{st.sub}</div>
          </div>
        ))}
      </div>

      {/* ── Attendance breakdown ── */}
      <div className="acad-card">
        <h3 className="acad-h2"><span className="acad-h-icon" aria-hidden="true">📊</span>{plain(tr("📊 Attendance —"))} {MONTHS[mm - 1]}</h3>
        {marked === 0 ? (
          <div className="acad-muted">{tr("No attendance marked this month.")}</div>
        ) : (
          <div className="acad-bars">
            <Bar label={tr("Present")}  value={totals.present} max={marked} tone="ok" />
            <Bar label={tr("Absent")}   value={totals.absent}  max={marked} tone="no" />
            <Bar label={tr("Catch-up")} value={totals.catchup} max={marked} tone="warn" />
          </div>
        )}
      </div>

      {/* ── Calendars ── */}
      <div className="acad-cals">
        <MonthCalendar
          title={tr("🗓 Attendance")} month={month} daysInMonth={daysInMonth} firstWeekday={firstWeekday}
          legend="green = present · red = absent · amber = catch-up"
          render={(k) => {
            const c = calendars.attendanceByDay?.[k];
            if (!c) return null;
            // Colour by what dominates the day, so one glance shows problem days.
            const tone = c.absent > c.present ? 'no'
              : c.catchup > 0 && c.present === 0 ? 'warn'
              : 'ok';
            return { label: `${c.present}/${c.present + c.absent + c.catchup}`, tone,
              title: tr("{k}: {present} present, {absent} absent, {catchup} catch-up", { k: k, present: c.present, absent: c.absent, catchup: c.catchup }) };
          }}
        />
        <MonthCalendar
          title={tr("🎥 Classes")} month={month} daysInMonth={daysInMonth} firstWeekday={firstWeekday}
          legend="darker = more classes that day"
          render={(k) => {
            const n = calendars.classesByDay?.[k];
            if (!n) return null;
            const level = Math.min(4, Math.max(1, Math.ceil((n / maxClasses) * 4)));
            return { label: n, tone: 'class', level, title: tr("{k}: {n} class{v2}", { k: k, n: n, v2: n === 1 ? '' : 'es' }) };
          }}
        />
        <MonthCalendar
          title={tr("💰 Fee requests")} month={month} daysInMonth={daysInMonth} firstWeekday={firstWeekday}
          legend="days a parent sent a fee request"
          render={(k) => {
            const n = calendars.feesByDay?.[k];
            if (!n) return null;
            return { label: n, tone: 'fee', title: tr("{k}: {n} fee request{v2}", { k: k, n: n, v2: n === 1 ? '' : 's' }) };
          }}
        />
        <MonthCalendar
          title={tr("📋 Activities set")} month={month} daysInMonth={daysInMonth} firstWeekday={firstWeekday}
          legend="assignments this coach created"
          render={(k) => {
            const n = calendars.activityByDay?.[k];
            if (!n) return null;
            return { label: n, tone: 'warn', title: tr("{k}: {n} assignment{v2}", { k: k, n: n, v2: n === 1 ? '' : 's' }) };
          }}
        />
      </div>

      {/* ── Students ── */}
      <div className="acad-card">
        <h3 className="acad-h2">
          <span className="acad-h-icon" aria-hidden="true">🎓</span>{plain(tr("🎓 Students (")).replace(/\s*\($/, '')}
          <span className="acad-count">{students.length}</span>
        </h3>
        {students.length === 0 ? (
          <div className="acad-muted">{tr("This coach has no students yet.")}</div>
        ) : (
          <div className="acad-table-wrap">
            <table className="acad-table">
              <thead>
                <tr>
                  <th>{tr("Student")}</th><th>{tr("Username")}</th><th>{tr("Batch")}</th>
                  <th>{tr("Joined")}</th><th>{tr("Last active")}</th><th>{tr("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {students.map(st => (
                  <tr key={st.id}>
                    <td className="acad-td-strong">{st.name}</td>
                    <td>{st.username ? `@${st.username}` : '—'}</td>
                    <td>{st.groupTag || '—'}</td>
                    <td className="acad-td-nowrap">{fmtDate(st.joinedAt)}</td>
                    <td className="acad-td-nowrap">{st.lastActivity ? fmtDate(st.lastActivity) : '—'}</td>
                    <td>
                      {st.onBreak
                        ? <span className="acad-pill" data-tone="warn">{tr("On break")}</span>
                        : <span className="acad-pill" data-tone="ok">{tr("Active")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Fee requests ── */}
      <div className="acad-card">
        <h3 className="acad-h2"><span className="acad-h-icon" aria-hidden="true">💰</span>{plain(tr("💰 Fees —"))} {MONTHS[mm - 1]}</h3>

        {/* Received / pending / rejected, with amounts. The coaches list shows
            only "received"; the full picture belongs here. */}
        <div className="acad-fee-split">
          {[
            { key: 'received', label: tr('✅ Received'), amount: totals.approvedByCurrency, n: totals.feeApproved, tone: 'ok' },
            { key: 'pending',  label: tr('⏳ Pending'),  amount: totals.pendingByCurrency,  n: totals.feePending,  tone: 'warn' },
            { key: 'rejected', label: tr('❌ Rejected'), amount: totals.rejectedByCurrency, n: totals.feeRejected, tone: 'bad' },
          ].map(f => (
            <div key={f.key} className="acad-fee-card" data-tone={f.tone}>
              <div className="acad-fee-label">{f.label}</div>
              <MoneyCells byCurrency={f.amount} />
              <div className="acad-fee-count">{f.n} {tr("request")}{f.n === 1 ? '' : 's'}</div>
            </div>
          ))}
        </div>

        {fees.length === 0 ? (
          <div className="acad-muted">{tr("No fee requests this month.")}</div>
        ) : (
          <div className="acad-table-wrap">
            <table className="acad-table">
              <thead>
                <tr><th>{tr("Student")}</th><th>{tr("Amount")}</th><th>{tr("For")}</th><th>{tr("Sent")}</th><th>{tr("Status")}</th></tr>
              </thead>
              <tbody>
                {fees.map((f, i) => (
                  <tr key={i}>
                    <td className="acad-td-strong">{f.studentName || '—'}</td>
                    <td className="acad-td-nowrap">{f.currency} {f.amount}</td>
                    <td>{f.forMonth || '—'}</td>
                    <td className="acad-td-nowrap">{fmtDate(f.createdAt)}</td>
                    <td>
                      <span className="acad-pill acad-pill-cap" data-tone={FEE_TONE[f.status] || 'warn'}>
                        {f.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
