import { Link } from "react-router-dom";
import { t as tr } from '../../i18n/LanguageContext';

/**
 * Single source of truth for the public SEO feature pages.
 * Every feature page links to all the others (minus itself) via this grid,
 * which drives internal linking / crawl-depth for Google ranking.
 *
 * `slug`    -> the public marketing URL (keyword-rich, login-free)
 * `appPath` -> the real in-app route the page's CTA deep-links into
 * `title` / `blurb` are English keys, translated when the grid renders (not
 * here at module load, which fixed them in whatever language loaded first).
 */
export const FEATURES = [
  {
    slug: "/chess-puzzles",
    appPath: "/puzzles-hub",
    icon: "🧩",
    title: "Chess Puzzles",
    blurb:
      "Daily puzzles from super-grandmaster games, the Monthly Focus challenge, TTT and Bingo. A free, fun way to train tactics.",
  },
  {
    slug: "/chess-tactics-race",
    appPath: "/arena-race",
    icon: "🏁",
    title: "Puzzle Race",
    blurb:
      "Solve as many tactics as you can against the clock. Timed puzzle races by theme, with live leaderboards.",
  },
  {
    slug: "/play-chess-online",
    appPath: "/games",
    icon: "♟️",
    title: "Play Chess Online",
    blurb:
      "Play live games against other members or challenge the Stockfish engine — all free, no ads.",
  },
  {
    slug: "/play-chess-with-friends",
    appPath: "/friend/new",
    icon: "🤝",
    title: "Play With Friends",
    blurb:
      "Create a private room, share a link and play 2-player chess with a friend in real time — free, no ads.",
  },
  {
    slug: "/masters-chess-games",
    appPath: "/master-games",
    icon: "👑",
    title: "Masters Games",
    blurb:
      "Play through famous grandmaster and World Champion games move by move, and guess the master's move — free.",
  },
  {
    slug: "/analyse-my-chess-game",
    appPath: "/game-analysis",
    icon: "🔬",
    title: "Analyse My Game",
    blurb:
      "Get a move-by-move review with a CAPS accuracy score, blunder detection, piece heatmaps and session badges.",
  },
  {
    slug: "/improve-at-chess",
    appPath: "/dashboard",
    icon: "🧭",
    title: "Improve at Chess",
    blurb:
      "Your Nexus Guide studies your own games, finds your weaknesses, replays your mistakes and drills the tactics you keep missing — free.",
  },
  {
    slug: "/chess-practice-streak",
    appPath: "/dashboard",
    icon: "🔥",
    title: "Practice Streak & Weekly Report",
    blurb:
      "Practise five days running and unlock a report on every game you played — accuracy by phase, how you defend, the endgames you reached, and a study plan from your own mistakes.",
  },
  {
    slug: "/chess-coaching",
    appPath: "/coach/onboarding",
    icon: "🎓",
    title: "Chess Coaching Platform",
    blurb:
      "A free toolkit for chess coaches and academies — student roster & batches, assignments, course builder, private class races and parent reports.",
  },
  {
    slug: "/free-chess-coaching-software",
    appPath: "/coach/onboarding",
    icon: "🆓",
    title: "Free Coach Plan",
    blurb:
      "Every coaching tool, free — no card needed. Exactly what is included.",
  },
  // COACH FREE PROMO (2026-11-26): the founding-coaches card ("Pro plan free for
  // a full year") is hidden — every coach already gets the full plan free.
  // Restore from frontend/backups/coach-paid-2026-11-26/ when paid plans return.
  {
    slug: "/chess-coach-software-features",
    appPath: "/coach/onboarding",
    icon: "🧰",
    title: "Chess Coach Software",
    blurb:
      "Every feature an individual coach gets, free — up to 150 students and an unlimited live classroom.",
  },
  {
    slug: "/free-chess-academy-software",
    appPath: "/coach/onboarding",
    icon: "🏛️",
    title: "Free Chess Academy Software",
    blurb:
      "All about academies — free for up to 10 coaches, 100 students each, one dashboard over everything.",
  },
  {
    slug: "/chess-academy-software",
    appPath: "/coach/onboarding",
    icon: "🏫",
    title: "Chess Academy Software",
    blurb:
      "Run a multi-coach academy from one place — free for up to 10 coaches. Invite your coaches and oversee every coach, student and class while still coaching your own.",
  },
  {
    slug: "/live-chess-classroom",
    appPath: "/coach/onboarding",
    icon: "🎥",
    title: "Live Chess Classroom",
    blurb:
      "Teach chess live without Zoom — HD video, screen share and one shared board every student sees, with attendance marked automatically.",
  },
  {
    slug: "/chess-endgame-training",
    appPath: "/study/endgames",
    icon: "♔",
    title: "Endgame Training",
    blurb:
      "Endgames pulled from real master games, grouped by type — then play them out against Stockfish until you can actually convert them.",
  },
  {
    slug: "/chess-opening-repertoire",
    appPath: "/masters-chess-games",
    icon: "📖",
    title: "Opening Repertoire",
    blurb:
      "Build your repertoire on the board, drill it with spaced repetition, and find the exact move where you left your prep in real games.",
  },
  {
    slug: "/chess-courses",
    appPath: "/coach/onboarding",
    icon: "📚",
    title: "Chess Course Builder",
    blurb:
      "Build an ordered syllabus from your studies, built-in studies, videos, master games and endgames — enrolled to a whole batch.",
  },
  {
    slug: "/chess-progress-reports",
    appPath: "/coach/onboarding",
    icon: "📊",
    title: "Progress Reports",
    blurb:
      "One shareable link per student — rating, puzzles, assignments, attendance and recent games. Parents need no account.",
  },
  {
    slug: "/chess-coach-guide",
    appPath: "/coach/onboarding",
    icon: "📖",
    title: "Complete Coach Guide",
    blurb:
      "How everything works, step by step — onboarding, students, batches, assignments, courses, schedule, attendance, parent reports and the built-in live classroom.",
  },
  // COACH FREE PROMO (2026-11-26): coach referral card removed while nothing is sold —
  // restore from frontend/backups/coach-paid-2026-11-26/.
  {
    slug: "/chess-coaching-questions",
    appPath: "/coach/onboarding",
    icon: "❓",
    title: "Coaching Questions Answered",
    blurb:
      "Straight answers for coaches — managing students, running online classes, organizing batches, homework, tracking progress and starting an academy.",
  },
  // 3D ARENA HIDDEN (2026-12-30): taken off the Features page for now; to bring
  // it back, restore this card:
  // {
  //   slug: "/3d-chess-arena-tournament",
  //   appPath: "/3d-chess-arena-tournament",
  //   icon: "🏟️",
  //   title: "3D Chess Arena",
  //   blurb:
  //     "Enter an immersive 3D world as an avatar — play real-time tournaments at the table and solve tactics in a 5-stage Puzzle Hall with live leaderboards and chat.",
  // },
  {
    slug: "/chess-study",
    appPath: "/study",
    icon: "📚",
    title: "Chess Study",
    blurb:
      "Structured lessons and tests — basic tactics, openings, endgames and positional play — chapter by chapter.",
  },
  {
    slug: "/chess-study-duel",
    appPath: "/study/duel",
    icon: "⚔️",
    title: "Study Duel",
    blurb:
      "A live study room for up to 4 friends: one shared board, voice chat, puzzle races, friend games and shared analysis.",
  },
  {
    slug: "/chess-community",
    appPath: "/social",
    icon: "🤝",
    title: "Chess Community",
    blurb:
      "Follow friends, join clubs, see live activity feeds and weekly leaderboards in the Chess Nexus social hub.",
  },
];

/**
 * Renders the cross-link card grid.
 * @param {string} [exclude] - slug to omit (the current page).
 * @param {string} [linkTo]  - "slug" (default, links to the marketing page)
 *                             or "app" (links straight into the live app).
 */
export default function FeatureLinkGrid({ exclude, linkTo = "slug" }) {
  const items = FEATURES.filter((f) => f.slug !== exclude);

  return (
    <div className="mkt-grid">
      {items.map((f) => (
        <Link
          key={f.slug}
          to={linkTo === "app" ? f.appPath : f.slug}
          className="mkt-card"
        >
          <span className="mkt-card-icon" aria-hidden="true">{f.icon}</span>
          <h3>{tr(f.title)}</h3>
          <p>{tr(f.blurb)}</p>
          <span className="mkt-card-cta">{tr("Learn more →")}</span>
        </Link>
      ))}
    </div>
  );
}
