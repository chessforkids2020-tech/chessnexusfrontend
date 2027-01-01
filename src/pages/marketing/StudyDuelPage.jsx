// pages/marketing/StudyDuelPage.jsx — public SEO page for Study Duel
// (/chess-study-duel). The real rooms live at /study/duel (login needed);
// every button here goes there, and ProtectedRoute sends guests to log in first.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-study-duel";
const APP = "/study/duel";

const FAQ = [
  {
    q: "What is Study Duel?",
    a: "Study Duel is a live chess study room for you and up to three friends. Everyone sees the same board in real time, you can talk over voice, and together you can go through games, race on puzzles, play each other and analyze the result.",
  },
  {
    q: "How do my friends join a Study Duel room?",
    a: "Create a room and you get a 6-character code. Share it with your friends; they enter the code on the Study Duel page and join the room straight away. A room holds up to 4 players.",
  },
  {
    q: "Who can move the pieces?",
    a: "The host controls the board and can hand control to one other player at a time. Everyone else watches the same position live, so the whole room stays on the same move.",
  },
  {
    q: "How does the puzzle race work?",
    a: "Everyone gets the same puzzle on their own board. A wrong move puts you out for that round. The first player to solve it wins the round, and then everyone sees the answer and can step through it together.",
  },
  {
    q: "Is anything saved?",
    a: "Rooms are live only — nothing in the room is stored. If you want to keep something, download the PGN or save the position into your own study.",
  },
];

export default function StudyDuelPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };

  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Study Duel — Study Chess Together With Friends, Live",
    description:
      "A live chess study room for up to 4 friends: one shared board, voice chat, puzzle races, friend games and shared game analysis.",
    url: `https://chessnexus.in${CANONICAL}`,
  };

  return (
    <FeaturePageLayout
      excludeSlug={CANONICAL}
      seo={{
        title: tr("Study Duel — Study Chess Together With Friends, Live"),
        description:
          "Study chess with up to 3 friends in one live room on Chess Nexus: a shared board, voice chat, puzzle races, friend games with a clock and shared Stockfish analysis.",
        keywords:
          "study chess with friends, chess study room, online chess study group, chess puzzle race with friends, analyze chess games together, chess voice chat, shared chess board",
        canonical: CANONICAL,
      }}
      jsonLd={[webPageSchema, faqSchema]}
      hero={{
        icon: "⚔️",
        h1: tr("Study Duel — Study Chess Together, Live"),
        sub: tr("One room, one board, up to 4 friends. Go through games together, race on puzzles, play each other and analyze the result — with voice chat, all in real time."),
        primary: { label: tr("Open Study Duel"), to: APP },
        secondary: { label: tr("Browse all features"), to: "/features" },
      }}
    >
      <section className="mkt-section">
        <h2>{tr("A study room for you and your friends")}</h2>
        <p className="mkt-section-lead">
          Create a room, share the 6-character code, and up to three friends join
          you on the same board. The host moves the pieces — or hands control to
          one friend at a time — and everyone sees every move the moment it is
          played. Turn on Stockfish or the Masters database and the whole room
          sees the same lines. Press "Join audio" to talk it through, or use the
          room chat.
        </p>
        <p className="mkt-section-lead">
          Bring something to study: one of your recent Chess Nexus, Lichess or
          Chess.com games, a PGN, a study or a famous master game. It lands on
          the shared board for everyone.
        </p>
      </section>

      <div className="mkt-callout">
        <div className="mkt-callout-icon">🧩</div>
        <div>
          <h2>{tr("Puzzle race: first to solve wins")}</h2>
          <p>
            Everyone gets the same puzzle on their own board. One wrong move and
            you're out for the round. The first player to find the whole line wins
            the point — then the answer appears for everyone, move by move.
          </p>
        </div>
      </div>

      <section className="mkt-section">
        <h2>{tr("Play each other, then analyze together")}</h2>
        <p className="mkt-section-lead">
          Pick who plays White and Black, choose a clock, and play a real game
          inside the room while the others watch. When it ends, the game goes
          straight onto the study board with a result pop-up — press Analyze and
          the room gets a shared review: blunders, mistakes and inaccuracies,
          accuracy for each side and the evaluation graph.
        </p>
        <div className="mkt-cta-row mkt-cta-row-start">
          <Link to={APP} className="mkt-btn mkt-btn-primary">
            {tr("Create a Study Duel room")}
          </Link>
          <Link to="/play-chess-with-friends" className="mkt-btn mkt-btn-ghost">
            {tr("Play chess with friends")}
          </Link>
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("Frequently asked questions")}</h2>
        <div className="mkt-faq">
          {FAQ.map(({ q, a }) => (
            <div className="mkt-faq-item" key={q}>
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </section>
    </FeaturePageLayout>
  );
}
