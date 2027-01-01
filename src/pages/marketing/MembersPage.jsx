import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import SEO from "../../components/SEO";
import { t as tr } from '../../i18n/LanguageContext';
// Modern theme: shared .ui-* components plus css/members.css.
import '../../css/members.css';

const CANONICAL = "/members";

// Free coach roster cap — mirrors PLANS.free.maxStudents in
// backend/config/coachPlans.js. Keep the two in step if the cap ever moves.
// COACH FREE PROMO (2026-11-26): FREE_STUDENTS (30) no longer quoted. Paid copy in
// frontend/backups/coach-paid-2026-11-26/.

// ── NEXUS TITLES ───────────────────────────────────────────────────────────
// Shown before the name the way a FIDE title is ("NS Hikaru") — chess players
// read a title instantly, where a "supporter badge" means nothing.
//
// Prices mirror COFFEE_TIERS_INR / COFFEE_TIERS_USD in pages/BuyMeACoffee.jsx,
// and the rules mirror TIER_TITLES + titleFor() in models/CoffeeSupporter.js.
// Keep them in step if either changes.
// What an ACTIVE SUPPORTER unlocks.
//
// This list mirrors "WHAT A SUPPORTER GETS" in backend/helpers/privileged.js —
// the single definition every feature gate reads (isPrivileged()). A supporter
// IS elite as far as access is concerned; they simply do not carry the `elite`
// role, which stays admin-granted and never expires. Keep the two in step.
const SUPPORTER_UNLOCKS = [
  { icon: "🎯", title: tr("Monthly Focus challenges"), desc: tr("Create your own month-long daily challenges, with XP and a leaderboard for everyone taking part.") },
  { icon: "👥", title: tr("Team Races"), desc: tr("Host and run team-based puzzle races — set them up and invite players to compete.") },
  { icon: "📖", title: tr("Opening repertoire"), desc: tr("Unlimited cloud saves for your repertoire, instead of the standard limit.") },
  { icon: "♟️", title: tr("Endgame trainer — no XP"), desc: tr("The premium endgame library and playing positions out against the engine, without spending any XP.") },
  { icon: "📚", title: tr("Books, free"), desc: tr("Read the Chess Nexus book library free.") },
  { icon: "📈", title: tr("Weekly streak report — no XP"), desc: tr("Your weekly progress report unlocked without spending XP on it.") },
];

const NEXUS_TITLES = [
  {
    code: "NS",
    name: "Nexus Supporter",
    role: "Supports the platform",
    how: "Given to members who support Chess Nexus",
    desc: tr("Held by members who back the growth of Chess Nexus. NS is carried before your name wherever you play — leaderboards, chat, your profile, every race and tournament you enter."),
    accent: "ns",
  },
  {
    code: "NX",
    name: "Nexus Expert",
    role: "Supports the platform",
    how: "Given to members who support Chess Nexus",
    desc: tr("The senior supporter title. NX works exactly as NS does — same recognition, carried the same way, at a higher standing."),
    accent: "nx",
  },
  {
    code: "NC",
    name: "Nexus Coach",
    role: "Builds the community",
    how: "Awarded to the most active coaches — cannot be bought",
    desc: tr("Awarded to the coaches who build this community — teaching here regularly, bringing their own academy across, and introducing other academies and coaches to Chess Nexus. It recognises contribution, not payment, and it never expires."),
    accent: "nc",
    earned: true,
  },
];

