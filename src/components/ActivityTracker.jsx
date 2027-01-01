import React, { useEffect, useState } from 'react';
import api from '../api';
// Styles: css/user-dashboard.css (ud-at-*), loaded by the dashboard page.
import { t as tr } from '../i18n/LanguageContext';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function toUTCDateString(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function buildLastNDays(n) {
  const now = new Date();
  const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = new Date(todayUTC);
    date.setUTCDate(todayUTC.getUTCDate() - i);
    days.push({ date, dateStr: toUTCDateString(date) });
  }
  return days;
}

function buildWeekBuckets(dailyMinutes, weekCount = 8) {
  const now = new Date();
  const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weeks = [];

  for (let w = weekCount - 1; w >= 0; w--) {
    const endDate = new Date(todayUTC);
    endDate.setUTCDate(todayUTC.getUTCDate() - w * 7);
    const startDate = new Date(endDate);
    startDate.setUTCDate(endDate.getUTCDate() - 6);

    let totalMinutes = 0;
    let activeCount = 0;
    for (let i = 0; i < 7; i++) {
      const date = new Date(startDate);
      date.setUTCDate(startDate.getUTCDate() + i);
      if (date > todayUTC) continue;
      const minutes = dailyMinutes[toUTCDateString(date)] || 0;
      totalMinutes += minutes;
      if (minutes > 0) activeCount += 1;
    }

    weeks.push({
      label: w === 0 ? 'Now' : `${MONTH_NAMES[startDate.getUTCMonth()]} ${startDate.getUTCDate()}`,
      totalMinutes,
      activeCount,
    });
  }

  return weeks;
}

function getAxisMax(points, minimum = 10) {
  const maxPoint = Math.max(0, ...points);
  if (maxPoint <= minimum) return minimum;

  const magnitude = 10 ** Math.floor(Math.log10(maxPoint));
  const normalized = maxPoint / magnitude;
  let niceBase = 1;

  if (normalized <= 1) niceBase = 1;
  else if (normalized <= 2) niceBase = 2;
  else if (normalized <= 4) niceBase = 4;
  else if (normalized <= 6) niceBase = 6;
  else niceBase = 10;

  return niceBase * magnitude;
}

function TitleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="11" width="4" height="9" rx="1.5" fill="currentColor" />
      <rect x="10" y="6" width="4" height="14" rx="1.5" fill="currentColor" opacity="0.8" />
      <rect x="17" y="3" width="4" height="17" rx="1.5" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

function StreakIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5c-1 3-4 4.7-4 8.1a4 4 0 0 0 8 0c0-1.6-.9-3.1-2.2-4.4.2 1.8-.6 3.3-1.8 4.2-.1-2.8-1.3-5.2 0-7.9Z" fill="currentColor" />
      <path d="M9.5 14.2c0 1.5 1.1 2.8 2.5 2.8s2.5-1.3 2.5-2.8c0-1.2-.8-2.2-2-3-.1 1-.6 1.8-1.5 2.4 0-1.5-.7-2.8 0-4.3-1 1-1.5 2.2-1.5 4.9Z" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

function TimeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 7.5v5l3.5 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DaysIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 3.5v3M16 3.5v3M4 9.5h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M9 13h2M13 13h2M9 16.5h2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// `compact` shortens the plot area when there's nothing to plot. With no
// activity every point sits on the baseline, so a full-height chart is just a
// tall empty box above the day labels — the wasted space under the dots.
function LineChart({ points, yMax, labels, compact = false }) {
  const width = 620;
  const height = compact ? 120 : 210;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 34;
  const chartWidth = width - padLeft - padRight;
  const chartHeight = height - padTop - padBottom;
  const count = points.length;
  const dense = count > 14;
  const ticks = Array.from({ length: 5 }, (_, index) => Math.round((yMax / 4) * index));

  const xOf = (index) => padLeft + (count > 1 ? (index / (count - 1)) * chartWidth : chartWidth / 2);
  const yOf = (value) => padTop + chartHeight - (yMax > 0 ? (value / yMax) * chartHeight : 0);

  const linePath = points
    .map((value, index) => `${index === 0 ? 'M' : 'L'}${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`)
    .join(' ');
  const fillPath = `${linePath} L${xOf(count - 1).toFixed(1)},${(padTop + chartHeight).toFixed(1)} L${xOf(0).toFixed(1)},${(padTop + chartHeight).toFixed(1)} Z`;

  return (
    <svg className="ud-at-svg" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <linearGradient id="ud-at-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" className="ud-svg-area-top" />
          <stop offset="100%" className="ud-svg-area-bot" />
        </linearGradient>
      </defs>

      {ticks.map((tick) => (
        <g key={tick}>
          <line className="ud-svg-grid" x1={padLeft} y1={yOf(tick)} x2={padLeft + chartWidth} y2={yOf(tick)} />
          <text className="ud-svg-tick" x={padLeft - 10} y={yOf(tick)} textAnchor="end" dominantBaseline="middle">{tick}</text>
        </g>
      ))}

      <path d={fillPath} fill="url(#ud-at-fill)" className="ud-svg-area" />
      <path d={linePath} className="ud-svg-line" pathLength="1" />

      {points.map((value, index) => (
        <g key={index}>
          {/* 30 dots at full size merge into a bead chain — shrink them when dense. */}
          <circle cx={xOf(index)} cy={yOf(value)} r={dense ? 4.5 : 8} className="ud-svg-halo" />
          <circle cx={xOf(index)} cy={yOf(value)} r={dense ? 2.2 : 4} className="ud-svg-dot" />
          {labels[index] && (
            <text className="ud-svg-tick" x={xOf(index)} y={padTop + chartHeight + 24} textAnchor="middle">{labels[index]}</text>
          )}
        </g>
      ))}
    </svg>
  );
}

