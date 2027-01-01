// /home-preview-b — "Replace your tools": coach-first homepage built around the
// problem. Six apps a coach juggles fly into one; a before/after grid; a
// time-saved estimate the coach can play with; three steps to the first class.
import React, { useState } from "react";
import { Link } from "react-router-dom";
import SEO from "../../components/SEO";
import Sidebar from "../../components/Sidebar";
import BookDemoModal from "../../components/BookDemoModal";
import { useAuth } from "../../contexts/AuthContext";
import { t as tr } from "../../i18n/LanguageContext";
import { useReveal, useCycle, useCoachCta, FACTS } from "./coachHomeLib";
import { Faq, Kicker } from "./shared";
import "../HomePage.css";
import "../../css/coach-home.css";

const TOOLS = [
  ["💬", tr("Chat groups")], ["🎥", tr("Video-call links")], ["📊", tr("Spreadsheets")],
  ["📝", tr("Online forms")], ["📄", tr("PDF reports")], ["🔗", tr("Study links")],
];
// [old tool, its pain, the Nexus replacement, what it does]
const SWAPS = [
  ["🎥", tr("Video call + a separate board"), tr("Two windows, students can't move pieces."), "🎓", tr("Live classroom"), tr("Video, screen share and one shared board you can hand to a student.")],
  ["📊", tr("Attendance spreadsheet"), tr("Filled in by hand after every class."), "📋", tr("Auto attendance"), tr("Admitted to class = present. Export any period as CSV.")],
  ["💬", tr("Chat-group reminders"), tr("Messages lost, timezones mixed up."), "📅", tr("Schedule & chat"), tr("Weekly slots in each student's timezone; changes notify them.")],
  ["📝", tr("Homework over chat"), tr("No idea who actually did it."), "✅", tr("7 assignment types"), tr("Puzzles, endgames, openings, studies, videos — completion tracked.")],
  ["📄", tr("Monthly PDF reports"), tr("Hours of copy-paste for parents."), "📈", tr("Parent progress link"), tr("Always up to date, no parent account needed.")],
  ["💰", tr("Fee notebook"), tr("Who paid? Which month?"), "💳", tr("Fee tracking"), tr("Monthly fee, classes per month and payments, per student.")],
];
const STEPS = [
  ["1", tr("Create your coach account"), tr("A few details and you are in — free.")],
  ["2", tr("Add students & a batch"), tr("Invite the students you already teach.")],
  ["3", tr("Start your first live class"), tr("Share the board, mark attendance automatically.")],
];

// Rough minutes a coach spends per student per WEEK on admin the platform takes
// over (attendance, reminders, homework follow-up, parent updates). Shown as an
// estimate, never as a promise.
const MIN_PER_STUDENT_WEEK = 6;

function SwapCard({ s, i }) {
  const [oldIc, oldT, pain, newIc, newT, gain] = s;
  return (
    <div className="chb-swap ch-reveal" data-i={i} tabIndex={0}>
      <div className="chb-swap-inner">
        <div className="chb-swap-face chb-swap-old">
          <span className="chb-swap-ic" aria-hidden="true">{oldIc}</span>
          <b>{oldT}</b><p>{pain}</p>
          <em>{tr("Hover to swap")} ↻</em>
        </div>
        <div className="chb-swap-face chb-swap-new">
          <span className="chb-swap-ic" aria-hidden="true">{newIc}</span>
          <b>{newT}</b><p>{gain}</p>
        </div>
      </div>
    </div>
  );
}

