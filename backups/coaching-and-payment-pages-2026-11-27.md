# Coaching & payment pages — full snapshot (2026-11-27)

Saved before the /chess-coach-pricing rewrite and the removal of the Founding
Coaches page. Each section below is the COMPLETE source of one file, exactly as
it was at the time of saving. To restore a page, copy its code block back to the
path in its heading.

Older snapshots (paid Free/Pro/Coach and Starter/Growth wording) are in
`backups/coach-paid-2026-11-26/` and `backups/academy-paid-2026-11-26/`.

## Contents

- `src/pages/marketing/CoachPricingPage.jsx`
- `src/pages/marketing/ChessAcademyPricingPage.jsx`
- `src/pages/marketing/FreeCoachPlanPage.jsx`
- `src/pages/marketing/FoundingCoachesPage.jsx`
- `src/pages/marketing/CoachReferralPage.jsx`
- `src/pages/marketing/ChessCoachingPage.jsx`
- `src/pages/marketing/ChessAcademyPage.jsx`
- `src/pages/marketing/CoachGuidePage.jsx`
- `src/pages/marketing/CoachFaqPage.jsx`
- `src/pages/marketing/LiveClassroomPage.jsx`
- `src/pages/marketing/MembersPage.jsx`
- `src/pages/CoachHubPage.jsx`
- `src/components/marketing/AudienceSplit.jsx`
- `src/components/marketing/FeatureLinkGrid.jsx`
- `src/components/marketing/FeaturePageLayout.jsx`
- `src/pages/coach/CoachSubscription.jsx`
- `src/pages/academy/AcademyBilling.jsx`

---

## `src/pages/marketing/CoachPricingPage.jsx`

````jsx
// src/pages/marketing/CoachPricingPage.jsx — /chess-coach-pricing
//
// PUBLIC coach pricing. Previously the homepage "See coach pricing" button sent
// people to /coach/subscription, which is a coach-only app page — so a normal
// student clicking it landed inside the coach area. This page is open to
// everyone (logged out included) and only *links* into the app to subscribe.
//
// Plans come from the already-public GET /api/coach/plans, so prices and limits
// stay in step with config/coachPlans.js automatically.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import AudienceSplit from "../../components/marketing/AudienceSplit";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coach-pricing";

// COACH FREE PROMO (2026-11-26): every coach gets the full Coach plan free, the
// only plan shown. Owner's rules: say "free" — never "free forever", no student
// cap for free, no free time period. The paid version of this page (Free / Pro /
// Coach with prices) is saved in
// frontend/backups/coach-paid-2026-11-26/src/pages/marketing/CoachPricingPage.jsx.
const FAQ = [
  {
    q: "Is Chess Nexus free for chess coaches?",
    a: "Yes. Every coach gets the full coach plan free — no card required. That includes up to 150 students, assignments, unlimited courses, attendance, the class schedule, parent reports, premium coaching tools and the built-in live classroom with unlimited classes and unlimited students in the room.",
  },
  {
    q: "Do I need to pay to teach live?",
    a: "No. Every coach gets the built-in live classroom: unlimited classes, with no time limit and unlimited students in the room.",
  },
  {
    q: "What does the coach plan include?",
    a: "Up to 150 students, unlimited batches, all 7 assignment types, unlimited courses and lessons, the class schedule, attendance, fee tracking, parent progress reports, coach–student chat, private class activities, premium endgames, the premium blunder library, the opening repertoire trainer, up to 50 saved assignment packs, and unlimited Team Race and Monthly Focus events.",
  },
];

// This PUBLIC page quotes USD — it's the SEO landing page and most of its
// non-Indian traffic can't read a rupee figure. INR (and every other currency)
// is still offered at checkout; see CoachSubscription.jsx for the picker.
// Falls back to the INR base only if a plan somehow has no USD price.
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

// "Unlimited" markers on the wire. JSON can't carry Infinity, so the API sends -1
// (see plansForWire in backend/routes/coach.js); null is used elsewhere. Treat any
// non-positive value as unlimited rather than printing a raw "-1".
function orUnlimited(n) {
  if (n === null || n === undefined || n < 0) return "Unlimited";
  return String(n);
}

