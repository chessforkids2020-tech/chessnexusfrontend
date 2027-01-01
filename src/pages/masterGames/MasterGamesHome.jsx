import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../../api';
import ImmortalCard from '../../components/masterGames/ImmortalCard';
import GameAnalysisModal from '../../components/masterGames/GameAnalysisModal';
import OpeningStudy from '../../components/masterGames/OpeningStudy';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/master-games.css';
import { peekHome, peekFilters, loadHome, loadFilters, prefetchMastersDeep } from '../../services/mastersCache';

// Featured photos live in the frontend public/ dir (served at /players/<file>),
// so a root-relative path is resolved by the browser against the frontend origin.
// Anything else (uploads / absolute URLs) goes through the API asset resolver.
// The bundled photos have small WebP copies (~8 KB vs ~300 KB PNG, sized for
// the 150px card) — use those; the PNG is the fallback if a WebP is missing.
function photoSrc(url, fallback = false) {
  if (!url) return '';
  if (url.startsWith('/players/')) return fallback ? url : url.replace(/\.png$/i, '.webp');
  return resolveApiAssetUrl(url);
}

// ── Master Games HOME / landing ───────────────────────────────────────────────
// Top: 5 featured players (photo + game count) → click to a player page.
// Middle: an "Explore games" panel (player / opening / year / tournament filters
//         + Search) that navigates to the browse results page.
// Bottom: a stats strip (players · games · tournaments · years of games).
// Public page — no login required.