function MetricRow({ icon, value, label }) {
  return (
    <div className="ud-at-metric">
      <span className="ud-at-metric-icon" aria-hidden="true">{icon}</span>
      <span className="ud-at-metric-label">{label}</span>
      <span className="ud-at-metric-val">{value}</span>
    </div>
  );
}

export default function ActivityTracker({ publicData = null }) {
  const [data, setData] = useState(publicData);
  const [loading, setLoading] = useState(!publicData);
  const [range, setRange] = useState(7); // 7 | 30 | 90 days

  useEffect(() => {
    if (publicData) {
      setData(publicData);
      setLoading(false);
      return;
    }

    api.get('/api/user/activity-history')
      .then((res) => setData(res.data))
      .catch(() => setData({ activeDates: [], dailyMinutes: {}, stats: { totalDays: 0, currentStreak: 0, longestStreak: 0, totalMinutes: 0 } }))
      .finally(() => setLoading(false));
  }, [publicData]);

  if (loading) {
    return (
      <section className="ui-card ud-at">
        <div className="ud-state"><span className="ud-spinner" aria-hidden="true" />{tr("Loading activity...")}</div>
      </section>
    );
  }

  const { activeDates = [], dailyMinutes = {}, stats = {} } = data || {};
  const {
    totalDays = 0, currentStreak = 0, totalMinutes = 0,
    // The PRACTICE streak — days meeting the full bar (10 puzzles, a game, an
    // endgame). Preferred over `currentStreak`, which counts any day with a
    // single puzzle on it, so this card and the dashboard chip agree instead of
    // showing a visitor a different number from the one the student sees.
    practiceStreak,
  } = stats;
  const shownStreak = practiceStreak != null ? practiceStreak : currentStreak;

  const minuteMap = Object.keys(dailyMinutes || {}).length > 0
    ? dailyMinutes
    : activeDates.reduce((acc, dateStr) => {
        acc[dateStr] = 1;
        return acc;
      }, {});

  const fmtTime = (mins) => {
    if (mins <= 0) return '0 min';
    const hours = Math.floor(mins / 60);
    const minutes = mins % 60;
    if (hours === 0) return tr("{minutes} min", { minutes: minutes });
    if (minutes === 0) return `${hours}h`;
    return `${hours}h ${minutes}m`;
  };

  // 7D and 30D plot one point per day; 90D one point per week (90 daily dots
  // would be unreadable). Totals always count the exact number of days.
  const days = buildLastNDays(range).map(({ date, dateStr }) => ({ date, minutes: minuteMap[dateStr] || 0 }));
  const activeDays = days.filter(d => d.minutes > 0).length;
  const rangeMinutes = days.reduce((sum, d) => sum + d.minutes, 0);
  const peakMinutes = Math.max(0, ...days.map(d => d.minutes));

  let points, labels;
  if (range === 7) {
    points = days.map(d => d.minutes);
    labels = days.map(d => DAY_ABBR[d.date.getUTCDay()]);
  } else if (range === 30) {
    points = days.map(d => d.minutes);
    // A label every 5th day, ending on today, so they never overlap.
    labels = days.map((d, i) => ((days.length - 1 - i) % 5 === 0
      ? (i === days.length - 1 ? tr('Today') : `${MONTH_NAMES[d.date.getUTCMonth()]} ${d.date.getUTCDate()}`)
      : ''));
  } else {
    const weeks = buildWeekBuckets(minuteMap, 13);
    points = weeks.map(w => w.totalMinutes);
    labels = weeks.map((w, i) => ((weeks.length - 1 - i) % 2 === 0 ? (w.label === 'Now' ? tr('Now') : w.label) : ''));
  }

  const yMax = getAxisMax(points, range === 90 ? 30 : 10);
  const caption = tr("{n} active day{s} • {t} in the last {d} days", {
    n: activeDays, s: activeDays === 1 ? '' : 's', t: fmtTime(rangeMinutes), d: range,
  });
  const badge = peakMinutes > 0 ? tr("Best day {v0}", { v0: fmtTime(peakMinutes) }) : tr('No activity yet');
  const RANGES = [[7, tr('7D')], [30, tr('30D')], [90, tr('90D')]];

  return (
    <section className="ui-card ud-at">
      <div className="ud-at-head">
        <div className="ud-at-title-row">
          <span className="ud-at-title-icon"><TitleIcon /></span>
          <h2 className="ud-at-title">{tr("Practice Activity")}</h2>
        </div>
        <div className="ud-range" role="group" aria-label={tr("Time range")}>
          {RANGES.map(([d, label]) => (
            <button key={d} type="button" className="ud-range-btn" onClick={() => setRange(d)}
              aria-pressed={range === d} title={tr("Last {d} days", { d })}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="ud-at-chart">
        <div className="ud-at-chart-head">
          <div>
            <p className="ud-eyebrow">{tr("Last {d} days", { d: range })}</p>
            <p className="ud-at-caption">{caption}</p>
          </div>
          <span className="ud-at-badge">{badge}</span>
        </div>
        <LineChart points={points} yMax={yMax} labels={labels} compact={activeDates.length === 0} />
      </div>

      <div className="ud-at-metrics">
        <MetricRow icon={<StreakIcon />} value={shownStreak} label={tr("Practice Streak")} />
        <MetricRow icon={<TimeIcon />} value={fmtTime(totalMinutes)} label={tr("Time Spent")} />
        <MetricRow icon={<DaysIcon />} value={totalDays} label={tr("Days Active")} />
      </div>
    </section>
  );
}


