// src/pages/marketing/FreeAcademySoftwarePage.jsx — /free-chess-academy-software
//
// SEO page ALL ABOUT ACADEMIES (owner, 2026-11-28): free for up to 10 coaches,
// and everything an academy and its coaches get. Targets "free chess academy
// software", "chess school management software", "software to manage chess
// coaches" — a different intent from /chess-academy-software (how an academy
// works), so the two don't compete. Individual coaches: /chess-coach-software-features.
//
// FREE ACADEMY PROMO (backend config/academyPlans.js ACADEMY_FREE_PROMO): up to
// 10 coaches free with full perks; only Institute (unlimited coaches) is sold.
// Wording: "free" — never "free forever", no time periods, no "no payment", no
// "pay once for everyone". The ₹250 one-time academy verification fee is real
// (config/protectionFee.js) and stated plainly.
//
// Everything is INLINE STATIC TEXT (no fetch) — prerender/crawlers/AI read it.
// Plain-text copy for AI tools: public/ai/chess-academies.md.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from "../../i18n/LanguageContext";

const CANONICAL = "/free-chess-academy-software";

const STEPS = [
  ["Create your academy", "Start as a coach, then create the academy with its name and logo. You become the head of the academy."],
  ["Invite your coaches", "Invite coaches by username, or share your academy code so coaches can ask to join — you approve each request."],
  ["Every coach gets the full plan", "Each coach in the academy automatically gets 100 students and the full unlimited live classroom. Coaches never deal with billing."],
  ["Run the whole academy", "Watch every coach, student and class from one academy dashboard — and keep teaching your own students from the same login."],
];

const HEAD_GETS = [
  ["Academy dashboard", "One view over every coach, every student and every class in the academy, with activity for each coach."],
  ["Coach management", "Invite coaches by username, approve join requests made with your academy code, and remove coaches at any time."],
  ["Look inside each coach", "Open any coach to see their students and how those students are doing."],
  ["Academy-wide activities", "Create races, tournaments, Team Races and Monthly Focus challenges for the students of every coach at once, marked with your academy logo."],
  ["Your name and logo", "The academy appears under its own name and logo."],
  ["Chat with your coaches", "Message any coach in the academy directly."],
  ["You still coach", "The head of the academy is a full coach too — own students, courses, assignments and live classes. No second account."],
];

const COACH_GETS = [
  ["100 students per coach", "Every coach in the academy has their own roster of up to 100 students. Students are not shared between coaches."],
  ["Unlimited live classroom", "Unlimited live classes a day, no time limit and unlimited students in the room — HD video, screen share, one shared board, board control, waiting room, one-click homework, play in class and simul."],
  ["Every coaching tool", "Unlimited batches, 7 assignment types, unlimited courses and lessons, class schedule, automatic attendance, fee tracking and parent progress reports."],
  ["Premium training tools", "Premium endgames, the premium blunder library and the opening repertoire trainer, plus Team Race and Monthly Focus."],
];

const FAQ = [
  {
    q: "Is there free software for running a chess academy?",
    a: "Yes. Chess Nexus is free for a chess academy with up to 10 coaches. Every coach gets 100 students and the full unlimited live classroom, and the head of the academy gets one dashboard over every coach, student and class.",
  },
  {
    q: "How many coaches can a free academy have?",
    a: "Up to 10 coaches. For more than 10 coaches, the Institute plan has no coach limit.",
  },
  {
    q: "How many students can each coach in an academy have?",
    a: "Up to 100 students per coach. Each coach has their own roster — students are not shared between coaches.",
  },
  {
    q: "Do the coaches in my academy get the live classroom?",
    a: "Yes. Every coach in the academy gets the built-in live classroom with unlimited classes a day, no time limit and unlimited students in the room.",
  },
  {
    q: "Do my coaches need to pay or enter a card?",
    a: "No. Coaches join the academy and get the full plan automatically. They never handle billing.",
  },
  {
    q: "Is anything paid at all?",
    a: "Only a small one-time verification fee of ₹250 for the whole academy, due within the academy's first 7 days — live classes need it before the first class. It confirms the academy's coaches are real coaches — no bots or fake accounts — so the platform stays safe for kids. It is never asked again.",
  },
  {
    q: "Can the head of the academy teach their own students?",
    a: "Yes. The head of the academy is a full coach with their own students, courses and live classes, and switches between 'my students' and 'the whole academy' from the same login.",
  },
  {
    q: "Can a coach leave the academy later?",
    a: "Yes. A coach can ask to leave; the academy reviews the request and sets them up as an individual coach. Their students and history stay with them.",
  },
];

