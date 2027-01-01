// AllGamesTab.jsx — dashboard "All Games": arena, friend and vs-Stockfish games
// in one list (Lichess-style), filterable. Clicking a game opens the
// single-game analysis page.

import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import Chessboard from '../Chessboard';
// Styles: css/user-dashboard.css (ud-g-*), loaded by the dashboard page.
import { t as tr } from '../../i18n/LanguageContext';

const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PAGE_SIZE = 24;
// Board size per card (small on phones, larger from 900px up).
const BOARD_MOBILE = 112;
const BOARD_DESKTOP = 176;
const DESKTOP_MQ = '(min-width: 900px)';

function useIsDesktop() {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_MQ);
    const onChange = () => setOn(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return on;
}

const TYPES = [
  { id: 'all', label: 'All' },
  { id: 'arena', label: tr('Arena') },
  { id: 'friend', label: tr('Friends') },
  { id: 'stockfish', label: tr('Stockfish') },
  { id: 'board', label: tr('On my board') },
];
const RESULTS = [
  { id: '', label: tr('Any result') },
  { id: 'win', label: tr('Wins') },
  { id: 'loss', label: tr('Losses') },
  { id: 'draw', label: tr('Draws') },
];
const COLORS = [
  { id: '', label: tr('Both colours') },
  { id: 'white', label: tr('White') },
  { id: 'black', label: tr('Black') },
];
const STAT_ROWS = [
  { id: 'arena', label: tr('🏟 Arena') },
  { id: 'friend', label: tr('🤝 vs Friends') },
  { id: 'stockfish', label: tr('🤖 vs Stockfish') },
  { id: 'board', label: tr('♞ On my board') },
];
const TYPE_BADGE ={ arena: tr('🏟 Arena'), friend: tr('🤝 Friend'), stockfish: tr('🤖 Stockfish'), board: tr('♞ On my board') };
const OUTCOME = { win: tr('Won'), loss: tr('Lost'), draw: tr('Draw') };
const SPEED = { bullet: tr('Bullet'), blitz: tr('Blitz'), rapid: tr('Rapid'), classical: tr('Classical'), friendly: tr('Friendly') };

// "Italian Game: Two Knights Defense, Knight Attack, Normal Variation" →
// "Italian Game: Two Knights Defense". The full name stays in the tooltip.
const shortOpening = (name) => name.split(',')[0].trim();
const tcText = (tc) => (!tc || tc.minutes == null ? tr('Unlimited') : `${tc.minutes}+${tc.increment || 0}`);
const scoreText = (r) => (r === 'white_won' ? '1-0' : r === 'black_won' ? '0-1' : r === 'draw' ? '½-½' : '*');

function ago(d) {
  if (!d) return '';
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 3600) return tr("{v0} min ago", { v0: Math.max(1, Math.round(s / 60)) });
  if (s < 86400) return tr("{v0} h ago", { v0: Math.round(s / 3600) });
  if (s < 86400 * 30) return tr("{v0} d ago", { v0: Math.round(s / 86400) });
  return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Props: who — user id, username or displayName of the profile being viewed. */
