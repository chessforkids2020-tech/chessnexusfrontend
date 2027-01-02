import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import SEO from "../SEO";
import FeatureLinkGrid from "./FeatureLinkGrid";
import "./marketing.css";
import { t as tr } from '../../i18n/LanguageContext';

/**
 * Shared shell for the public SEO feature/about pages.
 *
 * Modern theme: styled by marketing.css (mkt-*), which takes its colours and
 * heading font from the active app theme.
 *
 * Props:
 *  - seo:   { title, description, keywords, canonical }  -> passed to <SEO/>
 *  - hero:  { icon, h1, sub, coachTagline?, primary:{label,to}, secondary?:{label,to} }
 *           coachTagline: true -> highlighted "Your Chess Academy. Your Rules. ₹0" line
 *  - jsonLd: object | object[]  -> JSON-LD structured data injected via Helmet
 *  - excludeSlug: string        -> current page's slug, omitted from "Explore more"
 *  - children: the page body (sections)
 */
// Player feature pages are for Google: a visitor landing on one from outside is
// sent to the real app page by the script in index.html, before the app starts.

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
          {/* Coach / academy pages: the platform is free for coaches right now. */}
          {hero.coachTagline && (
            <p className="mkt-coach-tagline">
              <span>{tr("Your Chess Academy.")}</span>{" "}
              <span className="mkt-coach-tagline-nowrap">
                {tr("Your Rules.")}<span className="mkt-coach-tagline-zero">₹0</span>
              </span>
            </p>
          )}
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
          <div className="mkt-cta-row">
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
