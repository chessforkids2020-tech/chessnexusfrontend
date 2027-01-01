// pages/study-duel/DuelSave.jsx
// "⭐ Save" — put the board's current position into one of YOUR OWN studies
// (the room itself is never saved). Any player can use it, board or not.
// POST /api/studysparring/library/save-position. Styles: css/study-duel.css.

import React, { useEffect, useRef, useState } from 'react';
import api from '../../api';
import { t as tr } from '../../i18n/LanguageContext';

export default function DuelSave({ fen, defaultTitle, onClose }) {
  const [studies, setStudies] = useState(null);
  const [studyId, setStudyId] = useState('');      // '' = a new study
  const [chapterId, setChapterId] = useState('');  // '' = a new chapter
  const [newStudy, setNewStudy] = useState('');
  const [newChapter, setNewChapter] = useState('');
  const [title, setTitle] = useState(defaultTitle || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);            // { ok, text }
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    api.get('/api/studysparring/library/studies', { params: { source: 'mine' } })
      .then(r => {
        if (!alive) return;
        const list = r.data?.studies || [];
        setStudies(list);
        if (list.length) { setStudyId(list[0].id); setChapterId(list[0].chapters[0]?.id || ''); }
      })
      .catch(() => { if (alive) setStudies([]); });
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => { alive = false; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const study = (studies || []).find(s => s.id === studyId);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const body = { fen, title: title.trim() };
      if (studyId) { body.studyId = studyId; if (chapterId) body.chapterId = chapterId; else body.newChapterName = newChapter.trim(); }
      else { body.newStudyName = newStudy.trim(); body.newChapterName = newChapter.trim(); }
      const r = await api.post('/api/studysparring/library/save-position', body);
      setMsg({ ok: true, text: tr("✓ Saved to “{v0} › {v1}”", { v0: r.data.studyName, v1: r.data.chapterName }) });
    } catch (ex) {
      setMsg({ ok: false, text: tr(ex?.response?.data?.message || 'Could not save the position.') });
    } finally { setBusy(false); }
  };

  return (
    <div className="sdl-lib-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sdl-lib sdl-save" role="dialog" aria-modal="true" aria-label={tr("Save to my study")} tabIndex={-1} ref={ref} onSubmit={save}>
        <header className="sdl-lib-head">
          <span className="sdl-save-title">⭐ {tr("Save to my study")}</span>
          <button type="button" className="sdl-chat-x" onClick={onClose} aria-label={tr("Close")}>×</button>
        </header>
        <div className="sdl-lib-body">
          <p className="sdl-lib-muted">{tr("Saves this position into one of your own studies. The room itself isn't saved.")}</p>
          <label className="sdl-save-l">{tr("Study")}
            <select className="ui-select" value={studyId} disabled={!studies}
              onChange={(e) => { const id = e.target.value; setStudyId(id); setChapterId((studies || []).find(s => s.id === id)?.chapters[0]?.id || ''); }}>
              {(studies || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="">{tr("+ New study…")}</option>
            </select>
          </label>
          {!studyId && (
            <input className="ui-input" value={newStudy} onChange={(e) => setNewStudy(e.target.value)} maxLength={80}
              placeholder={tr("New study name")} aria-label={tr("New study name")} required />
          )}
          <label className="sdl-save-l">{tr("Chapter")}
            <select className="ui-select" value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
              {(study?.chapters || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              <option value="">{tr("+ New chapter…")}</option>
            </select>
          </label>
          {!chapterId && (
            <input className="ui-input" value={newChapter} onChange={(e) => setNewChapter(e.target.value)} maxLength={80}
              placeholder={tr("Study Duel positions")} aria-label={tr("New chapter name")} />
          )}
          <label className="sdl-save-l">{tr("Title (optional)")}
            <input className="ui-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          </label>
          <code className="sdl-lib-sub sdl-lib-fen">{fen}</code>
          {msg && <div className={msg.ok ? 'sdl-save-ok' : 'sdl-lib-err'} role="status">{msg.text}</div>}
          <div className="sdl-lib-row">
            <span className="sdl-lib-grow" />
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onClose}>{tr("Close")}</button>
            <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={busy || !studies}>
              {busy ? <span className="ui-spinner" /> : tr("Save")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
