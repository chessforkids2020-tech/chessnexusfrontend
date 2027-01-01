import React, { useState, useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Title, Tooltip, Legend, Filler } from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import { useChartTheme } from '../lib/chartTheme';
import { t as tr } from '../i18n/LanguageContext';
import '../css/race-results.css';

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Title, Tooltip, Legend, Filler);

export default function RaceResults() {
  // Chart.js cannot resolve var(--token) on canvas; these are the resolved
  // theme colours, re-read whenever the theme changes.
  const chartColors = useChartTheme();
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const { refreshUser, user } = useAuth();
  const results = state?.results;
  const [resultSaved, setResultSaved] = useState(false);

  // Fallback: try to load results from localStorage if missing
  let safeResults = results;
  if (!safeResults) {
    try {
      const stored = localStorage.getItem('racerResults');
      if (stored) safeResults = JSON.parse(stored);
    } catch { /* no stored result */ }
  }

  useEffect(() => {
    
    const isGuest = user?.role === 'guest';
    if (safeResults && !resultSaved && !isGuest) {
      const saveResult = async () => {
        try {
          const topic = searchParams.get('topic') || 'mixed';
          const timeLimit = parseInt(searchParams.get('time')) || 5;
          const { points, attempts, totalCorrect, totalWrong, maxStreak } = safeResults;
          const accuracy = attempts && attempts.length > 0 ? Math.round((totalCorrect / attempts.length) * 100) : 0;
          const finishTime = attempts && attempts.length > 0 ? attempts.reduce((sum, a) => sum + (a.timeTakenSec || 0), 0) : 0;

          
          await api.post(
            '/api/auth/save-timed-race',
            {
              topic,
              timeLimit,
              finalScore: points,
              puzzlesSolved: totalCorrect,
              totalAttempts: attempts.length,
              correctCount: totalCorrect,
              wrongCount: totalWrong,
              maxStreak,
              finishTime,
              accuracy,
              attempts
            }
          );
          setResultSaved(true);
          
          // Refresh user data to get updated highest scores
          await refreshUser();
        } catch { /* saving is best-effort */ }
      };
      saveResult();
    }
  }, [safeResults, resultSaved, searchParams]);

  if (!safeResults) {
    return (
      <div className="ui-page rr-page">
        <div className="rr-wrap">
          <section className="ui-card rr-none">
            <div className="rr-none-icon" aria-hidden="true">🏁</div>
            <h1 className="rr-title">{tr("No Results Found")}</h1>
            <p className="rr-sub">{tr("It looks like you haven't completed a race yet.")}</p>
            <Link to="/choose-topic" className="ui-btn ui-btn-primary">{tr("Start Your First Race")}</Link>
          </section>
        </div>
      </div>
    );
  }

  const { points, attempts, totalCorrect, totalWrong } = safeResults;
  const percentCorrect = attempts && attempts.length > 0 ? Math.round((totalCorrect / attempts.length) * 100) : 0;
  const labels = (attempts || []).map((a, i) => `${i + 1}`);

  // Chart.js cannot read var(--token): use the resolved theme colours.
  const axis = { grid: { color: chartColors.grid }, ticks: { color: chartColors.text } };
  const axisTitle = (text) => ({ display: true, text, color: chartColors.text });
  const baseOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: axis, y: axis },
  };

  return (
    <div className="ui-page rr-page">
      <div className="rr-wrap">
        {/* Guest notice */}
        {!localStorage.getItem('authToken') && (
          <div className="ui-alert ui-alert-warning rr-guest">
            <span>
              {tr("👤 You're playing as a guest — results won't be saved.")}{' '}
              <span className="rr-guest-note">{tr("Create a free account to track your progress!")}</span>
            </span>
            <Link to="/signup-request" className="ui-btn ui-btn-secondary ui-btn-sm rr-guest-btn">{tr("Request Account")}</Link>
          </div>
        )}

        <header className="rr-head">
          <span className="rr-trophy" aria-hidden="true">🏆</span>
          <div>
            <h1 className="rr-title">{tr("Race Complete!")}</h1>
            <p className="rr-sub">{tr("Great job finishing the timed race!")}</p>
          </div>
        </header>

        <div className="rr-grid">
          {/* Your performance */}
          <section className="ui-card rr-card rr-perf">
            <h2 className="rr-card-title">{tr("Your Performance")}</h2>
            <div className="rr-points">
              <div className="rr-points-val">{points}</div>
              <div className="rr-label">{tr("Points")}</div>
            </div>

            <div className="rr-stats">
              <div className="rr-stat">
                <span className="rr-stat-icon" aria-hidden="true">✅</span>
                <span className="rr-stat-val">{totalCorrect}</span>
                <span className="rr-label">{tr("Correct")}</span>
              </div>
              <div className="rr-stat">
                <span className="rr-stat-icon" aria-hidden="true">❌</span>
                <span className="rr-stat-val">{totalWrong}</span>
                <span className="rr-label">{tr("Wrong")}</span>
              </div>
            </div>

            <div className="rr-acc">
              <div className="rr-acc-row">
                <span className="rr-label">{tr("Accuracy")}</span>
                <span className="rr-acc-val">{percentCorrect}%</span>
              </div>
              <progress className="rr-progress" value={percentCorrect} max={100} aria-label={tr("Accuracy")} />
            </div>

            <Link to="/choose-topic" className="ui-btn ui-btn-primary ui-btn-block">{tr("Race Again")}</Link>
          </section>

          {/* Charts */}
          <section className="ui-card rr-card rr-analysis">
            <h2 className="rr-card-title">{tr("Performance Analysis")}</h2>

            {attempts && attempts.length > 0 ? (
              <div className="rr-charts">
                <div className="rr-chart">
                  <h3 className="rr-chart-title">{tr("Attempt Results")}</h3>
                  <div className="rr-canvas">
                    <Line
                      data={{
                        labels,
                        datasets: [{
                          label: tr('Correct/Incorrect'),
                          data: attempts.map(a => a.correct ? 1 : -1),
                          borderColor: chartColors.success,
                          backgroundColor: chartColors.successFill,
                          tension: 0.3,
                          fill: true,
                          pointRadius: 4,
                          pointBackgroundColor: attempts.map(a => a.correct ? chartColors.success : chartColors.danger),
                          pointBorderColor: attempts.map(a => a.correct ? chartColors.success : chartColors.danger),
                        }]
                      }}
                      options={{
                        ...baseOptions,
                        scales: {
                          x: { ...axis, title: axisTitle(tr('Puzzle #')) },
                          y: {
                            ...axis, min: -1, max: 1,
                            ticks: { ...axis.ticks, stepSize: 1, callback: (value) => value === 1 ? tr('Correct') : value === -1 ? tr('Wrong') : '' },
                          },
                        },
                      }}
                    />
                  </div>
                </div>

                <div className="rr-chart">
                  <h3 className="rr-chart-title">{tr("Point Progression")}</h3>
                  <div className="rr-canvas">
                    <Line
                      data={{
                        labels,
                        datasets: [{
                          label: tr('Cumulative Points'),
                          data: (() => { let sum = 0; return attempts.map(a => { sum += (a.correct ? 10 : 0); return sum; }); })(),
                          borderColor: chartColors.accent,
                          backgroundColor: chartColors.accentFill,
                          tension: 0.3,
                          fill: true,
                          pointRadius: 4,
                          pointBackgroundColor: chartColors.accent,
                          pointBorderColor: chartColors.accent,
                        }]
                      }}
                      options={{
                        ...baseOptions,
                        scales: { x: axis, y: { ...axis, beginAtZero: true, title: axisTitle(tr('Points')) } },
                      }}
                    />
                  </div>
                </div>

                <div className="rr-chart rr-chart--wide">
                  <h3 className="rr-chart-title">{tr("Time per Puzzle")}</h3>
                  <div className="rr-canvas">
                    <Bar
                      data={{
                        labels,
                        datasets: [{
                          label: tr('Time (seconds)'),
                          data: attempts.map(a => a.timeTakenSec || 0),
                          backgroundColor: attempts.map(a => a.correct ? chartColors.success : chartColors.danger),
                          borderRadius: 4,
                        }]
                      }}
                      options={{
                        ...baseOptions,
                        scales: { x: axis, y: { ...axis, beginAtZero: true, title: axisTitle(tr('Seconds')) } },
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rr-nodata">{tr("No attempts recorded")}</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
