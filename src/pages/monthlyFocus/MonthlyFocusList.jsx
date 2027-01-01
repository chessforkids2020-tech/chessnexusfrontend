// src/pages/monthlyFocus/MonthlyFocusList.jsx
import React, { useEffect, useState } from "react";
import api from '../../api';
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from '../../contexts/AuthContext';
import '../../css/monthly-focus-list.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function MonthlyFocusList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isEliteOrAdmin = user?.role === 'elite' || user?.role === 'admin';

  const [focuses, setFocuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [canCreate, setCanCreate] = useState(true);
  const [nextAllowedDate, setNextAllowedDate] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get('/api/public/monthly-focus/current');
        const all = res.data.focuses || (res.data.focus ? [res.data.focus] : []);
        // Admin (ChessNexus) challenges always appear first
        const sorted = [...all].sort((a, b) => {
          const aIsAdmin = a.createdBy?.role === 'admin' || !a.createdBy;
          const bIsAdmin = b.createdBy?.role === 'admin' || !b.createdBy;
          if (aIsAdmin && !bIsAdmin) return -1;
          if (!aIsAdmin && bIsAdmin) return 1;
          return 0;
        });
        setFocuses(sorted);
      } catch {
        setError(tr('Failed to load challenges'));
      } finally {
        setLoading(false);
      }
    };
    load();

    // Check if elite user can create this month
    if (isEliteOrAdmin) {
      api.get('/api/elite/monthly-focus/can-create')
        .then(res => {
          setCanCreate(res.data.canCreate);
          setNextAllowedDate(res.data.nextAllowedDate ? new Date(res.data.nextAllowedDate) : null);
        })
        .catch(() => {});
    }
  }, [isEliteOrAdmin]);

  if (loading) {
    return (
      <div className="ui-page mfx-page">
        <div className="mfx-wrap">
          <div className="ui-card mfx-state">
            <div className="mfx-spinner" aria-hidden="true" />
            <p>{tr("Loading challenges…")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page mfx-page">
        <div className="mfx-wrap">
          <p className="ui-card mfx-state mfx-state--error">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page mfx-page">
     <div className="mfx-wrap">
      {/* Header */}
      <header className="mfx-head">
       <div className="mfx-head-text">
        <h1 className="mfx-title">{tr("🎯 Monthly Focus")}</h1>
        <p className="mfx-sub">
          {tr("Sharpen your chess skills with daily tasks. Pick a challenge and start earning XP.")}
        </p>

        {/* Challenge count badge */}
        {focuses.length > 0 ? (
          <div className="mfx-count">
            <span className="mfx-count-dot" aria-hidden="true" />
            {focuses.length} {tr("active challenge")}{focuses.length > 1 ? 's' : ''} {tr("running right now")}
          </div>
        ) : (
          <div className="mfx-count mfx-count--none">
            {tr("⏳ No active challenges right now — check back soon")}
          </div>
        )}

       </div>
        {/* Elite / Admin — Create / Manage Challenge button */}
        {isEliteOrAdmin && (
          <div className="mfx-elite">
            {canCreate ? (
              <button
                type="button"
                className="ui-btn ui-btn-primary"
                onClick={() => navigate('/elite-monthly-focus')}
              >
                {tr("✨ Create Challenge")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary"
                  onClick={() => navigate('/elite-monthly-focus')}
                >
                  {tr("⚙️ Manage My Challenge")}
                </button>
                <p className="mfx-elite-note">
                  Next new challenge: {nextAllowedDate ? nextAllowedDate.toLocaleDateString() : tr('1st of next month')}
                </p>
              </>
            )}
            {canCreate && <p className="mfx-elite-note">{tr("Elite members can create 1 challenge per month.")}</p>}
          </div>
        )}
      </header>

      {/* Challenge cards */}
      {focuses.length === 0 ? (
        <div className="ui-card mfx-empty">
          <div className="mfx-empty-icon" aria-hidden="true">🏆</div>
          <h2 className="mfx-empty-title">{tr("Nothing active yet")}</h2>
          <p className="mfx-empty-text">{tr("The next Monthly Focus challenge is on its way. Stay tuned!")}</p>
          <Link to="/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back to Dashboard")}</Link>
        </div>
      ) : (
        <div className="mfx-grid">
          {focuses.map((focus) => {
            const isAdmin = focus.createdBy?.role === 'admin' || !focus.createdBy;
            return <FocusCard key={focus._id} focus={focus} isAdmin={isAdmin} />;
          })}
        </div>
      )}

      {/* Monthly Focus Awards */}
      <MonthlyFocusAwards />
     </div>
    </div>
  );
}

