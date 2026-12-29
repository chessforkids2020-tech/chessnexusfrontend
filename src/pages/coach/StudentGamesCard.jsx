// The Games section of the coach's student page: everything the student played
// in the last 30 days on ChessNexus, Lichess and Chess.com — won / drew / lost,
// how regularly, by game type, by colour, and the recent games themselves.
//
// The API returns plain rows (GET /api/coach/students/:id/games); every count
// here is made from them, so the site filter needs no second fetch.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { t as tr } from '../../i18n/LanguageContext';
import { DAY, SITE_LABEL, kindLabel, fmtDay, ago, summarizeGames, gameInsights } from './studentGamesSummary';

const RES = { win: ['Won', 'is-win'], draw: ['Draw', 'is-draw'], loss: ['Lost', 'is-loss'] };

function WdlBar({ s, thin }) {
  return (
    <div className={`c3g-wdl${thin ? ' is-thin' : ''}`} role="img"
      aria-label={tr('{w} won, {d} drawn, {l} lost out of {n} games', { w: s.w, d: s.d, l: s.l, n: s.n })}>
      <div className="is-win" style={{ width: `${s.wP}%` }} />
      <div className="is-draw" style={{ width: `${s.dP}%` }} />
      <div className="is-loss" style={{ width: `${s.lP}%` }} />
    </div>
  );
}

