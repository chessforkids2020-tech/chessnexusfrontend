// pages/HomePageV2.jsx — PREVIEW of the redesigned homepage (route /home-preview).
//
// Owner's brief (2026-11-27): the homepage is the first impression — it must be
// attractive and say everything CLEARLY and SHORTLY. The old page repeated the
// coach features four times and "free / no card" about six times.
//
// Structure — every topic said ONCE:
//   1. Hero: one line + two doors (I'm a coach / I play chess)
//   2. For coaches: dashboard screenshot + the core tools
//   3. Live classroom: screenshot + 4 points
//   4. Academies: one compact band (free up to 10 coaches)
//   5. For players: puzzle of the day + live contests + 3 tiles
//   6. Real reviews (only if featured) + one closing call to action
//
// Honesty rules: no placeholder testimonials, no invented "active players" or
// stat counters. Wording rules (coach/academy promos): say "free" — never "free
// forever", no time periods, no "no payment".
//
// Reuses the old page's outer layout classes (hp-root/hp-content: sidebar offset
// + breakpoints) from HomePage.css; everything new is in HomePageV2.css (nx-*).
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import SEO from "../components/SEO";
import { useAuth } from "../contexts/AuthContext";
import Sidebar from "../components/Sidebar";
import HomepagePuzzle from "../components/HomepagePuzzle";
import BookDemoModal from "../components/BookDemoModal";
import "./HomePage.css";
import "./HomePageV2.css";
import { t as tr } from "../i18n/LanguageContext";

