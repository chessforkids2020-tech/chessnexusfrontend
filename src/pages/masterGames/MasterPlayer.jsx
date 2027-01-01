import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { resolveApiAssetUrl } from '../../api';
import GameAnalysisModal from '../../components/masterGames/GameAnalysisModal';
import MasterGamesTable from '../../components/masterGames/MasterGamesTable';
import '../../css/master-games.css';
import { t as tr } from '../../i18n/LanguageContext';
import { peekGet, cachedGet } from '../../services/mastersCache';

// Featured photos are frontend public/ assets at /players/<file> — keep that path
// as-is (browser resolves it against the frontend origin); resolve everything else.
// Bundled photos have small WebP copies (~8 KB vs ~300 KB PNG); the original
// is the fallback (fallback = true) if a WebP is missing.
function photoSrc(url, fallback = false) {
  if (!url) return '';
  if (url.startsWith('/players/')) return fallback ? url : url.replace(/\.png$/i, '.webp');
  return resolveApiAssetUrl(url);
}

// ── Master Games — single player page ─────────────────────────────────────────
// Top: the player's card — photo, title, games, and their record (wins / draws /
// losses, overall and by colour) worked out from their games. Then filters to dig
// into those games: opening, year, result (from the player's side), colour and
// opponent — kept in the URL so a filtered view can be shared. Then the games,
// 25/page. Click a game → analysis popup. Public page — no login required.

const FILTER_KEYS = ['family', 'year', 'result', 'color', 'opponent'];
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

