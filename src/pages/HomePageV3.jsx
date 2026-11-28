// pages/HomePageV3.jsx — THE HOMEPAGE ("/") since 2026-11-28. Built as "preview 2"
// (/home-preview-2, which now redirects to /). Previous homepage: pages/backup-homepage-2026-11-28/.
//
// Owner's outline (2026-11-27), in this order:
//   1. Hero + coach dashboard preview, with "Your Chess Academy. Your Rules. ₹0"
//   2. Students, batches, assignments, courses, attendance and fees
//   3. Live classroom with video and a shared chessboard
//   (4. Academy promotion — removed by owner 2026-11-27; the academy strip covers it)
// Every topic said once. Wording rules: "free" — never "free forever", no time
// periods, no "no payment". Shares HomePageV2.css (nx-*) + its own nx3-* bits.
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import SEO from "../components/SEO";
import { useAuth } from "../contexts/AuthContext";
import Sidebar from "../components/Sidebar";
import BookDemoModal from "../components/BookDemoModal";
import "./HomePage.css";
import "./HomePageV2.css";
import "./HomePageV3.css";
import { t as tr } from "../i18n/LanguageContext";

// Classroom feature TITLES, taken from /live-chess-classroom (marketing/LiveClassroomPage.jsx)
// — shown as a running strip under the classroom picture.
const CLASSROOM = [
  ["📹", tr("HD video & screen share")], ["♟️", tr("One shared board")], ["🖱️", tr("Give a student control")],
  ["✏️", tr("Draw on the board")], ["📚", tr("Load content instantly")], ["🤖", tr("Private engine")],
  ["⏳", tr("Waiting room")], ["✋", tr("Raise hand")], ["🎙️", tr("Mic & camera controls")],
  ["📌", tr("One-click homework")], ["📋", tr("Attendance writes itself")], ["💬", tr("Class chat")],
  ["🎯", tr("Activities on the stage")], ["♟️", tr("Play in class")], ["🎲", tr("Simul — play the whole class")],
  ["🏁", tr("Private races & tournaments")], ["♾️", tr("No class-size or clock limits")],
];

// Hero slides (owner, 2026-11-28). Text only — the dashboard picture stays.
const HERO_SLIDES = [
  { id: "coach", dot: tr("For coaches"),
    title: [[tr("Your Chess Academy."), ""], [tr("Your Rules."), ""], ["₹0", "nx3-zero"]], kicker: `♞ ${tr("For chess coaches & academies")}`,
    lead: tr("Students, batches, assignments, courses, attendance, fees and a live classroom — everything you run your coaching with, in one place.") },
  { id: "acad", dot: tr("For academies"),
    title: [[tr("More than one coach?"), ""], [tr("Run the whole academy."), "nx3-acad-em"]], kicker: `🏫 ${tr("For chess academies")}`,
    lead: tr("Invite your coaches and see every coach, student and class on one academy dashboard. Free for up to 10 coaches.") },
];

// Headline pieces: [text, className]. "nx3-zero" = the ₹0 badge.
function HeroTitle({ segments }) {
  return segments.map(([text, cls], i) => (
    <React.Fragment key={i}>{i > 0 && " "}{cls ? <span className={cls}>{text}</span> : text}</React.Fragment>
  ));
}

// Everything a coach gets — shown ONCE, as the running strip under the hero.
const COACH_GETS = [
  ["👥", tr("Students")], ["🗂️", tr("Batches")], ["📝", tr("7 assignment types")], ["📚", tr("Courses")],
  ["📋", tr("Auto attendance")], ["💰", tr("Fee tracking")], ["🎥", tr("Live classroom")], ["🖥️", tr("Screen share")],
  ["♟️", tr("Shared chessboard")], ["⏳", tr("Waiting room")], ["📅", tr("Class schedule")], ["📈", tr("Parent reports")],
  ["💬", tr("Coach ↔ student chat")], ["🏁", tr("Private races & tournaments")], ["🧩", tr("Puzzles in class")],
  ["⚔️", tr("Simuls")], ["🏰", tr("Premium endgames")], ["📖", tr("Opening repertoire")], ["🔍", tr("Blunder library")],
  ["👥", tr("Team Race")], ["🎯", tr("Monthly Focus")], ["🏆", tr("Leaderboards")],
];
// What an ACADEMY gets on top — only features that exist in /academy/*.
const ACADEMY_GETS = [
  ["🎁", tr("Free for up to 10 coaches")], ["👥", tr("100 students per coach")], ["📊", tr("Academy dashboard")],
  ["👨‍🏫", tr("Invite coaches by link or username")], ["✅", tr("Approve coach join requests")],
  ["🏁", tr("Academy-wide races & tournaments")], ["🎨", tr("Your academy name & logo")],
  ["💬", tr("Chat with your coaches")], ["📈", tr("Activity for every coach")], ["🎥", tr("Live classroom for every coach")],
  ["⭐", tr("Every coach gets the full coach plan")], ["🧑‍🏫", tr("Head coach keeps teaching")],
];

