// ActivityTab.jsx — dashboard "Activity": a day-by-day table of what the player
// did — date, activity, how many right / drawn / wrong, and rating gained or
// lost — under a strip of the player's current ratings. Games are summed per
// speed (arena), vs friends and vs Stockfish; "Show older activity" pages back
// 30 days at a time.

import React, { useEffect, useRef, useState } from 'react';
import api from '../../api';
// Styles: css/user-dashboard.css (ud-feed-*), loaded by the dashboard page.
import { t as tr } from '../../i18n/LanguageContext';

// Arena games are split by speed; friend and Stockfish games get one row each.
const GAME_ROWS = [
  { id: 'bullet', icon: '🚀', label: (k) => `${plural(k, 'bullet game', 'bullet games')}` },
  { id: 'blitz', icon: '⚡', label: (k) => `${plural(k, 'blitz game', 'blitz games')}` },
  { id: 'rapid', icon: '🐇', label: (k) => `${plural(k, 'rapid game', 'rapid games')}` },
  { id: 'classical', icon: '🐢', label: (k) => `${plural(k, 'classical game', 'classical games')}` },
  { id: 'friend', icon: '🤝', label: (k) => tr("{v0} vs friends", { v0: plural(k, 'game', 'games') }) },
  { id: 'stockfish', icon: '🤖', label: (k) => tr("{v0} vs Stockfish", { v0: plural(k, 'game', 'games') }) },
  { id: 'board', icon: '♞', label: (k) => tr("{v0} on my board", { v0: plural(k, 'game', 'games') }) },
];
const RATINGS = [
  { id: 'puzzle', icon: '🧩', label: tr('Puzzle') },
  { id: 'bullet', icon: '🚀', label: tr('Bullet') },
  { id: 'blitz', icon: '⚡', label: tr('Blitz') },
  { id: 'rapid', icon: '🐇', label: tr('Rapid') },
  { id: 'classical', icon: '🐢', label: tr('Classical') },
];

const n = (v) => (v || 0).toLocaleString();
const plural = (k, one, many) => `${n(k)} ${k === 1 ? one : many}`;
const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

// iso is an IST calendar date (YYYY-MM-DD) — compare as dates, not instants.
function formatDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const Num = ({ v, kind, word }) => (
  <span className="ud-n" data-kind={v ? kind : undefined}>
    {n(v)}{word && <span className="ud-n-word"> {word}</span>}
  </span>
);
const Dash = () => <span className="ud-none">—</span>;

function RatingCell({ rating }) {
  if (!rating || (!rating.up && !rating.down)) return <Dash />;
  const c = rating.change;
  return (
    <div className="ud-rc">
      <span className="ud-rc-net" data-dir={c > 0 ? 'up' : c < 0 ? 'down' : undefined}>{signed(c)}</span>
      <span className="ud-rc-split">
        <span className="ud-up">▲ {rating.up}</span>
        <span className="ud-down">▼ {rating.down}</span>
      </span>
    </div>
  );
}

// One day: a <tbody> whose first row carries the date and day for all its rows.
function FeedDay({ day }) {
  const rows = [];
  if (day.puzzles) {
    rows.push({
      key: 'puz', icon: '🧩',
      what: <>Puzzles · {plural(day.puzzles.attempted, 'attempt', 'attempts')}</>,
      right: <Num v={day.puzzles.solved} kind="good" />,
      wrong: <Num v={day.puzzles.attempted - day.puzzles.solved} kind="bad" />,
      rating: <RatingCell rating={day.puzzles.rating} />,
    });
  }
  if (day.races) {
    rows.push({
      key: 'race', icon: '🏁',
      what: <>{plural(day.races.count, 'puzzle race', 'puzzle races')}</>,
      right: <Num v={day.races.solved} kind="good" />,
      wrong: <Num v={day.races.wrong} kind="bad" />,
    });
  }
  GAME_ROWS.forEach(t => {
    const g = day.games?.[t.id];
    if (!g || !g.games) return;
    rows.push({
      key: t.id, icon: t.icon,
      what: t.label(g.games),
      right: <Num v={g.win} kind="good" word="won" />,
      draw: <Num v={g.draw} kind="draw" word="drawn" />,
      wrong: <Num v={g.loss} kind="bad" word="lost" />,
      rating: g.rating ? <RatingCell rating={g.rating} /> : null,
    });
  });
  if (day.studies) {
    rows.push({ key: 'study', icon: '📖', what: <>Studied {plural(day.studies.chapters, 'chapter', 'chapters')}</> });
  }
  if (day.tests) {
    rows.push({
      key: 'test', icon: '📝',
      what: <>{plural(day.tests.count, 'study test', 'study tests')} · {plural(day.tests.positions, 'position', 'positions')}</>,
      right: <Num v={day.tests.correct} kind="good" />,
      wrong: <Num v={day.tests.positions - day.tests.correct} kind="bad" />,
    });
  }
  if (!rows.length) return null;
  const date = formatDay(day.date);
  return (
    <tbody>
      {rows.map((r, i) => (
        <tr key={r.key}>
          {i === 0 && (
            <td className="ud-feed-date" rowSpan={rows.length}>{date}</td>
          )}
          <td>
            <div className="ud-feed-what">
              <span className="ud-feed-ic" aria-hidden="true">{r.icon}</span>
              <div>{r.what}</div>
            </div>
          </td>
          <td className="ud-num">{r.right || <Dash />}</td>
          <td className="ud-num">{r.draw || <Dash />}</td>
          <td className="ud-num">{r.wrong || <Dash />}</td>
          <td className="ud-num">{r.rating || <Dash />}</td>
        </tr>
      ))}
    </tbody>
  );
}

