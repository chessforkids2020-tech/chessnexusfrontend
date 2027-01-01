// /home-preview-d — the HYBRID the owner picked (2027-01-01), in this order:
//   1. Hero + live coach dashboard            (from preview A)
//   2. Six apps fly into one                  (from preview B)
//   3. Built for: private / school / academy  (from preview C)
//   4. Cost + feature comparison vs other tools (new)
//   5. "Still running your classes from…" + the week timeline (from preview A)
// then FAQ and a final call to action.
//
// Zoom is named (owner, 2027-01-01: not a chess app, no threat); every other
// tool is shown as a CATEGORY, never by name. Typical public prices in India
// (Jan 2027, before GST), on the low side:
//   Zoom Workplace Pro     ≈ ₹1,239 / month billed yearly (zoom.us seen from India)
//   chess academy software ≈ ₹100–₹250 / student / month (budget vs typical)
// Only say what is true about the others; partial ≠ missing.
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

// ── 1. hero dashboard ──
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
// ── 2. tools ──
const TOOLS = [
  ["🎥", tr("Zoom")], ["💬", tr("WhatsApp groups")], ["📊", tr("Spreadsheets")],
  ["♞", tr("Lichess")], ["📄", tr("PDF reports")], ["📝", tr("Online forms")], ["🔗", tr("Study links")],
];
// ── 3. who ──
const WHO = [
  ["🧑‍🏫", tr("Private coach"), [tr("Teach 1-on-1 or small groups live"), tr("Homework that tracks itself"), tr("A public profile parents can find")]],
  ["🏫", tr("School & club coach"), [tr("Batches by grade or level"), tr("Private class tournaments"), tr("Attendance exported as CSV")]],
  ["🏛️", tr("Academy owner"), [tr("Invite up to 10 coaches free"), tr("One academy dashboard"), tr("Your academy name & logo")]],
];
// ── 4. comparison ──
// Yearly cost of other tools. Flat ones cost the same for any class size;
// per-student ones (most chess academy software) scale with the students the
// coach types in. Chess Nexus is shown on the right.
const COST = [
  { k: "zoom", label: tr("Zoom Pro — video classes"), flat: 14870, note: tr("≈ ₹1,239 / month") },
  { k: "cheap", label: tr("Chess academy software — budget plans"), per: 100, note: tr("≈ ₹100 / student / month") },
  { k: "typical", label: tr("Chess academy software — typical plans"), per: 250, note: tr("≈ ₹250 / student / month") },
];
const yearly = (c, students) => (c.flat ?? c.per * students * 12);
// Bar width bucket (5% steps) so CSS can size it without inline styles.
const widthBucket = (v, max) => String(Math.max(5, Math.round((v / max) * 20) * 5));
// cell values: "y" yes · "p" partly (text says how) · "n" no
const MATRIX = [
  [tr("Video class"), ["y", tr("paid plan for long classes")], ["y", tr("no time or size limit")]],
  [tr("Chessboard students can move"), ["n"], ["y", tr("hand control to any student")]],
  [tr("Chess homework (puzzles, endgames, openings)"), ["n"], ["y", tr("7 types, auto-checked")]],
  [tr("Private races & tournaments"), ["n"], ["y", tr("only your students")]],
  [tr("Parent report with rating & games"), ["n"], ["y", tr("incl. Lichess & Chess.com")]],
  [tr("Attendance"), ["p", tr("participant list")], ["y", tr("marks itself in class")]],
  [tr("Fee tracking"), ["n"], ["y"]],
  [tr("Engine & analysis in class"), ["n"], ["y"]],
];
const MARK = { y: "✓", p: "◐", n: "✕" };
// ── 5. the week ──
const ASSIGN_TYPES = [tr("Puzzles"), tr("Endgames"), tr("Openings"), tr("Studies"), tr("Videos"), tr("Master games"), tr("Blunder hunt")];
const ATTEND = [[tr("Aarav"), "P"], [tr("Diya"), "P"], [tr("Kabir"), "A"], [tr("Meera"), "P"], [tr("Rohan"), "C"]];
const BOARD = { e1: "♔", d1: "♕", f3: "♘", c4: "♗", e8: "♚", d8: "♛", c6: "♞", f6: "♞", a8: "♜", h8: "♜" };
// The lesson the Wednesday board plays on a loop: a knight fork.
// Ng5 Nd4, Bf7+ Ke7, Ne6! (forks queen and knight) Kxf7, Nxd8+ Rxd8.
const LESSON = [["f3", "g5"], ["c6", "d4"], ["c4", "f7", "e8"], ["e8", "e7"], ["g5", "e6"], ["e7", "f7"], ["e6", "d8", "f7"], ["a8", "d8"]];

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

