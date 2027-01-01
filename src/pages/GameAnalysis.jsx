import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Doughnut, Bar, Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend
} from 'chart.js';
import { Chess } from 'chess.js';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import GameReplay from '../components/GameReplay';
import { treeStorageKey } from '../components/gameTree';
import GameInsightsPanel from '../components/GameInsightsPanel';
import { PIECE_SVG_MAP } from '../components/PositionEditor/PieceSelector';
import { useBoardTheme } from '../contexts/BoardThemeContext';
import OTBConfirmPanel from '../components/OTBConfirmPanel';
import AboutFeatureCTA from '../components/marketing/AboutFeatureCTA';
// The game replay board (gr-) still lives in the old stylesheet.
import './GameAnalysis.css';
import '../css/game-analysis.css';
import { useChartTheme } from '../lib/chartTheme';
import { t as tr } from '../i18n/LanguageContext';

ChartJS.register(ArcElement, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Filler, Tooltip, Legend);

// ─── Colour helpers ───────────────────────────────────────────────────────────
// Values pick a theme tone (see css/game-analysis.css); never a fixed colour.
const winRateTone  = (v) => (v >= 60 ? 'success' : v >= 40 ? 'warning' : 'danger');
const accuracyTone = (v) => (v >= 70 ? 'success' : v >= 40 ? 'warning' : 'danger');

// Chart.js paints to a canvas, which cannot read var(--token): every colour
// handed to it comes from useChartTheme (resolved, and re-read on theme change).
const toneColor = (colors, tone) => ({
  accent: colors.accent, 'accent-2': colors.accent2, success: colors.success,
  warning: colors.warning, danger: colors.danger,
}[tone] || colors.text);

function chartOptions(colors, { unit = '', reverse = false, min, max, stepSize, tooltip } = {}) {
  return {
    responsive: true,
    plugins: {
      legend: { labels: { color: colors.text, boxWidth: 12 } },
      tooltip: { callbacks: { label: tooltip || (ctx => ` ${ctx.raw}${unit}`) } }
    },
    scales: {
      x: { ticks: { color: colors.text }, grid: { color: colors.grid } },
      y: {
        min, max, reverse,
        ticks: { color: colors.text, stepSize, callback: unit === '%' ? v => `${v}%` : undefined },
        grid: { color: colors.grid }
      }
    }
  };
}

// ─── Brand logos (inline SVG, no external assets) ─────────────────────────────
// Path data from Simple Icons (CC0). Rendered in each brand's colour.
function ChessComLogo() {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={tr("Chess.com")} focusable="false">
      <path fill="#81B64C" d="M12 0a3.85 3.85 0 0 0-3.875 3.846A3.84 3.84 0 0 0 9.73 6.969l-2.79 1.85c0 .622.144 1.114.434 1.649H9.83c-.014.245-.014.549-.014.925 0 .025.003.048.006.071-.064 1.353-.507 3.472-3.62 5.842-.816.625-1.423 1.495-1.806 2.533a.33.33 0 0 0-.045.084 8.124 8.124 0 0 0-.39 2.516c0 .1.216 1.561 8.038 1.561s8.038-1.46 8.038-1.561c0-2.227-.824-4.048-2.24-5.133-4.034-3.08-3.586-5.74-3.644-6.838h2.458c.29-.535.434-1.027.434-1.649l-2.79-1.836a3.86 3.86 0 0 0 1.604-3.123A3.873 3.873 0 0 0 13.445.275c-.004-.002-.01.004-.015.004A3.76 3.76 0 0 0 12 0Z"/>
    </svg>
  );
}
function LichessLogo() {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={tr("Lichess")} focusable="false">
      <path fill="currentColor" d="M10.457 6.161a.237.237 0 0 0-.296.165c-.8 2.785 2.819 5.579 5.214 7.428.653.504 1.216.939 1.591 1.292 1.745 1.642 2.564 2.851 2.733 3.178a.24.24 0 0 0 .275.122c.047-.013 4.726-1.3 3.934-4.574a.257.257 0 0 0-.023-.06L18.204 3.407 18.93.295a.24.24 0 0 0-.262-.293c-1.7.201-3.115.435-4.5 1.425-4.844-.323-8.718.9-11.213 3.539C.334 7.737-.246 11.515.085 14.128c.763 5.655 5.191 8.631 9.081 9.532.993.229 1.974.34 2.923.34 3.344 0 6.297-1.381 7.946-3.85a.24.24 0 0 0-.372-.3c-3.411 3.527-9.002 4.134-13.296 1.444-4.485-2.81-6.202-8.41-3.91-12.749C4.741 4.221 8.801 2.362 13.888 3.31c.056.01.115 0 .165-.029l.335-.197c.926-.546 1.961-1.157 2.873-1.279l-.694 1.993a.243.243 0 0 0 .02.202l6.082 10.192c-.193 2.028-1.706 2.506-2.226 2.611-.287-.645-.814-1.364-2.306-2.803-.422-.407-1.21-.941-2.124-1.56-2.364-1.601-5.937-4.02-5.391-5.984a.239.239 0 0 0-.165-.295z"/>
    </svg>
  );
}

