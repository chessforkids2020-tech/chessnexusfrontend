import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import socket from '../../socket';
import { useAuth } from '../../contexts/AuthContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

function TeamRaceSelection() {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const { isAdmin, isElite } = useAuth();
  const [races, setRaces] = useState([]);
  const [recentRaces, setRecentRaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick once a second while any race is still waiting to start.
  const hasUpcoming = races.some(r => r.scheduledStartTime && new Date(r.scheduledStartTime).getTime() > nowMs);
  useEffect(() => {
    if (!hasUpcoming) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasUpcoming]);

  // "2d 4h", "3h 12m", "4m 09s", "45s": no date, time or time zone.
  const startsIn = (when) => {
    const ms = new Date(when).getTime() - nowMs;
    if (!(ms > 0)) return tr('Starting now');
    const total = Math.floor(ms / 1000);
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
    return `${sec}s`;
  };

  useEffect(() => {
    fetchAvailableRaces();
    fetchRecentRaces();

    // Listen for new team race creation
    const handleTeamRaceCreated = (data) => {
      if (data.race && (data.race.status === 'waiting' || data.race.status === 'running' || (data.race.status === 'created' && data.race.scheduledStartTime))) {
        setRaces(prevRaces => {
          // Check if race already exists
          const exists = prevRaces.find(r => r._id === data.race._id);
          if (!exists) {
            return [...prevRaces, data.race];
          }
          return prevRaces;
        });
      }
    };

    // Listen for race status changes (e.g., created -> waiting)
    const handleTeamRaceStarted = (data) => {
      if (data.race) {
        // Add or update the race in the list
        setRaces(prevRaces => {
          const existingIndex = prevRaces.findIndex(r => r._id === data.race._id);
          if (existingIndex >= 0) {
            // Update existing race
            const updatedRaces = [...prevRaces];
            updatedRaces[existingIndex] = data.race;
            return updatedRaces;
          } else {
            // Add new race
            return [...prevRaces, data.race];
          }
        });
      } else {
        // Fallback: just update status if race data not provided
        setRaces(prevRaces =>
          prevRaces.map(race =>
            race._id === data.raceId ? { ...race, status: 'waiting' } : race
          )
        );
      }
    };

    socket.on('teamRaceCreated', handleTeamRaceCreated);
    socket.on('teamRaceStarted', handleTeamRaceStarted);

    return () => {
      socket.off('teamRaceCreated', handleTeamRaceCreated);
      socket.off('teamRaceStarted', handleTeamRaceStarted);
    };
  }, []);

  const fetchRecentRaces = async () => {
    try {
      const res = await api.get('/api/team-race/recent');
      setRecentRaces(Array.isArray(res.data) ? res.data : []);
    } catch {
      // silently ignore
    }
  };

  const fetchAvailableRaces = async () => {
    try {
      const res = await api.get('/api/team-race/upcoming');
      const races = Array.isArray(res.data) ? res.data : [];
      setRaces(races);
    } catch (err) {
      console.error('Failed to fetch team races:', err);
      setRaces([]);
    } finally {
      setLoading(false);
    }
  };

  const finishedAgo = (when) => {
    const mins = Math.floor((Date.now() - new Date(when).getTime()) / 60000);
    if (mins < 1) return tr('just now');
    if (mins < 60) return tr("{mins}m ago", { mins: mins });
    const h = Math.floor(mins / 60);
    return h < 24 ? tr("{h}h ago", { h: h }) : tr("{v0}d ago", { v0: Math.floor(h / 24) });
  };

  const openRace = (race) => {
    if (race.status === 'created') {
      alert(race.scheduledStartTime
        ? tr("This race starts in {v0}. Please check back later!", { v0: startsIn(race.scheduledStartTime) })
        : tr("This race hasn't opened yet. Please check back later!"));
      return;
    }
    navigate(`/team-race/${race._id}/teams`);
  };

  if (loading) {
    return (
      <div className="ui-page tmr-page">
        <div className="tmr-wrap">
          <div className="ui-card tmr-state">
            <div className="tmr-spinner" aria-hidden="true" />
            <p>{tr("Loading races...")}</p>
          </div>
        </div>
      </div>
    );
  }

  const badges = {
    created: { state: undefined, label: tr('📅 Scheduled') },
    waiting: { state: 'soon', label: tr('⏳ Join Now') },
    running: { state: 'live', label: tr('🏃 In Progress') },
  };

  return (
    <div className="ui-page tmr-page">
      <div className="tmr-wrap">
        <header className="tmr-head-row">
          <div className="tmr-head">
            <h1 className="tmr-title">{tr("🏁 Team Race")}</h1>
            <p className="tmr-sub">{tr("Choose a race and join a team to compete!")}</p>
          </div>
          <div className="tmr-btn-row">
            <button type="button" onClick={() => navigate('/dashboard')} className="ui-btn ui-btn-ghost ui-btn-sm">
              {tr("← Back to Dashboard")}
            </button>
            {(isAdmin || isElite) && (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm"
                onClick={() => navigate(isAdmin ? '/admin/team-race' : '/elite/team-race')}>
                {tr("⚙️ Manage Races")}
              </button>
            )}
          </div>
        </header>

        {races.length === 0 ? (
          <div className="ui-card tmr-state">
            <div className="tmr-state-icon" aria-hidden="true">🏁</div>
            <h2 className="tmr-state-title">{tr("No Active Races")}</h2>
            <p>{tr("There are no team races available at the moment.")}</p>
            <p>{tr("Check back later or contact your admin!")}</p>
          </div>
        ) : (
          <div className="tmr-grid">
            {races.map(race => {
              const badge = badges[race.status] || badges.waiting;
              return (
                <div key={race._id} className="ui-card tmr-race" data-state={badge.state} role="button" tabIndex={0}
                  onClick={() => openRace(race)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRace(race); } }}>
                  <span className="tmr-status" data-state={badge.state}>
                    {badge.state === 'live' && <span className="tmr-live-dot" aria-hidden="true" />}
                    {badge.label}
                  </span>
                  <h2 className="tmr-race-name">{race.raceName}</h2>
                  <dl className="tmr-facts">
                    <div className="tmr-fact"><dt>📚 {tr("Topic:")}</dt><dd>{getTopicTitle(race.topic)}</dd></div>
                    <div className="tmr-fact"><dt>⏱️ {tr("Duration:")}</dt><dd>{Math.floor(race.duration / 60)} {tr("minutes")}</dd></div>
                    {race.pointsPerPuzzle != null && (
                      <div className="tmr-fact"><dt>⭐ {tr("Points:")}</dt><dd>{race.pointsPerPuzzle} {tr("per puzzle")}</dd></div>
                    )}
                    {race.scheduledStartTime && race.status !== 'running' && (
                      <div className="tmr-fact">
                        <dt>⏳ {tr("Starts in:")}</dt>
                        <dd className="tmr-fact-countdown">{startsIn(race.scheduledStartTime)}</dd>
                      </div>
                    )}
                  </dl>
                  <span className={`ui-btn ui-btn-block ${race.status === 'created' ? 'ui-btn-secondary' : 'ui-btn-primary'}`} aria-hidden="true">
                    {race.status === 'created' ? tr('Coming Soon') : race.status === 'waiting' ? tr('Join Race →') : tr('View Race →')}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {recentRaces.length > 0 && (
          <section className="tmr-section">
            <h2 className="tmr-h2">{tr("🏆 Recently Finished Team Races")}</h2>
            <div className="tmr-recent-grid">
              {recentRaces.map(race => (
                <div key={race._id} className="tmr-recent">
                  <h3 className="tmr-recent-name">{race.raceName || tr('Team Race')}</h3>
                  <div className="tmr-recent-facts">
                    <span>📚 <b>{getTopicTitle(race.topic)}</b></span>
                    <span>👥 <b>{race.playerCount}</b></span>
                    <span>⏱️ <b>{Math.floor(race.duration / 60)} {tr("min")}</b></span>
                  </div>
                  <span className="tmr-recent-ago">{tr("Finished")} {finishedAgo(race.finishedAt)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default TeamRaceSelection;
