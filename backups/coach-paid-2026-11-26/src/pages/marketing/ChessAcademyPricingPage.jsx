// src/pages/marketing/ChessAcademyPricingPage.jsx — /chess-academy-pricing
//
// PUBLIC academy pricing. The in-app academy billing page (/academy/billing) is
// owner-only behind AcademyGate, so a prospective academy — and any AI/search
// crawler — could never reach these prices. This page mirrors what the billing
// page shows (coach count, per-coach students, TOTAL students, live limits and
// every included feature) in plain crawlable HTML, and additionally emits
// Product/Offer JSON-LD per plan so AI search can quote exact numbers.
//
// Plans come from the public GET /api/academy/plans so this stays in step with
// config/academyPlans.js automatically.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import AudienceSplit from "../../components/marketing/AudienceSplit";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-academy-pricing";

// FREE ACADEMY PROMO (2026-11-26): academy copy rewritten for "free up to 10
// coaches, Institute = paid unlimited". The paid Starter/Growth version of this
// file is saved in frontend/backups/academy-paid-2026-11-26/.
const FAQ = [
  {
    q: "How much does chess academy software cost?",
    a: "Running a chess academy on Chess Nexus is free for up to 10 coaches. For more than 10 coaches, the Institute plan is $199 per month (₹19,999) and covers unlimited coaches. Both plans give each coach 100 students and the full live classroom — unlimited classes a day with unlimited students in the room. One academy plan covers every coach; coaches never pay separately.",
  },
  {
    q: "How many coaches can join one academy?",
    a: "Up to 10 coaches on the free plan, and Institute has no coach limit at all — add as many as your academy needs. Both plans give every coach the same 100 students, so moving up only ever buys you more coaches.",
  },
  {
    q: "What does each coach get in an academy?",
    a: "Every coach in the academy gets a full coach account: their own student roster of up to 100 students, course builder, assignments, attendance, class schedule, parent progress reports and the built-in live classroom with unlimited classes a day, unlimited students in the room and classes up to 120 minutes or with no time limit at all. Every plan also makes each coach an elite coach — unlimited Team Race events and unlimited Monthly Focus challenges — plus premium endgames, the premium blunder library, unlimited courses and lessons and a cloud opening repertoire.",
  },
  {
    q: "How does academy billing work?",
    a: "Academies with up to 10 coaches pay nothing — the free plan switches on by itself. Above 10 coaches, the academy pays for all of its coaches in one place with the Institute plan, monthly or for three months, and every member coach is given its entitlements automatically. Individual coaches never handle their own billing.",
  },
  {
    q: "Is there a discount for more coaches?",
    a: "Up to 10 coaches are free, and $199 covers unlimited coaches — there is no per-coach charge at all. Paying for three months at once takes 10% off.",
  },
  {
    q: "Which currencies can an academy pay in?",
    a: "Prices are shown here in US dollars. At checkout an academy is billed in the currency for its country — Indian rupees, US dollars, euros, pounds, Australian and Canadian dollars, Singapore dollars or UAE dirhams. India is priced separately for the Indian market.",
  },
  // Replaced the old "two plan families" question. There is no longer a
  // "Without Live Classroom" / "With Live Classroom" split to explain — every
  // academy plan carries the full classroom, so the only question left is what
  // actually changes as you move up the three plans.
  {
    q: "What is the difference between the free and paid academy plans?",
    a: "Only the number of coaches. Free covers up to 10 coaches, and Institute is unlimited. Everything else is identical on both: 100 students for every coach, unlimited live classes a day with unlimited students in the room, classes up to 120 minutes or with no time limit, unlimited courses and lessons, premium endgames, the premium blunder library, a cloud opening repertoire and elite-coach perks for every coach.",
  },
  {
    q: "What happens if the academy plan expires?",
    a: "If the academy has 10 coaches or fewer, it simply moves to the free plan. Otherwise coaches are not locked out: each member coach keeps their current plan on a short exit trial so they have time to set up their own subscription, and every student, course and record stays exactly where it is.",
  },
  {
    q: "Can the academy head still coach their own students?",
    a: "Yes. The head of the academy is a full coach too — own students, own courses, own live classes — plus the academy dashboard for the whole organisation, all from one login.",
  },
];

