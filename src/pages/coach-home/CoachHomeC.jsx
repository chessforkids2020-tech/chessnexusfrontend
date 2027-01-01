// /home-preview-c — "Product tour": coach-first homepage that SHOWS the product.
// A big auto-playing tour (6 screens, click any tab), real platform numbers,
// who it's for, a typical-setup comparison, FAQ and a sticky start bar.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";
import SEO from "../../components/SEO";
import Sidebar from "../../components/Sidebar";
import BookDemoModal from "../../components/BookDemoModal";
import { useAuth } from "../../contexts/AuthContext";
import { t as tr } from "../../i18n/LanguageContext";
import { useReveal, useCycle, useCoachCta, FACTS } from "./coachHomeLib";
import { MiniBoard, Faq, Kicker, CountUp } from "./shared";
import "../HomePage.css";
import "../../css/coach-home.css";

const TOUR = [
  { id: "dash", ic: "📊", t: tr("Coach dashboard"), d: tr("Every student, batch and class at a glance — who practised, who is falling behind.") },
  { id: "live", ic: "🎥", t: tr("Live classroom"), d: tr("Video, screen share and one shared board. Hand control to a student, draw arrows, run a simul.") },
  { id: "hw", ic: "📝", t: tr("Assignments"), d: tr("Seven assignment types sent to a whole batch. Completion tracked for you.") },
  { id: "sched", ic: "📅", t: tr("Schedule"), d: tr("Weekly slots in your timezone — every student sees their own. Changes notify them.") },
  { id: "parent", ic: "📈", t: tr("Parent reports"), d: tr("One always-current link per student. Parents need no account.") },
  { id: "fees", ic: "💰", t: tr("Attendance & fees"), d: tr("Attendance marks itself in class; fees and payments sit next to it.") },
];
const WHO = [
  ["🧑‍🏫", tr("Private coach"), [tr("Teach 1-on-1 or small groups live"), tr("Homework that tracks itself"), tr("A public profile parents can find")]],
  ["🏫", tr("School & club coach"), [tr("Batches by grade or level"), tr("Private class tournaments"), tr("Attendance exported as CSV")]],
  ["🏛️", tr("Academy owner"), [tr("Invite up to 10 coaches free"), tr("One academy dashboard"), tr("Your academy name & logo")]],
];
const COMPARE = [
  [tr("Monthly cost"), tr("Video app + tools, every month"), tr("Free (₹100 one-time verification)")],
  [tr("Live board students can move"), tr("Separate site, extra tab"), tr("Built into the class")],
  [tr("Attendance"), tr("By hand"), tr("Automatic")],
  [tr("Parent updates"), tr("PDFs and messages"), tr("Always-current link")],
  [tr("Class-only tournaments"), tr("Public sites, outsiders join"), tr("Only your students")],
  [tr("Class size / time limit"), tr("Often capped on free plans"), tr("No limit")],
];
const BOARD = { g1: "♔", d1: "♕", e4: "♘", b5: "♗", g8: "♚", d8: "♛", c6: "♞", f6: "♞", a8: "♜", f8: "♜" };