// ── Monthly Focus Awards ─────────────────────────────────────────────────────
export function MonthlyFocusAwards() {
  return (
    <section className="ui-card mfx-awards">
      <div className="mfxa-title-row">
        <span className="mfxa-trophy-icon" aria-hidden="true">🏆</span>
        <div>
          <h2 className="mfxa-main-title">{tr("Monthly Focus Awards")}</h2>
          <p className="mfxa-subtitle">Complete daily tasks, earn XP, unlock badges &amp; climb the ranks</p>
        </div>
      </div>

      <div className="mfxa-block">
        <h3 className="mfxa-block-title">{tr("🎖️ Achievement Badges — Your Journey")}</h3>
        <p className="mfxa-block-sub">{tr("Badges are awarded based on how many days you complete and how many perfect scores you achieve")}</p>
        <div className="mfxa-badges-list">
          <div className="mfxa-badge-row">
            <div className="mfxa-badge-icon mfxa-badge-beginner">🌱</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Beginner")}</span><span className="mfxa-badge-req">{tr("Complete 1–2 days")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-green">{tr("You've started!")}</div>
          </div>
          <div className="mfxa-badge-row">
            <div className="mfxa-badge-icon mfxa-badge-active">⭐</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Active")}</span><span className="mfxa-badge-req">{tr("Complete 3 or more days")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-blue">{tr("Showing up daily")}</div>
          </div>
          <div className="mfxa-badge-row">
            <div className="mfxa-badge-icon mfxa-badge-dedicated">🔥</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Dedicated")}</span><span className="mfxa-badge-req">{tr("Complete 5 or more days")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-orange">{tr("+75 XP Milestone Bonus")}</div>
          </div>
          <div className="mfxa-badge-row">
            <div className="mfxa-badge-icon mfxa-badge-achiever">🎯</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Achiever")}</span><span className="mfxa-badge-req">{tr("Complete all 7 days")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-cyan">{tr("Full week warrior!")}</div>
          </div>
          <div className="mfxa-badge-row">
            <div className="mfxa-badge-icon mfxa-badge-perfect">👑</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Perfect")}</span><span className="mfxa-badge-req">{tr("Get perfect score on 5+ days")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-gold">{tr("Elite accuracy")}</div>
          </div>
          <div className="mfxa-badge-row mfxa-badge-row-champion">
            <div className="mfxa-badge-icon mfxa-badge-champion">🏆</div>
            <div className="mfxa-badge-info"><span className="mfxa-badge-name">{tr("Champion")}</span><span className="mfxa-badge-req">{tr("Perfect score on 5+ days AND complete all 7")}</span></div>
            <div className="mfxa-badge-tag mfxa-tag-trophy">{tr("🔝 Highest Honor")}</div>
          </div>
        </div>
      </div>

      <div className="mfxa-block">
        <h3 className="mfxa-block-title">{tr("🎁 What You Earn")}</h3>
        <div className="mfxa-rewards-grid">
          <div className="mfxa-reward-card">
            <div className="mfxa-reward-top">🧠</div>
            <div className="mfxa-reward-name">{tr("Skill Score")}</div>
            <div className="mfxa-reward-desc">{tr("Your score only goes up — never resets. It reflects your chess growth across every monthly challenge you participate in.")}</div>
          </div>
          <div className="mfxa-reward-card">
            <div className="mfxa-reward-top">⚡</div>
            <div className="mfxa-reward-name">{tr("Platform XP")}</div>
            <div className="mfxa-reward-desc">{tr("XP earned in Monthly Focus counts toward your global platform level and leaderboard rank.")}</div>
          </div>
          <div className="mfxa-reward-card">
            <div className="mfxa-reward-top">📊</div>
            <div className="mfxa-reward-name">{tr("Leaderboard Rank")}</div>
            <div className="mfxa-reward-desc">{tr("Top performers are showcased on the Monthly Focus leaderboard. Compete with everyone in your batch every week.")}</div>
          </div>
          <div className="mfxa-reward-card">
            <div className="mfxa-reward-top">🎖️</div>
            <div className="mfxa-reward-name">{tr("Achievement Badges")}</div>
            <div className="mfxa-reward-desc">{tr("Unlock badges shown on your profile — from Beginner to Champion. They show your dedication at a glance.")}</div>
          </div>
        </div>
      </div>

      <div className="mfxa-block mfxa-tips-block">
        <h3 className="mfxa-block-title">{tr("💡 Tips to Maximize Your Score")}</h3>
        <div className="mfxa-tips-table-wrap">
          <table className="mfxa-tips-table">
            <thead>
              <tr>
                <th className="mfxa-th-icon"></th>
                <th>{tr("Tip")}</th>
                <th>{tr("What to do")}</th>
                <th>{tr("Reward / Effect")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="mfxa-td-icon">⏰</td>
                <td className="mfxa-td-tip"><strong>{tr("Complete On Time")}</strong></td>
                <td>{tr("Finish the task before the window closes")}</td>
                <td className="mfxa-td-reward mfxa-reward-blue">{tr("Full XP earned")}</td>
              </tr>
              <tr>
                <td className="mfxa-td-icon">⏱️</td>
                <td className="mfxa-td-tip"><strong>{tr("Late Submission")}</strong></td>
                <td>{tr("Submit after the window has ended")}</td>
                <td className="mfxa-td-reward mfxa-reward-gray">{tr("Only 5 XP")}</td>
              </tr>
              <tr>
                <td className="mfxa-td-icon">🎯</td>
                <td className="mfxa-td-tip"><strong>{tr("Perfect Accuracy")}</strong></td>
                <td>{tr("Get every puzzle / task 100% correct")}</td>
                <td className="mfxa-td-reward mfxa-reward-gold">{tr("Bonus XP")}</td>
              </tr>
              <tr>
                <td className="mfxa-td-icon">🔥</td>
                <td className="mfxa-td-tip"><strong>{tr("Daily Streak")}</strong></td>
                <td>{tr("Complete tasks on consecutive days")}</td>
                <td className="mfxa-td-reward mfxa-reward-orange">{tr("×1.2 XP multiplier")}</td>
              </tr>
              <tr>
                <td className="mfxa-td-icon">📅</td>
                <td className="mfxa-td-tip"><strong>{tr("5-Day Milestone")}</strong></td>
                <td>{tr("Complete any 5 days in the challenge")}</td>
                <td className="mfxa-td-reward mfxa-reward-green">{tr("+75 XP + Dedicated badge")}</td>
              </tr>
              <tr>
                <td className="mfxa-td-icon">🏆</td>
                <td className="mfxa-td-tip"><strong>{tr("Champion Path")}</strong></td>
                <td>{tr("All 7 days completed + 5 perfect scores")}</td>
                <td className="mfxa-td-reward mfxa-reward-trophy">{tr("🏆 Champion — highest honor")}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FocusCard({ focus, isAdmin = false }) {
  const now = new Date();
  const end = new Date(focus.endDate);
  const daysLeft = Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24)));

  const totalDays = focus.days?.length || 0;
  const runningDays = focus.days?.filter(d => d.isRunning || d.isStarted).length || 0;
  const completedDaysArr = focus.days?.filter(d => {
    if (!d.endTime) return false;
    return new Date(d.endTime) < now && d.isStarted;
  }) || [];

  // Task type distribution
  const typeMap = {};
  (focus.days || []).forEach(d => {
    const t = d.taskType || 'puzzles';
    typeMap[t] = (typeMap[t] || 0) + 1;
  });

  const typeLabels = {
    puzzles: '🧩 Puzzles',
    find_mistakes: '🔍 Find Mistakes',
    tactics_identification: '🎯 Tactics ID',
    multiple_choice: '📝 MCQ',
    blunder_analysis: '🔬 Blunder Analysis',
  };

  return (
    <article className={`ui-card mfx-card${isAdmin ? ' mfx-card--official' : ''}`}>
      {isAdmin && (
        <div className="mfx-official-badge">{tr("🏛️ ChessNexus Official")}</div>
      )}

      <div className="mfx-card-body">
        {/* Status pill */}
        <div className="mfx-card-status">
          <span className="mfx-status-dot" />
          <span className="mfx-status-text">{tr("Live")}</span>
          {daysLeft > 0 && <span className="mfx-days-left">{daysLeft}d left</span>}
        </div>

        {/* Title & theme */}
        <h2 className="mfx-card-title">{focus.title}</h2>
        {focus.theme && <p className="mfx-card-theme">{focus.theme}</p>}

        {/* A private challenge stays VISIBLE, as a locked card naming the
            academy running it. The restriction doubles as a showcase: visitors
            see that real academies run programmes here, and the coach gets
            their name in front of the whole platform. */}
        {focus.locked && (
          <div className="mfx-locked-note">
            {tr("🔒 Closed activity — for")} <strong>{focus.runBy}</strong> {tr("students")}
          </div>
        )}

        {/* Day progress bar */}
        <div className="mfx-card-progress">
          <div className="mfx-progress-row">
            <span className="mfx-prog-label">
              {totalDays} {tr("day")}{totalDays !== 1 ? 's' : ''}
            </span>
            {runningDays > 0 && (
              <span className="mfx-prog-running">
                🟢 {runningDays} {tr("running")}
              </span>
            )}
          </div>
          <progress className="mfx-progress" value={completedDaysArr.length} max={totalDays || 1} aria-label={tr("day")} />
        </div>

        {/* Task types */}
        {Object.keys(typeMap).length > 0 && (
          <div className="mfx-card-types">
            {Object.entries(typeMap).map(([type, count]) => (
              <span key={type} className={`mfx-type-pill mfx-type-${type}`}>
                {typeLabels[type] || type} ×{count}
              </span>
            ))}
          </div>
        )}

        {/* Created by */}
        <div className="mfx-card-xp">
          {(() => {
            const name = focus.createdBy?.displayName || focus.createdBy?.username || '';
            const display = (!name || name.toLowerCase() === 'admin') ? 'ChessNexus' : name;
            return <span>{tr("👤 Created by")} <strong>{display}</strong></span>;
          })()}
        </div>
      </div>

      <div className="mfx-card-footer">
        {focus.locked ? (
          // No link: the by-id routes reject this user anyway, so offering a way
          // in would only lead to a 403.
          <span className="mfx-enter-btn-locked">
            🔒 {focus.runBy} {tr("students only")}
          </span>
        ) : (
          <Link to={`/monthly-focus/${focus._id}`} className="ui-btn ui-btn-primary ui-btn-block mfx-enter-btn">
            {tr("View Challenge →")}
          </Link>
        )}
      </div>
    </article>
  );
}
