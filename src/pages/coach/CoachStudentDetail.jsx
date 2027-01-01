import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import GameReplay from '../../components/GameReplay';
import { viewOpenings, viewComparison } from '../../lib/streakReportView';
import UserAvatar from '../../components/UserAvatar';
import ArenaGameReplayModal from '../../components/ArenaGameReplayModal';
import InfoTip from '../../components/InfoTip';
// Reuse the SAME detailed report cards the student's "Analyze My Games" page
// renders, so the coach sees an identical deep report (no drift).
import {
  PhaseCard, PeerComparisonCard, EndgameStats, GameBreakdownTable, TrendCharts
} from '../GameAnalysis';
import '../GameAnalysis.css';
import './CoachDashboard.css';
import './CoachOnboarding.css';
import './CoachStudentDetail.css';
import './CoachStudentDetail3.css';
import StudentGamesCard from './StudentGamesCard';
import { summarizeGames, gameInsights } from './studentGamesSummary';
import { t as tr } from '../../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

function fmt(n) { return n != null ? Number(n).toLocaleString() : '—'; }
// Chess ratings are plain numbers — never thousands-separated (1200, not 1,200).
function fmtRating(n) { return n != null ? String(Math.round(Number(n))) : '—'; }
// "3 hours ago" / "yesterday" / "Nov 12" for a past moment.
function relTime(d) {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 60) return m <= 1 ? tr('just now') : tr('{m} min ago', { m });
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? tr('1 hour ago') : tr('{h} hours ago', { h });
  const days = Math.round(h / 24);
  return days === 1 ? tr('yesterday') : days < 7 ? tr('{d} days ago', { d: days }) : fmtDate(d);
}
function fmtDate(d) { return d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'; }

// Race topic SLUG -> readable title.
//
// The stored value is a slug ('racer-tactics'), not a title. Showing it raw in a
// coach-facing table is the kind of thing that makes an app look unfinished, so
// map it — and fall back to the race's own NAME when the coach or admin gave it
// one, since that is more specific than the topic it was built from.
// Race topic id -> the title the topic is published under, copied from
// backend/seed-race-topics.js (the same rows the Topic collection is seeded
// from, and the same titles the student saw when they picked the race).
// These are NOT derivable from the id: no amount of tidying turns
// 'forkpinskewer' into 'Fork, Pin & Skewer' or 'mate123' into 'Mate in 1, 2, 3'.
const RACE_TOPIC_TITLES = {
  opening:       'Opening',
  middlegame:    'Middlegame',
  endgame:       'Endgame',
  pawnendgame:   'Pawn Endgame & Advanced Pawn',
  mate123:       'Mate in 1, 2, 3',
  forkpinskewer: 'Fork, Pin & Skewer',
  discovered:    'Discovered Attack, Double Check & Capture the Defender',
  checkmate:     'Checkmate',
  attraction:    'Attraction, Clearance & Deflection',
  hanging:       'Hanging Piece, Sacrifice & Trapped Piece',
  xray:          'X-Ray, Queen/Rook Endgame & Zugzwang',
  mixed:         'Mixed',
};
// One platform's rating curve, one line per time control.
//
// Colours follow Lichess's own convention, so a coach who already reads those
// graphs does not have to learn a second colour language.
const TC_COLOURS = {
  bullet:    '#f472b6',
  blitz:     '#fbbf24',
  rapid:     '#34d399',
  classical: '#60a5fa',
};
const TC_ORDER = ['bullet', 'blitz', 'rapid', 'classical'];

// Public profile URL for a handle on Lichess or Chess.com. encodeURIComponent
// because a username is user-supplied: a stray space or slash would otherwise
// build a broken (or wrong) link.
function profileUrl(platform, username) {
  const u = encodeURIComponent(String(username || '').trim());
  if (!u) return null;
  return /chess\.com/i.test(platform)
    ? `https://www.chess.com/member/${u}`
    : `https://lichess.org/@/${u}`;
}

function RatingChart({ title, accent, who, series }) {
  const keys = TC_ORDER.filter(k => series?.[k]?.length >= 3);
  if (!keys.length) return null;

  // One shared Y scale across every line, so the graph shows which time control
  // this student is actually stronger at — separate scales would hide that.
  const all = keys.flatMap(k => series[k].map(p => p.r));
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  // Round the scale out to friendly numbers so the axis reads 800 / 900 / 1000
  // rather than 807 / 913 / 1019. A rating chart without a readable scale shows
  // that the line moved but not between WHAT — which is most of the value.
  const span = Math.max(40, hi - lo);
  const step = span > 600 ? 200 : span > 300 ? 100 : span > 120 ? 50 : 25;
  const yMin = Math.floor((lo - span * 0.12) / step) * step;
  const yMax = Math.ceil((hi + span * 0.12) / step) * step;

  // Gridline values, top to bottom. Capped so a wide range does not draw fifty
  // lines across a 110px chart.
  const ticks = [];
  for (let v = yMax; v >= yMin && ticks.length < 6; v -= step) ticks.push(v);

  // Shared X scale too: lines from the same period must line up in time.
  const allT = keys.flatMap(k => series[k].map(p => p.t));
  const tMin = Math.min(...allT);
  const tMax = Math.max(...allT);
  const xOf = (t) => (tMax === tMin ? 0 : ((t - tMin) / (tMax - tMin)) * 300);
  const yOf = (r) => 96 - ((r - yMin) / (yMax - yMin || 1)) * 92;

  return (
    <div className="csd-rating-card">
      <div className="csd-rating-head">
        <span className="csd-rating-title" style={{ color: accent }}>{title}</span>
        {/* The handle opens the student's profile on that site. A coach looking
            at a rating dip usually wants the games behind it, and those live on
            Lichess or Chess.com — retyping a username to get there is friction
            for something we already know. rel=noreferrer because this is a
            third-party site and it should not be handed our referrer. */}
        {who && (
          <a
            className="csd-rating-who is-link"
            href={profileUrl(title, who)}
            target="_blank"
            rel="noopener noreferrer"
            title={tr("Open @{who} on {title}", { who: who, title: title })}
          >
            @{who} <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>

      {/* The axis labels live OUTSIDE the svg. The chart uses
          preserveAspectRatio="none" so its lines fill the width, and anything
          drawn inside — including text — gets stretched horizontally with it. */}
      <div className="csd-rating-plot">
        <div className="csd-rating-yaxis">
          {ticks.map(v => (
            <span key={v} style={{ top: `${((yMax - v) / (yMax - yMin)) * 100}%` }}>{v}</span>
          ))}
        </div>

        <svg className="csd-rating-svg" viewBox="0 0 300 100" preserveAspectRatio="none" role="img"
          aria-label={tr("{title} rating from {yMin} to {yMax} over recent games", { title: title, yMin: yMin, yMax: yMax })}>
          {/* Gridlines at the same values as the labels beside them. */}
          {ticks.map(v => {
            const y = yOf(v);
            return (
              <line
                key={v}
                x1="0" y1={y} x2="300" y2={y}
                stroke="rgba(148,163,184,0.16)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          {keys.map(k => (
            <polyline
              key={k}
              points={series[k].map(p => `${xOf(p.t)},${yOf(p.r)}`).join(' ')}
              fill="none"
              stroke={TC_COLOURS[k]}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>

      {/* Legend doubles as a summary: current rating and the change across the
          window, which is the number a coach actually wants. */}
      <div className="csd-rating-legend">
        {keys.map(k => {
          const pts = series[k];
          const first = pts[0].r;
          const last = pts[pts.length - 1].r;
          const diff = last - first;
          return (
            <span key={k} className="csd-rating-key">
              <i style={{ background: TC_COLOURS[k] }} />
              {k} <b>{last}</b>
              <em className={diff > 0 ? 'up' : diff < 0 ? 'down' : ''}>
                {diff > 0 ? `+${diff}` : diff < 0 ? diff : '±0'}
              </em>
            </span>
          );
        })}
      </div>
    </div>
  );
}

// Which phase is furthest behind, so the coach's eye lands on it first.
function weakestPhaseOf(phases) {
  const withAcc = ['opening', 'middlegame', 'endgame']
    .filter(p => phases?.[p]?.accuracy != null);
  if (withAcc.length < 2) return null;
  return withAcc.reduce((a, b) => (phases[a].accuracy <= phases[b].accuracy ? a : b));
}

// The Topic column answers "what did they practise?" — so it shows the puzzle
// TOPIC ('Mate in 1, 2, 3'), not the race's marketing name. A race called
// "Puzzle Storm Sprint" tells a coach nothing about the student's weakness;
// the topic is the whole reason the column exists.
function raceTopicLabel(r) {
  const slug = String(r?.topic || '').replace(/^racer-/, '');
  if (slug) {
    const dbTitle = getTopicTitle(slug);
    if (dbTitle && dbTitle !== slug) return dbTitle;
    return RACE_TOPIC_TITLES[slug]
      // A topic seeded after this map was written: tidy the id rather than
      // print it raw ('back-rank' -> 'Back rank').
      || slug.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
  }
  // Only when there is no topic at all (custom/one-off races) fall back to the
  // name, minus any trailing date the Date column already shows.
  const name = String(r?.raceName || '')
    .replace(/\s*[–—-]\s*\d{1,2}\s+\w+\s+\d{4}\s*$/, '')
    .replace(/\s*[–—-]\s*\d{4}-\d{2}-\d{2}\s*$/, '')
    .replace(/\s*\(\s*\d{1,2}\s+\w+\s+\d{4}\s*\)\s*$/, '')
    .trim();
  const dateOnly = /^\d{1,2}\s+\w+\s+\d{4}$/.test(name) || /^\d{4}-\d{2}-\d{2}$/.test(name);
  return (name && !dateOnly) ? name : '—';
}
function fmtTime(secs) {
  if (!secs) return '—';
  const m = Math.floor(secs / 60), s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

// Can render as a routed page (studentLinkId from the URL) OR embedded (pass
// `studentLinkId` + `onBack` + `embedded` props, e.g. inside the admin dashboard).
export default function CoachStudentDetail({ studentLinkId: propLinkId, onBack, embedded = false }) {
  useTopicTitles(); // re-render once topic titles load
  const params = useParams();
  const studentLinkId = propLinkId || params.studentLinkId;
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [arenaGamePopup, setArenaGamePopup] = useState(null); // clicked arena game to replay
  const [activityTab, setActivityTab] = useState('races'); // races | arena | studies | assignments

  // ── Game analysis (deep Stockfish report on the student's last 25 games) ──
  const [analysis, setAnalysis] = useState(null);      // result object when done
  // The student's latest weekly practice report, if they have earned one.
  // Coach-scoped: the API resolves it through THIS coach's student link, so
  // another coach cannot reach it.
  const [streakReport, setStreakReport] = useState(null);
  // The full report, opened from the summary's "View full report" button. The
  // whole payload is already fetched above; this only decides whether to show it.
  const [showFullReport, setShowFullReport] = useState(false);
  // Lichess / Chess.com rating curves, one series per time control.
  const [ratings, setRatings] = useState(null);
  // Every game in the last 30 days, all sites (Games section + brief).
  const [games, setGames] = useState(null);
  const [gamesLoading, setGamesLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);   // job running / polling
  const [analyzeErr, setAnalyzeErr] = useState('');
  const [analyzeProgress, setAnalyzeProgress] = useState(null); // { current, total, stage }
  const pollRef = useRef(null);

  // Private coach notes for this student.
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  useEffect(() => { setNotes(data?.link?.notes || ''); }, [data]);

  // The note the PARENT reads on the progress report. A different field from
  // `notes` above and never mixed with it — see the model comment on
  // CoachStudent.reportNote.
  const [reportNote, setReportNote] = useState('');
  const [reportNoteAt, setReportNoteAt] = useState(null);
  const [reportNoteSaved, setReportNoteSaved] = useState('');
  const [savingReportNote, setSavingReportNote] = useState(false);
  useEffect(() => {
    setReportNote(data?.link?.reportNote || '');
    setReportNoteAt(data?.link?.reportNoteAt || null);
  }, [data]);

  // Parent progress report sharing (copy the private link / open it in a new tab).
  const [shareMsg, setShareMsg] = useState('');
  const resolveReportUrl = async () => {
    const r = await api.get(`/api/coach/students/${studentLinkId}/report-token`);
    return `${window.location.origin}/progress/${r.data.token}`;
  };
  const copyReportLink = async () => {
    setShareMsg(tr('Generating link…'));
    try {
      const url = await resolveReportUrl();
      try {
        await navigator.clipboard.writeText(url);
        setShareMsg(tr('✓ Link copied — send it to the parent'));
      } catch {
        window.prompt('Copy this progress link and send it to the parent:', url);
        setShareMsg('');
      }
    } catch {
      setShareMsg(tr('Could not generate link — try again'));
    } finally {
      setTimeout(() => setShareMsg(''), 2600);
    }
  };
  const openReport = async () => {
    setShareMsg(tr('Opening report…'));
    // Open the tab synchronously (before the await) so popup blockers don't stop it.
    const tab = window.open('', '_blank');
    try {
      const url = await resolveReportUrl();
      if (tab) tab.location = url; else window.open(url, '_blank', 'noopener');
      setShareMsg('');
    } catch {
      if (tab) tab.close();
      setShareMsg(tr('Could not open report — try again'));
      setTimeout(() => setShareMsg(''), 2600);
    }
  };
  const saveNotes = async () => {
    setSavingNotes(true); setNotesSaved('');
    try {
      await api.patch(`/api/coach/students/${studentLinkId}/notes`, { notes });
      setNotesSaved('✓ Saved');
      setTimeout(() => setNotesSaved(''), 2000);
    } catch { setNotesSaved('Could not save'); }
    finally { setSavingNotes(false); }
  };

  // Separate endpoint from saveNotes, deliberately — see the route comment.
  const saveReportNote = async () => {
    setSavingReportNote(true); setReportNoteSaved('');
    try {
      const r = await api.patch(`/api/coach/students/${studentLinkId}/report-note`, { reportNote });
      setReportNoteAt(r.data?.reportNoteAt || null);
      setReportNoteSaved('✓ Parents will see this');
      setTimeout(() => setReportNoteSaved(''), 2600);
    } catch { setReportNoteSaved('Could not save'); }
    finally { setSavingReportNote(false); }
  };

  // Group / batch tag for this student — editable so a coach can move a student
  // between groups after they were added (mirrors the notes edit above).
  const [groupTag, setGroupTag] = useState('');
  const [editingGroup, setEditingGroup] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  useEffect(() => { setGroupTag(data?.link?.groupTag || ''); }, [data]);
  const saveGroup = async () => {
    setSavingGroup(true);
    try {
      const r = await api.patch(`/api/coach/students/${studentLinkId}/group`, { groupTag });
      setGroupTag(r.data?.groupTag ?? groupTag);
      setEditingGroup(false);
    } catch { /* keep editing open on failure */ }
    finally { setSavingGroup(false); }
  };

  useEffect(() => {
    setLoading(true);
    api.get(`/api/coach/students/${studentLinkId}/progress`)
      .then(r => setData(r.data))
      .catch(e => setError(e.response?.data?.message || tr('Failed to load student.')))
      .finally(() => setLoading(false));

    // The student's latest practice report. Absent for most students — they
    // have to earn it — so a failure here is not an error worth showing.
    setStreakReport(null);
    api.get(`/api/coach/students/${studentLinkId}/streak-report`)
      .then(r => setStreakReport(r.data?.report || null))
      .catch(() => {});

    // External rating curves. Absent unless the student linked an account, and
    // it calls two public APIs, so a failure is silent rather than an error.
    // Games from ChessNexus + linked Lichess / Chess.com. Slower than the rest
    // (two public APIs), so it loads on its own and the card shows a spinner.
    setGames(null); setGamesLoading(true);
    api.get(`/api/coach/students/${studentLinkId}/games`)
      .then(r => setGames(r.data || null))
      .catch(() => {})
      .finally(() => setGamesLoading(false));

    setRatings(null);
    api.get(`/api/coach/students/${studentLinkId}/rating-history`)
      .then(r => setRatings(r.data || null))
      .catch(() => {});
  }, [studentLinkId]);

  // Stop polling on unmount or when the student changes.
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, [studentLinkId]);

  const pollStatus = (cacheId) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const r = await api.get(`/api/coach/students/${studentLinkId}/analyze/status/${cacheId}`);
        setAnalyzeProgress(r.data.progress || null);
        if (r.data.status === 'done') {
          clearInterval(pollRef.current);
          setAnalysis(r.data.result);
          setAnalyzing(false);
        } else if (r.data.status === 'error') {
          clearInterval(pollRef.current);
          setAnalyzeErr(r.data.error || 'Analysis failed.');
          setAnalyzing(false);
        }
      } catch (e) {
        clearInterval(pollRef.current);
        setAnalyzeErr(e.response?.data?.message || 'Lost connection to the analysis job.');
        setAnalyzing(false);
      }
    }, 3000);
  };

  // Which platform the current analysis is for. A coach wants to see how their
  // student plays EVERYWHERE, not only in arena games here — and the three
  // results are separate reports, so the page remembers which one is showing.
  const [analyzePlatform, setAnalyzePlatform] = useState('chessnexus');

  const startAnalysis = async (force = false, platform = analyzePlatform) => {
    setAnalyzeErr('');
    setAnalyzing(true);
    setAnalysis(null);
    setAnalyzePlatform(platform);
    setAnalyzeProgress({ current: 0, total: 25, stage: tr('Starting…') });
    try {
      const r = await api.post(`/api/coach/students/${studentLinkId}/analyze`, { force, platform });
      if (r.data.status === 'done') {
        setAnalysis(r.data.result);
        setAnalyzing(false);
      } else {
        pollStatus(r.data.cacheId);
      }
    } catch (e) {
      setAnalyzeErr(e.response?.data?.message || 'Could not start analysis.');
      setAnalyzing(false);
    }
  };

  if (loading) return <div className="coach-loading">{tr("Loading student progress…")}</div>;
  if (error) return <div className="coach-error">⚠️ {error}</div>;
  if (!data) return null;

  const { student, link, gameRatings, activity = [], raceResults = [], testResults = [], arenaGames = [], assignments = [], totals = {}, calculation = null, puzzleLevel = null, puzzleChange30 = null } = data;

  const studentName = link?.studentName || student?.displayName || student?.username || tr('Unnamed student');

  // ── Games (all sites) for the brief and the rating column ──
  const gameRows = games ? [
    ...(games.sites?.chessnexus?.rows || []), ...(games.sites?.lichess?.rows || []), ...(games.sites?.chesscom?.rows || []),
  ] : [];
  const gamesSummary = games ? summarizeGames(gameRows, games.since) : null;
  const gameFlags = gamesSummary ? gameInsights(gamesSummary) : [];
  // ChessNexus rating change per time control over the 30 days (rated games carry it).
  const nexusChange = {};
  for (const r of games?.sites?.chessnexus?.rows || []) {
    if (r.rated && r.ratingChange != null && r.speed) nexusChange[r.speed] = (nexusChange[r.speed] || 0) + r.ratingChange;
  }
  const chg = (v) => (v == null ? <span className="c3-flat">—</span>
    : v > 0 ? <span className="c3-up">▲ {v}</span> : v < 0 ? <span className="c3-dn">▼ {-v}</span> : <span className="c3-flat">±0</span>);

  // ── "Before your next class": the few things worth knowing, from real data ──
  const mineOf = (a) => a.completions?.find(c => String(c.studentId) === String(student?._id));
  const openAssign = assignments.filter(a => (mineOf(a)?.status || 'pending') !== 'completed');
  const byDue = (a, b) => new Date(a.dueDate || 8.64e15) - new Date(b.dueDate || 8.64e15);
  const notStarted = openAssign.filter(a => (mineOf(a)?.status || 'pending') === 'pending').sort(byDue);
  const inProgress = openAssign.filter(a => mineOf(a)?.status === 'in_progress').sort(byDue);
  const flags = [];
  const rep = streakReport?.payload;
  if (rep?.phases) {
    const withAcc = ['opening', 'middlegame', 'endgame'].filter(p => rep.phases[p]?.accuracy != null);
    const best = withAcc.length ? withAcc.reduce((a, b) => (rep.phases[a].accuracy >= rep.phases[b].accuracy ? a : b)) : null;
    const weak = weakestPhaseOf(rep.phases);
    if (best && rep.phases[best].accuracy >= 75) {
      flags.push({ tone: 'good', title: tr('{phase} play is strong', { phase: tr(best.charAt(0).toUpperCase() + best.slice(1)) }),
        text: tr('{acc}% accuracy in their practice report games', { acc: rep.phases[best].accuracy }) });
    }
    if (weak && weak !== best) {
      const topCat = [...(rep.moments?.categories || [])].filter(c => c.count > 0).sort((a, b) => b.count - a.count)[0];
      flags.push({ tone: 'watch',
        title: topCat ? tr('Watch: {what}', { what: String(topCat.label).toLowerCase() }) : tr('Watch: the {phase}', { phase: tr(weak) }),
        text: tr('{phase} accuracy {acc}%', { phase: tr(weak.charAt(0).toUpperCase() + weak.slice(1)), acc: rep.phases[weak].accuracy })
          + (topCat ? tr(' · {n} in the practice report', { n: topCat.count }) : '') });
    }
  }
  if (puzzleChange30 != null && puzzleChange30 >= 30) flags.push({ tone: 'good', title: tr('Puzzle rating up {n}', { n: puzzleChange30 }), text: tr('Over the last 30 days') });
  if (puzzleChange30 != null && puzzleChange30 <= -30) flags.push({ tone: 'watch', title: tr('Puzzle rating down {n}', { n: -puzzleChange30 }), text: tr('Over the last 30 days') });
  const dueTxt = (a) => (a.dueDate ? tr('Due {d}', { d: fmtDate(a.dueDate) }) : tr('No due date'));
  if (notStarted[0]) {
    const ip = inProgress[0];
    flags.push({ tone: 'todo', title: tr('{title} not started', { title: notStarted[0].title }),
      text: dueTxt(notStarted[0]) + (ip ? ` · ${ip.title} ${Math.round(mineOf(ip)?.progress || 0)}%` : '') });
  } else if (inProgress[0]) {
    flags.push({ tone: 'todo', title: tr('{title} in progress', { title: inProgress[0].title }),
      text: `${Math.round(mineOf(inProgress[0])?.progress || 0)}% ${tr('done')} · ${dueTxt(inProgress[0])}` });
  }
  if ((totals.activeDays || 0) === 0 && (gamesSummary?.n || 0) === 0) {
    flags.push({ tone: 'watch', title: tr('No practice in 30 days'), text: tr('No puzzles, studies or games this month') });
  }
  const gameFlag = gameFlags.find(f => f.tone === 'watch') || gameFlags[0];
  if (gameFlag) flags.push(gameFlag);

  // ── Time on app, one bar per day (days with no record are 0) ──
  const actByDay = new Map(activity.map(a => [new Date(a.date).toDateString(), a.totalSeconds || 0]));
  const actDays = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (29 - i));
    return { d, secs: actByDay.get(d.toDateString()) || 0 };
  });
  const actMax = Math.max(1, ...actDays.map(x => x.secs));
  const totalMins = Math.round(actDays.reduce((s, x) => s + x.secs, 0) / 60);

  // ── Puzzle level: rating range scale ──
  const lvl = puzzleLevel;
  const rangeVals = [lvl?.recent?.minRating, lvl?.recent?.maxRating, lvl?.standard?.min, lvl?.standard ? lvl.standard.max + 1 : null, student?.liveRating]
    .filter(v => v != null);
  const rLo = rangeVals.length ? Math.floor((Math.min(...rangeVals) - 100) / 200) * 200 : 0;
  const rHi = rangeVals.length ? Math.ceil((Math.max(...rangeVals) + 100) / 200) * 200 : 1;
  const rX = (v) => 20 + ((v - rLo) / (rHi - rLo || 1)) * 480;
  const rTicks = []; for (let v = rLo; v <= rHi; v += 200) rTicks.push(v);

  const showAnalysisWide = !!analysis || analyzing || !rep;

  return (
    <div className="coach-dash csd3">
      <div className="c3-wrap">
        {/* ── Left column: who the student is + the coach's own tools ── */}
        <aside className="c3-rail">
          <button type="button" className="c3-back" onClick={() => {
            // This page has no sidebar, so Back is the way out: opened straight
            // from a link (no in-app history), it goes to the coach dashboard
            // instead of leaving the app.
            if (embedded && onBack) onBack();
            else if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
            else navigate('/coach/dashboard');
          }}>{tr('← Back to students')}</button>

          <div className="c3-card c3-profile">
            <UserAvatar user={student} displayName={studentName} size={80} className="c3-ava" />
            <h1 className="c3-name">{studentName}</h1>
            <span className="c3-sub">
              {student?.username && <>@{student.username} · </>}
              {student?.country || tr('Unknown country')}
              {student?.createdAt && <> · {tr('joined {d}', { d: new Date(student.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) })}</>}
            </span>
            {student?.lastActivity && (
              <span className={`c3-online${Date.now() - Date.parse(student.lastActivity) < 5 * 60000 ? ' is-now' : ''}`}>
                <i />{Date.now() - Date.parse(student.lastActivity) < 5 * 60000 ? tr('Online now') : tr('Active {when}', { when: relTime(student.lastActivity) })}
              </span>
            )}
            {(student?.lichessUsername || student?.chessComUsername) && (
              <div className="c3-pills">
                {student?.lichessUsername && (
                  <a className="c3-pill" href={profileUrl('Lichess', student.lichessUsername)} target="_blank" rel="noopener noreferrer"
                    title={tr("Open @{lichessUsername} on Lichess", { lichessUsername: student.lichessUsername })}>{tr("Lichess ↗")}</a>
                )}
                {student?.chessComUsername && (
                  <a className="c3-pill" href={profileUrl('Chess.com', student.chessComUsername)} target="_blank" rel="noopener noreferrer"
                    title={tr("Open @{chessComUsername} on Chess.com", { chessComUsername: student.chessComUsername })}>{tr("Chess.com ↗")}</a>
                )}
              </div>
            )}
            {!editingGroup ? (
              <button type="button" className="c3-pill c3-batch" title={tr("Click to change this student's group / batch")} onClick={() => setEditingGroup(true)}>
                {groupTag ? tr('Batch: {g}', { g: groupTag }) : tr('＋ Add batch')} ✎
              </button>
            ) : (
              <span className="c3-batch-edit">
                <input type="text" value={groupTag} autoFocus placeholder={tr("e.g. Batch A")} aria-label={tr('Batch')}
                  onChange={e => setGroupTag(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveGroup(); if (e.key === 'Escape') { setEditingGroup(false); setGroupTag(data?.link?.groupTag || ''); } }} />
                <button type="button" className="c3-btn c3-btn-s" onClick={saveGroup} disabled={savingGroup}>{savingGroup ? tr('Saving…') : tr('Save')}</button>
                <button type="button" className="c3-btn c3-btn-s" onClick={() => { setEditingGroup(false); setGroupTag(data?.link?.groupTag || ''); }}>{tr("Cancel")}</button>
              </span>
            )}

            <div className="c3-ratings">
              <div className="c3-rl c3-rl-head"><span className="c3-lbl">{tr('Rating')}</span><span className="c3-lbl">{tr('Now')}</span><span className="c3-lbl">{tr('30 days')}</span></div>
              <div className="c3-rl is-main"><span>{tr('Puzzle')}</span><strong>{fmtRating(student?.liveRating)}</strong>{chg(puzzleChange30)}</div>
              {[['bullet', tr('Bullet')], ['blitz', tr('Blitz')], ['rapid', tr('Rapid')], ['classical', tr('Classical')]]
                .filter(([k]) => gameRatings?.[k] != null)
                .map(([k, label]) => (
                  <div key={k} className="c3-rl"><span>{label}</span><strong>{fmtRating(gameRatings[k])}</strong>{chg(nexusChange[k] ?? null)}</div>
                ))}
              <span className="c3-sub c3-ratings-note">{tr('ChessNexus ratings. Lichess and Chess.com are in the charts.')}</span>
            </div>
          </div>

          <section className="c3-card">
            <div className="c3-head">
              <h2 className="c3-h2">{tr('Notes')}<InfoTip>{tr("Private — only you see these notes. The student and parents never do.")}</InfoTip></h2>
              <span className="c3-sub">{notesSaved || tr('Only you')}</span>
            </div>
            <textarea className="c3-ta" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={4}
              aria-label={tr('Private notes')} placeholder={tr("Private notes about this student…")} />
            <button type="button" className="c3-btn c3-self-end" onClick={saveNotes} disabled={savingNotes}>{savingNotes ? tr('Saving…') : tr('Save')}</button>
          </section>

          {/* Styled apart from the private notes on purpose: this text is
              published to anyone holding the parent link. */}
          <section className="c3-card c3-parent">
            <h2 className="c3-h2">{tr('Parent report')}<InfoTip>
              {tr("Copy a private link to this student's progress report and send it to the parent. The note below is printed on that report — write it for someone who may not play chess.")}
            </InfoTip></h2>
            <p className="c3-sub c3-m0">{tr('Private link. The note below is printed on it.')}</p>
            <div className="c3-pills c3-left">
              <button type="button" className="c3-btn c3-btn-p" onClick={copyReportLink} title={tr("Copy a private progress link to send to this student's parent")}>{tr('Copy link')}</button>
              <button type="button" className="c3-btn" onClick={openReport} title={tr("Open the parent's progress report in a new tab")}>{tr('Open ↗')}</button>
            </div>
            {shareMsg && <div className="c3-sub">{shareMsg}</div>}
            <label className="c3-h3" htmlFor="c3-parent-note">{tr('Note for parents')}</label>
            <textarea id="c3-parent-note" className="c3-ta" value={reportNote} onChange={(e) => setReportNote(e.target.value)} maxLength={1500} rows={5}
              placeholder={tr("e.g. Aarav has worked hard this month and his tactics have improved a lot. He needs to slow down in longer games — we are working on that.")} />
            <div className="c3-head">
              <span className="c3-sub">{reportNoteSaved || <>{reportNote.length}/1500{reportNoteAt && tr(" · updated {v0}", { v0: new Date(reportNoteAt).toLocaleDateString() })}</>}</span>
              <button type="button" className="c3-btn" onClick={saveReportNote} disabled={savingReportNote}>{savingReportNote ? tr('Saving…') : tr('Save')}</button>
            </div>
          </section>
        </aside>

        <main className="c3-grid">
          {/* ── 1. Brief ── */}
          <section className="c3-card c3-s12 c3-brief">
            <div className="c3-head"><h2 className="c3-h2">{tr('Before your next class')}</h2><span className="c3-sub">{tr('Built from the last 30 days')}</span></div>
            {flags.length === 0 ? (
              <span className="c3-sub">{gamesLoading ? tr('Loading…') : tr('Nothing to flag yet — there is not enough activity this month.')}</span>
            ) : (
              <div className="c3-flags">
                {flags.slice(0, 4).map(f => (
                  <div key={f.title} className={`c3-flag is-${f.tone}`}>
                    <span className="c3-flag-ic" aria-hidden="true">{f.tone === 'good' ? '✓' : f.tone === 'todo' ? '→' : '!'}</span>
                    <div><b>{f.title}</b><span className="c3-sub">{f.text}</span></div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ── 2. Games ── */}
          <StudentGamesCard data={games} loading={gamesLoading} studentName={studentName} />
        </main>
      </div>

      {/* Everything below the left column's height runs FULL WIDTH: the left
          column (profile, notes, parent report) ends around the Games card, so
          keeping these cards beside it left an empty strip down the page. */}
      <div className="c3-grid c3-below">

          {/* ── 3. Last 30 days + time on app ── */}
          <section className="c3-card c3-s6 c3-hier">
            <div className="c3-head"><h2 className="c3-h2">{tr('Last 30 days')}</h2><span className="c3-sub">{fmtDate(actDays[0].d)} – {fmtDate(actDays[29].d)}</span></div>
            <div className="c3-summary">
            <div className="c3-g4 c3-sumstats">
              <div className="c3-stat"><span className="c3-lbl">{tr('Puzzles solved')}</span><span className="c3-big">{fmt(totals.puzzlesSolved)}</span><span className="c3-sub">{tr('races and studies')}</span></div>
              <div className="c3-stat"><span className="c3-lbl">{tr('Accuracy')}</span><span className="c3-big">{totals.avgAccuracy != null ? Math.round(totals.avgAccuracy) + '%' : '—'}</span><span className="c3-sub">{tr('races and studies')}</span></div>
              <div className="c3-stat"><span className="c3-lbl">{tr('Active days')}</span><span className="c3-big">{totals.activeDays || 0}<small> / 30</small></span><span className="c3-sub">{tr('on the app')}</span></div>
              <div className="c3-stat"><span className="c3-lbl">{tr('Games played')}</span><span className="c3-big">{gamesSummary ? gamesSummary.n : '…'}</span><span className="c3-sub">{gamesSummary?.n ? tr('score {s}%', { s: gamesSummary.score }) : tr('all sites')}</span></div>
            </div>
            </div>
            <div className="c3-divv c3-col">
              <div className="c3-head"><span className="c3-h3">{tr('Time on app · per day')}</span><span className="c3-sub"><b>{totalMins}</b> {tr('min')} · {tr('best day')} <b>{Math.round(actMax / 60)}</b></span></div>
              <div className="c3-bars">
                {actDays.map((x, i) => (
                  <div key={i} className={`c3-bar${x.secs ? (x.secs === actMax ? ' is-best' : ' is-on') : ''}`}
                    style={{ height: x.secs ? Math.max(4, Math.round((x.secs / actMax) * 66)) : 3 }}
                    title={tr("{v0} · {v1} min", { v0: fmtDate(x.d), v1: Math.round(x.secs / 60) })} />
                ))}
              </div>
              <div className="c3-head c3-sub"><span>{fmtDate(actDays[0].d)}</span><span>{tr('Today')}</span></div>
            </div>
          </section>

          {/* ── 4. Puzzle level ── same numbers the student sees on their Guide. */}
          <section className="c3-card c3-s6 c3-hier">
            <div className="c3-head">
              <h2 className="c3-h2">{tr('Puzzle level')}<InfoTip>
                {tr("Level is the student's Nexus Guide level. \"Solving now\" is the rating of their last 20 puzzles. \"Solid at\" is the highest range they solve 70% or more of in Healthy Mix, where the topic is hidden. Calculation is the Calculation challenge score, separate from the puzzle rating.")}
              </InfoTip></h2>
              {lvl?.recent?.lastAt && <span className="c3-sub">{tr('last solved {d}', { d: fmtDate(lvl.recent.lastAt) })}</span>}
            </div>
            <div className="c3-col">
              <div className="c3-head"><span className="c3-h3">{tr('Guide level')}</span>
                <span>{lvl?.level ? <><b>{lvl.level.n} / {lvl.level.of}</b> <span className="c3-sub">{tr(lvl.level.title)}</span></> : <span className="c3-sub">{tr('level test not taken')}</span>}</span></div>
              <div className="c3-ladder" role="img" aria-label={lvl?.level ? tr('Level {n} of {of}', { n: lvl.level.n, of: lvl.level.of }) : tr('Level test not taken')}>
                {Array.from({ length: lvl?.level?.of || 8 }, (_, i) => i + 1).map(n => (
                  <div key={n} className={`c3-sq${lvl?.level ? (n < lvl.level.n ? ' is-done' : n === lvl.level.n ? ' is-now' : '') : ''}${n % 2 ? ' is-l' : ''}`}>{n}</div>
                ))}
              </div>
            </div>
            <div className="c3-divv c3-col">
              <div className="c3-head"><span className="c3-h3">{tr('Puzzles they are solving now')}</span>
                {lvl?.recent && <span className="c3-sub">{tr('last {n} puzzles · {a}% right', { n: lvl.recent.count, a: lvl.recent.accuracy })}</span>}</div>
              {lvl?.recent ? (<>
                <svg viewBox="0 0 520 64" className="c3-range" role="img"
                  aria-label={tr('Solving puzzles around {avg}, range {min} to {max}.', { avg: lvl.recent.avgRating, min: lvl.recent.minRating, max: lvl.recent.maxRating })}>
                  {lvl.standard && <rect x={rX(lvl.standard.min)} y="14" width={Math.max(2, rX(lvl.standard.max + 1) - rX(lvl.standard.min))} height="22" rx="4" className="c3-range-solid" />}
                  <line x1={rX(lvl.recent.minRating)} y1="25" x2={rX(lvl.recent.maxRating)} y2="25" className="c3-range-line" />
                  <circle cx={rX(lvl.recent.avgRating)} cy="25" r="8" className="c3-range-now" />
                  {student?.liveRating != null && <line x1={rX(student.liveRating)} y1="8" x2={rX(student.liveRating)} y2="42" className="c3-range-rating" />}
                  {rTicks.map(v => <text key={v} x={rX(v)} y="60" textAnchor="middle" className="c3-range-tick">{v}</text>)}
                </svg>
                <div className="c3-legend">
                  <span><i className="c3-dot is-accent" />{tr('Solving now')} <b>~{lvl.recent.avgRating}</b> ({lvl.recent.minRating}–{lvl.recent.maxRating})</span>
                  {lvl.standard && <span><i className="c3-dot is-win" />{tr('Solid at')} <b>{lvl.standard.min}–{lvl.standard.max + 1}</b> · {lvl.standard.accuracy}%</span>}
                  {student?.liveRating != null && <span><i className="c3-dot is-rating" />{tr('Rating')} <b>{fmtRating(student.liveRating)}</b></span>}
                </div>
              </>) : <span className="c3-sub">{tr('no puzzles yet')}</span>}
            </div>
            <div className="c3-divv c3-calc">
              <div className="c3-stat"><span className="c3-h3">{tr('Calculation')}</span><span className="c3-big">{calculation ? `${calculation.strength}%` : '—'}</span>
                <span className="c3-sub">{calculation ? `${tr('band')} ${calculation.band}–${calculation.bandTop + 1} · ${tr('last 10:')} ${calculation.last10.correct}/${calculation.last10.total}` : tr('not started')}</span></div>
              {calculation && (
                <div className="c3-stat c3-calc-pips">
                  <span className="c3-pips" role="img" aria-label={tr('{a} of {b} correct to move up', { a: calculation.bandCorrect, b: calculation.bandToPass })}>
                    {Array.from({ length: calculation.bandToPass }, (_, i) => <i key={i} className={i < calculation.bandCorrect ? 'on' : ''} />)}
                  </span>
                  <span className="c3-sub">{tr('{a} of {b} right to move up a band', { a: calculation.bandCorrect, b: calculation.bandToPass })}</span>
                </div>
              )}
            </div>
          </section>

          {/* ── 5. Rating over recent games (Lichess / Chess.com) ── */}
          {(ratings?.lichess || ratings?.chesscom) && (
            <section className="c3-card c3-s12">
              <div className="c3-head"><h2 className="c3-h2">{tr('Rating over recent games')}<InfoTip>
                {tr("Built from this student's most recent games on each site, so it shows the current trend rather than their whole history.")}
              </InfoTip></h2><span className="c3-sub">{tr('last ~100 games per site')}</span></div>
              <div className="csd-rating-grid">
                {ratings.lichess && <RatingChart title={tr("Lichess")} accent="#a78bfa" who={ratings.lichessName} series={ratings.lichess} />}
                {ratings.chesscom && <RatingChart title={tr("Chess.com")} accent="#86efac" who={ratings.chesscomName} series={ratings.chesscom} />}
              </div>
            </section>
          )}

          {/* ── 6. Practice report ── */}
          {rep && (
            <section className="c3-card c3-s6 c3-legacy">
          <div className="coach-section-head">
            <h2>{tr("🔥 Practice report")}<InfoTip>
              The student earns this report by practising several days in a row. It is
              built from their own games: accuracy by phase (b = blunders, m = mistakes,
              i = inaccuracies), how they defend, and the study plan they were given.
            </InfoTip></h2>
            <span className="csd-muted" style={{ fontSize: 12.5 }}>
              {fmtDate(streakReport.periodStart)} – {fmtDate(streakReport.periodEnd)} ·
              {' '}{streakReport.milestoneDay}{tr("-day streak ·")}
              {' '}{streakReport.gamesAnalysed} {tr("games")}
            </span>
            {/* The summary below is a triage view — enough to see who needs
                attention before a lesson. The full report is the same payload
                the STUDENT sees, and a coach preparing for that lesson needs
                all of it: collapsed positions, endgames reached, openings,
                the clock, the missed motifs. It was already being fetched and
                then thrown away. */}
            <button
              type="button"
              className="csd-full-btn"
              onClick={() => setShowFullReport(true)}
            >
              {tr("View full report →")}
            </button>
          </div>

          {streakReport.payload.verdict?.text && (
            <p className="csd-verdict">🎯 {streakReport.payload.verdict.text}</p>
          )}

          {/* Accuracy by phase — the fastest read of where a student is losing. */}
          <div className="csd-phase-row">
            {['opening', 'middlegame', 'endgame'].map(k => {
              const ph = streakReport.payload.phases?.[k] || {};
              const weak = weakestPhaseOf(streakReport.payload.phases);
              return (
                <div key={k} className={`csd-phase${weak === k ? ' is-weak' : ''}`}>
                  <div className="csd-phase-name">{k}</div>
                  <div className="csd-phase-acc">{ph.accuracy != null ? `${ph.accuracy}%` : '—'}</div>
                  <div className="csd-phase-sub">
                    {ph.blunders || 0}b · {ph.mistakes || 0}m · {ph.inaccuracies || 0}i
                  </div>
                </div>
              );
            })}
          </div>

          {/* Defence and conversion — two things a coach can act on directly. */}
          <div className="csd-mini-stats">
            {streakReport.payload.defence?.opportunities > 0 && (
              <span>
                🛡 Held <b>{(streakReport.payload.defence.recovered || 0)
                  + (streakReport.payload.defence.turnedAround || 0)
                  + (streakReport.payload.defence.held || 0)}</b>
                {' '}{tr("of")} <b>{streakReport.payload.defence.opportunities}</b> {tr("bad positions")}
                {streakReport.payload.defence.defensiveScore != null
                  && ` (${streakReport.payload.defence.defensiveScore}%)`}
                {/* Collapses are the actionable half of defence: "held 19 of 24"
                    is a pass mark, "collapsed 5" is the lesson. Showing only the
                    held figure hid what the coach should teach. */}
                {streakReport.payload.defence.collapsed > 0 && (
                  <em className="csd-bad"> {tr("· collapsed")} {streakReport.payload.defence.collapsed}</em>
                )}
              </span>
            )}
            {streakReport.payload.conversion?.hadWinningPosition > 0 && (
              <span>
                {tr("🏁 Won")} <b>{streakReport.payload.conversion.converted}</b> {tr("of")}
                {' '}<b>{streakReport.payload.conversion.hadWinningPosition}</b> {tr("winning positions")}
              </span>
            )}
          </div>

          {/* Where their mistakes cluster. Falls back to the motif breakdown on
              payloads written before 'tactic' was categorisable, where the
              category counts were saved near-zero and this row would otherwise
              show a student with dozens of mistakes as having almost none. */}
          {(streakReport.payload.moments?.categories || []).some(c => c.count > 0) ? (
            <div className="csd-cats">
              {streakReport.payload.moments.categories.filter(c => c.count > 0).map(c => (
                <span key={c.key} className="csd-cat">
                  {c.icon} <b>{c.count}</b> {c.label}
                </span>
              ))}
            </div>
          ) : (streakReport.payload.momentThemes || []).length > 0 && (
            <div className="csd-cats">
              {streakReport.payload.momentThemes.slice(0, 6).map(t => (
                <span key={t.theme} className="csd-cat" style={{ textTransform: 'capitalize' }}>
                  <b>{t.count}</b> {String(t.theme).replace(/_/g, ' ')}
                </span>
              ))}
            </div>
          )}

          {/* The study plan the report built — what the student was told to do. */}
          {(streakReport.payload.suggestions || []).length > 0 && (
            <div className="csd-plan">
              <div className="csd-plan-head">{tr("Study plan given to this student")}</div>
              {streakReport.payload.suggestions.map(sg => (
                <div key={sg.key} className="csd-plan-row">
                  <span className="csd-plan-ic">{sg.icon}</span>
                  <span>
                    <b>{sg.title}</b>
                    <em>{sg.detail}</em>
                  </span>
                </div>
              ))}
            </div>
          )}
            </section>
          )}

          {/* ── 7. Game analysis ── full width once a report is open: it carries
              charts, a per-game table and the move-by-move replay. */}
          <section className={`c3-card c3-legacy ${showAnalysisWide ? 'c3-s12' : 'c3-s6'}`}>
        <div className="coach-section-head csd-analyze-head">
          <h2>{tr("🔎 Game analysis")}<InfoTip>
            {tr("Runs a deep Stockfish review of")} {student?.displayName || student?.username || tr('the student')}'s
            last 25 games on the platform you pick — accuracy by phase, blunders, playstyle and
            recurring patterns. Each platform is analysed separately; press the same button again
            to re-run. Results are kept for 24 hours.
            {!student?.lichessUsername && !student?.chessComUsername && (
              <> {tr("Lichess and Chess.com buttons appear once the student saves those usernames in their profile.")}</>
            )}
          </InfoTip></h2>
          <div className="csd-analyze-actions">
            {/* One button per platform. Lichess and Chess.com only appear when
                the student has actually saved that username — offering a button
                that can only fail is worse than not offering it. */}
            <button
              className={analyzePlatform === 'chessnexus' && analysis ? 'btn-ghost' : 'btn-primary'}
              onClick={() => startAnalysis(analyzePlatform === 'chessnexus' && !!analysis, 'chessnexus')}
              disabled={analyzing}
            >
              {analyzing && analyzePlatform === 'chessnexus' ? 'Analyzing…' : '♟ Chess Nexus'}
            </button>
            {student?.lichessUsername && (
              <button
                className={analyzePlatform === 'lichess' && analysis ? 'btn-ghost' : 'btn-primary'}
                onClick={() => startAnalysis(analyzePlatform === 'lichess' && !!analysis, 'lichess')}
                disabled={analyzing}
              >
                {analyzing && analyzePlatform === 'lichess' ? 'Analyzing…' : '🔵 Lichess'}
              </button>
            )}
            {student?.chessComUsername && (
              <button
                className={analyzePlatform === 'chesscom' && analysis ? 'btn-ghost' : 'btn-primary'}
                onClick={() => startAnalysis(analyzePlatform === 'chesscom' && !!analysis, 'chesscom')}
                disabled={analyzing}
              >
                {analyzing && analyzePlatform === 'chesscom' ? 'Analyzing…' : '🟢 Chess.com'}
              </button>
            )}
          </div>
        </div>

        {analyzeErr && <div className="coach-error" style={{ marginTop: 8 }}>⚠️ {analyzeErr}</div>}

        {analyzing && (
          <div className="csd-analyze-progress">
            <div className="csd-analyze-stage">{analyzeProgress?.stage || 'Working…'}</div>
            <div className="stat-bar">
              <div style={{ width: `${analyzeProgress && analyzeProgress.total ? Math.round((analyzeProgress.current / analyzeProgress.total) * 100) : 5}%` }} />
            </div>
            <div className="csd-analyze-count">
              {analyzeProgress?.current || 0} / {analyzeProgress?.total || 25} {tr("games")}
            </div>
          </div>
        )}

        {analysis && !analyzing && <AnalysisReport result={analysis} />}

        {!analysis && !analyzing && !analyzeErr && (
          <div className="coach-empty">{tr("No analysis yet — pick a platform above.")}</div>
        )}
          </section>

          {/* ── 8. Activity tabs ── */}
          <section className="c3-card c3-s12 c3-legacy">
        <div className="csd-tabs">
          {[
            { id: 'races', label: tr('🏁 Races'), n: raceResults.length },
            { id: 'arena', label: tr('♟ Arena games'), n: arenaGames.length },
            { id: 'studies', label: tr('📚 Studies'), n: testResults.length },
            { id: 'assignments', label: tr('📝 Assignments'), n: assignments.length },
          ].map(t => (
            <button
              key={t.id}
              className={`csd-tab ${activityTab === t.id ? 'active' : ''}`}
              onClick={() => setActivityTab(t.id)}
            >
              {t.label}{t.n ? <span className="csd-tab-count">{t.n}</span> : null}
            </button>
          ))}
        </div>

        {/* ── Race results ──────────── */}
        {activityTab === 'races' && (
          raceResults.length === 0 ? (
          <div className="coach-empty">{tr("No race results in the last 30 days.")}</div>
        ) : (
          <div className="csd-table-wrap">
            <table className="csd-table">
              <thead>
                <tr>
                  <th>{tr("Date")}</th>
                  <th>{tr("Topic")}</th>
                  <th>{tr("Correct")}</th>
                  <th>{tr("Wrong")}</th>
                  <th>{tr("Time")}</th>
                  <th>{tr("Score")}</th>
                </tr>
              </thead>
              <tbody>
                {raceResults.map((r, i) => (
                  <tr key={i}>
                    <td>{fmtDate(r.finishedAt)}</td>
                    <td className="cell-topic">{raceTopicLabel(r)}</td>
                    <td className="cell-good">{r.correctCount}</td>
                    <td className="cell-bad">{r.wrongCount}</td>
                    <td>{fmtTime(r.finishTime)}</td>
                    <td className="cell-score">{fmt(r.finalScore)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        {/* ── Arena tournament games ─── */}
        {activityTab === 'arena' && (<>
          {arenaGames.length === 0 ? (
          <div className="coach-empty">{tr("No arena games in the last 30 days.")}</div>
        ) : (
          <div className="csd-table-wrap">
            <table className="csd-table">
              <thead>
                <tr>
                  <th>{tr("Date")}</th>
                  <th>{tr("Tournament")}</th>
                  <th>{tr("Color")}</th>
                  <th>{tr("Opponent")}</th>
                  <th>{tr("Result")}</th>
                  <th>{tr("Time ctrl")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {arenaGames.map((g, i) => {
                  const sid = String(student?._id);
                  const isWhite = String(g.whitePlayerId) === sid;
                  const opponent = isWhite
                    ? (g.blackPlayerDisplayName || g.blackPlayerUsername)
                    : (g.whitePlayerDisplayName || g.whitePlayerUsername);
                  let resultLabel = '—';
                  let resultClass = '';
                  if (g.result === 'white_won') { resultLabel = isWhite ? 'Win' : 'Loss'; resultClass = isWhite ? 'cell-good' : 'cell-bad'; }
                  else if (g.result === 'black_won') { resultLabel = isWhite ? 'Loss' : 'Win'; resultClass = isWhite ? 'cell-bad' : 'cell-good'; }
                  else if (g.result === 'draw') { resultLabel = 'Draw'; }
                  const tc = g.timeControl ? `${g.timeControl.minutes}+${g.timeControl.increment ?? 0}` : '—';
                  const watchGame = () => setArenaGamePopup({
                    moves: Array.isArray(g.moves) ? g.moves : [],
                    startFen: g.startFen,
                    finalFen: g.fen,
                    white: g.whitePlayerDisplayName || g.whitePlayerUsername || 'White',
                    black: g.blackPlayerDisplayName || g.blackPlayerUsername || 'Black',
                    result: g.result,
                    orientation: isWhite ? 'white' : 'black',
                  });
                  return (
                    <tr key={i}>
                      <td>{fmtDate(g.finishedAt)}</td>
                      <td>{g.tournamentId?.name || '—'}</td>
                      <td>{isWhite ? tr('⬜ White') : tr('⬛ Black')}</td>
                      <td>{opponent}</td>
                      <td className={resultClass}>{resultLabel}</td>
                      <td>{tc}</td>
                      <td>
                        <button className="csd-watch-btn" onClick={watchGame} title={tr("Replay this game")}>
                          {tr("▶ Watch")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>)}

        {/* ── Study / Test results ───── */}
        {activityTab === 'studies' && (
          testResults.length === 0 ? (
          <div className="coach-empty">{tr("No studies in the last 30 days.")}</div>
        ) : (
          <div className="csd-table-wrap">
            <table className="csd-table">
              <thead>
                <tr>
                  <th>{tr("Date")}</th>
                  <th>{tr("Study")}</th>
                  <th>{tr("Chapter")}</th>
                  <th>{tr("Solved")}</th>
                  <th>{tr("Accuracy")}</th>
                  <th>{tr("Points")}</th>
                  <th>{tr("Time")}</th>
                </tr>
              </thead>
              <tbody>
                {testResults.map((r, i) => {
                  const acc = r.puzzlesAttempted > 0 ? Math.round((r.puzzlesSolved / r.puzzlesAttempted) * 100) : null;
                  return (
                    <tr key={i}>
                      <td>{fmtDate(r.createdAt)}</td>
                      <td>{r.studyId?.title || '—'}</td>
                      <td>{r.chapterId?.title || '—'}</td>
                      <td>{r.puzzlesSolved}/{r.totalPuzzles}</td>
                      <td>
                        {acc != null ? (
                          <span className={`acc-pill ${acc >= 80 ? 'acc-high' : acc >= 50 ? 'acc-mid' : 'acc-low'}`}>
                            {acc}%
                          </span>
                        ) : '—'}
                      </td>
                      <td>{r.totalPoints}/{r.maxPoints}</td>
                      <td>{fmtTime(r.totalTime)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

        {/* ── Assignments ────────────── */}
        {activityTab === 'assignments' && (<>
          {!embedded && (
            <div className="csd-tab-hint">
              <Link to="/coach/assignments" className="btn-ghost">{tr("＋ New assignment")}</Link>
            </div>
          )}
          {assignments.length === 0 ? (
          <div className="coach-empty">{tr("No assignments yet for this student.")}</div>
        ) : (
          <div className="coach-assignment-list">
            {assignments.map(a => {
              const mine = a.completions?.find(c => String(c.studentId) === String(student?._id));
              return (
                <div key={a._id} className="coach-assignment-row">
                  <div>
                    <div className="assign-title">{a.title}</div>
                    <div className="assign-meta">
                      {a.assignmentType.replace('_', ' ')}
                      {a.targetCount ? tr(" · {targetCount} puzzles", { targetCount: a.targetCount }) : ''}
                      {a.dueDate ? tr(" · due {v0}", { v0: new Date(a.dueDate).toLocaleDateString() }) : ''}
                    </div>
                  </div>
                  <div className="assign-status">
                    <span className={`pill pill-${mine?.status || 'assigned'}`}>
                      {mine?.status || 'assigned'}
                    </span>
                    {mine?.progress != null && <span className="prog">{Math.round(mine.progress)}%</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>)}
          </section>
      </div>

      {arenaGamePopup && (
        <ArenaGameReplayModal
          moves={arenaGamePopup.moves}
          startFen={arenaGamePopup.startFen}
          finalFen={arenaGamePopup.finalFen}
          white={arenaGamePopup.white}
          black={arenaGamePopup.black}
          result={arenaGamePopup.result}
          orientation={arenaGamePopup.orientation}
          onClose={() => setArenaGamePopup(null)}
        />
      )}

      {showFullReport && streakReport?.payload && (
        <FullReportModal
          report={streakReport}
          studentName={link?.studentName || student?.displayName || student?.username || tr('this student')}
          onClose={() => setShowFullReport(false)}
        />
      )}
    </div>
  );
}

/**
 * The student's whole practice report, for the coach.
 *
 * The section above is a triage summary — enough to spot who needs attention.
 * This is everything the STUDENT sees, which is what a coach actually needs when
 * preparing a lesson: which endgames were reached and lost, the openings, the
 * clock, the motifs behind the mistakes, and the report-over-report table.
 * All of it was already in the payload and simply never rendered here.
 */
function FullReportModal({ report, studentName, onClose }) {
  const p = report.payload || {};
  const phases = p.phases || {};
  const games = p.games || {};
  // The SAME read-side repairs the student's own report page applies. Without
  // these the coach saw a different report from their student for any payload
  // written before the current builder: "Unknown" openings, one row per
  // variation, one-game openings, and no comparison table at all.
  const openings = viewOpenings(p);
  const comparison = viewComparison(report);
  const cols = comparison.columns || [];

  // Escape to close — a coach flicking through students should not have to aim.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const pct = (v) => (v == null ? '—' : `${v}%`);

  return (
    <div className="csd-modal-back" onClick={onClose} role="dialog" aria-modal="true">
      <div className="csd-modal" onClick={e => e.stopPropagation()}>
        <div className="csd-modal-head">
          <div>
            <h2>{tr("Practice report —")} {studentName}</h2>
            <span className="csd-muted">
              {fmtDate(report.periodStart)} – {fmtDate(report.periodEnd)} ·
              {' '}{report.gamesAnalysed} {tr("of")} {report.gamesFound} {tr("games analysed")}
            </span>
          </div>
          <button type="button" className="csd-modal-x" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>

        <div className="csd-modal-body">
          {p.verdict?.text && <p className="csd-verdict">🎯 {p.verdict.text}</p>}

          {/* Phases, in full: accuracy AND the error counts behind it. */}
          <h3 className="csd-modal-h3">{tr("Accuracy by phase")}</h3>
          <div className="csd-fr-phases">
            {['opening', 'middlegame', 'endgame'].map(k => {
              const ph = phases[k] || {};
              const weak = weakestPhaseOf(phases) === k;
              return (
                <div key={k} className={`csd-fr-phase${weak ? ' is-weak' : ''}`}>
                  <div className="csd-fr-phase-name">{k}</div>
                  <div className="csd-fr-phase-acc" style={{ color: accColor(ph.accuracy) }}>
                    {pct(ph.accuracy)}
                  </div>
                  <div className="csd-fr-phase-moves">{ph.moves || 0} {tr("moves")}</div>
                  <div className="csd-fr-err"><span>{tr("Blunders")}</span><b>{ph.blunders || 0}</b></div>
                  <div className="csd-fr-err"><span>{tr("Mistakes")}</span><b>{ph.mistakes || 0}</b></div>
                  <div className="csd-fr-err"><span>{tr("Inaccuracies")}</span><b>{ph.inaccuracies || 0}</b></div>
                  {weak && <div className="csd-fr-weak">{tr("Weakest phase")}</div>}
                </div>
              );
            })}
          </div>

          {/* Defence — including the collapses, which the summary omitted. */}
          {p.defence?.opportunities > 0 && (
            <>
              <h3 className="csd-modal-h3">{tr("How they defend")}</h3>
              <div className="csd-fr-stats">
                <Stat2 label={tr("Difficult positions")} v={p.defence.opportunities} />
                <Stat2 label={tr("Saved or held")} good
                  v={(p.defence.recovered || 0) + (p.defence.turnedAround || 0) + (p.defence.held || 0)} />
                <Stat2 label={tr("Collapsed")} bad v={p.defence.collapsed || 0} />
                <Stat2 label={tr("Defensive score")} v={pct(p.defence.defensiveScore)} />
                <Stat2 label={tr("Avg. resistance")}
                  v={p.defence.avgResistanceMoves != null ? tr("{avgResistanceMoves} moves", { avgResistanceMoves: p.defence.avgResistanceMoves }) : '—'} />
              </div>
            </>
          )}

          {(p.endgames || []).length > 0 && (
            <>
              <h3 className="csd-modal-h3">{tr("Endgames reached")}</h3>
              <div className="csd-fr-scroll">
                <table className="csd-fr-table">
                  <thead><tr><th>{tr("Endgame")}</th><th>{tr("Reached")}</th><th>W</th><th>D</th><th>L</th><th>{tr("Score")}</th></tr></thead>
                  <tbody>
                    {p.endgames.map((e, i) => (
                      <tr key={i}>
                        <th scope="row">{e.type}</th>
                        {/* `played`, not `reached` — endgameSummary() emits
                            played, so `reached` rendered an empty column. */}
                        <td>{e.played}</td><td>{e.wins}</td><td>{e.draws}</td><td>{e.losses}</td>
                        <td className={e.score < 40 ? 'csd-bad' : e.score > 60 ? 'csd-good' : ''}>{pct(e.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {openings.length > 0 && (
            <>
              <h3 className="csd-modal-h3">{tr("Openings played")}</h3>
              <div className="csd-fr-scroll">
                <table className="csd-fr-table">
                  <thead><tr><th>{tr("Opening")}</th><th>{tr("Side")}</th><th>{tr("Games")}</th><th>W</th><th>D</th><th>L</th><th>{tr("Score")}</th></tr></thead>
                  <tbody>
                    {openings.map((o, i) => (
                      <tr key={i}>
                        <th scope="row">{o.opening}</th>
                        <td>{o.side === 'white' ? 'White' : o.side === 'black' ? 'Black' : '—'}</td>
                        <td>{o.games}</td><td>{o.wins}</td><td>{o.draws}</td><td>{o.losses}</td>
                        <td className={o.score < 40 ? 'csd-bad' : o.score > 60 ? 'csd-good' : ''}>{pct(o.score)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {(p.momentThemes || []).length > 0 && (
            <>
              <h3 className="csd-modal-h3">{tr("Patterns they missed")}</h3>
              <div className="csd-fr-motifs">
                {p.momentThemes.slice(0, 10).map(t => (
                  <span key={t.theme} className="csd-fr-motif">
                    {String(t.theme).replace(/_/g, ' ')} <b>{t.count}</b>
                  </span>
                ))}
              </div>
            </>
          )}

          {p.timePressure?.hasClockData && (
            <>
              <h3 className="csd-modal-h3">{tr("The clock")}</h3>
              <div className="csd-fr-stats">
                <Stat2 label={tr("Moves with time")} v={p.timePressure.normalMoves} />
                <Stat2 label={tr("Moves under a minute")} v={p.timePressure.pressuredMoves} />
              </div>
              {p.timePressure.avgDropPressured > p.timePressure.avgDropNormal * 1.5 && (
                <p className="csd-muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                  Their play falls off sharply when the clock runs low — a time-management
                  problem rather than a chess one.
                </p>
              )}
            </>
          )}

          {/* The measures table. With more than one report it shows the trend;
              with one it is still the fullest set of figures on the page, so it
              renders either way rather than being hidden from any coach whose
              student has only earned their first. */}
          {cols.length > 0 && (
            <>
              <h3 className="csd-modal-h3">
                {cols.length > 1 ? tr('Report over report') : tr('All measures')}
              </h3>
              <div className="csd-fr-scroll">
                <table className="csd-fr-table">
                  <thead>
                    <tr>
                      <th>{tr("Measure")}</th>
                      {cols.map((c, i) => (
                        <th key={i}>{i === cols.length - 1 ? 'This report' : tr("Report {v0}", { v0: i + 1 })}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* Same measures, in the same order, as the student's own
                        report — a coach and their student discussing "the
                        table" must be looking at the same rows. */}
                    {[
                      ['Puzzles solved', 'puzzles', ''],
                      ['Puzzle accuracy', 'puzzleAccuracy', '%'],
                      ['Best streak', 'bestStreak', ''],
                      ['Days practised', 'daysPractised', ''],
                      ['Games analysed', 'gamesAnalysed', ''],
                      ['Opening', 'opening', '%'],
                      ['Middlegame', 'middlegame', '%'],
                      ['Endgame', 'endgame', '%'],
                      ['Blunders per game', 'blundersPerGame', ''],
                      ['Defensive score', 'defensiveScore', '%'],
                      ['Mistakes found', 'momentsFound', ''],
                      ['Chess Nexus arena', 'arenaGames', ''],
                      ['Lichess + Chess.com', 'externalGames', ''],
                      ['Win rate', 'winRate', '%'],
                      ['Endgames played out', 'endgamesPlayed', ''],
                      ['Chapters completed', 'studies', ''],
                    ].filter(([, f]) => cols.some(c => c[f] != null)).map(([label, f, sfx]) => (
                      <tr key={f}>
                        <th scope="row">{label}</th>
                        {cols.map((c, i) => (
                          <td key={i}>{c[f] == null ? '—' : `${c[f]}${sfx}`}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {(p.suggestions || []).length > 0 && (
            <>
              <h3 className="csd-modal-h3">{tr("Study plan given to this student")}</h3>
              <div className="csd-plan">
                {p.suggestions.map(sg => (
                  <div key={sg.key} className="csd-plan-row">
                    <span className="csd-plan-ic">{sg.icon}</span>
                    <span><b>{sg.title}</b><em>{sg.detail}</em></span>
                  </div>
                ))}
              </div>
            </>
          )}

          <p className="csd-muted" style={{ fontSize: 12, marginTop: 18 }}>
            {tr("This is the same report the student sees.")}
            {games.sampled && tr(" Analysed {analysed} of {found} games this period.", { analysed: games.analysed, found: games.found })}
          </p>
        </div>
      </div>
    </div>
  );
}

function Stat2({ label, v, good, bad }) {
  return (
    <div className="csd-fr-stat">
      <div className={`csd-fr-stat-v${good ? ' csd-good' : ''}${bad ? ' csd-bad' : ''}`}>{v}</div>
      <div className="csd-fr-stat-l">{label}</div>
    </div>
  );
}

// ─── Compact game-analysis report for the coach ───────────────────────────────
// Surfaces the key fields from the shared analysis result (same engine as the
// student's own "Analyze My Games"), summarised for a coach at-a-glance.
function accColor(a) {
  if (a == null) return '#9ca3af';
  return a >= 85 ? '#10b981' : a >= 70 ? '#06b6d4' : a >= 50 ? '#f59e0b' : '#ef4444';
}

function AnalysisReport({ result }) {
  const [selectedGameIndex, setSelectedGameIndex] = useState(null);
  if (!result) return null;
  const totalBlunders = (result.opening?.blunders || 0) + (result.middlegame?.blunders || 0) + (result.endgame?.blunders || 0);

  // Guard against degenerate / tiny samples. With only 1–2 games (especially
  // short ones that ended quickly), the engine sees too few real decisions, so
  // "0 cp loss → Master 2000+ / 100%" is an artefact, not a true rating. We show
  // the numbers but flag them as low-confidence and suppress the ELO claim.
  const gamesN = result.gamesAnalyzed || 0;
  const movesAnalyzed =
    (result.opening?.moveCount || 0) + (result.middlegame?.moveCount || 0) + (result.endgame?.moveCount || 0);
  const lowSample = gamesN < 3 || movesAnalyzed < 20;
  const cp = result.capsScore?.avgCpLoss;
  // Trust the ELO band only with enough data AND a non-degenerate cp-loss reading.
  const eloBandTrustworthy = result.capsScore?.eloBand?.display && !lowSample && !(cp === 0 && movesAnalyzed < 60);

  return (
    <div className="csd-analysis">
      {lowSample && (
        <div className="csd-lowsample">
          {tr("⚠️ Only")} {gamesN} {tr("game")}{gamesN === 1 ? '' : 's'} {tr("analyzed — results are rough.")}
          <InfoTip>
            {movesAnalyzed} {tr("of this player's moves could be analyzed — not enough to judge skill")}
            reliably. Treat accuracy, cp-loss and playstyle as rough indicators, not a true rating.
            Ask the student to play a few more games, then re-analyze.
          </InfoTip>
        </div>
      )}

      {/* Top-line summary */}
      <div className="csd-analysis-top">
        <div className="csd-an-card">
          <span className="csd-an-label">{tr("Games analyzed")}</span>
          <span className="csd-an-val">{gamesN}<span className="csd-an-cap"> {tr("/ 25 max")}</span></span>
        </div>
        <div className="csd-an-card">
          <span className="csd-an-label">{tr("Overall accuracy")}</span>
          <span className="csd-an-val" style={{ color: accColor(result.overallAccuracy) }}>
            {result.overallAccuracy != null ? `${result.overallAccuracy}%` : '—'}
          </span>
        </div>
        <div className="csd-an-card">
          <span className="csd-an-label">{tr("Record (W-D-L)")}</span>
          <span className="csd-an-val">
            <span className="cell-good">{result.wins ?? 0}</span>-
            {result.draws ?? 0}-
            <span className="cell-bad">{result.losses ?? 0}</span>
          </span>
        </div>
        <div className="csd-an-card">
          <span className="csd-an-label">{tr("Blunders")}</span>
          <span className="csd-an-val cell-bad">{totalBlunders}</span>
        </div>
        {result.capsScore?.avgCpLoss != null && (
          <div className="csd-an-card">
            <span className="csd-an-label">{tr("Avg cp lost / move")}<InfoTip>{tr("Centipawns lost per move compared with Stockfish's best move. Lower is better — strong players lose under 30.")}</InfoTip></span>
            <span className="csd-an-val">{result.capsScore.avgCpLoss}</span>
          </div>
        )}
        {result.playstyle?.display && (
          <div className="csd-an-card">
            <span className="csd-an-label">{tr("Playstyle")}</span>
            <span className="csd-an-val csd-an-val-sm">{result.playstyle.display}</span>
          </div>
        )}
      </div>

      {eloBandTrustworthy && (
        <div className="csd-elo-band">
          {tr("Move quality is around")} <strong>{result.capsScore.eloBand.display}</strong> {tr("level")}
          {result.capsScore.eloBand.label ? ` (${result.capsScore.eloBand.label})` : ''}.
        </div>
      )}

      {/* ── Detailed report — same cards as the student's "Analyze My Games" ── */}

      {/* Game phase accuracy (doughnuts) */}
      <h3 className="ga-section-title">{tr("📊 Game Phase Accuracy")}</h3>
      <div className="ga-phase-cards">
        <PhaseCard phase="Opening"    data={result.opening}    icon="♟" />
        <PhaseCard phase="Middlegame" data={result.middlegame} icon="⚔" />
        <PhaseCard phase="Endgame"    data={result.endgame}    icon="👑" />
      </div>

      {/* Recurring patterns / coach takeaways */}
      {Array.isArray(result.patterns) && result.patterns.length > 0 && (
        <div className="csd-patterns">
          <div className="csd-patterns-title">{tr("🔬 Recurring patterns")}</div>
          <ul>
            {result.patterns.map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        </div>
      )}

      {/* Peer comparison */}
      {result.peerComparison && <PeerComparisonCard peerComparison={result.peerComparison} />}

      {/* Endgame type performance */}
      {result.endgameStats && result.endgameStats.length > 0 && (
        <div className="ga-endgame-section">
          <h3 className="ga-section-title">{tr("👑 Endgame Type Performance")}</h3>
          <EndgameStats endgameStats={result.endgameStats} />
        </div>
      )}

      {/* Performance trends across games */}
      {result.trends && result.trends.accuracyPerGame && result.trends.accuracyPerGame.length > 0 && (
        <>
          <h3 className="ga-section-title">{tr("📉 Performance Trends")}</h3>
          <TrendCharts trends={result.trends} />
        </>
      )}

      {/* Per-game breakdown + move-by-move replay */}
      {result.games && result.games.length > 0 && (
        <>
          <h3 className="ga-section-title">{tr("📋 Per-Game Breakdown")}<InfoTip>{tr("Click a game to replay it move by move with full analysis.")}</InfoTip></h3>
          <GameBreakdownTable games={result.games} />
          <div className="ga-game-btns">
            {result.games.map((g, i) => (
              <button
                key={i}
                className={`ga-game-btn${selectedGameIndex === i ? ' active' : ''}`}
                onClick={() => setSelectedGameIndex(i)}
              >
                {tr("Game")} {g.gameNumber}
              </button>
            ))}
          </div>
          {selectedGameIndex !== null && result.games[selectedGameIndex] && (
            <GameReplay
              game={result.games[selectedGameIndex]}
              totalGames={result.games.length}
              onClose={() => setSelectedGameIndex(null)}
              onNext={() => setSelectedGameIndex(prev => prev < result.games.length - 1 ? prev + 1 : prev)}
              onPrev={() => setSelectedGameIndex(prev => prev > 0 ? prev - 1 : prev)}
            />
          )}
        </>
      )}
    </div>
  );
}