// What every signed-up player gets, at no cost.
const USER_PERKS = [
  { icon: "🧩", title: tr("All puzzles & training"), desc: tr("Daily puzzles, themed tactics, rating-band and piece-count training in Healthy Mix — solve as much as you want, with no daily limit.") },
  { icon: "⚡", title: tr("All races"), desc: tr("Timed Race, Arena Race and Team Race — beat the clock and climb the live leaderboards.") },
  { icon: "📈", title: tr("Analyse your own games"), desc: tr("Import from Lichess or Chess.com and review any game with engine evaluation, accuracy, blunder detection and a phase-by-phase breakdown. The engine runs in your browser, so analysis is unlimited and free.") },
  { icon: "📚", title: tr("Studies & timed tests"), desc: tr("Work through Nexus studies chapter by chapter, then sit timed study tests that grade you and track progress over time.") },
  { icon: "🏆", title: tr("Tournaments"), desc: tr("Join arena tournaments and compete across multiple rounds with full leaderboards.") },
  { icon: "♟️", title: tr("Endgame trainer"), desc: tr("Drill essential endgames from a free library of positions, then play them out against the engine at your chosen strength. A deeper premium set unlocks with the XP you earn as you play.") },
  { icon: "🎮", title: tr("3D Arena Tournament"), desc: tr("Play in realistic 3D tournament environments — 3D boards with atmospheric effects, camera controls and real-time spectator views.") },
  { icon: "🧩✨", title: tr("3D Puzzle Room"), desc: tr("Solve puzzles with friends and other players in real-time 3D puzzle rooms — collaborate, compete and learn together.") },
  { icon: "💬", title: tr("Chat & friends"), desc: tr("Message friends, coaches and teammates, create group chats, and see who is online right now.") },
  { icon: "🏛️", title: tr("Clubs"), desc: tr("Create or join chess clubs for club activities, internal tournaments, club leaderboards and team puzzle challenges.") },
  { icon: "🔥", title: tr("Streaks, XP & badges"), desc: tr("Build a daily practice streak, earn XP for everything you solve, and unlock achievement badges shown on your public profile.") },
];

// Extra abilities Elite members unlock. Coach access is deliberately NOT listed
// here any more: coaching is free for everyone up to the free-plan cap, so
// presenting it as an Elite unlock both undersold the free plan and misled.
const ELITE_PERKS = [
  { icon: "👥", title: tr("Create Team Races"), desc: tr("Set up your own team-based puzzle races and invite players to compete.") },
  { icon: "🎯", title: tr("Create Monthly Focus challenges"), desc: tr("Design month-long daily challenges with XP and leaderboards for the community.") },
  { icon: "🧊", title: tr("Create 3D Arena Tournaments"), desc: tr("Host immersive 3D arena tournaments — a premium way to run events.") },
  { icon: "♟️", title: tr("Premium tools included"), desc: tr("Premium endgame positions and the opening repertoire trainer are open to you without spending XP.") },
];

// What coaches can do. Everything here is on the free plan unless the entry
// says otherwise — the free plan is the product, not a trial.
const COACH_PERKS = [
  { icon: "🎥", title: tr("Built-in live classroom"), desc: tr("Teach inside the app — HD video, screen share and one shared board. Give a student control to play their move, load studies, endgames, puzzles or master games onto the board, and run a waiting room with raise-hand, mic and camera controls. Attendance marks itself as students join. Unlimited live classes and unlimited students in the room — free.") },
  { icon: "📋", title: tr("Seven kinds of assignment"), desc: tr("Puzzle topics by theme or rating band, whole studies, timed Study Tests, Timed Races, Arena Tournaments, 'find the blunder' tasks from real games, and custom positions played out against Stockfish.") },
  { icon: "📚", title: tr("Course builder"), desc: tr("Build a course as your curriculum — order lessons from your own studies, Nexus studies, videos, master games and endgame positions, then enrol a whole batch at once and watch progress lesson by lesson.") },
  { icon: "👥", title: tr("Batches"), desc: tr("Group students into batches and assign work, courses and class times to the whole group instead of one student at a time.") },
  { icon: "🗓️", title: tr("Class schedule"), desc: tr("Set your weekly class slots with IST times and a meeting link. Students see them on their My Coach page, and everyone is notified automatically when a slot changes.") },
  { icon: "📊", title: tr("Track every student"), desc: tr("See each student's solved/failed/streak, accuracy, grades and the exact moves they played — including their wrong answers, so you can teach from the mistake.") },
  { icon: "📨", title: tr("Parent progress reports"), desc: tr("Share a link that shows a parent how their child is doing — activity, accuracy, streaks and recent work — without the parent needing an account.") },
  { icon: "📝", title: tr("Attendance & fees"), desc: tr("Mark attendance, manage enrolment and record fee payments — built for running a real academy.") },
  { icon: "🗂️", title: tr("Your coaching library"), desc: tr("Save assignment templates, positions and games you reuse, and pull from the Nexus blunder library instead of rebuilding the same homework each term.") },
  { icon: "🏁", title: tr("Private class activities"), desc: tr("Run Arena Races just for your own students — your batch competes together, with nobody else in the room.") },
  { icon: "💬", title: tr("Coach & class chat"), desc: tr("One-to-one chat with any student plus dedicated class group chats for announcements, puzzles and feedback.") },
  { icon: "🔍", title: tr("Every game, every site"), desc: tr("Follow each student's games on Chess Nexus, Lichess and Chess.com and their puzzle progress, and analyse their last 50 games in one click to spot recurring weaknesses.") },
  { icon: "🎯", title: tr("Targeted exercises"), desc: tr("Turn a weakness into homework — puzzles on that exact theme, positions to play out against Stockfish, or the right study chapter.") },
];

