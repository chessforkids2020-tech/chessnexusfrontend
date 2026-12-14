// src/pages/marketing/CoachPricingPage.jsx — /chess-coach-pricing
//
// REWRITTEN 2026-11-27 for the free model: coaching software is free for every
// coach — individual coaches get the full coach plan, academies are free for up
// to 10 coaches (Institute covers unlimited coaches). The previous version is in
// frontend/backups/coaching-and-payment-pages-2026-11-27.md.
//
// Wording rules (owner): say "free" — never "free forever", never "no payment",
// no free time period, no "pay once for everyone". The one-time verification fee
// is stated plainly because it is real (backend config/protectionFee.js).
//
// Everything here is STATIC text — prerender.js aborts API calls, and crawlers /
// AI assistants read the snapshot. Numbers mirror backend/config/coachPlans.js
// (coach plan), academyPlans.js (free + institute) and protectionFee.js.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import AudienceSplit from "../../components/marketing/AudienceSplit";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coach-pricing";

const COACH_INCLUDES = [
  tr("Up to 150 students"),
  tr("Unlimited batches"),
  tr("All 7 assignment types"),
  tr("Unlimited courses & lessons"),
  tr("Class schedule & attendance"),
  tr("Parent progress reports"),
  tr("Fee & payment tracking"),
  tr("Coach ↔ student chat"),
  tr("Unlimited live classes — no time limit, unlimited students in the room"),
  tr("Premium endgames & opening repertoire"),
  tr("Premium blunder library · 50 saved assignment packs"),
  tr("Team Race & Monthly Focus events"),
];

const FAQ = [
  {
    q: "Is Chess Nexus free for chess coaches?",
    a: "Yes. Every individual coach gets the full coach plan free: up to 150 students, assignments, unlimited courses, attendance, the class schedule, parent reports, premium coaching tools and the built-in live classroom with unlimited classes and unlimited students in the room.",
  },
  {
    q: "Is it free for academies too?",
    a: "Yes. An academy is free for up to 10 coaches. Every coach in the academy gets 100 students and the full live classroom, and the academy head gets one dashboard over every coach, student and class. Academies with more than 10 coaches use the Institute plan, which covers unlimited coaches.",
  },
  {
    q: "Is there any fee at all?",
    a: "Only a small one-time verification fee — ₹100 for an individual coach, or ₹250 once for a whole academy. It is due within your first 7 days, and live classes need it before the first class. It confirms every coach is a real coach, with no bots or fake accounts, and it is never asked again.",
  },
  {
    q: "Do I need a paid plan to teach live?",
    a: "No. Every coach gets the built-in live classroom: unlimited classes, no time limit and unlimited students in the room.",
  },
  {
    q: "Do my students pay anything?",
    a: "No. Students train free — puzzles, races, tournaments, studies, endgames and game analysis, with no ads.",
  },
];

export default function CoachPricingPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };
  const offerSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Chess Nexus — Coach Plan",
    description: "Free chess coaching software: up to 150 students, assignments, courses, attendance, parent reports and a built-in live classroom.",
    brand: { "@type": "Brand", name: "Chess Nexus" },
    offers: {
      "@type": "Offer", price: "0", priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: `https://www.chessnexus.in${CANONICAL}`,
    },
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coach Pricing — Free for Every Coach"),
        description:
          "Chess Nexus is free for every chess coach. Individual coaches get the full coach plan — up to 150 students, courses, assignments, parent reports and an unlimited live classroom. Academies are free for up to 10 coaches.",
        keywords:
          "chess coach pricing, free chess coaching software, chess academy software free, chess coaching platform cost, online chess classroom free",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🎓",
        coachTagline: true,
        h1: "Free for every coach",
        sub: tr("Individual coaches get every coaching tool free. Academies are free for up to 10 coaches. The full live classroom is included for everyone."),
        primary: { to: "/coach/onboarding", label: tr("Start coaching free") },
        secondary: { to: "/chess-academy-software", label: tr("Academies") },
      }}
      jsonLd={[faqSchema, offerSchema]}
      excludeSlug={CANONICAL}
    >
      <section className="mkt-section" aria-label={tr("Coach or academy")}>
        <h2>{tr("One coach, or a team of coaches?")}</h2>
        <p className="mkt-section-lead">
          {tr("Both are free. Pick the one that fits how you teach.")}
        </p>
        <AudienceSplit current="solo" />
      </section>

      <section className="mkt-section" aria-label={tr("Individual coaches")}>
        <h2>{tr("👤 Individual coaches — free")}</h2>
        <p className="mkt-section-lead">
          {tr("One plan with everything in it. Sign up, get verified, and start teaching.")}
        </p>
        <ul className="mkt-featurelist">
          {COACH_INCLUDES.map((f) => (
            <li key={f}>
              <span className="mkt-feat-ic" aria-hidden="true">✓</span>
              <span className="mkt-feat-tx"><strong>{f}</strong></span>
            </li>
          ))}
        </ul>
        <p className="mkt-p">
          <Link to="/free-chess-coaching-software">{tr("See everything included for coaches")}</Link>
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("Academies")}>
        <h2>{tr("🏫 Academies — free for up to 10 coaches")}</h2>
        <p className="mkt-section-lead">
          {tr("Bring your coaches together under one academy. Every coach gets 100 students and the full live classroom, and you get one dashboard over every coach, student and class — while still teaching your own students.")}
        </p>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr><th>{tr("Academy size")}</th><th>{tr("Price")}</th><th>{tr("Students per coach")}</th></tr>
            </thead>
            <tbody>
              <tr><td>{tr("Up to 10 coaches")}</td><td><strong>{tr("Free")}</strong></td><td>100</td></tr>
              <tr><td>{tr("More than 10 coaches (Institute)")}</td><td>$199 / ₹19,999 {tr("per month")}</td><td>100</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mkt-p">
          <Link to="/chess-academy-software">{tr("How academies work")}</Link> · <Link to="/chess-academy-pricing">{tr("Academy pricing")}</Link>
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("Verification")}>
        <h2>{tr("🛡️ One-time coach verification")}</h2>
        <p className="mkt-p">
          {tr("There is a small one-time verification fee — ₹100 for an individual coach, or ₹250 once for a whole academy. It is due within your first 7 days, and live classes need it before the first class. It confirms every coach is a real coach, with no bots or fake accounts, so the platform stays safe for kids. It is never asked again.")}
        </p>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Pricing FAQ")}</h2>
        <div className="mkt-faq">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="mkt-faq-item">
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mkt-section mkt-cta-section" aria-label={tr("Start")}>
        <h2>{tr("Start coaching free")}</h2>
        <p className="mkt-section-lead">{tr("Individual coach or academy — set up in a few minutes.")}</p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start coaching free")}</Link>
          <Link to="/chess-academy-software" className="mkt-btn">{tr("Academies")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}
