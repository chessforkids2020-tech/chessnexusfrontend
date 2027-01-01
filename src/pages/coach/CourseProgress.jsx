// pages/coach/CourseProgress.jsx
// The coach payoff screen for a course: a grid of students × lessons showing each
// student's position through the syllabus (✓ done · ● current · 🔒 locked).
// Data from GET /api/coach/courses/:courseId/progress.
import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../../api';
import '../../css/coach-courses.css';
import { t as tr } from '../../i18n/LanguageContext';

// Cell look comes from data-state in css/coach-courses.css.
const CELL = {
  done: { icon: '✓', title: tr('Completed') },
  current: { icon: '●', title: tr('On this lesson') },
  locked: { icon: '🔒', title: tr('Locked') },
};

export default function CourseProgress() {
  const { courseId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const r = await api.get(`/api/coach/courses/${courseId}/progress`);
        setData(r.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Could not load progress.');
      } finally {
        setLoading(false);
      }
    })();
  }, [courseId]);

  if (loading) {
    return (
      <section className="ui-theme ui-page crs">
        <div className="crs-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>
      </section>
    );
  }
  if (error) {
    return (
      <section className="ui-theme ui-page crs">
        <div className="ui-container crs-wrap"><div className="ui-alert ui-alert-error">⚠️ {error}</div></div>
      </section>
    );
  }
  if (!data) return null;

  const { course, lessons, rows } = data;

  return (
    <section className="ui-theme ui-page crs">
      <div className="ui-container crs-wrap">
        <header className="crs-top">
          <div className="crs-top-text">
            <h1 className="crs-h1">
              <span className="crs-h1-icon" aria-hidden="true">📊</span>
              <span className="crs-h1-text">{course.title}</span>
            </h1>
            <p className="crs-sub">{tr("Each student's progress through the syllabus.")}</p>
          </div>
          <Link to="/coach/courses" className="ui-btn ui-btn-ghost ui-btn-sm crs-self-start">{tr("← Courses")}</Link>
        </header>

        {rows.length === 0 && (
          <div className="crs-card ui-empty">
            <div className="ui-empty-icon" aria-hidden="true">👥</div>
            <div className="ui-empty-title">{tr("No students enrolled yet. Enroll a group from the course page.")}</div>
          </div>
        )}

        {rows.length > 0 && (
          <div className="crs-card">
            <div className="crs-grid-wrap">
              <table className="crs-grid">
                <thead>
                  <tr>
                    <th className="crs-grid-name">{tr("Student")}</th>
                    {lessons.map(l => (
                      <th key={l.lessonIndex} title={l.title}>L{l.lessonIndex}</th>
                    ))}
                    <th>{tr("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={String(row.studentId)}>
                      <td className="crs-grid-name">{row.studentName}</td>
                      {row.lessons.map(cell => {
                        const state = CELL[cell.state] ? cell.state : 'locked';
                        const c = CELL[state];
                        return (
                          <td key={cell.lessonIndex}>
                            <div className="crs-cell" data-state={state} title={c.title}>{c.icon}</div>
                          </td>
                        );
                      })}
                      <td className="crs-grid-status">
                        {row.status === 'completed'
                          ? <span className="crs-done">{tr("Done 🎉")}</span>
                          : <span className="crs-hint">Lesson {row.currentLessonIndex}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="crs-legend">
              <span><span className="crs-cell crs-cell-sm" data-state="done">✓</span> completed</span>
              <span><span className="crs-cell crs-cell-sm" data-state="current">●</span> on this lesson</span>
              <span><span className="crs-cell crs-cell-sm" data-state="locked">🔒</span> locked</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
