// /home-preview-a — "A week of coaching": coach-first homepage told as a week.
// Hero with a live (animated) coach dashboard, then Monday → Saturday, each day
// one job the platform does for the coach, with a small animated mock-up.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import SEO from "../../components/SEO";
import Sidebar from "../../components/Sidebar";
import BookDemoModal from "../../components/BookDemoModal";
import { useAuth } from "../../contexts/AuthContext";
import { t as tr } from "../../i18n/LanguageContext";
import { useReveal, useCycle, useCoachCta, FACTS } from "./coachHomeLib";
import { MiniBoard, Faq, Kicker, CountUp } from "./shared";
import "../HomePage.css";
import "../../css/coach-home.css";

const TODAY = [
  [tr("Beginners batch — 5:00 pm class"), "📅"],
  [tr("Homework sent to 12 students"), "📝"],
  [tr("Attendance saved automatically"), "📋"],
  [tr("Progress link sent to 3 parents"), "📈"],
];
const TOASTS = [
  ["✅", tr("Aarav finished his homework")],
  ["💰", tr("Fee marked paid — Meera")],
  ["⏰", tr("Class starts in 10 minutes")],
  ["🏆", tr("Weekend tournament: 14 joined")],
];
const ASSIGN_TYPES = [tr("Puzzles"), tr("Endgames"), tr("Openings"), tr("Studies"), tr("Videos"), tr("Master games"), tr("Blunder hunt")];
const ATTEND = [[tr("Aarav"), "P"], [tr("Diya"), "P"], [tr("Kabir"), "A"], [tr("Meera"), "P"], [tr("Rohan"), "C"]];
const BOARD = { e1: "♔", d1: "♕", f3: "♘", c4: "♗", e8: "♚", d8: "♛", c6: "♞", f6: "♞", a8: "♜", h8: "♜" };

function Day({ n, day, title, text, children, flip }) {
  return (
    <section className="cha-day ch-reveal" data-flip={flip ? "true" : undefined}>
      <div className="cha-day-dot" aria-hidden="true"><span>{n}</span></div>
      <div className="cha-day-copy">
        <span className="cha-day-name">{day}</span>
        <h3 className="cha-day-title">{title}</h3>
        <p className="cha-day-text">{text}</p>
      </div>
      <div className="cha-day-mock">{children}</div>
    </section>
  );
}

