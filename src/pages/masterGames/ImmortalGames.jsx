import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import ImmortalCard from '../../components/masterGames/ImmortalCard';
import GameAnalysisModal from '../../components/masterGames/GameAnalysisModal';
import { t as tr } from '../../i18n/LanguageContext';
import { peekGet, cachedGet } from '../../services/mastersCache';
import '../../css/master-games.css';

// ── Immortal Games page ───────────────────────────────────────────────────────
// The curated "immortal" collection as a grid of board-thumbnail cards, with
// filters (player / year / opening) scoped to the immortal set. Click a card →
// the analysis popup. Public page — no login required.
// Styles: css/master-games.css (mgb- page shell shared with browse, mgi- here).

export default function ImmortalGames() {
  const [games, setGames] = useState([]);
  const [total, setTotal] = useState(0);
  const [filterOpts, setFilterOpts] = useState({ years: [], families: [], openings: [] });
  const [loading, setLoading] = useState(true);
  const [openGameId, setOpenGameId] = useState(null);

  // The player box is debounced so typing doesn't send a request per key.
  const [playerInput, setPlayerInput] = useState('');
  const [player, setPlayer] = useState('');
  const [year, setYear] = useState('');
  const [opening, setOpening] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setPlayer(playerInput.trim()), 300);
    return () => clearTimeout(id);
  }, [playerInput]);

  useEffect(() => {
    let alive = true;
    const params = {};
    if (player) params.player = player;
    if (year) params.year = year;
    if (opening) params.opening = opening;
    // Saved results (services/mastersCache) show at once; otherwise a spinner.
    setLoading(!peekGet('/api/master-games/immortal', params));
    cachedGet('/api/master-games/immortal', params)
      .then(data => {
        if (!alive) return;
        setGames(data.games || []);
        setTotal(data.total || 0);
        if (data.filters) setFilterOpts(data.filters);
      })
      .catch(() => { if (alive) { setGames([]); setTotal(0); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [player, year, opening]);

  const hasFilter = playerInput.trim() || year || opening;
  const clearAll = () => { setPlayerInput(''); setPlayer(''); setYear(''); setOpening(''); };

  return (
    <div className="ui-theme ui-page mgh-page mgb-page">
      <div className="ui-container">
        <header className="mgb-head">
          <Link to="/master-games" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon mgb-back"
            aria-label={tr("Master Games")} title={tr("Master Games")}>←</Link>
          <h1 className="ui-page-title mgb-title"><span className="mgi-star" aria-hidden="true">★</span> {tr("Immortal Games")}</h1>
          <span className="mgb-count mgi-count" aria-live="polite">
            {loading ? <><span className="ui-spinner" /> {tr("Loading…")}</> : tr("{v0} game{v1}", { v0: total.toLocaleString(), v1: total === 1 ? '' : 's' })}
          </span>
        </header>

        {/* ── Filters ── */}
        <section className="ui-card mgb-filters" aria-label={tr("Filters")}>
          <input className="ui-input mgh-in" placeholder={tr("Player…")} aria-label={tr("Player…")}
            value={playerInput} onChange={e => setPlayerInput(e.target.value)} />
          <select className="ui-select mgh-in" value={year} onChange={e => setYear(e.target.value)} aria-label={tr("All years")}>
            <option value="">{tr("All years")}</option>
            {filterOpts.years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <select className="ui-select mgh-in mgi-opening" value={opening} onChange={e => setOpening(e.target.value)} aria-label={tr("All openings")}>
            <option value="">{tr("All openings")}</option>
            {filterOpts.openings.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          {hasFilter && (
            <button type="button" className="ui-btn ui-btn-ghost mgb-clear" onClick={clearAll}>✕ {tr("Clear")}</button>
          )}
        </section>

        {/* ── Cards ── */}
        {games.length > 0 && (
          <div className="mgi-grid">
            {games.map(g => <ImmortalCard key={g._id} game={g} onOpen={setOpenGameId} />)}
          </div>
        )}
        {!loading && games.length === 0 && (
          <div className="ui-card ui-empty">
            <div className="ui-empty-icon" aria-hidden="true">★</div>
            <div className="ui-empty-title">
              {hasFilter ? tr("No immortal games match these filters.") : tr("No immortal games yet.")}
            </div>
            {hasFilter && (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={clearAll}>{tr("Clear")}</button>
            )}
          </div>
        )}

        {openGameId && <GameAnalysisModal gameId={openGameId} onClose={() => setOpenGameId(null)} />}
      </div>
    </div>
  );
}
