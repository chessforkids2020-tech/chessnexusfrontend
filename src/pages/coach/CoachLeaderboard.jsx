// pages/coach/CoachLeaderboard.jsx
// The coach's own view of their class leaderboard — the same board their
// students see on My Coach, from the other side of the desk.
//
// The backend endpoint (GET /api/coach/leaderboard) already existed and was
// simply never wired to a page, so coaches could not see the board they were
// being ranked on by their own students' app. Same component as the student
// view, in `mode="coach"`: one board, one scoring rule, no second copy to drift.
import React from 'react';
import ClassLeaderboard from '../../components/coach/ClassLeaderboard';
import '../../css/coach-leaderboard.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function CoachLeaderboard() {
  return (
    <section className="ui-theme ui-page clp">
      <div className="ui-container clp-wrap">
        <header className="clp-top">
          <h1 className="clp-h1">
            <span className="clp-h1-icon" aria-hidden="true">🏆</span>
            {tr("🏆 Leaderboard").replace(/^🏆\s*/u, '')}
          </h1>
          <p className="clp-sub">
            {tr("Practice, homework, events and attendance — the same board your students see.")}
          </p>
        </header>

        <ClassLeaderboard mode="coach" />
      </div>
    </section>
  );
}
