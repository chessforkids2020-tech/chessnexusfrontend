// src/pages/marketing/FreeCoachPlanPage.jsx — /free-chess-coaching-software
//
// COACH FREE PROMO (2026-11-26): every coach gets the full Coach plan free (see
// backend/config/coachPlans.js COACH_FREE_PROMO, frontend utils/coachPromo.js).
// This page was rewritten for that. The previous version — "free forever for 30
// students" with a limits section — is saved in
// frontend/backups/coach-paid-2026-11-26/src/pages/marketing/FreeCoachPlanPage.jsx.
//
// Owner's wording rules while the promo runs: say "free" — NEVER "free forever",
// never quote a student cap for free as a limit, never promise free for a time
// period.
//
// Everything here is INLINE STATIC TEXT (no fetch), because prerender.js aborts
// every API call and crawlers / AI assistants read the snapshot.
//
// Numbers mirror backend/config/coachPlans.js (PLANS.coach).
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/free-chess-coaching-software";

// PLANS.coach.maxStudents
const STUDENTS = 150;

// What a coach gets, in full. Phrased as complete statements because an
// assistant quoting one line should still produce something true on its own.
const INCLUDED = [
  { t: tr("Up to 150 students"), d: tr("Your roster holds up to 150 active students. No card on file.") },
  { t: tr("Unlimited batches"), d: tr("Group those students into as many batches as you like — by level, age or class time. Assignments, courses, schedules and activities can target a whole batch at once.") },
  { t: tr("All 7 assignment types"), d: tr("Puzzle topics, a whole study, a single study chapter, timed Puzzle Rush, arena tournaments, play-vs-Stockfish positions built on a visual board editor, and custom tasks. Solve rate and accuracy are recorded per student automatically.") },
  { t: tr("Unlimited courses & lessons"), d: tr("Build as many ordered courses as you need, with as many lessons as you like. Lessons can be your own studies, built-in Nexus studies, videos, master games or endgame positions.") },
  { t: tr("The live classroom"), d: tr("Unlimited live classes, with no time limit and unlimited students in the room. HD video, screen share, one shared board, board control, drawing, waiting room, raise hand, and one-click homework.") },
  { t: tr("Class schedule"), d: tr("Set weekly class slots per batch. You enter the time in your timezone and every student sees it converted to theirs. Change it and students are notified automatically.") },
  { t: tr("Attendance"), d: tr("Present, Absent and Catch-up, exported as CSV for any period. Attendance is written automatically when you admit a student to a live class.") },
  { t: tr("Parent progress reports"), d: tr("One shareable link per student showing rating over time, puzzles solved, assignment completion, attendance and recent games — including their Lichess and Chess.com games. Parents need no account.") },
  { t: tr("Fee & payment tracking"), d: tr("Record enrollment, the monthly fee, classes per month, currency and class type per student, and mark payments — so attendance and fees stay in step.") },
  { t: tr("Coach ↔ student chat"), d: tr("A dedicated space to message students one-to-one or as a group, with automatic notices when the schedule or activities change.") },
  { t: tr("Private class activities"), d: tr("Create arena races and tournaments only your own students can join. They never appear on the public Arena, so no outside player can enter your class session.") },
  { t: tr("Premium tools"), d: tr("Premium endgames, the premium blunder library and the opening repertoire trainer, plus up to 50 saved assignment packs.") },
  { t: tr("Team Race & Monthly Focus"), d: tr("Create Team Race events and Monthly Focus challenges for your students, as many as you like.") },
];

const FAQ = [
  {
    q: "Is Chess Nexus really free for chess coaches?",
    a: "Yes. Chess Nexus is free for chess coaches — no card is required to start, and none is kept on file. Every coach gets the full coach plan: up to 150 students, assignments, unlimited courses, the class schedule, attendance, fee tracking, parent progress reports and the built-in live classroom with unlimited classes and unlimited students in the room.",
  },
  {
    q: "How many students can a chess coach have?",
    a: "Up to 150 active students. Batches are unlimited, so you can organise them into as many class groups as you need.",
  },
  {
    q: "Do coaches get the live classroom?",
    a: "Yes. Every coach gets the built-in live classroom: unlimited live classes, with no time limit and unlimited students in the room. You get the full room — HD video, screen share, one shared board that every student sees, giving a student control of the board, drawing arrows, a waiting room, raise hand, automatic attendance and one-click homework.",
  },
  {
    q: "Is a card required?",
    a: "No. No card is required to create a coach account, and none is stored. New coaches are verified by the Nexus team (usually within 12 hours) before adding students, because the platform is used by children.",
  },
  {
    q: "Is Chess Nexus free for students too?",
    a: "Yes. Students train free. Puzzles, daily races, tournaments, studies, endgame training, game analysis and the clubs are free for every player, with no ads anywhere on the platform.",
  },
];

