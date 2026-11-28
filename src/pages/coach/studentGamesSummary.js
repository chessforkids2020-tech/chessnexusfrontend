// Counting helpers for the Games section of the coach's student page — shared
// by StudentGamesCard and the page's "Before your next class" brief.
import { t as tr } from '../../i18n/LanguageContext';

export const DAY = 86400000;
export const SITE_LABEL = { chessnexus: 'ChessNexus', lichess: 'Lichess', chesscom: 'Chess.com' };
const NEXUS_KIND = { arena: 'Arena', friend: 'vs friends', stockfish: 'vs Stockfish', board: 'Smart board' };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
export const kindLabel = (r) => (r.site === 'chessnexus' ? tr(NEXUS_KIND[r.kind] || cap(r.kind)) : tr(cap(r.kind === 'correspondence' ? 'daily' : r.kind)));
const pct = (a, n) => (n ? Math.round((a / n) * 100) : 0);
const scoreOf = (w, d, n) => (n ? Math.round(((w + d / 2) / n) * 100) : 0);
export const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function ago(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return m <= 1 ? tr('just now') : tr('{m} min ago', { m });
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? tr('1 hour ago') : tr('{h} hours ago', { h });
  const d = Math.round(h / 24);
  return d === 1 ? tr('yesterday') : d < 7 ? tr('{d} days ago', { d }) : fmtDay(Date.parse(iso));
}

const wdlOf = (rows) => {
  const o = { n: rows.length, w: 0, d: 0, l: 0 };
  for (const r of rows) o[r.outcome === 'win' ? 'w' : r.outcome === 'draw' ? 'd' : 'l']++;
  o.score = scoreOf(o.w, o.d, o.n);
  o.wP = pct(o.w, o.n); o.dP = pct(o.d, o.n); o.lP = o.n ? 100 - o.wP - o.dP : 0;
  return o;
};

// Rating change for one game type across the window. Lichess and arena games
// carry a per-game change; Chess.com only the rating after each game, so there
// it is last minus first (the first game's own change is not known).
function ratingChange(rows) {
  const rated = rows.filter(r => r.rated);
  if (!rated.length) return null;
  if (rated.some(r => r.ratingChange != null)) return rated.reduce((s, r) => s + (r.ratingChange || 0), 0);
  const withR = rated.filter(r => r.rating != null).sort((a, b) => (a.at < b.at ? -1 : 1));
  return withR.length >= 2 ? withR[withR.length - 1].rating - withR[0].rating : null;
}

/** Summary of a set of game rows over the window — shared with the page's brief. */
export function summarizeGames(rows, sinceIso) {
  const sinceMs = Date.parse(sinceIso);
  const nDays = Math.max(1, Math.ceil((Date.now() - sinceMs) / DAY));
  const all = wdlOf(rows);
  const days = Array.from({ length: nDays }, () => ({ w: 0, d: 0, l: 0 }));
  for (const r of rows) {
    const i = Math.floor((Date.parse(r.at) - sinceMs) / DAY);
    if (i >= 0 && i < nDays) days[i][r.outcome === 'win' ? 'w' : r.outcome === 'draw' ? 'd' : 'l']++;
  }
  const totals = days.map(x => x.w + x.d + x.l);
  let gap = 0, run = 0;
  totals.forEach(t => { run = t ? 0 : run + 1; gap = Math.max(gap, run); });

  // The type table is competitive play only: casual games with friends, against
  // Stockfish or on the smart board say little about a student's level, so they
  // count in the totals above but get no row of their own (coach's call).
  const CASUAL = new Set(['friend', 'stockfish', 'board']);
  const groups = new Map();
  for (const r of rows) {
    if (r.site === 'chessnexus' && CASUAL.has(r.kind)) continue;
    const key = `${r.site}:${r.kind}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const types = [...groups.entries()].map(([key, list]) => ({
    key, site: SITE_LABEL[list[0].site], label: kindLabel(list[0]), ...wdlOf(list), change: ratingChange(list),
  })).sort((a, b) => b.n - a.n);

  const sorted = [...rows].sort((a, b) => (a.at < b.at ? 1 : -1));
  return {
    ...all, nDays, sinceMs, days, gap,
    perWeek: Math.round((all.n / nDays) * 7),
    daysPlayed: totals.filter(Boolean).length,
    maxDay: Math.max(0, ...totals),
    types,
    white: wdlOf(rows.filter(r => r.myColor === 'white')),
    black: wdlOf(rows.filter(r => r.myColor === 'black')),
    last: sorted[0] || null,
    recent: sorted,
  };
}

/** The few things worth a coach's attention, most important first. */
export function gameInsights(s) {
  const out = [];
  if (!s || s.n === 0) return out;
  const daysSince = s.last ? Math.floor((Date.now() - Date.parse(s.last.at)) / DAY) : null;
  if (daysSince != null && daysSince >= 7) {
    out.push({ tone: 'watch', title: tr('No games in {d} days', { d: daysSince }), text: tr('Last game {when}', { when: fmtDay(Date.parse(s.last.at)) }) });
  }
  if (s.white.n >= 5 && s.black.n >= 5 && Math.abs(s.white.score - s.black.score) >= 15) {
    const weak = s.white.score < s.black.score ? 'white' : 'black';
    const W = s[weak], O = s[weak === 'white' ? 'black' : 'white'];
    out.push({
      tone: 'watch',
      title: weak === 'black' ? tr('Struggling with Black') : tr('Struggling with White'),
      text: tr('Scores {a}% as {weak} vs {b}% as {other} · {w} won, {l} lost', {
        a: W.score, b: O.score, w: W.w, l: W.l,
        weak: weak === 'black' ? tr('Black') : tr('White'), other: weak === 'black' ? tr('White') : tr('Black'),
      }),
    });
  }
  const bad = s.types.filter(t => t.n >= 5 && t.score <= 35).sort((a, b) => a.score - b.score)[0];
  if (bad) {
    out.push({ tone: 'watch', title: tr('{type} is going badly', { type: `${bad.site} ${bad.label}` }),
      text: tr('Lost {l} of {n}{chg}', { l: bad.l, n: bad.n, chg: bad.change != null && bad.change < 0 ? ` · ${tr('rating')} ▼ ${-bad.change}` : '' }) });
  }
  const good = s.types.filter(t => t.n >= 5 && t.score >= 65).sort((a, b) => b.score - a.score)[0];
  if (good) {
    out.push({ tone: 'good', title: tr('Doing well in {type}', { type: `${good.site} ${good.label}` }),
      text: tr('Won {w} of {n} · score {s}%', { w: good.w, n: good.n, s: good.score }) });
  }
  if (s.daysPlayed >= Math.round(s.nDays * 0.4)) {
    out.push({ tone: 'good', title: tr('Plays regularly'), text: tr('{d} of {n} days · about {w} games a week', { d: s.daysPlayed, n: s.nDays, w: s.perWeek }) });
  }
  return out;
}

