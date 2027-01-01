// components/DetailedRaceStatsModal.jsx — best score per topic for one race
// type (Individual / Arena / Team), opened from the dashboard's "Highest Race
// Points". Pass `displayName` on a public profile so it shows THAT player's
// stats, not the viewer's. Styles: css/user-dashboard.css (ud-modal, ud-table).
import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';

const TOPIC_LABELS = {
  tactics: '🎯 Chess Tactics',
  endgame: '👑 Endgame Mastery',
  openings: '♞ Opening Principles',
  strategy: '🎲 Strategic Play',
  defense: '🛡️ Defensive Skills',
  mixed: '🎪 Mixed Puzzles',
};
const labelFor = (id) => TOPIC_LABELS[String(id || '').replace(/^racer-/, '')] || null;

const RACE_TITLES = {
  timedRace: '🏃‍♂️ Timed Race',
  arenaRace: '🏟️ Arena Race',
  teamRace: '👥 Team Race',
};

const formatDate = (dateString) => {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
};

const DetailedRaceStatsModal = ({ isOpen, onClose, raceType, timeLimit, displayName }) => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [topicsMap, setTopicsMap] = useState({});

  useEffect(() => {
    if (!isOpen || !raceType) return;
    let alive = true;
    setLoading(true);
    const params = { raceType };
    if (timeLimit) params.timeLimit = Number(timeLimit);
    if (displayName) params.displayName = displayName;
    api.get('/api/auth/detailed-race-stats', { params })
      .then(res => { if (alive) setStats(res.data); })
      .catch(() => { if (alive) setStats(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [isOpen, raceType, timeLimit, displayName]);

  useEffect(() => {
    if (!isOpen) return;
    api.get('/api/public/racer/topics')
      .then(res => {
        const map = {};
        (res.data || []).forEach(t => { if (t && t.id) map[t.id] = t; });
        setTopicsMap(map);
      })
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const base = RACE_TITLES[raceType] || tr('Race Details');
  const title = timeLimit ? tr("{base} — {timeLimit} min", { base, timeLimit }) : base;
  const rows = stats?.topicStats || [];

  return ReactDOM.createPortal(
    <div className="ud-modal-back" onClick={onClose}>
      <div className="ui-card ud-modal ud-modal--wide" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="ud-modal-head">
          <h2 className="ud-modal-title">{title} {tr("- Detailed Stats by Topic")}</h2>
          <button type="button" className="ud-modal-x" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>
        <div className="ud-modal-body">
          {loading ? (
            <div className="ud-modal-loading">
              <span className="ud-spinner" aria-hidden="true" />
              {tr("Loading detailed statistics...")}
            </div>
          ) : rows.length > 0 ? (
            <div className="ud-table-card ud-scroll">
              <table className="ud-table">
                <thead>
                  <tr>
                    <th>{tr("Topics")}</th>
                    <th className="ud-num">{tr("Highest Points")}</th>
                    <th className="ud-num">{tr("Attempts")}</th>
                    <th className="ud-num">{tr("Last Attempt")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((topic) => {
                    const known = topicsMap[topic.topic];
                    const label = labelFor(topic.topic);
                    return (
                      <tr key={topic.topic}>
                        <td>
                          <span className="ud-topic">
                            <span className="ud-topic-ic" aria-hidden="true">{known?.icon || (label ? label.split(' ')[0] : '🎯')}</span>
                            <span>{known?.title || (label ? label.slice(label.indexOf(' ') + 1) : topic.topic)}</span>
                          </span>
                        </td>
                        <td className="ud-num"><span className="ud-score">{topic.highestScore}</span></td>
                        <td className="ud-num">{topic.attempts}</td>
                        <td className="ud-num">{formatDate(topic.lastAttempt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ud-state">
              <div className="ud-state-icon" aria-hidden="true">📊</div>
              {tr("No race data available yet. Complete some races to see detailed statistics!")}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default DetailedRaceStatsModal;
