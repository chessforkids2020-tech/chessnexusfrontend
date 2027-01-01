import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../api';
import '../css/study-learn.css';
import '../css/user-study.css';
import { t as tr } from '../i18n/LanguageContext';

// The player's own studies (/my-studies). Tiles like the Study list
// (css/study-learn.css stl-) plus css/user-study.css (pst- / mys-), on the
// shared theme components, so every theme and gaming skin applies.

// A tile's colour follows the study's type.
const toneOf = (type) => (type === 'positional' ? 'accent' : type === 'basics' ? 'success' : 'warning');

export default function MyStudiesPage() {
  const navigate = useNavigate();
  const [studies, setStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'private' | 'public'

  // ── Import a public Lichess study ──
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importName, setImportName] = useState('');
  // Lichess has two levels (study → chapter); we have three. A Lichess chapter
  // is one board with one line — a POSITION here — so the whole Lichess study
  // lands as ONE chapter and the coach names both.
  const [importChapter, setImportChapter] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importErr, setImportErr] = useState('');
  const [importOk, setImportOk] = useState('');

  // ── New study (name + private/public; Chapter 1 is made for you) ──
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPublic, setNewPublic] = useState(false);
  const [newType, setNewType] = useState('basics');
  const [newBusy, setNewBusy] = useState(false);
  const [newErr, setNewErr] = useState('');

  const openNewStudy = () => {
    setNewName(''); setNewPublic(false); setNewType('basics'); setNewErr(''); setNewOpen(true);
  };
  const openImport = () => { setImportOpen(true); setImportErr(''); setImportOk(''); };

  const createStudy = async () => {
    if (!newName.trim()) { setNewErr(tr('Give your study a name')); return; }
    setNewErr(''); setNewBusy(true);
    try {
      const s = await api.post('/api/user-studies', { name: newName.trim(), studyType: newType, isPublic: newPublic });
      const c = await api.post(`/api/user-studies/${s.data._id}/chapters`, { name: tr('Chapter 1') });
      // Straight into the empty chapter, where "Create First Position" waits.
      navigate(`/my-studies/${s.data._id}/chapter/${c.data.chapter._id}`);
    } catch (e) {
      setNewErr(e.response?.data?.error || tr('Could not create the study.'));
      setNewBusy(false);
    }
  };

  const loadStudies = () => api.get('/api/user-studies/mine')
    .then(res => setStudies(res.data || []))
    .catch(() => setError(tr('Failed to load your studies')))
    .finally(() => setLoading(false));

  const runImport = async () => {
    setImportErr(''); setImportOk(''); setImportBusy(true);
    try {
      const r = await api.post('/api/user-studies/import/lichess', {
        url: importUrl.trim(),
        name: importName.trim() || undefined,
        chapterName: importChapter.trim() || undefined,
      });
      setImportOk(tr("✓ Imported “{name}” — chapter “{chapter}” with {positions} position(s).", { name: r.data.name, chapter: r.data.chapter, positions: r.data.positions }));
      setImportUrl(''); setImportName(''); setImportChapter('');
      await loadStudies();
      // Close after a beat so they see it.
      setTimeout(() => { setImportOpen(false); setImportOk(''); }, 1400);
    } catch (e) {
      setImportErr(e.response?.data?.error || tr('Could not import that study.'));
    } finally { setImportBusy(false); }
  };

  useEffect(() => { loadStudies(); }, []);

  const displayed = studies.filter(s => {
    if (filter === 'private') return !s.isPublic;
    if (filter === 'public') return s.isPublic;
    return true;
  });
  const count = displayed.length;

  return (
    <div className="ui-theme ui-page stl-page pst-page mys-page">
      <div className="ui-container pst-wrap">
        <header className="stl-head pst-head mys-head">
          <Link to="/study" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon stl-back" aria-label={tr("Back to Study")} title={tr("Back to Study")}>←</Link>
          <div className="mys-title">
            <h1 className="ui-page-title stl-title">{tr("📚 My Studies")}</h1>
            <p className="mys-sub">{tr("Your private & public position studies")}</p>
          </div>
          <div className="mys-actions">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={openImport}>{tr("♞ Import from Lichess")}</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => navigate('/create-position')}>{tr("+ Add Position")}</button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={openNewStudy}>{tr("+ New Study")}</button>
          </div>
        </header>

        {/* All / Private / Public */}
        <div className="mys-tabs">
          <div className="mys-tab-group" role="group" aria-label={tr("Show")}>
            {[['all', tr('📋 All')], ['private', tr('🔒 Private')], ['public', tr('🌐 Public')]].map(([val, label]) => (
              <button key={val} type="button" className="mys-tab" aria-pressed={filter === val} onClick={() => setFilter(val)}>{label}</button>
            ))}
          </div>
          <span className="pst-count">{count} {tr("stud")}{count !== 1 ? 'ies' : 'y'}</span>
        </div>

        {error && <div className="ui-alert ui-alert-error mys-err" role="alert">{error}</div>}

        {loading ? (
          <div className="stl-state" role="status"><span className="ui-spinner" /> {tr("Loading...")}</div>
        ) : count === 0 ? (
          <div className="ui-card mys-empty">
            <span className="ui-empty-icon" aria-hidden="true">📚</span>
            <p className="ui-empty-title">{filter === 'all' ? tr('No studies yet') : tr("No {filter} studies", { filter })}</p>
            <p className="mys-empty-text">{tr("Start a study, add positions, and play the solution on the board — it's recorded for you.")}</p>
            <div className="mys-empty-btns">
              <button type="button" className="ui-btn ui-btn-primary" onClick={openNewStudy}>{tr("+ New Study")}</button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/create-position')}>{tr("+ Create Position")}</button>
            </div>
          </div>
        ) : (
          <ol className="stl-grid">
            {displayed.map((study) => (
              <li key={study._id} className="ui-card stl-card" data-tone={toneOf(study.studyType)}>
                <div className="stl-card-in">
                  <span className="stl-glyph" aria-hidden="true">♜</span>
                  <div className="pst-meta">
                    <span className="stl-num pst-type">{study.studyType || 'study'}</span>
                    <span className="mys-vis" data-public={study.isPublic ? 'true' : 'false'}>{study.isPublic ? tr('🌐 Public') : tr('🔒 Private')}</span>
                  </div>
                  <h2 className="stl-title mys-name">
                    <Link to={`/my-studies/${study._id}`} className="stl-link">{study.name}</Link>
                  </h2>
                  <div className="pst-meta">
                    <span className="pst-stat">📂 <b>{study.chapterCount || 0}</b> {tr("Chapters")}</span>
                    <span className="pst-stat">🎯 <b>{study.puzzleCount || 0}</b> {tr("Positions")}</span>
                  </div>
                  <p className="pst-by">{study.updatedAt ? new Date(study.updatedAt).toLocaleDateString() : ''}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* New study */}
      {newOpen && (
        <div className="usd-scrim" onClick={() => !newBusy && setNewOpen(false)}>
          <div className="ui-card mys-dialog" role="dialog" aria-modal="true" aria-labelledby="mys-new-title" onClick={e => e.stopPropagation()}>
            <h2 className="mys-dialog-title" id="mys-new-title">{tr("📚 New study")}</h2>
            <p className="mys-dialog-text">
              {tr("We'll make")} <b>{tr("Chapter 1")}</b> {tr("for you. Add positions, then just play the moves on the board — it's saved automatically.")}
            </p>
            <input
              className="ui-input"
              autoFocus
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !newBusy) createStudy(); }}
              placeholder={tr("Study name (e.g. Mate in 2 for beginners)")}
              aria-label={tr("Study name (e.g. Mate in 2 for beginners)")}
            />
            <div className="mys-vis-pick" role="group" aria-label={tr("Who can see it")}>
              {[[false, tr('🔒 Private'), tr('Only you')], [true, tr('🌐 Public'), tr('Anyone can study it')]].map(([pub, label, hint]) => (
                <button key={String(pub)} type="button" className="mys-pick" aria-pressed={newPublic === pub} onClick={() => setNewPublic(pub)}>
                  {label}<span className="mys-pick-hint">{hint}</span>
                </button>
              ))}
            </div>
            <div className="mys-cat" role="group" aria-label={tr("Category:")}>
              <span>{tr("Category:")}</span>
              {[['basics', tr('📗 Basics')], ['positional', tr('📘 Positional')]].map(([t, label]) => (
                <button key={t} type="button" className="mys-tab is-small" aria-pressed={newType === t} onClick={() => setNewType(t)}>{label}</button>
              ))}
            </div>
            {newErr && <p className="usd-err" role="alert">{newErr}</p>}
            <div className="mys-dialog-btns">
              <button type="button" className="ui-btn ui-btn-primary" onClick={createStudy} disabled={newBusy}>{newBusy ? tr('Creating…') : tr('Create study')}</button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => !newBusy && setNewOpen(false)}>{tr("Cancel")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Import a Lichess study */}
      {importOpen && (
        <div className="usd-scrim" onClick={() => !importBusy && setImportOpen(false)}>
          <div className="ui-card mys-dialog" role="dialog" aria-modal="true" aria-labelledby="mys-imp-title" onClick={e => e.stopPropagation()}>
            <h2 className="mys-dialog-title" id="mys-imp-title">{tr("♞ Import a Lichess study")}</h2>
            <p className="mys-dialog-text">
              {tr("Paste a")} <b>{tr("public")}</b> {tr("(or unlisted) Lichess study link. It becomes")} <b>{tr("one study with one chapter")}</b> {tr("here, and each Lichess chapter becomes a")} <b>{tr("position")}</b> {tr("inside it — ready to teach in the live classroom. Private studies won’t import — make it public/unlisted on Lichess first.")}
            </p>
            <input className="ui-input" autoFocus value={importUrl} onChange={e => setImportUrl(e.target.value)}
                   placeholder="https://lichess.org/study/AbCdEfGh" aria-label={tr("♞ Import a Lichess study")} />
            <input className="ui-input" value={importName} onChange={e => setImportName(e.target.value)}
                   placeholder={tr("Name for this study (optional)")} aria-label={tr("Name for this study (optional)")} />
            <input className="ui-input" value={importChapter} onChange={e => setImportChapter(e.target.value)}
                   placeholder={tr("Name for the chapter (optional)")} aria-label={tr("Name for the chapter (optional)")} />
            {importErr && <p className="usd-err" role="alert">{importErr}</p>}
            {importOk && <p className="usd-err is-ok" role="status">{importOk}</p>}
            <div className="mys-dialog-btns">
              <button type="button" className="ui-btn ui-btn-primary" onClick={runImport} disabled={importBusy || !importUrl.trim()}>{importBusy ? tr('Importing…') : tr('Import study')}</button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => !importBusy && setImportOpen(false)}>{tr("Cancel")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
