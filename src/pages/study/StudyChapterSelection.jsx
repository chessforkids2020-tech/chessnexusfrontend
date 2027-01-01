import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../../api';
import '../../css/study-learn.css';
import { t as tr } from '../../i18n/LanguageContext';

// A study's chapters (/study/learn/:studyId). Each tile opens the chapter's
// positions. Styled with css/study-learn.css (stc-) on the shared theme
// components, so every theme and gaming skin applies.

// The tile's colour follows the chapter's difficulty.
const toneOf = (difficulty = '') => {
  const d = String(difficulty).toLowerCase();
  if (d.startsWith('beg') || d.includes('easy')) return 'success';
  if (d.startsWith('int') || d.includes('medium')) return 'warning';
  if (d.startsWith('adv') || d.includes('hard') || d.includes('expert')) return 'danger';
  return 'accent';
};
// "40%" / 40 / "0.4" → 0–100
const pctOf = (p) => {
  const n = parseFloat(p);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n > 0 && n <= 1 && !String(p).includes('%') ? n * 100 : n));
};

const StudyChapterSelection = () => {
  const { studyId } = useParams();
  const [chapters, setChapters] = useState([]);
  const [studyTitle, setStudyTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchChapters = async () => {
      try {
        const studyResponse = await api.get('/api/study/all');
        const study = (studyResponse.data || []).find(s => s._id === studyId);
        if (study) setStudyTitle(study.title);
        const chaptersResponse = await api.get(`/api/study/${studyId}/chapters`);
        setChapters(Array.isArray(chaptersResponse.data) ? chaptersResponse.data : []);
      } catch {
        setError(tr('Failed to load chapters'));
      } finally {
        setLoading(false);
      }
    };
    fetchChapters();
  }, [studyId]);

  return (
    <div className="ui-theme ui-page stl-page">
      <div className="ui-container">
        <header className="stl-head">
          <Link to="/study/learn" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon stl-back" aria-label={tr("Back to Studies")} title={tr("Back to Studies")}>←</Link>
          <h1 className="ui-page-title stl-title">{studyTitle || tr("Chapters")}</h1>
        </header>

        {loading ? (
          <div className="stl-state" role="status"><span className="ui-spinner" /> {tr("Loading chapters...")}</div>
        ) : error ? (
          <div className="ui-alert ui-alert-error" role="alert">{error}</div>
        ) : chapters.length === 0 ? (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">📖</span>
            <p className="ui-empty-title">{tr("No chapters available for this study.")}</p>
          </div>
        ) : (
          <ol className="stc-grid">
            {chapters.map((chapter) => {
              const pct = pctOf(chapter.progress);
              return (
                <li key={chapter._id} className="ui-card stc-card" data-tone={toneOf(chapter.difficulty)}>
                  <div className="stc-card-in">
                    <span className="stc-num" aria-hidden="true">
                      {String(chapter.chapterNumber ?? '').padStart(2, '0')}
                    </span>
                    <div className="stc-body">
                      <p className="stc-kicker">
                        {tr("Chapter")} {chapter.chapterNumber}
                        {chapter.difficulty && <span className="stc-badge">{chapter.difficulty}</span>}
                      </p>
                      <h2 className="stc-title">
                        <Link to={`/study/chapter/${studyId}/${chapter._id}`} className="stl-link">{chapter.title}</Link>
                      </h2>
                      {chapter.description && <p className="stc-desc">{chapter.description}</p>}
                      <div className="stc-foot">
                        <progress className="stc-progress" max="100" value={pct}
                                  aria-label={tr("Progress")}>{Math.round(pct)}%</progress>
                        <span className="stc-pct">{Math.round(pct)}%</span>
                      </div>
                    </div>
                    <span className="stc-go" aria-hidden="true">→</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
};

export default StudyChapterSelection;