export default function AllGamesTab({ who }) {
  const [type, setType] = useState('all');
  const [result, setResult] = useState('');
  const [color, setColor] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');                 // debounced search
  const [games, setGames] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState(null);       // W/D/L per type, last 6 months
  const [exporting, setExporting] = useState(false);
  const reqRef = useRef(0);
  const boardWidth = useIsDesktop() ? BOARD_DESKTOP : BOARD_MOBILE;

  useEffect(() => {
    if (!who) return;
    let alive = true;
    setStats(null);
    api.get(`/api/user-games/stats/${encodeURIComponent(who)}`)
      .then(({ data }) => { if (alive) setStats(data); })
      .catch(() => { /* the table is optional — the list still works */ });
    return () => { alive = false; };
  }, [who]);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filterParams = () => {
    const params = { type };
    if (result) params.result = result;
    if (color) params.color = color;
    if (q) params.q = q;
    return params;
  };

  const exportPgn = () => {
    if (!who || exporting) return;
    setExporting(true);
    api.get(`/api/user-games/export/${encodeURIComponent(who)}`, { params: filterParams(), responseType: 'blob' })
      .then(({ data }) => {
        // Named here: the API is cross-origin, so Content-Disposition is not readable.
        const url = URL.createObjectURL(data);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chessnexus_games_${new Date().toISOString().slice(0, 10)}.pgn`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })
      .catch(() => setError(tr('Could not export games.')))
      .finally(() => setExporting(false));
  };

  const load = (nextPage) => {
    if (!who) return;
    const req = ++reqRef.current;
    setLoading(true);
    setError('');
    const params = { ...filterParams(), page: nextPage, limit: PAGE_SIZE };
    api.get(`/api/user-games/list/${encodeURIComponent(who)}`, { params })
      .then(({ data }) => {
        if (req !== reqRef.current) return;
        setGames(prev => (nextPage === 1 ? data.games : [...prev, ...data.games]));
        setPage(nextPage);
        setHasMore(!!data.hasMore);
        setTotal(data.total || 0);
        setCounts(data.counts || null);
      })
      .catch(() => { if (req === reqRef.current) setError(tr('Could not load games.')); })
      .finally(() => { if (req === reqRef.current) setLoading(false); });
  };

  // Any filter change starts again from page 1.
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  useEffect(() => { load(1); }, [who, type, result, color, q]);

  const countFor = (id) => {
    if (!counts) return null;
    if (id === 'all') return (counts.arena || 0) + (counts.friend || 0) + (counts.stockfish || 0) + (counts.board || 0);
    return counts[id] || 0;
  };

  return (
    <section className="ud-g">
      {stats && (
        <div className="ud-g-summary" aria-label={tr("Games, last {v0} months", { v0: stats.months || 6 })}>
          {STAT_ROWS.map(t => {
            const g = stats[t.id] || {};
            const n = g.games || 0;
            const pct = (v) => (n ? `${((v || 0) / n) * 100}%` : '0%');
            return (
              <div key={t.id} className="ud-g-sum">
                <div className="ud-g-sum-head">
                  <span className="ud-g-sum-label">{t.label}</span>
                  <span className="ud-g-sum-n">{n}<span className="ud-g-sum-unit"> {n === 1 ? 'game' : 'games'}</span></span>
                </div>
                {/* Segment widths are data, passed as a CSS variable (--w) */}
                <div className="ud-g-bar" aria-hidden="true">
                  <span data-r="w" style={{ '--w': pct(g.win) }} />
                  <span data-r="d" style={{ '--w': pct(g.draw) }} />
                  <span data-r="l" style={{ '--w': pct(g.loss) }} />
                </div>
                <div className="ud-g-wdl">
                  <span data-r="w">{g.win || 0}W</span>
                  <span data-r="d">{g.draw || 0}D</span>
                  <span data-r="l">{g.loss || 0}L</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="ud-g-filters">
        <div className="ud-g-chips" role="group" aria-label={tr("Game type")}>
          {TYPES.map(t => (
            <button key={t.id} type="button" className="ud-g-chip" aria-pressed={type === t.id} onClick={() => setType(t.id)}>
              {t.label}
              {countFor(t.id) != null && <span className="ud-g-chip-count">{countFor(t.id)}</span>}
            </button>
          ))}
        </div>
        <div className="ud-g-row-tools">
          <select className="ui-select" value={result} onChange={e => setResult(e.target.value)} aria-label={tr("Result")}>
            {RESULTS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <select className="ui-select" value={color} onChange={e => setColor(e.target.value)} aria-label={tr("Colour")}>
            {COLORS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <input
            className="ui-input ud-g-search"
            type="search"
            placeholder={tr("Search opponent…")}
            aria-label={tr("Search opponent…")}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button
            type="button"
            className="ui-btn ui-btn-secondary"
            onClick={exportPgn}
            disabled={exporting || total === 0}
            title={tr("Download the games shown below (current filters) as a PGN file")}
          >
            {exporting ? tr('Exporting…') : tr('⬇ Export PGN')}
          </button>
        </div>
      </div>

      {error && <div className="ui-alert ui-alert-error">{error}</div>}
      {!error && !loading && games.length === 0 && (
        <div className="ui-card ud-state">
          <div className="ud-state-icon" aria-hidden="true">♞</div>
          {type === 'all' && !result && !color && !q
            ? 'No games in the last 6 months. Play an arena, a friend or Stockfish and your games will appear here.'
            : 'No games match these filters.'}
        </div>
      )}

      {games.length > 0 && (
        <>
          <p className="ud-g-total">{total} {tr("game")}{total === 1 ? '' : 's'} {tr("in the last 6 months")}</p>
          <div className="ud-g-list">
            {games.map(g => (
              <Link key={`${g.type}:${g.id}`} to={`/game/${g.type}/${g.id}?pov=${g.myColor}`} className="ud-g-game" data-outcome={g.outcome}>
                <div className="ud-board">
                  <Chessboard
                    position={g.fen || DEFAULT_FEN}
                    boardWidth={boardWidth}
                    draggable={false}
                    resizable={false}
                    orientation={g.myColor || 'white'}
                  />
                </div>
                <div className="ud-g-info">
                  <div className="ud-g-top">
                    <span className="ud-g-type">{TYPE_BADGE[g.type]}</span>
                    <span>
                      {tcText(g.timeControl)}
                      {g.speed && <> · {SPEED[g.speed]}</>}
                      {g.rated ? tr(' · Rated') : ''}{g.chess960 ? ' · 960' : ''}
                    </span>
                    <span className="ud-g-when">{ago(g.finishedAt)}</span>
                  </div>
                  <div className="ud-g-players">
                    <span className="ud-g-p">
                      <span className="ud-g-dot" data-color="white" />
                      <span className="ud-g-pname">{g.white}</span>
                      {g.whiteRating != null && <span className="ud-g-prating">({g.whiteRating})</span>}
                    </span>
                    <span className="ud-g-vs">{tr("vs")}</span>
                    <span className="ud-g-p">
                      <span className="ud-g-dot" data-color="black" />
                      <span className="ud-g-pname">{g.black}</span>
                      {g.blackRating != null && <span className="ud-g-prating">({g.blackRating})</span>}
                    </span>
                  </div>
                  <div className="ud-g-opening">
                    {g.myColor && (
                      <span className="ud-g-side">{tr("as")} {g.myColor === 'white' ? 'White' : 'Black'}</span>
                    )}
                    {g.opening && (
                      <span className="ud-g-open" title={`${g.opening.eco} · ${g.opening.name}`}>
                        <span className="ud-g-eco">{g.opening.eco}</span>{shortOpening(g.opening.name)}
                      </span>
                    )}
                  </div>
                  {g.tournamentName && <div className="ud-g-sub">{g.tournamentName}</div>}
                  <div className="ud-g-bottom">
                    <span className="ud-g-outcome" data-outcome={g.outcome}>{OUTCOME[g.outcome]}</span>
                    <span className="ud-g-score">{scoreText(g.result)}</span>
                    {g.resultReason && <span className="ud-g-reason">{g.resultReason}</span>}
                    {g.ratingChange != null && g.ratingChange !== 0 && (
                      <span className="ud-g-rc" data-dir={g.ratingChange > 0 ? 'up' : 'down'}>
                        {g.ratingChange > 0 ? `+${g.ratingChange}` : g.ratingChange}
                      </span>
                    )}
                    <span className="ud-g-plies">{Math.ceil((g.plies || 0) / 2)} {tr("moves")}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {loading && <div className="ud-state"><span className="ud-spinner" aria-hidden="true" />{tr("Loading…")}</div>}
      {!loading && hasMore && (
        <button type="button" className="ui-btn ui-btn-secondary ud-more" onClick={() => load(page + 1)}>{tr("Load more")}</button>
      )}
    </section>
  );
}