// One running strip. `reverse` scrolls the other way so two strips read apart.
function Marquee({ title, items, reverse, tone }) {
  return (
    <section className={`nx3-marquee nx3-marquee-${tone}`} aria-label={title}>
      <div className="nx3-marquee-head">{title}</div>
      <div className="nx3-marquee-viewport">
        <div className={`nx3-marquee-track${reverse ? " is-reverse" : ""}`}>
          {[0, 1].map((copy) => (
            <ul key={copy} className="nx3-marquee-list" aria-hidden={copy === 1 ? "true" : undefined}>
              {items.map(([ic, label]) => (
                <li key={label}><span aria-hidden="true">{ic}</span>{label}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}

// Testimonial avatar initials + rotating accent (same look as the current homepage).
const QUOTE_AV_CLASSES = ["", "v", "w"];
function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
}

// Round DOWN and add "+": 7 → "7", 38 → "30+", 376 → "370+", 5432 → "5.4K+",
// 23800 → "23K+", 1.25M → "1.2M+". Never rounds up, so it never overstates.
function floorPlus(n) {
  if (n < 10) return String(n);
  if (n < 1000) { const f = Math.floor(n / 10) * 10; return f === n ? String(n) : `${f}+`; }
  if (n < 1e4) return `${(Math.floor(n / 100) / 10).toString()}K+`;
  if (n < 1e6) return `${Math.floor(n / 1000)}K+`;
  return `${(Math.floor(n / 1e5) / 10).toString()}M+`;
}

// 12400 → "12.4k", 1500000 → "1.5M"
function compact(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1e4) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, "")}k`;
  return n.toLocaleString();
}

// Counts a stat up from 0 the first time it scrolls into view (≈1.2 s, ease-out).
// Reduced-motion users (and browsers without IntersectionObserver) get the final
// number straight away.
function CountUp({ value, format }) {
  const ref = useRef(null);
  const [n, setN] = useState(value);
  useEffect(() => {
    const el = ref.current;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduce || typeof IntersectionObserver === "undefined") { setN(value); return undefined; }
    setN(0);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / 1200);
        setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <span ref={ref} className="hp-stat-value">{format(n)}</span>;
}

export default function HomePageV3() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [demoOpen, setDemoOpen] = useState(false);
  // Real numbers from GET /api/public/homepage-stats (cached 10 min on the server).
  const [stats, setStats] = useState(null);
  // Admin-featured testimonials (Admin → Testimonials → ★ Feature on homepage).
  // REAL ones only — no placeholders; the section hides when there are none.
  const [quotes, setQuotes] = useState([]);
  const rootRef = useRef(null);
  // Hero slide: auto-advances every 5 s (no hover pause — the hero fills the
  // screen, so the pointer is nearly always on it). Reduced-motion users don't
  // auto-advance; they switch with the dots.
  const [slide, setSlide] = useState(0);
  const [prevSlide, setPrevSlide] = useState(-1); // the one animating OUT
  const goSlide = (i) => { if (i === slide) return; setPrevSlide(slide); setSlide(i); };
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return undefined;
    const id = setTimeout(() => { setPrevSlide(slide); setSlide((slide + 1) % HERO_SLIDES.length); }, 5000);
    return () => clearTimeout(id);
  }, [slide]);
  const slideCls = (i) => `nx3-slide${i === slide ? " is-on" : i === prevSlide ? " is-out" : ""}`;

  // Scroll reveal: every .nx3-reveal block fades/rises in once as it enters the
  // screen. Content is only hidden after JS adds .nx3-anim to the root, so the
  // page is never blank without JS; reduced-motion users skip it (CSS).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return undefined;
    root.classList.add("nx3-anim");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    const watch = () => root.querySelectorAll(".nx3-reveal:not(.is-in)").forEach((el) => io.observe(el));
    watch();
    // testimonials arrive after a fetch — pick up blocks added later
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, []);
  const signedIn = !!(user && user.role !== "guest");
  const goCoach = () => navigate(signedIn ? "/coach/onboarding" : "/login");
  const goPlay = () => navigate(signedIn ? "/puzzles-hub" : "/signup-request");

  useEffect(() => {
    api.get("/api/testimonials/featured").then((r) => setQuotes(Array.isArray(r.data) ? r.data : [])).catch(() => setQuotes([]));
    api.get("/api/public/homepage-stats").then((r) => setStats(r.data || null)).catch(() => setStats(null));
    document.body.classList.add("no-header-padding");
    return () => document.body.classList.remove("no-header-padding");
  }, []);

  return (
    <div className="hp-root nx-root" ref={rootRef}>
      <SEO
        title={tr("Chess Coaching Platform with a Built-In Live Classroom — Free")}
        description={tr("Run your chess academy on Chess Nexus: students, batches, assignments, courses, attendance, fees and a live classroom with video and a shared chessboard. Free for coaches and academies.")}
        canonical="/"
      />
      <div className="hp-bg-layer" />
      <Sidebar user={user} />

      <div className="hp-content nx-content">
        {/* 1 ── HERO + coach dashboard preview ──────────────────────────── */}
        <section className="nx-hero nx3-hero nx3-fx-flip">
          <div className="nx-board-bg" aria-hidden="true" />
          {/* Rotating hero (owner, 2026-11-28): slide 1 = coaches, slide 2 =
              academies. Every slide sits in the SAME grid cell (stack), so the
              hero never changes height; the active one fades/rises in. Only
              slide 1's headline is the page <h1>. */}
          <div className="nx3-stack nx3-title-stack">
            {HERO_SLIDES.map((sl, i) => {
              const Tag = i === 0 ? "h1" : "p";
              return (
                <Tag key={sl.id} className={`nx3-title nx3-title-wide ${slideCls(i)}`} aria-hidden={i === slide ? undefined : "true"}>
                  <HeroTitle segments={sl.title} />
                </Tag>
              );
            })}
          </div>
          <div className="nx3-hero-grid">
            <div className="nx3-hero-copy">
              <div className="nx3-stack">
                {HERO_SLIDES.map((sl, i) => (
                  <div key={sl.id} className={slideCls(i)} aria-hidden={i === slide ? undefined : "true"}>
                    <span className={`nx-kicker${sl.id === "acad" ? " nx3-kicker-acad" : ""}`}>{sl.kicker}</span>
                    <p className="nx3-lead">{sl.lead}</p>
                    <div className="nx-door-btns">
                      {/* "Onboard now", not "...free": the ₹0 above already says it. */}
                      <button type="button" className={`nx-btn ${sl.id === "acad" ? "nx-btn-acad" : "nx-btn-primary"} nx3-btn-lg`} onClick={goCoach}>{tr("Onboard now")}</button>
                      {sl.id === "acad"
                        ? <Link to="/chess-academy-software" className="nx-btn nx-btn-ghost nx3-btn-lg">{tr("How academies work")}</Link>
                        : <button type="button" className="nx-btn nx-btn-ghost nx3-btn-lg" onClick={() => setDemoOpen(true)}>{tr("Book a demo")}</button>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="nx3-dots" role="tablist" aria-label={tr("Hero slides")}>
                {HERO_SLIDES.map((sl, i) => (
                  <button key={sl.id} type="button" role="tab" aria-selected={i === slide} aria-label={sl.dot}
                    className={`nx3-dot${i === slide ? " is-on" : ""}`} onClick={() => goSlide(i)} />
                ))}
              </div>
            </div>
            <div className="nx3-hero-shot">
              <div className="nx-shot nx3-tilt">
                <img src="/Screenshot 2026-07-11 142338.png" alt={tr("Chess Nexus coach dashboard with students, assignments and activity charts")} loading="eager" />
              </div>
              <span className="nx3-badge"><i />{tr("Your coach dashboard")}</span>
            </div>
          </div>

          {/* Stats strip — same design as the current homepage, but REAL numbers
              from GET /api/public/homepage-stats, rounded DOWN with "+" (38 coaches
              → "30+"). Zero/missing stats hide; the strip hides if stats fail. */}
          {(() => {
            if (!stats) return null;
            const items = [
              { ic: "🎓", v: stats.coaches, l: tr("Coaches") },
              { ic: "🧑‍🤝‍🧑", v: stats.activePlayers30d, l: tr("Active Players") },
              { ic: "🧩", v: stats.puzzlesSolvedTotal, l: tr("Puzzles Solved") },
              { ic: "🏆", v: stats.tournamentsHeld, l: tr("Tournaments Held") },
              { ic: "⚡", v: stats.onlineNow, l: tr("Online now"), exact: true },
            ].filter((x) => Number(x.v) > 0);
            if (!items.length) return null;
            return (
              <div className="hp-stats-bar nx3-statsbar">
                {items.map((x, i) => (
                  <React.Fragment key={x.l}>
                    {i > 0 && <div className="hp-stat-divider" />}
                    <div className="hp-stat-item">
                      <span className="hp-stat-icon" aria-hidden="true">{x.ic}</span>
                      <div className="hp-stat-text">
                        <CountUp value={Number(x.v)} format={x.exact ? compact : floorPlus} />
                        <span className="hp-stat-label">{x.l}</span>
                      </div>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            );
          })()}
        </section>

        {/* 1b ── two running strips: individual coaches, then academies ───── */}
        <div className="nx3-marquees nx3-reveal">
          <Marquee tone="coach" title={tr("👤 What individual coaches get")} items={COACH_GETS} />
          <Marquee tone="acad" title={tr("🏫 What academies get")} items={ACADEMY_GETS} reverse />
        </div>

        {/* 2 ── TWO PATHS: coach / player (one button each) ────────────────
            Replaced the "Run your coaching" 6-card grid (owner, 2026-11-27): the
            running coach strip above already lists those tools. */}
        <section className="nx-hero nx3-paths nx3-reveal">
          <div className="nx-board-bg" aria-hidden="true" />
          <span className="nx-kicker">♞ Chess Nexus</span>
          <h2 className="nx-title nx3-paths-title">{tr("Where chess is")} <em>{tr("taught, practised and played.")}</em></h2>
          <p className="nx-lead">{tr("A free home for chess coaches and their academies — and for every player who wants to get better.")}</p>
          <div className="nx-doors nx3-doors">
            <div className="nx-door nx-door-coach">
              <div className="nx-door-head"><span className="nx-door-ic">🎓</span><h2>{tr("I'm a coach")}</h2></div>
              <p>{tr("Students, assignments, courses, attendance and a live classroom — in one place.")}</p>
              <div className="nx-door-btns">
                <button type="button" className="nx-btn nx-btn-primary" onClick={goCoach}>{tr("Onboard as a coach")}</button>
              </div>
            </div>
            <div className="nx-door nx-door-play">
              <div className="nx-door-head"><span className="nx-door-ic">♟️</span><h2>{tr("I play chess")}</h2></div>
              <p>{tr("Puzzles, races, tournaments, games with friends and analysis that explains your mistakes. Free, no ads.")}</p>
              <div className="nx-door-btns">
                <button type="button" className="nx-btn nx-btn-play" onClick={goPlay}>{tr("Start to improve")}</button>
              </div>
            </div>
          </div>
        </section>

        {/* 3 ── LIVE CLASSROOM ───────────────────────────────────────────── */}
        <section className="nx-section nx3-live nx3-reveal">
          <div className="nx3-live-head">
            <span className="nx-eyebrow nx-eyebrow-live"><i />{tr("Classroom · built in")}</span>
            <h2 className="nx-h2">{tr("Teach live with video and a shared chessboard.")}</h2>
          </div>
          <div className="nx-shot nx-shot-live nx3-live-shot">
            <img src="/features/homepageslide.png" alt={tr("Chess Nexus live classroom — a coach teaching students with video and a shared board")} loading="lazy" />
          </div>
          <Marquee tone="live" title={tr("🎥 Inside the classroom")} items={CLASSROOM} />
          <Link to="/live-chess-classroom" className="nx-link">{tr("See the classroom →")}</Link>
        </section>


        {/* 4 ── TESTIMONIALS (same design as the current homepage, real only) ── */}
        {quotes.length > 0 && (
          <section className="nx3-quotes nx3-reveal">
            <div className="hp-showcase-head" style={{ marginBottom: 20 }}>
              <span className="hp-showcase-eyebrow"><span className="hp-showcase-dot" />{tr("Loved by players")}</span>
              <h2 className="hp-showcase-title">{tr("What our players say.")}</h2>
            </div>
            <div className="hp-quotes-wrap">
              <button type="button" className="hp-quotes-arrow" aria-label={tr("Scroll left")}
                onClick={() => document.getElementById("nx3Quotes")?.scrollBy({ left: -340, behavior: "smooth" })}>
                <svg viewBox="0 0 24 24" fill="none"><path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <div className="hp-quotes" id="nx3Quotes">
                {quotes.map((q, i) => {
                  const name = q.displayName || q.username || tr("Player");
                  const stars = Math.max(1, Math.min(5, Number(q.rating) || 5));
                  return (
                    <figure key={(q.username || "") + i} className="hp-glass hp-quote">
                      <div className="hp-quote-stars" aria-label={tr("{n} out of 5", { n: stars })}>{"★".repeat(stars)}</div>
                      <blockquote>{q.text}</blockquote>
                      <figcaption className="hp-quote-who">
                        <span className={`hp-quote-av ${QUOTE_AV_CLASSES[i % QUOTE_AV_CLASSES.length]}`}>{initials(name)}</span>
                        <span className="hp-quote-nm"><span className="n">{name}</span><span className="s">★ {stars}/5</span></span>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
              <button type="button" className="hp-quotes-arrow next" aria-label={tr("Scroll right")}
                onClick={() => document.getElementById("nx3Quotes")?.scrollBy({ left: 340, behavior: "smooth" })}>
                <svg viewBox="0 0 24 24" fill="none"><path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>
          </section>
        )}
      </div>

      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