export default function StudentGamesCard({ data, loading, studentName }) {
  const [site, setSite] = useState('all');
  const [showAll, setShowAll] = useState(false);

  const sites = data?.sites || {};
  const allRows = useMemo(() => {
    const st = data?.sites || {};
    return [...(st.chessnexus?.rows || []), ...(st.lichess?.rows || []), ...(st.chesscom?.rows || [])];
  }, [data]);
  const rows = useMemo(() => (site === 'all' ? allRows : allRows.filter(r => r.site === site)), [allRows, site]);
  const s = useMemo(() => (data ? summarizeGames(rows, data.since) : null), [rows, data]);
  const insights = useMemo(() => (s ? gameInsights(s).slice(0, 3) : []), [s]);

  const filters = [['all', tr('All')], ['chessnexus', 'ChessNexus']];
  if (sites.lichess) filters.push(['lichess', 'Lichess']);
  if (sites.chesscom) filters.push(['chesscom', 'Chess.com']);

  // Why an external site shows nothing: not linked, wrong username, or down.
  const notes = [];
  for (const k of ['lichess', 'chesscom']) {
    const x = sites[k];
    if (!x || !x.error) continue;
    notes.push(x.error === 'not_found'
      ? tr('{site} user @{u} was not found — check the username in their profile.', { site: SITE_LABEL[k], u: x.username })
      : tr('Could not reach {site} just now, so its games are missing. Reload to try again.', { site: SITE_LABEL[k] }));
  }
  if (sites.lichess?.capped) notes.push(tr('Lichess: only the latest 300 games are counted.'));
  const unlinked = data && !sites.lichess && !sites.chesscom;

  // Bar segments are % of the column, so the chart can be any height.
  const u = s && s.maxDay ? 100 / s.maxDay : 0;
  const recent = s ? s.recent.slice(0, showAll ? 25 : 8) : [];

  return (
    <section className="c3-card c3-s12 c3g c3-hier">
      <div className="c3-head">
        <div className="c3-titles">
          <h2 className="c3-h2">{tr('Games · last 30 days')}</h2>
          <span className="c3-sub">
            {unlinked
              ? tr('ChessNexus games only — {name} has not linked Lichess or Chess.com in their profile', { name: studentName })
              : tr('ChessNexus games plus their linked Lichess and Chess.com accounts')}
          </span>
        </div>
        {filters.length > 2 && (
          <div className="c3-seg" role="group" aria-label={tr('Show games from')}>
            {filters.map(([k, label]) => (
              <button key={k} type="button" className={site === k ? 'on' : ''} onClick={() => setSite(k)}>{label}</button>
            ))}
          </div>
        )}
      </div>

      {loading && !data && <div className="c3-empty">{tr('Loading games…')}</div>}
      {!loading && !data && <div className="c3-empty">{tr('Could not load games.')}</div>}
      {notes.map(n => <div key={n} className="c3g-note">{n}</div>)}

      {s && s.n === 0 && <div className="c3-empty">{tr('No games in the last 30 days.')}</div>}

      {s && s.n > 0 && (<>
        {/* Summary band: the four numbers + won/drew/lost bar as one zone. */}
        <div className="c3-summary">
        <div className="c3g-stats c3-sumstats">
          <div className="c3-stat"><span className="c3-lbl">{tr('Games played')}</span><span className="c3-big">{s.n}</span><span className="c3-sub">{tr('about {n} a week', { n: s.perWeek })}</span></div>
          <div className="c3-stat"><span className="c3-lbl">{tr('Won · Drew · Lost')}</span>
            <span className="c3-big"><span className="c3g-w">{s.w}</span><small> · </small><span className="c3g-d">{s.d}</span><small> · </small><span className="c3g-l">{s.l}</span></span>
            <span className="c3-sub">{tr('score {s}%', { s: s.score })}</span></div>
          <div className="c3-stat"><span className="c3-lbl">{tr('Days played')}</span><span className="c3-big">{s.daysPlayed}<small> / {s.nDays}</small></span><span className="c3-sub">{tr('longest break {d} days', { d: s.gap })}</span></div>
          <div className="c3-stat"><span className="c3-lbl">{tr('Last game')}</span><span className="c3-big c3-big-sm">{ago(s.last.at)}</span>
            <span className="c3-sub">{SITE_LABEL[s.last.site]} {kindLabel(s.last).toLowerCase()} · {tr(RES[s.last.outcome][0]).toLowerCase()}</span></div>
        </div>
        <div className="c3g-wdl-wrap">
          <WdlBar s={s} />
          <div className="c3-legend">
            <span><i className="c3-dot is-win" />{tr('Won')} <b>{s.wP}%</b></span>
            <span><i className="c3-dot is-draw" />{tr('Drew')} <b>{s.dP}%</b></span>
            <span><i className="c3-dot is-loss" />{tr('Lost')} <b>{s.lP}%</b></span>
          </div>
        </div>
        </div>

        <div className="c3-g2 c3-divv">
          <div className="c3-col c3g-perday">
            <div className="c3-head"><span className="c3-h3">{tr('Games per day')}</span><span className="c3-sub">{tr('busiest day')} <b>{s.maxDay}</b> {tr('games')}</span></div>
            <div className="c3g-bars">
              {s.days.map((x, i) => {
                const t = x.w + x.d + x.l;
                return (
                  <div key={i} className="c3g-col" title={`${fmtDay(s.sinceMs + i * DAY)}: ${t ? tr('{t} games ({w}W {d}D {l}L)', { t, w: x.w, d: x.d, l: x.l }) : tr('no games')}`}>
                    <div className="is-win" style={{ height: `${x.w * u}%` }} />
                    <div className="is-draw" style={{ height: `${x.d * u}%` }} />
                    <div className="is-loss" style={{ height: `${x.l * u}%` }} />
                    {!t && <div className="is-none" />}
                  </div>
                );
              })}
            </div>
            <div className="c3-head c3-sub"><span>{fmtDay(s.sinceMs)}</span><span>{tr('Today')}</span></div>
          </div>
          <div className="c3-col">
            <span className="c3-h3">{tr('By game type')}</span>
            <div className="c3g-tc c3g-tc-th"><span>{tr('Type')}</span><span>{tr('Games')}</span><span>{tr('W · D · L')}</span><span>{tr('Score')}</span><span>{tr('Rating')}</span></div>
            {s.types.map(t => (
              <div key={t.key} className="c3g-tc">
                <span><b>{t.label}</b><span className="c3g-site">{t.site}</span></span>
                <span>{t.n}</span>
                <span>{t.w} · {t.d} · {t.l}</span>
                <b>{t.score}%</b>
                <span className={t.change > 0 ? 'c3-up' : t.change < 0 ? 'c3-dn' : 'c3-flat'}>
                  {t.change == null ? '—' : t.change > 0 ? `▲ ${t.change}` : t.change < 0 ? `▼ ${-t.change}` : '±0'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="c3-g2 c3-divv">
          <div className="c3g-colors">
            {[['White', s.white], ['Black', s.black]].map(([name, c]) => (
              <div key={name} className="c3-tile">
                <span className="c3-lbl">{tr('As {c}', { c: tr(name) })}</span>
                <span className="c3-big">{c.n ? `${c.score}%` : '—'}<small> {tr('score')}</small></span>
                <span className="c3-sub">{tr('{n} games', { n: c.n })} · {c.w}W {c.d}D {c.l}L</span>
                {c.n > 0 && <WdlBar s={c} thin />}
              </div>
            ))}
          </div>
          <div className="c3-col">
            <span className="c3-h3">{tr('What stands out')}</span>
            {insights.length === 0 && <span className="c3-sub">{tr('Nothing stands out yet — more games will tell.')}</span>}
            {insights.map(f => (
              <div key={f.title} className={`c3-flag is-${f.tone}`}>
                <span className="c3-flag-ic" aria-hidden="true">{f.tone === 'good' ? '✓' : '!'}</span>
                <div><b>{f.title}</b><span className="c3-sub">{f.text}</span></div>
              </div>
            ))}
          </div>
        </div>

        <div className="c3-divv c3-col">
          <div className="c3-head">
            <span className="c3-h3">{tr('Recent games')}</span>
            {s.recent.length > 8 && (
              <button type="button" className="c3-btn c3-btn-s" onClick={() => setShowAll(v => !v)}>
                {showAll ? tr('Show fewer') : tr('Show more ({n})', { n: Math.min(25, s.recent.length) })}
              </button>
            )}
          </div>
          <div className="c3-tblbox">
            <table className="c3-table c3g-table">
              <thead><tr>
                <th>{tr('Date')}</th><th>{tr('Site')}</th><th>{tr('Type')}</th><th>{tr('Color')}</th>
                <th>{tr('Opponent')}</th><th>{tr('Result')}</th><th>{tr('Moves')}</th><th></th>
              </tr></thead>
              <tbody>
                {recent.map(r => (
                  <tr key={`${r.site}:${r.id}`}>
                    <td>{fmtDay(Date.parse(r.at))}</td>
                    <td>{SITE_LABEL[r.site]}</td>
                    <td>{kindLabel(r)}{r.tc ? <span className="c3-sub"> {r.tc}</span> : null}</td>
                    <td>{r.myColor === 'white' ? tr('White') : tr('Black')}</td>
                    <td>{r.opponent}{r.opponentRating ? <span className="c3-sub"> ({r.opponentRating})</span> : null}</td>
                    <td><span className={`c3-st ${RES[r.outcome][1]}`}>{tr(RES[r.outcome][0])}</span></td>
                    <td>{r.moves || '—'}</td>
                    <td>
                      {r.site === 'chessnexus'
                        ? <Link className="c3-pill" to={r.url}>{tr('Review')}</Link>
                        : <a className="c3-pill" href={r.url} target="_blank" rel="noopener noreferrer">{tr('Open ↗')}</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>)}
    </section>
  );
}