export default function CoachHomeB() {
  const { user } = useAuth();
  const { start } = useCoachCta();
  const [demoOpen, setDemoOpen] = useState(false);
  const rootRef = useReveal();
  const [students, setStudents] = useState(30);
  const hours = Math.round((students * MIN_PER_STUDENT_WEEK * 4.3) / 60);
  const [step] = useCycle(STEPS.length, 2200);

  return (
    <div className="hp-root ch-root" ref={rootRef}>
      <SEO title={tr("One App for Your Chess Classes — Free for Coaches")} description={tr("Replace video-call apps, chat groups, spreadsheets and PDF reports with one chess coaching platform. Free for coaches.")} canonical="/" />
      <Sidebar user={user} />
      <div className="hp-content ch-content">

        {/* ── HERO: six tools fly into one ── */}
        <header className="chb-hero">
          <Kicker>{tr("For chess coaches & academies")}</Kicker>
          <h1 className="chb-h1">{tr("Six apps run your chess classes.")} <em>{tr("This is the one that replaces them.")}</em></h1>
          <div className="chb-merge" aria-hidden="true">
            {TOOLS.map(([ic, t], i) => <span key={t} className="chb-tool" data-i={i}><i>{ic}</i>{t}</span>)}
            <div className="chb-core"><span className="chb-core-logo">♞</span><b>Chess Nexus</b><em>{tr("one place")}</em></div>
          </div>
          <p className="ch-lead chb-lead">{tr("Live classes, homework, attendance, fees, schedule and parent reports — built for chess, in one place.")}</p>
          <div className="ch-ctas ch-ctas-center">
            <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
            <button type="button" className="ui-btn ui-btn-secondary ch-cta" onClick={() => setDemoOpen(true)}>{tr("Book a demo")}</button>
          </div>
          <ul className="ch-facts ch-facts-center">
            {Object.values(FACTS).map((f) => <li key={f}>✓ {f}</li>)}
          </ul>
        </header>

        {/* ── BEFORE / AFTER ── */}
        <section className="ch-section">
          <div className="ch-head ch-reveal">
            <Kicker>{tr("Before → after")}</Kicker>
            <h2 className="ch-h2">{tr("Swap the busywork for chess tools.")}</h2>
          </div>
          <div className="chb-swaps">
            {SWAPS.map((s, i) => <SwapCard key={s[1]} s={s} i={i} />)}
          </div>
        </section>

        {/* ── TIME SAVED ── */}
        <section className="chb-calc ch-reveal">
          <div className="chb-calc-copy">
            <Kicker>{tr("Your time back")}</Kicker>
            <h2 className="ch-h2">{tr("How many students do you teach?")}</h2>
            <label className="chb-range">
              <span className="chb-range-n">{students}</span>
              <input type="range" min="5" max="150" step="5" value={students} onChange={(e) => setStudents(Number(e.target.value))} aria-label={tr("Number of students")} />
              <span className="chb-range-ends"><em>5</em><em>150</em></span>
            </label>
          </div>
          <div className="chb-calc-out">
            <p className="chb-calc-big"><span key={hours}>{hours}</span> {tr("hours")}</p>
            <p className="chb-calc-sub">{tr("of admin back every month")}</p>
            <p className="chb-calc-note">{tr("Estimate: about 6 minutes per student each week on attendance, reminders, homework follow-up and parent updates.")}</p>
          </div>
        </section>

        {/* ── THREE STEPS ── */}
        <section className="ch-section">
          <div className="ch-head ch-reveal">
            <Kicker>{tr("Getting started")}</Kicker>
            <h2 className="ch-h2">{tr("Your first class in three steps.")}</h2>
          </div>
          <ol className="chb-steps ch-reveal" data-step={step}>
            {STEPS.map(([n, t, d], i) => (
              <li key={n} className="chb-step" data-on={i <= step ? "true" : "false"}>
                <span className="chb-step-n">{n}</span><b>{t}</b><p>{d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ── ACADEMIES ── */}
        <section className="chb-acad ch-reveal">
          <div>
            <Kicker>{tr("Running an academy?")}</Kicker>
            <h2 className="ch-h2">{tr("Every coach, student and class on one dashboard.")}</h2>
            <p className="ch-lead">{tr("Invite coaches by link or username, approve join requests, run academy-wide tournaments under your own name and logo. Free for up to 10 coaches.")}</p>
          </div>
          <Link to="/chess-academy-software" className="ui-btn ui-btn-secondary ch-cta">{tr("How academies work →")}</Link>
        </section>

        <section className="ch-section ch-reveal">
          <h2 className="ch-h2">{tr("Questions coaches ask")}</h2>
          <Faq />
        </section>

        <section className="ch-final ch-reveal">
          <h2 className="ch-h2">{tr("Close five tabs. Open one.")}</h2>
          <div className="ch-ctas ch-ctas-center">
            <button type="button" className="ch-btn-main" onClick={start}>{tr("Onboard now")}</button>
          </div>
        </section>
      </div>
      <BookDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </div>
  );
}