// ── Live contests (same logic as the old homepage) ───────────────────────────
const IST_OFFSET_MS = (5 * 60 + 30) * 60000;
function parseIstMs(dateStr, timeValue) {
  const [yy, mo, dd] = dateStr.split("-").map(Number);
  const [hh, mm] = timeValue.split(":").map(Number);
  return Date.UTC(yy, mo - 1, dd, hh, mm) - IST_OFFSET_MS;
}
function expandItemDates(item) {
  if (!item.isRecurring) return item.dates || [];
  const dates = [];
  const now = Date.now();
  for (let i = -1; i < 14; i++) {
    const utcMs = now + i * 86400000;
    const dow = new Date(utcMs + IST_OFFSET_MS).getUTCDay();
    const rd = item.recurringDays || [];
    if (rd.length === 0 || rd.includes(dow)) {
      const d = new Date(utcMs + IST_OFFSET_MS);
      dates.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`);
    }
  }
  return dates;
}
function nextOccurrence(item) {
  const now = Date.now();
  const dur = (item.durationMinutes || 60) * 60000;
  const sorted = expandItemDates(item).sort();
  for (const d of sorted) { const s = parseIstMs(d, item.timeUTC); if (now >= s && now < s + dur) return { target: s + dur, isLive: true }; }
  for (const d of sorted) { const s = parseIstMs(d, item.timeUTC); if (s > now) return { target: s, isLive: false }; }
  return null;
}
const CONTESTS = [
  { types: ["arena_race"], icon: "🧩", name: tr("Arena Race"), route: "/arena" },
  { types: ["team_race"], icon: "👥", name: tr("Team Race"), route: "/team-race" },
  { types: ["arena_tournament", "team_tournament", "chess960", "bullet_blitz_marathon"], icon: "🏆", name: tr("Arena Tournament"), route: "/arenatournament" },
  { types: ["monthly_focus"], icon: "🎯", name: tr("Monthly Focus"), route: "/monthly-focus" },
];
function buildContests(data) {
  return CONTESTS.map((c) => {
    let best = null;
    for (const item of (Array.isArray(data) ? data : []).filter((i) => c.types.includes(i.activityType))) {
      const occ = nextOccurrence(item);
      if (!occ) continue;
      if (!best || (occ.isLive && !best.isLive) || (occ.isLive === best.isLive && occ.target < best.target)) best = occ;
    }
    return { ...c, occ: best };
  });
}
function readCached() {
  try { const raw = localStorage.getItem("homepageScheduleCache"); return buildContests(raw ? JSON.parse(raw) : null); }
  catch { return buildContests(null); }
}
function Countdown({ target }) {
  const calc = () => {
    const diff = Math.max(0, target - Date.now());
    const h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000);
    return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s).padStart(2, "0")}s`;
  };
  const [t, setT] = useState(calc);
  useEffect(() => { const id = setInterval(() => setT(calc()), 1000); return () => clearInterval(id); }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="nx-contest-time">{t}</span>;
}

// ── Content (said once) ──────────────────────────────────────────────────────
const COACH_TOOLS = [
  { ic: "👥", t: tr("Students, batches & fees"), d: tr("Your roster in batches, with fee tracking and private notes.") },
  { ic: "📝", t: tr("Assignments"), d: tr("7 types — puzzles, studies, Puzzle Rush, positions vs Stockfish.") },
  { ic: "📚", t: tr("Courses"), d: tr("Build a syllabus from studies, videos, master games and endgames.") },
  { ic: "📅", t: tr("Schedule & attendance"), d: tr("Weekly class slots in every student's timezone.") },
  { ic: "📈", t: tr("Parent reports"), d: tr("One shareable progress link per student — no login needed.") },
  { ic: "💬", t: tr("Coach ↔ student chat"), d: tr("Message one student or a whole batch.") },
];
const CLASSROOM_POINTS = [
  tr("HD video and one shared board the whole class follows"),
  tr("Hand a student the board — they play the move"),
  tr("Waiting room, and attendance marks itself as students join"),
  tr("Puzzles, games vs the class and simuls — live"),
];
const PLAYER_TILES = [
  { img: "/features/puzzleshub.png", t: tr("Puzzles"), d: tr("Daily puzzles and every training mode"), to: "/puzzles-hub" },
  { img: "/features/racehub.png", t: tr("Races"), d: tr("Race other players on tactics"), to: "/race" },
  { img: "/features/playwithfriends.png", t: tr("Play with friends"), d: tr("Send a link and play — voice chat included"), to: "/play" },
];

export default function HomePageV2() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [contests, setContests] = useState(readCached);
  const [quotes, setQuotes] = useState([]);
  const [demoOpen, setDemoOpen] = useState(false);
  const signedIn = !!(user && user.role !== "guest");

  useEffect(() => {
    api.get("/api/schedule")
      .then(({ data }) => { try { localStorage.setItem("homepageScheduleCache", JSON.stringify(data)); } catch { /* */ } setContests(buildContests(data)); })
      .catch(() => {});
    api.get("/api/testimonials/featured")
      .then((r) => setQuotes(Array.isArray(r.data) ? r.data : []))
      .catch(() => setQuotes([]));
    document.body.classList.add("no-header-padding");
    return () => document.body.classList.remove("no-header-padding");
  }, []);

  const goCoach = () => navigate(signedIn ? "/coach/onboarding" : "/login");
  const goPlay = () => navigate(signedIn ? "/play" : "/signup-request");

  return (
    <div className="hp-root nx-root">
      <SEO
        title={tr("Chess Coaching Platform with a Built-In Live Classroom — Free")}
        description={tr("Chess Nexus: free coaching software for chess coaches and academies — live classroom, assignments, courses, attendance and parent reports. Players get puzzles, races, tournaments and game analysis, with no ads.")}
        canonical="/"
      />
      <div className="hp-bg-layer" />
      <Sidebar user={user} />

      <div className="hp-content nx-content">
        {/* 1 ── HERO + two doors ─────────────────────────────────────────── */}
        <section className="nx-hero">
          <div className="nx-board-bg" aria-hidden="true" />
          <span className="nx-kicker">♞ Chess Nexus</span>
          <h1 className="nx-title">{tr("Where chess is")} <em>{tr("taught, practised and played.")}</em></h1>
          <p className="nx-lead">{tr("A free home for chess coaches and their academies — and for every player who wants to get better.")}</p>

          <div className="nx-doors">
            <div className="nx-door nx-door-coach">
              <div className="nx-door-head"><span className="nx-door-ic">🎓</span><h2>{tr("I'm a coach")}</h2></div>
              <p>{tr("Students, assignments, courses, attendance and a live classroom — in one place. Free, for coaches and academies.")}</p>
              <div className="nx-door-btns">
                <button type="button" className="nx-btn nx-btn-primary" onClick={goCoach}>{tr("Start coaching free")}</button>
                <button type="button" className="nx-btn nx-btn-ghost" onClick={() => setDemoOpen(true)}>{tr("Book a demo")}</button>
              </div>
            </div>
            <div className="nx-door nx-door-play">
              <div className="nx-door-head"><span className="nx-door-ic">♟️</span><h2>{tr("I play chess")}</h2></div>
              <p>{tr("Puzzles, races, tournaments, games with friends and analysis that explains your mistakes. Free, no ads.")}</p>
              <div className="nx-door-btns">
                <button type="button" className="nx-btn nx-btn-play" onClick={goPlay}>{signedIn ? tr("Play now") : tr("Join free")}</button>
                <a className="nx-btn nx-btn-ghost" href="#players">{tr("Try a puzzle")}</a>
              </div>
            </div>
          </div>
        </section>

        {/* 2 ── FOR COACHES ──────────────────────────────────────────────── */}
        <section className="nx-section nx-split">
          <div className="nx-shot">
            <img src="/Screenshot 2026-07-11 142338.png" alt={tr("Chess Nexus coach dashboard with students, assignments and activity charts")} loading="lazy" />
          </div>
          <div className="nx-split-tx">
            <span className="nx-eyebrow">{tr("For coaches")}</span>
            <h2 className="nx-h2">{tr("Everything you run your coaching with.")}</h2>
            <div className="nx-tools">
              {COACH_TOOLS.map((f) => (
                <div key={f.t} className="nx-tool">
                  <span className="nx-tool-ic" aria-hidden="true">{f.ic}</span>
                  <div><h3>{f.t}</h3><p>{f.d}</p></div>
                </div>
              ))}
            </div>
            <Link to="/chess-coaching" className="nx-link">{tr("See everything coaches get →")}</Link>
          </div>
        </section>

        {/* 3 ── LIVE CLASSROOM ───────────────────────────────────────────── */}
        <section className="nx-section nx-split nx-split-rev">
          <div className="nx-split-tx">
            <span className="nx-eyebrow nx-eyebrow-live"><i />{tr("Live classroom · built in")}</span>
            <h2 className="nx-h2">{tr("Teach live — no Zoom needed.")}</h2>
            <ul className="nx-points">
              {CLASSROOM_POINTS.map((p) => <li key={p}>{p}</li>)}
            </ul>
            <Link to="/live-chess-classroom" className="nx-link">{tr("Tour the live classroom →")}</Link>
          </div>
          <div className="nx-shot nx-shot-live">
            <img src="/features/homepageslide.png" alt={tr("Chess Nexus live classroom — a coach teaching students with video and a shared board")} loading="lazy" />
          </div>
        </section>

        {/* 4 ── ACADEMIES ────────────────────────────────────────────────── */}
        <section className="nx-band">
          <span className="nx-band-ic" aria-hidden="true">🏫</span>
          <div className="nx-band-tx">
            <h2>{tr("Running an academy? Free for up to 10 coaches.")}</h2>
            <p>{tr("Invite your coaches and see every coach, student and class on one dashboard — while you keep teaching your own students.")}</p>
          </div>
          <Link to="/chess-academy-software" className="nx-btn nx-btn-ghost nx-band-btn">{tr("How academies work")}</Link>
        </section>

        {/* 5 ── FOR PLAYERS ──────────────────────────────────────────────── */}
        <section className="nx-section" id="players">
          <span className="nx-eyebrow">{tr("For players")}</span>
          <h2 className="nx-h2">{tr("Train, race and play — free, no ads.")}</h2>
          <div className="nx-play">
            <div className="nx-card nx-puzzle">
              <div className="nx-card-head">{tr("Puzzle of the day")} <span>{tr("· no sign-up needed")}</span></div>
              <HomepagePuzzle />
            </div>
            <div className="nx-play-side">
              <div className="nx-card nx-contests">
                <div className="nx-card-head">🔥 {tr("Live contests")}</div>
                {contests.map((c) => (
                  <button key={c.name} type="button" className={`nx-contest${c.occ?.isLive ? " is-live" : ""}`}
                    onClick={() => navigate(c.route)} disabled={!c.occ}>
                    <span className="nx-contest-ic" aria-hidden="true">{c.icon}</span>
                    <span className="nx-contest-name">{c.name}{c.occ?.isLive && <b className="nx-live">{tr("LIVE")}</b>}</span>
                    {c.occ
                      ? <span className="nx-contest-when">{c.occ.isLive ? tr("ends in") : tr("starts in")} <Countdown target={c.occ.target} /></span>
                      : <span className="nx-contest-when">{tr("No schedule")}</span>}
                  </button>
                ))}
              </div>
              <div className="nx-tiles">
                {PLAYER_TILES.map((p) => (
                  <Link key={p.t} to={p.to} className="nx-tile">
                    <img src={p.img} alt="" loading="lazy" />
                    <div><h3>{p.t}</h3><p>{p.d}</p></div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6 ── REVIEWS (real only) + CLOSING CTA ────────────────────────── */}
        {quotes.length > 0 && (
          <section className="nx-section">
            <span className="nx-eyebrow">{tr("From our players and coaches")}</span>
            <div className="nx-quotes">
              {quotes.slice(0, 6).map((q, i) => (
                <figure key={(q.username || "") + i} className="nx-quote">
                  <div className="nx-stars" aria-label={tr("{n} out of 5", { n: q.rating })}>{"★".repeat(Math.max(1, Math.min(5, Number(q.rating) || 5)))}</div>
                  <blockquote>{q.text}</blockquote>
                  <figcaption>{q.displayName || q.username}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        <section className="nx-final">
          <h2>{tr("Free for every coach. Fun for every player.")}</h2>
          <div className="nx-door-btns nx-final-btns">
            <button type="button" className="nx-btn nx-btn-primary" onClick={goCoach}>{tr("Start coaching free")}</button>
            <button type="button" className="nx-btn nx-btn-play" onClick={goPlay}>{signedIn ? tr("Play now") : tr("Join free")}</button>
          </div>
        </section>
      </div>

      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