/** Props: who — user id, username or displayName of the profile being viewed. */
export default function ActivityTab({ who }) {
  const [data, setData] = useState(null);      // first page: newest 30 days
  const [feed, setFeed] = useState([]);         // every day loaded so far, newest first
  const [older, setOlder] = useState(null);     // { before, hasOlder, from }
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const whoRef = useRef(who);

  useEffect(() => {
    if (!who) return;
    whoRef.current = who;
    let alive = true;
    setData(null); setFeed([]); setOlder(null); setError('');
    api.get(`/api/user-games/activity/${encodeURIComponent(who)}`)
      .then(({ data: d }) => {
        if (!alive) return;
        setData(d);
        setFeed(d.feed || []);
        setOlder({ before: d.nextBefore, hasOlder: !!d.hasOlder, from: d.from });
      })
      .catch(() => { if (alive) setError(tr('Could not load activity.')); });
    return () => { alive = false; };
  }, [who]);

  const loadOlder = () => {
    if (!older?.before || loadingOlder) return;
    const forWho = who;
    setLoadingOlder(true);
    // A quiet month returns no days — keep stepping back (a few windows at
    // most) so one click always shows something when older activity exists.
    const step = (before, hops) => api
      .get(`/api/user-games/activity/${encodeURIComponent(forWho)}`, { params: { before } })
      .then(({ data: d }) => {
        if (whoRef.current !== forWho) return;
        setFeed(f => [...f, ...(d.feed || [])]);
        setOlder({ before: d.nextBefore, hasOlder: !!d.hasOlder, from: d.from });
        if (!(d.feed || []).length && d.hasOlder && hops < 12) return step(d.nextBefore, hops + 1);
      });
    step(older.before, 1)
      .catch(() => { /* keep what is shown; the button stays to retry */ })
      .finally(() => setLoadingOlder(false));
  };

  if (error) return <div className="ui-alert ui-alert-error">{error}</div>;
  if (!data) return <div className="ui-card ud-state"><span className="ud-spinner" aria-hidden="true" />{tr("Loading activity…")}</div>;

  return (
    <section className="ud-feed">
      {data.ratings && (
        <div className="ud-feed-ratings" aria-label={tr("Current ratings")}>
          {RATINGS.map(r => (
            <div key={r.id} className="ud-feed-rating">
              <span className="ud-feed-rating-label">{r.icon} {r.label}</span>
              <span className="ud-feed-rating-val">{data.ratings[r.id] || 0}</span>
            </div>
          ))}
        </div>
      )}
      {feed.length === 0 ? (
        <div className="ui-card ud-chart-empty">
          {older?.hasOlder ? tr("No activity in the last {v0} days.", { v0: data.feedDays || 30 }) : tr('No activity yet.')}
        </div>
      ) : (
        <div className="ui-card ud-scroll">
          <table className="ud-feed-table">
            <thead>
              <tr>
                <th>{tr("Date")}</th>
                <th>{tr("Activity")}</th>
                <th className="ud-num"><span className="ud-h-long">{tr("✓ Correct / Won")}</span><span className="ud-h-short">✓</span></th>
                <th className="ud-num"><span className="ud-h-long">{tr("½ Draw")}</span><span className="ud-h-short">½</span></th>
                <th className="ud-num"><span className="ud-h-long">{tr("✗ Wrong / Lost")}</span><span className="ud-h-short">✗</span></th>
                <th className="ud-num">{tr("Rating")}</th>
              </tr>
            </thead>
            {feed.map(d => <FeedDay key={d.date} day={d} />)}
          </table>
        </div>
      )}
      {older?.hasOlder && (
        <button type="button" className="ui-btn ui-btn-secondary ud-more" onClick={loadOlder} disabled={loadingOlder}>
          {loadingOlder ? tr('Loading…') : tr('Show older activity')}
        </button>
      )}
    </section>
  );
}