function Screen({ id }) {
  if (id === "dash") return (
    <div className="chc-scr chc-scr-dash">
      <div className="chc-kpis">
        {[[tr("Students"), 48], [tr("Active today"), 31], [tr("Homework done"), 87]].map(([l, v], i) => (
          <div key={l} data-i={i}><b>{v}{i === 2 ? "%" : ""}</b><span>{l}</span></div>
        ))}
      </div>
      <div className="chc-bars" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <span key={i} data-i={i} />)}</div>
      <ul className="chc-list">
        {[[tr("Kabir"), tr("solved 24 puzzles"), "🔥"], [tr("Meera"), tr("finished Endgames 2"), "✅"], [tr("Rohan"), tr("inactive 5 days"), "⚠️"]].map(([n, a, e], i) => (
          <li key={n} data-i={i}><span aria-hidden="true">{e}</span><b>{n}</b> {a}</li>
        ))}
      </ul>
    </div>
  );
  if (id === "live") return (
    <div className="chc-scr chc-scr-live">
      <MiniBoard pieces={BOARD} hl={["e4", "f6"]} arrow={["e4", "f6"]} className="chc-board" />
      <div className="chc-cams">
        {["🧑‍🏫", "👦", "👧", "🧒", "👦"].map((e, i) => <span key={i} data-i={i}>{e}</span>)}
        <p className="chc-chip">🖱️ {tr("Board control: Diya")}</p>
        <p className="chc-chip chc-chip-2">✋ {tr("Kabir raised a hand")}</p>
      </div>
    </div>
  );
  if (id === "hw") return (
    <div className="chc-scr chc-scr-hw">
      {[["🧩", tr("Fork puzzles ×10"), 12, 12], ["🏰", tr("Rook endgames"), 9, 12], ["📖", tr("Italian Game, part 1"), 7, 12]].map(([ic, t, d, n], i) => (
        <div key={t} className="chc-hw" data-i={i}>
          <span aria-hidden="true">{ic}</span><b>{t}</b><em>{d}/{n}</em>
          <i className="chc-hw-bar" data-full={d === n ? "true" : "false"} data-i={i}><s /></i>
        </div>
      ))}
    </div>
  );
  if (id === "sched") return (
    <div className="chc-scr chc-scr-sched">
      {[tr("Mon"), tr("Tue"), tr("Wed"), tr("Thu"), tr("Fri"), tr("Sat")].map((d, i) => (
        <div key={d} className="chc-day"><b>{d}</b>
          {(i % 2 === 0) && <span className="chc-slot" data-i={i}>{tr("Beginners")} 5:00</span>}
          {(i % 3 === 1) && <span className="chc-slot chc-slot-2" data-i={i}>{tr("Advanced")} 7:30</span>}
        </div>
      ))}
      <p className="chc-tz">🌍 {tr("Shown to each student in their own timezone")}</p>
    </div>
  );
  if (id === "parent") return (
    <div className="chc-scr chc-scr-parent">
      <p className="chc-ph"><b>{tr("Aarav · progress")}</b><em>+86 {tr("rating")}</em></p>
      <svg viewBox="0 0 300 100" className="chc-line" aria-hidden="true">
        <path d="M8,88 L50,80 L92,84 L134,62 L176,56 L218,36 L292,18" pathLength="1" />
      </svg>
      <div className="chc-kpis chc-kpis-4">
        {[["🧩", "312", tr("Puzzles")], ["📝", "94%", tr("Homework")], ["📋", "11/12", tr("Classes")], ["♞", "18", tr("Games")]].map(([ic, v, l], i) => (
          <div key={l} data-i={i}><b>{ic} {v}</b><span>{l}</span></div>
        ))}
      </div>
    </div>
  );
  return (
    <div className="chc-scr chc-scr-fees">
      {[[tr("Aarav"), tr("Present"), "₹1500", true], [tr("Diya"), tr("Present"), "₹1500", true], [tr("Kabir"), tr("Absent"), "₹1200", false], [tr("Meera"), tr("Catch-up"), "₹1800", true]].map(([n, a, f, paid], i) => (
        <div key={n} className="chc-fee" data-i={i}>
          <b>{n}</b><span className="chc-att" data-a={a === tr("Present") ? "p" : a === tr("Absent") ? "a" : "c"}>{a}</span>
          <em>{f}</em><span className="chc-paid" data-paid={paid ? "true" : "false"}>{paid ? tr("Paid") : tr("Due")}</span>
        </div>
      ))}
    </div>
  );
}

