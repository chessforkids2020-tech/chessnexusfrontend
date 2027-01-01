// pages/study-duel/DuelLibrary.jsx
// Study Duel Phase 3 — bring something onto the room's board:
//   🎮 My games      last 10 games of any ChessNexus / Lichess / Chess.com player
//   📥 Import        paste a PGN or FEN, or open a .pgn file (several games → pick one)
//   📚 Studies       your studies, public studies, ChessNexus (admin) studies → a position
//   🏆 Master games  search by player → a master game
// Anyone can browse; only the host or the player holding the board can load.
// Loading goes through the socket (duelBoard 'load'); the server reads the PGN
// again, checks every move and sends the new board to everyone.
// Routes: /api/user-games (ChessNexus games), /api/studysparring/library/*,
// /api/master-games. Styles: css/study-duel.css (sdl-lib-).

import React, { useEffect, useRef, useState } from 'react';
import api from '../../api';
import { t as tr } from '../../i18n/LanguageContext';
import { movesToPgn, splitPgnGames, pgnTags, looksLikeFen } from './duelPgn';
import { LIB_TABS } from './duelTools';


const errText = (e, fallback) => e?.response?.data?.message || e?.response?.data?.error || fallback;
const RESULT_ICON = { win: '✅', loss: '❌', draw: '½' };

