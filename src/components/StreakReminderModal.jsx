// components/StreakReminderModal.jsx
//
// The daily nudge: shown once a day when a student opens their dashboard and
// has not yet earned this milestone's report. The message changes with
// progress — "start today" on day 0, "day 3, two more to go" on day 3.
//
// Distinct from StreakMilestoneModal, which fires ONCE when a report has been
// earned. Styles: css/user-dashboard.css (ud-modal, ud-streak).
import React, { useEffect } from 'react';
import ReactDOM from 'react-dom';
import { Link } from 'react-router-dom';
import { t as tr } from '../i18n/LanguageContext';

export default function StreakReminderModal({ streak, progress, milestone = 5, user, onClose }) {
  const day = streak || 0;
  const left = Math.max(0, milestone - (day % milestone || (day ? milestone : 0)));
  const remaining = day === 0 ? milestone : left;

  const done = progress?.done || { puzzles: 0, games: 0, endgames: 0 };
  const need = progress?.required || { puzzles: 10, games: 1, endgames: 1 };

  const rows = [
    { key: 'puzzles',  icon: '🧩', label: tr('puzzles'), to: '/training/healthy-mix' },
    { key: 'games',    icon: '⚔️', label: tr('game'), to: '/arenatournament' },
    { key: 'endgames', icon: '👑', label: tr('endgame'), to: '/study/endgames' },
  ];

  const todayDone = rows.every(r => (done[r.key] || 0) >= (need[r.key] || 1));
  const filled = day % milestone || (day ? milestone : 0);

  let title;
  if (day === 0) title = tr('Practise {n} days in a row to unlock your full weekly report', { n: milestone });
  else if (todayDone) title = tr('Day {day} done — {n} more for your full weekly report', { day, n: remaining });
  else title = tr('Day {day} — {n} more for your full weekly report', { day, n: remaining });

  const missingUsernames = !user?.lichessUsername && !user?.chessComUsername;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return ReactDOM.createPortal(
    <div className="ud-modal-back" role="dialog" aria-modal="true" aria-label={tr("Practice streak")} onClick={onClose}>
      <div className="ui-card ud-modal ud-modal--center" onClick={e => e.stopPropagation()}>
        <button type="button" className="ud-modal-x ud-modal-x--corner" onClick={onClose} aria-label={tr("Close")}>✕</button>
        <div className="ud-streak">
          <div className="ud-streak-row">
            <span className="ud-streak-flame" aria-hidden="true">🔥</span>
            <span className="ud-streak-day">{day}</span>
            <span className="ud-dots" aria-hidden="true">
              {Array.from({ length: milestone }, (_, i) => (
                <span key={i} className="ud-dot" data-on={i < filled} />
              ))}
            </span>
          </div>

          <h2 className="ud-streak-title ud-streak-title--sm">{title}</h2>

          <div className="ud-today-head">{todayDone ? tr('Today is done ✓') : tr('Today')}</div>
          <div className="ud-today-grid">
            {rows.map(r => {
              const have = done[r.key] || 0;
              const want = need[r.key] || 1;
              const ok = have >= want;
              return (
                <Link key={r.key} to={r.to} className="ud-today-item" data-done={ok} onClick={onClose}>
                  <span className="ud-today-ic" aria-hidden="true">{ok ? '✓' : r.icon}</span>
                  <span className="ud-today-count">{Math.min(have, want)}/{want}</span>
                  <span className="ud-today-label">{r.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Only when it matters: without these the report sees ChessNexus games only. */}
          {missingUsernames && (
            <p className="ud-streak-foot">
              <Link to="/settings?tab=profile" className="ud-link" onClick={onClose}>{tr('Add your Chess.com / Lichess name')}</Link>
              {' '}{tr('so those games count too.')}
            </p>
          )}

          <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={onClose}>
            {todayDone ? tr('Nice — see you tomorrow') : tr('Let’s go')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