export default function MasterGamesHome() {
  const navigate = useNavigate();

  // Shown INSTANTLY from the saved copy (or the snapshot in the bundle), then
  // refreshed in the background — see services/mastersCache.js.
  const [home, setHome] = useState(peekHome);
  const featured = home?.featured || [];
  const stats = home?.stats || null;
  const immortal = home?.immortal || [];
  const immortalTotal = home?.immortalTotal || 0;
  const [openGameId, setOpenGameId] = useState(null);
  const loading = featured.length === 0;

  // The opening study (board + engine + explorer) is the heaviest part of the
  // page to draw. Paint everything else first, then mount it a frame later —
  // the page appears instantly and a same-size placeholder avoids any jump.
  const [studyReady, setStudyReady] = useState(false);
  useEffect(() => {
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setStudyReady(true)); });
    return () => cancelAnimationFrame(id);
  }, []);

  // Explore-panel filter state (mirrors the browse page params).
  const [filters, setFilters] = useState(() => peekFilters() || { families: [], years: [], tournaments: [] });
  const [family, setFamily] = useState('');
  const [year, setYear] = useState('');
  const [tournament, setTournament] = useState('');
  const [playerInput, setPlayerInput] = useState('');
  const [playerSuggest, setPlayerSuggest] = useState([]);
  const [tournamentInput, setTournamentInput] = useState('');
  const [tournamentSuggest, setTournamentSuggest] = useState([]);
  const suggestTimer = useRef(null);

  // Refresh the home data and the filter lists in the background. They load
  // separately: the players never wait for the (large) tournament list.
  useEffect(() => {
    let alive = true;
    loadHome().then(h => { if (alive && h) setHome(h); }).catch(() => {});
    loadFilters().then(f => { if (alive && f) setFilters(f); }).catch(() => {});
    // Once the page is idle, fetch the next slow things a visitor opens: the
    // games list (Search) and the explorer's start position.
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const idleId = idle(() => prefetchMastersDeep());
    return () => { alive = false; cancel(idleId); };
  }, []);

  // Player search autocomplete (debounced).
  useEffect(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    const q = playerInput.trim();
    if (q.length < 2) { setPlayerSuggest([]); return; }
    suggestTimer.current = setTimeout(() => {
      api.get('/api/master-games/players', { params: { q } })
        .then(res => setPlayerSuggest(res.data.players || []))
        .catch(() => setPlayerSuggest([]));
    }, 250);
    return () => suggestTimer.current && clearTimeout(suggestTimer.current);
  }, [playerInput]);

  // Tournament typeahead — there are thousands, so we filter the loaded list locally.
  useEffect(() => {
    const q = tournamentInput.trim().toLowerCase();
    if (q.length < 2) { setTournamentSuggest([]); return; }
    setTournamentSuggest(
      (filters.tournaments || []).filter(t => t.toLowerCase().includes(q)).slice(0, 12)
    );
  }, [tournamentInput, filters.tournaments]);

  const openPlayer = (name) => navigate(`/master-games/player/${encodeURIComponent(name)}`);

  // Build the browse URL from the selected filters and navigate.
  const runSearch = useCallback(() => {
    const params = new URLSearchParams();
    const p = playerInput.trim();
    const t = tournament || tournamentInput.trim();
    if (p) params.set('player', p);
    if (family) params.set('family', family);
    if (year) params.set('year', year);
    if (t) params.set('tournament', t);
    navigate(`/master-games/browse${params.toString() ? `?${params}` : ''}`);
  }, [navigate, playerInput, family, year, tournament, tournamentInput]);

  const fmt = (n) => (n == null ? '—' : n.toLocaleString());
  const roundDown = (n, step) => Math.floor((n || 0) / step) * step;

  return (
    <div className="ui-theme ui-page mgh-page">
      <div className="ui-container">
        {/* No visible title: the board starts at the top. Kept for screen readers. */}
        <h1 className="mgh-sr">{tr("Master Games")}</h1>

        {/* ── Opening study (interactive board + engine + opening explorer).
            The repertoire trainer link sits in the tools row under the board. ── */}
        {studyReady ? (
          <OpeningStudy barExtra={
            <Link to="/repertoire" className="mgh-repertoire" title={tr("Build your opening repertoire")} aria-label={tr("Build your opening repertoire")}>
              <span aria-hidden="true">⭐</span><span className="mgh-repertoire-l">{tr("Repertoire")}</span>
            </Link>
          } />
        ) : <div className="mgh-study-placeholder" aria-hidden="true" />}

        {/* ── Featured players ── */}
        <section className="mgh-section">
          <div className="mgh-section-head">
            <h2 className="mgh-section-title">{tr("Featured players")}</h2>
            <Link to="/master-games/players" className="ui-btn ui-btn-ghost ui-btn-sm mgh-more">{tr("View all ›")}</Link>
          </div>
          <div className="mgh-players">
            {loading && featured.length === 0 && <div className="mgh-muted">{tr("Loading…")}</div>}
            {featured.map(p => (
              <button key={p.name} type="button" className="mgh-player" onClick={() => openPlayer(p.name)}>
                <FeaturedPhoto player={p} />
                <span className="mgh-player-name">
                  {p.title && <span className="mgh-player-title">{p.title} </span>}{displayName(p.name)}
                </span>
                <span className="mgh-player-count">{fmt(p.games)} {tr("games")}</span>
              </button>
            ))}
          </div>
        </section>

        {/* ── Explore games ── */}
        <section className="ui-card mgh-explore">
          <h2 className="mgh-explore-title">{tr("Explore games")}</h2>
          <div className="mgh-filters">
            {/* Player search */}
            <div className="mgh-field">
              <input className="ui-input mgh-in" placeholder={tr("Player…")} value={playerInput}
                aria-label={tr("Player…")}
                onChange={e => setPlayerInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') runSearch(); }} />
              {playerSuggest.length > 0 && (
                <div className="mgh-suggest">
                  {playerSuggest.map(name => (
                    <button key={name} type="button" className="mgh-suggest-item"
                      onClick={() => { setPlayerInput(name); setPlayerSuggest([]); }}>{displayName(name)}</button>
                  ))}
                </div>
              )}
            </div>

            {/* Opening */}
            <select className="ui-select mgh-in" value={family} onChange={e => setFamily(e.target.value)} aria-label={tr("All openings")}>
              <option value="">{tr("All openings")}</option>
              {filters.families.map(f => <option key={f} value={f}>{f}</option>)}
            </select>

            {/* Year */}
            <select className="ui-select mgh-in" value={year} onChange={e => setYear(e.target.value)} aria-label={tr("All years")}>
              <option value="">{tr("All years")}</option>
              {filters.years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>

            {/* Tournament typeahead (thousands of them → searchable, not a giant select) */}
            <div className="mgh-field">
              <input className="ui-input mgh-in" placeholder={tr("Tournament…")} aria-label={tr("Tournament…")}
                value={tournament || tournamentInput}
                onChange={e => { setTournament(''); setTournamentInput(e.target.value); }}
                onKeyDown={e => { if (e.key === 'Enter') runSearch(); }} />
              {tournamentSuggest.length > 0 && !tournament && (
                <div className="mgh-suggest">
                  {tournamentSuggest.map(t => (
                    <button key={t} type="button" className="mgh-suggest-item"
                      onClick={() => { setTournament(t); setTournamentInput(t); setTournamentSuggest([]); }}>{t}</button>
                  ))}
                </div>
              )}
            </div>

            <button type="button" className="ui-btn ui-btn-primary mgh-search" onClick={runSearch}>{tr("🔍 Search")}</button>
          </div>
        </section>

        {/* ── Immortal games ── */}
        {immortal.length > 0 && (
          <section className="mgh-section">
            <div className="mgh-section-head">
              <h2 className="mgh-section-title">{tr("★ Immortal games")}</h2>
              <Link to="/master-games/immortal" className="ui-btn ui-btn-ghost ui-btn-sm mgh-more">
                See all {immortalTotal > immortal.length ? `(${immortalTotal})` : ''} ›
              </Link>
            </div>
            <div className="mgh-immortal-grid">
              {immortal.map(g => (
                <ImmortalCard key={g._id} game={g} onOpen={setOpenGameId} />
              ))}
            </div>
          </section>
        )}

        {/* ── Stats strip ── */}
        {stats && (
          <div className="mgh-stats">
            <Stat tone="accent" value={fmt(stats.players)} label={tr("Top players")} />
            <Stat tone="success" value={`${fmt(roundDown(stats.games, 1000))}+`} label={tr("Games added")} />
            <Stat tone="warning" value={`${fmt(roundDown(stats.tournaments, 100))}+`} label={tr("Tournaments")} />
            <Stat tone="danger" value={stats.yearSpan || 0} label={tr("Years of games")}
              sub={stats.minYear && stats.maxYear ? `${stats.minYear}–${stats.maxYear}` : ''} />
          </div>
        )}

        {openGameId && <GameAnalysisModal gameId={openGameId} onClose={() => setOpenGameId(null)} />}
      </div>
    </div>
  );
}

// Featured photo with graceful fallback: no photoUrl OR a 404'd image → letter
// avatar (never the browser's broken-image icon + alt text).
function FeaturedPhoto({ player }) {
  // 0 = WebP copy, 1 = original image, 2 = both failed → letter avatar.
  const [tries, setTries] = useState(0);
  const src = player.photoUrl && tries < 2 ? photoSrc(player.photoUrl, tries === 1) : '';
  return (
    <span className="mgh-photo">
      {src
        ? <img src={src} alt={displayName(player.name)} className="mgh-photo-img" decoding="async"
               width="150" height="150" onError={() => setTries(t => t + 1)} />
        : <span className="mgh-photo-letter">{displayName(player.name).charAt(0).toUpperCase()}</span>}
    </span>
  );
}

// Display names are stored "Last, First" — show "First Last" for readability.
function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}

function Stat({ value, label, sub, tone }) {
  return (
    <div className="mgh-stat" data-tone={tone}>
      <div className="mgh-stat-value">{value}</div>
      <div className="mgh-stat-label">{label}</div>
      {sub && <div className="mgh-stat-sub">{sub}</div>}
    </div>
  );
}
