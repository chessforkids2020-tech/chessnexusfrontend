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
import { useAuth } from '../contexts/AuthContext';
import '../css/coach-hub.css';
import CoachFeatureStage from '../components/coach/CoachFeatureStage';
import { t as tr } from '../i18n/LanguageContext';

// The coach-facing marketing pages, in the order they are shown. Pulled FROM the
// FeatureLinkGrid registry rather than retyped, so an icon or title change there
// flows here automatically. Same list and order as the homepage row.
const COACH_DEEP_SLUGS = [
  '/founding-chess-coaches',
  '/chess-coaching',
  '/chess-academy-software',
  '/live-chess-classroom',
  '/chess-coach-guide',
  '/chess-coach-referral',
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

  const isCoach = !!user?.isCoach;
  const claimTo = !user ? '/signup-request' : isCoach ? '/coach/dashboard' : '/coach/onboarding';
  // "Claim my spot" only makes sense while the founding offer is running —
  // there is no spot to claim once it has closed.
  const claimLabel = isCoach
    ? '🎓 Go to your coach dashboard'
    : (offerOpen ? '🏆 Claim my spot — start as a coach' : COACH_FREE_PROMO ? tr("🎓 Start coaching — it's free") : '🎓 Start coaching free');

  return (
    <div className="ui-theme ui-page chub-page" data-offer={offerOpen ? 'open' : 'closed'}>
      {/* The title and description follow the offer too. Hardcoding the
          founding promo meant search results and the browser tab advertised
          "free for the first 50 coaches" long after the offer had closed — and
          the prerendered snapshot baked that wording into the served HTML,
          where no client-side check could correct it. */}
      <SEO
        title={offerOpen
          ? 'Coaching on Chess Nexus — free for the first 50 coaches'
          : COACH_FREE_PROMO
            ? 'Coaching on Chess Nexus — free for coaches and academies'
            : 'Coaching on Chess Nexus — the complete coaching workspace'}
        description={offerOpen
          ? 'Run your whole coaching practice on Chess Nexus: a live classroom, courses, assignments, attendance and parent reports. The first 50 coaches get the Pro plan free for a year.'
          : COACH_FREE_PROMO
            ? 'Run your coaching or academy on Chess Nexus for free: a live classroom, courses, assignments, schedules, attendance and parent reports. No card required.'
            : 'Run your whole coaching practice on Chess Nexus: a live classroom, courses, assignments, attendance and parent reports. Free, with no card required.'}
        canonical="/coach-hub"
      />

      <div className="ui-container chub-stack">
        {/* ── THE OFFER ────────────────────────────────────────────────
            When the admin switches it off (or the last spot goes), the gold
            (warning-tone) treatment drops away rather than advertising an
            offer nobody can take; the card then reads as a plain "start
            coaching here" invitation in the theme's accent. One inner child:
            Tactical paints every direct child of a .ui-card. */}
        <section className="ui-card chub-hero">
          <div className="chub-hero-in">
            <div className="chub-pitch">
              {offerOpen ? (
                <span className="ui-badge ui-badge-warning chub-badge">
                  {tr("🏆 Founding coaches · first")} {spots?.total ?? 50} {tr("only")}
                </span>
              ) : (
                <p className="ui-eyebrow">{COACH_FREE_PROMO ? tr("🎓 For chess coaches & academies") : tr("🎓 For chess coaches")}</p>
              )}
              <h1 className="ui-page-title chub-title">
                {offerOpen
                  ? <>{tr("Be one of the first")} <em>{spots?.total ?? 50} coaches</em> {tr("on Chess Nexus")}</>
                  : COACH_FREE_PROMO
                    // Free promo wording rules (utils/coachPromo.js): just
                    // "free" — never "free forever", no student cap, no period.
                    ? <>{tr("Run your coaching on Chess Nexus —")} <em>{tr("free")}</em></>
                    : <>{tr("Run your coaching on")} <em>{tr("Chess Nexus")}</em></>}
              </h1>
              {/* With the free promo the 3D showcase already names every
                  feature, so the pitch is just the title and the ticks. */}
              {(offerOpen || !COACH_FREE_PROMO) && (
              <p className="ui-page-subtitle chub-lead">
                {offerOpen
                  ? <>We are opening Chess Nexus to its founding coaches. The first {spots?.total ?? 50} get
                      {' '}{tr("the")} <strong>{tr("Pro plan free for a whole year")}</strong> {tr("— the complete")}
                      {' '}{tr("coaching workspace, with nothing to pay and no card required.")}</>
                  : <>The complete coaching workspace: a live classroom, courses,
                      assignments, attendance and parent reports — {tr("free, with no card required.")}</>}
              </p>
              )}

              {/* What "free" covers, as quick ticks. */}
              {!offerOpen && COACH_FREE_PROMO && (
                <ul className="chub-free" aria-label={tr("What is free")}>
                  <li>{tr("✓ All coach features")}</li>
                  <li>{tr("✓ Academies included")}</li>
                  <li>{tr("✓ No card required")}</li>
                </ul>
              )}

              <div className="chub-actions">
                <Link to={claimTo} className="ui-btn ui-btn-primary ui-btn-lg chub-cta">{claimLabel}</Link>
                {/* Full written terms of the offer, as a crawlable page. */}
                {offerOpen && (
                  <Link to="/founding-chess-coaches" className="ui-link chub-details">
                    {tr("What the founding year includes →")}
                  </Link>
                )}
              </div>

              {/* Fine print only while the offer runs, or for a coach. With the
                  offer closed the sign-up detail belongs on the onboarding page
                  the button leads to. */}
              {(offerOpen || isCoach || COACH_FREE_PROMO) && (
                <p className="ui-hint chub-fineprint">
                  {isCoach
                    ? (offerOpen
                        ? 'You are already set up as a coach. If you are one of the first 50, your Pro year is applied to your account — nothing else to do.'
                        : COACH_FREE_PROMO
                          ? tr("You're all set as a coach — everything is unlocked.")
                          : 'You are already set up as a coach — nothing else to do.')
                    : COACH_FREE_PROMO
                      ? tr("Set-up takes a few minutes. We verify coaches within 12 hours.")
                      : 'Takes a few minutes: tell us about your coaching, and we verify you (usually within 12 hours). Already coaching elsewhere? Bring your students across — it is free.'}
                </p>
              )}
            </div>

            {/* Right column: what the founding Pro year gives (offer open), or
                the workspace as a 3D showcase (offer closed). */}
            {offerOpen ? (
              <div className="chub-side">
                {/* The counter. Only rendered once the number has loaded —
                    "0 spots left" while fetching would kill the offer dead.
                    A <progress> element, so the fill needs no inline width. */}
                {spots && (
                  <div className="chub-spots">
                    <div className="chub-spots-n">
                      <strong>{spots.remaining}</strong> {tr("of")} {spots.total} {tr("spots left")}
                    </div>
                    <progress className="chub-spots-bar" value={spots.claimed} max={spots.total || 1}
                      aria-label={tr("{claimed} of {total} founding coach spots claimed", { claimed: spots.claimed, total: spots.total })} />
                    {spots.remaining <= 10 && spots.remaining > 0 && (
                      <div className="chub-spots-warn">{tr("Almost gone —")} {spots.remaining} {tr("left")}</div>
                    )}
                  </div>
                )}
                <ul className="chub-gets">
                  <li><span aria-hidden="true">👥</span><span>{tr("Up to")} <strong>{tr("70 students")}</strong></span></li>
                  <li><span aria-hidden="true">🔴</span><span><strong>{tr("Unlimited students")}</strong> {tr("in every live class")}</span></li>
                  <li><span aria-hidden="true">⏱️</span><span>{tr("Classes up to 120 minutes, or with")} <strong>{tr("no time limit")}</strong></span></li>
                  <li><span aria-hidden="true">📚</span><span>{tr("Courses, assignments, attendance, parent reports")}</span></li>
                  <li><span aria-hidden="true">⭐</span><span>Unlimited Team Race &amp; Monthly Focus</span></li>
                </ul>
                <div className="chub-worth">{tr("Worth")} <strong>$228</strong> {tr("over the year · yours free")}</div>
              </div>
            ) : (
              <CoachFeatureStage />
            )}
          </div>
        </section>

        {/* ── COACHES ON CHESS NEXUS ─────────────────────────────────── */}
        {coaches.length > 0 && (
          <section className="chub-section">
            <div className="chub-section-head">
              <h2 className="ui-section-title chub-section-title">{tr("Coaches on Chess Nexus")}</h2>
              <Link to="/coaches" className="ui-btn ui-btn-secondary ui-btn-sm">{tr("Browse all coaches →")}</Link>
            </div>
            <div className="cd-grid">
              {coaches.map(c => <CoachCard key={c.code} c={c} />)}
            </div>
          </section>
        )}

        {/* ── DEEP LINKS ─────────────────────────────────────────────── */}
        <section className="chub-section">
          <h2 className="ui-section-title chub-section-title">{tr("Want more detail on any of it?")}</h2>
          <div className="chub-links">
            {COACH_LINKS.map(f => (
              <Link key={f.slug} to={f.slug} className="ui-card ui-card-interactive chub-link">
                <span className="chub-link-in">
                  <span className="chub-link-icon" aria-hidden="true">{f.icon}</span>
                  <span className="chub-link-label">{tr(f.title)}</span>
                  <span className="chub-link-arrow" aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