// Section wrapper: heading (+ optional description) above the content
function Section({ title, desc, children }) {
  return (
    <section className="gan-section">
      <div className="gan-section-head">
        <h3 className="ui-section-title">{title}</h3>
        {desc && <p className="gan-desc">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

function Wdl({ wins, draws, losses, suffix = false }) {
  return (
    <span className="gan-wdl">
      <span className="gan-tone" data-tone="success">{wins}{suffix && 'W'}</span>
      <span className="gan-wdl-sep">/</span>
      <span className="gan-tone" data-tone="muted">{draws}{suffix && 'D'}</span>
      <span className="gan-wdl-sep">/</span>
      <span className="gan-tone" data-tone="danger">{losses}{suffix && 'L'}</span>
    </span>
  );
}

// ─── Session Badges ───────────────────────────────────────────────────────────
const BADGE_META = {
  blunderBuster:   { icon: '🛡️', label: tr('Blunder Buster'),    desc: tr('At least one game with zero blunders') },
  endgameApprentice: { icon: '👑', label: tr('Endgame Apprentice'), desc: tr('Endgame accuracy above 80%') },
  openingScholar:  { icon: '📖', label: tr('Opening Scholar'),    desc: tr('90%+ opening accuracy') },
  precisionMaster: { icon: '🏆', label: tr('Precision Master'),   desc: tr('85%+ overall accuracy this session') }
};

function SessionBadges({ badges }) {
  if (!badges || badges.length === 0) return null;
  return (
    <Section title={tr("🏅 Badges Earned This Session")}>
      <div className="gan-badges">
        {badges.map(b => {
          const meta = BADGE_META[b];
          if (!meta) return null;
          return (
            <div key={b} className="ui-card"><div className="gan-badge">
              <div className="gan-badge-icon" aria-hidden>{meta.icon}</div>
              <div className="gan-badge-label">{meta.label}</div>
              <div className="gan-badge-desc">{meta.desc}</div>
            </div></div>
          );
        })}
      </div>
    </Section>
  );
}

// ─── Patterns Section ─────────────────────────────────────────────────────────
function PatternsSection({ patterns }) {
  if (!patterns || patterns.length === 0) return null;
  return (
    <Section title={tr("🔬 Recurring Patterns Detected")}>
      <div className="ui-card"><div className="gan-card">
        <ul className="gan-list">
          {patterns.map((p, i) => <li key={i} className="gan-list-item">{p}</li>)}
        </ul>
      </div></div>
    </Section>
  );
}

// ─── Piece Heatmap Card ───────────────────────────────────────────────────────
const PIECE_TONES = { Pawn: 'muted', Knight: 'accent-2', Bishop: 'accent', Rook: 'warning', Queen: 'danger' };

function PieceHeatmap({ pieceHeatmap, worstPiece }) {
  if (!pieceHeatmap || pieceHeatmap.every(p => p.count === 0)) return null;
  const max = Math.max(...pieceHeatmap.map(p => p.count), 1);
  return (
    <Section title={tr("♟ Piece-Level Mistake Map")} desc={tr("Which pieces do you blunder with most?")}>
      <div className="ui-card"><div className="gan-card">
        {worstPiece && (
          <div className="gan-callout">
            {tr("Your most error-prone piece:")} <strong>{worstPiece.label}</strong> ({worstPiece.count} {tr("blunders/mistakes)")}
          </div>
        )}
        <div className="gan-bars">
          {pieceHeatmap.filter(p => p.count > 0).map(p => (
            <div key={p.type} className="gan-bar-row">
              <span className="gan-bar-label">{p.label}</span>
              <div className="gan-bar">
                {/* width = this piece's share of the worst piece (data) */}
                <div
                  className="gan-bar-fill is-tone"
                  data-tone={PIECE_TONES[p.label] || 'muted'}
                  style={{ width: `${Math.round((p.count / max) * 100)}%` }}
                />
              </div>
              <span className="gan-bar-count">{p.count}</span>
            </div>
          ))}
        </div>
      </div></div>
    </Section>
  );
}

// ─── Time Pressure Card ───────────────────────────────────────────────────────
function TimePressureCard({ timePressureStats }) {
  if (!timePressureStats) return null;
  const { normalAccuracy, pressuredAccuracy, normalMoves, pressuredMoves } = timePressureStats;
  if (normalMoves === 0 && pressuredMoves === 0) return null;
  const diff = (normalAccuracy ?? 0) - (pressuredAccuracy ?? 0);
  return (
    <div className="ui-card"><div className="gan-card">
      <div className="gan-card-head">
        <h4 className="ui-card-title">⏱️ {tr("Time Pressure Analysis")}</h4>
      </div>
      <div className="gan-duo">
        <div className="gan-duo-item" data-tone="success">
          <span className="gan-duo-label">{tr("Normal speed (")}{normalMoves} {tr("moves)")}</span>
          <span className="gan-duo-value">{normalAccuracy ?? '—'}%</span>
        </div>
        <div className="gan-duo-item" data-tone={pressuredMoves > 0 && diff > 10 ? 'danger' : 'warning'}>
          <span className="gan-duo-label">{tr("Under pressure ({v0} moves, <60s)", { v0: pressuredMoves })}</span>
          <span className="gan-duo-value">{pressuredAccuracy ?? '—'}%</span>
        </div>
      </div>
      {pressuredMoves > 0 && diff > 5 && (
        <p className="gan-insight">
          {tr("Your accuracy drops")} {diff}{tr("% when the clock is under a minute — time pressure is a significant factor.")}
        </p>
      )}
      {pressuredMoves === 0 && (
        <p className="gan-insight">{tr("No time-pressure situations detected in these games.")}</p>
      )}
    </div></div>
  );
}

// ─── Peer Comparison Card ─────────────────────────────────────────────────────
export function PeerComparisonCard({ peerComparison }) {
  if (!peerComparison) return null;
  const { playerBandDisplay, avgCpLoss, benchmarkCpLoss, blundersPerGame, benchmarkBlundersPerGame, cpLossVsBenchmark, blunderVsBenchmark } = peerComparison;
  const cpTone      = cpLossVsBenchmark <= 0 ? 'success' : cpLossVsBenchmark <= 30 ? 'warning' : 'danger';
  const blunderTone = blunderVsBenchmark <= 0 ? 'success' : blunderVsBenchmark <= 1 ? 'warning' : 'danger';
  return (
    <div className="ui-card"><div className="gan-card">
      <div className="gan-card-head">
        <h4 className="ui-card-title">{tr("🎖️ You vs. Your Skill Band")}</h4>
        <p className="gan-sub">{tr("Estimated level:")} <strong>{playerBandDisplay}</strong></p>
      </div>
      <div className="gan-duo">
        <div className="gan-duo-item" data-tone={cpTone}>
          <span className="gan-duo-label">{tr("Your move quality")}</span>
          <span className="gan-duo-value">{avgCpLoss} {tr("cp/move")}</span>
          <span className="gan-duo-sub">{tr("Band avg:")} {benchmarkCpLoss} {tr("cp/move")}</span>
        </div>
        <div className="gan-duo-item" data-tone={blunderTone}>
          <span className="gan-duo-label">{tr("Your blunder rate")}</span>
          <span className="gan-duo-value">{blundersPerGame}{tr("/game")}</span>
          <span className="gan-duo-sub">{tr("Band avg:")} {benchmarkBlundersPerGame}{tr("/game")}</span>
        </div>
      </div>
    </div></div>
  );
}

// ─── Progress History Charts ──────────────────────────────────────────────────
function ProgressHistoryCharts({ history }) {
  const chartColors = useChartTheme();
  if (!history || history.length < 2) return null;
  const labels = history.map((s) => {
    const d = new Date(s.analyzedAt);
    return `${d.getDate()}/${d.getMonth() + 1}`;
  });

  // Session diff (last vs second-to-last)
  const latest = history[history.length - 1];
  const prev   = history[history.length - 2];
  const accDiff    = latest.overallAccuracy != null && prev.overallAccuracy != null
    ? latest.overallAccuracy - prev.overallAccuracy : null;
  const blunderDiff = latest.blundersPerGame != null && prev.blundersPerGame != null
    ? Math.round((latest.blundersPerGame - prev.blundersPerGame) * 10) / 10 : null;

  const accuracyData = {
    labels,
    datasets: [{
      label: tr('Accuracy %'),
      data: history.map(s => s.overallAccuracy),
      borderColor: chartColors.accent,
      backgroundColor: chartColors.accentFill,
      tension: 0.35,
      pointBackgroundColor: chartColors.accent,
      pointRadius: 4,
      fill: true
    }]
  };

  const blunderData = {
    labels,
    datasets: [{
      label: tr('Blunders/game'),
      data: history.map(s => s.blundersPerGame),
      backgroundColor: chartColors.dangerFill,
      borderColor: chartColors.danger,
      borderWidth: 1,
      borderRadius: 4
    }]
  };

  const capsData = history.some(s => s.capsAvgCpLoss != null) ? {
    labels,
    datasets: [{
      label: tr('Avg cp loss'),
      data: history.map(s => s.capsAvgCpLoss),
      borderColor: chartColors.warning,
      backgroundColor: chartColors.warning,
      tension: 0.35,
      pointBackgroundColor: chartColors.warning,
      pointRadius: 4,
      fill: false
    }]
  } : null;

  // Improvement velocity: slope of last 5 accuracy points
  const accSlice = history.slice(-5).map(s => s.overallAccuracy).filter(v => v != null);
  let velocity = '→ Stable';
  if (accSlice.length >= 3) {
    const n = accSlice.length;
    const xMean = (n - 1) / 2;
    const yMean = accSlice.reduce((a, b) => a + b, 0) / n;
    const slope = accSlice.reduce((s, y, i) => s + (i - xMean) * (y - yMean), 0) /
                  accSlice.reduce((s, _, i) => s + (i - xMean) ** 2, 0);
    if (slope > 1.5)       velocity = '↑ Improving';
    else if (slope < -1.5) velocity = '↓ Declining';
  }
  const velocityTone = velocity.startsWith('↑') ? 'success' : velocity.startsWith('↓') ? 'danger' : 'muted';

  return (
    <Section title={tr("📈 Your Progress Over Time")}>
      <div className="gan-stats is-3">
        <div className="ui-stat">
          <p className="ui-stat-label">{tr("Trend (last 5 sessions)")}</p>
          <p className="ui-stat-value gan-fit gan-tone" data-tone={velocityTone}>{velocity}</p>
        </div>
        {accDiff !== null && (
          <div className="ui-stat">
            <p className="ui-stat-label">{tr("vs. last session")}</p>
            <p className="ui-stat-value gan-fit gan-tone" data-tone={accDiff >= 0 ? 'success' : 'danger'}>
              {accDiff >= 0 ? '+' : ''}{accDiff}{tr("% accuracy")}
            </p>
          </div>
        )}
        {blunderDiff !== null && (
          <div className="ui-stat">
            <p className="ui-stat-label">{tr("Blunders/game change")}</p>
            <p className="ui-stat-value gan-fit gan-tone" data-tone={blunderDiff <= 0 ? 'success' : 'danger'}>
              {blunderDiff >= 0 ? '+' : ''}{blunderDiff}
            </p>
          </div>
        )}
      </div>
      <div className="gan-charts">
        <div className="ui-card"><div className="gan-chart">
          <h4 className="gan-chart-title">{tr("Accuracy Per Session")}</h4>
          <Line data={accuracyData} options={chartOptions(chartColors, { unit: '%' })} />
        </div></div>
        <div className="ui-card"><div className="gan-chart">
          <h4 className="gan-chart-title">{tr("Blunders/Game Per Session")}</h4>
          <Bar data={blunderData} options={chartOptions(chartColors, { unit: '/game' })} />
        </div></div>
        {capsData && (
          <div className="ui-card"><div className="gan-chart">
            <h4 className="gan-chart-title">{tr("Move Quality (cp loss) — lower is better")}</h4>
            <Line data={capsData} options={chartOptions(chartColors, { unit: ' cp', reverse: true })} />
          </div></div>
        )}
      </div>
    </Section>
  );
}

// ─── Endgame Type Stats ───────────────────────────────────────────────────────
export function EndgameStats({ endgameStats }) {
  if (!endgameStats || endgameStats.length === 0) return null;
  return (
    <div className="gan-table-wrap">
      <table className="gan-table">
        <thead>
          <tr>
            <th>{tr("Endgame Type")}</th>
            <th>{tr("Played")}</th>
            <th>W / D / L</th>
            <th>{tr("Win Rate")}</th>
          </tr>
        </thead>
        <tbody>
          {endgameStats.map((e, i) => (
            <tr key={i}>
              <td className="gan-table-name">{e.type}</td>
              <td>{e.played}</td>
              <td><Wdl wins={e.wins} draws={e.draws} losses={e.losses} /></td>
              <td><span className="gan-tone" data-tone={winRateTone(e.winRate)}>{e.winRate}%</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function phaseLabel(accuracy, blunders = 0, mistakes = 0) {
  if (accuracy === null || accuracy === undefined) return { label: tr('No Data'), tone: 'muted' };
  const tiers = [
    { label: tr('Weak'),       tone: 'danger' },
    { label: tr('Needs Work'), tone: 'warning' },
    { label: tr('Good'),       tone: 'accent' },
    { label: tr('Strong'),     tone: 'success' },
  ];
  // Accuracy-based tier (0–3)
  const accTier = accuracy >= 80 ? 3 : accuracy >= 60 ? 2 : accuracy >= 45 ? 1 : 0;
  // Error-based cap: blunders are critical regardless of accuracy %
  const errTier = blunders >= 5 ? 0
                : blunders >= 3 ? 1
                : blunders >= 1 || mistakes >= 4 ? 2
                : 3;
  return tiers[Math.min(accTier, errTier)];
}

const RING_SIZE = 120;   // matches .gan-ring (size-[120px])

function AccuracyDoughnut({ accuracy, tone }) {
  const chartColors = useChartTheme();
  const value = accuracy ?? 0;
  const data = {
    datasets: [{
      data: [value, 100 - value],
      backgroundColor: [toneColor(chartColors, tone), chartColors.grid],
      borderWidth: 0,
      circumference: 270,
      rotation: -135
    }]
  };
  const options = {
    responsive: false,
    cutout: '72%',
    plugins: { legend: { display: false }, tooltip: { enabled: false } },
    animation: { duration: 800 }
  };
  return (
    <div className="gan-ring" data-tone={tone}>
      <Doughnut data={data} options={options} width={RING_SIZE} height={RING_SIZE} />
      <div className="gan-ring-value">
        {accuracy !== null && accuracy !== undefined ? `${accuracy}%` : '—'}
      </div>
    </div>
  );
}

export function PhaseCard({ phase, data, icon }) {
  if (!data) return null;
  const { label, tone } = phaseLabel(data.accuracy, data.blunders ?? 0, data.mistakes ?? 0);
  return (
    <div className="ui-card"><div className="gan-phase">
      <div className="gan-phase-head">
        <span className="gan-phase-icon" aria-hidden>{icon}</span>
        <span className="gan-phase-name">{phase}</span>
      </div>
      <AccuracyDoughnut accuracy={data.accuracy} tone={tone} />
      <div className="gan-verdict" data-tone={tone}>{label}</div>
      <div className="gan-phase-stats">
        <span className="gan-count" data-tone="danger">{data.blunders ?? 0} {tr("blunders")}</span>
        <span className="gan-count" data-tone="warning">{data.mistakes ?? 0} {tr("mistakes")}</span>
        <span className="gan-count" data-tone="accent-2">{data.inaccuracies ?? 0} {tr("inaccuracies")}</span>
      </div>
    </div></div>
  );
}

function TacticsBar({ tacticsStats }) {
  if (!tacticsStats) return null;
  const { missedCheckmate = 0, hangingPiece = 0, fork = 0, positional = 0 } = tacticsStats;
  const total = missedCheckmate + hangingPiece + fork + positional;
  if (total === 0) return <p className="gan-desc">{tr("No tactics missed — great play! 🎉")}</p>;

  const TACTICS = [
    { key: 'missedCheckmate', label: tr('Missed Checkmate'), icon: '♔', tone: 'danger', count: missedCheckmate,
      desc: tr("You had checkmate available but didn't play it.") },
    { key: 'hangingPiece',    label: tr('Hanging Piece'),    icon: '🪝', tone: 'warning', count: hangingPiece,
      desc: tr("Opponent's piece was free to capture but you missed it.") },
    { key: 'fork',            label: tr('Missed Fork'),      icon: '⚔️', tone: 'accent-2', count: fork,
      desc: tr('You could have attacked two pieces at once.') },
    { key: 'positional',      label: tr('Other Blunder'),    icon: '❓', tone: 'muted', count: positional,
      desc: tr('A bad move that gave away your advantage.') },
  ];

  const max = Math.max(...TACTICS.map(t => t.count), 1);

  return (
    <div className="gan-tactics">
      {TACTICS.filter(item => item.count > 0).map(item => (
        <div key={item.key} className="ui-card"><div className="gan-tac" data-tone={item.tone}>
          <div className="gan-tac-top">
            <div className="gan-tac-icon" aria-hidden>{item.icon}</div>
            <span className="gan-tac-count">{item.count}</span>
          </div>
          <div className="gan-tac-label">{item.label}</div>
          <div className="gan-tac-desc">{item.desc}</div>
          <div className="gan-bar">
            {/* width = share of the most-missed tactic (data) */}
            <div className="gan-bar-fill is-tone" style={{ width: `${Math.round((item.count / max) * 100)}%` }} />
          </div>
        </div></div>
      ))}
    </div>
  );
}

function Recommendations({ result }) {
  if (!result) return null;
  const { opening, middlegame, endgame, tacticsStats } = result;

  const phases = [
    { key: 'opening',    data: opening,    label: tr('Opening'),    icon: '♟' },
    { key: 'middlegame', data: middlegame,  label: tr('Middlegame'), icon: '⚔' },
    { key: 'endgame',    data: endgame,     label: tr('Endgame'),    icon: '👑' }
  ].filter(p => p.data && p.data.accuracy !== null);

  if (phases.length === 0) return null;

  const weakest = phases.reduce((prev, curr) =>
    (curr.data.accuracy ?? 100) < (prev.data.accuracy ?? 100) ? curr : prev
  );

  // Dominant missed tactic
  const tactics = Object.entries(tacticsStats || {}).sort((a, b) => b[1] - a[1]);
  const topTactic = tactics[0] && tactics[0][1] > 0 ? tactics[0][0] : null;
  const topTacticLabel = topTactic === 'missedCheckmate' ? tr('Missed Checkmate')
                       : topTactic === 'hangingPiece'    ? tr('Hanging Pieces')
                       : topTactic === 'fork'            ? tr('Missed Forks')
                       : tr('Other Blunders');

  return (
    <Section title={tr("💡 Personalised Recommendations")}>
      <div className="gan-recs">
        <div className="ui-card"><div className="gan-rec">
          <div className="gan-rec-icon" aria-hidden>🎯</div>
          <div>
            <p className="gan-rec-title">{tr("Focus Area:")} {weakest.label}</p>
            <p className="gan-rec-desc">
              {tr("Your")} {weakest.label.toLowerCase()} {tr("accuracy is")} {weakest.data.accuracy}{tr("% — the weakest phase. Focus your training here to improve fastest.")}
            </p>
          </div>
        </div></div>

        {topTactic && (
          <div className="ui-card"><div className="gan-rec">
            <div className="gan-rec-icon" aria-hidden>⚡</div>
            <div>
              <p className="gan-rec-title">{tr("Top Blind Spot:")} {topTacticLabel}</p>
              <p className="gan-rec-desc">
                {tr("Solve puzzles specifically targeting this pattern to stop losing points here.")}
              </p>
            </div>
          </div></div>
        )}

        <div className="ui-card"><div className="gan-rec">
          <div className="gan-rec-icon" aria-hidden>🏁</div>
          <div>
            <p className="gan-rec-title">{tr("Daily Practice")}</p>
            <p className="gan-rec-desc">
              {tr("Consistent daily puzzles are the fastest way to improve pattern recognition.")}
            </p>
          </div>
        </div></div>
      </div>
    </Section>
  );
}

// ─── PlaystyleCard ────────────────────────────────────────────────────────────

function PlaystyleCard({ playstyle }) {
  if (!playstyle) return null;
  return (
    <div className="ui-card"><div className="gan-style">
      <div className="gan-style-icon" aria-hidden>{playstyle.icon}</div>
      <div className="gan-style-body">
        <p className="gan-style-type">{playstyle.display}</p>
        <p className="gan-style-desc">{playstyle.description}</p>
        <div className="gan-tags">
          {(playstyle.strengths || []).map((s, i) => (
            <span key={`s${i}`} className="gan-tag" data-tone="success">✓ {s}</span>
          ))}
          {(playstyle.weaknesses || []).map((w, i) => (
            <span key={`w${i}`} className="gan-tag" data-tone="danger">✗ {w}</span>
          ))}
        </div>
      </div>
    </div></div>
  );
}

// ─── GameBreakdownTable ───────────────────────────────────────────────────────

const THEME_TONES = {
  missedCheckmate: 'danger',
  hangingPiece:    'warning',
  fork:            'accent-2',
  positional:      'muted'
};
const THEME_LABELS = {
  missedCheckmate: tr('Missed Mate'),
  hangingPiece:    tr('Hanging Piece'),
  fork:            tr('Missed Fork'),
  positional:      tr('Blunder')
};
const RESULT_TONES = { win: 'success', loss: 'danger', draw: 'muted' };

export function GameBreakdownTable({ games }) {
  if (!games || games.length === 0) return null;
  return (
    <div className="gan-table-wrap">
      <table className="gan-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{tr("Opening")}</th>
            <th>{tr("Result")}</th>
            <th>{tr("Accuracy")}</th>
            <th>{tr("Blunders")}</th>
            <th>{tr("Key Themes")}</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g, i) => (
            <tr key={i}>
              <td>{g.gameNumber}</td>
              <td className="gan-table-name" title={g.opening}>
                <span className="gan-eco">{g.ecoCode || '?'}</span>
                {g.opening ? g.opening.slice(0, 22) + (g.opening.length > 22 ? '…' : '') : '—'}
              </td>
              <td>
                <span className="gan-result" data-tone={RESULT_TONES[g.result] || 'muted'}>
                  {g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : 'D'}
                </span>
              </td>
              <td><span className="gan-tone" data-tone={accuracyTone(g.accuracy)}>{g.accuracy}%</span></td>
              <td>
                <span className="gan-tone" data-tone={g.totalBlunders > 0 ? 'danger' : 'success'}>
                  {g.totalBlunders > 0 ? g.totalBlunders : 0}
                </span>
              </td>
              <td>
                {(!g.gameThemes || g.gameThemes.length === 0)
                  ? <span className="gan-tag" data-tone="success">{tr("Clean ✓")}</span>
                  : (
                    <span className="gan-tags">
                      {g.gameThemes.slice(0, 2).map((t, ti) => (
                        <span key={ti} className="gan-tag" data-tone={THEME_TONES[t.theme] || 'muted'} title={t.description}>
                          {THEME_LABELS[t.theme] || t.theme}
                        </span>
                      ))}
                    </span>
                  )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── TrendCharts ──────────────────────────────────────────────────────────────

export function TrendCharts({ trends }) {
  const chartColors = useChartTheme();
  if (!trends || !trends.accuracyPerGame || trends.accuracyPerGame.length === 0) return null;
  const labels = trends.accuracyPerGame.map((_, i) => `G${i + 1}`);

  const accuracyData = {
    labels,
    datasets: [{
      label: tr('Accuracy %'),
      data: trends.accuracyPerGame,
      borderColor: chartColors.accent,
      backgroundColor: chartColors.accentFill,
      tension: 0.35,
      pointBackgroundColor: chartColors.accent,
      pointRadius: 4,
      fill: true
    }]
  };
  const blundersData = {
    labels,
    datasets: [{
      label: tr('Blunders'),
      data: trends.blundersPerGame,
      backgroundColor: chartColors.dangerFill,
      borderColor: chartColors.danger,
      borderWidth: 1,
      borderRadius: 4
    }]
  };

  return (
    <div className="gan-charts">
      <div className="ui-card"><div className="gan-chart">
        <h4 className="gan-chart-title">{tr("📈 Accuracy Trend")}</h4>
        <Line
          data={accuracyData}
          options={chartOptions(chartColors, {
            unit: '%', min: 0, max: 100,
            tooltip: ctx => tr(" {raw}% accuracy", { raw: ctx.raw }),
          })}
        />
      </div></div>
      <div className="ui-card"><div className="gan-chart">
        <h4 className="gan-chart-title">{tr("💥 Blunders Per Game")}</h4>
        <Bar
          data={blundersData}
          options={chartOptions(chartColors, {
            min: 0, stepSize: 1,
            tooltip: ctx => tr(" {raw} blunder{v1}", { raw: ctx.raw, v1: ctx.raw !== 1 ? 's' : '' }),
          })}
        />
      </div></div>
    </div>
  );
}

// ─── OTB Scoresheet Section ──────────────────────────────────────────────────
// ─── Move list table shown after OCR scan ────────────────────────────────────
function MoveListTable({ allMoves = [] }) {
  // Build pairs: [{ moveNumber, white, black }]
  const pairs = [];
  for (const m of allMoves) {
    if (m.side === 'white') {
      pairs.push({ moveNumber: m.moveNumber, white: m, black: null });
    } else {
      const last = pairs[pairs.length - 1];
      if (last && last.moveNumber === m.moveNumber && !last.black) {
        last.black = m;
      } else {
        pairs.push({ moveNumber: m.moveNumber, white: null, black: m });
      }
    }
  }

  if (pairs.length === 0) {
    return <p className="ui-alert ui-alert-warning">{tr("No moves were detected. Try re-uploading a clearer image.")}</p>;
  }

  return (
    <div className="gan-moves">
      <div className="gan-moves-head">
        <span>#</span><span>{tr("White")}</span><span>{tr("Black")}</span>
      </div>
      {pairs.map(p => (
        <div
          key={p.moveNumber}
          className={`gan-move${
            (p.white && !p.white.accepted) || (p.black && !p.black.accepted) ? ' is-wrong' : ''
          }`}
        >
          <span className="gan-move-num">{p.moveNumber}.</span>
          <span className={`gan-move-san${p.white && !p.white.accepted ? ' is-wrong' : ''}`}>
            {p.white ? p.white.san : ''}
          </span>
          <span className={`gan-move-san${p.black && !p.black.accepted ? ' is-wrong' : ''}`}>
            {p.black ? p.black.san : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Analysis board (Quick Analyze / board editor) ───────────────────────────
// The board is kept as a FEN string. Editing works on the piece placement
// directly (no chess.js), so half-built positions — no king yet, extra
// queens — can be set up; they're validated only when analysed.
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function fenToMap(fen) {
  const map = {};
  (fen.split(' ')[0] || '').split('/').forEach((row, ri) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { map[FILES[f] + (8 - ri)] = ch; f += 1; }
    }
  });
  return map;
}

function mapToPlacement(map) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const p = map[file + rank];
      if (p) { if (empty) { row += empty; empty = 0; } row += p; } else empty += 1;
    }
    rows.push(row + (empty ? empty : ''));
  }
  return rows.join('/');
}

function fenFields(fen) {
  const f = fen.trim().split(/\s+/);
  return [f[0], f[1] || 'w', f[2] || '-', f[3] || '-', f[4] || '0', f[5] || '1'];
}

// A typed FEN: 8 ranks of 8 squares, known pieces. Missing fields get
// defaults. Returns the full FEN, or null while it isn't one yet.
function normalizeFen(text) {
  const f = fenFields(text);
  const rows = (f[0] || '').split('/');
  if (rows.length !== 8) return null;
  for (const row of rows) {
    let n = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) n += Number(ch);
      else if (/[prnbqkPRNBQK]/.test(ch)) n += 1;
      else return null;
    }
    if (n !== 8) return null;
  }
  if (!/^[wb]$/.test(f[1])) return null;
  return f.join(' ');
}

// The position a PGN starts from: its [FEN] tag, else the normal start.
function pgnStartFen(pgn) {
  const m = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
  return (m && normalizeFen(m[1])) || START_FEN;
}

// En passant squares that make sense for the side to move
function enPassantOptions(fen) {
  const [, turn] = fenFields(fen);
  const map = fenToMap(fen);
  return FILES.filter(file => (turn === 'w'
    ? map[`${file}5`] === 'p' && !map[`${file}6`] && !map[`${file}7`]
    : map[`${file}4`] === 'P' && !map[`${file}3`] && !map[`${file}2`]
  )).map(file => file + (turn === 'w' ? '6' : '3'));
}

function AnalysisBoard({ fen, flipped, editable, tool, onEdit, playable, onMove }) {
  const { theme } = useBoardTheme() || {};
  const [selected, setSelected] = useState(null);
  const map = fenToMap(fen);
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : FILES;

  // Playing moves: legal moves from chess.js. A position chess.js won't
  // accept (half-built in the editor) simply can't be played from.
  const game = React.useMemo(() => {
    if (!playable) return null;
    try { return new Chess(fen); } catch { return null; }
  }, [fen, playable]);
  const targets = game && selected ? game.moves({ square: selected, verbose: true }).map(m => m.to) : [];
  const canPick = (sq) => !!game && game.get(sq)?.color === game.turn();

  useEffect(() => { setSelected(null); }, [editable, tool, fen, playable]);

  function commit(next) {
    const f = fenFields(fen);
    f[0] = mapToPlacement(next);
    f[3] = '-';   // pieces moved by hand: any en passant square is stale
    onEdit(f.join(' '));
  }

  function movePiece(from, to) {
    if (!from || from === to || !map[from]) return;
    const next = { ...map, [to]: map[from] };
    delete next[from];
    commit(next);
  }

  function handleSquare(sq) {
    if (!editable) {
      if (!game) return;
      if (selected && targets.includes(sq)) { onMove(selected, sq); setSelected(null); }
      else setSelected(canPick(sq) && sq !== selected ? sq : null);
      return;
    }
    if (tool === 'move') {
      if (selected) { movePiece(selected, sq); setSelected(null); }
      else if (map[sq]) setSelected(sq);
      return;
    }
    const next = { ...map };
    if (tool === 'erase' || map[sq] === tool) delete next[sq];
    else next[sq] = tool;
    commit(next);
  }

  return (
    <div
      className={`gan-board${editable ? ' is-editable' : ''}${game ? ' is-playable' : ''}`}
      // The user's board colours from Settings → Chessboard (data)
      style={{ '--sq-light': theme?.light || '#EEEED2', '--sq-dark': theme?.dark || '#769656' }}
      role="grid"
      aria-label={tr("Chessboard")}
    >
      {ranks.map((rank, ri) => files.map((file, fi) => {
        const sq = file + rank;
        const piece = map[sq];
        const light = (FILES.indexOf(file) + rank) % 2 === 0;
        return (
          <div
            key={sq}
            className={`gan-sq${selected === sq ? ' is-selected' : ''}${targets.includes(sq) ? (piece ? ' is-capture' : ' is-target') : ''}`}
            data-light={light || undefined}
            onClick={() => handleSquare(sq)}
            onDragOver={editable || game ? e => e.preventDefault() : undefined}
            onDrop={editable || game ? e => {
              e.preventDefault();
              const from = e.dataTransfer.getData('text/plain');
              if (editable) movePiece(from, sq);
              else if (from && from !== sq) onMove(from, sq);
              setSelected(null);
            } : undefined}
            role="gridcell"
            aria-label={piece ? `${sq} ${piece}` : sq}
          >
            {fi === 0 && <span className="gan-coord is-rank">{rank}</span>}
            {ri === 7 && <span className="gan-coord is-file">{file}</span>}
            {piece && (
              <img
                className="gan-piece-img"
                src={PIECE_SVG_MAP[piece]}
                alt=""
                draggable={(editable && tool === 'move') || canPick(sq)}
                onDragStart={e => { e.dataTransfer.setData('text/plain', sq); e.dataTransfer.effectAllowed = 'move'; if (!editable) setSelected(sq); }}
              />
            )}
          </div>
        );
      }))}
    </div>
  );
}

// Piece palette + position settings shown under the board in editor mode
const PALETTE = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];

function BoardEditorPanel({ fen, tool, setTool, onEdit }) {
  const [placement, turn, castling, ep, half, full] = fenFields(fen);
  const set = (i, v) => {
    const f = [placement, turn, castling, ep, half, full];
    f[i] = v;
    onEdit(f.join(' '));
  };
  const toggleCastle = (c) => {
    const has = castling.includes(c);
    const next = 'KQkq'.split('').filter(x => (x === c ? !has : castling.includes(x))).join('');
    set(2, next || '-');
  };
  const epOptions = enPassantOptions(fen);

  return (
    <div className="gan-editor-panel">
      <div className="gan-seg is-inline" role="group" aria-label={tr("Editing tool")}>
        <button type="button" className="gan-seg-btn" aria-pressed={tool === 'move'} onClick={() => setTool('move')}>
          {tr("✋ Move pieces")}
        </button>
        <button type="button" className="gan-seg-btn" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>
          {tr("⌫ Erase")}
        </button>
      </div>
      <div className="gan-palette" role="group" aria-label={tr("Pieces")}>
        {PALETTE.map(p => (
          <button
            key={p}
            type="button"
            className="gan-palette-btn"
            aria-pressed={tool === p}
            aria-label={p}
            onClick={() => setTool(tool === p ? 'move' : p)}
          >
            <img src={PIECE_SVG_MAP[p]} alt="" />
          </button>
        ))}
      </div>
      <p className="gan-hint-line">{tr("Pick a piece, then tap squares to place it. Tap it again to remove it.")}</p>

      <div className="gan-editor-grid">
        <div className="gan-field">
          <span className="gan-row-label">{tr("Side to move")}</span>
          <div className="gan-seg is-inline">
            <button type="button" className="gan-seg-btn" aria-pressed={turn === 'w'} onClick={() => { set(1, 'w'); }}>{tr("White")}</button>
            <button type="button" className="gan-seg-btn" aria-pressed={turn === 'b'} onClick={() => { set(1, 'b'); }}>{tr("Black")}</button>
          </div>
        </div>
        <div className="gan-field">
          <label className="gan-row-label" htmlFor="gan-ep">{tr("En passant")}</label>
          <select id="gan-ep" className="ui-select" value={epOptions.includes(ep) ? ep : '-'} onChange={e => set(3, e.target.value)}>
            <option value="-">{tr("None")}</option>
            {epOptions.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="gan-field gan-field-wide">
          <span className="gan-row-label">{tr("Castling rights")}</span>
          <div className="gan-castles">
            {[['K', tr('White O-O')], ['Q', tr('White O-O-O')], ['k', tr('Black O-O')], ['q', tr('Black O-O-O')]].map(([c, label]) => (
              <label key={c} className="ui-check-row">
                <input type="checkbox" className="ui-checkbox" checked={castling.includes(c)} onChange={() => toggleCastle(c)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="gan-editor-tools">
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onEdit(START_FEN)}>{tr("⟳ Start position")}</button>
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onEdit(EMPTY_FEN)}>{tr("🗑️ Clear board")}</button>
      </div>
    </div>
  );
}

// ─── PGN file import (Quick Analyze) ─────────────────────────────────────────
const PGN_MAX_BYTES = 5 * 1024 * 1024;

// A .pgn file can hold many games; each one starts with its [Event "…"] tag.
// A file without tags is treated as a single game.
function splitPgnGames(text) {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];
  return clean.split(/\n(?=\[Event\s)/).map(g => g.trim()).filter(Boolean);
}

function pgnTag(pgn, tag) {
  const m = pgn.match(new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`));
  return m && m[1] && m[1] !== '?' ? m[1] : '';
}

function pgnGameLabel(pgn, i) {
  const white = pgnTag(pgn, 'White') || '?';
  const black = pgnTag(pgn, 'Black') || '?';
  const date = (pgnTag(pgn, 'Date') || '').replace(/\.\?\?/g, '');
  const result = pgnTag(pgn, 'Result');
  return [`${i + 1}. ${white} – ${black}`, result && result !== '*' ? result : '', date].filter(Boolean).join(' · ');
}

// "Import PGN file" button. Reads the file in the browser (nothing uploaded)
// and hands back the games found in it.
function PgnImportButton({ onImport, onError }) {
  async function handleFile(file) {
    if (!file) return;
    if (file.size > PGN_MAX_BYTES) { onError(tr('That file is too large. PGN files up to 5 MB can be imported.')); return; }
    try {
      const games = splitPgnGames(await file.text());
      if (games.length === 0) { onError(tr('That file has no games in it.')); return; }
      onImport(games, file.name);
    } catch {
      onError(tr('Could not read that file.'));
    }
  }
  return (
    <label className="ui-btn ui-btn-secondary gan-import">
      <input
        className="gan-file"
        type="file"
        accept=".pgn,.txt,application/x-chess-pgn,application/vnd.chess-pgn,text/plain"
        onChange={e => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
      />
      <span aria-hidden>📂</span>{tr("Import PGN file")}
    </label>
  );
}

// White / Black picker (OTB scan and Quick Analyze)
function SidePicker({ side, setSide }) {
  return (
    <div className="gan-row">
      <span className="gan-row-label">{tr("Which colour did you play?")}</span>
      <div className="gan-seg is-inline">
        <button type="button" className="gan-seg-btn" aria-pressed={side === 'white'} onClick={() => setSide('white')}>
          {tr("♔ White")}
        </button>
        <button type="button" className="gan-seg-btn" aria-pressed={side === 'black'} onClick={() => setSide('black')}>
          {tr("♚ Black")}
        </button>
      </div>
    </div>
  );
}

// ─── OTB upload + review section ─────────────────────────────────────────────
function OTBSection({
  files, setFiles, playerSide, setPlayerSide,
  scanResult, scanning, analyzing, error,
  onScan, onConfirmMoves, onAnalyze, onReset
}) {
  // Object URLs for the thumbnails, made once per file list and freed after
  const previews = React.useMemo(() => files.map(f => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach(u => URL.revokeObjectURL(u)), [previews]);

  function handleFiles(fileList) {
    const arr = Array.from(fileList || []).slice(0, 5);
    setFiles(arr);
  }

  function removeFile(index) {
    setFiles(files.filter((_, i) => i !== index));
  }

  const hasAmbiguous = scanResult && scanResult.ambiguous && scanResult.ambiguous.length > 0;
  const allClean     = scanResult && !hasAmbiguous;

  // ── Upload form (before scan) ──────────────────────────────────────────────
  if (!scanResult) {
    return (
      <div className="gan-otb">
        <SidePicker side={playerSide} setSide={setPlayerSide} />

        <label className="gan-drop">
          <input
            className="gan-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={e => handleFiles(e.target.files)}
          />
          <span className="gan-drop-icon" aria-hidden>📷</span>
          <span className="gan-drop-title">{tr("Tap to upload scoresheet photos")}</span>
          <span className="gan-drop-sub">{tr("Up to 5 images (JPG, PNG, WEBP). Take a clear, well-lit photo for best results.")}</span>
        </label>

        {files.length > 0 && (
          <div className="gan-previews">
            {files.map((f, i) => (
              <div key={i} className="gan-preview">
                <img src={previews[i]} alt={tr("scoresheet {v0}", { v0: i + 1 })} />
                <button
                  type="button"
                  className="gan-preview-remove"
                  onClick={() => removeFile(i)}
                  aria-label={tr("Remove")}
                >×</button>
                <span className="gan-preview-name">{tr("Page")} {i + 1}</span>
              </div>
            ))}
          </div>
        )}

        <div className="gan-actions">
          <button
            type="button"
            className="ui-btn ui-btn-primary ui-btn-lg"
            disabled={!files.length || scanning}
            onClick={onScan}
          >
            {scanning ? tr('Reading scoresheet…') : tr('📷 Scan Scoresheet')}
          </button>
        </div>

        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}
      </div>
    );
  }

  // ── Review panel (after scan) ──────────────────────────────────────────────
  return (
    <div className="gan-otb">
      <div>
        <p className="gan-review-title">
          📋 {scanResult.totalMoves} {tr("moves detected")}
          {hasAmbiguous
            ? <span className="gan-tone" data-tone="warning"> · {tr("{v0} need correction", { v0: scanResult.ambiguous.length })}</span>
            : <span className="gan-tone" data-tone="success"> {tr("· All moves recognised")}</span>
          }
        </p>
        <p className="gan-review-sub">
          {hasAmbiguous
            ? tr('Fix the highlighted moves below, then click Analyse.')
            : tr('Review your game — if everything looks correct, click Analyse Game.')}
        </p>
      </div>

      <MoveListTable allMoves={scanResult.allMoves || []} />

      {hasAmbiguous && (
        <div className="gan-section">
          <p className="gan-review-title">{tr("⚠️ Moves that need correction")}</p>
          <OTBConfirmPanel
            scanResult={scanResult}
            onConfirm={onConfirmMoves}
            onCancel={onReset}
            submitting={analyzing}
          />
        </div>
      )}

      {allClean && (
        <div className="gan-actions">
          <button
            type="button"
            className="ui-btn ui-btn-primary ui-btn-lg"
            disabled={analyzing}
            onClick={onAnalyze}
          >
            {analyzing ? tr('Starting analysis…') : tr('✅ Analyse Game →')}
          </button>
        </div>
      )}

      <div className="gan-center">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onReset}>
          {tr("🔄 Re-scan with different image")}
        </button>
      </div>

      {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

const ANALYSIS_JOB_KEY = 'analysisJob';

function saveAnalysisJob(cacheId, platform, username) {
  localStorage.setItem(ANALYSIS_JOB_KEY, JSON.stringify({ cacheId, platform, username, startedAt: Date.now() }));
  // Dispatch so Sidebar gets notified immediately
  window.dispatchEvent(new StorageEvent('storage', { key: ANALYSIS_JOB_KEY }));
}

function clearAnalysisJob() {
  localStorage.removeItem(ANALYSIS_JOB_KEY);
  window.dispatchEvent(new StorageEvent('storage', { key: ANALYSIS_JOB_KEY }));
}

function loadAnalysisJob() {
  try {
    const raw = localStorage.getItem(ANALYSIS_JOB_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function registerAnalysisUsage(cacheId, platform, username) {
  if (!cacheId || !platform) return;
  try {
    await api.post('/api/game-analysis/usage', {
      cacheId,
      platform,
      username: platform === 'chessnexus' ? '' : username.trim()
    });
  } catch (err) {
    console.error('Failed to record analysis usage', err);
  }
}

// ─── Login prompt for features requiring an account ─────────────────────────
function LoginPrompt({ feature }) {
  return (
    <div className="gan-login">
      <span className="gan-login-icon" aria-hidden>🔒</span>
      <p className="gan-login-text">
        <strong>{feature}</strong> {tr("is only available to logged-in users. Create a free account to use this feature.")}
      </p>
      <div className="gan-login-actions">
        <Link to="/login" className="ui-btn ui-btn-primary ui-btn-sm">{tr("Log in")}</Link>
        <Link to="/signup-request" className="ui-btn ui-btn-secondary ui-btn-sm">{tr("Sign up free")}</Link>
      </div>
    </div>
  );
}

export default function GameAnalysis() {
  const { user } = useAuth();
  // ?platform=lichess|chesscom|chessnexus opens that tab (Training Path reminders link here).
  const [platform, setPlatform]           = useState(() => {
    const p = new URLSearchParams(window.location.search).get('platform');
    // Nothing chosen until the user picks a source (or a link names one).
    return ['chesscom', 'lichess', 'chessnexus'].includes(p) ? p : null;
  });
  const [username, setUsername]           = useState('');
  const [isOwnAccount, setIsOwnAccount]   = useState(true);  // false = scout mode
  const [timeClass, setTimeClass]         = useState('all'); // ChessNexus time-control filter
  const [loading, setLoading]             = useState(false);
  const [runningInBackground, setRunningInBackground] = useState(false); // navigated away and came back
  const [error, setError]                 = useState(null);
  const [cacheId, setCacheId]             = useState(null);
  const [pollStatus, setPollStatus]       = useState(null); // 'pending' | 'done' | 'error'
  const [progress, setProgress]           = useState(null);
  const [result, setResult]               = useState(null);
  const [userProfile, setUserProfile]     = useState(null);
  const [lastAnalysis, setLastAnalysis]   = useState(null); // { analyzedAt, platform, chessPlatformUsername }
  const [loadingPrev, setLoadingPrev]     = useState(true);
  const [selectedGameIndex, setSelectedGameIndex] = useState(null);
  const [history, setHistory]             = useState([]);

  // ── Where to slot the game replay inside the button grid ──────────────────
  // The board is rendered as a full-width item placed just after the row that
  // holds the selected button, so a tap on Game 2 opens the board right there
  // instead of ~14 rows further down past all 50 buttons.
  //
  // grid-row must be computed in JS because it depends on the COLUMN COUNT,
  // which is a CSS breakpoint (5 wide / 3 on tablet+phone). The media query is
  // the single source of truth — this mirrors it rather than guessing from a
  // width constant, so the two cannot disagree.
  const [gameCols, setGameCols] = useState(5);
  useEffect(() => {
    // Matches .gan-games in css/game-analysis.css: 3 per row at 768px and
    // below, 5 above (min-[769px]:grid-cols-5).
    const mq = window.matchMedia('(max-width: 768px)');
    const apply = () => setGameCols(mq.matches ? 3 : 5);
    apply();
    // addEventListener on MediaQueryList is unsupported on older Safari, which
    // still has addListener — fall back so the layout is not stuck at 5.
    if (mq.addEventListener) mq.addEventListener('change', apply);
    else mq.addListener(apply);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', apply);
      else mq.removeListener(apply);
    };
  }, []);

  // Grid rows are 1-based, so the button at index i sits on row
  // floor(i / cols) + 1 and the replay goes on the row after it.
  const replayGridRow = selectedGameIndex === null
    ? undefined
    : Math.floor(selectedGameIndex / gameCols) + 2;
  // Opening Repertoire UI was removed — repertoire is no longer fetched/shown.
  const [usageLoggedForCacheId, setUsageLoggedForCacheId] = useState(null);

  // ── OTB scoresheet scanner state ─────────────────────────────────────────
  const [otbFiles, setOtbFiles] = useState([]);              // File[]
  const [otbPlayerSide, setOtbPlayerSide] = useState('white');
  const [otbScanResult, setOtbScanResult] = useState(null);  // { scanId, ambiguous, confirmedMoves, totalMoves }
  const [otbScanning, setOtbScanning] = useState(false);
  const [otbAnalyzing, setOtbAnalyzing] = useState(false);
  const [otbError, setOtbError] = useState(null);
  const [otbLimitReached, setOtbLimitReached] = useState(false);

  // ── Detailed-report (server) state — used by Quick Analyze's report button ──
  const [pgnAnalyzing, setPgnAnalyzing] = useState(false);
  const [pgnError, setPgnError] = useState(null);

  // ── Quick Analyze state (FEN/PGN → live engine board, nothing saved to DB) ──
  const [quickPgn, setQuickPgn] = useState('');
  const [quickError, setQuickError] = useState(null);
  // Live analysis on this page: { key, ply, game } — GameReplay with Stockfish,
  // square evals and the move list, the tools moved under its board.
  const [liveGame, setLiveGame] = useState(null);
  // Board editor's flip: turns the board round from the side it shows by default
  const [boardFlip, setBoardFlip] = useState(false);
  const [quickSide, setQuickSide] = useState('white'); // whose moves the Detailed Report scores
  // Games from an imported .pgn file (a file can hold many) and the chosen one
  const [pgnFile, setPgnFile] = useState(null); // { name, games: [pgn…], index }

  // The board on the left: always a position (start by default). A pasted or
  // imported PGN shows the position its game starts from; the board editor
  // edits it directly. fenText is what's typed in the FEN box.
  const [boardFen, setBoardFen] = useState(START_FEN);
  const [fenText, setFenText] = useState(START_FEN);
  const [showEditor, setShowEditor] = useState(false);
  const [editTool, setEditTool] = useState('move'); // 'move' | 'erase' | a piece letter

  const showPosition = (fen) => { setBoardFen(fen); setFenText(fen); };
  // A hand-made position is no longer the pasted game, so the PGN goes.
  const editBoard = (fen) => {
    showPosition(fen);
    if (quickPgn) { setQuickPgn(''); setPgnFile(null); }
  };
  const handleFenInput = (text) => {
    setFenText(text);
    const fen = normalizeFen(text);
    if (fen) {
      setBoardFen(fen);
      if (quickPgn) { setQuickPgn(''); setPgnFile(null); }
    }
  };
  const handlePgnInput = (text) => {
    setQuickPgn(text);
    setPgnFile(null);
    showPosition(pgnStartFen(text));
  };

  const pollRef = useRef(null);

  // Opening Repertoire feature removed — keep a no-op so existing call sites stay
  // valid without fetching/showing the (now-removed) repertoire panel.
  const fetchRepertoire = useCallback(() => {}, []);

  // Fetch user profile to pre-fill usernames
  useEffect(() => {
    api.get('/api/auth/me').then(res => {
      const u = res.data?.user;
      if (u) {
        setUserProfile(u);
        if (u.chessComUsername) setUsername(u.chessComUsername);
      }
    }).catch(() => {});
  }, []);

  // Auto-load on page open: resume pending job OR show last completed result
  useEffect(() => {
    api.get('/api/game-analysis/latest')
      .then(res => {
        if (!res.data?.found) return;

        if (res.data.status === 'pending') {
          // There is an in-progress server-side job — resume polling
          const job = loadAnalysisJob();
          setCacheId(res.data.cacheId);
          setPollStatus('pending');
          setProgress(res.data.progress);
          setLoading(false);
          setRunningInBackground(true); // show the "came back" banner
          startPolling(res.data.cacheId);
          // Restore username/platform from localStorage if available
          if (job) {
            setPlatform(job.platform || 'chesscom');
            setUsername(job.username || '');
          }
        } else {
          // Done result
          setLastAnalysis({
            analyzedAt: res.data.analyzedAt,
            platform: res.data.platform,
            chessPlatformUsername: res.data.chessPlatformUsername
          });
          setResult(res.data.result);
          setPollStatus('done');
          clearAnalysisJob();
          if (res.data.platform !== 'chessnexus') fetchRepertoire(res.data.platform, res.data.chessPlatformUsername);
          if (res.data.cacheId && usageLoggedForCacheId !== res.data.cacheId) {
            registerAnalysisUsage(res.data.cacheId, res.data.platform, res.data.chessPlatformUsername)
              .then(() => setUsageLoggedForCacheId(res.data.cacheId));
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPrev(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-fill username when platform changes
  useEffect(() => {
    if (!userProfile) return;
    if (platform === 'chesscom' && userProfile.chessComUsername) {
      setUsername(userProfile.chessComUsername);
    } else if (platform === 'lichess' && userProfile.lichessUsername) {
      setUsername(userProfile.lichessUsername);
    } else {
      setUsername('');
    }
  }, [platform, userProfile]);

  // Fetch history snapshots (updated whenever a new result arrives)
  const fetchHistory = useCallback(() => {
    api.get('/api/game-analysis/history')
      .then(res => setHistory(res.data.history || []))
      .catch(() => {});
  }, []);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  // Start polling when we have a cacheId and status is pending
  const startPolling = useCallback((id, ownAccount = true) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await api.get(`/api/game-analysis/status/${id}`);
        const { status, progress: prog, result: res_result, error: err } = res.data;
        setProgress(prog);
        setPollStatus(status);

        if (status === 'done') {
          clearInterval(pollRef.current);
          clearAnalysisJob();
          setLastAnalysis(null); // new result replaces the old one
          setResult(res_result);
          setLoading(false);
          setRunningInBackground(false);
          fetchHistory(); // refresh progress history after each completed analysis
          if (ownAccount && platform !== 'chessnexus') fetchRepertoire(platform, username.trim()); // only save/show for own account on external platforms
          if (id && usageLoggedForCacheId !== id) {
            registerAnalysisUsage(id, platform, username).then(() => setUsageLoggedForCacheId(id));
          }
        } else if (status === 'error') {
          clearInterval(pollRef.current);
          clearAnalysisJob();
          setError(err || 'Analysis failed. Please try again.');
          setLoading(false);
          setRunningInBackground(false);
        }
      } catch {
        // keep polling on temporary network errors
      }
    }, 3000);
  }, [fetchHistory, fetchRepertoire, platform, username, user]);

  useEffect(() => {
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  async function handleAnalyze(e) {
    e.preventDefault();
    if (platform === 'otb') return; // these have their own analyze flow
    if (platform !== 'chessnexus' && !username.trim()) {
      setError(tr('Please enter your username.'));
      return;
    }

    setError(null);
    setResult(null);
    setCacheId(null);
    setPollStatus(null);
    setProgress(null);
    setLastAnalysis(null);
    setLoading(true);
    setRunningInBackground(false);

    // Guests are always scout mode; logged-in users respect their toggle
    const effectiveIsOwnAccount = !user ? false : (platform === 'chessnexus' ? true : isOwnAccount);

    try {
      const res = await api.post('/api/game-analysis/start', {
        platform,
        username: platform === 'chessnexus' ? '' : username.trim(),
        force: true,
        isOwnAccount: effectiveIsOwnAccount,
        ...(platform === 'chessnexus' ? { timeClass } : {})
      });

      const { cacheId: id, status, result: cachedResult } = res.data;
      setCacheId(id);
      setPollStatus(status);

      // Save username to profile silently — only for logged-in users on their own account
      if (user && effectiveIsOwnAccount && platform !== 'chessnexus') {
        if (platform === 'chesscom') {
          api.patch('/api/user/chess-usernames', { chessComUsername: username.trim() }).catch(() => {});
        } else {
          api.patch('/api/user/chess-usernames', { lichessUsername: username.trim() }).catch(() => {});
        }
      }

      if (status === 'done' && cachedResult) {
        // Cache hit — show instantly
        clearAnalysisJob();
        setResult(cachedResult);
        setLoading(false);
        // No opening repertoire for ChessNexus (no ECO codes in arena games)
        if (effectiveIsOwnAccount && platform !== 'chessnexus') fetchRepertoire(platform, username.trim());
        if (id && usageLoggedForCacheId !== id) {
          registerAnalysisUsage(id, platform, username).then(() => setUsageLoggedForCacheId(id));
        }
      } else {
        // Save job to localStorage so user can navigate away and come back
        saveAnalysisJob(id, platform, username.trim());
        // Poll for progress
        startPolling(id, effectiveIsOwnAccount);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to start analysis. Please try again.');
      setLoading(false);
    }
  }

  // ── OTB scoresheet handlers ────────────────────────────────────────────────
  function handleOtbReset() {
    setOtbFiles([]);
    setOtbScanResult(null);
    setOtbError(null);
    setOtbScanning(false);
    setOtbAnalyzing(false);
    setOtbLimitReached(false);
  }

  async function handleOtbScan() {
    setOtbError(null);
    if (!otbFiles.length) {
      setOtbError(tr('Please upload at least one scoresheet image.'));
      return;
    }

    setOtbScanning(true);
    setOtbScanResult(null);

    try {
      const fd = new FormData();
      otbFiles.forEach(f => fd.append('images', f));
      fd.append('playerSide', otbPlayerSide);

      const res = await api.post('/api/otb-analysis/scan', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const data = res.data;
      setOtbScanResult(data);
      // Always show the review panel — user must confirm before analysis starts
    } catch (err) {
      const data = err?.response?.data;
      if (data?.limitReached) {
        setOtbLimitReached(true);
        setOtbError(data.message || 'Monthly scan limit reached.');
      } else {
        setOtbError(data?.message || 'Failed to scan scoresheet.');
      }
    } finally {
      setOtbScanning(false);
    }
  }

  async function handleOtbConfirmMoves(resolvedList) {
    if (!otbScanResult) return;
    await submitOtbForAnalysis(otbScanResult.scanId, resolvedList);
  }

  async function submitOtbForAnalysis(scanId, resolvedMoves) {
    setOtbError(null);
    setOtbAnalyzing(true);
    setError(null);
    setResult(null);
    setLastAnalysis(null);

    try {
      const res = await api.post('/api/otb-analysis/analyze', {
        scanId,
        resolvedMoves,
        playerSide: otbPlayerSide
      });
      const { cacheId: id, status } = res.data;
      setCacheId(id);
      setPollStatus(status);
      setLoading(true);
      setOtbScanResult(null);
      setOtbFiles([]);
      startPolling(id, true);
    } catch (err) {
      const msg = err?.response?.data?.message || tr('Failed to analyse OTB game.');
      const failedIndex = err?.response?.data?.failedIndex;
      setOtbError(typeof failedIndex === 'number'
        ? tr("{msg} (Move #{v1})", { msg: msg, v1: failedIndex + 1 })
        : msg);
    } finally {
      setOtbAnalyzing(false);
    }
  }

  // Replays a pasted PGN move by move and names the first move that can't be
  // played, e.g. "Move 4. Qf4 is not a legal move…". Returns null if all legal.
  function describePgnProblem(pgn) {
    let start;
    const fenTag = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
    try { start = new Chess(fenTag ? fenTag[1] : undefined); } catch { return null; }
    const body = pgn
      .replace(/\[[^\]]*\]/g, ' ')        // header tags
      .replace(/\{[^}]*\}/g, ' ')          // {comments}
      .replace(/;[^\n]*/g, ' ')            // ; comments
      .replace(/\$\d+/g, ' ');             // $NAGs
    // Drop variations (nested parentheses), innermost first.
    let flat = body;
    while (/\([^()]*\)/.test(flat)) flat = flat.replace(/\([^()]*\)/g, ' ');
    const tokens = flat.split(/\s+/)
      .map(t => t.replace(/^\d+\.(\.\.)?/, '').replace(/[!?]+$/, ''))
      .filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    for (const san of tokens) {
      const moveNo = start.moveNumber();
      const label = start.turn() === 'w' ? `${moveNo}. ${san}` : `${moveNo}... ${san}`;
      let ok = false;
      try { ok = !!start.move(san, { strict: false }); } catch { ok = false; }
      if (!ok) {
        return tr("Move {label} is not a legal move in that position — please check the game and fix that move.", { label: label });
      }
    }
    return null;
  }

  // ── PGN file import: put the chosen game in the PGN box, and pick the
  // user's colour when one of the players is them (chess.com / lichess /
  // ChessNexus username).
  function choosePgnGame(pgn) {
    setQuickPgn(pgn);
    showPosition(pgnStartFen(pgn));
    setQuickError(null);
    const mine = [userProfile?.chessComUsername, userProfile?.lichessUsername, userProfile?.username, user?.username]
      .filter(Boolean).map(n => n.toLowerCase());
    const white = pgnTag(pgn, 'White').toLowerCase();
    const black = pgnTag(pgn, 'Black').toLowerCase();
    if (white && mine.includes(white)) setQuickSide('white');
    else if (black && mine.includes(black)) setQuickSide('black');
  }

  function handlePgnImport(games, name) {
    setPgnFile({ name, games, index: 0 });
    choosePgnGame(games[0]);
  }

  // ── Live analysis ─────────────────────────────────────────────────────────
  // The live board keeps the editor's flip: the side shown at the bottom.
  const flipSide = (side) => (boardFlip ? (side === 'black' ? 'white' : 'black') : side);
  function startLive(pgn, playerSide, ply = 0) {
    setShowEditor(false);
    setLiveGame({ key: Date.now(), ply, game: { pgn, playerSide, moveAnalysis: [], opening: tr('Quick Analyze') } });
    // The title goes away in live mode: bring the board into view
    // (Quick Analyze is pressed from lower down the page).
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // First move played on the setup board: analyse from there, live.
  function handleBoardMove(from, to) {
    let c;
    try { c = new Chess(boardFen); } catch { return; }
    let move = null;
    try { move = c.move({ from, to, promotion: 'q' }); } catch { move = null; }
    if (!move) return;
    const pgn = c.pgn();
    // A fresh game: forget variations saved for an earlier "1. e4" session.
    try { localStorage.removeItem(treeStorageKey(pgn)); } catch { /* ignore */ }
    if (quickPgn) { setQuickPgn(''); setPgnFile(null); }
    setQuickError(null);
    startLive(pgn, flipSide(quickSide), 1);
  }

  // Back to the setup board (start position, or the PGN's start).
  function leaveLive() {
    setLiveGame(null);
  }

  // ── Quick Analyze — open the live engine board from the PGN, or else from
  // the position on the board. No server call, nothing saved to DB.
  function handleQuickAnalyze() {
    setQuickError(null);
    const pgn = quickPgn.trim();

    if (pgn) {
      const c = new Chess();
      let ok = true;
      try { if (c.loadPgn(pgn, { strict: false }) === false) ok = false; } catch { ok = false; }
      if (!ok || c.history().length < 1) {
        setQuickError(describePgnProblem(pgn) || tr('Could not read that PGN. Paste a valid PGN with at least one move.'));
        return;
      }
      // Re-emit a clean PGN from the parsed moves (from the game's own start).
      const sans = c.history();
      const startFen = pgnStartFen(pgn);
      const clean = startFen === START_FEN ? new Chess() : new Chess(startFen);
      sans.forEach(s => clean.move(s, { strict: false }));
      startLive(clean.pgn(), flipSide(quickSide));
      return;
    }

    const fen = boardFen;
    // Need exactly one king per side for a legal, analysable position.
    const placement = fen.split(' ')[0];
    if ((placement.match(/K/g) || []).length !== 1 || (placement.match(/k/g) || []).length !== 1) {
      setQuickError(tr('Set up exactly one White king and one Black king before analysing.'));
      return;
    }
    try { new Chess(fen); } catch {
      setQuickError(tr('That FEN is not valid. Check it and try again.'));
      return;
    }
    const side = (fen.split(' ')[1] === 'b') ? 'black' : 'white';
    const headerPgn = `[SetUp "1"]\n[FEN "${fen}"]\n\n*`;
    startLive(headerPgn, flipSide(side));
  }

  // Quick Analyze → full server-side detailed report (reuses the PGN pipeline).
  async function handleQuickDetailed() {
    setQuickError(null);
    setPgnError(null);
    const pgn = quickPgn.trim();
    if (!pgn) { setQuickError(tr('Paste a PGN (with moves) to get a detailed report.')); return; }
    // Catch an illegal move here so the user is told WHICH move is wrong
    // instead of the server's generic "could not read that PGN".
    const problem = describePgnProblem(pgn);
    if (problem) { setPgnError(problem); return; }
    setPgnAnalyzing(true);
    setError(null);
    setResult(null);
    setLastAnalysis(null);
    try {
      const res = await api.post('/api/otb-analysis/analyze-pgn', { pgn, playerSide: quickSide });
      const { cacheId: id, status } = res.data;
      setCacheId(id);
      setPollStatus(status);
      setLoading(true);
      startPolling(id, true);
    } catch (err) {
      setPgnError(err?.response?.data?.message || 'Failed to analyse that PGN. Please check it and try again.');
    } finally {
      setPgnAnalyzing(false);
    }
  }

  const progressPct = progress
    ? Math.round(((progress.current || 0) / Math.max(progress.total || 10, 1)) * 100)
    : 0;

  const isGuest = !user || user.role === 'guest';
  const isExternal = platform === 'chesscom' || platform === 'lichess';
  const platformName = platform === 'chesscom' ? 'chess.com' : 'lichess';
  const PLATFORMS = [
    { id: 'chesscom',   icon: <ChessComLogo />, label: tr("Chess.com") },
    { id: 'lichess',    icon: <LichessLogo />,  label: tr("Lichess") },
    { id: 'chessnexus', icon: <span aria-hidden>⚡</span>, label: tr("ChessNexus") },
    { id: 'otb',        icon: <span aria-hidden>📷</span>, label: tr("OTB Scoresheet") },
  ];

  const selectedPlatformIndex = PLATFORMS.findIndex(p => p.id === platform);
  // The chosen source's controls (account / username / time control / OTB)
  const platformForm = (
    <div className="gan-platform-form">
                  {/* Account mode toggle — logged-in non-guest users only, chess.com / lichess */}
                  {!isGuest && isExternal && (
                    <>
                      <div className="gan-seg is-stack">
                        <button
                          type="button"
                          className="gan-seg-btn"
                          aria-pressed={isOwnAccount}
                          onClick={() => setIsOwnAccount(true)}
                        >
                          {tr("👤 My Account")}
                        </button>
                        <button
                          type="button"
                          className="gan-seg-btn"
                          aria-pressed={!isOwnAccount}
                          onClick={() => setIsOwnAccount(false)}
                        >
                          {tr("🔭 Check Another Player")}
                        </button>
                      </div>
                      {!isOwnAccount && (
                        <p className="gan-note" data-tone="warning">
                          {tr("🔭 Scout mode: analyzes 50 games — results not saved to your profile.")}
                        </p>
                      )}
                    </>
                  )}

                  {/* Guest notice for chess.com / lichess */}
                  {isGuest && isExternal && (
                    <p className="gan-note" data-tone="warning">
                      <span>
                        {tr("🔭 Analysing 50 games in scout mode.")} <Link to="/login">{tr("Log in")}</Link> {tr("to track your progress over time.")}
                      </span>
                    </p>
                  )}

                  {platform === 'otb' ? (
                    !isGuest ? (
                      <OTBSection
                        files={otbFiles}
                        setFiles={setOtbFiles}
                        playerSide={otbPlayerSide}
                        setPlayerSide={setOtbPlayerSide}
                        scanResult={otbScanResult}
                        scanning={otbScanning}
                        analyzing={otbAnalyzing}
                        error={otbError}
                        limitReached={otbLimitReached}
                        onScan={handleOtbScan}
                        onConfirmMoves={handleOtbConfirmMoves}
                        onAnalyze={() => submitOtbForAnalysis(otbScanResult?.scanId, [])}
                        onReset={handleOtbReset}
                      />
                    ) : (
                      <LoginPrompt feature={tr("OTB Scoresheet Scanner")} />
                    )
                  ) : platform === 'chessnexus' ? (
                    !isGuest ? (
                      <>
                        <p className="gan-note" data-tone="accent">
                          <span className="gan-note-icon" aria-hidden>🏆</span>
                          <span>{tr("Your last 50 finished Arena Tournament games on ChessNexus will be analyzed automatically.")}</span>
                        </p>
                        <div className="gan-row">
                          <span className="gan-row-label">{tr("Time control:")}</span>
                          <div className="gan-seg is-inline">
                            {['all', 'bullet', 'blitz', 'rapid'].map((tc) => (
                              <button
                                key={tc}
                                type="button"
                                className="gan-seg-btn"
                                aria-pressed={timeClass === tc}
                                onClick={() => setTimeClass(tc)}
                                disabled={loading}
                              >
                                {tc === 'all' ? tr('All') : tr(tc.charAt(0).toUpperCase() + tc.slice(1))}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="gan-note" data-tone="muted">
                          {tr("💡 Bullet blunders are mostly time-scrambles — pick Rapid or Blitz to focus on mistakes worth learning from.")}
                        </p>
                      </>
                    ) : (
                      <LoginPrompt feature={tr("ChessNexus Analysis")} />
                    )
                  ) : (
                    <input
                      className="ui-input"
                      type="text"
                      aria-label={tr("Username")}
                      placeholder={isOwnAccount
                        ? tr("Your {v0} username", { v0: platformName })
                        : tr("Any {v0} username", { v0: platformName })}
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      maxLength={50}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  )}

                  {platform !== 'otb' && !(platform === 'chessnexus' && isGuest) && (
                    <button
                      type="submit"
                      className="ui-btn ui-btn-primary ui-btn-lg gan-full"
                      disabled={loading || (platform !== 'chessnexus' && !username.trim())}
                    >
                      {loading ? tr('Analyzing…') : tr('Analyze')}
                    </button>
                  )}

    </div>
  );

  // Sources + single-game tools: right of the board before the first move,
  // under the live board after it.
  const toolsPanel = (
    <>
      {liveGame && (
        <div className="gan-live-bar">
          <span className="gan-live-badge"><span className="gan-pulse" aria-hidden />{tr("Live analysis")}</span>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={leaveLive}>
            {tr("⟲ New board")}
          </button>
        </div>
      )}
      <form onSubmit={handleAnalyze} className="gan-form">
        <p className="gan-panel-title">{tr("Analyze your last 50 games")}</p>
        {/* Two rows of two. The chosen source's form opens right under
            its own row; tapping the chosen button again closes it. */}
        <div className="gan-platforms" role="group" aria-label={tr("Where are your games?")}>
          {PLATFORMS.map((p, i) => (
            <React.Fragment key={p.id}>
              <button
                type="button"
                className="gan-platform"
                aria-pressed={platform === p.id}
                aria-expanded={platform === p.id}
                onClick={() => setPlatform(cur => (cur === p.id ? null : p.id))}
              >
                {p.icon}<span>{p.label}</span>
              </button>
              {platform && i % 2 === 1 && Math.floor(selectedPlatformIndex / 2) === Math.floor(i / 2) && platformForm}
            </React.Fragment>
          ))}
        </div>
        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

      </form>

      {/* ── One game: import / set up, then analyse ── */}
      <div className="gan-single">
        <div className="gan-or">{tr("or analyze one game")}</div>
        <div className="gan-tools">
          <PgnImportButton
            onImport={handlePgnImport}
            onError={msg => { setPgnFile(null); setQuickError(msg); }}
          />
          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            aria-pressed={showEditor && !liveGame}
            onClick={() => {
              if (liveGame) { setLiveGame(null); setShowEditor(true); }
              else setShowEditor(v => !v);
            }}
          >
            {showEditor && !liveGame ? tr('✕ Close editor') : tr('✏️ Board editor')}
          </button>
        </div>

        {pgnFile && (
          <div className="gan-pgn-file">
            <span className="gan-pgn-file-name">
              📄 {pgnFile.name} · {pgnFile.games.length === 1 ? tr("1 game") : tr("{v0} games", { v0: pgnFile.games.length })}
            </span>
            {pgnFile.games.length > 1 && (
              <select
                className="ui-select"
                aria-label={tr("Game in this file")}
                value={pgnFile.index}
                onChange={e => {
                  const index = Number(e.target.value);
                  setPgnFile(f => ({ ...f, index }));
                  choosePgnGame(pgnFile.games[index]);
                }}
              >
                {pgnFile.games.slice(0, 500).map((g, i) => (
                  <option key={i} value={i}>{pgnGameLabel(g, i)}</option>
                ))}
              </select>
            )}
          </div>
        )}

        <textarea
          className="ui-textarea gan-mono gan-pgn-box"
          aria-label={tr("PGN")}
          placeholder={tr('Paste a PGN here, import a .pgn file, or drop one here…\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 …')}
          value={quickPgn}
          onChange={e => handlePgnInput(e.target.value)}
          onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
          onDrop={async e => {
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            e.preventDefault();
            if (file.size > PGN_MAX_BYTES) { setQuickError(tr('That file is too large. PGN files up to 5 MB can be imported.')); return; }
            const games = splitPgnGames(await file.text());
            if (games.length) handlePgnImport(games, file.name);
            else setQuickError(tr('That file has no games in it.'));
          }}
          rows={4}
          spellCheck={false}
        />
        <SidePicker side={quickSide} setSide={setQuickSide} />
        <div className="gan-tools">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={handleQuickAnalyze}
          >
            {tr("⚡ Quick Analyze")}
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            disabled={pgnAnalyzing || loading || !quickPgn.trim()}
            title={!quickPgn.trim() ? tr('Paste a PGN to get a detailed report') : undefined}
            onClick={handleQuickDetailed}
          >
            {pgnAnalyzing ? tr('Starting…') : tr('📊 Detailed Report')}
          </button>
        </div>
        {quickError && <div className="ui-alert ui-alert-error" role="alert">{quickError}</div>}
        {pgnError && <div className="ui-alert ui-alert-error" role="alert">{pgnError}</div>}
      </div>
    </>
  );

  return (
    <div className="ui-theme ui-page gan-page">
      <div className="gan-wrap">

        {/* ── Header (hidden once a move is made: board, moves and tools only) ── */}
        {!liveGame && (
        <div className="gan-head">
          <header className="ui-page-header">
            <p className="ui-eyebrow">{tr("Game analysis")}</p>
            <div className="gan-title-row">
              <h1 className="ui-page-title">{tr("Analyze My Games")}</h1>
              {!isGuest && (
                <Link to="/nexus-supporter" className="gan-support">
                  <span aria-hidden>♞</span>{tr("Support ChessNexus")}
                </Link>
              )}
            </div>
          </header>
        </div>
        )}

        {lastAnalysis && !liveGame && (
          <div className="gan-banner">
            <span aria-hidden>📊</span>
            <span>
              {tr("Showing your last analysis for")} <strong>{lastAnalysis.chessPlatformUsername}</strong> {tr("on")}{' '}
              <strong>{
                lastAnalysis.platform === 'chesscom' ? 'chess.com' :
                lastAnalysis.platform === 'lichess' ? 'lichess' :
                'ChessNexus Arena'
              }</strong>
              {' '}{tr("· Analyzed on")} {new Date(lastAnalysis.analyzedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <span className="gan-banner-hint">{tr("Run a new analysis below to refresh.")}</span>
          </div>
        )}

        {liveGame ? (
          // Live analysis: board + Stockfish / square evals / moves (GameReplay),
          // with every other tool in one full-width card under it all.
          <div className="gan-live">
            <GameReplay
              key={liveGame.key}
              game={liveGame.game}
              quick
              hideHeader
              themedCards
              totalGames={1}
              seekPly={liveGame.ply}
              seekNonce={liveGame.key}
              onClose={leaveLive}
              belowAll={<div className="ui-card"><div className="gan-panel gan-live-panel">{toolsPanel}</div></div>}
            />
          </div>
        ) : (
          <div className="gan-studio">

            {/* ── LEFT: the board (start position, an imported game's start, or the editor) ── */}
            <div className="ui-card"><div className="gan-board-card">
              <div className="gan-board-wrap">
                <AnalysisBoard
                  fen={boardFen}
                  flipped={(quickSide === 'black') !== boardFlip}
                  editable={showEditor}
                  tool={editTool}
                  onEdit={editBoard}
                  playable={!showEditor}
                  onMove={handleBoardMove}
                />
              </div>
              <div className="gan-fen">
                <input
                  className={`ui-input gan-mono${fenText.trim() && !normalizeFen(fenText) ? ' is-invalid' : ''}`}
                  type="text"
                  aria-label={tr("FEN")}
                  value={fenText}
                  onChange={e => handleFenInput(e.target.value)}
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="ui-btn ui-btn-secondary"
                  onClick={() => navigator.clipboard?.writeText(boardFen).catch(() => {})}
                >
                  {tr("Copy")}
                </button>
              </div>
              {!showEditor && (
                <p className="gan-board-hint">{tr("Make a move on the board to analyse it live with Stockfish.")}</p>
              )}
              {fenText.trim() && !normalizeFen(fenText) && (
                <p className="gan-field-error">{tr("That FEN is not valid. Check it and try again.")}</p>
              )}
            </div></div>

            {/* ── RIGHT: where the games come from, then single-game tools;
                 the board editor takes this place while it is open ── */}
            {showEditor ? (
              <div className="ui-card gan-editor-slot"><div className="gan-panel gan-editor-card">
                <div className="gan-editor-head">
                  <p className="gan-panel-title">{tr("Board editor")}</p>
                  <div className="gan-editor-head-actions">
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setBoardFlip(f => !f)}>
                      {tr("⇅ Flip board")}
                    </button>
                    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => setShowEditor(false)}>
                      {tr("✓ Done")}
                    </button>
                  </div>
                </div>
                <BoardEditorPanel
                  fen={boardFen}
                  tool={editTool}
                  setTool={setEditTool}
                  onEdit={editBoard}
                />
              </div></div>
            ) : (
              <div className="ui-card"><div className="gan-panel">{toolsPanel}</div></div>
            )}
          </div>
        )}

        {/* ── Background-running banner (returned to page while analysis is in progress) ── */}
        {runningInBackground && pollStatus === 'pending' && (
          <div className="gan-running" role="status">
            <div className="gan-running-top">
              <span className="gan-pulse" aria-hidden />
              <div>
                <div className="gan-running-title">{tr("Analysis running in the background")}</div>
                <div className="gan-running-sub">
                  {progress?.stage || tr('Analysing your games with Stockfish…')}
                  {progress && ` (${progress.current}/${progress.total})`}
                </div>
              </div>
            </div>
            <div className="gan-bar">
              {/* width = analysis progress (data) */}
              <div className="gan-bar-fill" style={{ width: `${Math.max(progressPct, 4)}%` }} />
            </div>
          </div>
        )}

        {/* ── Loading / Progress (just-started, user is still on the page) ── */}
        {loading && !runningInBackground && (
          <div className="ui-card gan-progress-card"><div className="gan-progress" role="status">
            <div className="gan-progress-stage">
              {progress?.stage || tr('Starting analysis…')}
            </div>
            <div className="gan-bar">
              {/* width = analysis progress (data) */}
              <div className="gan-bar-fill" style={{ width: `${Math.max(progressPct, 3)}%` }} />
            </div>
            <div className="gan-progress-text">
              {progress
                ? tr("Game {current} of {total} — Chess Nexus analysis in progress", { current: progress.current, total: progress.total })
                : tr('Fetching games…')}
            </div>
            <div className="gan-progress-note">
              {isOwnAccount
                ? <span>{tr("👋 Analysing up to 50 games takes 10–15 minutes.")} <strong>{tr("You can freely browse other pages")}</strong> {tr("— the analysis keeps running in the background. Come back here anytime to see your results.")}</span>
                : <span>{tr("🔭 Scout mode analyses 50 games.")} <strong>{tr("You can freely browse other pages")}</strong> {tr("— come back anytime to see the results.")}</span>}
            </div>
          </div></div>
        )}

        {/* ── Results ── */}
        {result && (
          <div className="gan-results">

            {result.playstyle && (
              <Section title={tr("🧠 Your Playing Style")}>
                <PlaystyleCard playstyle={result.playstyle} />
              </Section>
            )}

            {/* Summary row */}
            <div className="gan-stats">
              <div className="ui-stat">
                <p className="ui-stat-label">{tr("Games Analyzed")}</p>
                <p className="ui-stat-value">{result.gamesAnalyzed}</p>
              </div>
              <div className="ui-stat">
                <p className="ui-stat-label">{tr("Record")}</p>
                <p className="ui-stat-value gan-fit">
                  <Wdl wins={result.wins} draws={result.draws} losses={result.losses} suffix />
                </p>
              </div>
              <div className="ui-stat">
                <p className="ui-stat-label">{tr("Overall Accuracy")}</p>
                <p className="ui-stat-value">
                  {result.overallAccuracy != null ? `${result.overallAccuracy}%` : '—'}
                </p>
              </div>
              {result.conversionStats && result.conversionStats.hadWinningPosition > 0 && (
                <div className="ui-stat">
                  <p className="ui-stat-label">{tr("Converted Wins")}</p>
                  <p className="ui-stat-value">
                    {result.conversionStats.converted}/{result.conversionStats.hadWinningPosition}
                  </p>
                  <p className="gan-stat-note">{tr("winning positions")}</p>
                </div>
              )}
            </div>

            <Section title={tr("📊 Game Phase Accuracy")}>
              <div className="gan-phases">
                <PhaseCard phase={tr("Opening")}    data={result.opening}    icon="♟" />
                <PhaseCard phase={tr("Middlegame")} data={result.middlegame} icon="⚔" />
                <PhaseCard phase={tr("Endgame")}    data={result.endgame}    icon="👑" />
              </div>
            </Section>

            {result.sessionBadges && result.sessionBadges.length > 0 && (
              <SessionBadges badges={result.sessionBadges} />
            )}

            {result.patterns && result.patterns.length > 0 && (
              <PatternsSection patterns={result.patterns} />
            )}

            {(result.peerComparison || result.timePressureStats) && (
              <div className="gan-section">
                {result.peerComparison && <PeerComparisonCard peerComparison={result.peerComparison} />}
                {result.timePressureStats && <TimePressureCard timePressureStats={result.timePressureStats} />}
              </div>
            )}

            {result.pieceHeatmap && (
              <PieceHeatmap pieceHeatmap={result.pieceHeatmap} worstPiece={result.worstPiece} />
            )}

            {result.endgameStats && result.endgameStats.length > 0 && (
              <Section title={tr("👑 Endgame Type Performance")}>
                <EndgameStats endgameStats={result.endgameStats} />
              </Section>
            )}

            {history.length >= 2 && (
              <ProgressHistoryCharts history={history} />
            )}

            {/* Per-Game Breakdown */}
            {result.games && result.games.length > 0 && (
              <Section
                title={tr("📋 Per-Game Breakdown")}
                desc={tr("Click a game to see full move-by-move Chess Nexus analysis.")}
              >
                {/* The replay is placed INSIDE the button grid, immediately after
                    the row holding the selected game — not after all 50 buttons.
                    With 50 games on a phone the board was ~14 rows below the tap,
                    well off-screen, so tapping a game looked like it did nothing.

                    It is a full-width grid item whose grid-row is computed from
                    the selected index, which keeps the buttons in their natural
                    source order (so tab order and screen-reader order still run
                    Game 1..50) while the board visually slots in mid-grid. */}
                <div className="gan-games">
                  {result.games.map((g, i) => (
                    <button
                      key={i}
                      type="button"
                      className="gan-game"
                      aria-pressed={selectedGameIndex === i}
                      onClick={() => setSelectedGameIndex(i)}
                    >
                      {tr("Game")} {g.gameNumber}
                    </button>
                  ))}
                  {selectedGameIndex !== null && result.games[selectedGameIndex] && (
                    // grid-row = the row under the selected game (data)
                    <div className="gan-replay-slot" style={{ gridRow: replayGridRow }}>
                      <GameReplay
                        game={result.games[selectedGameIndex]}
                        totalGames={result.games.length}
                        onClose={() => setSelectedGameIndex(null)}
                        onNext={() => setSelectedGameIndex(prev =>
                          prev < result.games.length - 1 ? prev + 1 : prev
                        )}
                        onPrev={() => setSelectedGameIndex(prev =>
                          prev > 0 ? prev - 1 : prev
                        )}
                      />
                    </div>
                  )}
                </div>
              </Section>
            )}

            {result.trends && result.trends.accuracyPerGame && result.trends.accuracyPerGame.length > 0 && (
              <Section title={tr("📉 Performance Trends")} desc={tr("Are you improving across these games?")}>
                <TrendCharts trends={result.trends} />
              </Section>
            )}

            <Section title={tr("🎯 Tactics Missed")}>
              <TacticsBar tacticsStats={result.tacticsStats} />
            </Section>

            <Recommendations result={result} />

            {/* Turn the mistakes from these games into practice — the closed loop.
                Only for ChessNexus (Nexus Guide derives puzzles from the user's own
                arena games). Same component as the dashboard, mounted here too. */}
            {(platform || lastAnalysis?.platform) === 'chessnexus' && (
              <Section
                title={tr("🎓 Turn Your Mistakes Into Practice")}
                desc={tr("Solve the exact moments you slipped up — then re-check to see yourself improve.")}
              >
                <GameInsightsPanel />
              </Section>
            )}

            <p className="gan-foot-note">
              {tr("Results are cached for 24 hours. Click Analyze again after 24 hours to refresh.")}
            </p>
          </div>
        )}

        <AboutFeatureCTA
          links={[{ label: tr("About Game Analysis"), to: "/analyse-my-chess-game" }]}
        />
      </div>
    </div>
  );
}