// This PUBLIC page quotes USD (same reasoning as CoachPricingPage): most of its
// non-Indian traffic can't read a rupee figure. Every currency is still offered
// at checkout. Falls back to the INR base only if a plan has no USD price.
function money(plan) {
  const cents = plan?.monthlyPrices?.USD;
  if (cents == null) {
    const paise = plan?.monthlyPrice;
    if (!paise) return "Free";
    return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
  }
  if (!cents) return "Free";
  return `$${Math.round(cents / 100).toLocaleString("en-US")}`;
}
const usd = (plan) => (plan?.monthlyPrices?.USD != null ? plan.monthlyPrices.USD / 100 : null);

// JSON can't carry Infinity — academyPlansForWire() sends -1 for "unlimited".
const isUnlimited = (n) => n == null || n < 0;
function classesPerDay(lc) {
  return isUnlimited(lc?.meetingsPerDay) ? tr("Unlimited") : tr("{meetingsPerDay} per day", { meetingsPerDay: lc.meetingsPerDay });
}
function liveSentence(lc) {
  if (!lc) return "—";
  const room = isUnlimited(lc.maxStudents) ? tr("unlimited students in one room") : tr("{maxStudents} students (+ coach) in one room", { maxStudents: lc.maxStudents });
  const len = lc.unlimitedLength ? tr("up to {durationMin} min each or unlimited", { durationMin: lc.durationMin }) : tr("up to {durationMin} min each", { durationMin: lc.durationMin });
  return `${classesPerDay(lc)} · ${len} · ${room}`;
}
// Coach cap. Institute has NO coach limit, and academyPlansForWire() sends -1 for
// that (JSON can't carry Infinity), so print "Unlimited" rather than "Up to -1".
const coachCap = (p) => (isUnlimited(p?.maxCoaches) ? tr("Unlimited") : tr("Up to {maxCoaches}", { maxCoaches: p.maxCoaches }));

// NOTE: the old totalStudents() helper (maxCoaches × studentsPerCoach) is gone
// along with the "Total students" column and prose that used it. Institute has
// unlimited coaches, so any such figure would state a cap that no longer exists.

