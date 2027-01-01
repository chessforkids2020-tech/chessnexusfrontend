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
    <div className="ph-race" data-tone={isArena ? 'warning' : 'violet'}>
      <div className="ph-race-head">
        <div className="ph-race-name-wrap">
          <span className="ph-race-kind">{isArena ? tr('👑 Arena Race') : tr('👥 Team Race')}</span>
          <div className="ph-race-name">{title}</div>
        </div>
        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => onJoin(race)}>
          {tr("Join")}
        </button>
      </div>

      <div className="ph-race-stats">
        <div className="ph-race-stat">
          <div className="ph-race-stat-label">{tr("Topic")}</div>
          <div className="ph-race-stat-value">{race.topic || '—'}</div>
        </div>
        <div className="ph-race-stat">
          <div className="ph-race-stat-label">{tr("Players")}</div>
          <div className="ph-race-stat-value">{race.playerCount !== undefined ? race.playerCount : '—'}</div>
        </div>
        <div className="ph-race-stat">
          <div className="ph-race-stat-label">{tr("Starts in")}</div>
          <div className="ph-race-stat-value ph-race-when" data-open={isOpen ? 'true' : undefined}>
            {isOpen && <span className="ph-live-dot" aria-hidden="true" />}{countdown}
          </div>
        </div>
      </div>
    </div>
  );
}

const MODES = [
  { to: '/choose-topic', icon: '⚡', tone: 'success', tag: tr('Solo'),  title: tr('Timed Race'), desc: tr('Timed puzzles with topic selection') },
  { to: '/arena',        icon: '👑', tone: 'warning', tag: tr('Live'),  title: tr('Arena Race'), desc: tr('Join competitive arena matches') },
  { to: '/team-race',    icon: '👥', tone: 'violet',  tag: tr('Teams'), title: tr('Team Race'),  desc: tr('Compete with your team') },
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
    <section className="ui-card ph-upcoming">
      <h2 className="ph-section-title">{tr("🏁 Upcoming races")}</h2>
      {races.length > 0 ? (
        <div className="ph-race-list">
          {races.map(race => (
            <RaceCard key={race._id || race.roomId} race={race} onJoin={handleJoin} />
          ))}
        </div>
      ) : (
        <div className="ph-empty">
          <span className="ph-empty-ic" aria-hidden="true">🏁</span>
          <p>{loaded ? tr("No races scheduled right now — start a Timed Race any time, or check back soon.") : tr("Loading races…")}</p>
          {loaded && <Link to="/choose-topic" className="ui-btn ui-btn-secondary ui-btn-sm">{tr("Start a Timed Race →")}</Link>}
        </div>
      )}
    </section>
  );
}

// The three race types — compact rows under Puzzles and Monthly Focus in the
// Puzzles Hub's right column.
export function RaceModes() {
  return (
    <section className="ui-card ph-modes">
      <h2 className="ph-section-title">{tr("Race types")}</h2>
      <div className="ph-mode-list">
        {MODES.map(m => (
          <Link key={m.to} to={m.to} className="ph-mode" data-tone={m.tone}>
            <span className="ph-mode-ic" aria-hidden="true">{m.icon}</span>
            <span className="ph-mode-body">
              <b>{m.title}</b>
              <span>{m.desc}</span>
            </span>
            <span className="ph-mode-tag">{m.tag}</span>
            <span className="ph-go" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
