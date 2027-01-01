import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import '../css/study-learn.css';
import '../css/user-study.css';
import { t as tr } from '../i18n/LanguageContext';

// A study's chapters (/public-studies/:id and /my-studies/:id). Chapter tiles
// like the Study pages (css/study-learn.css stl- / stc-) plus
// css/user-study.css (usd-), on the shared theme components, so every theme
// and gaming skin applies. The colour follows the study's type.
const toneOf = (type) => (type === 'positional' ? 'accent' : 'success');

const UserStudyDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const basePath = location.pathname.startsWith('/my-studies') ? '/my-studies' : '/public-studies';

  const [study, setStudy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');
  const [addingChapter, setAddingChapter] = useState(false);
  const [chapterName, setChapterName] = useState('');
  const [chapterSaving, setChapterSaving] = useState(false);
  const [chapterError, setChapterError] = useState('');

  // Import a Lichess study AS A CHAPTER here.
  //
  // Lichess has two levels (study → chapter); we have three (study → chapter →
  // position). A Lichess chapter is one board with one line, which is a POSITION
  // here. So a whole Lichess study maps to ONE chapter of ours, with its
  // chapters becoming the positions inside it.
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importName, setImportName] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importErr, setImportErr] = useState('');

  const runChapterImport = async () => {
    setImportErr(''); setImportBusy(true);
    try {
      const r = await api.post(`/api/user-studies/${id}/import/lichess`, {
        url: importUrl.trim(),
        name: importName.trim() || undefined,
      });
      setImportOpen(false);
      setImportUrl(''); setImportName('');
      // Re-fetch so the new chapter (and its positions) appear.
      const fresh = await api.get(`/api/user-studies/${id}`);
      setStudy(fresh.data);
      // Brief confirmation in the same place chapter errors appear.
      setChapterError(tr("✓ Imported “{chapter}” — {positions} position(s).", { chapter: r.data.chapter, positions: r.data.positions }));
      setTimeout(() => setChapterError(''), 4000);
    } catch (e) {
      setImportErr(e.response?.data?.error || 'Could not import that study.');
    } finally { setImportBusy(false); }
  };

  const isOwner = user && study && (user.id === study.userId || user._id === study.userId);

  useEffect(() => {
    const fetchStudy = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get(`/api/user-studies/${id}`);
        setStudy(res.data);
        setNewName(res.data.name);
      } catch (e) {
        setError(e.response?.status === 404 ? 'Study not found' : 'Failed to load study');
      } finally {
        setLoading(false);
      }
    };
    fetchStudy();
  }, [id]);

  const handleDeleteStudy = async () => {
    setDeleting(true);
    try {
      await api.delete(`/api/user-studies/${id}`);
      navigate(basePath);
    } catch {
      setDeleting(false);
      setDeleteConfirm(false);
    }
  };

  const handleDeleteChapter = async (chapterId) => {
    if (!window.confirm(tr('Delete this chapter and all its positions?'))) return;
    try {
      await api.delete(`/api/user-studies/${id}/chapters/${chapterId}`);
      setStudy(prev => ({ ...prev, chapters: prev.chapters.filter(c => c._id !== chapterId) }));
    } catch { /* keep the page as it is */ }
  };

  const handleAddChapter = async () => {
    if (!chapterName.trim()) { setChapterError(tr('Chapter name is required')); return; }
    setChapterSaving(true);
    setChapterError('');
    try {
      const res = await api.post(`/api/user-studies/${id}/chapters`, { name: chapterName.trim() });
      setStudy(prev => ({ ...prev, chapters: [...(prev.chapters || []), res.data.chapter] }));
      setChapterName('');
      setAddingChapter(false);
    } catch (e) {
      setChapterError(e.response?.data?.error || 'Failed to add chapter');
    } finally {
      setChapterSaving(false);
    }
  };

  const handleTogglePublic = async () => {
    try {
      const res = await api.patch(`/api/user-studies/${id}`, { isPublic: !study.isPublic });
      setStudy(prev => ({ ...prev, isPublic: res.data.isPublic }));
    } catch { /* keep the page as it is */ }
  };

  const handleSaveName = async () => {
    if (!newName.trim() || newName.trim() === study.name) { setEditingName(false); return; }
    setSaving(true);
    setNameError('');
    try {
      const res = await api.patch(`/api/user-studies/${id}`, { name: newName.trim() });
      setStudy(prev => ({ ...prev, name: res.data.name }));
      setEditingName(false);
    } catch (e) {
      setNameError(e.response?.status === 409 ? 'That name is already taken' : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };


  if (loading) return (
    <div className="ui-theme ui-page stl-page usd-page">
      <div className="stl-state" role="status"><span className="ui-spinner" /> {tr("Loading study...")}</div>
    </div>
  );

  if (error) return (
    <div className="ui-theme ui-page stl-page usd-page">
      <div className="ui-container usd-wrap">
        <div className="ui-empty">
          <p className="ui-alert ui-alert-error" role="alert">{error}</p>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate(basePath)}>{tr("← Back to Studies")}</button>
        </div>
      </div>
    </div>
  );

  const totalPositions = study.chapters?.reduce((sum, ch) => sum + (ch.puzzles?.length ?? 0), 0) ?? 0;
  const closeAdd = () => { setAddingChapter(false); setChapterName(''); setChapterError(''); };
  const isOk = chapterError.startsWith('✓');

  return (
    <div className="ui-theme ui-page stl-page usd-page" data-tone={toneOf(study.studyType)}>
      <div className="ui-container usd-wrap">
        {/* Back + the study's name (the owner can rename it) */}
        <header className="usd-head">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon stl-back" onClick={() => navigate(basePath)}
                  aria-label={tr("← Back")} title={tr("← Back")}>←</button>
          {editingName && isOwner ? (
            <div className="usd-name-edit">
              <input
                className="ui-input usd-name-input"
                value={newName}
                aria-label={tr("Click to rename")}
                onChange={e => { setNewName(e.target.value); setNameError(''); }}
                onKeyDown={e => { if (e.key === 'Enter') handleSaveName(); if (e.key === 'Escape') setEditingName(false); }}
                autoFocus
              />
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={handleSaveName} disabled={saving}>{saving ? '...' : tr('Save')}</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => { setEditingName(false); setNameError(''); }}>{tr("Cancel")}</button>
              {nameError && <p className="usd-err" role="alert">{nameError}</p>}
            </div>
          ) : (
            <div className="usd-name">
              <h1 className="ui-page-title stl-title">{study.name}</h1>
              {isOwner && (
                <button type="button" className="usd-rename" onClick={() => setEditingName(true)}
                        title={tr('Click to rename')} aria-label={tr('Click to rename')}>✏️</button>
              )}
            </div>
          )}
        </header>

        {/* Type, author, and the owner's Public / Delete */}
        <div className="usd-sub">
          <span className="usd-type">{study.studyType}</span>
          <span className="usd-by">{tr("by")} <b>{study.displayName || study.username}</b></span>
          {isOwner && (
            <div className="usd-owner">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm usd-public" aria-pressed={!!study.isPublic} onClick={handleTogglePublic}>
                {study.isPublic ? tr('🌐 Public') : tr('🔒 Private')}
              </button>
              <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => setDeleteConfirm(true)}>{tr("🗑️ Delete Study")}</button>
            </div>
          )}
        </div>

        <div className="usd-stats">
          {[
            { label: tr('Chapters'), value: study.chapters?.length ?? 0, icon: '📚' },
            { label: tr('Total Positions'), value: totalPositions, icon: '🎯' },
          ].map(stat => (
            <div key={stat.label} className="usd-stat">
              <span className="usd-stat-icon" aria-hidden="true">{stat.icon}</span>
              <span>
                <span className="usd-stat-v">{stat.value}</span>
                <span className="usd-stat-l">{stat.label}</span>
              </span>
            </div>
          ))}
        </div>

        <div className="usd-bar">
          <h2 className="usd-label">{tr("Select a Chapter")}</h2>
          {isOwner && !addingChapter && !importOpen && (
            <div className="usd-bar-btns">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm"
                      onClick={() => { setImportOpen(true); setImportErr(''); }}
                      title={tr("Import a Lichess study — its chapters become positions here")}>{tr("♞ Import from Lichess")}</button>
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm"
                      onClick={() => { setAddingChapter(true); setChapterError(''); }}>{tr("➕ Add Chapter")}</button>
            </div>
          )}
        </div>

        {isOwner && addingChapter && (
          <div className="usd-form">
            <input
              className="ui-input usd-form-input"
              value={chapterName}
              onChange={e => { setChapterName(e.target.value); setChapterError(''); }}
              onKeyDown={e => { if (e.key === 'Enter') handleAddChapter(); if (e.key === 'Escape') closeAdd(); }}
              placeholder={tr("New chapter name (e.g. Chapter {v0})", { v0: (study.chapters?.length ?? 0) + 1 })}
              aria-label={tr("➕ Add Chapter")}
              autoFocus
            />
            <button type="button" className="ui-btn ui-btn-primary" onClick={handleAddChapter} disabled={chapterSaving}>{chapterSaving ? '...' : tr('Add')}</button>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={closeAdd}>{tr("Cancel")}</button>
            {chapterError && <p className={`usd-err${isOk ? ' is-ok' : ''}`} role="alert">{chapterError}</p>}
          </div>
        )}
        {!addingChapter && chapterError && <p className={`usd-err usd-form${isOk ? ' is-ok' : ''}`} role="status">{chapterError}</p>}

        {/* IMPORT A LICHESS STUDY AS ONE CHAPTER.
            Sits with the chapter controls, not the study list, because that is
            what it produces: a Lichess study is a set of positions on one
            topic — a chapter here — and its chapters become the positions. */}
        {isOwner && importOpen && (
          <div className="ui-card usd-import">
            <p className="usd-import-title">{tr("Import a Lichess study as a chapter")}</p>
            <p className="usd-import-hint">
              {tr("Each Lichess chapter becomes a")} <strong>{tr("position")}</strong> {tr("in this chapter.")}{' '}
              {tr("Private studies won’t import — make it public or unlisted on Lichess first.")}
            </p>
            <div className="usd-form">
              <input
                className="ui-input usd-form-input"
                value={importUrl}
                onChange={e => { setImportUrl(e.target.value); setImportErr(''); }}
                placeholder="https://lichess.org/study/AbCdEfGh"
                aria-label={tr("Import a Lichess study as a chapter")}
                autoFocus
              />
              <input
                className="ui-input usd-form-input"
                value={importName}
                onChange={e => setImportName(e.target.value)}
                placeholder={tr("Chapter name (optional)")}
                aria-label={tr("Chapter name (optional)")}
              />
              <button type="button" className="ui-btn ui-btn-primary" onClick={runChapterImport} disabled={importBusy || !importUrl.trim()}>
                {importBusy ? tr('Importing…') : tr('Import')}
              </button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => { setImportOpen(false); setImportErr(''); }}>{tr("Cancel")}</button>
            </div>
            {importErr && <p className="usd-err" role="alert">{importErr}</p>}
          </div>
        )}

        {(!study.chapters || study.chapters.length === 0) ? (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">📖</span>
            <p className="ui-empty-title">{tr("No chapters yet")}</p>
          </div>
        ) : (
          <ol className="stc-grid">
            {study.chapters.map((ch, i) => {
              const n = ch.puzzles?.length ?? 0;
              return (
                <li key={ch._id} className="ui-card stc-card">
                  <div className="stc-card-in">
                    <span className="stc-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    <div className="stc-body">
                      <p className="stc-kicker">
                        {tr("Chapter")} {i + 1}
                        <span className="stc-badge">{n} {tr("position")}{n !== 1 ? 's' : ''}</span>
                      </p>
                      <h3 className="stc-title">
                        <Link to={`${basePath}/${id}/chapter/${ch._id}`} className="stl-link">{ch.name}</Link>
                      </h3>
                      <p className={`stc-desc${n ? '' : ' is-empty'}`}>{n ? tr("Click to study →") : tr("No positions yet")}</p>
                    </div>
                    {isOwner ? (
                      <button type="button" className="usd-del" onClick={() => handleDeleteChapter(ch._id)}
                              title={tr("Delete chapter")} aria-label={tr("Delete chapter")}>✕</button>
                    ) : (
                      <span className="stc-go" aria-hidden="true">→</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Delete study? */}
      {deleteConfirm && (
        <div className="usd-scrim" onClick={e => { if (e.target === e.currentTarget && !deleting) setDeleteConfirm(false); }}>
          <div className="ui-card usd-dialog" role="alertdialog" aria-modal="true" aria-labelledby="usd-del-title">
            <div className="usd-dialog-icon" aria-hidden="true">🗑️</div>
            <h2 className="usd-dialog-title" id="usd-del-title">{tr("Delete Study?")}</h2>
            <p className="usd-dialog-text">
              {tr("This will permanently delete \"")}<strong>{study.name}</strong>{tr("\" and all its chapters and positions.")}
            </p>
            <div className="usd-dialog-btns">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setDeleteConfirm(false)} disabled={deleting}>{tr("Cancel")}</button>
              <button type="button" className="ui-btn ui-btn-danger" onClick={handleDeleteStudy} disabled={deleting}>{deleting ? tr('Deleting...') : tr('Delete')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserStudyDetailPage;
