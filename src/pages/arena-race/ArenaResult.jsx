import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import canvasConfetti from 'canvas-confetti';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import PlayerName from '../../components/PlayerName';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arena-race.css';

// The theme's accent / success / warning as hex, for canvas-confetti (it
// cannot read CSS variables). Falls back to gold tones.
const themeColors = () => {
  const cs = getComputedStyle(document.querySelector('.arn-page') || document.documentElement);
  const hex = (name) => {
    const v = cs.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
    if (v.length !== 3 || v.some(n => Number.isNaN(n))) return null;
    return '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
  };
  const list = ['--accent-rgb', '--warning-rgb', '--success-rgb'].map(hex).filter(Boolean);
  return list.length ? [...list, '#ffffff'] : ['#ffd700', '#ffa500', '#ff6347', '#ffffff'];
};

export default function ArenaResult({ isAdminView = false }) {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [results, setResults] = useState(null);
  const [userResult, setUserResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [raceOngoing, setRaceOngoing] = useState(false);
  const [totalPuzzles, setTotalPuzzles] = useState(0);

  useEffect(() => {
    fetchResults();
  }, [roomId]);

  const fetchResults = async () => {
    try {
      const response = await api.get(`/api/arena/result/${roomId}`);
      setResults(response.data.results);
      setUserResult(response.data.userResult);
      setRaceOngoing(response.data.raceOngoing || false);
      setTotalPuzzles(response.data.totalPuzzles || 0);

      await refreshUser();
    } catch {
      setError(tr('Failed to load results'));
    } finally {
      setLoading(false);
    }
  };

  // Celebration: a few seconds of confetti from both sides once the final
  // results are in (players only, not while the race is still running).
  useEffect(() => {
    if (isAdminView || loading || raceOngoing || !results?.length) return;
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
  }, [isAdminView, loading, raceOngoing, results]);

  const getMedal = (rank) => {
    switch (rank) {
      case 1: return '🥇';
      case 2: return '🥈';
      case 3: return '🥉';
      default: return '';
    }
  };

  const getPerformanceText = (rank, correctCount, totalPuzzles) => {
    if (rank === 1) return 'perfect';
    if (rank === 2) return 'great';
    if (rank === 3) return 'amazing';
    
    if (!totalPuzzles || totalPuzzles === 0) return 'keep learning';
    const percentage = (correctCount / totalPuzzles) * 100;
    if (percentage >= 80) return 'great';
    if (percentage >= 60) return 'amazing';
    if (percentage >= 40) return 'good';
    return 'keep learning';
  };

  const accuracyOf = (r) => {
    const total = (r.correctCount || 0) + (r.wrongCount || 0);
    return { total, accuracy: total > 0 ? ((r.correctCount || 0) / total * 100).toFixed(1) : 0 };
  };

  if (loading) {
    return (
      <div className="ui-page arn-page arn-page--race">
        <div className="arn-wrap">
          <div className="ui-card arn-state">
            <div className="arn-spinner" aria-hidden="true" />
            <p className="arn-state-text">{tr("Loading results...")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (isAdminView) {
    return (
      <div className="ui-page arn-page arn-page--race">
        <div className="arn-wrap">
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm arn-back" onClick={() => navigate('/admin/arena')}>
            {tr("← Back to Arena Admin")}
          </button>
          <header className="arn-head">
            <h1 className="arn-title">{tr("🏆 Final Race Results")}</h1>
            <p className="arn-sub">{tr("Room:")} <span className="arn-code">{roomId}</span></p>
            {raceOngoing && <div className="ui-alert ui-alert-warning">{tr("⚠️ RACE STILL IN PROGRESS (Live View)")}</div>}
          </header>
          {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

          <section className="ui-card arn-table-card">
            <div className="arn-table-scroll">
              <table className="arn-table">
                <thead>
                  <tr>
                    <th>{tr("Rank")}</th>
                    <th>{tr("Player")}</th>
                    <th className="arn-num">{tr("Score")}</th>
                    <th className="arn-num">{tr("Correct")}</th>
                    <th className="arn-num">{tr("Wrong")}</th>
                    <th className="arn-num">{tr("Total Done")}</th>
                    <th className="arn-num">{tr("Accuracy")}</th>
                  </tr>
                </thead>
                <tbody>
                  {results && results.map((result, index) => {
                    const { total, accuracy } = accuracyOf(result);
                    const rank = result.rank || index + 1;
                    return (
                      <tr key={result.username}>
                        <td className="arn-rank-cell">#{rank} {getMedal(rank)}</td>
                        <td>
                          <div className="arn-cell-name"><PlayerName displayName={result.displayName} username={result.username} /></div>
                          <div className="arn-cell-sub">@{result.username}</div>
                        </td>
                        <td className="arn-num arn-cell-score">{result.finalScore || result.score}</td>
                        <td className="arn-num">{result.correctCount || 0}</td>
                        <td className="arn-num">{result.wrongCount || 0}</td>
                        <td className="arn-num">{total}</td>
                        <td className="arn-num">{accuracy}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {(!results || results.length === 0) && <p className="arn-empty">{tr("No results found for this race.")}</p>}
          </section>

          <div className="arn-actions-row">
            <button type="button" className="ui-btn ui-btn-primary" onClick={fetchResults}>{tr("🔄 Refresh Results")}</button>
          </div>
        </div>
      </div>
    );
  }

  const podium = [
    results?.[1] && { r: results[1], place: 2, img: '/trophies/silver-trophy.png' },
    results?.[0] && { r: results[0], place: 1, img: '/trophies/gold-trophy.png' },
    results?.[2] && { r: results[2], place: 3, img: '/trophies/bronze-trophy.png' },
  ].filter(Boolean);

  const rows = raceOngoing ? (userResult ? [{ ...userResult, rank: null }] : []) : (results || []);

  return (
    <div className="ui-page arn-page arn-page--race">
      <div className="arn-wrap">
        <header className="arn-head arn-head--center">
          <h1 className="arn-title">{tr("🏆 Race Results")}</h1>
          <p className="arn-sub">{tr("Room:")} <span className="arn-code">{roomId}</span></p>
          {raceOngoing && <div className="ui-alert ui-alert-warning">{tr("Race is still ongoing. Your results are preliminary.")}</div>}
        </header>
        {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

        {!raceOngoing && podium.length > 0 && (
          <div className="arn-podium">
            {podium.map(({ r, place, img }) => (
              <div key={place} className="arn-trophy" data-place={place}>
                {place === 1 && <img src="/trophies/crown.png" alt="" className="arn-crown" />}
                <img src={img} alt={`#${place}`} className="arn-trophy-img" />
                <span className="arn-trophy-rank">{tr("Rank")} {place}</span>
                <span className="arn-trophy-name"><PlayerName displayName={r.displayName} username={r.username} /></span>
              </div>
            ))}
          </div>
        )}

        <section className="ui-card arn-table-card">
          <div className="arn-table-scroll">
            <table className="arn-table arn-table--results">
              <thead>
                <tr>
                  <th>{tr("Rank")}</th>
                  <th>{tr("Name")}</th>
                  <th className="arn-num">{tr("Score")}</th>
                  <th>{tr("Performance")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((result) => (
                  <tr key={result.username} data-me={userResult && result.username === userResult.username ? 'true' : 'false'}>
                    <td className="arn-rank-cell">{result.rank ?? 'N/A'} {result.rank ? getMedal(result.rank) : ''}</td>
                    <td className="arn-cell-name"><PlayerName displayName={result.displayName} username={result.username} /></td>
                    <td className="arn-num arn-cell-score">{result.finalScore || result.score}</td>
                    <td><span className="arn-perf">{getPerformanceText(result.rank, result.correctCount || 0, totalPuzzles)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <p className="arn-empty">{tr("No results found for this race.")}</p>}
        </section>

        <div className="arn-actions-row">
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/arena')}>{tr("🏁 Back to Arena")}</button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/dashboard')}>{tr("← Back to Dashboard")}</button>
        </div>
      </div>
    </div>
  );
}
