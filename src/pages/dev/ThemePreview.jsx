// pages/dev/ThemePreview.jsx — DEV-ONLY style guide for the modern theme.
//
// Route: /theme-preview  (registered in App.jsx only when import.meta.env.DEV,
// so it is not in production builds). Shows every shared component from
// css/ui.css, and the type specimens print their live computed size so the
// phone / tablet / desktop steps can be checked by resizing the window.

import React, { useEffect, useRef, useState } from 'react';
import '../../css/theme-preview.css';
import AppThemePanel from '../../components/AppThemePanel';

function useDeviceTier() {
  const get = () => {
    const w = window.innerWidth;
    return { w, tier: w <= 480 ? 'phone' : w <= 1024 ? 'tablet' : 'desktop' };
  };
  const [state, setState] = useState(get);
  useEffect(() => {
    const on = () => setState(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return state;
}

// A line of sample text plus its live computed font-size / line-height.
function Specimen({ role, className, children, tierKey }) {
  const ref = useRef(null);
  const [m, setM] = useState('');
  useEffect(() => {
    if (!ref.current) return;
    const cs = getComputedStyle(ref.current);
    const lh = (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2);
    setM(`${parseFloat(cs.fontSize)}px · ${cs.fontWeight} · lh ${lh}`);
  }, [tierKey]);
  return (
    <div className="tp-specimen">
      <div className="tp-specimen-meta">
        <code className="tp-code">{role}</code>
        <span className="ui-caption">{m}</span>
      </div>
      <div ref={ref} className={className}>{children}</div>
    </div>
  );
}

const SWATCHES = [
  ['canvas', 'bg-canvas', 'zinc-950 · page'],
  ['panel', 'bg-panel', 'zinc-900 · cards'],
  ['raised', 'bg-raised', 'zinc-800 · hover'],
  ['edge-strong', 'bg-edge-strong', 'zinc-700 · borders'],
  ['fg-muted', 'bg-fg-muted', 'zinc-400 · 2nd text'],
  ['fg', 'bg-fg', 'zinc-50 · text'],
  ['accent', 'bg-accent', 'your theme'],
  ['success', 'bg-success', 'status'],
  ['danger', 'bg-danger', 'status'],
];

export default function ThemePreview() {
  const { w, tier } = useDeviceTier();
  const [loading, setLoading] = useState(false);

  return (
    <div className="ui-theme ui-page">
      <div className="ui-container">
        <header className="ui-page-header">
          <p className="ui-eyebrow">Design system</p>
          <h1 className="ui-page-title">Modern theme preview</h1>
          <p className="ui-page-subtitle">
            Zinc neutrals, Inter, and the accent from your chosen app theme. Resize the window:
            text and spacing step at 481px (tablet) and 1025px (desktop).
          </p>
          <span className="ui-badge ui-badge-accent">{tier} · {w}px</span>
        </header>

        <div className="ui-stack">
          {/* ── App theme ── the real Settings picker, so every theme (and the
              six gaming skins) can be reviewed here without signing in. */}
          <section className="tp-section">
            <AppThemePanel />
          </section>

          {/* ── Colour ─────────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Colour</h2>
            <div className="tp-swatches">
              {SWATCHES.map(([name, bg, note]) => (
                <div key={name} className="tp-swatch">
                  <div className={`tp-swatch-chip ${bg}`} />
                  <p className="ui-text-small tp-swatch-name">{name}</p>
                  <p className="ui-caption">{note}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ── Typography ─────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Typography</h2>
            <div className="ui-card"><div className="ui-card-body tp-type">
              <Specimen tierKey={tier} role=".ui-display" className="ui-display">Play better chess</Specimen>
              <Specimen tierKey={tier} role=".ui-page-title" className="ui-page-title">Weekly puzzle tournament</Specimen>
              <Specimen tierKey={tier} role=".ui-section-title" className="ui-section-title">Your recent games</Specimen>
              <Specimen tierKey={tier} role=".ui-card-title" className="ui-card-title">Sicilian Defence, Najdorf</Specimen>
              <Specimen tierKey={tier} role=".ui-text" className="ui-text">
                Body text is set for comfortable reading on every screen. Lines stop at about
                68 characters, so paragraphs never stretch across a wide monitor.
              </Specimen>
              <Specimen tierKey={tier} role=".ui-text-small" className="ui-text-small">Secondary details, table cells and meta lines.</Specimen>
              <Specimen tierKey={tier} role=".ui-caption" className="ui-caption">Updated 2 minutes ago</Specimen>
              <Specimen tierKey={tier} role=".ui-eyebrow" className="ui-eyebrow">Step 2 of 3</Specimen>
            </div></div>
          </section>

          {/* ── Buttons ────────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Buttons</h2>
            <div className="ui-card"><div className="ui-card-body ui-stack">
              <div className="tp-row">
                <button className="ui-btn ui-btn-primary">Primary</button>
                <button className="ui-btn ui-btn-secondary">Secondary</button>
                <button className="ui-btn ui-btn-ghost">Ghost</button>
                <button className="ui-btn ui-btn-danger">Delete</button>
                <button className="ui-btn ui-btn-primary" disabled>Disabled</button>
              </div>
              <div className="tp-row tp-row-center">
                <button className="ui-btn ui-btn-primary ui-btn-sm">Small</button>
                <button className="ui-btn ui-btn-primary">Medium</button>
                <button className="ui-btn ui-btn-primary ui-btn-lg">Large</button>
                <button className="ui-btn ui-btn-secondary ui-btn-icon" aria-label="Settings">⚙</button>
                <button
                  className="ui-btn ui-btn-primary"
                  onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}
                  disabled={loading}
                >
                  {loading && <span className="ui-spinner" />}
                  {loading ? 'Sending…' : 'Click for loading'}
                </button>
              </div>
              <a href="#buttons" className="ui-btn ui-btn-secondary tp-fit">A link styled as a button</a>
            </div></div>
          </section>

          {/* ── Forms ──────────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Forms</h2>
            <div className="ui-card"><div className="ui-card-body">
              <form className="ui-form" onSubmit={e => e.preventDefault()}>
                <div className="ui-form-row">
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="tp-name">Name</label>
                    <input id="tp-name" className="ui-input" placeholder="Magnus Carlsen" />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="tp-email">Email</label>
                    <input id="tp-email" type="email" className="ui-input" placeholder="you@example.com" />
                    <p className="ui-hint">We only use this to reply to you.</p>
                  </div>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tp-topic">Topic</label>
                  <select id="tp-topic" className="ui-select" defaultValue="">
                    <option value="" disabled>Choose a topic</option>
                    <option>Bug report</option>
                    <option>Feature idea</option>
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tp-rating">FIDE rating <span className="ui-label-hint">(optional)</span></label>
                  <input id="tp-rating" className="ui-input" aria-invalid="true" defaultValue="abc" />
                  <p className="ui-field-error">Enter a number between 0 and 3000.</p>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tp-msg">Message</label>
                  <textarea id="tp-msg" className="ui-textarea" placeholder="Tell us what happened…" />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="tp-dis">Disabled</label>
                  <input id="tp-dis" className="ui-input" disabled value="Can't edit this" readOnly />
                </div>
                <label className="ui-check-row">
                  <input type="checkbox" className="ui-checkbox" defaultChecked />
                  <span>Email me when someone replies</span>
                </label>
                <div className="ui-card-footer">
                  <button type="button" className="ui-btn ui-btn-ghost">Cancel</button>
                  <button type="submit" className="ui-btn ui-btn-primary">Send message</button>
                </div>
              </form>
            </div></div>
          </section>

          {/* ── Feedback ───────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Alerts &amp; badges</h2>
            <div className="ui-stack tp-tight">
              <p className="ui-alert ui-alert-success">✓ Message sent. We'll reply within 2 days.</p>
              <p className="ui-alert ui-alert-error">✕ Couldn't send your message. Please try again.</p>
              <p className="ui-alert ui-alert-warning">! Your session expires in 5 minutes.</p>
              <p className="ui-alert ui-alert-info">i New puzzles are added every Monday.</p>
              <div className="tp-row">
                <span className="ui-badge">Default</span>
                <span className="ui-badge ui-badge-accent">Live</span>
                <span className="ui-badge ui-badge-success">Won</span>
                <span className="ui-badge ui-badge-danger">Lost</span>
              </div>
            </div>
          </section>

          {/* ── Cards & stats ──────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Cards &amp; stats</h2>
            <div className="ui-grid ui-grid-3">
              <div className="ui-stat"><p className="ui-stat-label">Rating</p><p className="ui-stat-value">1,842</p><p className="ui-stat-delta">+24 this week</p></div>
              <div className="ui-stat"><p className="ui-stat-label">Puzzles solved</p><p className="ui-stat-value">312</p><p className="ui-stat-delta">+18 this week</p></div>
              <div className="ui-stat"><p className="ui-stat-label">Streak</p><p className="ui-stat-value">9 days</p><p className="ui-stat-delta">Best: 21</p></div>
            </div>
            <div className="ui-grid ui-grid-2">
              {['Endgame trainer', 'Opening repertoire'].map(t => (
                <div key={t} className="ui-card ui-card-interactive"><div className="ui-card-body">
                  <div className="ui-card-header">
                    <h3 className="ui-card-title">{t}</h3>
                    <p className="ui-text-small">Card titles, text and actions keep the same left edge.</p>
                  </div>
                  <button className="ui-btn ui-btn-secondary ui-btn-sm">Open</button>
                </div></div>
              ))}
            </div>
          </section>

          {/* ── Alignment ──────────────────────────────────────── */}
          <section className="tp-section">
            <h2 className="ui-section-title">Centred header (forms &amp; single-purpose pages)</h2>
            <div className="ui-card"><div className="ui-card-body">
              <header className="ui-page-header ui-page-header-center tp-flush">
                <p className="ui-eyebrow">Support</p>
                <h2 className="ui-page-title">Contact us</h2>
                <p className="ui-page-subtitle">Questions, bug reports or ideas: we read every message.</p>
              </header>
            </div></div>
          </section>
        </div>
      </div>
    </div>
  );
}