export default function MasterPlayer() {
  const { name } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const decodedName = decodeURIComponent(name || '');
  const url = `/api/master-games/player/${encodeURIComponent(decodedName)}`;

  // Committed filters live in the URL.
  const f = Object.fromEntries(FILTER_KEYS.map(k => [k, searchParams.get(k) || '']));
  const setFilter = useCallback((key, value) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const clearFilters = () => { setSearchParams({}, { replace: true }); setOppInput(''); };
  const hasFilter = FILTER_KEYS.some(k => f[k]);

  const [player, setPlayer] = useState(null);
  const [gameCount, setGameCount] = useState(0);
  const [matchCount, setMatchCount] = useState(0);
  const [games, setGames] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [openGameId, setOpenGameId] = useState(null);
  const [photoTries, setPhotoTries] = useState(0); // 0 WebP → 1 original → 2 letter avatar
  const [facets, setFacets] = useState(() => peekGet(`${url}/facets`) || null);
  const [oppInput, setOppInput] = useState(f.opponent);

  // The player's summary + filter choices (once per player).
  useEffect(() => {
    let alive = true;
    setPhotoTries(0);
    setFacets(peekGet(`${url}/facets`) || null);
    cachedGet(`${url}/facets`).then(d => { if (alive) setFacets(d); }).catch(() => {});
    return () => { alive = false; };
  }, [url]);

  // A new filter starts from page 1.
  const filterKey = FILTER_KEYS.map(k => f[k]).join('|');
  useEffect(() => { setPage(1); }, [filterKey]);

  // The games for the current filters + page.
  useEffect(() => {
    let alive = true;
    const params = { page, limit: 25 };
    FILTER_KEYS.forEach(k => { if (f[k]) params[k] = f[k]; });
    const saved = peekGet(url, params);
    const show = (d) => {
      setPlayer(d.player || { name: decodedName });
      setGameCount(d.gameCount || 0);
      setMatchCount(d.matchCount ?? d.gameCount ?? 0);
      setGames(d.games || []);
      setTotalPages(d.totalPages || 1);
    };
    if (saved) show(saved);
    setLoading(!saved);
    cachedGet(url, params)
      .then(d => { if (alive) show(d); })
      .catch(() => { if (alive) { setGames([]); setMatchCount(0); setTotalPages(1); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // f is rebuilt each render; filterKey carries its value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, page, filterKey, decodedName]);

  useEffect(() => { window.scrollTo(0, 0); }, [page]);

  // Opponent box: commit after a short pause in typing.
  useEffect(() => {
    const v = oppInput.trim();
    if (v === f.opponent) return undefined;
    const id = setTimeout(() => setFilter('opponent', v), 400);
    return () => clearTimeout(id);
  }, [oppInput, f.opponent, setFilter]);

  const display = displayName(player?.name || decodedName);
  const rec = facets?.record;
  const decided = rec ? rec.win + rec.draw + rec.loss : 0;

  return (
    <div className="ui-theme ui-page mgh-page mgb-page">
      <div className="ui-container">
        <header className="mgb-head">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon mgb-back"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/master-games'))}
            aria-label={tr("Back")} title={tr("Back")}>←</button>
          <h1 className="ui-page-title mgb-title">
            {player?.title && <span className="mgp-title-badge">{player.title}</span>}{display}
          </h1>
        </header>

        {/* ── Player card: photo + record ── */}
        <section className="ui-card mgp-hero">
          <div className="mgp-avatar">
            {player?.photoUrl && photoTries < 2
              ? <img src={photoSrc(player.photoUrl, photoTries === 1)} alt={display} className="mgh-photo-img" decoding="async" onError={() => setPhotoTries(t => t + 1)} />
              : <span className="mgh-photo-letter">{display.charAt(0).toUpperCase()}</span>}
          </div>
          <div className="mgp-info">
            <div className="mgp-stats">
              <span className="mgp-stat" data-tone="accent"><strong>{gameCount.toLocaleString()}</strong> {gameCount === 1 ? tr("game") : tr("games")}</span>
              {player?.peakRating && <span className="mgp-stat" data-tone="warning"><strong>{player.peakRating}</strong> {tr("peak")}</span>}
              {player?.country && <span className="mgp-stat" data-tone="accent">{player.country}</span>}
            </div>

            {/* Record — each part is a shortcut to that filter */}
            {rec && decided > 0 && (
              <div className="mgp-record">
                <div className="mgp-record-pills">
                  {[['win', tr('Wins'), 'success'], ['draw', tr('Draws'), 'accent'], ['loss', tr('Losses'), 'danger']].map(([k, label, tone]) => (
                    <button key={k} type="button" className="mgp-rec" data-tone={tone} aria-pressed={f.result === k}
                      onClick={() => setFilter('result', f.result === k ? '' : k)}>
                      <strong>{rec[k].toLocaleString()}</strong> {label} <span className="mgp-rec-pct">{pct(rec[k], decided)}%</span>
                    </button>
                  ))}
                </div>
                {/* Bar widths come from the record, so they stay inline. */}
                <div className="mgp-bar" aria-hidden="true">
                  <span className="mgp-bar-seg" data-tone="success" style={{ width: `${pct(rec.win, decided)}%` }} />
                  <span className="mgp-bar-seg" data-tone="accent" style={{ width: `${pct(rec.draw, decided)}%` }} />
                  <span className="mgp-bar-seg" data-tone="danger" style={{ width: `${pct(rec.loss, decided)}%` }} />
                </div>
                <div className="mgp-sides">
                  <span>♔ {tr("As White")}: <b>{rec.white.win}</b>–<b>{rec.white.draw}</b>–<b>{rec.white.loss}</b></span>
                  <span>♚ {tr("As Black")}: <b>{rec.black.win}</b>–<b>{rec.black.draw}</b>–<b>{rec.black.loss}</b></span>
                </div>
              </div>
            )}
            {player?.bio && <p className="mgp-bio">{player.bio}</p>}
          </div>
        </section>

        {/* ── Explore this player's games ── */}
        <section className="ui-card mgp-filters" aria-label={tr("Filters")}>
          <select className="ui-select mgh-in" value={f.family} onChange={e => setFilter('family', e.target.value)} aria-label={tr("All openings")}>
            <option value="">{tr("All openings")}</option>
            {(facets?.families || []).map(o => <option key={o.name} value={o.name}>{o.name} ({o.games.toLocaleString()})</option>)}
          </select>
          <select className="ui-select mgh-in" value={f.year} onChange={e => setFilter('year', e.target.value)} aria-label={tr("All years")}>
            <option value="">{tr("All years")}</option>
            {(facets?.years || []).map(y => <option key={y.year} value={y.year}>{y.year} ({y.games})</option>)}
          </select>
          <div className="mgh-field">
            <input className="ui-input mgh-in" list="mgp-opponents" placeholder={tr("Opponent…")} aria-label={tr("Opponent…")}
              value={oppInput} onChange={e => setOppInput(e.target.value)} />
            <datalist id="mgp-opponents">
              {(facets?.opponents || []).map(o => <option key={o.name} value={o.name}>{displayName(o.name)} · {o.games}</option>)}
            </datalist>
          </div>

          <div className="mgp-seg" role="group" aria-label={tr("Result")}>
            {[['', tr('All')], ['win', tr('Wins')], ['draw', tr('Draws')], ['loss', tr('Losses')]].map(([k, label]) => (
              <button key={k || 'all'} type="button" className="mgp-seg-btn" aria-pressed={f.result === k}
                onClick={() => setFilter('result', k)}>{label}</button>
            ))}
          </div>
          <div className="mgp-seg" role="group" aria-label={tr("Colour")}>
            {[['', tr('Both')], ['white', `♔ ${tr('White')}`], ['black', `♚ ${tr('Black')}`]].map(([k, label]) => (
              <button key={k || 'both'} type="button" className="mgp-seg-btn" aria-pressed={f.color === k}
                onClick={() => setFilter('color', k)}>{label}</button>
            ))}
          </div>

          <div className="mgp-filter-foot">
            <span className="mgp-match" aria-live="polite">
              {loading ? <><span className="ui-spinner" /> {tr("Loading…")}</>
                : hasFilter ? tr("{n} of {total} games", { n: matchCount.toLocaleString(), total: gameCount.toLocaleString() })
                  : tr("{v0} game{v1}", { v0: gameCount.toLocaleString(), v1: gameCount === 1 ? '' : 's' })}
            </span>
            {hasFilter && <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm mgb-clear" onClick={clearFilters}>✕ {tr("Clear")}</button>}
          </div>
        </section>

        {/* ── Games (25/page) ── */}
        <MasterGamesTable games={games} loading={loading} onOpen={setOpenGameId} empty={
          <div className="ui-empty mgb-empty">
            <span className="ui-empty-icon" aria-hidden="true">♟</span>
            <p className="ui-empty-title">{hasFilter ? tr("No games match these filters.") : tr("No games found for this player.")}</p>
            {hasFilter && <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={clearFilters}>{tr("Clear")}</button>}
          </div>
        } />

        {totalPages > 1 && (
          <nav className="mgb-pager" aria-label={tr("Page")}>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{tr("‹ Prev")}</button>
            <span className="mgb-page-info">{tr("Page")} <strong>{page}</strong> {tr("of")} {totalPages.toLocaleString()}</span>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{tr("Next ›")}</button>
          </nav>
        )}

        {openGameId && <GameAnalysisModal gameId={openGameId} onClose={() => setOpenGameId(null)} />}
      </div>
    </div>
  );
}

// Stored "Last, First" → "First Last" for display.
function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}
