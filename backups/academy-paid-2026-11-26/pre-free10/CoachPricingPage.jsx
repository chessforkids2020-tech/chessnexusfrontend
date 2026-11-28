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
          If several coaches teach under one name, an academy plan pays for all of them on
          one bill and adds a dashboard over all of them.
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
              unlimited live classroom on a single bill, with one dashboard over every coach
              and student. The head of the academy still keeps their own students and teaches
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