export default function CoachHomeC() {
  const { user } = useAuth();
  const { start } = useCoachCta();
  const [demoOpen, setDemoOpen] = useState(false);
  const rootRef = useReveal();
  const [tab, setTab] = useCycle(TOUR.length, 5000);
  const [stats, setStats] = useState(null);
  const [showBar, setShowBar] = useState(false);

  useEffect(() => {
    api.get("/api/public/homepage-stats").then((r) => setStats(r.data || null)).catch(() => setStats(null));
    const onScroll = () => setShowBar(window.scrollY > 640);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const statItems = stats ? [
    [tr("Coaches"), stats.coaches], [tr("Active players"), stats.activePlayers30d],
    [tr("Tournaments held"), stats.tournamentsHeld],
  ].filter(([, v]) => Number(v) > 0) : [];

  return (
    <div className="hp-root ch-root" ref={rootRef}>
      <SEO title={tr("Chess Coaching Software — Take the Tour")} description={tr("See the coach dashboard, live classroom, assignments, schedule, parent reports and fee tracking. Free for chess coaches.")} canonical="/" />
      <Sidebar user={user} />
      <div className="hp-content ch-content">

        {/* ── HERO + TOUR ── */}
        <header className="chc-hero">
          <div className="chc-hero-top">
            <Kicker>{tr("For chess coaches & academies")}</Kicker>
            <h1 className="chc-h1">{tr("See exactly how you'll teach")} <em>{tr("on Chess Nexus.")}</em></h1>
            <div className="ch-ctas ch-ctas-center">
              <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
              <button type="button" className="ui-btn ui-btn-secondary ch-cta" onClick={() => setDemoOpen(true)}>{tr("Book a demo")}</button>
            </div>
          </div>

          <div className="chc-tour">
            <div className="chc-tabs" role="tablist" aria-label={tr("Product tour")}>
              {TOUR.map((s, i) => (
                <button key={s.id} type="button" role="tab" className="chc-tab" aria-selected={tab === i} onClick={() => setTab(i)}>
                  <span className="chc-tab-ic" aria-hidden="true">{s.ic}</span>
                  <span className="chc-tab-txt"><b>{s.t}</b><em>{s.d}</em></span>
                  {tab === i && <i className="chc-tab-prog" key={`p${i}`} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <div className="chc-stage" role="tabpanel">
              <div className="ch-win-bar"><i /><i /><i /><span>{TOUR[tab].t}</span></div>
              <div className="chc-stage-body" key={TOUR[tab].id}><Screen id={TOUR[tab].id} /></div>
              <p className="chc-stage-cap">{TOUR[tab].d}</p>
            </div>
          </div>

          <ul className="ch-facts ch-facts-center">
            {Object.values(FACTS).map((f) => <li key={f}>✓ {f}</li>)}
          </ul>
        </header>

        {statItems.length > 0 && (
          <section className="chc-stats ch-reveal">
            {statItems.map(([l, v]) => (
              <div key={l}><b><CountUp value={Number(v)} suffix="+" /></b><span>{l}</span></div>
            ))}
          </section>
        )}

        {/* ── WHO ── */}
        <section className="ch-section">
          <div className="ch-head ch-reveal"><Kicker>{tr("Built for")}</Kicker><h2 className="ch-h2">{tr("However you teach chess.")}</h2></div>
          <div className="chc-who">
            {WHO.map(([ic, t, pts], i) => (
              <div key={t} className="chc-who-card ch-reveal" data-i={i}>
                <span className="chc-who-ic" aria-hidden="true">{ic}</span>
                <h3>{t}</h3>
                <ul>{pts.map((p) => <li key={p}>✓ {p}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>

        {/* ── COMPARE ── */}
        <section className="ch-section ch-reveal">
          <div className="ch-head"><Kicker>{tr("Compared")}</Kicker><h2 className="ch-h2">{tr("A typical setup vs Chess Nexus.")}</h2></div>
          <div className="chc-cmp" role="table">
            <div className="chc-cmp-row chc-cmp-head" role="row"><span role="columnheader" /><span role="columnheader">{tr("Typical setup")}</span><span role="columnheader">Chess Nexus</span></div>
            {COMPARE.map(([k, a, b], i) => (
              <div key={k} className="chc-cmp-row" role="row" data-i={i}>
                <span role="rowheader">{k}</span><span role="cell" className="chc-cmp-old">{a}</span><span role="cell" className="chc-cmp-new">✓ {b}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="ch-section ch-reveal">
          <h2 className="ch-h2">{tr("Questions coaches ask")}</h2>
          <Faq />
        </section>

        <section className="ch-final ch-reveal">
          <h2 className="ch-h2">{tr("Your students are ready. Are you?")}</h2>
          <div className="ch-ctas ch-ctas-center">
            <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
            <Link to="/live-chess-classroom" className="ui-btn ui-btn-ghost ch-cta">{tr("See the classroom")}</Link>
          </div>
        </section>
      </div>

      <div className="chc-bar" data-on={showBar ? "true" : "false"} aria-hidden={showBar ? undefined : "true"}>
        <span>{tr("Free for coaches · set up in minutes")}</span>
        <button type="button" className="ch-btn-main ch-btn-main--sm" onClick={start} tabIndex={showBar ? 0 : -1}>{tr("Onboard now")}</button>
      </div>
      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