function PerkList({ items }) {
  return (
    <ul className="mem-perks">
      {items.map((p) => (
        <li className="mem-perk" key={p.title}>
          <span className="mem-perk-icon" aria-hidden="true">{p.icon}</span>
          <div className="mem-perk-text">
            <h3 className="mem-perk-title">{p.title}</h3>
            <p className="ui-text-small">{p.desc}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// One themed card per audience. `id` doubles as the jump-link target.
function MemberSection({ id, icon, title, label, children }) {
  return (
    <section id={id} className="ui-card mem-section" aria-label={label}>
      <div className="ui-card-body">
        <h2 className="ui-section-title mem-section-title">
          <span className="mem-section-icon" aria-hidden="true">{icon}</span>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

export default function MembersPage() {
  const pageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Chess Nexus Members",
    description:
      `What members get on Chess Nexus — every player trains free with puzzles, races, studies, tournaments, clubs and unlimited analysis of their own games; coaches run a full academy free with a built-in live classroom, seven assignment types, courses, attendance and parent reports; Elite members can create Team Races, Monthly Focus challenges and 3D arena tournaments.`,
    url: `https://chessnexus.in${CANONICAL}`,
  };

  const JUMPS = [
    { id: "players", label: tr("Players") },
    { id: "coaches", label: tr("Coaches") },
    { id: "elite", label: tr("Elite") },
    { id: "titles", label: tr("Nexus titles") },
  ];

  return (
    <div className="ui-theme ui-page">
      <SEO
        title={tr("Members — Players, Coaches & Elite on Chess Nexus")}
        description={tr("What you get on Chess Nexus: every player trains free — puzzles, races, studies, tournaments, clubs and unlimited analysis of their own games. Coaches run an academy free, with a live classroom, seven assignment types, courses, attendance and parent reports.")}
        keywords="chess nexus members, free chess training, chess coach platform, free chess coaching software, chess course builder, chess attendance, parent progress reports, create team race, monthly focus challenge, 3d arena tournament, 3d puzzle room, chess clubs"
        canonical={CANONICAL}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(pageSchema)}</script>
      </Helmet>

      <div className="ui-container ui-container-medium">
        <header className="ui-page-header ui-page-header-center">
          <p className="ui-eyebrow">{tr("Membership")}</p>
          <h1 className="ui-page-title">{tr("Membership on Chess Nexus")}</h1>
          <p className="ui-page-subtitle">
            {tr("Every player gets the whole training platform free. Coaches run their academy free, and Elite members unlock extra ways to create and host.")}
          </p>
          <p className="ui-badge ui-badge-success mem-free">{tr("✅ Free to play · free to coach · no card required")}</p>
        </header>

        {/* Jump links: four long sections, so let people go straight to theirs. */}
        <nav className="mem-jumps" aria-label={tr("On this page")}>
          {JUMPS.map((j) => (
            <a key={j.id} href={`#${j.id}`} className="mem-jump">{j.label}</a>
          ))}
        </nav>

        <div className="ui-stack mem-stack">
          {/* ── All users ── */}
          <MemberSection id="players" icon="👤" title={tr("Every player")} label={tr("What every player gets")}>
            <p className="ui-text mem-lead">
              {tr("Sign up and start training — puzzles, races, studies, tournaments, clubs and analysis of your own games are all free, with no daily caps and no card. The only things behind a gate are the premium endgame set and the repertoire trainer, and XP you earn by playing opens those too.")}
            </p>
            <PerkList items={USER_PERKS} />
          </MemberSection>

          {/* ── Coaches ── */}
          <MemberSection id="coaches" icon="🎓" title={tr("Coaches")} label={tr("What coaches can do")}>
            {/* The whole coach solution is free (owner, 2026-11-30): same headline
                as the homepage; never a student cap, a class-length limit or a
                free time period. */}
            <p className="mem-coach-hero">
              <span>{tr("Your Chess Academy.")}</span>{" "}
              <span className="mem-coach-nowrap">{tr("Your Rules.")}<span className="mem-coach-zero">₹0</span></span>
            </p>
            <p className="ui-text mem-lead">
              <strong>{tr("Everything for coaches is free")}</strong>{" "}
              {tr("— classroom, curriculum, homework, attendance, fees and parent reports, with the unlimited live classroom and no card on file.")}
            </p>
            <PerkList items={COACH_PERKS} />
          </MemberSection>

          {/* ── Elite users ── */}
          <MemberSection id="elite" icon="⭐" title={tr("Elite members")} label={tr("What elite members can do")}>
            <p className="ui-text mem-lead">
              {tr("Elite is a small invited role for people who help run the community. Elite members get everything above, plus the power to create and host events for everyone else. Holding a Nexus title unlocks these same abilities — the difference is that Elite is granted by us and never expires, while a title is self-serve and lasts as long as you hold it.")}
            </p>
            <PerkList items={ELITE_PERKS} />
          </MemberSection>

          {/* ── Nexus titles ──
              These titles are carried beside names all over the app, and nothing
              explained them anywhere — a new player saw "NC bb" on a leaderboard
              with no way to find out what it meant.

              Framing matters here: an earlier draft called them "letters before
              some names", which reduces a title to typography. Chess players care
              about titles specifically, so the copy names them as titles — held,
              carried and addressed by — never as decoration. */}
          <MemberSection id="titles" icon="🎖️" title={tr("Nexus titles — NS, NX and NC")} label={tr("Nexus titles explained")}>
            <p className="ui-text mem-lead">
              {tr("Chess Nexus has its own titles — NS, NX and NC — which recognise the different roles people play in this community.")}
            </p>
            <p className="ui-text mem-lead">
              {tr("Like any chess title, they are carried before your name wherever you play on Chess Nexus:")}{" "}
              <b className="mem-example">{tr("NS Hikaru")}</b>.{" "}
              {tr("Each one marks a different way a member contributes to the platform and represents it to everyone else.")}
            </p>

            <ul className="nx-titles">
              {NEXUS_TITLES.map((t) => (
                <li className={`nx-card nx-${t.accent}`} key={t.name}>
                  <div className="nx-card-top">
                    <span className="nx-code" aria-hidden="true">{t.code}</span>
                    <div>
                      <h3 className="nx-name">{t.name}</h3>
                      <p className="nx-role">{t.role}</p>
                    </div>
                  </div>
                  <p className="nx-desc">{t.desc}</p>
                  <p className="nx-how">
                    <span aria-hidden="true">{t.earned ? "🏅" : "⭐"}</span> {t.how}
                  </p>
                </li>
              ))}
            </ul>

            {/* What the title actually unlocks. The page previously implied a
                Nexus title was recognition only, while the Elite section above
                listed the same abilities as elite-exclusive — which undersold
                the titles and was simply wrong: see helpers/privileged.js. */}
            <h3 className="mem-sub">{tr("What a Nexus title unlocks")}</h3>
            <p className="ui-text-small mem-sub-lead">
              {tr("NS and NX open the same tools the Elite role does, for as long as the title is held:")}
            </p>
            <PerkList items={SUPPORTER_UNLOCKS} />

            <div className="mem-notes">
              <p>
                <b>{tr("NS and NX work the same way.")}</b>{" "}
                {tr("Both are supporter titles: you choose one, it is carried before your name across the whole platform, and NX simply sits above NS. NC is different in kind — it is awarded, never bought, so a coach who also supports us still carries NC, because it is the one that has to be earned.")}
              </p>
              <p>
                <b>{tr("♞ The Knight.")}</b>{" "}
                {tr("Members who support us at the entry level carry a knight beside their name instead of initials — the same recognition, without a lettered title.")}
              </p>
              <p>
                <b>{tr("What NC coaches get.")}</b>{" "}
                {tr("The title itself, which never expires, plus the full Chess Nexus coach plan, free.")}
              </p>
              <p>
                <b>{tr("Are you an active coach here?")}</b>{" "}
                {tr("NC is awarded, not sold — but you can put yourself forward. If you teach regularly on Chess Nexus, run your academy here, or introduce other academies and coaches to the platform, open")}{" "}
                <Link to="/chat" className="ui-link">{tr("your chat with the Nexus team")}</Link>{" "}
                {tr("and apply for your Nexus Coach title. We reply in the same conversation.")}
              </p>
              <p>
                <b>{tr("👑 Founding Supporter.")}</b>{" "}
                {tr("The first supporters carry a permanent crown beside their name. Unlike the titles above, it never expires — it was promised as permanent and it stays that way.")}
              </p>
              <p>
                <b>{tr("How long a title lasts.")}</b>{" "}
                {tr("You choose 1, 3, 6 or 12 months at checkout. It is a one-time payment with no auto-renewal — when the period ends the title simply stops showing, and you can renew whenever you like.")}
              </p>
              <p>
                <b>{tr("Never an advantage at the board.")}</b>{" "}
                {tr("A title unlocks tools for running things — challenges, races, your repertoire — but no extra moves and no edge over the person you are playing. Every puzzle, race, study and tournament here stays free for everyone.")}
              </p>
            </div>

            <div className="mem-cta-row">
              <Link to="/nexus-supporter" className="ui-btn ui-btn-primary">
                {tr("See who holds a title")}
              </Link>
              <Link to="/buy-coffee" className="ui-btn ui-btn-secondary">
                {tr("Become a supporter")}
              </Link>
            </div>
          </MemberSection>

          {/* ── Collaboration / become Elite ── */}
          <aside className="ui-card mem-callout">
            <div className="ui-card-body mem-callout-body">
              <span className="mem-callout-icon" aria-hidden="true">🤝</span>
              <div className="mem-callout-text">
                <h2 className="ui-section-title">{tr("Teach on Chess Nexus")}</h2>
                <p className="ui-text">
                  {tr("If you coach, you can move your whole academy here today — roster, classes, homework, attendance and parent reports — free, with no card. Hosting tournaments or partnering with us instead? Get in touch.")}
                </p>
                <div className="mem-cta-row">
                  <Link to="/chess-coaching" className="ui-btn ui-btn-primary">
                    {tr("Start coaching free")}
                  </Link>
                  <Link to="/chess-coach-software-features" className="ui-btn ui-btn-secondary">
                    {tr("See everything included")}
                  </Link>
                  <Link to="/contact" className="ui-btn ui-btn-ghost">
                    {tr("Contact us")}
                  </Link>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
