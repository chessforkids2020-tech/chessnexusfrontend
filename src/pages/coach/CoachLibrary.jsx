// pages/coach/CoachLibrary.jsx
// The coach's reusable library in one place. Build an assignment or course once,
// keep it here, and reuse it any time. Three tabs:
//   • Templates       — reusable find-blunder / play-vs-Stockfish packs (create here)
//   • Courses          — the coach's courses (reuse = open in the builder to enroll)
//   • Blunder library  — read-only admin-authored blunder sets (free + premium)
// "Reuse" navigates to the relevant create page prefilled (via router state).
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import InlineBoardEditor from '../../components/PositionEditor/InlineBoardEditor';
import '../../css/coach-assignments.css'; // the pack dialog reuses the assignment form (cas-) classes
import '../../css/coach-library.css';

// Translation keys that start with an emoji show it in an icon tile instead.
const noEmoji = (s) => s.replace(/^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s*/u, '');

export default function CoachLibrary() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('templates'); // templates | courses | blunder
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [templates, setTemplates] = useState([]);
  const [templateMax, setTemplateMax] = useState(10);
  const [courses, setCourses] = useState([]);
  const [library, setLibrary] = useState([]);   // admin blunder sets
  const [subscribed, setSubscribed] = useState(true);
  const [showPack, setShowPack] = useState(false); // create-pack modal

  const load = async () => {
    setLoading(true);
    try {
      const [tpl, crs, lib] = await Promise.all([
        api.get('/api/coach/assignment-templates').catch(() => ({ data: { templates: [] } })),
        api.get('/api/coach/courses').catch(() => ({ data: { courses: [] } })),
        api.get('/api/coach/blunder-library').catch(() => ({ data: { library: [] } })),
      ]);
      setTemplates(tpl.data?.templates || []);
      setTemplateMax(tpl.data?.max || 10);
      setCourses(crs.data?.courses || []);
      setLibrary(lib.data?.library || []);
      setSubscribed(!!tpl.data?.subscribed);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load your library.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  // ── Reuse handlers — prefill the relevant create flow via router state ──
  const reuseTemplate = (tpl) =>
    navigate('/coach/assignments', { state: { reuse: { kind: 'template', template: tpl } } });
  const reuseBlunderSet = (item) => {
    if (item.locked) return;
    navigate('/coach/assignments', { state: { reuse: { kind: 'library', item } } });
  };

  const del = async (url, after) => {
    try { await api.delete(url); after(); }
    catch (err) { setError(err.response?.data?.message || tr('Delete failed.')); }
  };

  const frame = (children) => (
    <section className="ui-theme ui-page clib">
      <div className="ui-container clib-wrap">{children}</div>
    </section>
  );

  if (loading) return frame(<div className="clib-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading library…")}</div>);

  const TABS = [
    { id: 'templates', label: 'Assignment templates', n: templates.length },
    { id: 'courses', label: 'Courses', n: courses.length },
    { id: 'blunder', label: 'Blunder library', n: library.length },
  ];

  const typeLabel = (t) => t === 'custom' ? 'Find the blunders' : t === 'fen_solution' ? 'Play vs Stockfish' : t;
  const typeIcon = (t) => t === 'custom' ? '🔎' : t === 'fen_solution' ? '🤖' : '📝';

  return frame(
    <>
      <header className="clib-top">
        <h1 className="clib-h1"><span className="clib-h1-icon" aria-hidden="true">📖</span>{noEmoji(tr("📖 Coach Library"))}</h1>
        <p className="clib-sub">{tr("Build assignments and courses once — reuse them any time. Everything reusable lives here.")}</p>
      </header>

      {error && <div className="ui-alert ui-alert-error" role="alert">⚠️ {error}</div>}

      <div className="ui-tablist clib-tabs" role="tablist" aria-label={tr("Library sections")}>
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="ui-tabitem" onClick={() => setTab(t.id)}>
            {t.label}{t.n ? <span className="clib-tabn">{t.n}</span> : null}
          </button>
        ))}
      </div>

      {/* ── Assignment templates ── */}
      {tab === 'templates' && (
        <>
          <div className="clib-bar">
            <span className="clib-count"><strong>{templates.length}/{templateMax}</strong> {tr("saved")}</span>
            <button type="button" className="clib-btn-main" onClick={() => setShowPack(true)} disabled={templates.length >= templateMax}>
              {tr("+ Create a pack")}
            </button>
          </div>
          {templates.length === 0 ? (
            <p className="clib-empty">
              {tr("No packs yet. Click")} <strong>{tr("Create a pack")}</strong> {tr("to build a “find the blunders” or “play vs Stockfish” set with a title —")}{' '}
              then reuse it any time you create an assignment.
            </p>
          ) : (
            <div className="clib-grid">
              {templates.map(t => (
                <div key={t._id} className="clib-card">
                  <div className="clib-card-top">
                    <span className="clib-card-icon" aria-hidden="true">{typeIcon(t.assignmentType)}</span>
                    <div className="clib-card-text">
                      <h3 className="clib-card-title">{t.title}</h3>
                      <span className="clib-card-meta">{typeLabel(t.assignmentType)}</span>
                    </div>
                  </div>
                  {t.description && <p className="clib-card-desc">{t.description}</p>}
                  <div className="clib-card-actions">
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => reuseTemplate(t)}>{tr("Reuse")}</button>
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost clib-danger" onClick={() => del(`/api/coach/assignment-templates/${t._id}`, () => setTemplates(v => v.filter(x => x._id !== t._id)))}>{tr("Delete")}</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Courses ── */}
      {tab === 'courses' && (
        <>
          <div className="clib-bar">
            <span className="clib-count"><strong>{courses.length}</strong> {tr("course")}{courses.length === 1 ? '' : 's'}</span>
            <Link to="/coach/courses" className="clib-btn-main">{tr("+ Build a course")}</Link>
          </div>
          {courses.length === 0 ? (
            <p className="clib-empty">{tr("No courses yet. Head to the")} <strong>{tr("Course Builder")}</strong> {tr("to create one.")}</p>
          ) : (
            <div className="clib-grid">
              {courses.map(c => (
                <div key={c._id} className="clib-card">
                  <div className="clib-card-top">
                    <span className="clib-card-icon" aria-hidden="true">📚</span>
                    <div className="clib-card-text">
                      <h3 className="clib-card-title">{c.title}</h3>
                      <span className="clib-card-meta">
                        {(c.lessonCount ?? (c.lessons || []).length)} {tr("lessons ·")} {c.enrollmentCount || 0} {tr("enrolled")}
                      </span>
                    </div>
                  </div>
                  <div className="clib-card-actions">
                    <Link to="/coach/courses" className="ui-btn ui-btn-sm ui-btn-secondary">{tr("Open / reuse")}</Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Admin blunder library ── */}
      {tab === 'blunder' && (
        library.length === 0 ? (
          <p className="clib-empty">{tr("No built-in blunder sets available yet.")}</p>
        ) : (
          <div className="clib-grid">
            {library.map(item => (
              <div key={item._id} className="clib-card">
                <div className="clib-card-top">
                  <span className="clib-card-icon" aria-hidden="true">🔎</span>
                  <div className="clib-card-text">
                    <h3 className="clib-card-title">{item.title}</h3>
                    <span className="clib-card-meta">
                      {item.gameCount || (item.games || []).length} {tr("games ·")} {item.blunderCount || 0} {tr("blunders")}
                    </span>
                  </div>
                  {item.premium && <span className="clib-card-pill">💎 Premium</span>}
                </div>
                {item.locked ? (
                  <div className="clib-locked">
                    {tr("🔒 Premium —")} <Link to="/coach/subscription" className="ui-link">{tr("subscribe")}</Link> {tr("to use.")}
                  </div>
                ) : (
                  <div className="clib-card-actions">
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => reuseBlunderSet(item)}>{tr("Reuse")}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {showPack && (
        <PackBuilderModal
          subscribed={subscribed}
          onClose={() => setShowPack(false)}
          onSaved={() => { setShowPack(false); load(); }}
        />
      )}
    </>
  );
}

// ── Create-pack modal ──────────────────────────────────────────────────────
// A self-contained builder for the two reusable assignment types. Saves to the
// coach's template library (POST /assignment-templates) — the SAME store the
// assignment form loads from — so a saved pack is instantly reusable there.
const FREE_MAX_BLUNDER_GAMES = 3;
function PackBuilderModal({ subscribed, onClose, onSaved }) {
  const [type, setType] = useState('custom'); // 'custom' | 'fen_solution'
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  // find-the-blunders games
  const [findTarget, setFindTarget] = useState(2);
  const [games, setGames] = useState([{ pgn: '', blunders: [{ move: '', betterMove: '', explanation: '' }] }]);
  // play-vs-Stockfish positions
  const [tolerance, setTolerance] = useState(80);
  const [positions, setPositions] = useState([{ fen: '', solution: '', userMoveCount: 1, tag: '' }]);

  // blunder builder
  const addGame = () => setGames([...games, { pgn: '', blunders: [{ move: '', betterMove: '', explanation: '' }] }]);
  const removeGame = (gi) => setGames(games.filter((_, i) => i !== gi));
  const setGamePgn = (gi, pgn) => setGames(games.map((g, i) => i === gi ? { ...g, pgn } : g));
  const addBlunder = (gi) => setGames(games.map((g, i) => i === gi ? { ...g, blunders: [...g.blunders, { move: '', betterMove: '', explanation: '' }] } : g));
  const removeBlunder = (gi, bi) => setGames(games.map((g, i) => i === gi ? { ...g, blunders: g.blunders.filter((_, j) => j !== bi) } : g));
  const setBlunder = (gi, bi, field, val) => setGames(games.map((g, i) => i === gi ? { ...g, blunders: g.blunders.map((b, j) => j === bi ? { ...b, [field]: val } : b) } : g));
  // fen builder
  // Index of the position whose visual board editor is open (null = none).
  const [fenEditorOpen, setFenEditorOpen] = useState(null);
  const addPos = () => setPositions([...positions, { fen: '', solution: '', userMoveCount: 1, tag: '' }]);
  const removePos = (i) => setPositions(positions.filter((_, j) => j !== i));
  const setPos = (i, field, val) => setPositions(positions.map((p, j) => j === i ? { ...p, [field]: val } : p));

  const save = async () => {
    setErr('');
    if (!title.trim()) return setErr(tr('Give your pack a title.'));
    let payload;
    if (type === 'custom') {
      const clean = games.map(g => ({
        pgn: g.pgn.trim(),
        blunders: (g.blunders || []).filter(b => b.move.trim()).map(b => ({ move: b.move.trim(), betterMove: b.betterMove.trim(), explanation: b.explanation.trim() }))
      })).filter(g => g.pgn && g.blunders.length > 0);
      if (clean.length === 0) return setErr(tr('Add at least one PGN with a blunder move.'));
      if (!subscribed && clean.length > FREE_MAX_BLUNDER_GAMES) return setErr(tr("Free plan allows up to {FREE_MAX_BLUNDER_GAMES} games per pack. Subscribe to add more.", { FREE_MAX_BLUNDER_GAMES: FREE_MAX_BLUNDER_GAMES }));
      payload = { assignmentType: 'custom', title, description, pgnTask: { findTarget: Number(findTarget) || 1, games: clean } };
    } else {
      const clean = positions.map(p => ({
        fen: (p.fen || '').trim(), solution: (p.solution || '').trim(),
        userMoveCount: Math.max(1, Number(p.userMoveCount) || 1), tag: (p.tag || '').trim()
      })).filter(p => p.fen);
      if (clean.length === 0) return setErr(tr('Add at least one position (FEN).'));
      payload = { assignmentType: 'fen_solution', title, description, fenTask: { engineToleranceCp: Number(tolerance) || 80, engineDepth: 12, positions: clean } };
    }
    setSaving(true);
    try {
      await api.post('/api/coach/assignment-templates', payload);
      onSaved();
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not save the pack.');
    } finally { setSaving(false); }
  };

  const PACK_TYPES = [
    { id: 'custom', label: noEmoji(tr("🔎 Find the blunders")), hint: 'Students spot the mistakes in real games' },
    { id: 'fen_solution', label: tr("Play vs Stockfish"), hint: 'Students play set positions against the engine' },
  ];

  // Rendered on <body> so the site footer can't paint over it (the page sits in
  // a lower stacking context than the footer).
  return createPortal(
    <div className="cas-overlay ui-theme" onClick={onClose}>
      <div className="cas-modal" role="dialog" aria-modal="true" aria-labelledby="clib-pack-title" onClick={e => e.stopPropagation()}>
        <div className="cas-modal-head">
          <h2 id="clib-pack-title" className="cas-modal-title">{noEmoji(tr("📦 Create a reusable pack"))}</h2>
          <button type="button" className="cas-x" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>

        <div className="cas-form">
          <p className="clib-modal-sub">
            {tr("Build it once with a title. It’s saved to your library and ready to pick when you create an assignment.")}
          </p>
          {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

          <div className="cas-types" role="radiogroup" aria-label={tr("Pack type")}>
            {PACK_TYPES.map(t => (
              <label key={t.id} className="cas-type" data-active={type === t.id ? '1' : undefined}>
                <input type="radio" name="clib-ptype" className="cas-type-input" checked={type === t.id} onChange={() => setType(t.id)} />
                <span className="cas-type-label">{t.id === 'custom' ? '🔎' : '🤖'} {t.label}</span>
                <span className="cas-type-hint">{t.hint}</span>
              </label>
            ))}
          </div>

          <div className="cas-row">
            <label className="ui-field cas-grow"><span className="ui-label">{tr("Pack title *")}</span>
              <input className="ui-input" value={title} onChange={e => setTitle(e.target.value)} placeholder={tr("e.g. Opening blunders — week 1")} />
            </label>
            <label className="ui-field cas-grow"><span className="ui-label">{tr("Description (optional)")}</span>
              <input className="ui-input" value={description} onChange={e => setDescription(e.target.value)} placeholder={tr("Shown to you only")} />
            </label>
          </div>

          {type === 'custom' && (
            <div className="cas-box">
              <label className="ui-field cas-medium"><span className="ui-label">{tr("Blunders the student must find")}</span>
                <input className="ui-input" type="number" min="1" value={findTarget} onChange={e => setFindTarget(e.target.value)} />
              </label>
              {games.map((g, gi) => (
                <div key={gi} className="cas-sub-card">
                  <div className="cas-sub-head">
                    <span className="cas-sublabel">{tr("Game")} {gi + 1}</span>
                    {games.length > 1 && <button type="button" className="cas-link-danger" onClick={() => removeGame(gi)}>{tr("Remove")}</button>}
                  </div>
                  <label className="ui-field"><span className="ui-label">{tr("PGN *")}</span>
                    <textarea className="ui-textarea cas-mono" rows={3} value={g.pgn} onChange={e => setGamePgn(gi, e.target.value)} placeholder={tr("1. e4 e5 2. Nf3 …")} />
                  </label>
                  {g.blunders.map((b, bi) => (
                    <div key={bi} className="cas-blunder">
                      <input className="ui-input" aria-label={tr("Blunder move (e.g. Qh5)")} value={b.move} onChange={e => setBlunder(gi, bi, 'move', e.target.value)} placeholder={tr("Blunder move (e.g. Qh5)")} />
                      <input className="ui-input" aria-label={tr("Better move (optional)")} value={b.betterMove} onChange={e => setBlunder(gi, bi, 'betterMove', e.target.value)} placeholder={tr("Better move (optional)")} />
                      <input className="ui-input" aria-label={tr("Why (optional)")} value={b.explanation} onChange={e => setBlunder(gi, bi, 'explanation', e.target.value)} placeholder={tr("Why (optional)")} />
                      {g.blunders.length > 1
                        ? <button type="button" className="cas-icon-x" onClick={() => removeBlunder(gi, bi)} aria-label={tr("Remove")}>✕</button>
                        : <span aria-hidden="true" />}
                    </div>
                  ))}
                  <button type="button" className="cas-link-add" onClick={() => addBlunder(gi)}>{tr("+ Add blunder")}</button>
                </div>
              ))}
              {subscribed || games.length < FREE_MAX_BLUNDER_GAMES ? (
                <button type="button" className="cas-link-add" onClick={addGame}>{tr("+ Add another game")}</button>
              ) : (
                <p className="clib-free-note">{tr("Free plan allows up to")} {FREE_MAX_BLUNDER_GAMES} {tr("games per pack.")} <Link to="/coach/subscription" className="ui-link">{tr("Subscribe")}</Link> {tr("to add more.")}</p>
              )}
            </div>
          )}

          {type === 'fen_solution' && (
            <div className="cas-box">
              <label className="ui-field cas-medium"><span className="ui-label">{tr("Move tolerance")}</span>
                <select className="ui-select" value={tolerance} onChange={e => setTolerance(e.target.value)}>
                  <option value={40}>{tr("Strict (40cp)")}</option>
                  <option value={80}>{tr("Normal (80cp)")}</option>
                  <option value={150}>{tr("Lenient (150cp)")}</option>
                </select>
              </label>
              {positions.map((p, i) => (
                <div key={i} className="cas-sub-card">
                  <div className="cas-sub-head">
                    <span className="cas-sublabel">{tr("Position")} {i + 1}</span>
                    {positions.length > 1 && <button type="button" className="cas-link-danger" onClick={() => removePos(i)}>{tr("Remove")}</button>}
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor={`clib-fen-${i}`}>{tr("FEN *")}</label>
                    <div className="cas-fen-row">
                      <input id={`clib-fen-${i}`} className="ui-input cas-mono cas-grow" value={p.fen} onChange={e => setPos(i, 'fen', e.target.value)} placeholder={tr("r1bqkb1r/pppp1ppp/… w KQkq - 0 1")} />
                      <button
                        type="button"
                        className="cas-editor-btn"
                        data-open={fenEditorOpen === i ? '' : undefined}
                        onClick={() => setFenEditorOpen(fenEditorOpen === i ? null : i)}
                        title={tr("Set up the position on a board instead of typing a FEN")}
                      >
                        {fenEditorOpen === i ? '✕ Close editor' : '🎨 Board editor'}
                      </button>
                    </div>
                  </div>
                  {fenEditorOpen === i && (
                    <InlineBoardEditor
                      initialFen={p.fen}
                      onApply={fen => { setPos(i, 'fen', fen); setFenEditorOpen(null); }}
                      onCancel={() => setFenEditorOpen(null)}
                    />
                  )}
                  <div className="cas-row">
                    <label className="ui-field cas-grow"><span className="ui-label">{tr("Good moves required")}</span>
                      <input className="ui-input" type="number" min="1" max="12" value={p.userMoveCount} onChange={e => setPos(i, 'userMoveCount', e.target.value)} />
                    </label>
                    <label className="ui-field cas-grow-2"><span className="ui-label">{tr("Label (optional)")}</span>
                      <input className="ui-input" value={p.tag} onChange={e => setPos(i, 'tag', e.target.value)} placeholder={tr("e.g. Win the queen")} />
                    </label>
                  </div>
                  <label className="ui-field"><span className="ui-label">{tr("Solution line (optional — your reference)")}</span>
                    <input className="ui-input cas-mono" value={p.solution} onChange={e => setPos(i, 'solution', e.target.value)} placeholder={tr("e.g. Nxf7+ Rxf7 Qxc3")} />
                  </label>
                </div>
              ))}
              <button type="button" className="cas-link-add" onClick={addPos}>{tr("+ Add another position")}</button>
            </div>
          )}

          <div className="cas-modal-actions">
            <button type="button" className="ui-btn ui-btn-ghost" onClick={onClose} disabled={saving}>{tr("Cancel")}</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save pack'}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

import { t as tr } from '../../i18n/LanguageContext';