// src/pages/marketing/CoachSoftwareFeaturesPage.jsx — /chess-coach-software-features
//
// SEO page for INDIVIDUAL chess coaches (owner, 2026-11-28): every feature a
// coach gets, listed in full, all free. Targets "chess coach software features",
// "software for chess coaches", "online chess coaching tools" — a different
// search intent from /free-chess-coaching-software ("is it free?"), so the two
// pages don't compete. Academies get their own page: /free-chess-academy-software.
//
// COACH FREE PROMO wording rules: say "free" — NEVER "free forever", never a
// free time period, never "no payment". The one-time verification fee is
// stated plainly because it is real (backend config/protectionFee.js).
//
// Everything is INLINE STATIC TEXT (no fetch): prerender.js aborts API calls,
// and crawlers / AI assistants read the snapshot. Numbers mirror
// backend/config/coachPlans.js (PLANS.coach: 150 students, unlimited classroom).
// The same facts in plain text for AI tools: public/ai/chess-coaches.md.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from "../../i18n/LanguageContext";

const CANONICAL = "/chess-coach-software-features";

// Every group is a complete statement, so a single line quoted by a search
// engine or an AI assistant is still true on its own.
const GROUPS = [
  {
    icon: "👥", h: tr("Students & batches"),
    items: [
      ["Up to 150 students", "Each coach's roster holds up to 150 active students."],
      ["Unlimited batches", "Group students by level, age or class time. Assignments, courses, schedules and activities can target a whole batch at once."],
      ["Student pages", "Every student has a page with their rating, puzzles, assignments, attendance and recent games from Chess Nexus, Lichess and Chess.com."],
      ["Students online", "See which of your students are online right now."],
    ],
  },
  {
    // What a coach actually DOES with students (added 2026-11-29). Each line is
    // checked against the app: 50-game analysis on all three sites
    // (routes/gameAnalysis.js), phase/opening weaknesses, batch group chat,
    // repertoire trainer, and no third-party trackers (none in the frontend).
    // NOT listed: "create accounts for students" — coaches link existing
    // accounts; they can't create logins (not built).
    icon: "🎯", h: tr("What you do with your students"),
    items: [
      ["Follow every game and puzzle", "See each student's games on Chess Nexus, Lichess and Chess.com, and their puzzle progress, on one page."],
      ["Analyse 50 games in one click", "Analyse a student's last 50 games from Chess Nexus, Lichess or Chess.com with a single click."],
      ["Spot recurring weaknesses", "The analysis shows where points keep being lost — opening, middlegame or endgame — and which openings keep going wrong."],
      ["Assign targeted exercises", "Turn a weakness into homework: puzzles on that exact theme, positions to play out against Stockfish, or the right study chapter."],
      ["Share studies & homework", "Send your studies, single chapters and homework to one student or a whole batch."],
      ["Announce to the whole class", "Post one message to an entire batch in its group chat — everyone sees it at once."],
      ["Build opening repertoires", "Build opening repertoires and drill them with the repertoire trainer, saved in the cloud."],
      ["No subscription, ads or trackers", "No subscription, no ads and no third-party trackers — for you and for your students."],
    ],
  },
  {
    icon: "📝", h: tr("Assignments & courses"),
    items: [
      ["7 assignment types", "Puzzle topics, a whole study, a single study chapter, timed Puzzle Rush, arena tournaments, play-vs-Stockfish positions built on a visual board, and custom tasks."],
      ["Automatic results", "Solve rate, accuracy and completion are recorded for every student without any marking."],
      ["Unlimited courses & lessons", "Build ordered courses from your own studies, built-in Nexus studies, videos, master games and endgame positions."],
      ["Templates & coach library", "Save up to 50 assignment packs to reuse, and keep positions and games in a coach library to drop into any lesson."],
      ["Blunder library", "Ready-made sets of common blunder positions, including the premium library, to assign in one click."],
    ],
  },
  {
    icon: "🎥", h: tr("Live classroom (unlimited)"),
    items: [
      ["Unlimited live classes", "Teach as many classes a day as you want, with no time limit and unlimited students in the room."],
      ["HD video & screen share", "Built into Chess Nexus — no Zoom or other app. Background noise suppression is automatic."],
      ["One shared board", "Every student sees the same position live. Draw arrows and highlight squares for everyone."],
      ["Give a student control", "Hand the board to a student so they play the move for the class, then take it back in one click."],
      ["Load anything onto the board", "Your studies, Nexus studies, courses, coach library, endgames, puzzles by theme or rating, and master games by player or opening."],
      ["Private engine", "Stockfish runs for the coach only — students see just the board."],
      ["Waiting room, raise hand, mic & camera controls", "Admit students when ready; turning a student's mic or camera back on is always their choice."],
      ["One-click homework", "Capture the position on the board and send every captured position as one assignment to the students who were in the class."],
      ["Play in class & simul", "Pair students into real games with clocks, or play the whole class at once in a simul."],
      ["Trial class link", "Send a one-time class link to a parent who is not a student yet — no account needed to join a trial lesson."],
    ],
  },
  {
    icon: "📅", h: tr("Schedule, attendance & fees"),
    items: [
      ["Class schedule", "Set weekly class slots per batch. Every student sees the time in their own timezone, and is notified automatically when it changes."],
      ["Automatic attendance", "Admitting a student to a live class marks them present. Present, Absent and Catch-up, exported as CSV."],
      ["Fee tracking", "Record the monthly fee, classes per month, currency and class type per student, and mark payments."],
    ],
  },
  {
    icon: "📈", h: tr("Parents & progress"),
    items: [
      ["Parent progress reports", "One shareable link per student — rating over time, puzzles solved, assignments, attendance and recent games. Parents need no account."],
      ["Game analysis", "Students analyse their own games in the browser, learn from their mistakes and can send a position to their coach with one click."],
    ],
  },
  {
    icon: "🏁", h: tr("Activities & motivation"),
    items: [
      ["Private races & tournaments", "Arena races and tournaments only your own students can join. They never appear on the public Arena."],
      ["Team Race & Monthly Focus", "Create Team Race events and Monthly Focus challenges for your students, as many as you like."],
      ["Coach ↔ student chat", "Message students one-to-one or as a group, with automatic notices when the schedule or activities change."],
    ],
  },
  {
    icon: "♟️", h: tr("Premium training tools"),
    items: [
      ["Premium endgames", "The full premium endgame trainer, usable in courses and assignments — free for your students too."],
      ["Opening repertoire trainer", "Build and drill an opening repertoire, saved in the cloud."],
      ["No ads", "There are no ads anywhere on Chess Nexus — not for coaches and not for students."],
    ],
  },
];

