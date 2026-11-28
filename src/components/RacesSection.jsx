import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';

// The three race modes plus the "Upcoming Races" strip. This used to be the
// whole of the Race Hub page (/race); it now lives inside the Puzzles Hub,
// since a race is a puzzle mode. /race redirects to /puzzles-hub.

function getCountdown(dateStr) {
  if (!dateStr) return 'Open now';
  const diff = new Date(dateStr).getTime() - Date.now();
  if (diff <= 0) return 'Open now';
  const totalMinutes = Math.floor(diff / 60000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function RaceCard({ race, onJoin }) {
  const [countdown, setCountdown] = useState(() =>
    getCountdown(race.scheduledStartTime || race.plannedStartTime)
  );

  useEffect(() => {
    const t = setInterval(() => {
      setCountdown(getCountdown(race.scheduledStartTime || race.plannedStartTime));
    }, 30000);
    return () => clearInterval(t);
  }, [race.scheduledStartTime, race.plannedStartTime]);

  const isArena = race.type === 'arena';
  const title = race.name || race.raceName || tr('Untitled Race');
  const isOpen = countdown === 'Open now';

  return (
    <div className="hub-race-card" style={{
      background: 'var(--color-black-a35)',
      border: `1px solid ${isArena ? 'var(--color-warning-a20)' : 'var(--color-accent-2-a15)'}`,
      borderRadius: 'var(--radius-lg)',
      padding: '14px 16px',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{
            display: 'inline-block', fontSize: 11, fontWeight: 700,
            background: isArena ? 'var(--color-warning-a20)' : 'var(--color-accent-2-a15)',
            color: isArena ? 'var(--color-warning)' : 'var(--color-accent-2)',
            padding: '2px 9px', borderRadius: 'var(--radius-2xl)', marginBottom: 6,
          }}>
            {isArena ? tr('👑 Arena Race') : tr('👥 Team Race')}
          </span>
          <div style={{
            color: 'var(--color-text)', fontWeight: 700, fontSize: 15,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {title.length > 24 ? title.slice(0, 24) + '…' : title}
          </div>
        </div>
        <button
          onClick={() => onJoin(race)}
          style={{
            marginLeft: 12, flexShrink: 0,
            background: 'linear-gradient(135deg, var(--color-accent) 0%, var(--color-accent-2) 100%)',
            color: 'var(--color-text)', border: 'none', borderRadius: 'var(--radius-md)',
            padding: '8px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer',
          }}
        >
          {tr("Join")}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <div style={{ background: 'var(--color-white-a04)', borderRadius: 'var(--radius-md)', padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: 'var(--color-text-faint)', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>{tr("Topic")}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {race.topic || '—'}
          </div>
        </div>
        <div style={{ background: 'var(--color-white-a04)', borderRadius: 'var(--radius-md)', padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: 'var(--color-text-faint)', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>{tr("Players")}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text)', fontWeight: 600 }}>
            {race.playerCount !== undefined ? race.playerCount : '—'}
          </div>
        </div>
        <div style={{ background: 'var(--color-white-a04)', borderRadius: 'var(--radius-md)', padding: '6px 8px' }}>
          <div style={{ fontSize: 10, color: 'var(--color-text-faint)', fontWeight: 600, textTransform: 'uppercase', marginBottom: 2 }}>{tr("Starts in")}</div>
          <div style={{ fontSize: 12, color: isOpen ? 'var(--color-success)' : 'var(--color-warning)', fontWeight: 700 }}>
            {isOpen && <span className="hub-live-dot" aria-hidden="true" />}{countdown}
          </div>
        </div>
      </div>
    </div>
  );
}

const MODES = [
  { to: '/choose-topic', icon: '⚡', cls: 'hub-mini--puzzles', tag: tr('Solo'),  title: tr('Timed Race'), desc: tr('Timed puzzles with topic selection') },
  { to: '/arena',        icon: '👑', cls: 'hub-mini--blunder', tag: tr('Live'),  title: tr('Arena Race'), desc: tr('Join competitive arena matches') },
  { to: '/team-race',    icon: '👥', cls: 'hub-mini--team',    tag: tr('Teams'), title: tr('Team Race'),  desc: tr('Compete with your team') },
];

// Left panel of the Puzzles Hub: the races about to start, each with Join.
export function UpcomingRaces() {
  const navigate = useNavigate();
  const [races, setRaces] = useState([]);
  const [loaded, setLoaded] = useState(false);

  async function fetchRaces() {
    try {
      const [arenaRes, teamRes] = await Promise.all([
        api.get('/api/arena/public'),
        api.get('/api/team-race/upcoming'),
      ]);
      const arenaRaces = (arenaRes.data?.races || []).map(r => ({ ...r, type: 'arena' }));
      const teamRaces = Array.isArray(teamRes.data) ? teamRes.data : [];
      // Drop races whose start time passed over 2 hours ago: never-run races
      // left in "waiting" otherwise show as "Open now" for months. (The team
      // endpoint filters these too; this covers an older server.)
      const fresh = (r) => {
        const t = r.plannedStartTime || r.scheduledStartTime;
        return !t || new Date(t).getTime() > Date.now() - 2 * 3600e3;
      };
      const combined = [...arenaRaces, ...teamRaces].filter(fresh).sort((a, b) => {
        const aTime = a.plannedStartTime || a.scheduledStartTime;
        const bTime = b.plannedStartTime || b.scheduledStartTime;
        if (!aTime && !bTime) return 0;
        if (!aTime) return 1;
        if (!bTime) return -1;
        return new Date(aTime) - new Date(bTime);
      });
      setRaces(combined.slice(0, 3)); // at most 3, soonest first
    } catch {
      // The mode cards still work without the list; the panel shows the
      // empty message.
      setRaces([]);
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    fetchRaces();
    const interval = setInterval(fetchRaces, 60000);
    return () => clearInterval(interval);
  }, []);

  async function handleJoin(race) {
    if (race.type === 'arena') {
      try {
        const res = await api.post('/api/arena/join', { roomId: race.roomId });
        const status = res.data.status || race.status;
        navigate(status === 'active' ? `/arena/race/${race.roomId}` : `/arena/waiting/${race.roomId}`);
      } catch {
        // fallback: use the race status we already know
        navigate(race.status === 'active' ? `/arena/race/${race.roomId}` : `/arena/waiting/${race.roomId}`);
      }
    } else {
      navigate(`/team-race/${race._id}/teams`);
    }
  }

  // When nothing is scheduled, say so instead of hiding the panel — players
  // should know races exist and where they will appear.
  return (
    <section className="hub-upcoming hub-panel">
      <h2 className="hub-upcoming-title">{tr("🏁 Upcoming races")}</h2>
      {races.length > 0 ? (
        <div className="hub-upcoming-list">
          {races.map(race => (
            <RaceCard key={race._id || race.roomId} race={race} onJoin={handleJoin} />
          ))}
        </div>
      ) : (
        <div className="hub-upcoming-empty">
          <span className="hub-upcoming-empty-ic" aria-hidden="true">🏁</span>
          <p>{loaded ? tr("No races scheduled right now — start a Timed Race any time, or check back soon.") : tr("Loading races…")}</p>
          {loaded && <Link to="/choose-topic" className="hub-upcoming-empty-cta">{tr("Start a Timed Race →")}</Link>}
        </div>
      )}
    </section>
  );
}

// The three race types — compact rows that sit under Puzzles and Monthly
// Focus in the Puzzles Hub's right column.
const ROW_HUE = { 'hub-mini--puzzles': '52 211 153', 'hub-mini--blunder': '251 191 36', 'hub-mini--team': '167 139 250' };

export function RaceModes() {
  return (
    <section className="hub-race-modes">
      <h2 className="hub-race-modes-title">{tr("Race types")}</h2>
      <div className="hub-race-list">
        {MODES.map(m => (
          <Link key={m.to} to={m.to} className="hub-race-row" style={{ '--game-hue': ROW_HUE[m.cls] }}>
            <span className="hub-race-row-ic" aria-hidden="true">{m.icon}</span>
            <span className="hub-race-row-body">
              <b>{m.title}</b>
              <span>{m.desc}</span>
            </span>
            <span className="hub-race-row-tag">{m.tag}</span>
            <span className="hub-race-row-go" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
