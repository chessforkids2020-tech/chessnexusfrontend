import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../api';
import GameAnalysisModal from '../../components/masterGames/GameAnalysisModal';
import MasterGamesTable from '../../components/masterGames/MasterGamesTable';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/master-games.css';
import { peekFilters, loadFilters, peekGet, cachedGet } from '../../services/mastersCache';

// ── Master Games — browse / search results ────────────────────────────────────
// Reached from the home page's "Explore games" Search. Reads the initial filter
// set from the URL query (?player=&family=&year=&tournament=), shows a filtered,
// paginated games table, and lets the user refine the filters in place.
// Public page — no login required.

// The games request for a filter set. Results are kept (services/mastersCache)
// so going back, paging back, or re-running a search shows them instantly;
// the unfiltered first page is also saved on the device (it is the slowest).
const gamesParams = ({ page, family, opening, tournament, year, player }) => {
  const params = { page, limit: 25 };
  if (family) params.family = family;
  if (opening) params.opening = opening;
  if (tournament) params.tournament = tournament;
  if (year) params.year = year;
  if (player) params.player = player;
  return params;
};
const isFirstUnfiltered = (params) => Object.keys(params).length === 2 && params.page === 1;

export default function MasterGamesBrowse() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Filter state seeded from the URL.
  const [filters, setFilters] = useState(() => peekFilters() || { families: [], years: [], tournaments: [] });
  const [family, setFamily] = useState(searchParams.get('family') || '');
  const [opening, setOpening] = useState(searchParams.get('opening') || '');
  const [variations, setVariations] = useState([]);
  const [year, setYear] = useState(searchParams.get('year') || '');
  const [player, setPlayer] = useState(searchParams.get('player') || '');
  const [playerInput, setPlayerInput] = useState(searchParams.get('player') || '');
  const [playerSuggest, setPlayerSuggest] = useState([]);
  const [tournament, setTournament] = useState(searchParams.get('tournament') || '');
  const [tournamentInput, setTournamentInput] = useState(searchParams.get('tournament') || '');
  const [tournamentSuggest, setTournamentSuggest] = useState([]);

  // Seeded from saved results for the URL's filters, so a known search paints
  // its table on the first frame.
  const [initial] = useState(() => peekGet('/api/master-games', gamesParams({
    page: 1, family, opening, tournament, year, player,
  })));
  const [games, setGames] = useState(initial?.games || []);
  const [total, setTotal] = useState(initial?.total || 0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(initial?.totalPages || 1);
  const [loading, setLoading] = useState(!initial);
  const [openGameId, setOpenGameId] = useState(null);

  const suggestTimer = useRef(null);

  // Filter option lists.
  useEffect(() => {
    loadFilters().then(f => { if (f) setFilters(f); }).catch(() => {});
  }, []);

  // Variations when a family is chosen.
  useEffect(() => {
    if (!family) { setVariations([]); return; }
    cachedGet('/api/master-games/variations', { family })
      .then(data => setVariations(data?.variations || []))
      .catch(() => setVariations([]));
  }, [family]);

  // Load games whenever a committed filter or page changes.
  const loadGames = useCallback(() => {
    const params = gamesParams({ page, family, opening, tournament, year, player });
    const show = (data) => {
      setGames(data?.games || []);
      setTotal(data?.total || 0);
      setTotalPages(data?.totalPages || 1);
    };
    const saved = peekGet('/api/master-games', params);
    if (saved) show(saved);
    setLoading(!saved);
    cachedGet('/api/master-games', params, { persist: isFirstUnfiltered(params) })
      .then(show)
      .catch(() => { setGames([]); setTotal(0); setTotalPages(1); })
      .finally(() => setLoading(false));
  }, [page, family, opening, tournament, year, player]);

  useEffect(() => { loadGames(); }, [loadGames]);
  useEffect(() => { setPage(1); }, [family, opening, tournament, year, player]);

  // Keep the URL in sync with committed filters (shareable + back button).
  useEffect(() => {
    const next = {};
    if (player) next.player = player;
    if (family) next.family = family;
    if (opening) next.opening = opening;
    if (year) next.year = year;
    if (tournament) next.tournament = tournament;
    setSearchParams(next, { replace: true });
  }, [player, family, opening, year, tournament, setSearchParams]);

  // Player autocomplete.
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

  // Tournament typeahead (local filter over the loaded list — thousands of them).
  useEffect(() => {
    const q = tournamentInput.trim().toLowerCase();
    if (q.length < 2 || tournament) { setTournamentSuggest([]); return; }
    setTournamentSuggest((filters.tournaments || []).filter(t => t.toLowerCase().includes(q)).slice(0, 12));
  }, [tournamentInput, tournament, filters.tournaments]);

  const commitPlayer = (name) => { setPlayer(name); setPlayerInput(name); setPlayerSuggest([]); };
  const commitTournament = (t) => { setTournament(t); setTournamentInput(t); setTournamentSuggest([]); };

  const clearAll = () => {
    setFamily(''); setOpening(''); setYear('');
    setPlayer(''); setPlayerInput(''); setPlayerSuggest([]);
    setTournament(''); setTournamentInput(''); setTournamentSuggest([]);
  };

  const hasAnyFilter = family || opening || year || player || tournament;

  return (
    <div className="ui-theme ui-page mgh-page mgb-page">
      <div className="ui-container">
        <header className="mgb-head">
          <Link to="/master-games" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon mgb-back"
            aria-label={tr("Master Games")} title={tr("Master Games")}>←</Link>
          <h1 className="ui-page-title mgb-title">{tr("Browse games")}</h1>
          <span className="mgb-count" aria-live="polite">
            {loading ? <><span className="ui-spinner" /> {tr("Loading…")}</> : tr("{v0} game{v1}", { v0: total.toLocaleString(), v1: total === 1 ? '' : 's' })}
          </span>
        </header>

        {/* ── Filters ── */}
        <section className="ui-card mgb-filters" aria-label={tr("Filters")}>
          <div className="mgh-field">
            <input className="ui-input mgh-in" placeholder={tr("Player…")} aria-label={tr("Player…")} value={playerInput}
              onChange={e => setPlayerInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') commitPlayer(playerInput.trim()); }} />
            {playerSuggest.length > 0 && (
              <div className="mgh-suggest">
                {playerSuggest.map(name => (
                  <button key={name} type="button" className="mgh-suggest-item" onClick={() => commitPlayer(name)}>{displayName(name)}</button>
                ))}
              </div>
            )}
          </div>

          <select className="ui-select mgh-in" value={family} aria-label={tr("All openings")}
            onChange={e => { setFamily(e.target.value); setOpening(''); }}>
            <option value="">{tr("All openings")}</option>
            {filters.families.map(f => <option key={f} value={f}>{f}</option>)}
          </select>

          {family && (
            <select className="ui-select mgh-in" value={opening} onChange={e => setOpening(e.target.value)}
              disabled={!variations.length} aria-label={tr("variations")}>
              <option value="">{tr("All")} {family} {tr("variations")}</option>
              {variations.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}

          <select className="ui-select mgh-in" value={year} onChange={e => setYear(e.target.value)} aria-label={tr("All years")}>
            <option value="">{tr("All years")}</option>
            {filters.years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>

          <div className="mgh-field">
            <input className="ui-input mgh-in" placeholder={tr("Tournament…")} aria-label={tr("Tournament…")} value={tournament || tournamentInput}
              onChange={e => { setTournament(''); setTournamentInput(e.target.value); }}
              onKeyDown={e => { if (e.key === 'Enter' && tournamentInput.trim()) commitTournament(tournamentInput.trim()); }} />
            {tournamentSuggest.length > 0 && (
              <div className="mgh-suggest">
                {tournamentSuggest.map(t => (
                  <button key={t} type="button" className="mgh-suggest-item" onClick={() => commitTournament(t)}>{t}</button>
                ))}
              </div>
            )}
          </div>

          {hasAnyFilter && (
            <button type="button" className="ui-btn ui-btn-ghost mgb-clear" onClick={clearAll}>✕ {tr("Clear")}</button>
          )}
        </section>

        {/* ── Games: a table on desktop, one card per game on phones ── */}
        <MasterGamesTable games={games} loading={loading} onOpen={setOpenGameId} empty={
          <div className="ui-empty mgb-empty">
            <span className="ui-empty-icon" aria-hidden="true">♟</span>
            <p className="ui-empty-title">{tr("No games found.")}</p>
            {hasAnyFilter && <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={clearAll}>{tr("Clear")}</button>}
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

function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}
