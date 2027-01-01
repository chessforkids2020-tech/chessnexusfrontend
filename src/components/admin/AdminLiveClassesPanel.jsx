// components/admin/AdminLiveClassesPanel.jsx — Admin → Analytics → 🎥 Live Classes.
//
// How busy is the LiveKit server (self-hosted on an E2E Networks node)?
// Reads GET /api/admin/live-load (backend services/liveLoad.js), refreshes every
// 30 s. The key number is VIDEO STREAMS — every camera/screen × every other
// person in that room — because that, not headcount or RAM, is what uses the
// server's CPU. The comfort line is an estimate until it's calibrated against the
// E2E node's CPU graph (LIVE_COMFORT_STREAMS on the backend).
//
// Three tabs: 🎓 Classroom meetings (coach live classes), 🎙️ Play-with-friends
// calls (audio-only voice rooms named friend-<code>) and ⚔️ Study Duel calls
// (audio-only rooms named studyduel-<code>, up to 4 players). Same LiveKit
// server, shown separately so one never hides inside the other's numbers.
//
// Admin is not translated (project rule), so plain English strings here.
import React, { useCallback, useEffect, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import api from '../../api';

const REFRESH_MS = 30 * 1000;

function level(pct) {
  if (pct >= 85) return { color: '#ef4444', label: 'Overloaded risk', advice: 'Video may freeze and audio may break up. Upgrade the LiveKit node now (bigger E2E plan).' };
  if (pct >= 60) return { color: '#f59e0b', label: 'Getting busy', advice: 'Check the E2E node CPU graph at busy hours. If it is above ~70%, plan the upgrade.' };
  return { color: '#22c55e', label: 'Comfortable', advice: 'Plenty of room. Nothing to do.' };
}

const ago = (d) => {
  if (!d) return '—';
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const timeIST = (d) => d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';

export default function AdminLiveClassesPanel({ s }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [updated, setUpdated] = useState(null);
  const [view, setView] = useState('classes'); // 'classes' | 'calls' | 'duels'

  const load = useCallback(() => {
    api.get('/api/admin/live-load')
      .then(r => { setData(r.data); setErr(''); setUpdated(new Date()); })
      .catch(e => setErr(e.response?.data?.message || 'Could not load live class data.'));
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  if (err && !data) return <div style={{ ...s.panel, color: '#fca5a5' }}>⚠️ {err}</div>;
  if (!data) return <div style={{ ...s.panel, color: '#94a3b8' }}>Loading live classes…</div>;

  const { now, recent = [], days = [] } = data;
  const calls = now.voice || [];
  const duels = now.duels || [];
  const t = now.totals;
  const fromLiveKit = now.source === 'livekit';
  const comfort = now.server.comfortStreams;
  const loadNow = fromLiveKit ? (t.streams || 0) : null;
  const pct = loadNow != null && comfort ? Math.round((loadNow / comfort) * 100) : null;
  const lv = pct != null ? level(pct) : null;

  const kpis = [
    { label: 'Classes live now', icon: '🎥', color: '#22d3ee', value: t.classes },
    { label: 'People in classes', icon: '👥', color: '#a78bfa', value: t.people },
    { label: 'Cameras on', icon: '📷', color: '#f472b6', value: fromLiveKit ? `${t.cameras}${t.screens ? ` + ${t.screens} screen` : ''}` : '—' },
    { label: 'Video streams (load)', icon: '⚙️', color: lv?.color || '#64748b', value: fromLiveKit ? t.streams : '—' },
  ];

  const recentChart = {
    labels: recent.map(r => timeIST(r.at)),
    datasets: [
      { label: 'Video streams', data: recent.map(r => r.streams), borderColor: '#22d3ee', backgroundColor: 'rgba(34,211,238,0.15)', fill: true, tension: 0.3, pointRadius: 0, yAxisID: 'y' },
      { label: 'People', data: recent.map(r => r.people), borderColor: '#a78bfa', tension: 0.3, pointRadius: 0, yAxisID: 'y' },
      { label: 'Comfort line', data: recent.map(() => comfort), borderColor: 'rgba(245,158,11,0.8)', borderDash: [6, 5], pointRadius: 0, yAxisID: 'y' },
    ],
  };
  const daysChart = {
    labels: days.map(d => d.day.slice(5)),
    datasets: [
      { label: 'Peak video streams', data: days.map(d => d.peakStreams), backgroundColor: 'rgba(34,211,238,0.55)', borderRadius: 6 },
      { label: 'Peak people', data: days.map(d => d.peakPeople), backgroundColor: 'rgba(167,139,250,0.55)', borderRadius: 6 },
    ],
  };
  const chartOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true } } };
  const th = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: '#94a3b8', borderBottom: '1px solid rgba(255,255,255,0.08)', whiteSpace: 'nowrap' };
  const td = { padding: '9px 10px', fontSize: 13, borderBottom: '1px solid rgba(255,255,255,0.05)', whiteSpace: 'nowrap' };

  return (
    <>
      {/* Status line */}
      <div style={{ ...s.panel, marginBottom: 20, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: fromLiveKit ? 'rgba(34,197,94,0.15)' : 'rgba(245,158,11,0.15)', color: fromLiveKit ? '#4ade80' : '#fbbf24' }}>
          {fromLiveKit ? '● Live from LiveKit' : '● LiveKit not reachable — showing app records'}
        </span>
        <span style={{ fontSize: 13, color: '#94a3b8' }}>🖥️ {now.server.label}</span>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748b' }}>Updated {updated ? timeIST(updated) : '—'} · refreshes every 30 s</span>
        {!fromLiveKit && now.livekitError && <div style={{ width: '100%', fontSize: 12, color: '#fbbf24' }}>LiveKit error: {now.livekitError}</div>}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          { key: 'classes', label: '🎓 Classroom meetings', count: t.classes },
          { key: 'calls', label: '🎙️ Play-with-friends calls', count: t.voiceRooms },
          { key: 'duels', label: '⚔️ Study Duel calls', count: t.duelRooms || 0 },
        ].map(tb => {
          const on = view === tb.key;
          return (
            <button key={tb.key} type="button" onClick={() => setView(tb.key)}
              style={{
                padding: '10px 18px', borderRadius: 12, cursor: 'pointer', fontWeight: 700, fontSize: 14,
                color: on ? '#04121a' : '#cbd5e1',
                background: on ? 'linear-gradient(135deg,#22d3ee,#10b981)' : 'rgba(255,255,255,0.05)',
                border: on ? '1px solid transparent' : '1px solid rgba(255,255,255,0.1)',
              }}>
              {tb.label}
              <span style={{ marginLeft: 8, padding: '1px 8px', borderRadius: 999, fontSize: 12, background: on ? 'rgba(4,18,26,0.18)' : 'rgba(255,255,255,0.08)' }}>{tb.count} live</span>
            </button>
          );
        })}
      </div>

      {view === 'calls' && <CallsView cfg={FRIEND_CALLS} s={s} t={t} calls={calls} recent={recent} days={days} fromLiveKit={fromLiveKit} th={th} td={td} />}
      {view === 'duels' && <CallsView cfg={DUEL_CALLS} s={s} t={t} calls={duels} recent={recent} days={days} fromLiveKit={fromLiveKit} th={th} td={td} />}

      {view === 'classes' && <>
      {/* KPIs */}
      <div style={s.kpiGrid}>
        {kpis.map(k => (
          <div key={k.label} style={s.kpiCard}>
            <div style={s.kpiTop}>
              <span style={{ ...s.kpiIcon, background: k.color }}>{k.icon}</span>
              <p style={s.kpiLabel}>{k.label}</p>
            </div>
            <div style={s.kpiValue}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Load gauge */}
      {pct != null && (
        <div style={{ ...s.panel, marginBottom: 20 }}>
          <div style={s.panelHead}>
            <strong style={{ color: '#f1f5f9' }}>Server load right now</strong>
            <span style={{ fontWeight: 800, color: lv.color }}>{lv.label} · {pct}% of comfort line</span>
          </div>
          <div style={{ height: 14, borderRadius: 999, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: lv.color, transition: 'width .6s ease' }} />
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 13, color: '#cbd5e1' }}>{lv.advice}</p>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: '#64748b' }}>
            Comfort line: {comfort} video streams{now.server.comfortIsEstimate ? ' (an estimate: 75 per vCPU)' : ' (calibrated)'}.
            {now.server.comfortIsEstimate && ' To calibrate it: when the E2E node’s CPU graph shows about 70%, note the video-streams number here at that time and set LIVE_COMFORT_STREAMS to it on the backend.'}
          </p>
        </div>
      )}

      {/* Live classes table */}
      <div style={{ ...s.panel, marginBottom: 20 }}>
        <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Classes live now</strong><span style={{ fontSize: 12, color: '#64748b' }}>busiest first</span></div>
        {now.classes.length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: 14 }}>No live classes right now.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Coach', 'Class', 'People', 'Cameras', 'Video streams', 'Running for'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {now.classes.map(c => (
                  <tr key={c.roomName}>
                    <td style={td}><strong>{c.coach || '—'}</strong>{c.coachUsername && <span style={{ color: '#64748b' }}> @{c.coachUsername}</span>}</td>
                    <td style={td}>{c.title || '—'}{c.isTrial && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: '#fbbf24' }}>TRIAL</span>}</td>
                    <td style={td}>{c.people}</td>
                    <td style={td}>{c.cameras == null ? '—' : `${c.cameras}${c.screens ? ` + ${c.screens} screen` : ''}`}</td>
                    <td style={td}>{c.streams == null ? '—' : c.streams}</td>
                    <td style={td}>{ago(c.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Charts */}
      <div style={s.grid2}>
        <div style={s.panel}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Last 3 hours (every minute)</strong></div>
          {recent.length < 2
            ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Collecting — a point is added every minute (resets when the server restarts).</div>
            : <div style={{ height: 240 }}><Line data={recentChart} options={chartOpts} /></div>}
        </div>
        <div style={s.panel}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Busiest moment each day (14 days)</strong></div>
          {days.length === 0
            ? <div style={{ color: '#94a3b8', fontSize: 13 }}>No days recorded yet — the first one appears after classes run.</div>
            : <div style={{ height: 240 }}><Bar data={daysChart} options={chartOpts} /></div>}
        </div>
      </div>

      {days.length > 0 && (
        <div style={{ ...s.panel, marginBottom: 20 }}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Daily peaks</strong></div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Day', 'Classes at once', 'People at once', 'Video streams', 'Busiest at (IST)'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {[...days].reverse().map(d => (
                  <tr key={d.day}>
                    <td style={td}>{d.day}</td>
                    <td style={td}>{d.peakClasses}</td>
                    <td style={td}>{d.peakPeople}</td>
                    <td style={td}>{d.peakStreams}{comfort ? <span style={{ color: '#64748b' }}> ({Math.round((d.peakStreams / comfort) * 100)}%)</span> : null}</td>
                    <td style={td}>{timeIST(d.peakAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </>}
    </>
  );
}

// What each audio-call tab reads from the live-load data (services/liveLoad.js).
const FRIEND_CALLS = {
  icon: '🎙️', color: '#f59e0b', rgb: '245,158,11',
  roomsKey: 'voiceRooms', peopleKey: 'voicePeople', peakRooms: 'peakVoiceRooms', peakPeople: 'peakVoicePeople',
  sub: 'audio only · longest running first',
  empty: 'No play-with-friends calls right now.',
  head: ['Players in the call', 'Game code', 'People', 'Running for'],
  row: c => [<strong key="m">{(c.members || []).join(' · ') || '—'}</strong>, <code key="c" style={{ color: '#94a3b8' }}>{c.gameCode || '—'}</code>, c.people, ago(c.startedAt)],
};
const DUEL_CALLS = {
  icon: '⚔️', color: '#ef4444', rgb: '239,68,68',
  roomsKey: 'duelRooms', peopleKey: 'duelPeople', peakRooms: 'peakDuelRooms', peakPeople: 'peakDuelPeople',
  sub: 'audio only · up to 4 players · longest running first',
  empty: 'No Study Duel calls right now.',
  head: ['In the audio', 'Host', 'Room code', 'In audio / seated', 'Running for'],
  row: c => [
    <strong key="m">{(c.members || []).join(' · ') || '—'}</strong>,
    c.host || '—',
    <code key="c" style={{ color: '#94a3b8' }}>{c.roomCode || '—'}</code>,
    `${c.people}${c.seated != null ? ` / ${c.seated}` : ''}`,
    ago(c.startedAt),
  ],
};

// Audio-only calls (Play with friends, Study Duel): KPIs, who's on now, charts, peaks.
function CallsView({ cfg, s, t, calls, recent, days, fromLiveKit, th, td }) {
  const kpis = [
    { label: 'Calls live now', icon: cfg.icon, color: cfg.color, value: t[cfg.roomsKey] || 0 },
    { label: 'People in calls', icon: '👥', color: '#a78bfa', value: t[cfg.peopleKey] || 0 },
    { label: 'Busiest today (calls)', icon: '📈', color: '#22d3ee', value: days.length ? (days[days.length - 1][cfg.peakRooms] ?? 0) : 0 },
  ];
  const chartOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } };
  const recentChart = {
    labels: recent.map(r => timeIST(r.at)),
    datasets: [
      { label: 'Calls', data: recent.map(r => r[cfg.roomsKey] ?? 0), borderColor: cfg.color, backgroundColor: `rgba(${cfg.rgb},0.15)`, fill: true, tension: 0.3, pointRadius: 0 },
      { label: 'People', data: recent.map(r => r[cfg.peopleKey] ?? 0), borderColor: '#a78bfa', tension: 0.3, pointRadius: 0 },
    ],
  };
  const daysChart = {
    labels: days.map(d => d.day.slice(5)),
    datasets: [
      { label: 'Peak calls at once', data: days.map(d => d[cfg.peakRooms] ?? 0), backgroundColor: `rgba(${cfg.rgb},0.55)`, borderRadius: 6 },
      { label: 'Peak people at once', data: days.map(d => d[cfg.peakPeople] ?? 0), backgroundColor: 'rgba(167,139,250,0.55)', borderRadius: 6 },
    ],
  };

  return (
    <>
      <div style={s.kpiGrid}>
        {kpis.map(k => (
          <div key={k.label} style={s.kpiCard}>
            <div style={s.kpiTop}>
              <span style={{ ...s.kpiIcon, background: k.color }}>{k.icon}</span>
              <p style={s.kpiLabel}>{k.label}</p>
            </div>
            <div style={s.kpiValue}>{k.value}</div>
          </div>
        ))}
      </div>

      <div style={{ ...s.panel, marginBottom: 20 }}>
        <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Calls live now</strong><span style={{ fontSize: 12, color: '#64748b' }}>{cfg.sub}</span></div>
        {!fromLiveKit ? (
          <div style={{ color: '#fbbf24', fontSize: 14 }}>LiveKit is not reachable, so live calls can't be listed right now (the app keeps no record of them).</div>
        ) : calls.length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: 14 }}>{cfg.empty}</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{cfg.head.map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {calls.map(c => (
                  <tr key={c.roomName}>
                    {cfg.row(c).map((cell, i) => <td key={i} style={td}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={s.grid2}>
        <div style={s.panel}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Last 3 hours (every minute)</strong></div>
          {recent.length < 2
            ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Collecting — a point is added every minute (resets when the server restarts).</div>
            : <div style={{ height: 240 }}><Line data={recentChart} options={chartOpts} /></div>}
        </div>
        <div style={s.panel}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Busiest moment each day (14 days)</strong></div>
          {days.length === 0
            ? <div style={{ color: '#94a3b8', fontSize: 13 }}>No days recorded yet.</div>
            : <div style={{ height: 240 }}><Bar data={daysChart} options={chartOpts} /></div>}
        </div>
      </div>

      {days.length > 0 && (
        <div style={{ ...s.panel, marginBottom: 20 }}>
          <div style={s.panelHead}><strong style={{ color: '#f1f5f9' }}>Daily peaks</strong></div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Day', 'Calls at once', 'People at once'].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {[...days].reverse().map(d => (
                  <tr key={d.day}>
                    <td style={td}>{d.day}</td>
                    <td style={td}>{d[cfg.peakRooms] ?? 0}</td>
                    <td style={td}>{d[cfg.peakPeople] == null ? '—' : d[cfg.peakPeople]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
