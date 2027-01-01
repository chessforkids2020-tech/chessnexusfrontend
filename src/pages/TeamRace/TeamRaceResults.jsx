import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import canvasConfetti from 'canvas-confetti';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import PlayerName from '../../components/PlayerName';
import '../../css/team-race.css';
import { t as tr } from '../../i18n/LanguageContext';

// canvas-confetti can't read CSS variables, so turn the theme's --*-rgb
// tokens into hex colours.
const themeColors = () => {
  const cs = getComputedStyle(document.querySelector('.tmr-page') || document.documentElement);
  const hex = (name) => {
    const v = cs.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
    if (v.length !== 3 || v.some(n => Number.isNaN(n))) return null;
    return '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
  };
  const list = ['--accent-rgb', '--warning-rgb', '--success-rgb'].map(hex).filter(Boolean);
  return list.length ? [...list, '#ffffff'] : ['#ffd700', '#ffa500', '#ff6347', '#ffffff'];
};

function TeamRaceResults() {
  const { raceId } = useParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState([]);
  const [results, setResults] = useState([]);
  const [race, setRace] = useState(null);

  useEffect(() => {
    if (!raceId) {
      navigate('/dashboard');
      return;
    }

    fetchResults();
    fetchRaceDetails();
  }, [raceId]);

  const fetchRaceDetails = async () => {
    try {
      const res = await api.get(`/api/team-race/${raceId}`);
      setRace(res.data);
    } catch { /* the header falls back to a generic title */ }
  };

  const fetchResults = async () => {
    try {
      const res = await api.get(`/api/team-race/${raceId}/results`);
      setTeams(res.data.teams);
      setResults(res.data.results);
      
      // Refresh user data to get updated highest scores
      await refreshUser();
    } catch { /* shows "No results available yet" */ } finally {
      setLoading(false);
    }
  };

  const getTeamPlayers = (teamId) => {
    return results.filter(r => String(r.teamId?._id || r.teamId) === String(teamId));
  };

  // A few seconds of confetti from both sides once the results are in.
  useEffect(() => {
    if (loading || !teams.length) return;
    const colors = themeColors();
    const end = Date.now() + 4000;
    let id;
    const frame = () => {
      canvasConfetti({ particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors, ticks: 200 });
      canvasConfetti({ particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors, ticks: 200 });
      if (Date.now() < end) id = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(id);
  }, [loading, teams]);

  const sortedResults = [...results].sort((a, b) => b.totalScore - a.totalScore);
  const medals = ['🥇', '🥈', '🥉'];
  // Podium order on screen: 2nd · 1st · 3rd
  const podium = [
    { team: teams[1], place: 2, label: tr('Silver') },
    { team: teams[0], place: 1, label: tr('Champion') },
    { team: teams[2], place: 3, label: tr('Bronze') },
  ];
  const teamNo = (teamId) => {
    const i = teams.findIndex(t => String(t._id) === String(teamId));
    return i < 0 ? undefined : (i % 4) + 1;
  };

  if (loading) {
    return (
      <div className="ui-page tmr-page tmr-page--bare">
        <div className="tmr-wrap tmr-wrap--narrow">
          <div className="ui-card tmr-state">
            <div className="tmr-spinner" aria-hidden="true" />
            <p>{tr("Loading results...")}</p>
          </div>
        </div>
      </div>
    );
  }

  const backButtons = (
    <div className="tmr-btn-row tmr-btn-row--center">
      <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/dashboard')}>← {tr("Back to Dashboard")}</button>
      <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/team-race')}>🏁 {tr("Back to Team Races")}</button>
    </div>
  );

  return (
    <div className="ui-page tmr-page tmr-page--bare">
      <div className="tmr-wrap tmr-wrap--narrow">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm tmr-back" onClick={() => navigate('/dashboard')}>
          ← {tr("Back to Dashboard")}
        </button>

        <header className="tmr-head tmr-head--center">
          <span className="tmr-label">{tr("Team Race Results")}</span>
          <h1 className="tmr-title">{race?.raceName || tr('Team Race Results')}</h1>
        </header>

        {teams.length > 0 && (
          <div className="tmr-podium">
            {podium.map(({ team, place, label }) => team && (
              <article key={team._id} className="tmr-podium-item" data-place={place}>
                <span className="tmr-podium-rank">#{place} {label}</span>
                <svg viewBox="0 0 120 120" className="tmr-cup" role="img" aria-label={tr("{place} place trophy", { place })}>
                  <path d="M28 26h64v8c0 19-13 34-32 34S28 53 28 34v-8z" fill="currentColor" />
                  <path d="M28 34h-8c0 14 8 22 20 24" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
                  <path d="M92 34h8c0 14-8 22-20 24" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
                  <rect x="52" y="67" width="16" height="12" rx="2" fill="currentColor" opacity="0.75" />
                  <rect x="43" y="79" width="34" height="8" rx="4" fill="currentColor" opacity="0.6" />
                  <rect x="36" y="88" width="48" height="10" rx="5" fill="currentColor" opacity="0.45" />
                </svg>
                <h2 className="tmr-podium-name">{team.teamName}</h2>
                <span className="tmr-podium-meta">{getTeamPlayers(team._id).length} {tr("players")}</span>
                <span className="tmr-podium-score">{team.totalScore} <small>{tr("pts")}</small></span>
              </article>
            ))}
          </div>
        )}

        {teams.length > 0 && (
          <section className="ui-card tmr-table-card">
            <h3 className="tmr-card-title">{tr("⚔️ Team Standings")}</h3>
            <div className="tmr-table-scroll">
              <table className="tmr-table">
                <thead>
                  <tr><th>#</th><th>{tr("Team")}</th><th className="tmr-num">{tr("Members")}</th><th className="tmr-num">{tr("Score")}</th></tr>
                </thead>
                <tbody>
                  {teams.map((team, i) => (
                    <tr key={team._id}>
                      <td className="tmr-rank">{medals[i] || i + 1}</td>
                      <td><span className="tmr-team-tag" data-team={(i % 4) + 1}>{team.teamName}</span></td>
                      <td className="tmr-num">{getTeamPlayers(team._id).length}</td>
                      <td className="tmr-num tmr-score">{team.totalScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {sortedResults.length > 0 && (
          <section className="ui-card tmr-table-card">
            <h3 className="tmr-card-title">{tr("🏅 Individual Results")}</h3>
            <div className="tmr-table-scroll">
              <table className="tmr-table">
                <thead>
                  <tr><th>{tr("Rank")}</th><th>{tr("Player")}</th><th>{tr("Team")}</th><th className="tmr-num">{tr("Score")}</th></tr>
                </thead>
                <tbody>
                  {sortedResults.map((r, i) => (
                    <tr key={r._id}>
                      <td className="tmr-rank">{medals[i] || i + 1}</td>
                      <td className="tmr-cell-name">{r.userId ? <PlayerName displayName={r.userId.displayName} username={r.userId.username} userId={r.userId._id} /> : '—'}</td>
                      <td>
                        {r.teamId?.teamName
                          ? <span className="tmr-team-tag" data-team={teamNo(r.teamId?._id || r.teamId)}>{r.teamId.teamName}</span>
                          : '—'}
                      </td>
                      <td className="tmr-num tmr-score">{r.totalScore}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {teams.length === 0 && (
          <div className="ui-card tmr-state">
            <div className="tmr-state-icon" aria-hidden="true">🏁</div>
            <p>{tr("No results available yet.")}</p>
          </div>
        )}

        {backButtons}
      </div>
    </div>
  );
}

export default TeamRaceResults;
