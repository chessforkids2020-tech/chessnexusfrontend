import { Link } from "react-router-dom";
import "../../css/about-feature-cta.css";

/**
 * Subtle "learn more" text link shown at the very bottom of an in-app hub page.
 * Deliberately low-key — small muted text with a tiny arrow, NOT a button — so it
 * adds an internal link for SEO without drawing the user's eye or cluttering the page.
 * Styles: css/about-feature-cta.css.
 *
 * Props:
 *  - links: array of { label, to } -> rendered as small inline text links
 */
export default function AboutFeatureCTA({ links = [] }) {
  return (
    <div className="afc">
      {links.map((l, i) => (
        <span key={l.to}>
          {i > 0 && <span className="afc-sep" aria-hidden="true">·</span>}
          <Link to={l.to} className="afc-link">
            {l.label} ›
          </Link>
        </span>
      ))}
    </div>
  );
}