export default function CoachHomeA() {
  const { user } = useAuth();
  const { start } = useCoachCta();
  const [demoOpen, setDemoOpen] = useState(false);
  const rootRef = useReveal();
  const [toast] = useCycle(TOASTS.length, 2600);
  const [atype] = useCycle(ASSIGN_TYPES.length, 1400);

  return (
    <div className="hp-root ch-root" ref={rootRef}>
      <SEO title={tr("Chess Coaching Platform — Run Your Classes in One Place")} description={tr("Students, batches, homework, a live classroom, attendance, fees and parent reports — free for chess coaches.")} canonical="/" />
      <Sidebar user={user} />
      <div className="hp-content ch-content">

        {/* ── HERO ── */}
        <header className="cha-hero">
          <div className="cha-hero-copy">
            <Kicker>{tr("For chess coaches & academies")}</Kicker>
            <h1 className="cha-h1">{tr("You teach chess.")} <em>{tr("We run the rest.")}</em></h1>
            <p className="ch-lead">{tr("Students, batches, homework, a live classroom, attendance, fees and parent reports — your whole coaching week on one screen.")}</p>
            <div className="ch-ctas">
              <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
              <button type="button" className="ui-btn ui-btn-secondary ch-cta" onClick={() => setDemoOpen(true)}>{tr("Book a demo")}</button>
            </div>
            <ul className="ch-facts">
              {Object.values(FACTS).map((f) => <li key={f}>✓ {f}</li>)}
            </ul>
          </div>

          <div className="cha-dash" aria-label={tr("Coach dashboard preview")}>
            <div className="ch-win-bar"><i /><i /><i /><span>{tr("Coach dashboard")}</span></div>
            <div className="cha-dash-body">
              <div className="cha-dash-stats">
                <div><b><CountUp value={48} /></b><span>{tr("Students")}</span></div>
                <div><b><CountUp value={5} /></b><span>{tr("Batches")}</span></div>
                <div><b><CountUp value={12} /></b><span>{tr("Classes / week")}</span></div>
              </div>
              <p className="cha-dash-label">{tr("Today")}</p>
              <ul className="cha-dash-today">
                {TODAY.map(([t, ic], i) => (
                  <li key={t} data-i={i}><span aria-hidden="true">{ic}</span>{t}<i className="cha-tick" aria-hidden="true">✓</i></li>
                ))}
              </ul>
              <div className="cha-dash-bars" aria-hidden="true">
                {[40, 65, 52, 80, 70, 92, 60].map((h, i) => <span key={i} data-h={h} data-i={i} />)}
              </div>
            </div>
            <div className="cha-toast" key={toast} role="status">
              <span aria-hidden="true">{TOASTS[toast][0]}</span>{TOASTS[toast][1]}
            </div>
          </div>
        </header>

        {/* ── PAIN ── */}
        <section className="cha-pain ch-reveal">
          <p className="cha-pain-q">{tr("Still running your classes from")}</p>
          <div className="cha-pain-tools">
            <s data-i="0">{tr("Chat groups")}</s>
            <s data-i="1">{tr("Video-call links")}</s>
            <s data-i="2">{tr("Spreadsheets")}</s>
            <s data-i="3">{tr("PDF reports")}</s>
          </div>
          <p className="cha-pain-a">{tr("Here is a week with Chess Nexus instead.")}</p>
        </section>

        {/* ── THE WEEK ── */}
        <div className="cha-week">
          <Day n="1" day={tr("Monday")} title={tr("Set up your academy in minutes")}
            text={tr("Add your students and group them into batches by level, age or class time. Up to 150 active students, unlimited batches.")}>
            <div className="ch-mock cha-roster">
              {[["A", tr("Aarav"), tr("Beginners")], ["D", tr("Diya"), tr("Beginners")], ["K", tr("Kabir"), tr("Intermediate")], ["M", tr("Meera"), tr("Advanced")]].map(([a, n, b], i) => (
                <div key={n} className="cha-roster-row" data-i={i}><span className="ch-av" data-i={i}>{a}</span><b>{n}</b><em>{b}</em></div>
              ))}
            </div>
          </Day>

          <Day n="2" day={tr("Tuesday")} title={tr("Send homework that checks itself")} flip
            text={tr("Seven assignment types — puzzles, endgames, openings, studies, videos, master games and blunder hunts. You see who finished, without asking.")}>
            <div className="ch-mock cha-assign">
              <p className="cha-assign-to">{tr("Assign to")} <b>{tr("Beginners batch")}</b></p>
              <div className="cha-assign-type" key={atype}>{ASSIGN_TYPES[atype]}</div>
              <div className="cha-assign-progress"><span /></div>
              <p className="cha-assign-note">{tr("9 of 12 completed")}</p>
            </div>
          </Day>

          <Day n="3" day={tr("Wednesday")} title={tr("Teach live — no extra video app")}
            text={tr("HD video, screen share and one shared board you can hand to any student. Draw arrows, run a simul, no time or class-size limit.")}>
            <div className="ch-mock cha-live">
              <MiniBoard pieces={BOARD} hl={["f3", "g5"]} arrow={["f3", "g5"]} className="cha-live-board" />
              <div className="cha-live-cams">
                {["🧑‍🏫", "👦", "👧", "🧒"].map((e, i) => <span key={i} data-i={i}>{e}</span>)}
                <em className="cha-hand">✋ {tr("Diya raised a hand")}</em>
              </div>
            </div>
          </Day>

          <Day n="4" day={tr("Thursday")} title={tr("Attendance writes itself")} flip
            text={tr("Admit a student to class and they are marked present. Export any period as CSV, and keep fees in step with classes.")}>
            <div className="ch-mock cha-attend">
              {ATTEND.map(([n, s], i) => (
                <div key={n} className="cha-attend-row" data-i={i}><b>{n}</b><span className="cha-mark" data-s={s}>{s === "P" ? tr("Present") : s === "A" ? tr("Absent") : tr("Catch-up")}</span></div>
              ))}
              <span className="cha-csv">⬇ CSV</span>
            </div>
          </Day>

          <Day n="5" day={tr("Friday")} title={tr("Parents see the progress")}
            text={tr("One link per student: rating over time, puzzles, homework, attendance and recent Lichess and Chess.com games. Parents need no account.")}>
            <div className="ch-mock cha-report">
              <p className="cha-report-head"><b>{tr("Aarav's progress")}</b><em>+86</em></p>
              <svg viewBox="0 0 200 70" className="cha-report-svg" aria-hidden="true">
                <path d="M5,60 L35,52 L65,55 L95,40 L125,36 L155,22 L195,12" pathLength="1" />
              </svg>
              <div className="cha-report-kpis"><span>🧩 312</span><span>📝 94%</span><span>📋 11/12</span></div>
            </div>
          </Day>

          <Day n="6" day={tr("Saturday")} title={tr("A private tournament for your class")} flip
            text={tr("Races and tournaments only your students can join — never on the public arena. Team Race and Monthly Focus keep them coming back.")}>
            <div className="ch-mock cha-board-lb">
              {[["🥇", tr("Kabir"), 9], ["🥈", tr("Meera"), 8], ["🥉", tr("Aarav"), 7], ["4", tr("Diya"), 6]].map(([m, n, p], i) => (
                <div key={n} className="cha-lb-row" data-i={i}><span>{m}</span><b>{n}</b><em>{p} {tr("pts")}</em></div>
              ))}
            </div>
          </Day>
        </div>

        {/* ── PRICE ── */}
        <section className="cha-price ch-reveal">
          <div>
            <Kicker>{tr("What it costs")}</Kicker>
            <p className="cha-price-big">₹0</p>
            <p className="ch-lead">{tr("Every coaching tool, free. A one-time ₹100 verification keeps every coach real — so the platform stays safe for kids.")}</p>
          </div>
          <ul className="cha-price-list">
            {[tr("Live classroom, no time limit"), tr("Unlimited courses & batches"), tr("Attendance & fee tracking"), tr("Parent progress links"), tr("Private races & tournaments"), tr("Academy: free up to 10 coaches")].map((x) => <li key={x}>✓ {x}</li>)}
          </ul>
        </section>

        <section className="ch-section ch-reveal">
          <h2 className="ch-h2">{tr("Questions coaches ask")}</h2>
          <Faq />
        </section>

        <section className="ch-final ch-reveal">
          <h2 className="ch-h2">{tr("Run your next class on Chess Nexus.")}</h2>
          <p className="ch-lead">{tr("Set up takes a few minutes. Bring your students; we bring everything else.")}</p>
          <div className="ch-ctas ch-ctas-center">
            <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
            <Link to="/chess-coach-guide" className="ui-btn ui-btn-ghost ch-cta">{tr("Read the coach guide")}</Link>
          </div>
        </section>
      </div>
      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
