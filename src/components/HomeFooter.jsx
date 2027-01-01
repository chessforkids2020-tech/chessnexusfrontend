import React from "react";
import { Link } from "react-router-dom";
import "./HomeFooter.css";
import { t as tr } from '../i18n/LanguageContext';

// components/HomeFooter.jsx
//
// The big marketing footer, rendered ONLY on the homepage ("/"). Every other
// page keeps the compact <Footer />, which is deliberately small because it sits
// under the app itself.
//
// Why a separate component rather than a prop on Footer: the two have different
// jobs. The compact footer is chrome under a working page — it should take as
// little attention as possible. This one is the last section of a landing page:
// it restates what the product is, gives a route into every part of the site,
// and ends on a call to action.
//
// Link targets: the player columns (Training, Play) open the app pages, because
// players click them to USE a feature. The coach and site columns link the
// PRERENDERED feature pages (see frontend/prerender.js), which coaches read to
// learn what the platform does; those pages are also listed in sitemap.xml and
// on /features, so search engines still find them.
//
// The stylesheet lives in HomeFooter.css rather than an inline <style>. The
// compact Footer inlines ~4.8k chars of CSS and has to strip it during prerender
// because crawlers count style text as page text; keeping this one in a real
// stylesheet avoids that problem entirely.
export default function HomeFooter() {
  // At least 2027 (shown from New Year's Eve 2026); follows the clock after that.
  const year = Math.max(2027, new Date().getFullYear());

  return (
    <footer className="home-footer" aria-labelledby="home-footer-heading">
      <h2 id="home-footer-heading" className="hf-sr-only">
        {tr("Chess Nexus — site navigation")}
      </h2>

      <div className="hf-inner">
        {/* ── Brand + call to action ── */}
        <div className="hf-brand">
          <div className="hf-brand-top">
            <img src="/logo.png" alt="" className="hf-logo" width="40" height="40" />
            <span className="hf-wordmark">{tr("CHESS NEXUS")}</span>
          </div>

          <p className="hf-tagline">
            A coach-led chess academy for kids and beginners — puzzles, races,
            live classes and progress reports, run by real coaches.
          </p>

          <div className="hf-cta-row">
            <Link to="/signup-request" className="hf-cta">{tr("Start free")}</Link>
            <Link to="/chess-coaching" className="hf-cta hf-cta-ghost">{tr("For coaches")}</Link>
          </div>

          <div className="hf-social" aria-label={tr("Chess Nexus on social media")}>
            <a
              href="https://www.instagram.com/chessnexus.in_official/"
              target="_blank"
              rel="noopener noreferrer me"
              aria-label={tr("Chess Nexus on Instagram")}
              title={tr("Instagram")}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
              </svg>
            </a>
          </div>
        </div>

        {/* ── Link columns ──
            <nav> per column so a screen reader announces each group's purpose
            instead of reading one undifferentiated list of links. Only the important
            links stay here; the rest are reachable from /features and sitemap.xml. */}
        {/* Training + Play open the app itself, not the SEO feature pages:
            a player clicking "Chess puzzles" wants to solve puzzles, not read
            about them. The feature pages stay crawlable through sitemap.xml
            and /features (linked in the last column). */}
        <nav className="hf-col" aria-label={tr("Training")}>
          <h3 className="hf-col-head">{tr("Training")}</h3>
          <Link to="/puzzles-hub">{tr("Chess puzzles")}</Link>
          <Link to="/arena">{tr("Tactics races")}</Link>
          <Link to="/study">{tr("Study")}</Link>
          <Link to="/game-analysis">{tr("Analyse a game")}</Link>
        </nav>

        <nav className="hf-col" aria-label={tr("Play")}>
          <h3 className="hf-col-head">{tr("Play")}</h3>
          <Link to="/games">{tr("Play online")}</Link>
          {/* ?friend=1 makes the Games page open "Play with a Friend" at once. */}
          <Link to="/games?friend=1">{tr("Play friends")}</Link>
          <Link to="/master-games">{tr("Master games")}</Link>
        </nav>

        {/* "For coaches" and "Chess Nexus" deliberately keep the feature
            pages: a coach needs to read what the platform offers. */}

        <nav className="hf-col" aria-label={tr("For coaches")}>
          <h3 className="hf-col-head">{tr("For coaches")}</h3>
          <Link to="/chess-coaching">{tr("Coaching platform")}</Link>
          <Link to="/live-chess-classroom">{tr("Live classroom")}</Link>
          <Link to="/chess-coach-pricing">{tr("Pricing")}</Link>
        </nav>

        <nav className="hf-col" aria-label={tr("Chess Nexus")}>
          <h3 className="hf-col-head">{tr("Chess Nexus")}</h3>
          <Link to="/features">{tr("Features")}</Link>
          <Link to="/coaches">{tr("Find a coach")}</Link>
          <Link to="/chess-community">{tr("Community")}</Link>
          <Link to="/contact">{tr("Contact us")}</Link>
        </nav>
      </div>

      {/* ── Legal strip ── */}
      <div className="hf-bottom">
        <p className="hf-copy">© {year} {tr("Chess Nexus")}</p>
        <nav className="hf-legal" aria-label={tr("Legal")}>
          <Link to="/privacy-policy">{tr("Privacy")}</Link>
          <Link to="/terms">{tr("Terms")}</Link>
          <Link to="/refund-policy">{tr("Refund")}</Link>
          <Link to="/report">{tr("Report a problem")}</Link>
        </nav>
        <p className="hf-made">{tr("Made in India 🇮🇳")}</p>
      </div>
    </footer>
  );
}
