// pages/academy/AcademyDashboard.jsx — /academy/overview
// KPI cards + two graphs, with a week / month / last-3-months toggle. The
// coaches table + join link + join requests live on the Coaches page.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend } from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import api from '../../api';
import ExpiryReminder from '../../components/ExpiryReminder';
import '../../css/academy.css';
import { useChartTheme, chartBaseOptions } from '../../lib/chartTheme';
import { withAlpha } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend);

const PERIODS = [
  { key: 'week', label: tr('This week') },
  { key: 'month', label: tr('This month') },
  { key: '3mo', label: tr('Last 3 months') },
];

// Shorten bucket labels for the x-axis.
//   month grain (3mo)  2026-07     → "Jul"
//   week grain (month) 2026-07-16  → "wk 16/7" (the week's start date)
//   day grain (week)   2026-07-16  → "16/7"
function shortLabel(label, grain) {
  if (grain === 'month') {
    const [y, m] = label.split('-');
    return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'short' });
  }
  const [, m, d] = label.split('-');
  return grain === 'week' ? tr("wk {v0}/{v1}", { v0: Number(d), v1: Number(m) }) : `${Number(d)}/${Number(m)}`;
}

export default function AcademyDashboard() {
  // Chart.js cannot resolve var(--token) on canvas; these are the resolved
  // theme colours, re-read whenever the theme changes.
  const chartColors = useChartTheme();
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState('month');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [leaveReqs, setLeaveReqs] = useState([]);
  const [periodEnd, setPeriodEnd] = useState(null);

  const load = async (p = period) => {
    setLoading(true); setErr('');
    try {
      const res = await api.get('/api/academy/overview', { params: { period: p } });
      setData(res.data);
      if (res.data?.isOwner) {
        api.get('/api/academy/leave-requests').then(r => setLeaveReqs(r.data?.requests || [])).catch(() => setLeaveReqs([]));
        api.get('/api/academy/me').then(r => setPeriodEnd(r.data?.academy?.currentPeriodEnd || null)).catch(() => {});
      }
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load the academy overview.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const releaseCoach = async (coachId, name) => {
    if (!window.confirm(tr("Release {name} as an individual coach? They'll revert to the free plan (keeping their students) and leave your academy.", { name: name }))) return;
    try {
      await api.delete(`/api/academy/members/${coachId}`);
      setMsg(tr("{name} released as an individual coach.", { name: name }));
      setLeaveReqs(rs => rs.filter(r => r.coachId !== coachId));
      load();
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not release the coach.');
    }
  };

  const changePeriod = (p) => { setPeriod(p); load(p); };

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-wrap">{children}</div>
    </section>
  );

  if (loading && !data) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading overview…")}</div>);
  if (err && !data) return frame(<div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>);
  if (!data) return null;

  const { academy, kpis, graphs } = data;
  const grain = graphs?.grain || 'day';
  const labels = (graphs?.students || []).map(p => shortLabel(p.label, grain));
  const col = (arr) => (arr || []).map(p => p.count);
  // Canvas colours come from the active theme (Chart.js can't read var()).
  const c = chartColors;
  const base = chartBaseOptions(c);
  const chartOpts = {
    ...base,
    plugins: { ...base.plugins, legend: { display: false } },
    scales: { x: base.scales.x, y: { ...base.scales.y, beginAtZero: true, ticks: { ...base.scales.y.ticks, precision: 0 } } },
  };
  const stackedOpts = {
    ...base,
    plugins: { ...base.plugins, legend: { display: true, position: 'bottom', labels: { color: c.text, boxWidth: 12, usePointStyle: true, font: { size: 11 } } } },
    scales: { x: { ...base.scales.x, stacked: true }, y: { ...base.scales.y, stacked: true, beginAtZero: true, ticks: { ...base.scales.y.ticks, precision: 0 } } },
  };
  const barData = { labels, datasets: [{ label: tr('Students joined'), data: col(graphs?.students), backgroundColor: withAlpha(c.accent, 0.65), hoverBackgroundColor: c.accent, borderRadius: 6 }] };
  const lineData = { labels, datasets: [{ label: tr('Classes'), data: col(graphs?.classes), borderColor: c.success, backgroundColor: c.successFill, pointBackgroundColor: c.success, fill: true, tension: 0.3 }] };
  const activityData = { labels, datasets: [{ label: tr('Activities'), data: col(graphs?.activities), backgroundColor: withAlpha(c.accent2, 0.65), hoverBackgroundColor: c.accent2, borderRadius: 6 }] };
  const fee = graphs?.feeRequests || {};
  const feeData = {
    labels,
    datasets: [
      { label: tr('Pending'), data: col(fee.pending), backgroundColor: withAlpha(c.warning, 0.75), stack: 'f' },
      { label: tr('Paid'), data: col(fee.approved), backgroundColor: withAlpha(c.success, 0.75), stack: 'f' },
      { label: tr('Rejected'), data: col(fee.rejected), backgroundColor: withAlpha(c.danger, 0.65), stack: 'f' },
    ],
  };
  const periodLabel = PERIODS.find(p => p.key === period)?.label.toLowerCase() || 'this month';
  const coachWord = (n) => `${tr("coach")}${n === 1 ? '' : 'es'}`;

  const CHARTS = [
    { key: 'students', icon: '🎓', title: tr("Students joined ("), chart: <Bar data={barData} options={chartOpts} /> },
    { key: 'classes', icon: '🎥', title: tr("Classes taken ("), chart: <Line data={lineData} options={chartOpts} /> },
    { key: 'activities', icon: '🏁', title: tr("Coach activities ("), chart: <Bar data={activityData} options={chartOpts} /> },
    { key: 'fees', icon: '💰', title: tr("Fee requests by status ("), chart: <Bar data={feeData} options={stackedOpts} /> },
  ];

  return frame(
    <>
      <header className="acad-top">
        <div className="acad-top-text">
          <h1 className="acad-h1"><span className="acad-h1-icon" aria-hidden="true">🏛️</span>{academy.name}</h1>
          <p className="acad-sub">{tr("Academy code:")} <strong>{academy.academyCode}</strong></p>
        </div>
        <div className="acad-seg" role="group" aria-label={tr("Period")}>
          {PERIODS.map(p => (
            <button key={p.key} type="button" className="acad-seg-btn" aria-pressed={period === p.key} onClick={() => changePeriod(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {data.isOwner && periodEnd && (
        <ExpiryReminder
          daysRemaining={Math.max(0, Math.ceil((new Date(periodEnd).getTime() - Date.now()) / 86400000))}
          what="academy plan"
          to="/academy/billing"
          ctaLabel="Renew plan"
        />
      )}

      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

      {/* New coaches requesting to join — act on the Coaches page */}
      {data.isOwner && data.pendingRequests > 0 && (
        <div className="acad-req" data-tone="accent">
          <div className="acad-req-row">
            <span className="acad-req-who">🔔 <strong>{data.pendingRequests}</strong> {coachWord(data.pendingRequests)} {tr("requesting to join your academy")}</span>
            <Link to="/academy/coaches" className="ui-btn ui-btn-sm ui-btn-primary">{tr("Review →")}</Link>
          </div>
        </div>
      )}

      {/* Coaches who asked to leave (become individual) — review + release */}
      {data.isOwner && leaveReqs.length > 0 && (
        <div className="acad-req">
          <h3 className="acad-req-h">🔔 <strong>{leaveReqs.length}</strong> {coachWord(leaveReqs.length)} {tr("asked to become individual")}</h3>
          {leaveReqs.map(r => (
            <div key={r.id} className="acad-req-row">
              <span className="acad-req-who"><strong>{r.name}</strong> {tr("— wants to leave your academy")}</span>
              <div className="acad-req-btns">
                <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => releaseCoach(r.coachId, r.name)}>{tr("Release")}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* KPI cards */}
      <div className="acad-kpis">
        <div className="acad-kpi"><div className="acad-kpi-v">{kpis.totalCoaches}</div><div className="acad-kpi-l">{tr("Coaches")}</div></div>
        <div className="acad-kpi"><div className="acad-kpi-v">{kpis.totalStudents}</div><div className="acad-kpi-l">{tr("Students")}</div></div>
        <div className="acad-kpi"><div className="acad-kpi-v">{kpis.studentsJoinedInPeriod}</div><div className="acad-kpi-l">{tr("Joined")} {periodLabel}</div></div>
        <div className="acad-kpi"><div className="acad-kpi-v">{kpis.classesInPeriod}</div><div className="acad-kpi-l">{tr("Classes")} {periodLabel}</div></div>
      </div>

      {/* Graphs */}
      <div className="acad-charts">
        {CHARTS.map(ch => (
          <div key={ch.key} className="acad-card">
            <h3 className="acad-h2">
              <span className="acad-h-icon" aria-hidden="true">{ch.icon}</span>
              <span>{ch.title.replace(/\s*\($/, '')} <span className="acad-chart-period">· {periodLabel}</span></span>
            </h3>
            <div className="acad-chart">{ch.chart}</div>
          </div>
        ))}
      </div>
    </>
  );
}