export default function DuelLibrary({ tab, setTab, onClose, canControl, onLoad, user }) {
  const [busyKey, setBusyKey] = useState('');
  const [msg, setMsg] = useState('');
  const panelRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Every "Load" ends here: the parent sends it and closes the panel on success.
  const load = async (key, getPayload) => {
    if (!canControl) return;
    setBusyKey(key); setMsg('');
    try {
      const payload = await getPayload();
      if (!payload) return;
      const res = await onLoad(payload);
      if (!res?.ok) setMsg(tr(res?.error || 'Could not load that.'));
    } catch (e) {
      setMsg(tr(errText(e, 'Could not load that.')));
    } finally { setBusyKey(''); }
  };
  const common = { canControl, busyKey, load };

  return (
    <div className="sdl-lib-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sdl-lib" role="dialog" aria-modal="true" aria-label={tr("Bring to the board")} tabIndex={-1} ref={panelRef}>
        <header className="sdl-lib-head">
          <div className="mgp-seg sdl-lib-tabs" role="tablist">
            {LIB_TABS.map(([key, icon, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key}
                className="mgp-seg-btn" onClick={() => { setTab(key); setMsg(''); }}>
                <span aria-hidden="true">{icon}</span><span className="sdl-lib-tab-l"> {tr(label)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="sdl-chat-x" onClick={onClose} aria-label={tr("Close")}>×</button>
        </header>
        {!canControl && <div className="sdl-lib-note">✋ {tr("Only the host or the player with the board can load. You can still look around.")}</div>}
        {msg && <div className="sdl-lib-err" role="alert">{msg}</div>}
        <div className="sdl-lib-body">
          {tab === 'games' && <GamesTab {...common} user={user} />}
          {tab === 'import' && <ImportTab {...common} />}
          {tab === 'studies' && <StudiesTab {...common} />}
          {tab === 'masters' && <MastersTab {...common} />}
        </div>
      </section>
    </div>
  );
}

function LoadBtn({ id, canControl, busyKey, onClick }) {
  return (
    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm sdl-lib-load" disabled={!canControl || !!busyKey} onClick={onClick}>
      {busyKey === id ? <span className="ui-spinner" /> : tr("Load")}
    </button>
  );
}

// ── 🎮 My games ───────────────────────────────────────────────────────────────
function GamesTab({ canControl, busyKey, load, user }) {
  const myName = user?.displayName || user?.username || '';
  const saved = { nexus: myName, lichess: user?.lichessUsername || '', chesscom: user?.chessComUsername || '' };
  const [platform, setPlatform] = useState('nexus');
  const [name, setName] = useState(saved.nexus);
  const [games, setGames] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const pick = (p) => { setPlatform(p); setName(saved[p] || ''); setGames(null); setErr(''); };

  const fetchGames = async (e) => {
    e?.preventDefault();
    const u = name.trim();
    if (!u) return;
    setLoading(true); setErr(''); setGames(null);
    try {
      if (platform === 'nexus') {
        const r = await api.get(`/api/user-games/list/${encodeURIComponent(u)}`, { params: { limit: 10 } });
        const rows = r.data?.games || [];
        setGames(rows.map(g => ({
          key: `${g.type}:${g.id}`, white: g.white, black: g.black, outcome: g.outcome, myColor: g.myColor,
          info: [typeof g.opening === 'string' ? g.opening : g.opening?.name, g.tournamentName].filter(Boolean).join(' · '),
          when: g.finishedAt, nexus: g,
        })));
        if (!rows.length) setErr(tr('No games yet for this player.'));
      } else {
        const r = await api.get('/api/studysparring/library/games', { params: { platform, username: u } });
        setGames((r.data?.games || []).map((g, i) => {
          const t = pgnTags(g.pgn);
          return {
            key: `${platform}:${i}`, white: t.White || '?', black: t.Black || '?', outcome: g.result, myColor: g.playerSide,
            info: [g.opening, g.timeClass].filter(Boolean).join(' · '), when: t.Date ? t.Date.replace(/\./g, '-') : null, pgn: g.pgn,
          };
        }));
      }
    } catch (ex) {
      setErr(tr(errText(ex, 'Could not fetch games.')));
    } finally { setLoading(false); }
  };

  const loadGame = (g) => load(g.key, async () => {
    let pgn = g.pgn;
    if (g.nexus) {
      const r = await api.get(`/api/user-games/game/${g.nexus.type}/${g.nexus.id}`);
      const d = r.data?.game || {};
      pgn = movesToPgn(d.moves || [], { startFen: d.startFen, white: d.white, black: d.black, result: d.result, event: 'ChessNexus' });
    }
    return {
      pgn,
      meta: { title: g.info || '', white: g.white, black: g.black, source: platform },
      orientation: g.myColor === 'black' ? 'black' : 'white',
    };
  });

  return (
    <>
      <div className="mgp-seg sdl-lib-seg">
        {[['nexus', 'ChessNexus'], ['lichess', 'Lichess'], ['chesscom', 'Chess.com']].map(([v, l]) => (
          <button key={v} type="button" className="mgp-seg-btn" aria-pressed={platform === v} onClick={() => pick(v)}>{l}</button>
        ))}
      </div>
      <form className="sdl-lib-search" onSubmit={fetchGames}>
        <input className="ui-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
          placeholder={platform === 'nexus' ? tr('ChessNexus username') : platform === 'lichess' ? tr('Lichess username') : tr('Chess.com username')}
          aria-label={tr("Username")} />
        <button type="submit" className="ui-btn ui-btn-secondary" disabled={loading || !name.trim()}>
          {loading ? <span className="ui-spinner" /> : tr("Last 10 games")}
        </button>
      </form>
      {err && <div className="sdl-lib-muted">{err}</div>}
      {games && games.length > 0 && (
        <ul className="sdl-lib-list">
          {games.map(g => (
            <li key={g.key} className="sdl-lib-item">
              <span className="sdl-lib-res" title={g.outcome || ''}>{RESULT_ICON[g.outcome] || '•'}</span>
              <div className="sdl-lib-text">
                <div className="sdl-lib-title">{g.white} <span className="sdl-lib-vs">vs</span> {g.black}</div>
                <div className="sdl-lib-sub">{[g.info, g.when ? new Date(g.when).toLocaleDateString() : ''].filter(Boolean).join(' · ')}</div>
              </div>
              <LoadBtn id={g.key} canControl={canControl} busyKey={busyKey} onClick={() => loadGame(g)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ── 📥 Import PGN / FEN ───────────────────────────────────────────────────────
function ImportTab({ canControl, busyKey, load }) {
  const [text, setText] = useState('');
  const [games, setGames] = useState(null);   // several games in one file → choose
  const [fileName, setFileName] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const openFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { setErr(tr('That file is too big (2 MB max).')); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const all = splitPgnGames(String(reader.result || ''));
      setFileName(f.name); setErr('');
      if (all.length > 1) { setGames(all.slice(0, 200)); setText(''); }
      else { setGames(null); setText(all[0] || ''); }
    };
    reader.readAsText(f);
  };

  const loadText = (key, raw) => load(key, async () => {
    const t = raw.trim();
    if (!t) return null;
    if (looksLikeFen(t)) return { fen: t, meta: { title: tr('Imported position'), source: 'fen' } };
    return { pgn: t, meta: { source: 'pgn' } };
  });

  return (
    <>
      <p className="sdl-lib-muted">{tr("Paste a PGN (sidelines and comments are kept) or a FEN position — or open a .pgn file.")}</p>
      <textarea className="ui-input sdl-lib-text-in" value={text} onChange={(e) => { setText(e.target.value); setErr(''); }}
        placeholder={'[Event "…"]\n1. e4 e5 2. Nf3 Nc6 …\n\n' + tr('or') + '  rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'}
        aria-label={tr("PGN or FEN")} rows={7} />
      <div className="sdl-lib-row">
        <input ref={fileRef} type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" className="sdl-lib-file" onChange={openFile} />
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => fileRef.current?.click()}>📂 {tr("Open .pgn file")}</button>
        {fileName && <span className="sdl-lib-muted sdl-lib-fname">{fileName}</span>}
        <span className="sdl-lib-grow" />
        <LoadBtn id="paste" canControl={canControl && !!text.trim()} busyKey={busyKey} onClick={() => loadText('paste', text)} />
      </div>
      {err && <div className="sdl-lib-err">{err}</div>}
      {games && (
        <>
          <div className="sdl-lib-muted">{tr("{v0} games in this file — pick one:", { v0: games.length })}</div>
          <ul className="sdl-lib-list">
            {games.map((g, i) => {
              const t = pgnTags(g);
              return (
                <li key={i} className="sdl-lib-item">
                  <span className="sdl-lib-res">{i + 1}</span>
                  <div className="sdl-lib-text">
                    <div className="sdl-lib-title">{t.White || '?'} <span className="sdl-lib-vs">vs</span> {t.Black || '?'}</div>
                    <div className="sdl-lib-sub">{[t.Event, t.Date, t.Result].filter(v => v && v !== '?' && !/^\?+/.test(v)).join(' · ')}</div>
                  </div>
                  <LoadBtn id={`g${i}`} canControl={canControl} busyKey={busyKey} onClick={() => loadText(`g${i}`, g)} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

// ── 📚 Studies ────────────────────────────────────────────────────────────────
function StudiesTab({ canControl, busyKey, load }) {
  const [source, setSource] = useState('nexus');
  const [q, setQ] = useState('');
  const [studies, setStudies] = useState(null);
  const [open, setOpen] = useState(null);       // { study, chapter, positions }
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true); setErr(''); setOpen(null);
    const t = setTimeout(() => {
      api.get('/api/studysparring/library/studies', { params: { source, q: q.trim() || undefined } })
        .then(r => { if (alive) setStudies(r.data?.studies || []); })
        .catch(e => { if (alive) { setStudies([]); setErr(tr(errText(e, 'Could not load studies.'))); } })
        .finally(() => { if (alive) setLoading(false); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [source, q]);

  const openChapter = async (study, chapter) => {
    setOpen({ study, chapter, positions: null }); setErr('');
    try {
      const r = await api.get(`/api/studysparring/library/studies/${source}/${study.id}/${chapter.id}/positions`);
      setOpen({ study, chapter, positions: r.data?.positions || [] });
    } catch (e) { setErr(tr(errText(e, 'Could not load the chapter.'))); setOpen(null); }
  };

  if (open) {
    return (
      <>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-lib-backbtn" onClick={() => setOpen(null)}>← {open.study.name}</button>
        <div className="sdl-lib-crumb">📖 {open.chapter.name}</div>
        {!open.positions ? <div className="sdl-lib-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>
          : !open.positions.length ? <div className="sdl-lib-muted">{tr("This chapter has no positions.")}</div>
          : (
            <ul className="sdl-lib-list">
              {open.positions.map((p, i) => (
                <li key={i} className="sdl-lib-item">
                  <span className="sdl-lib-res">{i + 1}</span>
                  <div className="sdl-lib-text">
                    <div className="sdl-lib-title">{p.title || tr("Position {v0}", { v0: i + 1 })}</div>
                    <div className="sdl-lib-sub sdl-lib-fen">{p.fen}</div>
                  </div>
                  <LoadBtn id={`p${i}`} canControl={canControl} busyKey={busyKey}
                    onClick={() => load(`p${i}`, async () => ({
                      fen: p.fen,
                      meta: { title: `${open.study.name} › ${open.chapter.name}${p.title ? ` › ${p.title}` : ''}`, source: 'study' },
                      orientation: p.fen.split(' ')[1] === 'b' ? 'black' : 'white',
                    }))} />
                </li>
              ))}
            </ul>
          )}
      </>
    );
  }

  return (
    <>
      <div className="mgp-seg sdl-lib-seg">
        {[['nexus', 'ChessNexus'], ['public', 'Public'], ['mine', 'My studies']].map(([v, l]) => (
          <button key={v} type="button" className="mgp-seg-btn" aria-pressed={source === v} onClick={() => setSource(v)}>{tr(l)}</button>
        ))}
      </div>
      <input className="ui-input sdl-lib-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search studies…")} aria-label={tr("Search studies…")} maxLength={60} />
      {err && <div className="sdl-lib-err">{err}</div>}
      {loading && !studies ? <div className="sdl-lib-muted"><span className="ui-spinner" /> {tr("Loading…")}</div>
        : studies && !studies.length ? <div className="sdl-lib-muted">{source === 'mine' ? tr("You have no studies yet.") : tr("No studies found.")}</div>
        : (
          <ul className="sdl-lib-studies">
            {(studies || []).map(s => (
              <li key={s.id} className="sdl-lib-study">
                <div className="sdl-lib-title">📚 {s.name}{s.by && <span className="sdl-lib-by"> · {s.by}</span>}</div>
                {s.chapters.length ? (
                  <div className="sdl-lib-chapters">
                    {s.chapters.map(c => (
                      <button key={c.id} type="button" className="sdl-lib-chapter" onClick={() => openChapter(s, c)}>
                        {c.name}{c.count != null && <span className="sdl-lib-count">{c.count}</span>}
                      </button>
                    ))}
                  </div>
                ) : <div className="sdl-lib-sub">{tr("No chapters")}</div>}
              </li>
            ))}
          </ul>
        )}
    </>
  );
}

// ── 🏆 Master games ───────────────────────────────────────────────────────────
function MastersTab({ canControl, busyKey, load }) {
  const [q, setQ] = useState('');
  const [games, setGames] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const search = async (e) => {
    e?.preventDefault();
    const name = q.trim();
    if (!name) return;
    setLoading(true); setErr(''); setGames(null);
    try {
      const r = await api.get('/api/master-games', { params: { player: name, limit: 20 } });
      const list = r.data?.games || [];
      setGames(list);
      if (!list.length) setErr(tr('No master games matched that search.'));
    } catch (ex) { setErr(tr(errText(ex, 'Could not search master games.'))); }
    finally { setLoading(false); }
  };

  return (
    <>
      <form className="sdl-lib-search" onSubmit={search}>
        <input className="ui-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Player name, e.g. Carlsen")} aria-label={tr("Player name")} maxLength={60} />
        <button type="submit" className="ui-btn ui-btn-secondary" disabled={loading || !q.trim()}>{loading ? <span className="ui-spinner" /> : tr("Search")}</button>
      </form>
      {err && <div className="sdl-lib-muted">{err}</div>}
      {games && games.length > 0 && (
        <ul className="sdl-lib-list">
          {games.map(g => (
            <li key={g._id} className="sdl-lib-item">
              <span className="sdl-lib-res">{g.result === '1-0' ? '1-0' : g.result === '0-1' ? '0-1' : '½'}</span>
              <div className="sdl-lib-text">
                <div className="sdl-lib-title">{g.white} <span className="sdl-lib-vs">vs</span> {g.black}</div>
                <div className="sdl-lib-sub">{[g.opening || g.family, g.event || g.tournament, g.year].filter(Boolean).join(' · ')}</div>
              </div>
              <LoadBtn id={g._id} canControl={canControl} busyKey={busyKey}
                onClick={() => load(g._id, async () => {
                  const r = await api.get(`/api/studysparring/library/master-game/${g._id}`);
                  const d = r.data || {};
                  return { pgn: d.pgn, meta: { title: [d.event, d.year].filter(Boolean).join(' '), white: d.white, black: d.black, result: d.result, source: 'master' } };
                })} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
