import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import '../css/study-learn.css';
import '../css/user-study.css';
import { t as tr } from '../i18n/LanguageContext';

// Public studies made by users (/public-studies). Tiles like the Study list
// (css/study-learn.css stl-) plus css/user-study.css (pst-), on the shared
// theme components, so every theme and gaming skin applies.

// A tile's colour follows the study's type.
const toneOf = (type) => (type === 'positional' ? 'accent' : 'success');

const PublicStudiesPage = () => {
  const [studies, setStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchStudies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page, limit: 12 });
      if (search) params.set('search', search);
      const res = await api.get(`/api/user-studies/public?${params}`);
      setStudies(res.data.studies || []);
      setTotalPages(res.data.totalPages || 1);
      setTotal(res.data.total || 0);
    } catch {
      setError(tr('Failed to load public studies'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => { fetchStudies(); }, [fetchStudies]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div className="ui-theme ui-page stl-page pst-page">
      <div className="ui-container pst-wrap">
        <header className="stl-head pst-head">
          <Link to="/study" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon stl-back" aria-label={tr("Back to Study")} title={tr("Back to Study")}>←</Link>
          <h1 className="ui-page-title stl-title">{tr("📚 Public Studies")}</h1>
          {total > 0 && <span className="pst-count">{tr("{total} stud{v1}", { total, v1: total === 1 ? 'y' : 'ies' })}</span>}
        </header>

        <form className="pst-search" onSubmit={handleSearch} role="search">
          <input
            className="ui-input pst-input"
            type="search"
            placeholder={tr("Search by study name or player…")}
            aria-label={tr("Search by study name or player…")}
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
          />
          <button type="submit" className="ui-btn ui-btn-primary">{tr("Search")}</button>
        </form>

        {loading ? (
          <div className="stl-state" role="status"><span className="ui-spinner" /> {tr("Loading studies...")}</div>
        ) : error ? (
          <div className="ui-alert ui-alert-error" role="alert">{error}</div>
        ) : studies.length === 0 && search ? (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">🔍</span>
            <p className="ui-empty-title">{tr("No studies match your search")}</p>
            <p>{tr("Try another study name or player.")}</p>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }}>{tr("Clear search")}</button>
          </div>
        ) : studies.length === 0 ? (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">📖</span>
            <p className="ui-empty-title">{tr("No public studies yet")}</p>
            <p>{tr("Be the first to create one by saving a position!")}</p>
          </div>
        ) : (
          <>
            <ol className="stl-grid">
              {studies.map((study) => {
                const chapterCount = study.chapterCount || (study.chapters?.length ?? 0);
                const puzzleCount = study.puzzleCount || 0;
                return (
                  <li key={study._id} className="ui-card stl-card" data-tone={toneOf(study.studyType)}>
                    <div className="stl-card-in">
                      <span className="stl-glyph" aria-hidden="true">♞</span>
                      <span className="stl-num pst-type">{study.studyType || 'other'}</span>
                      <h2 className="stl-title">
                        <Link to={`/public-studies/${study._id}`} className="stl-link">{study.name}</Link>
                      </h2>
                      <div className="pst-meta">
                        <span className="pst-stat">📂 <b>{chapterCount}</b> {tr("chapter")}{chapterCount !== 1 ? 's' : ''}</span>
                        <span className="pst-stat">🎯 <b>{puzzleCount}</b> {tr("position")}{puzzleCount !== 1 ? 's' : ''}</span>
                      </div>
                      <p className="pst-by">{tr("by")} <b>{study.displayName || study.username || 'Unknown'}</b></p>
                    </div>
                  </li>
                );
              })}
            </ol>

            {totalPages > 1 && (
              <nav className="pst-pages" aria-label={tr("Pages")}>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>{tr("‹ Prev")}</button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                  <button key={p} type="button" className="ui-btn ui-btn-secondary ui-btn-sm" aria-current={p === page ? 'page' : undefined} onClick={() => setPage(p)}>{p}</button>
                ))}
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>{tr("Next ›")}</button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PublicStudiesPage;