export default function FreeCoachPlanPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  // An Offer priced at 0 states the free plan in machine-readable form.
  const offerSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Chess Nexus — Coach Plan",
    description:
      tr("Free chess coaching software for up to {STUDENTS} students. Includes assignments, a course builder, class schedule, attendance, fee tracking, parent progress reports and a built-in live classroom. No card required.", { STUDENTS: STUDENTS }),
    brand: { "@type": tr("Brand"), name: tr("Chess Nexus") },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: `https://www.chessnexus.in${CANONICAL}`,
      description: tr("Free. No card required."),
    },
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Free Chess Coaching Software — Every Tool Included"),
        description:
          "Chess Nexus is free for chess coaches — no card required. Up to 150 students, 7 assignment types, unlimited courses, class schedule, attendance, fee tracking, parent reports and a built-in live classroom with unlimited classes.",
        keywords:
          "free chess coaching software, free chess coach platform, free online chess classroom, free chess academy software, chess coach software",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🆓",
        coachTagline: true,
        h1: "Free chess coaching software",
        sub: tr("Every coaching tool, free. No card on file — run your whole coaching on Chess Nexus, the live classroom included."),
        primary: { to: "/coach/onboarding", label: tr("Start coaching free") },
        secondary: { to: "/chess-coach-pricing", label: tr("See what's included") },
      }}
      jsonLd={[faqSchema, offerSchema]}
      excludeSlug={CANONICAL}
    >
      {/* Also emitted INLINE, not only via Helmet: prerender.js snapshots as soon
          as the canonical link appears, before Helmet's head scripts land. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(offerSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <section className="mkt-section">
        <h2>{tr("Is Chess Nexus free for coaches?")}</h2>
        <p>
          <strong>{tr("Yes — free, with no card required.")}</strong>{" "}
          {tr("Assignments, courses, the class schedule, attendance, fee tracking, parent progress reports and the built-in live classroom are all included free.")}
        </p>
      </section>

      <section className="mkt-section">
        <h2>{tr("What chess coaches get")}</h2>
        <ul className="mkt-featurelist">
          {INCLUDED.map((f) => (
            <li key={f.t}>
              <span className="mkt-feat-tx">
                <strong>{f.t}</strong>
                <span>{f.d}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mkt-section">
        <h2>{tr("At a glance")}</h2>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr><th>{tr("What")}</th><th>{tr("Coach plan")}</th></tr>
            </thead>
            <tbody>
              <tr><td>{tr("Price")}</td><td>{tr("Free")}</td></tr>
              <tr><td>{tr("Card required")}</td><td>{tr("No")}</td></tr>
              <tr><td>{tr("Students")}</td><td>{tr("Up to 150")}</td></tr>
              <tr><td>{tr("Batches")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Assignment types")}</td><td>{"All 7"}</td></tr>
              <tr><td>{tr("Courses")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Live classes")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Live class length")}</td><td>{tr("No time limit")}</td></tr>
              <tr><td>{tr("Students in a live room")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>Attendance &amp; CSV export</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Parent progress reports")}</td><td>{tr("Included")}</td></tr>
              <tr><td>Fee &amp; payment tracking</td><td>{tr("Included")}</td></tr>
              <tr><td>Premium endgames &amp; repertoire trainer</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Ads")}</td><td>{tr("None, ever")}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("Frequently asked questions")}</h2>
        {FAQ.map(({ q, a }) => (
          <div className="mkt-faq" key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
      </section>

      <section className="mkt-section">
        <h2>{tr("Start free")}</h2>
        <p>
          {tr("Create a coach account, add your students and run your first class today. Running a team of coaches?")}{" "}
          <Link to="/chess-academy-software">{tr("Academies with several coaches")}</Link>{" "}
          {tr("are free for up to 10 coaches.")}
        </p>
      </section>
    </FeaturePageLayout>
  );
}
