// LegalPage — shared layout for Terms, Privacy Policy and Refund Policy.
//
// The page passes its own <section><h2>…</h2>…</section> blocks as children;
// this component supplies the themed header, the "On this page" contents and
// the reading typography (css/legal.css). The legal WORDING lives only in the
// pages and is never touched here.
//
// Contents are built from the rendered <h2>s after mount: each gets a stable
// id from its text ("3. Coach subscriptions" → #coach-subscriptions), so
// sections can be linked to directly, and the list can never drift out of
// step with the document.
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getLanguage, t as tr } from '../i18n/LanguageContext';
import '../css/legal.css';

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/^\s*\d+(\.\d+)*\.?\s*/, '')      // drop the "3." numbering
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function LegalPage({ title, intro, effectiveDate, children }) {
  const docRef = useRef(null);
  const [toc, setToc] = useState([]);

  useEffect(() => {
    const doc = docRef.current;
    if (!doc) return;
    const used = new Set();
    const items = [...doc.querySelectorAll('h2')].map((h) => {
      let id = slugify(h.textContent) || 'section';
      while (used.has(id)) id += '-2';
      used.add(id);
      h.id = id;
      return { id, label: h.textContent };
    });
    setToc(items);
    // Arriving with #section in the URL: the ids did not exist when the
    // browser tried to scroll, so do it now.
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, []);

  const tocList = (
    <ol className="legal-toc-list">
      {toc.map((item) => (
        <li key={item.id}>
          <a href={`#${item.id}`} className="legal-toc-link">{item.label}</a>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="ui-theme ui-page">
      <div className="ui-container legal-container">
        <header className="ui-page-header legal-header">
          <p className="ui-eyebrow">{tr('Legal')}</p>
          <h1 className="ui-page-title">{title}</h1>
          <p className="ui-page-subtitle">{intro}</p>
          <p className="ui-caption legal-date">
            {/* Kept in English like the rest of the document. */}
            Effective date: <time>{effectiveDate}</time>
          </p>
          {/* Legal text is kept in English on purpose: a machine translation of a
              legal document could change its meaning. Spanish readers are told so. */}
          {getLanguage() === 'es' && (
            <p className="ui-alert ui-alert-warning legal-lang" lang="es">
              Este documento legal solo está disponible en inglés.
            </p>
          )}
        </header>

        <div className="legal-layout">
          {toc.length > 0 && (
            <>
              {/* Desktop: sticky side column. */}
              <nav className="legal-toc legal-toc-side" aria-label="On this page">
                <p className="legal-toc-title">On this page</p>
                {tocList}
              </nav>
              {/* Phones/tablets: collapsed by default, above the text. */}
              <details className="legal-toc legal-toc-inline">
                <summary className="legal-toc-title">On this page</summary>
                {tocList}
              </details>
            </>
          )}

          <article className="ui-card legal-card">
            <div ref={docRef} className="ui-card-body legal-doc">
              {children}
              <p className="legal-back">
                <Link to="/" className="ui-link">← Back to Chess Nexus</Link>
              </p>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
