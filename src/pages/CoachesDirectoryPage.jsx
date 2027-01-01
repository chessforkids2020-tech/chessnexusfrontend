// pages/CoachesDirectoryPage.jsx
//
// /coaches — the browsable coach directory.
//
// Only coaches who are VERIFIED by the Nexus team AND have ticked "list me
// publicly" appear here; the server enforces both, so this page cannot leak an
// unverified account by forgetting a filter.
//
// Contacting a coach still goes through the ask-and-approve flow — browsing is
// open, but nobody reaches a coach without that coach agreeing.
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../api';
import SEO from '../components/SEO';
import { htmlToText } from '../utils/htmlToText';
import '../css/coaches.css';
import { t as tr } from '../i18n/LanguageContext';
import { formatRate } from '../utils/currencies';

const LEVEL_LABEL = { beginner: tr('Beginners'), intermediate: tr('Intermediate'), advanced: tr('Advanced') };

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

// 1200 → "1.2k". The credential chips are narrow (two to a row on a phone), and
// a popular coach's raw view count would wrap the number onto its own line.
function compactCount(n) {
  const v = Number(n) || 0;
  if (v < 1000) return String(v);
  if (v < 1000000) {
    const k = v / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, '') : Math.round(k)}k`;
  }
  const m = v / 1000000;
  return `${m < 10 ? m.toFixed(1).replace(/\.0$/, '') : Math.round(m)}m`;
}

// Exported so the Coach hub page can show the same cards without duplicating
// the markup — one card definition, so a change to it shows up in both places.
// First line or two of a coach's bio, for the card.
//
// The full bio only exists on the coach's own page, so unlike the header there,
// a preview here is the only prose a browser sees — it is what turns a row of
// tags into a person. Cuts on a sentence end rather than a character count,
// since a bio is free text and a blind slice reads as broken mid-word.
function shortBioOf(bio, max = 170) {
  // htmlToText first: bios are stored as sanitised HTML for the coach's public
  // page, and collapsing whitespace alone printed the markup verbatim on the
  // card — "<h3>I have been playing <strong>competitive </strong>chess…".
  const text = htmlToText(bio);
  if (!text) return '';
  if (text.length <= max) return text;

  const sentences = text.match(/[^.!?]+[.!?]+/g);
  if (sentences) {
    let out = '';
    for (const s of sentences) {
      if ((out + s).trim().length > max) break;
      out += s;
    }
    if (out.trim()) return out.trim();
  }
  // No sentence break early enough — fall back to a word boundary.
  const cut = text.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')).trim() + '…';
}

// The card is built on the shared theme card (.ui-card) so every theme skins
// it, with ONE inner wrapper because some skins (Tactical) paint every direct
// child of a .ui-card. Styles: css/coaches.css.
export function CoachCard({ c }) {
  // A coach may quote hourly, monthly, or both. Show whichever they gave —
  // reading only hourlyRate left monthly-only coaches with no price at all.
  const rate = [
    c.hourlyRate ? `${formatRate(c.hourlyRate, c.rateCurrency)}/hr` : null,
    c.monthlyRate ? `${formatRate(c.monthlyRate, c.rateCurrency)}/mo` : null,
  ].filter(Boolean).join(' · ') || null;
  const best = c.ratings.fide || c.ratings.lichess || c.ratings.chesscom;
  const bestLabel = c.ratings.fide ? tr('FIDE') : c.ratings.lichess ? tr('Lichess') : tr('Chess.com');
  const blurb = shortBioOf(c.bio);

  // Credibility line. The API already returns all of this — the card simply was
  // not using it, which is what made it read as plain: a parent choosing a coach
  // wants to know "is this person real, experienced, and already teaching?" and
  // none of that was on screen.
  //
  // Each entry is only rendered when the coach actually supplied it, so a new
  // coach shows a shorter strip rather than a row of zeroes.
  // Platforms the coach linked — chess accounts first (most relevant to a
  // parent judging a coach), then the optional social/web links.
  const platforms = [
    c.handles?.lichess  ? { k: 'li', icon: '♞', label: tr('Lichess'),   title: `Lichess: ${c.handles.lichess}` } : null,
    c.handles?.chesscom ? { k: 'cc', icon: '♟', label: tr('Chess.com'), title: `Chess.com: ${c.handles.chesscom}` } : null,
    c.handles?.fideId   ? { k: 'fi', icon: '🏅', label: tr('FIDE'),      title: tr("FIDE ID: {fideId}", { fideId: c.handles.fideId }) } : null,
    c.links?.website    ? { k: 'we', icon: '🌐', label: tr('Website'),   title: tr('Has a website') } : null,
    c.links?.instagram  ? { k: 'ig', icon: '📸', label: tr('Instagram'), title: tr('Has an Instagram page') } : null,
    c.links?.youtube    ? { k: 'yt', icon: '▶️', label: tr('YouTube'),   title: tr('Has a YouTube channel') } : null,
  ].filter(Boolean);

  // How many students a coach has is PRIVATE and never shown here: a coach
  // with one student would be advertising the very thing that puts a
  // prospective student off. Profile views stand in — they signal interest
  // without saying anything about who the coach teaches.
  const credentials = [
    c.experienceYears ? { k: 'exp', n: c.experienceYears, l: c.experienceYears === 1 ? 'yr coaching' : 'yrs coaching' } : null,
    c.profileViews ? { k: 'views', n: compactCount(c.profileViews), l: c.profileViews === 1 ? 'profile view' : 'profile views' } : null,
  ].filter(Boolean);

  const body = (
    <>
      <div className="cd-card-top">
        {/* Photo carries the verified tick, so the badge reads as being about
            the PERSON rather than floating among the tags below. */}
        <div className="cd-photo-wrap">
          <div className="cd-photo">
            {c.photo ? <img src={resolveApiAssetUrl(c.photo)} alt="" /> : <span>{initials(c.name)}</span>}
          </div>
          {c.verified && (
            <span className="cd-verified" title={tr("Verified by ChessNexus")} aria-label={tr("Verified coach")}>✓</span>
          )}
        </div>

        <div className="cd-id">
          <div className="cd-name">
            {/* FIDE title first, then the Nexus title — "GM NC Sara". The earned
                title always leads; see helpers/playerName.js. The directory
                showed only the FIDE one, so a Nexus Coach appeared here as a
                bare name even though their own dashboard said "NC". */}
            {c.title && <span className="cd-title">{c.title}</span>}
            {c.nexusTitle && <span className="cd-nexus-title">{c.nexusTitle}</span>}
            {c.name}
          </div>

          <div className="cd-meta-line">
            {c.country && <span className="cd-country">{c.country}</span>}
            {c.isAcademy && <span className="cd-academy">{tr("🏫 Academy")}</span>}
          </div>

          {/* The coach's one-liner, then the opening of their bio. */}
          {c.specialization && <p className="cd-spec">{c.specialization}</p>}

          <div className="cd-facts">
            {best && <span className="cd-fact"><b>{best}</b> {bestLabel}</span>}
            {rate && <span className="cd-fact cd-fact-rate">{rate}</span>}
            {c.languages.length > 0 && (
              <span className="cd-fact cd-fact-lang">{c.languages.slice(0, 3).join(', ')}</span>
            )}
          </div>

          {/* Which platforms this coach has linked. Rendered as plain spans, not
              anchors: the entire card is a <Link>, and an <a> inside an <a> is
              invalid HTML that breaks the card's own click target. Tapping the
              card opens the profile, where these are real links. */}
          {platforms.length > 0 && (
            <div className="cd-platforms" aria-label={tr("Linked profiles")}>
              {platforms.map(pf => (
                <span key={pf.k} className="cd-platform" title={pf.title}>{pf.icon} {pf.label}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {credentials.length > 0 && (
        <div className="cd-creds">
          {credentials.map(cr => (
            <div key={cr.k} className="cd-cred">
              <span className="cd-cred-n">{cr.n}</span>
              <span className="cd-cred-l">{cr.l}</span>
            </div>
          ))}
        </div>
      )}

      {blurb && <p className="cd-bio">{blurb}</p>}

      <div className="cd-tags">
        {c.acceptingStudents && <span className="cd-tag cd-tag-open">{tr("● Taking students")}</span>}
        {c.teaches.map(t => <span key={t} className="cd-tag">{LEVEL_LABEL[t] || t}</span>)}
      </div>

      {/* A card that is a link should say where it goes. */}
      <span className="cd-view">{tr("View profile →")}</span>
    </>
  );

  return (
    <Link to={`/coaches/${c.code}`} className="ui-card ui-card-interactive cd-card cd-card--themed">
      <div className="cd-card-in">{body}</div>
    </Link>
  );
}

export default function CoachesDirectoryPage() {
  const [all, setAll] = useState(null);      // null = loading
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [level, setLevel] = useState('');
  const [language, setLanguage] = useState('');

  // Fetched ONCE and filtered client-side. The endpoint caps at 60 coaches, so
  // the whole directory fits comfortably in memory, and filtering locally means
  // typing in the search box does not fire a request per keystroke.
  useEffect(() => {
    let alive = true;
    api.get('/api/public/coaches')
      .then(r => { if (alive) setAll(r.data.coaches || []); })
      .catch(e => {
        if (alive) { setAll([]); setErr(e.response?.data?.message || tr('Could not load coaches.')); }
      });
    return () => { alive = false; };
  }, []);

  // Language options come from the coaches themselves rather than a fixed list,
  // so a coach teaching in Telugu makes Telugu filterable without a code change.
  const languages = useMemo(() => {
    const set = new Set();
    (all || []).forEach(c => c.languages.forEach(l => set.add(l)));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [all]);

  const shown = useMemo(() => {
    let list = all || [];
    if (openOnly) list = list.filter(c => c.acceptingStudents);
    if (level) list = list.filter(c => c.teaches.includes(level));
    if (language) list = list.filter(c => c.languages.includes(language));
    const term = q.trim().toLowerCase();
    if (term) {
      list = list.filter(c =>
        c.name.toLowerCase().includes(term)
        || (c.specialization || '').toLowerCase().includes(term)
        || (c.bio || '').toLowerCase().includes(term)
        || (c.country || '').toLowerCase().includes(term));
    }
    return list;
  }, [all, q, openOnly, level, language]);

  const clearFilters = () => { setQ(''); setOpenOnly(false); setLevel(''); setLanguage(''); };

  return (
    <div className="ui-theme ui-page cd-page">
      <SEO
        title={tr("Chess coaches — find a coach on Chess Nexus")}
        description={tr("Browse verified chess coaches on Chess Nexus. Filter by language, level and rate, then ask to join their students.")}
        canonical="/coaches"
      />

      <div className="ui-container">
        <header className="ui-page-header cd-head">
          <p className="ui-eyebrow">{tr("🎓 Coaches")}</p>
          <h1 className="ui-page-title">{tr("Find a chess coach")}</h1>
          <p className="ui-page-subtitle">
            Every coach here is verified by the Chess Nexus team. Browse their
            pages, then ask to join — the coach decides who joins their students.
          </p>
        </header>

        {/* One inner child: Tactical paints every direct child of a .ui-card. */}
        <section className="ui-card cd-filters" aria-label={tr("Search coaches")}>
          <div className="cd-filters-in">
            <div className="cd-search-wrap">
              <span className="cd-search-icon" aria-hidden="true">🔍</span>
              <input
                type="search"
                className="ui-input cd-search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder={tr("Search by name, country or what they teach")}
                aria-label={tr("Search coaches")}
              />
            </div>
            <div className="cd-filter-row">
              <button type="button"
                      className="ui-btn ui-btn-secondary cd-toggle"
                      aria-pressed={openOnly}
                      onClick={() => setOpenOnly(v => !v)}>
                {openOnly ? '✓ ' : ''}{tr("Taking students")}
              </button>
              <select className="ui-select cd-select" value={level} onChange={e => setLevel(e.target.value)} aria-label={tr("Level")}>
                <option value="">{tr("Any level")}</option>
                {Object.entries(LEVEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {languages.length > 0 && (
                <select className="ui-select cd-select" value={language} onChange={e => setLanguage(e.target.value)} aria-label={tr("Language")}>
                  <option value="">{tr("Any language")}</option>
                  {languages.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              )}
            </div>
          </div>
        </section>

        {all === null ? (
          <div className="cd-loading" role="status" aria-label={tr("Loading coaches…")}><span className="ui-spinner" /></div>
        ) : err ? (
          <div className="ui-alert ui-alert-error cd-state">{err}</div>
        ) : all.length === 0 ? (
          // No coaches listed yet — say so plainly rather than showing an empty
          // grid that reads as a broken page.
          <div className="ui-empty cd-state">
            <div className="ui-empty-icon" aria-hidden="true">🎓</div>
            <h2 className="ui-empty-title">{tr("No coaches listed yet")}</h2>
            <p className="ui-text-small">
              Coaches appear here once they are verified and choose to be listed.
              Are you a coach? Your first year is free.
            </p>
            <Link to="/coach-hub" className="ui-btn ui-btn-primary">{tr("Start coaching on Chess Nexus")}</Link>
          </div>
        ) : shown.length === 0 ? (
          <div className="ui-empty cd-state">
            <div className="ui-empty-icon" aria-hidden="true">🔍</div>
            <h2 className="ui-empty-title">{tr("No coaches match that")}</h2>
            <p className="ui-text-small">{tr("Try clearing a filter or searching for something else.")}</p>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={clearFilters}>
              {tr("Clear filters")}
            </button>
          </div>
        ) : (
          <>
            <p className="cd-count">
              <strong>{shown.length}</strong> {tr("coach")}{shown.length === 1 ? '' : 'es'}
              {shown.length !== all.length && tr(" of {length}", { length: all.length })}
            </p>
            <div className="cd-grid">
              {shown.map(c => <CoachCard key={c.code} c={c} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
