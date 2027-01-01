import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import '../../css/study-learn.css';
import { t as tr } from '../../i18n/LanguageContext';

// The study list (/study/learn): every study (basic + positional together)
// as a tile; each opens its chapters. Styled with css/study-learn.css on the
// shared theme components, so every theme and gaming skin applies.

// Tiles cycle through the theme's tones and a few piece glyphs.
const TONES = ['success', 'accent', 'warning', 'danger'];
const GLYPHS = ['♞', '♝', '♜', '♛', '♚', '♟'];

const StudySelection = () => {
  const [studies, setStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const fetchStudies = async () => {
      try {
        // Load ALL studies (no studyType filter) so basic + positional appear together
        const response = await api.get('/api/study/all');
        setStudies(Array.isArray(response.data) ? response.data : []);
      } catch {
        setError(tr('Failed to load studies'));
      } finally {
        setLoading(false);
      }
    };
    fetchStudies();
  }, []);

  const q = query.trim().toLowerCase();
  const shown = q
    ? studies.filter(s => `${s.title || ''} ${s.description || ''}`.toLowerCase().includes(q))
    : studies;

  return (
    <div className="ui-theme ui-page stl-page">
      <div className="ui-container">
        <header className="stl-head">
          <Link to="/study" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon stl-back" aria-label={tr("Study hub")} title={tr("Study hub")}>←</Link>
          <h1 className="ui-page-title stl-title">{tr("Pick a study")}</h1>
        </header>

        {loading ? (
          <div className="stl-state" role="status"><span className="ui-spinner" /> {tr("Loading studies...")}</div>
        ) : error ? (
          <div className="ui-alert ui-alert-error" role="alert">{error}</div>
        ) : studies.length === 0 ? (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">📚</span>
            <p className="ui-empty-title">{tr("No studies yet")}</p>
          </div>
        ) : (
          <>
            {studies.length > 3 && (
              <div className="stl-tools">
                <input
                  type="search"
                  className="ui-input stl-search"
                  placeholder={tr("Search studies…")}
                  aria-label={tr("Search studies…")}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
                <span className="stl-count">
                  {tr("{n} studies", { n: shown.length })}
                </span>
              </div>
            )}

            {shown.length === 0 ? (
              <p className="stl-state">{tr("No studies match “{q}”.", { q: query.trim() })}</p>
            ) : (
              <ul className="stl-grid">
                {shown.map((study, i) => (
                  <li key={study._id} className="ui-card stl-card" data-tone={TONES[i % TONES.length]}>
                    <div className="stl-card-in">
                      <span className="stl-glyph" aria-hidden="true">{GLYPHS[i % GLYPHS.length]}</span>
                      <span className="stl-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                      <h2 className="stl-title">
                        <Link to={`/study/learn/${study._id}`} className="stl-link">{study.title}</Link>
                      </h2>
                      {study.description && <p className="stl-desc">{study.description}</p>}
                      <span className="stl-go" aria-hidden="true">{tr("Start learning")} <b>→</b></span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StudySelection;