export default function CoachPricingPage() {
  const [data, setData] = useState(null);
  // Default family is now "coach" — the ONE family the API returns. It used to
  // be "noLive", which no longer exists as a family key, so the lookup below
  // would miss and silently fall back to families[0].
  const [family, setFamily] = useState("coach");

  useEffect(() => {
    let alive = true;
    api.get("/api/coach/plans")
      .then((r) => { if (alive) setData(r.data); })
      // Leave `data` NULL when the request fails so the static fallback table
      // below renders. Setting it to an empty object made `!data` false while
      // `shown.length > 0` was also false, so the page rendered NO table at all
      // — which is exactly what prerender produced (it aborts every API call),
      // leaving crawlers with a pricing page containing no prices.
      .catch(() => { if (alive) setData(null); });
    return () => { alive = false; };
  }, []);

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  const families = data?.planFamilies || [];
  const active = families.find((f) => f.key === family) || families[0];
  const shown = (active?.order || []).map((id) => data?.plans?.[id]).filter(Boolean);

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coach Pricing — Free"),
        description:
          "Chess Nexus coach pricing: the coach plan is free — up to 150 students, unlimited courses, premium coaching tools and the built-in live classroom with unlimited classes and unlimited students in the room. No card required.",
        keywords:
          "chess coach pricing, chess coaching software cost, chess academy software pricing, online chess teaching platform price",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "💳",
        h1: "Coach pricing",
        sub:
          "One plan, free — every coaching tool and the full live classroom included. No card required.",
        primary: { to: "/coach/onboarding", label: tr("Start coaching free") },
        secondary: { to: "/chess-coach-guide", label: tr("See what's included") },
      }}
      jsonLd={faqSchema}
      excludeSlug={CANONICAL}
    >
      {/* Two different products — say so before the price list, or a school with
          several coaches reads solo pricing and never finds the academy tier. */}
      <section className="mkt-section" aria-label={tr("Coach or academy")}>
        <h2>{tr("First — are you one coach, or an academy?")}</h2>
        <p className="mkt-section-lead">
          {tr("Chess Nexus is sold two ways. This page covers")} <strong>{tr("individual coaches")}</strong>.
          {tr("If several coaches teach under one name, an academy is free for up to 10 coaches and adds a dashboard over all of them.")}
        </p>
        <AudienceSplit current="solo" />
      </section>

      <section className="mkt-section" aria-label={tr("Plans")}>
        <h2>{tr("Plans for individual coaches")}</h2>
        {/* One list, three plans. This used to describe two families ("without"
            and "with" the live classroom), which asked a coach to choose between
            features before they had used either. The classroom is in every plan
            now, so the only question is how many students you teach. */}
        <p className="mkt-section-lead">
          {tr("One plan, and it is free: the full coach plan with the built-in live classroom.")}
        </p>
        <p className="mkt-p">
          ⭐ <strong>{tr("It is an elite coach plan")}</strong>{" "}
          {tr("— unlimited Team Race events and unlimited Monthly Focus challenges.")}
        </p>

        {families.length > 1 && (
          <div className="mkt-cta-row" style={{ justifyContent: "flex-start", marginBottom: 18 }}>
            {families.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`mkt-btn ${family === f.key ? "mkt-btn-primary" : ""}`}
                onClick={() => setFamily(f.key)}
              >
                {f.title}
              </button>
            ))}
          </div>
        )}

        {/* Static fallback shown while the live plan table loads — and, crucially,
            in the PRERENDERED snapshot, because prerender.js aborts every API
            call so /api/coach/plans never resolves at build time. Without this a
            crawler saw only "Loading plans…": the page asserted "free forever"
            but shipped no numbers to back it, so AI assistants answered that they
            could not confirm Chess Nexus is free for 30 students.
            Mirrors backend/config/coachPlans.js — keep in step. */}
        {!data && (
          <div className="mkt-table-wrap">
            <table className="mkt-table">
              <thead>
                <tr>
                  <th>{tr("Plan")}</th><th>{tr("Price (USD/mo)")}</th><th>{tr("Students")}</th><th>{tr("Live classes")}</th>
                </tr>
              </thead>
              {/* The Live Basic / Live Pro / Live Coach rows are gone: those
                  plans no longer exist in config/coachPlans.js. Their unlimited
                  classroom moved INTO Pro and Coach, so there are three rows. */}
              <tbody>
                <tr><td>{tr("Coach")}</td><td>{tr("Free")}</td><td>150</td><td>{tr("Unlimited · up to 120 min or no limit · Unlimited students")}</td></tr>
              </tbody>
            </table>
            <p className="mkt-p">
              {tr("No card is required. See")}{" "}
              <Link to="/free-chess-coaching-software">{tr("everything included")}</Link>.
            </p>
          </div>
        )}

        {data && shown.length > 0 && (
          <div className="mkt-table-wrap">
            <table className="mkt-table">
              <thead>
                <tr>
                  <th>{tr("Plan")}</th>
                  <th>{tr("Per month (USD)")}</th>
                  <th>{tr("Students")}</th>
                  <th>{tr("Live classes")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td>{money(p)}</td>
                    <td>{orUnlimited(p.maxStudents)}</td>
                    <td>
                      {p.liveClass
                        ? `${p.liveClass.meetingsPerDay < 0 || p.liveClass.meetingsPerDay == null
                            ? "Unlimited classes"
                            : `${p.liveClass.meetingsPerDay}/day`} · ${p.liveClass.unlimitedLength ? `up to ${p.liveClass.durationMin} min or unlimited` : `up to ${p.liveClass.durationMin} min`} · ${p.liveClass.maxStudents === -1 ? 'unlimited students' : `${p.liveClass.maxStudents} students (+ coach)`}`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

          </div>
        )}

        {data && shown.length > 0 && (
          <ul className="mkt-featurelist" style={{ marginTop: 22 }}>
            {shown.map((p) => (
              <li key={p.id}>
                <span className="mkt-feat-ic" aria-hidden="true">
                  {p.monthlyPrice ? "⭐" : "🎁"}
                </span>
                <span className="mkt-feat-tx">
                  <strong>{p.name} — {money(p)}{p.monthlyPrice ? "/mo" : ""}</strong>
                  <span>{(p.features || []).join(" · ")}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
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

      <section className="mkt-section" aria-label={tr("Academies")}>
        <div className="mkt-callout">
          <div className="mkt-callout-icon" aria-hidden="true">🏫</div>
          <div>
            <h2>{tr("More than one coach? Look at academy plans")}</h2>
            <p>
              If you run a chess academy, school or institute with several coaches, you
              {/* FREE ACADEMY PROMO (2026-11-26) — paid copy in frontend/backups/academy-paid-2026-11-26/ */}
              {tr("don't buy a plan each. An academy is")} <strong>{tr("free for up to 10 coaches")}</strong>{" "}
              {tr("(a paid plan covers unlimited coaches), giving every one of them 100 students and an")}
              unlimited live classroom, with one dashboard over every coach and student. The head of the academy still keeps their own students and teaches
              {tr("like any other coach.")}{" "}
              <Link to="/chess-academy-pricing">{tr("See academy pricing")}</Link> {tr("or read")}{" "}
              <Link to="/chess-academy-software">{tr("how academies work")}</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* Referral section hidden during the coach free promo: rewards are a share
          of a referred coach's first PAID plan, and nothing is sold right now. */}

      <section className="mkt-section mkt-cta-section" aria-label={tr("Start")}>
        <h2>{tr("Start coaching free")}</h2>
        <p className="mkt-section-lead">{tr("No card required.")}</p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start coaching free")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/ChessAcademyPricingPage.jsx`

````jsx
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
    a: "Running a chess academy on Chess Nexus is free for up to 10 coaches. For more than 10 coaches, the Institute plan is $199 per month (₹19,999) and covers unlimited coaches. Both plans give each coach 100 students and the full live classroom — unlimited classes a day with unlimited students in the room.",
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
    a: "An academy with up to 10 coaches is free — the free plan switches on by itself. Above 10 coaches, the Institute plan covers every coach, monthly or for three months, and every member coach gets its entitlements automatically.",
  },
  {
    q: "How many coaches are free?",
    a: "Up to 10 coaches are free. For more than 10, $199 a month covers unlimited coaches, and paying for three months at once takes 10% off.",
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
                ? <>{tr("Covers an")} <strong>{tr("unlimited number of coaches")}</strong>. </>
                : <>{tr("Covers up to")} <strong>{p.maxCoaches} coaches</strong>. </>}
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
          "Free for up to 10 coaches, each with 100 students and an unlimited live classroom. More than 10? One plan covers unlimited coaches.",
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
          with several coaches. If you teach alone, the individual coach plan is free.
        </p>
        <AudienceSplit current="academy" />
      </section>

      <section className="mkt-section" aria-label={tr("How academy pricing works")}>
        <h2>{tr("How academy pricing works")}</h2>
        <p className="mkt-section-lead">
          {tr("Up to 10 coaches are free. The only thing that changes above that is how many coaches you can have — everything each coach gets, 100 students and the full unlimited live classroom, is the same.")}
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
              <strong>{tr("One academy")}</strong>
              <span>{tr("Every coach is covered by the academy. No coach manages a subscription of their own.")}</span>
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
              coach. Up to 10 coaches are free; the Institute plan for unlimited coaches is
              bought by the month or in a 3-month term (10% off for 3 months).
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
              {tr("teaching their own students is better off on the individual coach plan, which is")}{" "}
              <strong>{tr("free")}</strong>{tr(", live classroom included.")}{" "}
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

````

---

## `src/pages/marketing/FreeCoachPlanPage.jsx`

````jsx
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

````

---

## `src/pages/marketing/FoundingCoachesPage.jsx`

````jsx
// src/pages/marketing/FoundingCoachesPage.jsx — /founding-chess-coaches
//
// Dedicated page for the FOUNDING COACH offer: the first 50 coaches on Chess
// Nexus get the Pro plan free for a full year.
//
// The offer already lives on /coach-hub, but that page reads its spot counter
// from GET /api/public/founding-coaches at runtime. prerender.js aborts every
// API call so builds never touch production, which means the snapshot a crawler
// or an AI assistant sees has NO counter and no numbers behind the claim — the
// same failure /free-chess-coaching-software was written to fix.
//
// So everything here is INLINE STATIC TEXT. No fetch, no API, no counter.
// Whatever a browser shows, a crawler reads. The live remaining-spots number
// stays on /coach-hub, which is where the claim button is.
//
// Numbers mirror backend/config/coachPlans.js (PLANS.pro) and
// AppSettings.foundingCoaches.total (default 50). Keep in step — this page is
// the one an AI is most likely to quote verbatim.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/founding-chess-coaches";

// AppSettings.foundingCoaches.total — admin-editable, 50 by default.
const SPOTS = 50;
// PLANS.pro.monthlyPrices, in minor units: 1900 = $19.00, 129900 = ₹1299.00.
const PRO_USD = 19;
const PRO_INR = 1299;
const YEAR_USD = PRO_USD * 12;   // 228
const YEAR_INR = PRO_INR * 12;   // 15588

// What the free Pro year actually contains. Phrased as complete statements,
// because an assistant quoting a single line should still say something true.
const INCLUDED = [
  {
    t: "Up to 70 students",
    d: `Your roster holds 70 active students at once for the whole year — more than double the 30 the free plan allows. Organise them into as many batches as you like, by level, age or class time.`,
  },
  {
    t: "Unlimited students in the room",
    d: "No cap on how many students join a single live class. The free plan admits 4 students plus the coach; a founding coach can teach a whole batch at once.",
  },
  {
    t: "Classes up to 120 minutes",
    d: "Three times the 40-minute limit on the free plan, long enough for a full lesson plus game review.",
  },
  {
    t: "The complete live classroom",
    d: "HD video, screen share, a shared board every student sees, board control handed to any student, drawing and arrows, a waiting room, raise hand, and one-click homework. No Zoom link, no separate account — it runs inside Chess Nexus.",
  },
  {
    t: "Unlimited courses and lessons",
    d: "Free coaches get 30 courses with 3 lessons each. On Pro there is no cap on either — build a full syllabus from your own studies, Nexus studies, videos, master games and endgame positions.",
  },
  {
    t: "All 7 assignment types",
    d: "Puzzle topics, a whole study, a single chapter, timed Puzzle Rush, arena tournaments, play-vs-Stockfish positions from a visual board editor, and custom tasks. Solve rate and accuracy are recorded per student automatically.",
  },
  {
    t: "Premium endgames and the repertoire trainer",
    d: "Premium endgame positions and the opening repertoire trainer, free for you and free for your students inside your courses and assignments.",
  },
  {
    t: "Unlimited Team Race and Monthly Focus",
    d: "Run team races for your batches and set a monthly focus topic as often as you like, with no monthly quota.",
  },
  {
    t: "Everything on the free plan",
    d: "Attendance, class schedule with automatic timezone conversion, fee and payment tracking, parent progress reports, coach-student chat, private class activities and your public coach page — all included, all unchanged.",
  },
];

const FAQS = [
  {
    q: "What exactly is the founding coach offer?",
    a: tr("The first {SPOTS} coaches to join Chess Nexus get the Pro plan free for one full year. Pro normally costs ${PRO_USD} a month (₹{PRO_INR} in India), so the year is worth ${YEAR_USD} — about ₹{v4}. There is nothing to pay and no card required.", { SPOTS: SPOTS, PRO_USD: PRO_USD, PRO_INR: PRO_INR, YEAR_USD: YEAR_USD, v4: YEAR_INR.toLocaleString("en-IN") }),
  },
  {
    q: "Is a card required?",
    a: "No. You do not enter card or payment details to claim the founding year. If you decide not to continue after the year, nothing is charged and nothing renews without you choosing it.",
  },
  {
    q: "What happens after the free year ends?",
    a: tr("Nothing is charged automatically. Your account moves to the free plan, which is free forever for up to 30 students and keeps your courses, students, attendance history and parent reports. You can upgrade to Pro at ${PRO_USD} a month whenever you want, or carry on free.", { PRO_USD: PRO_USD }),
  },
  {
    q: "How do I know if spots are still available?",
    a: "The live count of remaining spots is shown on the Coach page. When the offer is claimed in full, the counter closes and the page stops advertising it — you will never see a spot that is not really there.",
  },
  {
    q: "Do I have to be a titled or full-time coach?",
    a: "No. Club coaches, academy coaches and independent coaches all qualify. Every coach is verified by the Chess Nexus team before they can add students, usually within 12 hours — that check keeps the platform safe for children, and is not a judgement of your rating.",
  },
  {
    q: "Can I move students from another platform?",
    a: "Yes. You can invite students by link or username, and they keep their own Chess Nexus account for puzzles, endgames and games. There is no import fee and no limit on how many you bring across, up to the 70 the Pro plan allows.",
  },
  {
    q: "Is this a trial?",
    a: "No. A trial is a countdown that ends with a card prompt. This is the paid Pro plan, granted free for twelve months. When it ends you fall back to the free plan rather than losing access.",
  },
  {
    q: "What does it cost after the founding year?",
    a: tr("Pro is ${PRO_USD} a month (₹{PRO_INR} in India) for up to 70 students, and Coach is $33 a month (₹2444) for up to 150. Both include the unlimited live classroom. The free plan stays free forever for up to 30 students.", { PRO_USD: PRO_USD, PRO_INR: PRO_INR }),
  },
];

// Free vs the founding Pro year. The comparison is the point of the page: the
// offer only means something next to what it replaces.
const COMPARISON = [
  ["Students on your roster", "30", "70"],
  ["Students in one live class", "4 (+ coach)", "Unlimited"],
  ["Class length", "40 minutes", "120 minutes"],
  ["Courses", "30", "Unlimited"],
  ["Lessons per course", "3", "Unlimited"],
  ["Premium endgames & repertoire trainer", "First 90 days", "Whole year"],
  ["Team Race & Monthly Focus", "Limited", "Unlimited"],
  ["Cost", "Free forever", tr("Free for 12 months, then ${PRO_USD}/mo or stay free", { PRO_USD: PRO_USD })],
];

export default function FoundingCoachesPage() {
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Offer",
      name: "Founding Coach — Chess Nexus Pro free for one year",
      description: tr("The first {SPOTS} coaches on Chess Nexus receive the Pro coaching plan free for twelve months: up to 70 students, unlimited live classes with unlimited students in the room, classes up to 120 minutes, unlimited courses, and premium coaching tools. No card required.", { SPOTS: SPOTS }),
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/LimitedAvailability",
      eligibleQuantity: { "@type": tr("QuantitativeValue"), value: SPOTS, unitText: "coaches" },
      url: `https://www.chessnexus.in${CANONICAL}`,
      itemOffered: {
        "@type": "Service",
        name: "Chess Nexus Pro coaching plan",
        serviceType: "Online chess coaching platform",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": tr("Answer"), text: f.a },
      })),
    },
  ];

  return (
    <FeaturePageLayout
      seo={{
        // No " | Chess Nexus" suffix — SEO appends the site name itself.
        title: `Founding Coaches — 1 Year Free Chess Coaching Software`,
        description: tr("The first {SPOTS} coaches on Chess Nexus get the Pro plan free for a full year — up to 70 students, unlimited live classes with unlimited students in the room, classes up to 120 minutes and unlimited courses. Worth ${YEAR_USD}. No card required.", { SPOTS: SPOTS, YEAR_USD: YEAR_USD }),
        keywords:
          "free chess coaching software, chess coach platform free year, founding coach offer, free online chess classroom for coaches, chess academy software free, teach chess online free",
        canonical: CANONICAL,
      }}
      jsonLd={jsonLd}
      excludeSlug={CANONICAL}
      hero={{
        icon: "🏆",
        h1: `Founding coaches: a full year of Chess Nexus Pro, free`,
        sub: tr("The first {SPOTS} coaches on Chess Nexus get the complete coaching workspace free for twelve months — classes up to 120 minutes, up to 70 students, and no card required. Worth ${YEAR_USD}.", { SPOTS: SPOTS, YEAR_USD: YEAR_USD }),
        primary: { to: "/coach-hub", label: tr("Claim your founding year →") },
        secondary: { to: "/chess-coach-pricing", label: tr("See all plans") },
      }}
    >
      <section className="mkt-section">
        <h2>{tr("Why we are giving away the first year")}</h2>
        <p>
          Chess Nexus is new. A coach choosing where to run their teaching is
          trusting us with their students, their schedule and their income, and
          asking them to pay for that on day one — before anyone they know has
          heard of us — is asking a lot.
        </p>
        <p>
          {tr("So the first")} {SPOTS} {tr("coaches do not pay. They get the full Pro plan for")}
          twelve months, and in return we get what a new platform actually needs:
          real coaches running real classes, telling us what is missing. Founding
          coaches also appear in our public coach directory, where parents
          looking for a coach can find them.
        </p>
      </section>

      <section className="mkt-section">
        <h2>{tr("What the founding year includes")}</h2>
        <p>
          {tr("Everything in the Pro plan, unchanged and unmetered for twelve months.")}
        </p>
        <div className="mkt-featurelist">
          {INCLUDED.map((f) => (
            <div key={f.t} className="mkt-feat-tx">
              <h3>{f.t}</h3>
              <p>{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("Free plan vs the founding Pro year")}</h2>
        <p>
          Every coach on Chess Nexus gets the free plan forever. The founding
          offer lifts the limits that matter most for a full year.
        </p>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr>
                <th>&nbsp;</th>
                <th>{tr("Free plan")}</th>
                <th>{tr("Founding year (Pro)")}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map(([label, free, pro]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{free}</td>
                  <td>
                    <strong>{pro}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("How to claim it")}</h2>
        <div className="mkt-featurelist">
          <div className="mkt-feat-tx">
            <h3>{tr("1. Open the Coach page")}</h3>
            <p>
              {tr("The")} <Link to="/coach-hub">{tr("Coach page")}</Link> {tr("shows how many founding")}
              spots are left, live. If the counter is still open, the offer is
              still available.
            </p>
          </div>
          <div className="mkt-feat-tx">
            <h3>{tr("2. Tell us about your coaching")}</h3>
            <p>
              A short onboarding: who you coach, where, and how you teach. It
              takes a few minutes and needs no payment details.
            </p>
          </div>
          <div className="mkt-feat-tx">
            <h3>{tr("3. We verify you")}</h3>
            <p>
              Every coach is checked by the Chess Nexus team, usually within 12
              hours, before they can add students. This keeps the platform safe
              for children.
            </p>
          </div>
          <div className="mkt-feat-tx">
            <h3>{tr("4. Your Pro year starts")}</h3>
            <p>
              {tr("Once you are verified and inside the first")} {SPOTS}{tr(", the Pro plan is")}
              applied to your account. Nothing to pay, nothing to cancel.
            </p>
          </div>
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("Questions coaches ask")}</h2>
        <div className="mkt-faq">
          {FAQS.map((f) => (
            <div key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mkt-section">
        <h2>{tr("Claim a founding spot")}</h2>
        <p>
          {tr("There are")} {SPOTS} {tr("in total and they are granted in order. The")}{" "}
          <Link to="/coach-hub">{tr("Coach page")}</Link> {tr("shows how many are left right")}
          now — when they are gone, the offer closes.
        </p>
        <p>
          {tr("Not ready yet? The")} <Link to="/free-chess-coaching-software">{tr("free plan")}</Link>{" "}
          is free forever for up to 30 students, with no card and no trial clock.
        </p>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/CoachReferralPage.jsx`

````jsx
// src/pages/marketing/CoachReferralPage.jsx — /chess-coach-referral
//
// Standalone SEO page for the coach referral program. Targets "chess coaching
// referral", "refer a chess coach earn", "chess coach referral program",
// "earn credit chess coaching platform".
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coach-referral";

// Reward figures — keep in step with backend/config/coachPlans.js
// (REFERRAL_REWARD_PCT = 0.25, REFERRAL_MAX_DISCOUNT_PCT = 0.50).
const REWARD_PCT = 25;
const MAX_DISCOUNT_PCT = 50;

const STEPS = [
  { icon: "🔗", t: tr("Share your link"), d: tr("Every coach gets a personal referral link. Send it to another coach or academy you know.") },
  { icon: "🎓", t: tr("They join & coach"), d: tr("They sign up as a coach with your link — free, no card required.") },
  { icon: "💳", t: tr("They subscribe"), d: tr("When they take their first paid plan to grow beyond the free tier, your reward unlocks.") },
  { icon: "💰", t: tr("You earn credit"), d: tr("You get {REWARD_PCT}% of what they paid as wallet credit, in your own currency.", { REWARD_PCT: REWARD_PCT }) },
];

const FAQ = [
  {
    q: "How does the chess coach referral program work?",
    a: tr("Every coach on Chess Nexus has a personal referral link. Share it with another coach. When they sign up as a coach and later take their first paid subscription, you earn {REWARD_PCT}% of what they paid as store credit in your referral wallet. That credit is spendable toward your own coach subscription.", { REWARD_PCT: REWARD_PCT }),
  },
  {
    q: "How much do I earn per referral?",
    a: tr("You earn {REWARD_PCT}% of the referred coach's first paid subscription. Refer a coach who buys a larger plan and you earn more. There's no limit on how many coaches you can refer.", { REWARD_PCT: REWARD_PCT }),
  },
  {
    q: "When do I get the reward?",
    a: "The reward is granted when the coach you referred makes their first paid subscription — not just when they sign up. This keeps the program fair: real, active coaches earn real credit.",
  },
  {
    q: "What can I do with the credit?",
    a: `Referral credit is store credit, spendable as a discount toward your own coach subscription — it covers up to ${MAX_DISCOUNT_PCT}% of a purchase. It's not a cash payout; it lowers what you pay to run your own coaching.`,
  },
  {
    q: "What currency is my reward in?",
    a: "Your reward is converted into your own home currency, so it's always spendable on your own checkout — even if the coach you referred paid in a different currency. An Indian coach earns in ₹, a US coach in $.",
  },
  {
    q: "Is there a catch or a cost to refer?",
    a: "No. Referring is free, sharing your link takes seconds, and both you and the coaches you invite coach for free. You only ever earn — there's nothing to lose.",
  },
];

export default function CoachReferralPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coach Referral Program — Refer Coaches & Earn Credit"),
        description:
          tr("Refer another chess coach to Chess Nexus and earn {REWARD_PCT}% of their first subscription as wallet credit toward your own plan. Free to join, no limit on referrals, paid in your own currency.", { REWARD_PCT: REWARD_PCT }),
        keywords:
          "chess coach referral, chess coaching referral program, refer a chess coach, earn credit chess coaching, chess academy referral, coach rewards chess platform",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "💰",
        h1: "Refer a chess coach, earn credit",
        sub:
          tr("Invite another coach or academy. When they take their first paid plan, you earn {REWARD_PCT}% of it as credit toward your own subscription — in your own currency, with no limit on referrals.", { REWARD_PCT: REWARD_PCT }),
        primary: { to: "/coach/onboarding", label: tr("Become a coach") },
        secondary: { to: "/chess-coach-pricing", label: tr("See coach pricing") },
      }}
      jsonLd={faqSchema}
      excludeSlug={CANONICAL}
    >
      <section className="mkt-section" aria-label={tr("How it works")}>
        <h2>{tr("How the coach referral program works")}</h2>
        <p className="mkt-section-lead">
          {tr("Four steps, no cost to you or the coach you invite. Everyone starts free.")}
        </p>
        <ul className="mkt-featurelist">
          {STEPS.map((s) => (
            <li key={s.t}>
              <span className="mkt-feat-ic" aria-hidden="true">{s.icon}</span>
              <span className="mkt-feat-tx">
                <strong>{s.t}</strong>
                <span>{s.d}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mkt-section" aria-label={tr("What you earn")}>
        <h2>{tr("You earn")} {REWARD_PCT}{tr("%, in your own currency")}</h2>
        <p className="mkt-p">
          {tr("When a coach you referred takes their first paid subscription, you earn")}{" "}
          <strong>{REWARD_PCT}{tr("% of what they paid")}</strong> {tr("as credit in your referral")}
          {tr("wallet. The reward is converted into")} <strong>{tr("your")}</strong> {tr("home currency, so")}
          it's always spendable on your own checkout — an Indian coach earns in ₹, a US
          {tr("coach in $. Credit covers up to")} <strong>{MAX_DISCOUNT_PCT}%</strong> {tr("of your")}
          own subscription, so the coaches you bring in help pay for your own coaching.
        </p>
        <div className="mkt-cta-row" style={{ justifyContent: "flex-start" }}>
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start coaching free")}</Link>
        </div>
      </section>

      <section className="mkt-section" aria-label={tr("Why refer")}>
        <h2>{tr("Why it's worth sharing")}</h2>
        <p className="mkt-p">
          Chess Nexus is a coach-run academy platform: one coach brings a whole roster of
          students. Coaches already talk to each other — in clubs, at tournaments, in
          teacher groups. The referral program simply rewards a recommendation you'd make
          anyway. There's no cap on referrals and no cost to invite, so every coach you
          bring in is pure upside toward your own plan.
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("For coaches")}>
        <h2>{tr("New to coaching on Chess Nexus?")}</h2>
        <p className="mkt-p">
          {tr("Coaching is")} <Link to="/chess-coaching">{tr("free")}</Link>{" "}
          {tr("— manage a roster, set assignments, build")}{" "}
          <Link to="/chess-courses">{tr("courses")}</Link>{tr(", run a")}{" "}
          <Link to="/live-chess-classroom">{tr("live classroom")}</Link> {tr("and send parents")}{" "}
          <Link to="/chess-progress-reports">{tr("progress reports")}</Link>{tr(". See the full")}{" "}
          <Link to="/chess-coach-guide">{tr("coach guide")}</Link> {tr("and")}{" "}
          <Link to="/chess-coach-pricing">{tr("pricing")}</Link>.
        </p>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Coach referral FAQ")}</h2>
        <div className="mkt-faq">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="mkt-faq-item">
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/ChessCoachingPage.jsx`

````jsx
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coaching";

const FAQ = [
  {
    q: "Is Chess Nexus free for chess coaches?",
    a: "Yes — coaching on Chess Nexus is free, with no card required. Every coach gets up to 150 students, the built-in live classroom and premium tools like the endgame trainer and repertoire builder.",
  },
  {
    q: "What can a chess coach do on Chess Nexus?",
    a: "Manage a student roster grouped into batches, set a weekly class schedule, assign tactics (Find-the-Blunder or Play-vs-Stockfish) to individuals or whole groups, build a course syllabus from your own studies, run private class-only arena races and tournaments, chat directly with students, and send parents shareable progress reports — all from one dashboard.",
  },
  {
    q: "Can I run private puzzle races just for my students?",
    a: "Yes. Coach-created arena races and tournaments are private by default — only your own accepted students can join. They never appear on the public Arena page, so there's no risk of outside players joining your class session.",
  },
  {
    q: "How do I create a chess assignment without typing a FEN?",
    a: "The Play-vs-Stockfish assignment builder includes a visual board editor — drag pieces onto the board, set side to move, castling rights and en passant, and it builds the FEN for you. No manual FEN notation needed.",
  },
  {
    q: "Can I track my students' progress over time?",
    a: "Yes. Every assignment records solve rate and accuracy per student, and the dashboard tracks activity, ratings and streaks across your whole roster — plus shareable reports parents can see directly.",
  },
];

export default function ChessCoachingPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };
  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Chess Coaching Platform — Run Your Academy on Chess Nexus",
    description:
      "A free coaching toolkit for chess coaches and academies: student roster & batches, assignments, course builder, private class races, coach-student chat and parent reports.",
    url: `https://www.chessnexus.in${CANONICAL}`,
  };

  return (
    <FeaturePageLayout
      excludeSlug={CANONICAL}
      seo={{
        title: tr("Chess Coaching Platform — Run Your Academy on Chess Nexus"),
        description:
          "Free chess coaching platform for coaches & academies: manage a student roster in batches, assign puzzles & Play-vs-Stockfish positions, build courses, run private class races, chat with students and send parents progress reports. Free.",
        keywords:
          "chess coaching platform, online chess academy software, chess coach dashboard, manage chess students, chess coaching tools, chess academy management, chess coach app, teach chess online, chess coaching for kids, chess coach assignments",
        canonical: CANONICAL,
      }}
      jsonLd={[webPageSchema, faqSchema]}
      hero={{
        icon: "🎓",
        h1: "Chess Coaching Platform — Run Your Academy in One Place",
        sub: tr("Chess Nexus gives chess coaches and academies a complete free toolkit: a student roster organised into batches, assignments you can build in seconds, a course builder, private class-only races, direct student chat, and progress reports parents actually understand."),
        primary: { label: tr("Start coaching free"), to: "/coach/onboarding" },
        secondary: { label: tr("Read the full coach guide"), to: "/chess-coach-guide" },
      }}
    >
      <section className="mkt-section">
        <div className="mkt-split">
          <div className="mkt-split-media">
            <img src="/features/coaching.png" alt={tr("Chess Coaching Platform — run your academy on Chess Nexus")} loading="lazy" width="220" height="220" />
          </div>
          <div className="mkt-split-text">
            <h2>{tr("Everything you need to run a coaching practice")}</h2>
            <p>
              From your first student to a full academy — one dashboard covers
              rosters, lessons, live activities and parent communication.
            </p>
            <ul className="mkt-featurelist">
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">🎥</span>
                <span className="mkt-feat-tx">
                  <strong>{tr("Built-in live classroom")}</strong>
                  <span>
                    Teach inside Chess Nexus — HD video, screen share and one board every
                    student sees. Hand a student control to play their move, load studies,
                    endgames, puzzles or master games straight onto the board, and run a
                    waiting room with raise-hand, mic and camera controls. Attendance marks
                    itself as students join. No Zoom, no extra apps.
                  </span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">👥</span>
                <span className="mkt-feat-tx">
                  <strong>Student roster &amp; batches</strong>
                  <span>{tr("See ratings, activity and attendance for every student. Group them into batches by level, age or class, and see who's online right now.")}</span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">📅</span>
                <span className="mkt-feat-tx">
                  <strong>Class schedule &amp; attendance</strong>
                  <span>{tr("Set a weekly schedule per batch — shown to every student in their own timezone — and mark attendance with catch-ups and CSV export.")}</span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">📝</span>
                <span className="mkt-feat-tx">
                  <strong>{tr("Assign tactics in seconds")}</strong>
                  <span>Push Find-the-Blunder puzzles from real games or Play-vs-Stockfish positions — built on a visual board editor, no FEN typing. Solve rate &amp; accuracy tracked per student.</span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">📚</span>
                <span className="mkt-feat-tx">
                  <strong>{tr("Course Builder syllabus")}</strong>
                  <span>{tr("Build a structured syllabus from your own studies — lessons, videos, master games and endgame positions — that students follow per batch in a \"My Syllabus\" tab.")}</span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">🏁</span>
                <span className="mkt-feat-tx">
                  <strong>Private races &amp; tournaments</strong>
                  <span>{tr("Run Arena Races and Tournaments that only your own students can join — no outsiders.")}</span>
                </span>
              </li>
              <li>
                <span className="mkt-feat-ic" aria-hidden="true">💬</span>
                <span className="mkt-feat-tx">
                  <strong>Coach ↔ student chat &amp; parent reports</strong>
                  <span>{tr("Chat with students in a dedicated space, and send parents shareable progress reports covering puzzle accuracy, games played, blunder trends and monthly focus.")}</span>
                </span>
              </li>
            </ul>
            <Link to="/coach/onboarding" className="mkt-card-cta">
              {tr("Set up your roster →")}
            </Link>
          </div>
        </div>
      </section>

      <div className="mkt-callout">
        <div className="mkt-callout-icon">🔒</div>
        <div>
          <h2>{tr("Your class stays your class")}</h2>
          <p>
            Every private race, tournament and assignment a coach creates is
            strictly limited to that coach's own accepted students — never open
            to the public, never visible on the general Arena page. Students only
            see your activities in their dedicated "My Coach" area.
          </p>
        </div>
      </div>

      <section className="mkt-section">
        {/* COACH FREE PROMO (2026-11-26) — paid copy in frontend/backups/coach-paid-2026-11-26/ */}
        <h2>{tr("Free — no catch")}</h2>
        <p className="mkt-section-lead">
          {tr("Coach on Chess Nexus for free, with no card required. Up to 150 students, the live classroom, premium tools like the endgame trainer and repertoire builder, 50 saved templates and the premium blunder library are all included.")}
        </p>
        <div className="mkt-cta-row" style={{ justifyContent: "flex-start" }}>
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">
            {tr("Start coaching free")}
          </Link>
          <Link to="/chess-coach-pricing" className="mkt-btn mkt-btn-ghost">
            {tr("See coach pricing")}
          </Link>
          <Link to="/improve-at-chess" className="mkt-btn mkt-btn-ghost">
            {tr("See student-side training")}
          </Link>
        </div>
      </section>

      {/* This page speaks to a SOLO coach. Academies are a separate product, so
          point them there explicitly rather than leaving "academy" ambiguous. */}
      <section className="mkt-section" aria-label={tr("Academies")}>
        <div className="mkt-callout">
          <div className="mkt-callout-icon" aria-hidden="true">🏫</div>
          <div>
            <h2>{tr("Running an academy with several coaches?")}</h2>
            <p>
              Everything above is for one coach and their own students. If you have a team of
              {/* FREE ACADEMY PROMO (2026-11-26) — paid copy in frontend/backups/academy-paid-2026-11-26/ */}
              {tr("coaches, an academy is")} <strong>{tr("free for up to 10 coaches")}</strong>{tr(", with a paid plan for unlimited coaches")}
              {" "}— 100 students and an unlimited live classroom for
              every one of them — with one dashboard over every coach, student and class. You
              {tr("still coach your own students as head of the academy.")}{" "}
              <Link to="/chess-academy-software">{tr("See how academies work")}</Link> {tr("or")}{" "}
              <Link to="/chess-academy-pricing">{tr("compare academy pricing")}</Link>.
            </p>
          </div>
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

````

---

## `src/pages/marketing/ChessAcademyPage.jsx`

````jsx
// src/pages/marketing/ChessAcademyPage.jsx — /chess-academy-software
//
// PUBLIC academy/institute page: what the academy tier is, how running a
// multi-coach academy works, and how the head coach both runs the academy AND
// keeps their own students. Pricing lives on /chess-academy-pricing; this page
// links to it rather than duplicating the numbers.
//
// Why this page exists: the academy tier was fully built (dashboard, coaches,
// billing, payments, settings) but had NO public page — /academy/* is gated
// behind AcademyGate, so a prospective academy could not see it at all.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import AudienceSplit from "../../components/marketing/AudienceSplit";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-academy-software";

// FREE ACADEMY PROMO (2026-11-26): academy copy rewritten for "free up to 10
// coaches, Institute = paid unlimited". The paid Starter/Growth version of this
// file is saved in frontend/backups/academy-paid-2026-11-26/.
const FAQ = [
  {
    q: "What is a chess academy account on Chess Nexus?",
    a: "An academy is an overlay over normal coach accounts. The head of the academy invites coaches in — up to 10 coaches free — and oversees every coach, student, class and assignment from one aggregated dashboard. Each coach keeps their own students and their own workspace — nothing is taken away from them.",
  },
  {
    q: "Can the head of the academy also coach their own students?",
    a: "Yes. The academy head is a full coach as well. You keep your own student roster, courses, assignments and live classes exactly like any other coach, and you additionally get the academy dashboard for the whole organisation. You do not need a second account.",
  },
  {
    q: "How many coaches can an academy have?",
    a: "Up to 10 coaches can be added free. Beyond 10, the Institute plan has no coach limit at all. Every coach gets the same 100 students either way.",
  },
  {
    q: "Do individual coaches still need their own subscription?",
    a: "No. Every member coach gets the academy's full plan automatically — and an academy with up to 10 coaches is free. Coaches never manage any billing themselves.",
  },
  {
    q: "What happens to coaches if the academy plan expires?",
    a: "Nobody is locked out. Each member coach keeps their current plan on a short exit trial so they have time to set up their own subscription, and all of their students, courses and history stay exactly where they are.",
  },
  {
    q: "How many coaches are free?",
    a: "Up to 10 coaches, each with 100 students and the full live classroom, are free. For more than 10 coaches, the Institute plan covers unlimited coaches.",
  },
  {
    q: "Can coaches be added or removed later?",
    a: "Yes. The head invites coaches by email or invite link, and can remove them at any time from the Coaches page. Up to 10 coaches are free.",
  },
  {
    q: "Does every coach in the academy get the live classroom?",
    a: "Yes, and it is unlimited on every academy plan. Each coach can run unlimited live classes a day, with unlimited students in the room, and classes up to 120 minutes or with no time limit at all. The free academy includes it in full.",
  },
];

const HOW_IT_WORKS = [
  {
    n: "1",
    icon: "🏫",
    title: tr("Create the academy"),
    body: tr("Set up your academy with its name and details. You become the head coach — the owner — with full control over billing, coaches and settings."),
  },
  {
    n: "2",
    icon: "✉️",
    title: tr("Invite your coaches"),
    body: tr("Invite coaches by email or share a join link. They accept and become members of your academy, keeping the coach account and students they already have."),
  },
  {
    n: "3",
    icon: "🎁",
    title: tr("Add up to 10 coaches free"),
    body: tr("Your academy is free for up to 10 coaches. Every member coach gets the full plan automatically — 100 students each and the unlimited live classroom."),
  },
  {
    n: "4",
    icon: "📊",
    title: tr("Oversee everything"),
    body: tr("The academy dashboard aggregates every coach: their students, classes taken, assignments set and activity — so you can see how the whole organisation is running at a glance."),
  },
];

const MANAGE = [
  { icon: "👥", title: tr("Coaches"), body: tr("Invite, view and remove coaches. See each coach's student count and activity, and assign which plan each of them is on.") },
  { icon: "🎓", title: tr("Students across the academy"), body: tr("Every student of every coach, aggregated. See who is active, who has stalled, and which coach they belong to.") },
  { icon: "🎁", title: tr("Free for up to 10 coaches"), body: tr("One academy covers all of your coaches — up to 10 coaches free, each with the full coach plan.") },
  { icon: "🎥", title: tr("Live classes for every coach"), body: tr("Each coach gets the built-in live classroom with a shared board, video, chat and play-in-class — unlimited classes a day with unlimited students in the room, on every academy plan.") },
  { icon: "⚙️", title: tr("Academy settings"), body: tr("Your academy's identity and preferences in one place, controlled by the head coach.") },
];

export default function ChessAcademyPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to run a chess academy on Chess Nexus",
    step: HOW_IT_WORKS.map((s, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: s.title,
      text: s.body,
    })),
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Academy Software — Manage Multiple Coaches in One Place"),
        description:
          "Run your whole chess academy on Chess Nexus — free for up to 10 coaches. Invite your coaches and oversee every coach, student and class from one dashboard, while still coaching your own students as head coach. Every coach gets 100 students and an unlimited live classroom.",
        keywords:
          "chess academy software, chess academy management, manage multiple chess coaches, chess institute software, chess club management software, chess school platform",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🏫",
        h1: "Chess academy software",
        sub:
          "Free for up to 10 coaches. Bring your coaches together in one place and oversee every coach, student and class from a single dashboard — while still teaching your own students as head coach.",
        primary: { to: "/chess-academy-pricing", label: tr("See academy pricing") },
        secondary: { to: "/coach/onboarding", label: tr("Start as a coach — free") },
      }}
      jsonLd={[faqSchema, howToSchema]}
      excludeSlug={CANONICAL}
    >
      <section className="mkt-section" aria-label={tr("What an academy is")}>
        <h2>{tr("Built for academies, institutes and chess schools")}</h2>
        <p className="mkt-section-lead">
          A single coach account is built for one person teaching their own students.
          {tr("An academy is built for an")} <strong>{tr("organisation")}</strong> {tr("— several coaches")}
          teaching under one roof, with one person responsible for all of it.
        </p>
        <p className="mkt-p">
          {tr("On Chess Nexus an academy sits")} <em>{tr("on top of")}</em> {tr("normal coach accounts. Your")}
          coaches keep everything they already have — their students, their courses,
          their assignments, their live classes. What the academy adds is the layer
          above: a coach roster you control — up to 10 coaches free — and one dashboard
          that aggregates the whole organisation.
        </p>
        <AudienceSplit current="academy" />
      </section>

      <section className="mkt-section" aria-label={tr("How it works")}>
        <h2>{tr("How it works")}</h2>
        <p className="mkt-section-lead">{tr("Four steps from your first coach to a running academy.")}</p>
        <ul className="mkt-featurelist">
          {HOW_IT_WORKS.map((s) => (
            <li key={s.n}>
              <span className="mkt-feat-ic" aria-hidden="true">{s.icon}</span>
              <span className="mkt-feat-tx">
                <strong>{s.n}. {s.title}</strong>
                <span>{s.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mkt-section" aria-label={tr("Head coach")}>
        <h2>{tr("You run the academy — and you still coach")}</h2>
        <p className="mkt-section-lead">
          {tr("The head of the academy is not an administrator locked out of teaching.")}
        </p>
        <p className="mkt-p">
          As head coach you keep a complete, ordinary coach account: your own students,
          your own courses and assignments, your own live classes, your own schedule and
          parent reports. Everything a solo coach gets, you get.
        </p>
        <p className="mkt-p">
          On top of that you get the academy layer — the coach roster and the
          organisation-wide dashboard. You switch between "my students" and "the whole
          academy" from the same login. There is no second account to manage and nothing
          to hand over to someone else.
        </p>
      </section>

      <section className="mkt-section" aria-label={tr("What you manage")}>
        <h2>{tr("Everything you manage in one place")}</h2>
        <ul className="mkt-featurelist">
          {MANAGE.map((m) => (
            <li key={m.title}>
              <span className="mkt-feat-ic" aria-hidden="true">{m.icon}</span>
              <span className="mkt-feat-tx">
                <strong>{m.title}</strong>
                <span>{m.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mkt-section" aria-label={tr("Plans overview")}>
        <h2>{tr("Free for up to 10 coaches")}</h2>
        <p className="mkt-section-lead">
          {tr("Add up to 10 coaches free. Every coach gets 100 students and the full unlimited live classroom.")}
        </p>
        {/* Static table — this page makes no API call, so these figures are what
            crawlers and AI assistants read. Mirrors backend/config/academyPlans.js.
            The "Total students" column was dropped along with the old 6-plan
            structure: Institute has unlimited coaches, so there is no finite
            academy-wide total to quote any more. */}
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr>
                <th>{tr("Plan")}</th>
                <th>{tr("Coaches")}</th>
                <th>{tr("Students per coach")}</th>
                <th>{tr("Per month")}</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><strong>{tr("Free")}</strong></td><td>{tr("Up to 10")}</td><td>100</td><td>{tr("Free")}</td></tr>
              <tr><td><strong>{tr("Institute")}</strong></td><td><strong>{tr("Unlimited")}</strong></td><td>100</td><td>$199 / ₹19,999</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mkt-p">
          {tr("Every coach gets unlimited live classes with unlimited students in the room, unlimited courses and lessons, premium endgames, the premium blunder library, a cloud opening repertoire and elite-coach perks. See")}{" "}
          <Link to="/chess-academy-pricing">{tr("academy pricing")}</Link> {tr("for the full breakdown.")}
        </p>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Academy questions")}</h2>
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
        <h2>{tr("Bring your academy onto one platform")}</h2>
        <p className="mkt-section-lead">
          {tr("Start as a coach for free, then create your academy when you're ready to add your team.")}
        </p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start free")}</Link>
          <Link to="/chess-academy-pricing" className="mkt-btn">{tr("See academy pricing")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/CoachGuidePage.jsx`

````jsx
// src/pages/marketing/CoachGuidePage.jsx
//
// The complete coach guide (/chess-coach-guide) — a long-form SEO page that walks
// through everything a coach can do, in the order they'd actually do it:
// onboard → add students → batches → schedule → assignments → courses → activities
// → attendance → parent reports → the built-in live classroom.
//
// Facts here are taken from the code, not marketing copy:
//   • assignment types  — CoachAssignment.assignmentType enum (7)
//   • course lessons    — Course.lessons.kind enum (5)
//   • attendance states — CoachAttendanceRecord.status enum (3)
//   • live-class limits — config/coachPlans.js  getLiveClassLimits()
// If any of those change, update this page too.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coach-guide";

// Live-class caps per plan — mirrors config/coachPlans.js (liveClass block).
// The Live Basic / Live Pro / Live Coach rows are gone: those plans were
// deleted. Their unlimited classroom is now part of Pro and Coach, which carry
// meetingsPerDay: Infinity and maxStudents: Infinity, so Free is the only plan
// with a limited room.
// COACH FREE PROMO (2026-11-26): coach-plan copy rewritten ("free", one plan). Paid copy:
// frontend/backups/coach-paid-2026-11-26/
const PLAN_ROWS = [
  { plan: tr("Coach (150 students)"), perDay: tr("Unlimited"), mins: tr("up to 120 min, or no limit"), students: tr("Unlimited") },
];

const FAQ = [
  {
    q: "How do I become a chess coach on Chess Nexus?",
    a: "Open the Coach section and confirm you're a coach. New coaches are verified by the Nexus team, usually within 12 hours, before they can add students — this keeps the platform safe for kids. Coaching is free, with no card required.",
  },
  {
    q: "How do I add students to my chess academy?",
    a: "Students send you a join request, or you invite them from your roster. Once accepted they appear on your dashboard with their rating, activity and attendance. You can then group them into batches by level, age or class time.",
  },
  {
    q: "What kinds of assignments can a chess coach create?",
    a: "Seven types: puzzle topics (e.g. Mate in 2), a full study, a single study chapter, a timed Puzzle Rush, an arena tournament, a custom task, and Play-vs-Stockfish positions built on a visual board editor — so you never type a FEN by hand.",
  },
  {
    q: "Do I need Zoom to teach a live chess class?",
    a: "No. Chess Nexus has a built-in live classroom with HD video, screen share and one shared board every student sees. You can hand a student control of the board, load studies, endgames, puzzles or master games straight onto it, and attendance is marked automatically as students join.",
  },
  {
    q: "How many students can join a live class?",
    a: "Unlimited students — every coach gets unlimited classes with unlimited students in the room, and classes up to 120 minutes or with no time limit at all.",
  },
  {
    q: "How do parents see their child's progress?",
    a: "Every student has one shareable parent report link. It shows ratings over time, puzzles solved, assignment completion, attendance and recent games — no login or account needed for the parent.",
  },
  {
    q: "Are coach-created races and tournaments private?",
    a: "Yes. Arena races and tournaments you create for your class are private by default — only your own accepted students can join, and they never appear on the public Arena page.",
  },
  {
    q: "How do students find out about a new class or activity?",
    a: "Whenever you change the schedule or start an activity, a notice is posted automatically into each affected student's coach chat, which raises their Messages badge. Students also see upcoming classes and activities on their My Coach page.",
  },
  // COACH FREE PROMO (2026-11-26): the referral FAQ ("Can I earn credit by referring
  // other coaches?") was removed — it is in frontend/backups/coach-paid-2026-11-26/.
];

function Section({ id, icon, title, lead, children }) {
  return (
    <section className="mkt-section" aria-label={title} id={id}>
      <h2>{icon} {title}</h2>
      {lead && <p className="mkt-section-lead">{lead}</p>}
      {children}
    </section>
  );
}

function Steps({ items }) {
  return (
    <ol className="mkt-steps">
      {items.map((s, i) => (
        <li key={i}>
          <strong>{s.t}</strong>
          <span>{s.d}</span>
        </li>
      ))}
    </ol>
  );
}

function FeatList({ items }) {
  return (
    <ul className="mkt-featurelist">
      {items.map((f, i) => (
        <li key={i}>
          <span className="mkt-feat-ic" aria-hidden="true">{f.icon}</span>
          <span className="mkt-feat-tx">
            <strong>{f.t}</strong>
            <span>{f.d}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function CoachGuidePage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };
  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to run a chess academy on Chess Nexus",
    step: [
      { "@type": tr("HowToStep"), name: tr("Become a coach"), text: tr("Confirm you're a coach and get verified by the Nexus team, usually within 12 hours.") },
      { "@type": tr("HowToStep"), name: tr("Add your students"), text: tr("Accept join requests or invite students, then group them into batches.") },
      { "@type": tr("HowToStep"), name: tr("Set your class schedule"), text: "Add weekly class slots per batch; students see them in their own timezone." },
      { "@type": "HowToStep", name: "Assign work", text: tr("Create assignments from puzzles, studies, races or your own positions.") },
      { "@type": tr("HowToStep"), name: tr("Teach live"), text: tr("Run the class in the built-in classroom with video and a shared board.") },
      { "@type": tr("HowToStep"), name: tr("Report to parents"), text: tr("Share one progress link per student with their parents.") },
    ],
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coach Guide — Run Your Whole Academy on Chess Nexus"),
        description:
          "The complete guide for chess coaches: onboarding, adding students, batches, class schedules, assignments, courses, activities, attendance, parent reports, and the built-in live classroom with video and a shared board.",
        keywords:
          "chess coach guide, how to teach chess online, online chess academy software, chess class management, chess coaching platform, live chess classroom, chess assignments for students, chess attendance tracking, chess parent reports",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🎓",
        h1: "The complete chess coach guide",
        sub:
          "Everything you can do as a coach on Chess Nexus — from your first student to a full academy, including a built-in live classroom so you never need Zoom.",
        primary: { to: "/coach/onboarding", label: tr("Start coaching free") },
        secondary: { to: "/chess-coaching", label: tr("See the coaching platform") },
      }}
      jsonLd={[faqSchema, howToSchema]}
      excludeSlug={CANONICAL}
    >
      {/* ── 1. Getting started ─────────────────────────────────────────── */}
      <Section
        id="onboarding"
        icon="🚀"
        title={tr("Getting started as a coach")}
        lead="Free. No card required."
      >
        <Steps
          items={[
            { t: tr("Confirm you're a coach"), d: tr("Open the Coach section and tell us you teach. It takes one click.") },
            { t: tr("Get verified"), d: tr("The Nexus team reviews new coaches — usually within 12 hours — before you can add students. This keeps the platform safe for children.") },
            { t: tr("Your workspace opens"), d: tr("Dashboard, roster, assignments, courses, library, schedule, activities and the live classroom are all unlocked straight away.") },
          ]}
        />
      </Section>

      {/* ── 2. Students & batches ──────────────────────────────────────── */}
      <Section
        id="students"
        icon="👥"
        title={tr("Adding students & organising batches")}
        lead="Your roster is the base everything else builds on."
      >
        <FeatList
          items={[
            { icon: "🔗", t: tr("Students join you"), d: tr("A student sends a join request, or you invite them. Once accepted they appear on your roster with rating, recent activity and attendance.") },
            { icon: "🗂", t: tr("Group into batches"), d: tr("Create batches by level, age or class time. Assignments, schedules and activities can all target a whole batch at once instead of one student at a time.") },
            { icon: "🟢", t: tr("See who's online"), d: tr("The coach sidebar shows which of your students are online right now — useful before starting a class or a race.") },
            { icon: "📝", t: tr("Private notes"), d: tr("Keep per-student notes only you can see, so you remember what each child is working on.") },
          ]}
        />
      </Section>

      {/* ── 3. Assignments ─────────────────────────────────────────────── */}
      <Section
        id="assignments"
        icon="📝"
        title={tr("Creating assignments")}
        lead="Seven assignment types, all tracked automatically."
      >
        <FeatList
          items={[
            { icon: "🎯", t: tr("Puzzle topic"), d: tr("Set a theme like Mate in 2, forks or pins, and a target number of puzzles. Solve rate and accuracy are recorded per student.") },
            { icon: "📚", t: "Study or study chapter", d: "Assign one of your studies, or a single chapter from it, so students work through exactly the material you taught." },
            { icon: "⏱️", t: tr("Puzzle Rush"), d: tr("A timed race against the clock on a topic you choose — great for building pattern speed.") },
            { icon: "🏁", t: tr("Arena tournament"), d: "Set a tournament as the assignment; completion is tracked when they play it." },
            { icon: "♟️", t: tr("Play vs Stockfish position"), d: tr("Drag pieces onto a visual board editor — set side to move, castling and en passant — and it writes the FEN for you. Students play the position out against the engine.") },
            { icon: "✍️", t: tr("Custom task"), d: tr("Anything else you want to set, in your own words, with your own target.") },
            { icon: "♻️", t: "Save & reuse", d: "Save your best assignments as templates, or pull from the admin blunder library, instead of rebuilding them every term." },
          ]}
        />
      </Section>

      {/* ── 4. Courses ─────────────────────────────────────────────────── */}
      <Section
        id="courses"
        icon="📚"
        title={tr("Building courses")}
        lead="A course is an ordered syllabus your students work through in sequence."
      >
        <p className="mkt-p">
          You create a course, add lessons in the order you teach them, and enrol a
          batch. Students see their progress through the syllabus as they complete
          each lesson. A course can mix five kinds of lesson:
        </p>
        <FeatList
          items={[
            { icon: "📖", t: tr("Your own studies"), d: tr("Any study you've built — whole study or a single chapter.") },
            { icon: "🏛️", t: tr("Nexus studies"), d: tr("Built-in studies that ship with the platform, so you don't have to author everything yourself.") },
            { icon: "🎬", t: tr("Video"), d: tr("Drop in a video lesson alongside the board work.") },
            { icon: "♛", t: "Master games", d: "Teach from the master game collection — thousands of annotated games." },
            { icon: "♔", t: tr("Endgames"), d: tr("Endgame positions, including premium endgame picks for coaches on a paid plan.") },
          ]}
        />
        <p className="mkt-p">
          Alongside courses you get a <strong>{tr("coach library")}</strong> — saved positions,
          games and templates you keep on hand to drop into any assignment or course
          later.
        </p>
      </Section>

      {/* ── 5. Schedule ────────────────────────────────────────────────── */}
      <Section
        id="schedule"
        icon="📅"
        title={tr("Class schedule")}
        lead="Set it once a week; every student sees it in their own timezone."
      >
        <FeatList
          items={[
            { icon: "🗓", t: tr("Weekly slots per batch"), d: "Choose the days, start time and duration for each batch. You enter the time in your timezone; every student sees it converted to theirs automatically." },
            { icon: "🔔", t: tr("Students are told"), d: tr("When you change the schedule, a notice is posted automatically into each affected student's coach chat — their Messages badge lights up. Nobody has to be told manually.") },
            { icon: "📍", t: tr("Where students see it"), d: tr("Upcoming classes appear on the student's My Coach page, so there's one place they always check.") },
          ]}
        />
      </Section>

      {/* ── 6. Activities ──────────────────────────────────────────────── */}
      <Section
        id="activities"
        icon="🏁"
        title={tr("Private activities for your class")}
        lead="Races and tournaments only your students can enter."
      >
        <FeatList
          items={[
            { icon: "🔒", t: tr("Private by default"), d: tr("Coach-created arena races and tournaments are visible only to your accepted students. They never appear on the public Arena page, so no outside player can join your class session.") },
            { icon: "⚡", t: tr("Arena races"), d: tr("Timed puzzle races for the whole batch — everyone solves the same set and climbs a live leaderboard.") },
            { icon: "🏆", t: tr("Arena tournaments"), d: tr("Run a tournament for your class, with standings tracked as it plays out.") },
            { icon: "🔔", t: tr("Students get notified"), d: tr("New activities show on the student's Activities tab with a badge, so they know something is waiting without you chasing them.") },
          ]}
        />
      </Section>

      {/* ── 7. Attendance ──────────────────────────────────────────────── */}
      <Section
        id="attendance"
        icon="📋"
        title={tr("Attendance")}
        lead="Three states, CSV export, and it fills itself in when you teach live."
      >
        <FeatList
          items={[
            { icon: "✅", t: tr("Present, Absent or Catch-up"), d: tr("Catch-up covers a student who missed the class and made it up separately, so your records reflect what actually happened.") },
            { icon: "🎥", t: tr("Marked automatically in live class"), d: tr("When you teach in the built-in classroom, each student's attendance is written the moment they're admitted. No separate register to fill in.") },
            { icon: "📤", t: tr("CSV export"), d: tr("Export attendance for any period — for your own records, for parents, or for an academy you report to.") },
            { icon: "💳", t: tr("Fees alongside"), d: tr("Track enrollment and record payments in the same place, so attendance and fees stay in step.") },
          ]}
        />
      </Section>

      {/* ── 8. Parent reports ──────────────────────────────────────────── */}
      <Section
        id="reports"
        icon="📊"
        title={tr("Parent reports")}
        lead="One link per student. No account needed for the parent."
      >
        <p className="mkt-p">
          Every student has a shareable progress report you can send to their parents.
          It shows rating over time, puzzles solved, assignment completion, attendance
          and recent games — including games they played on Lichess or Chess.com in the
          last 30 days. Parents open the link and see it; they never need to sign up.
        </p>
      </Section>

      {/* ── 9. Live classroom (the big one) ────────────────────────────── */}
      <Section
        id="classroom"
        icon="🎥"
        title={tr("The built-in live classroom")}
        lead="Teach inside Chess Nexus — video, screen share and one shared board. No Zoom, no extra apps."
      >
        <FeatList
          items={[
            { icon: "📹", t: tr("HD video & screen share"), d: tr("See your whole class and share your screen when you need to. Background noise suppression and video touch-up are built in.") },
            { icon: "♟️", t: tr("One shared board"), d: tr("Every student sees the same position, live. Move a piece and it moves on their screen instantly.") },
            { icon: "🖱️", t: tr("Give a student control"), d: tr("Hand the board to any student so they play the move themselves in front of the class — then take it back with one click.") },
            { icon: "✏️", t: tr("Draw on the board"), d: tr("Arrows and square highlights sync to everyone, so you can point at the plan instead of describing it.") },
            { icon: "📚", t: tr("Load any content instantly"), d: tr("Pull in your studies, Nexus studies, courses, the coach library, endgames (including premium picks), puzzles by theme or rating, and master games searchable by player or opening.") },
            { icon: "🧩", t: tr("Puzzles for the class"), d: tr("Load a puzzle at the level you choose and solve it together — Healthy Mix, by theme, or by number of pieces.") },
            { icon: "🤖", t: tr("Private engine"), d: "Stockfish runs on your side only. You see the evaluation and best lines; students see just the board." },
            { icon: "⏳", t: tr("Waiting room"), d: tr("Students wait until you admit them, so nobody wanders in mid-explanation.") },
            { icon: "✋", t: tr("Raise hand"), d: tr("Students raise a hand and their tile jumps to the front of your grid. You can lower it for them when it's dealt with.") },
            { icon: "🎙️", t: "Mic & camera control", d: "Mute a student or turn their camera off in one click, straight from their video tile. To turn either back on you send a request — the student accepts. A child's mic or camera is never forced on." },
            { icon: "📌", t: tr("One-click homework"), d: tr("Press Add to homework and the position on the board is captured instantly — no dialog, no typing a FEN, so the lesson keeps moving. Collect positions all through the class, then send them as one assignment to exactly the students who were in the room. They play each one out against Stockfish at home.") },
            { icon: "📋", t: tr("Attendance writes itself"), d: tr("Admitting a student records their attendance for that class automatically.") },
            { icon: "💬", t: "Class chat", d: tr("A chat panel for the session — good for links and quick questions without interrupting.") },
            { icon: "♟️", t: "Play in class", d: "Pair students into real games from the Activities panel — the whole class can play at once, each on their own board with live clocks. You watch every board live, spotlight one for everyone to follow, and load any finished game onto the teaching board to review it together." },
            { icon: "🎲", t: tr("Simul — play the whole class"), d: "Run a simultaneous exhibition against every student at once. Send a join request; once they accept you get one big active board plus a strip of all the others — click any board to swap to it and move, just like the Lichess simul page." },
            { icon: "🏁", t: tr("Activities in the room"), d: tr("Launch a private Arena race or tournament for the class without leaving the room — only your own students can join.") },
          ]}
        />

        <h3 className="mkt-h3">{tr("What each plan includes")}</h3>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr>
                <th>{tr("Plan")}</th>
                <th>{tr("Classes per day")}</th>
                <th>{tr("Length")}</th>
                <th>{tr("Students per class (+ coach)")}</th>
              </tr>
            </thead>
            <tbody>
              {PLAN_ROWS.map((r) => (
                <tr key={r.plan}>
                  <td>{r.plan}</td>
                  <td>{r.perDay}</td>
                  <td>{r.mins}</td>
                  <td>{r.students}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mkt-p mkt-muted">
          Every coach — including free ones — gets the live classroom. Both paid plans
          unlock it completely: unlimited classes a day, unlimited students in the room,
          and classes up to 120 minutes or with no time limit at all.
        </p>
      </Section>

      {/* ── FAQ ────────────────────────────────────────────────────────── */}
      <Section id="faq" icon="❓" title={tr("Coach FAQ")}>
        <div className="mkt-faq">
          {FAQ.map(({ q, a }) => (
            <div key={q} className="mkt-faq-item">
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </Section>

      <section className="mkt-section mkt-cta-section" aria-label={tr("Start coaching")}>
        <h2>{tr("Start coaching free")}</h2>
        <p className="mkt-section-lead">
          {tr("Free — including the live classroom. No card required.")}
        </p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Become a coach")}</Link>
          <Link to="/chess-coaching" className="mkt-btn">{tr("See the coaching platform")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/CoachFaqPage.jsx`

````jsx
// src/pages/marketing/CoachFaqPage.jsx — /chess-coaching-questions
//
// Long-tail Q&A / SEO page answering the real questions chess coaches search
// for — but ONLY the ones this app actually solves, so every answer is true and
// every link lands on a real feature page. Questions we have no feature for
// (pricing advice, book recommendations, generic "get more students" marketing)
// are deliberately left out.
//
// Each Q&A renders with in-answer links (for readers + internal SEO) AND emits a
// plain-text FAQPage schema entry (Google requires schema answers to be plain
// text, so the schema copy mirrors the visible answer without markup).
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/chess-coaching-questions";

// Each item: question, a plain-text answer (for FAQ schema), and a JSX answer
// with links (for the page). Keep the two answers equivalent in meaning.
const QA = [
  // ── Running the academy ──
  {
    group: "Managing students & batches",
    q: "How do I manage chess students online?",
    plain:
      "Chess Nexus gives coaches a single dashboard to manage their whole roster: add students, group them into batches, set assignments, track progress and chat with them directly. Coaching is free.",
    a: (
      <>
        Chess Nexus gives you a single coach dashboard to manage your whole
        roster — add students, group them into <Link to="/chess-coaching">batches</Link>,
        {tr("set assignments, follow their")} <Link to="/chess-progress-reports">{tr("progress")}</Link>{" "}
        {tr("and chat with them directly. It's")}{" "}
        <Link to="/chess-coaching">{tr("free")}</Link>{tr(". See the")}{" "}
        <Link to="/chess-coach-guide">{tr("full coach guide")}</Link> {tr("for the step-by-step.")}
      </>
    ),
  },
  {
    group: "Managing students & batches",
    q: "How do I organize students into chess batches?",
    plain:
      "You create batches (groups) on your Batches page and assign each student to one. Assignments, courses and class schedules can then target a whole batch at once instead of individual students, so managing many students stays simple.",
    a: (
      <>
        Create batches on your Batches page and drop each student into one.
        {tr("Assignments,")} <Link to="/chess-courses">{tr("courses")}</Link> {tr("and class schedules")}
        can then target a whole batch at once instead of one student at a time — so
        {tr("running several groups stays simple even as your")}{" "}
        <Link to="/chess-coaching">{tr("academy")}</Link> {tr("grows.")}
      </>
    ),
  },
  {
    group: "Managing students & batches",
    q: "How do I manage multiple batches of students at once?",
    plain:
      "Everything a coach does — assignments, courses, class schedules, private races and tournaments — can be aimed at a specific batch. So a coach running several batches of different levels sets each batch's work once, and every student in it receives it.",
    a: (
      <>
        Everything you do — assignments, <Link to="/chess-courses">courses</Link>,
        {tr("class schedules, and private")}{" "}
        <Link to="/3d-chess-arena-tournament">{tr("races and tournaments")}</Link> {tr("— can be")}
        aimed at a specific batch. Run several batches of different levels, set each
        batch's work once, and every student in it receives it.
      </>
    ),
  },

  // ── Classes ──
  {
    group: "Running classes",
    q: "How do I run online chess classes?",
    plain:
      "Chess Nexus has a built-in live classroom — no Zoom needed. You get a shared board, video and audio, and can push positions or endgames straight onto the board for the class. Every coach gets unlimited live classes a day free; paid plans raise the limits.",
    a: (
      <>
        {tr("Use the built-in")} <Link to="/live-chess-classroom">{tr("live classroom")}</Link> {tr("— no")}
        Zoom needed. You get a shared board, video and audio, and can push a position
        {tr("or an")} <Link to="/chess-endgame-training">{tr("endgame")}</Link> {tr("straight onto the board")}
        for the whole class. Every coach gets unlimited live classes a day free;{" "}
        <Link to="/chess-coach-pricing">{tr("paid plans")}</Link> {tr("raise the class length")}
        and class size.
      </>
    ),
  },
  {
    group: "Running classes",
    q: "How do I structure lessons for beginners?",
    plain:
      "Build a course — an ordered syllabus of studies, master games, videos and free endgame positions — and enroll a beginner batch in it. Students work through it in sequence, and you can teach the same material live in the classroom. A course keeps a beginner group on a clear path rather than ad-hoc lessons.",
    a: (
      <>
        {tr("Build a")} <Link to="/chess-courses">{tr("course")}</Link> {tr("— an ordered syllabus of")}{" "}
        <Link to="/chess-study">{tr("studies")}</Link>,{" "}
        <Link to="/masters-chess-games">{tr("master games")}</Link>{tr(", videos and free")}{" "}
        <Link to="/chess-endgame-training">{tr("endgame positions")}</Link> {tr("— and enroll a")}
        beginner batch in it. Students work through it in sequence, and you can teach
        {tr("the same material live in the")}{" "}
        <Link to="/live-chess-classroom">{tr("classroom")}</Link>{tr(". That keeps a beginner group")}
        on a clear path instead of ad-hoc lessons.
      </>
    ),
  },
  {
    group: "Running classes",
    q: "How do I create a chess curriculum?",
    plain:
      "A curriculum on Chess Nexus is a course: an ordered list of lessons built from your own studies, master games, videos and endgame positions. You create it once, reuse it across batches, and students follow it lesson by lesson.",
    a: (
      <>
        {tr("A curriculum here is a")} <Link to="/chess-courses">{tr("course")}</Link>{tr(": an ordered list")}
        {tr("of lessons built from your own")} <Link to="/chess-study">{tr("studies")}</Link>,{" "}
        <Link to="/masters-chess-games">{tr("master games")}</Link>{tr(", videos and")}{" "}
        <Link to="/chess-endgame-training">{tr("endgame positions")}</Link>{tr(". Build it once,")}
        reuse it across batches, and students follow it lesson by lesson.
      </>
    ),
  },

  // ── Homework / assignments ──
  {
    group: "Homework & assignments",
    q: "How do I assign homework to chess students?",
    plain:
      "You create an assignment and give it to a student or a whole batch. Assignments can be tactics from a student's own blunders, Play-vs-Stockfish positions, or puzzle sets. Students get it in their account and you see who has completed it.",
    a: (
      <>
        Create an assignment and give it to a student or a whole batch. Assignments
        can be tactics drawn from a student's own blunders, Play-vs-Stockfish
        {tr("positions, or")} <Link to="/chess-puzzles">{tr("puzzle")}</Link> {tr("sets. Students receive it")}
        {tr("in their account and you see who's completed it — full detail in the")}{" "}
        <Link to="/chess-coach-guide">{tr("coach guide")}</Link>.
      </>
    ),
  },
  {
    group: "Homework & assignments",
    q: "How do I send chess homework automatically?",
    plain:
      "Save an assignment as a template and reuse it across students and batches instead of rebuilding it each week. You can also pull from the admin blunder library. This turns weekly homework into a couple of clicks rather than manual setup every time.",
    a: (
      <>
        Save an assignment as a template and reuse it across students and batches
        instead of rebuilding it every week — you can also pull from a shared blunder
        library. That turns weekly homework into a couple of clicks. Assignments draw
        {tr("on the same tactics and")} <Link to="/chess-puzzles">{tr("puzzle")}</Link> {tr("engine students")}
        use, so the work is always relevant.
      </>
    ),
  },

  // ── Progress & analysis ──
  {
    group: "Tracking progress",
    q: "How do I track my chess students' progress?",
    plain:
      "Each student has a progress view showing puzzles solved, races and activity over time, plus games they've played on Lichess and Chess.com in the last 30 days. You can send parents a shareable progress report link so families see it too.",
    a: (
      <>
        {tr("Each student has a")} <Link to="/chess-progress-reports">{tr("progress view")}</Link> —
        {tr("puzzles solved,")} <Link to="/chess-tactics-race">{tr("races")}</Link> {tr("and activity over")}
        time, plus games they've played on Lichess and Chess.com in the last 30 days.
        {tr("You can send parents a shareable")}{" "}
        <Link to="/chess-progress-reports">{tr("progress report")}</Link> {tr("link so families see")}
        it too.
      </>
    ),
  },
  {
    group: "Tracking progress",
    q: "How do I analyze my student's games?",
    plain:
      "Students can analyze their own games in the browser with a built-in engine, and coaches can turn a student's blunders into a tactics assignment — so the student re-solves the exact positions they got wrong in real games. It's the fastest way to fix recurring mistakes.",
    a: (
      <>
        {tr("Students")} <Link to="/analyse-my-chess-game">{tr("analyze their own games")}</Link> {tr("in")}
        the browser with a built-in engine, and you can turn a student's blunders into
        a tactics assignment — so they re-solve the exact positions they got wrong in
        {tr("real games. It's the fastest way to fix recurring mistakes. See how")}{" "}
        <Link to="/improve-at-chess">{tr("improvement")}</Link> {tr("is structured here.")}
      </>
    ),
  },

  // ── Automation / scale ──
  {
    group: "Automating & growing",
    q: "How do I reduce admin work in my chess academy?",
    plain:
      "Batches, assignment templates, reusable courses, an automatic class schedule that notifies students, and parent progress reports each remove a piece of manual work. Set things up once at the batch level and the platform delivers it to every student for you.",
    a: (
      <>
        {tr("Batches, assignment templates, reusable")}{" "}
        <Link to="/chess-courses">{tr("courses")}</Link>{tr(", a class schedule that notifies")}
        {tr("students automatically, and parent")}{" "}
        <Link to="/chess-progress-reports">{tr("progress reports")}</Link> {tr("each remove a piece")}
        of manual work. Set things up once at the batch level and the platform delivers
        {tr("it to every student for you — that's the point of a")}{" "}
        <Link to="/chess-coaching">{tr("coach-run platform")}</Link> {tr("over spreadsheets and chat")}
        apps.
      </>
    ),
  },
  {
    group: "Automating & growing",
    q: "How do I keep students engaged and motivated?",
    plain:
      "Private races and tournaments just for your students, puzzle challenges, a monthly focus theme, and visible progress all give students a reason to keep coming back. Competition among their own batch is often the strongest motivator for kids.",
    a: (
      <>
        {tr("Private")} <Link to="/chess-tactics-race">{tr("races")}</Link> {tr("and")}{" "}
        <Link to="/3d-chess-arena-tournament">{tr("tournaments")}</Link> {tr("just for your")}
        {tr("students,")} <Link to="/chess-puzzles">{tr("puzzle")}</Link> {tr("challenges, a monthly focus")}
        {tr("theme, and visible")} <Link to="/chess-progress-reports">{tr("progress")}</Link> {tr("all give")}
        students a reason to keep coming back. Friendly competition inside their own
        batch is often the strongest motivator for kids.
      </>
    ),
  },
  {
    group: "Automating & growing",
    q: "How do I start a chess academy online?",
    plain:
      "Sign up as a coach (free, no card), add your students, group them into batches, build a course as your curriculum, and set a weekly class schedule. Everything an academy needs — roster, lessons, homework, live classes, reports — is in one place.",
    a: (
      <>
        <Link to="/coach/onboarding">{tr("Sign up as a coach")}</Link>{" "}
        {tr("— free, no card — add your students, group them into batches, build a")}{" "}
        <Link to="/chess-courses">{tr("course")}</Link> {tr("as your curriculum, and set a weekly")}
        {tr("class schedule. Everything an academy needs — roster, lessons, homework,")}{" "}
        <Link to="/live-chess-classroom">{tr("live classes")}</Link>,{" "}
        <Link to="/chess-progress-reports">{tr("reports")}</Link> {tr("— is in one place.")}
        {/* COACH FREE PROMO (2026-11-26): "You can even earn credit by referring other coaches" hidden */}
      </>
    ),
  },
];

// Group the Q&A for rendering (keeps the on-page order tidy).
const GROUPS = QA.reduce((acc, item) => {
  (acc[item.group] = acc[item.group] || []).push(item);
  return acc;
}, {});

export default function CoachFaqPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: QA.map(({ q, plain }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: plain },
    })),
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Chess Coaching Questions — How to Manage, Teach & Track Students"),
        description:
          "Straight answers for chess coaches: how to manage students, run online classes, organize batches, assign homework, track progress and start a chess academy — with the tools to do each.",
        keywords:
          "how to manage chess students, how to run online chess classes, how to track chess student progress, how to organize chess batches, how to assign chess homework, how to start a chess academy, chess coaching questions",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "❓",
        h1: "Chess coaching questions, answered",
        sub:
          "The real questions coaches ask — managing students, running classes, homework, progress, and starting an academy — each answered with the tool that does it.",
        primary: { to: "/coach/onboarding", label: tr("Start coaching free") },
        secondary: { to: "/chess-coach-guide", label: tr("Read the coach guide") },
      }}
      jsonLd={faqSchema}
      excludeSlug={CANONICAL}
    >
      {Object.entries(GROUPS).map(([group, items]) => (
        <section className="mkt-section" key={group} aria-label={group}>
          <h2>{group}</h2>
          <div className="mkt-faq">
            {items.map((item) => (
              <div key={item.q} className="mkt-faq-item">
                <h3>{item.q}</h3>
                <p>{item.a}</p>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="mkt-section mkt-cta-section" aria-label={tr("Start")}>
        <h2>{tr("Everything a chess coach needs, in one place")}</h2>
        <p className="mkt-section-lead">{tr("Free. No card required.")}</p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start coaching free")}</Link>
          <Link to="/chess-coach-guide" className="mkt-btn">{tr("Read the coach guide")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/LiveClassroomPage.jsx`

````jsx
// src/pages/marketing/LiveClassroomPage.jsx — /live-chess-classroom
//
// Standalone SEO page for the built-in live classroom. Targets searches like
// "teach chess online without zoom", "online chess classroom software",
// "live chess class with shared board".
//
// Plan limits mirror config/coachPlans.js (liveClass). Keep in step.
import { Link } from "react-router-dom";
import FeaturePageLayout from "../../components/marketing/FeaturePageLayout";
import { t as tr } from '../../i18n/LanguageContext';

const CANONICAL = "/live-chess-classroom";

// Mirrors what the server actually enforces — config/coachPlans.js liveClass,
// applied by helpers/liveClassLimits.js. Both paid plans carry
// meetingsPerDay: Infinity and maxStudents: Infinity, and may set a class to no
// time limit at all (a requested duration of 0). Verified against limitsForUser
// and clampDuration rather than copied from the pricing copy.
//
// The separate Live Basic / Live Pro / Live Coach rows are gone — those plans
// no longer exist. The unlimited classroom they used to sell is now simply part
// of Pro and Coach, so the only limited row left is Free.
// COACH FREE PROMO (2026-11-26): coach-plan copy rewritten ("free", one plan). Paid copy:
// frontend/backups/coach-paid-2026-11-26/
const PLAN_ROWS = [
  { plan: tr("Coach (150 students)"), perDay: tr("Unlimited"), mins: tr("up to 120 min, or no limit"), students: tr("Unlimited") },
];

const FEATURES = [
  { icon: "♾️", t: tr("No class-size or clock limits"), d: tr("On either paid plan a class runs as long as you need — set 120 minutes, or no time limit at all and end it when the lesson is done. Bring your whole batch: there is no cap on how many students join the room.") },
  { icon: "📹", t: tr("HD video & screen share"), d: tr("See your whole class, share your screen when you need to. Background noise suppression and video touch-up are built in, so a noisy room or a dim lamp doesn't ruin the lesson.") },
  { icon: "♟️", t: tr("One shared board"), d: tr("Every student sees the same position, live. Move a piece and it moves on their screen instantly — no 'can you see my screen?'.") },
  { icon: "🖱️", t: tr("Give a student control"), d: tr("Hand the board to any student so they play the move themselves in front of the class, then take it back with one click.") },
  { icon: "✏️", t: tr("Draw on the board"), d: tr("Arrows and square highlights sync to everyone, so you point at the plan instead of describing it in words.") },
  { icon: "📚", t: tr("Load content instantly"), d: tr("Pull your own studies, built-in Nexus studies, courses, your coach library, endgames, puzzles by theme or rating, and master games searchable by player or opening — straight onto the class board.") },
  { icon: "🤖", t: tr("Private engine"), d: "Stockfish runs on your side only. You see the evaluation and best lines; students see just the board, so you can guide without giving the answer away." },
  { icon: "⏳", t: tr("Waiting room"), d: tr("Students wait until you admit them, so nobody wanders in halfway through an explanation.") },
  { icon: "✋", t: tr("Raise hand"), d: tr("A student raises their hand and their tile jumps to the front of your grid. You can lower it for them once it's dealt with.") },
  { icon: "🎙️", t: "Mic & camera controls", d: "Mute a student or turn their camera off in one click from their video tile. Turning either back on is always a request the student accepts — a child's mic or camera is never forced on." },
  { icon: "📌", t: tr("One-click homework"), d: tr("Teaching a position worth practising? Hit Add to homework and the board is captured — one click, no dialog, so the lesson never stops. Collect as many positions as you like through the class, then send them all as a single assignment to exactly the students who were in the room. They play each position out against Stockfish at home.") },
  { icon: "📋", t: tr("Attendance writes itself"), d: tr("Admitting a student records their attendance for that class. No separate register to fill in afterwards.") },
  { icon: "💬", t: "Class chat", d: tr("A chat panel for the session — good for links and quick questions without interrupting the lesson.") },
  { icon: "🎯", t: tr("Activities on the stage"), d: tr("One Activities panel, right inside the class: Play in class, a coach Simul, and private Arena races & tournaments — all launched without leaving the room.") },
  { icon: "♟️", t: tr("Play in class"), d: tr("Pair students into real games — the whole class can play at once, each on their own board with live clocks like a Lichess broadcast. You watch every board live, spotlight one for everyone to follow, and load any finished game onto the teaching board to review it together.") },
  { icon: "🎲", t: tr("Simul — play the whole class"), d: tr("Run a simultaneous exhibition: you play every student at once. Send a join request, and once they accept you see one big active board plus a strip of all the others — click any board to swap to it and make your move, exactly like the Lichess simul page.") },
  { icon: "🏁", t: tr("Private races & tournaments"), d: tr("Launch a private Arena race or tournament for your class without leaving the room — only your own students can join, results shown right on the stage.") },
];

const FAQ = [
  {
    q: "Can I teach chess online without Zoom?",
    a: "Yes. Chess Nexus has a built-in live classroom with HD video, screen share and a shared chess board that every student sees. You don't need Zoom, Google Meet or any other app — the video and the board are in the same window, so you never alt-tab mid-lesson.",
  },
  {
    q: "Is the live chess classroom free?",
    a: "Yes. Every coach on Chess Nexus gets the live classroom free — unlimited classes, unlimited students in the room, and classes up to 120 minutes or with no time limit at all.",
  },
  {
    q: "Can students move pieces on the shared board?",
    a: "Only when you let them. The coach controls the board by default; you can hand control to any student so they play their move in front of the class, then take it back with one click.",
  },
  {
    q: "Can students play games during a live class?",
    a: "Yes, two ways from the Activities panel. Play in class pairs students into real games — the whole class can play at once, each on their own board with live clocks, and you watch every board live and spotlight one for the rest to follow. A Simul lets you play every student at once, swapping between their boards like the Lichess simul page. Any finished game can be loaded onto the teaching board to review together.",
  },
  {
    q: "Can I set homework from a live chess class?",
    a: "Yes, in one click. While you teach, press Add to homework whenever the board shows a position worth practising — it is captured instantly with no dialog, so the lesson isn't interrupted. Capture as many positions as you like across the class, then send the whole set as a single assignment. It goes only to the students who were actually in the room at that moment, and they play each position out against Stockfish at home. You never have to type a FEN or rebuild the position afterwards.",
  },
  {
    q: "How is attendance recorded in an online chess class?",
    a: "Automatically. When you admit a student from the waiting room, their attendance for that class is written straight away. You can still mark Present, Absent or Catch-up manually, and export the whole thing as CSV.",
  },
  {
    q: "Can I mute a student or turn their camera off?",
    a: "Yes, in one click from their video tile. Turning a mic or camera back on works differently on purpose: you send a request and the student accepts it. Because the platform is used by children, a coach can never force a student's mic or camera on.",
  },
  {
    q: "What can I teach from inside the classroom?",
    a: "Your own studies, built-in Nexus studies, your courses and coach library, endgame positions, puzzles filtered by theme or rating, and master games you can search by player or opening — all loaded onto the shared board without leaving the class.",
  },
];

export default function LiveClassroomMarketingPage() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": tr("Answer"), text: a },
    })),
  };

  return (
    <FeaturePageLayout
      seo={{
        title: tr("Live Chess Classroom — Teach Chess Online Without Zoom"),
        description:
          "Teach chess live inside Chess Nexus: HD video, screen share and one shared board every student sees. Give a student control, load studies, endgames and puzzles onto the board, and attendance marks itself. Free for every coach.",
        keywords:
          "live chess classroom, teach chess online, online chess class software, chess class without zoom, shared chess board online, chess teaching platform, online chess lessons software",
        canonical: CANONICAL,
      }}
      hero={{
        icon: "🎥",
        h1: "Teach chess live — without Zoom",
        sub:
          "A classroom built into Chess Nexus: video, screen share and one board every student sees. Hand a student control, load any study or puzzle onto the board, and attendance marks itself.",
        primary: { to: "/coach/onboarding", label: tr("Start teaching free") },
        secondary: { to: "/chess-coach-guide", label: tr("Read the coach guide") },
      }}
      jsonLd={faqSchema}
      excludeSlug={CANONICAL}
    >
      <section className="mkt-section" aria-label={tr("Why it's different")}>
        <h2>{tr("The board and the video are in the same room")}</h2>
        <p className="mkt-section-lead">
          Most online chess lessons are a video call in one window and a chess site
          in another. You share your screen, students squint at it, and nobody can
          touch the board but you. Chess Nexus puts both in one place.
        </p>
        <ul className="mkt-featurelist">
          {FEATURES.map((f) => (
            <li key={f.t}>
              <span className="mkt-feat-ic" aria-hidden="true">{f.icon}</span>
              <span className="mkt-feat-tx">
                <strong>{f.t}</strong>
                <span>{f.d}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mkt-section" aria-label={tr("Plans")}>
        <h2>{tr("What each plan includes")}</h2>
        <p className="mkt-section-lead">
          Every coach gets the live classroom — the free plan included. Both paid plans
          unlock it completely: unlimited classes, unlimited students in the room, and
          classes up to 120 minutes or with no time limit at all.
        </p>
        <div className="mkt-table-wrap">
          <table className="mkt-table">
            <thead>
              <tr>
                <th>{tr("Plan")}</th>
                <th>{tr("Classes per day")}</th>
                <th>{tr("Length")}</th>
                <th>{tr("Students per class (+ coach)")}</th>
              </tr>
            </thead>
            <tbody>
              {PLAN_ROWS.map((r) => (
                <tr key={r.plan}>
                  <td>{r.plan}</td>
                  <td>{r.perDay}</td>
                  <td>{r.mins}</td>
                  <td>{r.students}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mkt-section" aria-label={"FAQ"}>
        <h2>{tr("Live classroom FAQ")}</h2>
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
        <h2>{tr("Run your next class here")}</h2>
        <p className="mkt-section-lead">
          {tr("Free. No card required.")}
        </p>
        <div className="mkt-cta-row">
          <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start teaching free")}</Link>
          <Link to="/chess-coaching" className="mkt-btn">{tr("See the coaching platform")}</Link>
        </div>
      </section>
    </FeaturePageLayout>
  );
}

````

---

## `src/pages/marketing/MembersPage.jsx`

````jsx
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import SEO from "../../components/SEO";
import { t as tr } from '../../i18n/LanguageContext';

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
  { icon: "🎥", title: tr("Built-in live classroom"), desc: "Teach inside the app — HD video, screen share and one shared board. Give a student control to play their move, load studies, endgames, puzzles or master games onto the board, and run a waiting room with raise-hand, mic and camera controls. Attendance marks itself as students join. Free plan: unlimited classes a day, 40 minutes each, with up to 4 students; paid plans remove the limits." },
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
];

function PerkList({ items }) {
  return (
    <div className="mkt-list">
      {items.map((p) => (
        <div className="mkt-list-item" key={p.title}>
          <div className="mkt-list-icon">{p.icon}</div>
          <div className="mkt-list-content">
            <h3>{p.title}</h3>
            <p>{p.desc}</p>
          </div>
        </div>
      ))}
    </div>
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

  return (
    <>
      <style>{`
        /* Obsidian Glass Dark Theme - Members Page */
        
        .mkt-page {
          min-height: 100vh;
          background: radial-gradient(circle at 20% 30%, #1a1a2e, #0a0a0f);
          position: relative;
        }
        
        /* Glass effect overlay */
        .mkt-page::before {
          content: '';
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(10, 10, 15, 0.6);
          backdrop-filter: blur(80px);
          pointer-events: none;
          z-index: 0;
        }
        
        .mkt-inner {
          position: relative;
          z-index: 1;
          max-width: 1000px;
          margin: 0 auto;
          padding: 2rem 1.5rem 4rem;
        }
        
        /* Hero Section - Glassmorphic */
        .mkt-hero {
          text-align: center;
          padding: 2rem 1rem 3rem;
          background: rgba(20, 20, 35, 0.5);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 2rem;
          margin-bottom: 2rem;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
        }
        
        .mkt-hero-logo {
          height: 64px;
          width: auto;
          margin-bottom: 1.5rem;
          filter: brightness(0) invert(1);
        }
        
        .mkt-hero h1 {
          font-size: 2.5rem;
          font-weight: 700;
          margin: 0 0 1rem 0;
          background: linear-gradient(135deg, #e2e2e2 0%, #a0a0c0 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        
        .mkt-hero-sub {
          font-size: 1.2rem;
          color: rgba(200, 200, 220, 0.8);
          max-width: 600px;
          margin: 0 auto 1.5rem;
          line-height: 1.5;
        }
        
        .mkt-free-badge {
          display: inline-block;
          background: rgba(16, 185, 129, 0.2);
          backdrop-filter: blur(4px);
          border: 1px solid rgba(16, 185, 129, 0.4);
          color: #6ee7b7;
          padding: 0.5rem 1.5rem;
          border-radius: 2rem;
          font-weight: 500;
          font-size: 0.9rem;
        }
        
        /* Sections - Glass cards */
        .mkt-section {
          margin-bottom: 2rem;
          padding: 2rem;
          background: rgba(15, 15, 25, 0.4);
          backdrop-filter: blur(10px);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 1.5rem;
          transition: all 0.3s ease;
        }
        
        .mkt-section:hover {
          border-color: rgba(255, 255, 255, 0.12);
          background: rgba(15, 15, 25, 0.5);
        }
        
        .mkt-section h2 {
          font-size: 1.8rem;
          font-weight: 600;
          margin: 0 0 0.5rem 0;
          color: #e2e2f0;
        }
        
        .mkt-section-lead {
          font-size: 1rem;
          color: rgba(200, 200, 220, 0.7);
          margin-bottom: 2rem;
          padding-bottom: 1rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        
        /* List Layout - NO CARDS, transparent list items */
        .mkt-list {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        
        .mkt-list-item {
          display: flex;
          gap: 1.25rem;
          align-items: flex-start;
          padding: 1rem;
          transition: all 0.2s ease;
          border-radius: 0.75rem;
        }
        
        .mkt-list-item:hover {
          background: rgba(255, 255, 255, 0.04);
        }
        
        .mkt-list-icon {
          font-size: 2rem;
          flex-shrink: 0;
          min-width: 3rem;
          text-align: center;
          filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
        }
        
        .mkt-list-content {
          flex: 1;
        }
        
        .mkt-list-content h3 {
          margin: 0 0 0.5rem 0;
          font-size: 1.2rem;
          font-weight: 600;
          color: #d0d0e8;
        }
        
        .mkt-list-content p {
          margin: 0;
          color: rgba(180, 180, 200, 0.8);
          line-height: 1.5;
          font-size: 0.95rem;
        }
        
        /* Callout Section - Premium glass */
        .mkt-callout {
          display: flex;
          gap: 1.5rem;
          align-items: flex-start;
          background: linear-gradient(135deg, rgba(102, 126, 234, 0.15), rgba(118, 75, 162, 0.15));
          backdrop-filter: blur(12px);
          border: 1px solid rgba(102, 126, 234, 0.3);
          padding: 2rem;
          border-radius: 1.5rem;
          margin-top: 2rem;
        }
        
        .mkt-callout-icon {
          font-size: 2.5rem;
          flex-shrink: 0;
          filter: drop-shadow(0 2px 8px rgba(102,126,234,0.4));
        }
        
        .mkt-callout h2 {
          margin: 0 0 0.75rem 0;
          font-size: 1.5rem;
          font-weight: 600;
          color: #e2e2f0;
        }
        
        .mkt-callout p {
          margin: 0 0 1rem 0;
          color: rgba(200, 200, 220, 0.85);
          line-height: 1.5;
        }
        
        .mkt-cta-row {
          display: flex;
          gap: 1rem;
          flex-wrap: wrap;
        }

        /* ── Nexus title cards ── */
        .nx-titles {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 1rem;
          margin: 1.25rem 0 1.5rem;
        }

        .nx-card {
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 1rem;
          padding: 1.25rem;
          display: flex;
          flex-direction: column;
        }

        /* Each title gets its own accent so the four are told apart at a glance
           rather than by reading. NC is gold on purpose: it is the one that
           cannot be bought, so it should not look like another price tier. */
        .nx-knight { border-color: rgba(148,163,184,0.35); }
        .nx-ns     { border-color: rgba(6,182,212,0.40); }
        .nx-nx     { border-color: rgba(139,92,246,0.45); }
        .nx-nc     {
          border-color: rgba(245,158,11,0.55);
          background: linear-gradient(180deg, rgba(245,158,11,0.10), rgba(255,255,255,0.02));
        }

        .nx-card-top {
          display: flex;
          align-items: flex-start;
          gap: 0.75rem;
          margin-bottom: 0.75rem;
        }

        .nx-code {
          flex-shrink: 0;
          min-width: 3rem;
          height: 2.5rem;
          padding: 0 0.6rem;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 0.6rem;
          font-size: 1.05rem;
          font-weight: 900;
          letter-spacing: 0.04em;
          background: rgba(0,0,0,0.35);
        }

        .nx-knight .nx-code { color: #cbd5e1; }
        .nx-ns .nx-code     { color: #67e8f9; }
        .nx-nx .nx-code     { color: #c4b5fd; }
        .nx-nc .nx-code     { color: #fcd34d; }

        .nx-name {
          margin: 0;
          font-size: 1rem;
          font-weight: 800;
          color: #e2e8f0;
        }

        /* The role label, not a tagline: it states what the title RECOGNISES,
           so it is set as a small caps-style descriptor rather than sales copy. */
        .nx-role {
          margin: 0.2rem 0 0;
          font-size: 0.7rem;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #9ca3af;
          opacity: 0.85;
        }

        .nx-desc {
          margin: 0 0 1rem;
          font-size: 0.86rem;
          line-height: 1.6;
          color: #9ca3af;
          flex: 1;
        }

        /* How the title is obtained. Sits where a price used to: this page
           explains what the titles ARE and how they work — the amounts belong on
           /buy-coffee, whose job is to take a payment. */
        .nx-how {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          padding-top: 0.75rem;
          border-top: 1px solid rgba(255,255,255,0.07);
          font-size: 0.78rem;
          font-weight: 600;
          line-height: 1.45;
          color: #9ca3af;
        }

        .nx-nc .nx-how { color: #fcd34d; }

        .nx-sub {
          margin: 1.75rem 0 0.35rem;
          font-size: 1rem;
          font-weight: 800;
          color: #e2e8f0;
        }

        .nx-sub-lead {
          margin: 0 0 1rem;
          font-size: 0.88rem;
          line-height: 1.6;
          color: #9ca3af;
        }

        .nx-notes {
          display: flex;
          flex-direction: column;
          gap: 0.7rem;
          padding: 1rem 1.15rem;
          border-radius: 0.9rem;
          background: rgba(255,255,255,0.025);
          border: 1px solid rgba(255,255,255,0.07);
          margin-bottom: 1.25rem;
        }

        .nx-notes p {
          margin: 0;
          font-size: 0.86rem;
          line-height: 1.65;
          color: #9ca3af;
        }

        .nx-notes b { color: #e2e8f0; }
        
        .mkt-btn {
          display: inline-block;
          padding: 0.75rem 1.5rem;
          border-radius: 0.75rem;
          font-weight: 600;
          text-decoration: none;
          transition: all 0.2s ease;
          cursor: pointer;
        }
        
        .mkt-btn-primary {
          background: linear-gradient(135deg, #667eea, #764ba2);
          color: white;
          border: 1px solid rgba(255,255,255,0.1);
        }
        
        .mkt-btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(102, 126, 234, 0.3);
        }
        
        .mkt-btn-ghost {
          background: rgba(255,255,255,0.08);
          backdrop-filter: blur(4px);
          color: rgba(255,255,255,0.9);
          border: 1px solid rgba(255,255,255,0.15);
        }
        
        .mkt-btn-ghost:hover {
          background: rgba(255,255,255,0.15);
        }
        
        /* Scrollbar for dark theme */
        .mkt-page::-webkit-scrollbar {
          width: 8px;
        }
        
        .mkt-page::-webkit-scrollbar-track {
          background: #0a0a0f;
        }
        
        .mkt-page::-webkit-scrollbar-thumb {
          background: rgba(102, 126, 234, 0.5);
          border-radius: var(--radius-sm);
        }
        
        /* Responsive */
        @media (max-width: 768px) {
          .mkt-inner {
            padding: 1rem 1rem 3rem;
          }
          
          .mkt-hero h1 {
            font-size: 1.8rem;
          }
          
          .mkt-hero-sub {
            font-size: 1rem;
          }
          
          .mkt-section {
            padding: 1.25rem;
          }
          
          .mkt-section h2 {
            font-size: 1.4rem;
          }
          
          .mkt-list-item {
            gap: 0.875rem;
            padding: 0.75rem;
          }
          
          .mkt-list-icon {
            font-size: 1.5rem;
            min-width: 2.5rem;
          }
          
          .mkt-list-content h3 {
            font-size: 1rem;
          }
          
          .mkt-callout {
            flex-direction: column;
            padding: 1.5rem;
          }
          
          .mkt-callout-icon {
            font-size: 2rem;
          }
        }
        
        @media (max-width: 480px) {
          .mkt-cta-row {
            flex-direction: column;
          }
          
          .mkt-btn {
            text-align: center;
          }
        }
      `}</style>
      
      <div className="mkt-page">
        <SEO
          title={tr("Members — Players, Coaches & Elite on Chess Nexus")}
          description={tr("What you get on Chess Nexus: every player trains free — puzzles, races, studies, tournaments, clubs and unlimited analysis of their own games. Coaches run an academy free, with a live classroom, seven assignment types, courses, attendance and parent reports.")}
          keywords="chess nexus members, free chess training, chess coach platform, free chess coaching software, chess course builder, chess attendance, parent progress reports, create team race, monthly focus challenge, 3d arena tournament, 3d puzzle room, chess clubs"
          canonical={CANONICAL}
        />
        <Helmet>
          <script type="application/ld+json">{JSON.stringify(pageSchema)}</script>
        </Helmet>

        <div className="mkt-inner">
          <header className="mkt-hero">
            <img src="/logo.png" alt={tr("Chess Nexus logo")} className="mkt-hero-logo" />
            <h1>{tr("Membership on Chess Nexus")}</h1>
            <p className="mkt-hero-sub">
              Every player gets the whole training platform free. Coaches run their
              {tr("academy free, and Elite members")}
              unlock extra ways to create and host.
            </p>
            <div className="mkt-free-badge">{tr("✅ Free to play · free to coach · no card required")}</div>
          </header>

          {/* ── All users ── */}
          <section className="mkt-section" aria-label={tr("What every player gets")}>
            <h2>{tr("👤 Every player")}</h2>
            <p className="mkt-section-lead">
              Sign up and start training — puzzles, races, studies, tournaments,
              clubs and analysis of your own games are all free, with no daily
              caps and no card. The only things behind a gate are the premium
              endgame set and the repertoire trainer, and XP you earn by playing
              opens those too.
            </p>
            <PerkList items={USER_PERKS} />
          </section>

          {/* ── Coaches ── */}
          <section className="mkt-section" aria-label={tr("What coaches can do")}>
            <h2>{tr("🎓 Coaches")}</h2>
            <p className="mkt-section-lead">
              Run your whole coaching operation here — classroom, curriculum,
              {tr("homework, attendance and parent reports. It is")}{" "}
              {/* COACH FREE PROMO (2026-11-26) — paid copy in frontend/backups/coach-paid-2026-11-26/ */}
              <strong>{tr("free")}</strong>{tr(", with no card on file — including the full live classroom.")}
            </p>
            <PerkList items={COACH_PERKS} />
          </section>

          {/* ── Elite users ── */}
          <section className="mkt-section" aria-label={tr("What elite members can do")}>
            <h2>{tr("⭐ Elite members")}</h2>
            <p className="mkt-section-lead">
              Elite is a small invited role for people who help run the community.
              Elite members get everything above, plus the power to create and host
              events for everyone else. Holding a Nexus title unlocks these same
              abilities — the difference is that Elite is granted by us and never
              expires, while a title is self-serve and lasts as long as you hold it.
            </p>
            <PerkList items={ELITE_PERKS} />
          </section>

          {/* ── Nexus titles ──
              These titles are carried beside names all over the app, and nothing
              explained them anywhere — a new player saw "NC bb" on a leaderboard
              with no way to find out what it meant.

              Framing matters here: an earlier draft called them "letters before
              some names", which reduces a title to typography. Chess players care
              about titles specifically, so the copy names them as titles — held,
              carried and addressed by — never as decoration. */}
          <section className="mkt-section" aria-label={tr("Nexus titles explained")}>
            <h2>{tr("🎖️ Nexus titles — NS, NX and NC")}</h2>
            <p className="mkt-section-lead">
              {tr("Chess Nexus has its own titles —")} <b>{"NS"}</b>, <b>{"NX"}</b> {tr("and")} <b>{"NC"}</b> —
              which recognise the different roles people play in this community.
            </p>
            <p className="mkt-section-lead">
              Like any chess title, they are carried before your name wherever you
              {tr("play on Chess Nexus:")} <b>{tr("NS Hikaru")}</b>{tr(". Each one marks a different way a")}
              member contributes to the platform and represents it to everyone else.
            </p>

            <div className="nx-titles">
              {NEXUS_TITLES.map((t) => (
                <div className={`nx-card nx-${t.accent}`} key={t.name}>
                  <div className="nx-card-top">
                    <span className="nx-code" aria-hidden="true">{t.code}</span>
                    <div>
                      <h3 className="nx-name">{t.name}</h3>
                      <p className="nx-role">{t.role}</p>
                    </div>
                  </div>

                  <p className="nx-desc">{t.desc}</p>

                  <div className="nx-how">
                    <span aria-hidden="true">{t.earned ? "🏅" : "⭐"}</span> {t.how}
                  </div>
                </div>
              ))}
            </div>

            {/* What the title actually unlocks. The page previously implied a
                Nexus title was recognition only, while the Elite section above
                listed the same abilities as elite-exclusive — which undersold
                the titles and was simply wrong: see helpers/privileged.js. */}
            <h3 className="nx-sub">{tr("What a Nexus title unlocks")}</h3>
            <p className="nx-sub-lead">
              NS and NX open the same tools the Elite role does, for as long as the
              title is held:
            </p>
            <PerkList items={SUPPORTER_UNLOCKS} />

            <div className="nx-notes">
              <p>
                <b>{tr("NS and NX work the same way.")}</b> {tr("Both are supporter titles: you")}
                choose one, it is carried before your name across the whole platform,
                {tr("and NX simply sits above NS.")} <b>{tr("NC is different in kind")}</b> {tr("— it is")}
                awarded, never bought, so a coach who also supports us still carries
                NC, because it is the one that has to be earned.
              </p>
              <p>
                <b>{tr("♞ The Knight.")}</b> {tr("Members who support us at the entry level carry a")}
                knight beside their name instead of initials — the same recognition,
                without a lettered title.
              </p>
              <p>
                <b>{tr("What NC coaches get.")}</b> {tr("The title itself, which never expires,")}
                plus the full Chess Nexus coach plan, free.
              </p>
              <p>
                <b>{tr("Are you an active coach here?")}</b> {tr("NC is awarded, not sold — but you")}
                can put yourself forward. If you teach regularly on Chess Nexus, run
                your academy here, or introduce other academies and coaches to the
                {tr("platform, open")} <Link to="/chat">{tr("your chat with the Nexus team")}</Link>{" "}
                and apply for your Nexus Coach title. We reply in the same conversation.
              </p>
              <p>
                <b>{tr("👑 Founding Supporter.")}</b> {tr("The first supporters carry a permanent")}
                crown beside their name. Unlike the titles above, it never expires —
                it was promised as permanent and it stays that way.
              </p>
              <p>
                <b>{tr("How long a title lasts.")}</b> {tr("You choose 1, 3, 6 or 12 months at")}
                checkout. It is a one-time payment with no auto-renewal — when the
                period ends the title simply stops showing, and you can renew whenever
                you like.
              </p>
              <p>
                <b>{tr("Never an advantage at the board.")}</b> {tr("A title unlocks tools for")}
                running things — challenges, races, your repertoire — but no extra
                moves and no edge over the person you are playing. Every puzzle,
                race, study and tournament here stays free for everyone.
              </p>
            </div>

            <div className="mkt-cta-row">
              <Link to="/nexus-supporter" className="mkt-btn mkt-btn-primary">
                {tr("See who holds a title")}
              </Link>
              <Link to="/buy-coffee" className="mkt-btn">
                {tr("Become a supporter")}
              </Link>
            </div>
          </section>

          {/* ── Collaboration / become Elite ── */}
          <div className="mkt-callout">
            <span className="mkt-callout-icon">🤝</span>
            <div>
              <h2>{tr("Teach on Chess Nexus")}</h2>
              <p>
                If you coach, you can move your whole academy here today — roster,
                {tr("classes, homework, attendance and parent reports — free, with no card. Hosting")}
                tournaments or partnering with us instead? Get in touch.
              </p>
              <div className="mkt-cta-row">
                <Link to="/chess-coaching" className="mkt-btn mkt-btn-primary">
                  {tr("Start coaching free")}
                </Link>
                <Link to="/chess-coach-pricing" className="mkt-btn mkt-btn-ghost">
                  {tr("See coach plans")}
                </Link>
                <Link to="/contact" className="mkt-btn mkt-btn-ghost">
                  {tr("Contact us")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
````

---

## `src/pages/CoachHubPage.jsx`

````jsx
// pages/CoachHubPage.jsx
//
// /coach-hub — the public "Coach" destination in the sidebar.
//
// PUBLIC on purpose: visible to everyone, logged in or not. It is a page ABOUT
// coaching on Chess Nexus, NOT the coach's own dashboard (that is
// /coach/dashboard, reached from the coach-only shortcut in the sidebar footer).
//
// CLAIMING = ONBOARDING AS A COACH.
//
// The button does not file a request; it sends the visitor to
// /coach/onboarding. That is the only way to claim that makes sense: there is
// nothing to grant a Pro year TO until the person actually has a coach account,
// so a "your claim is in" confirmation on a visitor who never onboarded would be
// a dead end for them and an unusable lead for the admin.
//
// The prize itself is still granted BY HAND from Admin → Coaches → Grant plan
// (Pro, 12 months). There is no counter yet, so nothing stops a 51st claim —
// track the count yourself and pull the offer when it fills. If this ever needs
// to self-serve, a founding-coach counter + auto-grant on onboarding completion
// is where it would go.
import React, { useEffect, useState } from 'react';
import { COACH_FREE_PROMO } from '../utils/coachPromo';
import { Link } from 'react-router-dom';
import api from '../api';
import SEO from '../components/SEO';
import { FEATURES } from '../components/marketing/FeatureLinkGrid';
import { CoachCard } from './CoachesDirectoryPage';
import './CoachesDirectoryPage.css';
import { useAuth } from '../contexts/AuthContext';
import './CoachHubPage.css';
import { t as tr } from '../i18n/LanguageContext';

// The coach-facing marketing pages, in the order they are shown. Pulled FROM the
// FeatureLinkGrid registry rather than retyped, so an icon or title change there
// flows here automatically. Same list and order as the homepage row.
const COACH_DEEP_SLUGS = [
  '/founding-chess-coaches',
  '/chess-coaching',
  '/chess-academy-software',
  '/live-chess-classroom',
  '/chess-courses',
  '/chess-progress-reports',
  '/chess-coach-guide',
  '/chess-coach-referral',
  '/chess-coaching-questions',
];
const COACH_LINKS = COACH_DEEP_SLUGS
  .map(slug => FEATURES.find(f => f.slug === slug))
  .filter(Boolean);   // a renamed slug drops out rather than rendering a dead link

export default function CoachHubPage() {
  const { user } = useAuth();

  // Where "claim" goes depends on how far along the visitor already is:
  //   not logged in  -> make an account first
  //   logged in      -> the coach onboarding form
  //   already a coach-> their dashboard; there is nothing left to claim here
  // Spots left in the founding-coach offer. The number is set BY HAND in
  // Admin → Settings; see the note on AppSettings.foundingCoaches for why it is
  // not derived from the coach table.
  //
  // `null` while loading and on failure, which renders no counter at all — a
  // promo banner must never be the reason this page looks broken.
  const [spots, setSpots] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get('/api/public/founding-coaches')
      .then(r => { if (alive) setSpots(r.data); })
      .catch(() => { /* leave null — the offer simply shows no counter */ });
    return () => { alive = false; };
  }, []);
  // A few real coaches to show under the offer. The directory itself lives at
  // /coaches; this is a preview so a visitor sees actual people rather than
  // having to trust a link. Failure is silent — the section just does not
  // appear, because a marketing page must not break over it.
  const [coaches, setCoaches] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get('/api/public/coaches')
      .then(r => { if (alive) setCoaches((r.data?.coaches || []).slice(0, 6)); })
      .catch(() => { /* no coaches section */ });
    return () => { alive = false; };
  }, []);

  // OPT-IN, not opt-out. `spots` is null until /founding-coaches answers, and
  // `null?.enabled !== false` is TRUE — so the founding hero rendered during
  // every page load and then swapped to the plain one once the server said the
  // offer had closed. Visitors saw a "first 50 coaches" promo that no longer
  // exists, flashing on every reload.
  //
  // The offer is now shown only when the server EXPLICITLY says it is on, which
  // also makes it fail safe: a slow or failed request shows the plain hero
  // rather than advertising something that is over.
  // COACH FREE PROMO: the founding "Pro free for a year" offer is never shown
  // while every coach gets the full plan free (utils/coachPromo.js).
  const offerOpen = !COACH_FREE_PROMO && spots?.enabled === true;
  const pct = spots && spots.total ? Math.min(100, Math.round((spots.claimed / spots.total) * 100)) : 0;

  const isCoach = !!user?.isCoach;
  const claimTo = !user ? '/signup-request' : isCoach ? '/coach/dashboard' : '/coach/onboarding';
  // "Claim my spot" only makes sense while the founding offer is running —
  // there is no spot to claim once it has closed.
  const claimLabel = isCoach
    ? '🎓 Go to your coach dashboard'
    : (offerOpen ? '🏆 Claim my spot — start as a coach' : '🎓 Start coaching free');

  return (
    <div className="chub-page">
      {/* The title and description follow the offer too. Hardcoding the
          founding promo meant search results and the browser tab advertised
          "free for the first 50 coaches" long after the offer had closed — and
          the prerendered snapshot baked that wording into the served HTML,
          where no client-side check could correct it. */}
      <SEO
        title={offerOpen
          ? 'Coaching on Chess Nexus — free for the first 50 coaches'
          : 'Coaching on Chess Nexus — the complete coaching workspace'}
        description={offerOpen
          ? 'Run your whole coaching practice on Chess Nexus: a live classroom, courses, assignments, attendance and parent reports. The first 50 coaches get the Pro plan free for a year.'
          : 'Run your whole coaching practice on Chess Nexus: a live classroom, courses, assignments, attendance and parent reports. Free, with no card required.'}
        canonical="/coach-hub"
      />

      {/* ── THE OFFER ──────────────────────────────────────────────────
          When the admin switches it off (or the last spot goes), the whole gold
          treatment drops away rather than advertising an offer nobody can take.
          The page then reads as a plain "start coaching here" invitation. */}
      <section className={offerOpen ? 'chub-hero' : 'chub-hero chub-hero-plain'}>
        {offerOpen && (
          <span className="chub-badge">
            {tr("🏆 Founding coaches · first")} {spots?.total ?? 50} {tr("only")}
          </span>
        )}
        <h1 className="chub-title">
          {offerOpen
            ? <>{tr("Be one of the first")} <em>{spots?.total ?? 50} coaches</em> {tr("on Chess Nexus")}</>
            : <>{tr("Run your coaching on")} <em>{tr("Chess Nexus")}</em></>}
        </h1>
        <p className="chub-lead">
          {offerOpen
            ? <>We are opening Chess Nexus to its founding coaches. The first {spots?.total ?? 50} get
                {tr("the")} <strong>{tr("Pro plan free for a whole year")}</strong> {tr("— the complete")}
                {tr("coaching workspace, with nothing to pay and no card required.")}</>
            : <>The complete coaching workspace: a live classroom, courses,
                assignments, attendance and parent reports — {tr("free, with no card required.")}</>}
        </p>

        {/* The feature list belongs to the FOUNDING OFFER — it describes what the
            free Pro year gives. With the offer closed it was still listing Pro
            limits ("up to 70 students", "unlimited live classes") beside a "free
            account" message, which reads as a contradiction and made the card
            tall enough to push the coach directory below the fold. The closed
            state gets a single compact line instead. */}
        {offerOpen ? (
          <ul className="chub-gets">
            <li><span aria-hidden="true">👥</span> {tr("Up to")} <strong>{tr("70 students")}</strong></li>
            <li><span aria-hidden="true">🔴</span> <strong>{tr("Unlimited students")}</strong> {tr("in every live class")}</li>
            <li><span aria-hidden="true">⏱️</span> {tr("Classes up to 120 minutes, or with")} <strong>{tr("no time limit")}</strong></li>
            <li><span aria-hidden="true">📚</span> {tr("Courses, assignments, attendance, parent reports")}</li>
            <li><span aria-hidden="true">⭐</span> Unlimited Team Race &amp; Monthly Focus</li>
          </ul>
        ) : (
          <p className="chub-gets-line">
            {tr("Live classroom · courses · assignments · attendance · parent reports")}
          </p>
        )}

        {/* The counter. Only rendered once the number has actually loaded —
            "0 spots left" while fetching would kill the offer stone dead. */}
        {spots && offerOpen && (
          <div className="chub-spots">
            <div className="chub-spots-n">
              <strong>{spots.remaining}</strong> {tr("of")} {spots.total} {tr("spots left")}
            </div>
            <div className="chub-spots-bar" role="img"
                 aria-label={tr("{claimed} of {total} founding coach spots claimed", { claimed: spots.claimed, total: spots.total })}>
              <span style={{ width: `${pct}%` }} />
            </div>
            {spots.remaining <= 10 && spots.remaining > 0 && (
              <div className="chub-spots-warn">{tr("Almost gone —")} {spots.remaining} {tr("left")}</div>
            )}
          </div>
        )}

        {/* No price in the closed state. Leading with "$19/month" when the pitch
            is a free account buries the actual offer, and pricing already has its
            own page for anyone who wants it. */}
        {offerOpen && (
          <div className="chub-worth">{tr("Worth")} <strong>$228</strong> {tr("over the year · yours free")}</div>
        )}

        <Link to={claimTo} className="chub-cta">{claimLabel}</Link>
        {/* Full written terms of the offer, as a crawlable page — this hero
            carries the live counter but is thin on detail. */}
        {offerOpen && (
          <div className="chub-details">
            <Link to="/founding-chess-coaches">{tr("What the founding year includes →")}</Link>
          </div>
        )}
        {/* Fine print follows the offer state too: the founding-year wording
            ("first 50", "your first year costs nothing") is untrue once the offer
            has closed. */}
        {/* Fine print only while the founding offer is running. With the offer
            closed there is nothing left worth saying here — the sign-up detail
            ("takes a few minutes… we verify you") belongs on the onboarding
            page the button leads to, not on the hub, where it was one more line
            pushing the coach directory down. Rendered conditionally rather than
            left empty so the paragraph's margin goes too. */}
        {(offerOpen || isCoach) && (
          <p className="chub-fineprint">
            {isCoach
              ? (offerOpen
                  ? 'You are already set up as a coach. If you are one of the first 50, your Pro year is applied to your account — nothing else to do.'
                  : 'You are already set up as a coach — nothing else to do.')
              : 'Takes a few minutes: tell us about your coaching, and we verify you (usually within 12 hours). Already coaching elsewhere? Bring your students across — it is free.'}
          </p>
        )}
      </section>

      {/* ── COACHES ON CHESS NEXUS ───────────────────────────────────── */}
      {coaches.length > 0 && (
        <section className="chub-coaches">
          <div className="chub-coaches-head">
            <h2 className="chub-more-title">{tr("Coaches on Chess Nexus")}</h2>
            <Link to="/coaches" className="chub-browse">{tr("Browse all coaches →")}</Link>
          </div>
          <div className="cd-grid">
            {coaches.map(c => <CoachCard key={c.code} c={c} />)}
          </div>
        </section>
      )}

      {/* ── DEEP LINKS ───────────────────────────────────────────────── */}
      <section className="chub-more">
        <h2 className="chub-more-title">{tr("Want more detail on any of it?")}</h2>
        <div className="chub-links">
          {COACH_LINKS.map(f => (
            <Link key={f.slug} to={f.slug} className="chub-link">
              <span aria-hidden="true">{f.icon}</span>{f.title}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

````

---

## `src/components/marketing/AudienceSplit.jsx`

````jsx
import { Link } from "react-router-dom";
import "./marketing.css";
import { t as tr } from '../../i18n/LanguageContext';

/**
 * The two-product chooser: ONE COACH vs ACADEMY.
 *
 * Chess Nexus sells two different things and they were easy to confuse — the
 * coach pricing page never even mentioned academies, so a school with six
 * coaches landed on solo pricing and saw no path to the multi-coach product.
 * This block states the split up front on every relevant page.
 *
 * Props:
 *   current: "solo" | "academy" — the page this is rendered on. That card is
 *            marked "You are here" and is NOT a link (nothing to click through
 *            to); the other card links across.
 */
export default function AudienceSplit({ current }) {
  const soloBody = (
    <>
      <div className="mkt-aud-icon" aria-hidden="true">🎓</div>
      <span className="mkt-aud-badge">
        {current === "solo" ? "You are here" : "One coach"}
      </span>
      <h3>{tr("Individual coach")}</h3>
      <p className="mkt-aud-for">{tr("For one coach teaching their own students.")}</p>
      <ul>
        <li>{tr("Your own student roster, up to 150 students")}</li>
        <li>{tr("Courses, assignments, attendance, parent reports")}</li>
        {/* "on the live plans" is gone — the separate live plans no longer
            exist; the classroom is in every coach plan (see coachPlans.js). */}
        {/* COACH FREE PROMO (2026-11-26) — paid copy in frontend/backups/coach-paid-2026-11-26/ */}
        <li>{tr("Live classroom — unlimited students (+ you) in every class")}</li>
        <li>{tr("You pay for yourself")}</li>
      </ul>
      <div className="mkt-aud-price">
        {tr("Free")}
        <span>{tr("Every coaching tool included · no card needed")}</span>
      </div>
    </>
  );

  const academyBody = (
    <>
      <div className="mkt-aud-icon" aria-hidden="true">🏫</div>
      <span className="mkt-aud-badge">
        {current === "academy" ? "You are here" : "Multiple coaches"}
      </span>
      <h3>{tr("Academy or institute")}</h3>
      <p className="mkt-aud-for">{tr("For an organisation with several coaches.")}</p>
      {/* No academy-wide student total here any more: Institute has UNLIMITED
          coaches, so there is no finite "students across the academy" figure. */}
      <ul>
        {/* FREE ACADEMY PROMO (2026-11-26) — paid copy saved in frontend/backups/academy-paid-2026-11-26/ */}
        <li>{tr("Free for up to 10 coaches — unlimited coaches on the paid plan")}</li>
        <li>{tr("100 students for every coach, on every plan")}</li>
        <li>{tr("One dashboard over every coach, student and class")}</li>
        <li>{tr("Every coach covered by the academy")}</li>
      </ul>
      <div className="mkt-aud-price">
        {tr("Free for up to 10 coaches")}
        <span>{tr("Unlimited live classes on every plan")}</span>
      </div>
    </>
  );

  // The whole card used to BE the link, with nothing to say so — no button, no
  // affordance, just a block of text that happened to navigate when clicked.
  // A coach reading the two cards to compare them had no reason to think either
  // was interactive, so the pricing pages behind them went unvisited.
  //
  // The card is now plain, with an explicit "See pricing" button. The card the
  // visitor is already on shows no button — there is nowhere to go.
  return (
    <div className="mkt-audience">
      <div className="mkt-aud mkt-aud-solo">
        {soloBody}
        {current !== "solo" && (
          <Link to="/chess-coach-pricing" className="mkt-aud-btn">{tr("See pricing →")}</Link>
        )}
      </div>
      <div className="mkt-aud mkt-aud-academy">
        {academyBody}
        {current !== "academy" && (
          <Link to="/chess-academy-pricing" className="mkt-aud-btn">{tr("See pricing →")}</Link>
        )}
      </div>
    </div>
  );
}

````

---

## `src/components/marketing/FeatureLinkGrid.jsx`

````jsx
import { Link } from "react-router-dom";
import { t as tr } from '../../i18n/LanguageContext';

/**
 * Single source of truth for the public SEO feature pages.
 * Every feature page links to all the others (minus itself) via this grid,
 * which drives internal linking / crawl-depth for Google ranking.
 *
 * `slug`    -> the public marketing URL (keyword-rich, login-free)
 * `appPath` -> the real in-app route the page's CTA deep-links into
 */
export const FEATURES = [
  {
    slug: "/chess-puzzles",
    appPath: "/puzzles-hub",
    icon: "🧩",
    title: tr("Chess Puzzles"),
    blurb:
      "Daily puzzles from super-grandmaster games, the Monthly Focus challenge, TTT and Bingo. A free, fun way to train tactics.",
  },
  {
    slug: "/chess-tactics-race",
    appPath: "/arena-race",
    icon: "🏁",
    title: tr("Puzzle Race"),
    blurb:
      "Solve as many tactics as you can against the clock. Timed puzzle races by theme, with live leaderboards.",
  },
  {
    slug: "/play-chess-online",
    appPath: "/games",
    icon: "♟️",
    title: tr("Play Chess Online"),
    blurb:
      "Play live games against other members or challenge the Stockfish engine — all free, no ads.",
  },
  {
    slug: "/play-chess-with-friends",
    appPath: "/friend/new",
    icon: "🤝",
    title: tr("Play With Friends"),
    blurb:
      "Create a private room, share a link and play 2-player chess with a friend in real time — free, no ads.",
  },
  {
    slug: "/masters-chess-games",
    appPath: "/master-games",
    icon: "👑",
    title: tr("Masters Games"),
    blurb:
      "Play through famous grandmaster and World Champion games move by move, and guess the master's move — free.",
  },
  {
    slug: "/analyse-my-chess-game",
    appPath: "/game-analysis",
    icon: "🔬",
    title: tr("Analyse My Game"),
    blurb:
      "Get a move-by-move review with a CAPS accuracy score, blunder detection, piece heatmaps and session badges.",
  },
  {
    slug: "/improve-at-chess",
    appPath: "/dashboard",
    icon: "🧭",
    title: tr("Improve at Chess"),
    blurb:
      "Your Nexus Guide studies your own games, finds your weaknesses, replays your mistakes and drills the tactics you keep missing — free.",
  },
  {
    slug: "/chess-practice-streak",
    appPath: "/dashboard",
    icon: "🔥",
    title: tr("Practice Streak & Weekly Report"),
    blurb:
      "Practise five days running and unlock a report on every game you played — accuracy by phase, how you defend, the endgames you reached, and a study plan from your own mistakes.",
  },
  {
    slug: "/chess-coaching",
    appPath: "/coach/onboarding",
    icon: "🎓",
    title: tr("Chess Coaching Platform"),
    blurb:
      "A free toolkit for chess coaches and academies — student roster & batches, assignments, course builder, private class races and parent reports.",
  },
  {
    slug: "/free-chess-coaching-software",
    appPath: "/coach/onboarding",
    icon: "🆓",
    title: tr("Free Coach Plan"),
    blurb:
      "Every coaching tool, free — no card needed. Exactly what is included.",
  },
  // COACH FREE PROMO (2026-11-26): the founding-coaches card ("Pro plan free for
  // a full year") is hidden — every coach already gets the full plan free.
  // Restore from frontend/backups/coach-paid-2026-11-26/ when paid plans return.
  {
    slug: "/chess-academy-software",
    appPath: "/coach/onboarding",
    icon: "🏫",
    title: tr("Chess Academy Software"),
    blurb:
      "Run a multi-coach academy from one place — free for up to 10 coaches. Invite your coaches and oversee every coach, student and class while still coaching your own.",
  },
  {
    slug: "/live-chess-classroom",
    appPath: "/coach/onboarding",
    icon: "🎥",
    title: tr("Live Chess Classroom"),
    blurb:
      "Teach chess live without Zoom — HD video, screen share and one shared board every student sees, with attendance marked automatically.",
  },
  {
    slug: "/chess-endgame-training",
    appPath: "/study/endgames",
    icon: "♔",
    title: tr("Endgame Training"),
    blurb:
      "Endgames pulled from real master games, grouped by type — then play them out against Stockfish until you can actually convert them.",
  },
  {
    slug: "/chess-opening-repertoire",
    appPath: "/masters-chess-games",
    icon: "📖",
    title: tr("Opening Repertoire"),
    blurb:
      "Build your repertoire on the board, drill it with spaced repetition, and find the exact move where you left your prep in real games.",
  },
  {
    slug: "/chess-courses",
    appPath: "/coach/onboarding",
    icon: "📚",
    title: tr("Chess Course Builder"),
    blurb:
      "Build an ordered syllabus from your studies, built-in studies, videos, master games and endgames — enrolled to a whole batch.",
  },
  {
    slug: "/chess-progress-reports",
    appPath: "/coach/onboarding",
    icon: "📊",
    title: tr("Progress Reports"),
    blurb:
      "One shareable link per student — rating, puzzles, assignments, attendance and recent games. Parents need no account.",
  },
  {
    slug: "/chess-coach-guide",
    appPath: "/coach/onboarding",
    icon: "📖",
    title: tr("Complete Coach Guide"),
    blurb:
      "How everything works, step by step — onboarding, students, batches, assignments, courses, schedule, attendance, parent reports and the built-in live classroom.",
  },
  // COACH FREE PROMO (2026-11-26): coach referral card removed while nothing is sold —
  // restore from frontend/backups/coach-paid-2026-11-26/.
  {
    slug: "/chess-coaching-questions",
    appPath: "/coach/onboarding",
    icon: "❓",
    title: tr("Coaching Questions Answered"),
    blurb:
      "Straight answers for coaches — managing students, running online classes, organizing batches, homework, tracking progress and starting an academy.",
  },
  {
    slug: "/3d-chess-arena-tournament",
    appPath: "/3d-chess-arena-tournament",
    icon: "🏟️",
    title: tr("3D Chess Arena"),
    blurb:
      "Enter an immersive 3D world as an avatar — play real-time tournaments at the table and solve tactics in a 5-stage Puzzle Hall with live leaderboards and chat.",
  },
  {
    slug: "/chess-study",
    appPath: "/study",
    icon: "📚",
    title: tr("Chess Study"),
    blurb:
      "Structured lessons and tests — basic tactics, openings, endgames and positional play — chapter by chapter.",
  },
  {
    slug: "/chess-community",
    appPath: "/social",
    icon: "🤝",
    title: tr("Chess Community"),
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
          <div className="mkt-card-icon">{f.icon}</div>
          <h3>{f.title}</h3>
          <p>{f.blurb}</p>
          <span className="mkt-card-cta">{tr("Learn more →")}</span>
        </Link>
      ))}
    </div>
  );
}

````

---

## `src/components/marketing/FeaturePageLayout.jsx`

````jsx
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import SEO from "../SEO";
import FeatureLinkGrid from "./FeatureLinkGrid";
import "./marketing.css";
import { t as tr } from '../../i18n/LanguageContext';

/**
 * Shared shell for the public SEO feature/about pages.
 *
 * Props:
 *  - seo:   { title, description, keywords, canonical }  -> passed to <SEO/>
 *  - hero:  { icon, h1, sub, primary:{label,to}, secondary?:{label,to} }
 *  - jsonLd: object | object[]  -> JSON-LD structured data injected via Helmet
 *  - excludeSlug: string        -> current page's slug, omitted from "Explore more"
 *  - children: the page body (sections)
 */
export default function FeaturePageLayout({
  seo = {},
  hero = {},
  jsonLd,
  excludeSlug,
  children,
}) {
  const schemas = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];

  return (
    <div className="mkt-page">
      <SEO
        title={seo.title}
        description={seo.description}
        keywords={seo.keywords}
        canonical={seo.canonical}
      />
      {schemas.length > 0 && (
        <Helmet>
          {schemas.map((schema, i) => (
            <script key={i} type="application/ld+json">
              {JSON.stringify(schema)}
            </script>
          ))}
        </Helmet>
      )}

      <div className="mkt-inner">
        <header className="mkt-hero">
          {hero.icon && <div className="mkt-hero-icon">{hero.icon}</div>}
          <h1>{hero.h1}</h1>
          {hero.sub && <p className="mkt-hero-sub">{hero.sub}</p>}
          <div className="mkt-free-badge">{tr("✅ 100% Free · No Ads, ever")}</div>
          {/* COACH + ACADEMY FREE PROMO (2026-11-26/27): every feature page says
              coaching is free for all coaches, solo or academy. */}
          <p className="mkt-free-coaches">{tr("🎓 Free coaching software for every coach — individual coaches and academies.")}</p>

          {(hero.primary || hero.secondary) && (
            <div className="mkt-cta-row">
              {hero.primary &&
                (hero.primary.onClick ? (
                  <button
                    type="button"
                    onClick={hero.primary.onClick}
                    className="mkt-btn mkt-btn-primary"
                  >
                    {hero.primary.label}
                  </button>
                ) : (
                  <Link to={hero.primary.to} className="mkt-btn mkt-btn-primary">
                    {hero.primary.label}
                  </Link>
                ))}
              {hero.secondary &&
                (hero.secondary.onClick ? (
                  <button
                    type="button"
                    onClick={hero.secondary.onClick}
                    className="mkt-btn mkt-btn-ghost"
                  >
                    {hero.secondary.label}
                  </button>
                ) : (
                  <Link to={hero.secondary.to} className="mkt-btn mkt-btn-ghost">
                    {hero.secondary.label}
                  </Link>
                ))}
            </div>
          )}
        </header>

        {children}

        {/* Free for all coaches — on every feature page (see note in the hero). */}
        <section className="mkt-section mkt-free-coaches-box" aria-label={tr("Free for all coaches")}>
          <h2>{tr("Free for all coaches")}</h2>
          <div className="mkt-free-coaches-grid">
            <div>
              <strong>{tr("👤 Individual coaches")}</strong>
              <span>{tr("Every coaching tool free — up to 150 students, assignments, courses, attendance, parent reports and the live classroom.")}</span>
            </div>
            <div>
              <strong>{tr("🏫 Academies")}</strong>
              <span>{tr("Free for up to 10 coaches — every coach gets 100 students and the full live classroom, with one dashboard over all of them.")}</span>
            </div>
          </div>
          <div className="mkt-cta-row" style={{ justifyContent: "flex-start" }}>
            <Link to="/coach/onboarding" className="mkt-btn mkt-btn-primary">{tr("Start coaching free")}</Link>
            <Link to="/chess-academy-software" className="mkt-btn mkt-btn-ghost">{tr("Academies")}</Link>
          </div>
        </section>

        <section className="mkt-explore" aria-label={tr("Explore more features")}>
          <h2>{tr("Explore more of Chess Nexus")}</h2>
          <p className="mkt-section-lead">
            {tr("Every feature is free with no ads. Pick where you want to grow next.")}
          </p>
          <FeatureLinkGrid exclude={excludeSlug} />
        </section>
      </div>
    </div>
  );
}

````

---

## `src/pages/coach/CoachSubscription.jsx`

````jsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import './CoachDashboard.css';
import './CoachOnboarding.css';
import './CoachSubscription.css';
import { t as tr } from '../../i18n/LanguageContext';

function loadRazorpayScript() {
  return new Promise(resolve => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export default function CoachSubscription() {
  const navigate = useNavigate();

  const [plansById, setPlansById] = useState({});      // id → plan (for family rendering)
  const [families, setFamilies] = useState([]);        // [{ key, title, order }]
  const [activeFamily, setActiveFamily] = useState('noLive'); // which tab is showing
  const [currencies, setCurrencies] = useState([]);   // [{ code, symbol, label }]
  const [currency, setCurrency] = useState('INR');     // coach-selected checkout currency
  const [durations, setDurations] = useState([1, 3]); // offered month options
  const [months, setMonths] = useState(1);             // coach-selected duration (default 1)
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(null); // plan id while activating
  const [history, setHistory] = useState([]);
  const [wallet, setWallet] = useState(null);          // { homeCurrency, balances[], maxDiscountPct }
  const [referrals, setReferrals] = useState(null);    // { myCoachCode, total, pending, granted, earnedByCurrency, referrals[] }
  const [applyCredit, setApplyCredit] = useState(true); // use wallet credit at checkout
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [p, st, h, w] = await Promise.all([
        api.get('/api/coach/plans'),
        api.get('/api/coach/status'),
        api.get('/api/coach-subscription/history').catch(() => ({ data: { payments: [] } })),
        api.get('/api/coach-subscription/wallet').catch(() => ({ data: null }))
      ]);
      api.get('/api/coach-subscription/referrals')
        .then(r => setReferrals(r.data)).catch(() => setReferrals(null));
      const raw = p.data?.plans || {};
      const byId = Array.isArray(raw) ? Object.fromEntries(raw.map(pl => [pl.id, pl])) : raw;
      setPlansById(byId);
      // ONE family. There used to be two tables — "Without Live Classroom" and
      // "With Live Classroom" — which asked a coach to choose between features
      // before they had used either. Every paid plan now includes the classroom.
      setFamilies(p.data?.planFamilies || [
        { key: 'coach', title: tr('Plans'), order: p.data?.planOrder || ['free', 'pro', 'coach'] },
      ]);
      const curs = p.data?.currencies || [];
      setCurrencies(curs);
      // Default the dropdown to the server's default (INR) the first time.
      // Currency is fixed by the coach's country (from /status) — not chosen here.
      setCurrency(st.data?.billingCurrency || p.data?.defaultCurrency || 'USD');
      const durs = p.data?.durations || [1, 3];
      setDurations(durs);
      setMonths(prev => (durs.includes(prev) ? prev : (p.data?.defaultMonths || 3)));
      setStatus(st.data);
      setHistory(h.data?.payments || []);
      setWallet(w.data || null);
    } catch (e) {
      setErr(e.response?.data?.message || 'Failed to load plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line

  const subscribe = async (planId) => {
    if (activating) return; // guard against double-click / concurrent checkout
    setErr(''); setMsg('');
    setActivating(planId);
    try {
      const orderRes = await api.post('/api/coach-subscription/order', { plan: planId, currency, months, applyCredit });
      const data = orderRes.data;

      // Dev fallback: backend returns { devMode: true } when keys aren't configured
      if (data.devMode) {
        await api.post('/api/coach-subscription/dev-activate', { paymentRecordId: data.paymentRecordId });
        setMsg(tr("✅ {v0} activated (dev mode).", { v0: planId.toUpperCase() }));
        await loadAll();
        return;
      }

      const ok = await loadRazorpayScript();
      if (!ok) throw new Error('Could not load payment SDK. Check your connection.');

      const opts = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        order_id: data.orderId,
        name: 'Chess Coach',
        description: tr("{planId} plan · {months} month{v2}", { planId: planId, months: months, v2: months === 1 ? '' : 's' }),
        prefill: {
          name: status?.coachProfile?.coachName || '',
          email: status?.email || ''
        },
        theme: { color: '#06b6d4' },
        handler: async (response) => {
          try {
            await api.post('/api/coach-subscription/verify', {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              planId,
            });
            setMsg(tr("✅ Payment successful. Welcome to {v0}!", { v0: planId.toUpperCase() }));
            await loadAll();
          } catch (e) {
            setErr(e.response?.data?.message || 'Payment verification failed.');
          }
        },
        modal: {
          ondismiss: () => {
            // Coach closed checkout without paying — refund the reserved credit
            // so it isn't stuck on an unfinished order.
            if (data.creditApplied > 0 && data.paymentRecordId) {
              api.post('/api/coach-subscription/release', { paymentRecordId: data.paymentRecordId })
                .then(() => loadAll()).catch(() => {});
            }
            setActivating(null);
          }
        }
      };

      const rzp = new window.Razorpay(opts);
      rzp.open();
    } catch (e) {
      setErr(e.response?.data?.message || e.message || 'Could not start payment.');
    } finally {
      setActivating(null);
    }
  };

  // Voluntary downgrade to a lower plan (incl. Free). Server blocks it if the
  // coach's current roster won't fit the target cap.
  const downgrade = async (planId, planName, targetCap) => {
    if (activating) return;
    if (!window.confirm(tr("Switch to the {planName} plan (up to {targetCap} students)? You'll keep your students, but can't add past {v2}.", { planName: planName, targetCap: targetCap, v2: targetCap }))) return;
    setErr(''); setMsg('');
    setActivating(planId);
    try {
      const res = await api.post('/api/coach-subscription/downgrade', { plan: planId });
      setMsg(`✅ ${res.data?.message || `Switched to ${planName}.`}`);
      await loadAll();
    } catch (e) {
      // 409 with blocked=true → too many students for the target cap.
      setErr(e.response?.data?.message || 'Could not downgrade.');
    } finally {
      setActivating(null);
    }
  };

  const cancelPlan = async () => {
    if (!window.confirm(tr('Cancel your subscription? You will keep access until the end of the current period.'))) return;
    try {
      await api.post('/api/coach-subscription/cancel');
      setMsg(tr('Subscription cancelled. Access continues until period end.'));
      await loadAll();
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not cancel.');
    }
  };

  // Symbol for the selected currency (falls back to the code itself).
  const curMeta = currencies.find(c => c.code === currency);
  const curSymbol = curMeta?.symbol || currency + ' ';
  const fmt = (minor) => (minor / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  // Monthly price (minor units) for a plan in the selected currency. Uses the
  // per-currency table when present, else the INR base price.
  const monthlyMinor = (p) => (
    (p.monthlyPrices && p.monthlyPrices[currency] != null) ? p.monthlyPrices[currency] : p.monthlyPrice
  );
  // Total charge for the selected duration, formatted.
  const totalFor = (p) => fmt(monthlyMinor(p) * months);
  const perMonthFor = (p) => fmt(monthlyMinor(p));

  // Referral-wallet credit available in the currently selected currency.
  const walletBalanceMinor = (() => {
    const b = wallet?.balances?.find(x => x.currency === currency);
    return b ? b.amount : 0;
  })();
  const maxDiscountPct = wallet?.maxDiscountPct ?? 0.5;
  // Estimated discount for a plan at the current duration (capped), for preview.
  const previewDiscount = (p) => {
    if (!applyCredit || walletBalanceMinor <= 0) return 0;
    const gross = monthlyMinor(p) * months;
    return Math.min(walletBalanceMinor, Math.floor(gross * maxDiscountPct));
  };

  // Per-tier presentation: a ribbon badge + a one-line tagline of the offer.
  const TIER = {
    free:  { tagline: tr('Start free, forever'), badge: '' },
    pro:   { tagline: tr('Longer classes, bigger rooms'), badge: tr('⭐ Most popular') },
    coach: { tagline: tr('Everything, unlimited'), badge: tr('💎 Elite Coach') },
  };

  // Human "live class" summary for a plan's liveClass config (server sends
  // meetingsPerDay === -1 for Unlimited).
  const liveSummary = (p) => {
    const lc = p.liveClass || {};
    const per = lc.meetingsPerDay === -1 ? 'Unlimited' : `${lc.meetingsPerDay}/day`;
    const room = lc.maxStudents === -1 ? 'unlimited students' : tr("up to {maxStudents} students (+ coach)", { maxStudents: lc.maxStudents });
    const len = lc.unlimitedLength ? tr("up to {durationMin} min or unlimited", { durationMin: lc.durationMin }) : tr("up to {durationMin} min", { durationMin: lc.durationMin });
    return `${per} · ${len} · ${room}`;
  };

  if (loading) return <div className="coach-loading">{tr("Loading plans…")}</div>;

  const currentPlan = status?.coachSubscription?.plan;
  const access = status?.access || {};
  // 'trial' is the legacy id for what is now the free-forever plan.
  const isOnFreePlan = currentPlan === 'free' || currentPlan === 'trial';
  const periodEnd = status?.coachSubscription?.currentPeriodEnd;
  const periodEndDate = periodEnd ? new Date(periodEnd).toLocaleDateString() : '';
  const isElite = status?.isElite;
  // Admins get unlimited free coach access. Elite is handled separately (6-month
  // free window with manual renewal), so it is NOT treated as unlimited here.
  const isAdmin = access.reason === 'privileged' && !isElite;
  const isEliteFree = isElite || access.reason === 'elite_free' || currentPlan === 'elite_free';

  // Is plan `p` a downgrade from the coach's CURRENT active plan? Mirrors the
  // server's isDowngrade: smaller student cap, or same cap but cheaper. Only
  // meaningful when the coach is on an active PAID plan (not free/downgraded).
  const currentPlanObj = plansById[currentPlan];
  const onActivePaid = currentPlanObj && !isOnFreePlan && !access.downgraded && !isEliteFree && !isAdmin;
  const isDowngradeCard = (p) => {
    if (!onActivePaid || !currentPlanObj || p.id === currentPlan) return false;
    const curCap = currentPlanObj.maxStudents ?? 0;
    const curPrice = currentPlanObj.monthlyPrice ?? 0;
    const tgtCap = p.maxStudents ?? 0;
    const tgtPrice = p.monthlyPrice ?? 0;
    return tgtCap < curCap || (tgtCap === curCap && tgtPrice < curPrice);
  };
  // Roster size hint for the UI warning. The server does the AUTHORITATIVE count
  // at downgrade time; this is only to pre-warn the coach.
  const activeStudents = status?.coachProfile?.studentsCount ?? null;

  // Academy-sponsored coach — their plan is paid for by their academy. Hide the
  // buy UI; show a "provided by your academy" panel instead.
  const sponsoredByAcademy = !!status?.coachSubscription?.sponsoredByAcademy;
  if (sponsoredByAcademy) {
    const planName = plansById[currentPlan]?.name || String(currentPlan || '').toUpperCase();
    return (
      <div className="coach-dash">
        <div className="coach-dash-header">
          <div>
            <h1>{tr("💎 Coach Subscription")}</h1>
            <p className="coach-dash-sub">{tr("Your plan is provided by your academy.")}</p>
          </div>
          <button className="btn-ghost" onClick={() => navigate('/coach/dashboard')}>{tr("← Back to dashboard")}</button>
        </div>
        <div className="cs-current" style={{ background: 'linear-gradient(135deg,rgba(6,182,212,0.15),rgba(16,185,129,0.08))', border: '1px solid rgba(6,182,212,0.4)', borderRadius: 'var(--radius-lg)', padding: '24px 28px' }}>
          <div>
            <div className="cs-current-label" style={{ color: '#67e8f9' }}>{tr("🏛️ Academy-sponsored")}</div>
            <div className="cs-current-name" style={{ color: '#a5f3fc', fontSize: 22 }}>{planName} {tr("plan — provided by your academy")}</div>
            <div className="cs-current-meta" style={{ marginTop: 8, lineHeight: 1.6 }}>
              Your academy pays for your subscription. You don't need to buy a plan yourself.
              If anything looks off, ask your academy head.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Admins — unlimited free, hide purchase UI.
  if (isAdmin) {
    return (
      <div className="coach-dash">
        <div className="coach-dash-header">
          <div>
            <h1>{tr("💎 Coach Subscription")}</h1>
            <p className="coach-dash-sub">{tr("Your role includes everything.")}</p>
          </div>
          <button className="btn-ghost" onClick={() => navigate('/coach/dashboard')}>{tr("← Back to dashboard")}</button>
        </div>
        <div className="cs-current" style={{ background: 'linear-gradient(135deg,rgba(251,191,36,0.15),rgba(245,158,11,0.08))', border: '1px solid rgba(251,191,36,0.4)', borderRadius: 'var(--radius-lg)', padding: '24px 28px' }}>
          <div>
            <div className="cs-current-label" style={{ color: '#fbbf24' }}>{tr("✨ Admin")}</div>
            <div className="cs-current-name" style={{ color: '#fde68a', fontSize: 22 }}>{tr("Coach access included — free")}</div>
            <div className="cs-current-meta" style={{ marginTop: 6 }}>
              {tr("Your admin role includes full coach access (up to 100 students) at no extra cost.")}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // COACH FREE PROMO (backend config/coachPlans.js COACH_FREE_PROMO): the server
  // marks the coach plan `free`, and every coach already has it. One plan, shown
  // as just "Free" — owner's rule: never "free forever", no student cap for
  // free, no free time period. The paid view below is kept for when the paid
  // lineup returns (paid copy also in frontend/backups/coach-paid-2026-11-26/).
  const promoPlan = plansById.coach?.free ? plansById.coach : null;
  if (promoPlan) {
    return (
      <div className="coach-dash">
        <div className="coach-dash-header">
          <div>
            <h1>{tr("💎 Coach Plan")}</h1>
            <p className="coach-dash-sub">{tr("Every coaching tool, free.")}</p>
          </div>
          <button className="btn-ghost" onClick={() => navigate('/coach/dashboard')}>{tr("← Back to dashboard")}</button>
        </div>
        <div className="cs-current" style={{ background: 'linear-gradient(135deg,rgba(6,182,212,0.15),rgba(16,185,129,0.08))', border: '1px solid rgba(6,182,212,0.4)', borderRadius: 'var(--radius-lg)', padding: '24px 28px' }}>
          <div>
            <div className="cs-current-label" style={{ color: '#67e8f9' }}>{tr("Current plan")}</div>
            <div className="cs-current-name" style={{ color: '#a5f3fc', fontSize: 22 }}>{tr("Coach — Free")}</div>
            <div className="cs-current-meta" style={{ marginTop: 8, lineHeight: 1.6 }}>
              {tr("No card needed. Everything below is included.")}
            </div>
          </div>
        </div>
        <ul className="cs-plan-features" style={{ marginTop: 18 }}>
          <li>👥 {tr("Up to {n} students", { n: promoPlan.maxStudents })}</li>
          <li>🎥 {liveSummary(promoPlan)}</li>
          {(promoPlan.features || []).filter(f => !/^Up to \d+ students$/.test(f)).map(f => <li key={f}>✓ {f}</li>)}
        </ul>
      </div>
    );
  }

  // Elite members — coach access is included free with their membership.
  if (isEliteFree) {
    return (
      <div className="coach-dash">
        <div className="coach-dash-header">
          <div>
            <h1>{tr("💎 Coach Subscription")}</h1>
            <p className="coach-dash-sub">{tr("Elite Coach access — included free.")}</p>
          </div>
          <button className="btn-ghost" onClick={() => navigate('/coach/dashboard')}>{tr("← Back to dashboard")}</button>
        </div>
        <div className="cs-current" style={{ background: 'linear-gradient(135deg,rgba(251,191,36,0.15),rgba(245,158,11,0.08))', border: '1px solid rgba(251,191,36,0.4)', borderRadius: 'var(--radius-lg)', padding: '24px 28px' }}>
          <div>
            <div className="cs-current-label" style={{ color: '#fbbf24' }}>{tr("💎 Elite Member")}</div>
            <div className="cs-current-name" style={{ color: '#fde68a', fontSize: 22 }}>
              {tr("Coach access included — free")}
            </div>
            <div className="cs-current-meta" style={{ marginTop: 8, lineHeight: 1.6 }}>
              {tr("Coach access is included free with your Elite membership — up to 100 students, no expiry.")}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="coach-dash">
      <div className="coach-dash-header">
        <div>
          <h1>{tr("💎 Coach Plans")}</h1>
          <p className="coach-dash-sub">{tr("Free forever, or upgrade for more students and tools. Cancel anytime.")}</p>
        </div>
        <button className="btn-ghost" onClick={() => navigate('/coach/dashboard')}>{tr("← Back to dashboard")}</button>
      </div>

      {msg && <div className="cs-ok">{msg}</div>}
      {err && <div className="cs-err">{err}</div>}

      {access.reason === 'exit_trial' && (
        <div className="cs-current" style={{ background: 'linear-gradient(135deg,rgba(245,158,11,0.15),rgba(245,158,11,0.06))', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 'var(--radius-lg)', padding: '18px 24px', marginBottom: 16 }}>
          <div>
            <div className="cs-current-label" style={{ color: '#fbbf24' }}>{tr("⏳ Academy trial")}</div>
            <div className="cs-current-name" style={{ color: '#fde68a', fontSize: 20 }}>
              {tr("You left your academy —")} {access.daysRemaining} {tr("day")}{access.daysRemaining === 1 ? '' : 's'} {tr("left on your current plan")}
            </div>
            <div className="cs-current-meta" style={{ marginTop: 6, lineHeight: 1.6 }}>
              Pick a plan below to keep your access. When the trial ends you'll move to the Free plan
              (your students stay, but you can't add new ones past the free limit until you subscribe).
            </div>
          </div>
        </div>
      )}
      {currentPlan && (
        <div className="cs-current">
          <div>
            <div className="cs-current-label">{tr("Current plan")}</div>
            <div className="cs-current-name">{isOnFreePlan ? 'FREE' : currentPlan.toUpperCase()}</div>
            <div className="cs-current-meta">
              {access.downgraded ? (
                <>Your Coach plan ended{periodEndDate ? tr(" on {periodEndDate}", { periodEndDate: periodEndDate }) : ''} — you're on the Free plan now
                  {tr("(up to")} {access.maxStudents} {tr("students). Your existing students are unaffected.")}</>
              ) : isOnFreePlan ? (
                <>{tr("Free forever · up to")} {access.maxStudents} {tr("students · no card required")}</>
              ) : (
                <>{tr("Status:")} {status?.coachSubscription?.status} · {access.daysRemaining} {tr("day")}{access.daysRemaining === 1 ? '' : 's'} {tr("remaining")}</>
              )}
            </div>
          </div>
          {status?.coachSubscription?.status === 'active' && !isOnFreePlan && !access.downgraded && (
            <button className="btn-danger" onClick={cancelPlan}>{tr("Cancel subscription")}</button>
          )}
        </div>
      )}

      {/* Currency is fixed by the coach's country — shown, not chosen. */}
      <div className="cs-currency-row">
        <span className="cs-currency-hint">{tr("Prices shown in")} <strong>{currency}</strong> {tr("(based on your country).")}</span>
      </div>

      {walletBalanceMinor > 0 && (
        <div className="cs-credit-row">
          <label className="cs-credit-toggle">
            <input
              type="checkbox"
              checked={applyCredit}
              onChange={e => setApplyCredit(e.target.checked)}
            />
            <span>
              {tr("Apply referral credit — you have")}{' '}
              <strong>{curSymbol}{fmt(walletBalanceMinor)}</strong> {tr("in")} {currency}
            </span>
          </label>
          <span className="cs-currency-hint">
            {tr("Credit covers up to")} {Math.round(maxDiscountPct * 100)}{tr("% of a purchase.")}
          </span>
        </div>
      )}
      {wallet?.balances?.length > 0 && walletBalanceMinor === 0 && (
        <div className="cs-currency-hint" style={{ marginBottom: 8 }}>
          You have referral credit in {wallet.balances.filter(b => b.amount > 0).map(b => `${b.currency} ${fmt(b.amount)}`).join(', ')}.
          Switch "Pay in" to that currency to use it.
        </div>
      )}

      <div className="cs-duration-row">
        <label>{tr("Subscribe for")}</label>
        <div className="cs-duration-pills">
          {durations.map(m => (
            <button
              key={m}
              type="button"
              className={`cs-duration-pill ${months === m ? 'is-active' : ''}`}
              onClick={() => setMonths(m)}
            >
              {m} {tr("month")}{m === 1 ? '' : 's'}{m === 3 ? ' · save 10%' : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Two tabs: "Without Live Classroom" / "With Live Classroom" — 3 cards each. */}
      {families.length > 1 && (
        <div className="cs-tabs" role="tablist">
          {families.map(fam => (
            <button
              key={fam.key}
              role="tab"
              aria-selected={activeFamily === fam.key}
              className={`cs-tab ${activeFamily === fam.key ? 'is-active' : ''}`}
              onClick={() => setActiveFamily(fam.key)}
            >
              {fam.key === 'live' ? '🎥 ' : ''}{fam.title}
            </button>
          ))}
        </div>
      )}

      {families.filter(fam => families.length <= 1 || fam.key === activeFamily).map(fam => {
        const famPlans = (fam.order || [])
          .map(id => plansById[id])
          .filter(p => p && (p.id === 'free' || p.monthlyPrices));
        if (famPlans.length === 0) return null;
        return (
          <div key={fam.key} className="cs-family">
            <div className="cs-plans">
              {famPlans.map(p => {
                const isFreeCard = p.id === 'free';
                const isCurrent = isFreeCard
                  ? (isOnFreePlan || access.downgraded)
                  : (p.id === currentPlan && !access.downgraded);
                const tier = TIER[p.id] || {};
                // 'pro' is the plan most coaches should land on: unlimited
                // classroom at the lowest paid price. (Was live2, now deleted.)
                const highlight = p.id === 'pro';
                return (
                  <div key={p.id} className={`cs-plan ${isCurrent ? 'is-current' : ''} ${highlight ? 'is-featured' : ''}`}>
                    {tier.badge && <div className="cs-plan-badge">{tier.badge}</div>}
                    <div className="cs-plan-name">{p.name}</div>
                    {tier.tagline && <div className="cs-plan-tagline">{tier.tagline}</div>}
                    {isFreeCard ? (
                      <div className="cs-plan-price">
                        <span className="amount">{curSymbol}0</span>
                        <span className="cycle">{tr("forever")}</span>
                      </div>
                    ) : (
                      <>
                        <div className="cs-plan-price">
                          <span className="currency">{curSymbol}</span>
                          <span className="amount">{totalFor(p)}</span>
                          <span className="cycle">{tr("for")} {months} {tr("month")}{months === 1 ? '' : 's'}</span>
                        </div>
                        {months > 1 && (
                          <div className="cs-plan-permonth">{curSymbol}{perMonthFor(p)} {tr("/ month")}</div>
                        )}
                      </>
                    )}
                    <div className="cs-plan-students"><strong>{p.maxStudents.toLocaleString()}</strong> {tr("students")}</div>
                    {p.liveClass && (
                      <div className="cs-plan-live">🎥 {liveSummary(p)}</div>
                    )}
                    <ul className="cs-plan-features">
                      {(p.features || []).map(f => <li key={f}>✓ {f}</li>)}
                    </ul>
                    {(() => {
                      const canDowngrade = isDowngradeCard(p);
                      const tooMany = canDowngrade && activeStudents != null && activeStudents > (p.maxStudents ?? 0);
                      if (isFreeCard) {
                        // Free card: current plan, or a downgrade target for a paid coach.
                        if (isCurrent) return <button className="btn-ghost" disabled>{tr("Current plan")}</button>;
                        if (onActivePaid) {
                          return (
                            <>
                              <button
                                className="btn-ghost"
                                disabled={activating === p.id || tooMany}
                                onClick={() => downgrade(p.id, p.name, p.maxStudents)}
                              >
                                {activating === p.id ? 'Switching…' : `Downgrade to Free`}
                              </button>
                              {tooMany && (
                                <div className="cs-downgrade-warn">
                                  {tr("You have")} {activeStudents} {tr("students — remove")} {activeStudents - p.maxStudents} {tr("to fit")} {p.maxStudents}.
                                </div>
                              )}
                            </>
                          );
                        }
                        return <button className="btn-ghost" disabled>{tr("Included free")}</button>;
                      }
                      if (isCurrent) return <button className="btn-ghost" disabled>{tr("Current plan")}</button>;
                      if (canDowngrade) {
                        return (
                          <>
                            <button
                              className="btn-ghost"
                              disabled={activating === p.id || tooMany}
                              onClick={() => downgrade(p.id, p.name, p.maxStudents)}
                            >
                              {activating === p.id ? 'Switching…' : 'Downgrade'}
                            </button>
                            {tooMany && (
                              <div className="cs-downgrade-warn">
                                {tr("You have")} {activeStudents} {tr("students — remove")} {activeStudents - p.maxStudents} {tr("to fit")} {p.maxStudents}.
                              </div>
                            )}
                          </>
                        );
                      }
                      return (
                        <button
                          className="btn-primary"
                          disabled={activating === p.id}
                          onClick={() => subscribe(p.id)}
                        >
                          {activating === p.id ? 'Starting…' : access.downgraded ? 'Renew plan' : 'Upgrade'}
                        </button>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {referrals?.myCoachCode && (
        <div className="coach-section">
          <div className="coach-section-head"><h2>Refer coaches & earn credit</h2></div>
          <div className="cs-refer">
            <p className="cs-refer-lead">
              Invite another coach with your code. When they make their first paid
              {tr("subscription, you earn")} <strong>{Math.round((referrals.rewardPct ?? 0.25) * 100)}%</strong> {tr("of")}
              what they pay as wallet credit — spendable on your own plan.
            </p>

            <div className="cs-refer-code-row">
              <div className="cs-refer-code">
                <span className="cs-refer-code-label">{tr("Your code")}</span>
                <strong>{referrals.myCoachCode}</strong>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  const link = `${window.location.origin}/coach/onboarding?ref=${referrals.myCoachCode}`;
                  navigator.clipboard?.writeText(link).then(() => {
                    setCopied(true); setTimeout(() => setCopied(false), 2000);
                  });
                }}
              >
                {copied ? tr('✓ Link copied') : tr('Copy invite link')}
              </button>
            </div>

            <div className="cs-refer-stats">
              <div className="cs-refer-stat"><strong>{referrals.total}</strong><span>{tr("Referred")}</span></div>
              <div className="cs-refer-stat"><strong>{referrals.granted}</strong><span>{tr("Subscribed")}</span></div>
              <div className="cs-refer-stat"><strong>{referrals.pending}</strong><span>{tr("Pending")}</span></div>
              <div className="cs-refer-stat">
                <strong>
                  {Object.keys(referrals.earnedByCurrency || {}).length
                    ? Object.entries(referrals.earnedByCurrency).map(([c, a]) => `${c} ${fmt(a)}`).join(' · ')
                    : '—'}
                </strong>
                <span>{tr("Earned")}</span>
              </div>
            </div>

            {referrals.referrals?.length > 0 && (
              <div className="cs-refer-list">
                {referrals.referrals.map(r => (
                  <div key={r.id} className="cs-refer-list-row">
                    <span>{r.coach?.name || tr('A coach')}{r.coach?.academy ? ` · ${r.coach.academy}` : ''}</span>
                    <span className={`pill pill-${r.status === 'granted' ? 'completed' : 'pending'}`}>
                      {r.status === 'granted'
                        ? `+${r.rewardCurrency} ${fmt(r.rewardAmount)}`
                        : 'Awaiting first payment'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="coach-section">
          <div className="coach-section-head"><h2>{tr("Payment history")}</h2></div>
          <div className="cs-history">
            <div className="cs-history-row cs-history-head">
              <span>{tr("Date")}</span><span>{tr("Plan")}</span><span>{tr("Duration")}</span><span>{tr("Amount")}</span><span>{tr("Status")}</span>
            </div>
            {history.map(h => (
              <div key={h._id} className="cs-history-row">
                <span>{new Date(h.createdAt).toLocaleDateString()}</span>
                <span>{h.planId}</span>
                <span>{h.months ? tr("{months} mo", { months: h.months }) : h.billingCycle}</span>
                <span>{h.currency} {(h.amount / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                <span className={`pill pill-${h.status === 'paid' ? 'completed' : h.status === 'failed' ? 'overdue' : 'pending'}`}>
                  {h.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

````

---

## `src/pages/academy/AcademyBilling.jsx`

````jsx
// pages/academy/AcademyBilling.jsx — /academy/billing
// The academy buys ONE academy plan (Starter/Growth/Institute, ±live). The plan
// covers all its coaches. Shows plan cards, current plan, and checkout.
import React, { useEffect, useState } from 'react';
import api from '../../api';
import './AcademyDashboard.css';
import { t as tr } from '../../i18n/LanguageContext';
import ProtectionFeeCard from '../../components/ProtectionFeeCard';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}
const curSym = (c) => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' }[c] || c + ' ');
const fmt = (minor, c) => `${curSym(c)}${((minor || 0) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

// Per-coach live-class line. meetingsPerDay === -1 means Unlimited (wire form).
function liveLine(lc) {
  if (!lc) return 'Live classes included';
  const per = lc.meetingsPerDay === -1 ? 'Unlimited live classes' : tr("{meetingsPerDay} live class{v1}/day", { meetingsPerDay: lc.meetingsPerDay, v1: lc.meetingsPerDay === 1 ? '' : 'es' });
  const room = lc.maxStudents === -1 ? 'unlimited students' : tr("up to {maxStudents} students (+ coach)", { maxStudents: lc.maxStudents });
  const len = lc.unlimitedLength ? tr("up to {durationMin} min or unlimited", { durationMin: lc.durationMin }) : tr("up to {durationMin} min", { durationMin: lc.durationMin });
  return tr("{per} · {len} · {room} each", { per: per, len: len, room: room });
}

export default function AcademyBilling() {
  const [data, setData] = useState(null);
  const [currency, setCurrency] = useState('INR');
  const [months, setMonths] = useState(1);
  const [family, setFamily] = useState('noLive');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async (mo = months) => {
    try {
      const r = await api.get('/api/academy/billing', { params: { months: mo } });
      setData(r.data);
      if (r.data?.currency) setCurrency(r.data.currency); // server-resolved from head's country
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load billing.');
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const buy = async (planId) => {
    setErr(''); setMsg(''); setBusy(planId);
    try {
      const orderRes = await api.post('/api/academy/billing/order', { plan: planId, currency, months });
      const d = orderRes.data;
      if (d.devMode) {
        await api.post('/api/academy/billing/dev-activate', { paymentRecordId: d.paymentRecordId });
        setMsg(tr('✅ Academy plan activated (dev mode). All your coaches are now covered.'));
        await load();
        return;
      }
      const ok = await loadRazorpayScript();
      if (!ok) throw new Error('Could not load the payment SDK.');
      const rzp = new window.Razorpay({
        key: d.keyId, amount: d.amount, currency: d.currency, order_id: d.orderId,
        name: tr('Chess Academy'), description: tr("{academyPlan} · {months} month(s) · {coaches} coaches", { academyPlan: d.academyPlan, months: months, coaches: d.coaches }),
        theme: { color: 'var(--color-accent)' },
        handler: async (r) => {
          try {
            await api.post('/api/academy/billing/verify', {
              razorpay_order_id: r.razorpay_order_id,
              razorpay_payment_id: r.razorpay_payment_id,
              razorpay_signature: r.razorpay_signature,
              paymentRecordId: d.paymentRecordId,
            });
            setMsg(tr('✅ Payment successful — your academy plan is active and all coaches are covered.'));
            await load();
          } catch (e) { setErr(e.response?.data?.message || tr('Verification failed.')); }
        },
        modal: { ondismiss: () => setBusy('') },
      });
      rzp.open();
    } catch (e) {
      setErr(e.response?.data?.message || e.message || 'Could not start checkout.');
    } finally {
      setBusy('');
    }
  };

  if (!data) return <div className="acad-wrap"><div className="acad-empty">{tr("Loading billing…")}</div></div>;

  const fam = (data.families || []).find(f => f.key === family) || data.families?.[0];
  const shown = (fam?.order || []).map(id => ({ id, ...data.plans[id] })).filter(p => p.name);

  return (
    <div className="acad-wrap">
      <h1 style={{ color: 'var(--color-text)', marginBottom: 6 }}>{tr("💳 Academy billing")}</h1>
      {/* One-time protection fee — the head pays once for every coach. */}
      <ProtectionFeeCard showPaid />
      <p className="acad-muted" style={{ marginBottom: 18 }}>
        {tr("Your academy buys ONE plan that covers all your coaches. You currently have")}{' '}
        <strong>{data.coachCount}</strong> {tr("coach")}{data.coachCount === 1 ? '' : 'es'}.
        {data.currentPlan && <> {tr("Current plan:")} <strong style={{ color: 'var(--color-accent)' }}>{data.plans[data.currentPlan]?.name || data.currentPlan}</strong>.</>}
      </p>

      {!data.currentPlan && (
        <div className="acad-req" style={{ borderColor: 'var(--color-warning-a30)', background: 'var(--color-warning-a12)' }}>
          <div style={{ fontSize: 14, color: 'var(--color-warning)', fontWeight: 600 }}>
            {tr("🔒 Buy a plan to unlock your academy — add coaches, share your join link, and see your dashboard. Your academy pays for its coaches.")}
          </div>
        </div>
      )}
      {msg && <div className="acad-msg">{msg}</div>}
      {err && <div className="acad-error">⚠️ {err}</div>}

      <div className="acad-billing-controls">
        <span className="acad-muted">{tr("Prices in")} <strong>{currency}</strong> {tr("(based on your country)")}</span>
        <label>{tr("Duration")}
          <select value={months} onChange={e => { const m = Number(e.target.value); setMonths(m); load(m); }}>
            {[1, 3].map(m => <option key={m} value={m}>{m} month{m === 1 ? '' : 's'}{m === 3 ? ' (save 10%)' : ''}</option>)}
          </select>
        </label>
        <div className="acad-fam-tabs">
          {(data.families || []).map(f => (
            <button key={f.key} className={family === f.key ? 'is-active' : ''} onClick={() => setFamily(f.key)}>
              {f.key === 'live' ? '🎥 ' : ''}{f.title}
            </button>
          ))}
        </div>
      </div>

      <div className="acad-plan-grid">
        {shown.map(p => {
          const isCurrent = p.id === data.currentPlan;
          const tooManyCoaches = !p.fitsCoachCount;
          // -1 means UNLIMITED. The server sends it because JSON cannot carry
          // Infinity; rendering it raw showed "Covers up to -1 coaches" and a
          // total of "-100 students".
          const unlimitedCoaches = p.maxCoaches === -1;
          return (
            <div key={p.id} className={`acad-plan-card ${isCurrent ? 'is-current' : ''}`}>
              <div className="acad-plan-name">{p.name}</div>
              <div className="acad-plan-price">
                {p.free ? tr("Free") : <>{fmt(p.price, currency)}<span> / {months}{tr("mo")}</span></>}
              </div>

              {/* Academy-level: how many coaches this ONE price covers */}
              <div className="acad-plan-coaches">
                {unlimitedCoaches
                  ? <>{tr("Covers")} <strong>{tr("unlimited coaches")}</strong> {tr("· one price")}</>
                  : <>{tr("Covers up to")} <strong>{p.maxCoaches} coaches</strong> {tr("· one price")}</>}
              </div>

              {/* Per-coach entitlements — the differentiator: EVERY coach gets the full thing */}
              <div className="acad-plan-percoach">
                <div className="acad-plan-percoach-head">{tr("✨ Every coach gets:")}</div>
                <ul className="acad-plan-feats">
                  <li>{tr("👥 Up to")} <strong>{p.studentsPerCoach} {tr("students")}</strong> {tr("— each")}</li>
                  <li>🎥 {liveLine(p.liveClass)}</li>
                  {(p.features || []).map(f => <li key={f}>✓ {f}</li>)}
                </ul>
              </div>
              <div className="acad-plan-total">
                {unlimitedCoaches
                  ? <>= unlimited coaches × {p.studentsPerCoach} students = <strong>{tr("no cap")}</strong> {tr("on your academy")}</>
                  : <>= {p.maxCoaches} coaches × {p.studentsPerCoach} students = up to{' '}
                      <strong>{(p.maxCoaches * p.studentsPerCoach).toLocaleString()} {tr("students")}</strong> {tr("across your academy")}</>}
              </div>

              {isCurrent ? (
                <button className="btn-ghost" disabled>{tr("Current plan")}</button>
              ) : p.free ? (
                // Free is never bought — the server switches it on by itself for
                // academies with up to 10 coaches and no paid plan.
                <button className="btn-ghost" disabled>
                  {tooManyCoaches ? tr("Max {maxCoaches} coaches", { maxCoaches: p.maxCoaches }) : tr("Free — no card needed")}
                </button>
              ) : (
                <button
                  className="btn-primary"
                  disabled={busy === p.id || tooManyCoaches}
                  onClick={() => buy(p.id)}
                >
                  {busy === p.id ? 'Processing…' : tooManyCoaches ? tr("Max {maxCoaches} coaches", { maxCoaches: p.maxCoaches }) : tr("Buy {name}", { name: p.name })}
                  {/* tooManyCoaches can never be true on the unlimited plan, so
                      the -1 label above is unreachable there. */}
                </button>
              )}
              {tooManyCoaches && <div className="acad-plan-warn">You have {data.coachCount} coaches — this plan allows {p.maxCoaches}.</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

````