const FAQ = [
  {
    q: "What software do chess coaches use to run online classes?",
    a: "Chess Nexus gives a chess coach everything in one place: a roster of up to 150 students, unlimited batches, 7 assignment types, unlimited courses, a class schedule, automatic attendance, fee tracking, parent progress reports and a built-in live classroom with video, screen share and one shared board. It is free for every individual coach.",
  },
  {
    q: "Can I see my students' Lichess and Chess.com games?",
    a: "Yes. Each student's page shows their games on Chess Nexus, Lichess and Chess.com together with their puzzle progress. With one click you can analyse their last 50 games on any of the three sites, see where they keep losing points — opening, middlegame or endgame — and assign targeted exercises for exactly that.",
  },
  {
    q: "Is every feature free for individual coaches?",
    a: "Yes. Every individual coach gets the full coach plan free: up to 150 students and every feature on this page, including the unlimited live classroom and the premium training tools. No card is required to start.",
  },
  {
    q: "How many students can one coach have?",
    a: "Up to 150 active students per coach, organised into as many batches as you need.",
  },
  {
    q: "Is the live classroom limited?",
    a: "No. Every coach can run unlimited live classes a day, with no time limit on a class and unlimited students in the room.",
  },
  {
    q: "Is anything paid at all?",
    a: "Only a small one-time verification fee (₹100 for an individual coach), due within your first 7 days — live classes need it before the first class. It confirms that every coach is a real coach — no bots or fake accounts — so the platform stays safe for kids. It is never asked again.",
  },
  {
    q: "I run an academy with several coaches. Is there something for that?",
    a: "Yes. An academy is free for up to 10 coaches, each with 100 students and the full live classroom, plus an academy dashboard over every coach, student and class. See the free chess academy software page.",
  },
  {
    q: "Can I start as an individual coach and create an academy later?",
    a: "Yes. Start as a coach, then create your academy when you are ready to invite your team. Your own students, courses and history stay exactly where they are.",
  },
];

export default function CoachSoftwareFeaturesPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Chess Nexus — software for chess coaches",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web browser",
    url: `https://www.chessnexus.in${CANONICAL}`,
    description: "Free software for individual chess coaches: up to 150 students, unlimited batches, 7 assignment types, unlimited courses, class schedule, automatic attendance, fee tracking, parent progress reports and an unlimited built-in live classroom.",
    featureList: GROUPS.flatMap((g) => g.items.map(([t]) => t)),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock" },
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coach Software — Every Feature, Free for Coaches"),
        description: "Every feature an individual chess coach gets on Chess Nexus, free: up to 150 students, unlimited live classroom, 7 assignment types, unlimited courses, schedule, automatic attendance, fees and parent reports.",
        keywords: "chess coach software, software for chess coaches, online chess coaching tools, chess coaching app, chess class management software, chess teacher software",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🎓",
        coachTagline: true,
        h1: "Chess coach software — every feature, free",
        sub: tr("Everything an individual chess coach needs: up to 150 students, an unlimited live classroom and every coaching tool — in one place."),
        primary: { to: "/coach/onboarding", label: tr("Onboard as a coach") },
        secondary: { to: "/free-chess-academy-software", label: tr("Running an academy?") },
      }}
      jsonLd={[faqSchema, appSchema]}
      excludeSlug={CANONICAL}
    >
      {/* Inline too: prerender.js snapshots before Helmet's head scripts land. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <section className="mkt-section" aria-label={tr("In short")}>
        <h2>{tr("In short")}</h2>
        <p className="mkt-p">
          <strong>Chess Nexus is free for every individual chess coach.</strong> Each coach gets up to
          150 students, unlimited batches, 7 assignment types, unlimited courses, a class schedule,
          automatic attendance, fee tracking, parent progress reports, private races and tournaments,
          premium training tools and a built-in live classroom with unlimited classes, no time limit
          and unlimited students in the room. You can follow every student's games on Chess Nexus,
          Lichess and Chess.com, analyse their last 50 games in one click, spot recurring weaknesses
          and assign targeted exercises. No subscription, no ads and no third-party trackers.
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("At a glance")}>
        <h2>{tr("At a glance")}</h2>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead><tr><th>{tr("What")}</th><th>{tr("Individual coach")}</th></tr></thead>
            <tbody>
              <tr><td>{tr("Price")}</td><td>{tr("Free")}</td></tr>
              <tr><td>{tr("Students")}</td><td>{tr("Up to 150")}</td></tr>
              <tr><td>{tr("Batches")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Live classes")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Live class length")}</td><td>{tr("No time limit")}</td></tr>
              <tr><td>{tr("Students in a live room")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Assignment types")}</td><td>7</td></tr>
              <tr><td>{tr("Courses & lessons")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Saved assignment packs")}</td><td>50</td></tr>
              <tr><td>{tr("Attendance, schedule, fees, parent reports")}</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Premium endgames & repertoire trainer")}</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Games followed per student")}</td><td>{tr("Chess Nexus, Lichess, Chess.com")}</td></tr>
              <tr><td>{tr("One-click game analysis")}</td><td>{tr("Last 50 games")}</td></tr>
              <tr><td>{tr("Ads & third-party trackers")}</td><td>{tr("None")}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      {GROUPS.map((g) => (
        <section className="mkt-section" key={g.h} aria-label={g.h}>
          <h2><span aria-hidden="true">{g.icon}</span> {g.h}</h2>
          <ul className="mkt-featurelist">
            {g.items.map(([t, d]) => (
              <li key={t}>
                <span className="mkt-feat-tx"><strong>{t}</strong><span>{d}</span></span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mkt-section" aria-label={tr("Academies")}>
        <h2>{tr("🏫 More than one coach?")}</h2>
        <p className="mkt-p">
          An academy is <strong>free for up to 10 coaches</strong>. Every coach gets 100 students and
          the full unlimited live classroom, and the head of the academy gets one dashboard over every
          coach, student and class — while still teaching their own students.{" "}
          <Link to="/free-chess-academy-software">{tr("Everything academies get →")}</Link>
        </p>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Frequently asked questions")}</h2>
        {FAQ.map(({ q, a }) => (
          <div className="mkt-faq" key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
      </section>

      <section className="mkt-section" aria-label={tr("Start")}>
        <h2>{tr("Start teaching on Chess Nexus")}</h2>
        <p className="mkt-p">
          {tr("Create your coach account, add your students and run your first class.")}{" "}
          <Link to="/live-chess-classroom">{tr("See the live classroom")}</Link> ·{" "}
          <Link to="/chess-coach-guide">{tr("Read the coach guide")}</Link>
        </p>
      </section>
    </FeaturePageLayout>
  );
}