function FeatureList({ items }) {
  return (
    <ul className="mkt-featurelist">
      {items.map(([t, d]) => (
        <li key={t}><span className="mkt-feat-tx"><strong>{t}</strong><span>{d}</span></span></li>
      ))}
    </ul>
  );
}

export default function FreeAcademySoftwarePage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to run a chess academy on Chess Nexus",
    step: STEPS.map(([name, text], i) => ({ "@type": "HowToStep", position: i + 1, name, text })),
  };
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Chess Nexus — chess academy software",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web browser",
    url: `https://www.chessnexus.in${CANONICAL}`,
    description: "Free chess academy software for up to 10 coaches: an academy dashboard over every coach, student and class, with 100 students and an unlimited live classroom for every coach.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock", description: "Free for up to 10 coaches." },
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Free Chess Academy Software — Up to 10 Coaches"),
        description: "Free chess academy software for up to 10 coaches. Every coach gets 100 students and an unlimited live classroom; the head gets one dashboard over every coach, student and class.",
        keywords: "free chess academy software, chess academy management software, chess school software, manage chess coaches, chess academy app, multi-coach chess platform",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🏫",
        coachTagline: true,
        h1: "Free chess academy software — up to 10 coaches",
        sub: tr("Run your whole chess academy in one place. Every coach gets 100 students and the unlimited live classroom; you see everything from one dashboard."),
        primary: { to: "/coach/onboarding", label: tr("Onboard now") },
        secondary: { to: "/chess-coach-software-features", label: tr("Individual coach?") },
      }}
      jsonLd={[faqSchema, howToSchema, appSchema]}
      excludeSlug={CANONICAL}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }} />

      <section className="mkt-section" aria-label={tr("In short")}>
        <h2>{tr("In short")}</h2>
        <p className="mkt-p">
          <strong>A chess academy on Chess Nexus is free for up to 10 coaches.</strong> Every coach gets
          up to 100 students, every coaching tool and the built-in live classroom with unlimited classes,
          no time limit and unlimited students in the room. The head of the academy gets one dashboard
          over every coach, student and class, academy-wide activities, the academy's own name and logo —
          and still teaches their own students. For more than 10 coaches there is the Institute plan.
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("At a glance")}>
        <h2>{tr("At a glance")}</h2>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead><tr><th>{tr("What")}</th><th>{tr("Academy")}</th></tr></thead>
            <tbody>
              <tr><td>{tr("Price")}</td><td>{tr("Free for up to 10 coaches")}</td></tr>
              <tr><td>{tr("Coaches")}</td><td>{tr("Up to 10 (Institute: unlimited)")}</td></tr>
              <tr><td>{tr("Students per coach")}</td><td>100</td></tr>
              <tr><td>{tr("Live classes per coach")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Students in a live room")}</td><td>{tr("Unlimited")}</td></tr>
              <tr><td>{tr("Live class length")}</td><td>{tr("No time limit")}</td></tr>
              <tr><td>{tr("Academy dashboard")}</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Academy-wide activities")}</td><td>{tr("Included")}</td></tr>
              <tr><td>{tr("Head coach keeps teaching")}</td><td>{tr("Yes")}</td></tr>
              <tr><td>{tr("Ads")}</td><td>{tr("None")}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="mkt-section" aria-label={tr("How it works")}>
        <h2>{tr("How it works")}</h2>
        <ul className="mkt-featurelist">
          {STEPS.map(([t, d], i) => (
            <li key={t}><span className="mkt-feat-tx"><strong>{i + 1}. {t}</strong><span>{d}</span></span></li>
          ))}
        </ul>
      </section>

      <section className="mkt-section" aria-label={tr("What the head of the academy gets")}>
        <h2>{tr("What the head of the academy gets")}</h2>
        <FeatureList items={HEAD_GETS} />
      </section>

      <section className="mkt-section" aria-label={tr("What every coach in the academy gets")}>
        <h2>{tr("What every coach in the academy gets")}</h2>
        <FeatureList items={COACH_GETS} />
        <p className="mkt-p">
          {tr("The full list of coaching tools is on")}{" "}
          <Link to="/chess-coach-software-features">{tr("chess coach software features")}</Link>.
        </p>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Academy questions")}</h2>
        {FAQ.map(({ q, a }) => (
          <div className="mkt-faq" key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
      </section>

      <section className="mkt-section" aria-label={tr("Start")}>
        <h2>{tr("Bring your academy onto Chess Nexus")}</h2>
        <p className="mkt-p">
          {tr("Start as a coach, then create your academy and invite your team.")}{" "}
          <Link to="/chess-academy-software">{tr("How academies work")}</Link> ·{" "}
          <Link to="/chess-academy-pricing">{tr("Academy plans")}</Link>
        </p>
      </section>
    </FeaturePageLayout>
  );
}