export default function CoachHomeD() {
  const { user } = useAuth();
  const { start } = useCoachCta();
  const [demoOpen, setDemoOpen] = useState(false);
  const rootRef = useReveal();
  const [toast] = useCycle(TOASTS.length, 2600);
  const [atype] = useCycle(ASSIGN_TYPES.length, 1400);
  const [students, setStudents] = useState(30);
  const costMax = Math.max(...COST.map((c) => yearly(c, students)));

  return (
    <div className="hp-root ch-root" ref={rootRef}>
      <SEO title={tr("Chess Coaching Platform — Free for Coaches")} description={tr("Students, batches, homework, a live classroom with a shared chessboard, attendance, fees and parent reports — free for chess coaches. Compare the cost with Zoom and chess academy software.")} canonical="/" />
      <Sidebar user={user} />
      <div className="hp-content ch-content">

        {/* 1 ── HERO + live dashboard ── */}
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

        {/* 2 ── six apps → one ── */}
        <section className="chb-hero ch-reveal">
          <h2 className="chb-h1 chd-h2-big">{tr("Six apps run your chess classes.")} <em>{tr("This is the one that replaces them.")}</em></h2>
          <div className="chb-merge" aria-hidden="true">
            {TOOLS.map(([ic, t], i) => <span key={t} className="chb-tool" data-i={i}><i>{ic}</i>{t}</span>)}
            <div className="chb-core"><img src="/logo.png" alt="Chess Nexus" className="chb-core-img" width="88" height="76" /><em>{tr("one place")}</em></div>
          </div>
        </section>

        {/* 3 ── built for ── */}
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

        {/* 4 ── cost + features vs other tools ── */}
        <section className="ch-section">
          <div className="ch-head ch-reveal">
            <Kicker>{tr("Compare")}</Kicker>
            <h2 className="ch-h2">{tr("What coaches usually pay — and what you pay here.")}</h2>
          </div>

          <div className="chd-cost ch-reveal">
            <div className="chd-cost-bars">
              <label className="chd-students">
                <span>{tr("How many students do you teach?")} <b>{students}</b></span>
                <input type="range" min="5" max="150" step="5" value={students} onChange={(e) => setStudents(Number(e.target.value))} aria-label={tr("Number of students")} />
              </label>
              {COST.map((c) => {
                const v = yearly(c, students);
                return (
                  <div key={c.k} className="chd-bar" data-k={c.k}>
                    <div className="chd-bar-top"><b>{c.label}</b><em>{c.note}</em></div>
                    <div className="chd-bar-track"><span className="chd-bar-fill" data-w={widthBucket(v, costMax)} /></div>
                    <p className="chd-bar-val">₹{v.toLocaleString("en-IN")} <small>{tr("/ year")}</small></p>
                  </div>
                );
              })}
            </div>
            <div className="chd-save">
              <p className="chd-save-label">Chess Nexus</p>
              <p className="chd-save-big">₹0<small>{tr("/ month")}</small></p>
              <p className="chd-save-once">{tr("+ ₹100 one-time coach verification")}</p>
              <ul className="chd-save-list">
                <li>✓ {tr("Live classroom with a shared chessboard")}</li>
                <li>✓ {tr("Homework, attendance, fees & parent reports")}</li>
                <li>✓ {tr("Private races & tournaments")}</li>
              </ul>
              <p className="chd-save-sub">{tr("The verification keeps every coach real, so the platform stays safe for kids.")}</p>
              <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
            </div>
          </div>

          <div className="chd-matrix ch-reveal" role="table" aria-label={tr("Feature comparison")}>
            <div className="chd-row chd-row-head" role="row">
              <span role="columnheader" />
              <span role="columnheader">{tr("Zoom + spreadsheets")}</span>
              <span role="columnheader" className="chd-nx-head">Chess Nexus</span>
            </div>
            {MATRIX.map(([feat, a, c], i) => (
              <div key={feat} className="chd-row" role="row" data-i={i}>
                <span role="rowheader" className="chd-feat">{feat}</span>
                {[a, c].map(([m, note], j) => (
                  <span key={j} role="cell" className="chd-cell" data-m={m} data-nx={j === 1 ? "true" : undefined}>
                    <i aria-label={m === "y" ? tr("Yes") : m === "p" ? tr("Partly") : tr("No")}>{MARK[m]}</i>
                    {note && <em>{note}</em>}
                  </span>
                ))}
              </div>
            ))}
            <div className="chd-row chd-row-cost" role="row">
              <span role="rowheader" className="chd-feat">{tr("Cost")}</span>
              <span role="cell" className="chd-cell" data-m="n"><b>{tr("≈ ₹14,870 / yr")}</b></span>
              <span role="cell" className="chd-cell" data-m="y" data-nx="true"><b>{tr("₹0 / month")}</b></span>
            </div>
          </div>
        </section>

        {/* 5 ── pain + the week ── */}
        <section className="cha-pain ch-reveal">
          <p className="cha-pain-q">{tr("Still running your classes from")}</p>
          <div className="cha-pain-tools">
            <s data-i="0">{tr("WhatsApp groups")}</s>
            <s data-i="1">{tr("Zoom links")}</s>
            <s data-i="2">{tr("Spreadsheets")}</s>
            <s data-i="3">{tr("PDF reports")}</s>
          </div>
          <p className="cha-pain-a">{tr("Here is a week with Chess Nexus instead.")}</p>
        </section>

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
          <Day n="3" day={tr("Wednesday")} title={tr("Teach live — no Zoom needed")}
            text={tr("HD video, screen share and one shared board you can hand to any student. Draw arrows, run a simul, no time or class-size limit.")}>
            <div className="ch-mock cha-live">
              <MiniBoard pieces={BOARD} moves={LESSON} className="cha-live-board" />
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