// The plan table. There is now ONE list of three plans — the "with" / "without
// live classroom" families are gone, so this renders once rather than per family.
function PlanTable({ plans }) {
  return (
    <div className="mkt-table-wrap">
      <table className="mkt-table">
        <thead>
          <tr>
            <th>{tr("Plan")}</th>
            <th>{tr("Per month (USD)")}</th>
            <th>{tr("Coaches")}</th>
            <th>{tr("Students per coach")}</th>
            <th>{tr("Live classes per coach")}</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id}>
              <td><strong>{p.name}</strong></td>
              <td>{money(p)}</td>
              <td>{coachCap(p)}</td>
              <td>{p.studentsPerCoach}</td>
              <td>{liveSentence(p.liveClass)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Full per-plan breakdown — the same detail the in-app billing page shows, in
// crawlable prose so an AI answering "what does each coach get?" can read it.
function PlanCards({ plans }) {
  return (
    <ul className="mkt-featurelist" style={{ marginTop: 22 }}>
      {plans.map((p) => (
        <li key={p.id}>
          <span className="mkt-feat-ic" aria-hidden="true">🏫</span>
          <span className="mkt-feat-tx">
            <strong>{p.name} — {money(p)} {tr("per month")}</strong>
            <span>
              {isUnlimited(p.maxCoaches)
                ? <>{tr("Covers an")} <strong>{tr("unlimited number of coaches")}</strong> {tr("on one bill.")} </>
                : <>{tr("Covers up to")} <strong>{p.maxCoaches} coaches</strong> {tr("on one bill.")} </>}
              {tr("Each coach gets up to")} <strong>{p.studentsPerCoach} {tr("students")}</strong> {tr("of their own.")}
              {tr("Live classes for every coach:")} {liveSentence(p.liveClass)}.
              Every coach also gets their own course builder, assignments, attendance,
              class schedule and parent progress reports
              {(p.features || []).length ? `, plus: ${(p.features || []).join(", ")}` : ""}.
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function ChessAcademyPricingPage() {
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    api
      .get("/api/academy/plans")
      .then((r) => { if (alive) setData(r.data); })
      // Leave `data` NULL on failure so the static fallback table renders. Setting
      // it to an empty object made `!data` false while `allPlans.length > 0` was
      // also false, so the page showed NO prices at all — which is exactly what
      // prerender produces, since it aborts every API call.
      .catch(() => { if (alive) setData(null); });
    return () => { alive = false; };
  }, []);

  const families = data?.families || [];
  const allPlans = families.flatMap((f) =>
    (f.order || []).map((id) => data?.plans?.[id]).filter(Boolean)
  );

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  // Per-plan Product/Offer schema so AI search and rich results can quote exact
  // prices and limits instead of guessing from prose.
  const productSchemas = allPlans.map((p) => ({
    "@context": "https://schema.org",
    "@type": "Product",
    name: tr("Chess Nexus Academy — {name}", { name: p.name }),
    description:
      `Chess academy plan for ${isUnlimited(p.maxCoaches) ? tr("unlimited coaches") : `up to ${p.maxCoaches} coaches`} ` +
      tr("with {studentsPerCoach} students per coach. ", { studentsPerCoach: p.studentsPerCoach }) +
      tr("Live classes per coach: {v0}.", { v0: liveSentence(p.liveClass) }),
    category: "Chess academy management software",
    offers: {
      "@type": "Offer",
      price: usd(p) != null ? String(usd(p)) : undefined,
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: `https://www.chessnexus.in${CANONICAL}`,
    },
  }));

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Academy Pricing — Free for up to 10 Coaches"),
        description:
          "Chess Nexus academy pricing: free for up to 10 coaches, and $199/mo for unlimited coaches. Every plan gives every coach 100 students and unlimited live classes with unlimited students in the room. One plan covers every coach.",
        keywords:
          "chess academy pricing, chess academy software cost, chess institute software pricing, multi coach chess platform price, chess school software cost, how much does chess academy software cost",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🏫",
        h1: "Academy pricing",
        sub:
          "Free for up to 10 coaches, each with 100 students and an unlimited live classroom. More than 10? One plan covers unlimited coaches. Coaches never pay separately.",
        primary: { to: "/coach/onboarding", label: tr("Get started free") },
        secondary: { to: "/chess-academy-software", label: tr("How academies work") },
      }}
      jsonLd={[faqSchema, ...productSchemas]}
      excludeSlug={CANONICAL}
    >
      {/* Mirror of the block on the coach pricing page — same two cards, with the
          academy side marked as the current page. */}
      <section className="mkt-section" aria-label={tr("Coach or academy")}>
        <h2>{tr("First — are you an academy, or one coach?")}</h2>
        <p className="mkt-section-lead">
          {tr("Chess Nexus is sold two ways. This page covers")} <strong>{tr("academies and institutes")}</strong>{" "}
          with several coaches. If you teach alone, individual coach plans are cheaper — and
          free up to 30 students.
        </p>
        <AudienceSplit current="academy" />
      </section>

      <section className="mkt-section" aria-label={tr("How academy pricing works")}>
        <h2>{tr("How academy pricing works")}</h2>
        <p className="mkt-section-lead">
          {tr("An academy buys")} <strong>{tr("one plan")}</strong>{tr(", and that plan decides exactly one thing:")}
          how many coaches you can have. Everything each coach gets — 100 students and the
          full unlimited live classroom — is identical on both plans.
        </p>
        <ul className="mkt-featurelist">
          <li>
            <span className="mkt-feat-ic" aria-hidden="true">👥</span>
            <span className="mkt-feat-tx">
              <strong>{tr("Coaches")}</strong>
              <span>Up to 10 free, and unlimited on Institute. Invite them by email or link; remove them any time.</span>
            </span>
          </li>
          <li>
            <span className="mkt-feat-ic" aria-hidden="true">🎓</span>
            <span className="mkt-feat-tx">
              <strong>{tr("Students per coach")}</strong>
              <span>{tr("100 students for every coach in the academy, on every plan — not shared between them.")}</span>
            </span>
          </li>
          <li>
            <span className="mkt-feat-ic" aria-hidden="true">🎥</span>
            <span className="mkt-feat-tx">
              <strong>{tr("Live classroom")}</strong>
              <span>{tr("Unlimited live classes a day for every coach, with unlimited students in the room and classes up to 120 minutes or with no time limit at all.")}</span>
            </span>
          </li>
          <li>
            <span className="mkt-feat-ic" aria-hidden="true">💳</span>
            <span className="mkt-feat-tx">
              <strong>{tr("One bill")}</strong>
              <span>{tr("The academy pays centrally. No coach ever enters a card or manages a subscription.")}</span>
            </span>
          </li>
        </ul>
      </section>

      {/* ONE section, three plans. This used to render a section per family
          ("with" and "without live classroom") plus a six-row comparison table
          below it; both families and three of the six plans no longer exist in
          config/academyPlans.js, so all of that collapsed into this one list. */}
      <section className="mkt-section" aria-label={tr("Academy plans")}>
        <h2>{tr("Academy plans")}</h2>
        <p className="mkt-section-lead">
          Two plans, both with the full live classroom. Every coach on every plan gets
          100 students, unlimited live classes a day and unlimited students in the room —
          so the only question is how many coaches your academy has.
        </p>
        <p className="mkt-p">
          ⭐ <strong>{tr("Every academy plan makes each of your coaches an elite coach")}</strong> —
          unlimited Team Race events and unlimited Monthly Focus challenges, plus premium
          endgames, the premium blunder library and a cloud opening repertoire.
        </p>

        {/* Static fallback, mirroring CoachPricingPage: prerender.js aborts every
            API call, so /api/academy/plans never resolves at build time and the
            crawled snapshot would otherwise show "Loading plans…" with no prices
            at all. This table is what crawlers and AI assistants actually read.
            Mirrors backend/config/academyPlans.js — keep in step. */}
        {!data && (
          <div className="mkt-table-wrap">
            <table className="mkt-table">
              <thead>
                <tr>
                  <th>{tr("Plan")}</th>
                  <th>{tr("Per month (USD)")}</th>
                  <th>{tr("Per month (INR)")}</th>
                  <th>{tr("Coaches")}</th>
                  <th>{tr("Students per coach")}</th>
                  <th>{tr("Live classes per coach")}</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><strong>{tr("Free")}</strong></td><td>{tr("Free")}</td><td>{tr("Free")}</td><td>{tr("Up to 10")}</td><td>100</td><td>{tr("Unlimited · up to 120 min or no limit · unlimited students")}</td></tr>
                <tr><td><strong>{tr("Institute")}</strong></td><td>$199</td><td>₹19,999</td><td><strong>{tr("Unlimited")}</strong></td><td>100</td><td>{tr("Unlimited · up to 120 min or no limit · unlimited students")}</td></tr>
              </tbody>
            </table>
            <p className="mkt-p">
              Every plan includes unlimited courses and lessons, the premium blunder library,
              premium endgames, a cloud opening repertoire and elite-coach perks for every
              coach — on one central bill, so no coach ever enters a card. Plans are bought by
              the month or in a 3-month term, and paying for 3 months up front takes 10% off.
            </p>
          </div>
        )}

        {allPlans.length > 0 && (
          <>
            <PlanTable plans={allPlans} />
            <PlanCards plans={allPlans} />
            <p className="mkt-p" style={{ fontSize: 13, opacity: 0.75, marginTop: 10 }}>
              Prices shown in US dollars. At checkout your academy is billed in its own currency —
              ₹ INR, €, £, A$, C$, S$ or د.إ. India is priced separately for the Indian market.
            </p>
          </>
        )}
      </section>

      <section className="mkt-section" aria-label={tr("What every coach gets")}>
        <h2>{tr("What every coach in your academy gets")}</h2>
        <p className="mkt-section-lead">
          {tr("Regardless of plan, every member coach has a complete coaching workspace of their own.")}
        </p>
        <ul className="mkt-featurelist">
          <li><span className="mkt-feat-ic" aria-hidden="true">🎓</span><span className="mkt-feat-tx"><strong>Their own students & batches</strong><span>{tr("A private roster the coach manages, grouped into batches for classes.")}</span></span></li>
          <li><span className="mkt-feat-ic" aria-hidden="true">📘</span><span className="mkt-feat-tx"><strong>{tr("Course builder")}</strong><span>{tr("Build a syllabus from studies, videos, master games and endgame positions.")}</span></span></li>
          <li><span className="mkt-feat-ic" aria-hidden="true">📝</span><span className="mkt-feat-tx"><strong>{tr("Assignments")}</strong><span>{tr("Set puzzle, blunder-fix and game-based homework, and track who completed what.")}</span></span></li>
          <li><span className="mkt-feat-ic" aria-hidden="true">🎥</span><span className="mkt-feat-tx"><strong>{tr("Live classroom")}</strong><span>{tr("HD video, screen share, one shared board the class follows, and play-in-class games.")}</span></span></li>
          <li><span className="mkt-feat-ic" aria-hidden="true">🗓️</span><span className="mkt-feat-tx"><strong>Class schedule & attendance</strong><span>{tr("Weekly class slots students can see, with attendance marked automatically.")}</span></span></li>
          <li><span className="mkt-feat-ic" aria-hidden="true">📊</span><span className="mkt-feat-tx"><strong>{tr("Parent progress reports")}</strong><span>{tr("A shareable report link for every student's parents.")}</span></span></li>
        </ul>
      </section>

      {/* The per-coach bulk-discount table was removed. It promised a discount
          "applied automatically to the combined total", but academyPriceForMonths
          never applied one — the tiers were displayed and never charged. Under the
          new flat pricing (one price per coach-count tier) there is no per-coach
          discount to advertise. The 3-month 10% IS real and is stated with the
          plans above. */}

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Academy pricing FAQ")}</h2>
        <div className="mkt-faq">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="mkt-faq-item">
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mkt-section" aria-label={tr("Individual coaches")}>
        <div className="mkt-callout">
          <div className="mkt-callout-icon" aria-hidden="true">🎓</div>
          <div>
            <h2>{tr("Teaching on your own? You don't need an academy plan")}</h2>
            <p>
              Academy plans exist for organisations with several coaches. A single coach
              {tr("teaching their own students is better off on an individual plan — those are")}{" "}
              <strong>{tr("free forever for up to 30 students")}</strong>{tr(", with paid tiers from")}
              {tr("$19/month and a live classroom on every plan.")}{" "}
              <Link to="/chess-coach-pricing">{tr("See individual coach pricing")}</Link>.
            </p>
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-cta-section" aria-label={tr("Start")}>
        <h2>{tr("Ready to bring your coaches together?")}</h2>
        <p className="mkt-section-lead">{tr("Start free, then create your academy when your team is ready.")}</p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Get started free")}</Link>
          <Link to="/chess-academy-software" className="mkt-btn">{tr("How academies work")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}
