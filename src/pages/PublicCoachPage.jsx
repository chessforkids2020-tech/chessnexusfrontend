// pages/PublicCoachPage.jsx
//
// /coaches/:code — one coach's public page. Anyone can read it, logged in or not.
//
// NOT /coach/:code. There are already 17 routes under /coach/* (onboarding,
// dashboard, students, assignments…), and a bare parameter there would match
// every one of them — React Router takes the first match, so /coach/dashboard
// would have opened this page looking for a coach whose code is "dashboard".
// The directory owns /coaches, so the profile lives inside it.
//
// Served by GET /api/public/coaches/:code, which enforces three gates: the
// person is a coach, the Nexus team verified them, and they ticked "list me".
// A coach who fails any of those 404s here — including by direct link, because
// unlisting has to actually unpublish.
//
// Contact is deliberately NOT a message form. A student joins by asking, and
// the coach approves: that flow already exists at /join-coach/<code> and keeps
// the coach in control of who reaches them.
import React, { useEffect, useState, useRef } from 'react';
import CoachProse from '../components/CoachProse';
import { htmlToText } from '../utils/htmlToText';
import { useParams, Link } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../api';
// Uploaded media is stored as a RELATIVE path ('/api/public/...'). The frontend
// and API share an origin on localhost but NOT in production (Vercel vs
// api.chessnexus.in), so every such image must be resolved against the API base
// or it 404s as a broken-image icon on the live site.
import SEO from '../components/SEO';
import '../css/coach-profile.css';
import { t as tr } from '../i18n/LanguageContext';
import { formatRate } from '../utils/currencies';

const LEVEL_LABEL = { beginner: tr('Beginners'), intermediate: tr('Intermediate'), advanced: tr('Advanced') };

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}

// Whether the main column is wide enough to put photos beside the
// achievements text — a 200px-wide photo beside a 200px-wide paragraph helps
// neither. From 1025px the page gains a sticky side column, so the main
// column is only wide enough again from 1280px; between 760 and 1024 the
// page is one wide column.
const wideEnoughForSidePhotos = w => w >= 1280 || (w >= 760 && w < 1025);
// Height one side-column photo occupies: the image at its 4:3 ratio in a 200px
// column (150px), plus the gap. Used to work out how many fit beside the text.
// Kept in sync with .pcp-ach-photos in css/coach-profile.css.
const PHOTO_SLOT_PX = 162;

export default function PublicCoachPage() {
  const { code } = useParams();
  const [state, setState] = useState({ loading: true, coach: null, error: '' });
  // Gallery: index of the image open full-size, or null.
  const [lightbox, setLightbox] = useState(null);
  const galleryRef = useRef(null);
  // Measured height of the achievements prose, and whether the viewport is wide
  // enough to put photos beside it. Both drive how many photos go in the side
  // column — see asideCount below.
  const achTextRef = useRef(null);
  const [achHeight, setAchHeight] = useState(0);
  const [sideBySide, setSideBySide] = useState(
    typeof window !== 'undefined' ? wideEnoughForSidePhotos(window.innerWidth) : false
  );

  // Escape closes the lightbox — a modal that only closes by mouse is a trap
  // for anyone on a keyboard.
  useEffect(() => {
    if (lightbox === null) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  // Measure the achievements text so the photo column can match its height.
  // ResizeObserver rather than a one-off read: the height changes when the
  // window is resized, when a web font finishes loading, and when the coach's
  // own formatting reflows — a single measurement on mount would be wrong in
  // all three cases.
  useEffect(() => {
    const el = achTextRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      setAchHeight(Math.round(entry.contentRect.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [state.coach]);

  useEffect(() => {
    const onResize = () => setSideBySide(wideEnoughForSidePhotos(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const scrollGallery = (dir) => {
    const el = galleryRef.current;
    if (!el) return;
    // Scroll by roughly a screenful rather than a fixed pixel count, so the
    // control feels the same on a phone and on a wide monitor.
    const amount = Math.max(240, el.clientWidth * 0.8);
    el.scrollBy({ left: dir === 'left' ? -amount : amount, behavior: 'smooth' });
  };

  useEffect(() => {
    let alive = true;
    api.get(`/api/public/coaches/${encodeURIComponent(code)}`)
      .then(r => { if (alive) setState({ loading: false, coach: r.data.coach, error: '' }); })
      .catch(e => {
        if (alive) setState({
          loading: false, coach: null,
          error: e.response?.data?.message || 'That coach page is not available.',
        });
      });
    return () => { alive = false; };
  }, [code]);

  if (state.loading) {
    return (
      <div className="ui-theme ui-page pcp-page">
        <div className="pcp-loading" role="status" aria-label={tr("Loading…")}><span className="ui-spinner" /></div>
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="ui-theme ui-page pcp-page">
        <div className="ui-container ui-container-narrow">
          <div className="ui-empty pcp-missing">
            <div className="ui-empty-icon" aria-hidden="true">🎓</div>
            <h1 className="ui-empty-title">{tr("Coach page not available")}</h1>
            <p className="ui-text-small">{state.error}</p>
            <Link to="/coaches" className="ui-btn ui-btn-primary">{tr("Browse all coaches")}</Link>
          </div>
        </div>
      </div>
    );
  }

  const c = state.coach;
  // Hourly, monthly, or both — whichever the coach quoted. The unit travels
  // WITH the number so the markup never has to assume one.
  const rate = [
    c.hourlyRate ? `${formatRate(c.hourlyRate, c.rateCurrency)} / hour` : null,
    c.monthlyRate ? `${formatRate(c.monthlyRate, c.rateCurrency)} / month` : null,
  ].filter(Boolean).join(' · ') || null;
  const years = c.coachingSince ? new Date(c.coachingSince).getFullYear() : null;

  // Every outbound link in ONE list, chess accounts first because that is what a
  // parent judging a chess coach looks for. Built from handles (which the coach
  // types as a username) and from the opt-in social URLs, whose hosts are
  // allow-listed server-side. A coach who filled in nothing renders no strip.
  const profileLinks = [
    c.handles?.lichess && {
      k: 'lichess', icon: '♞', label: tr('Lichess'),
      href: `https://lichess.org/@/${encodeURIComponent(c.handles.lichess)}`,
      title: tr("Lichess profile: {lichess}", { lichess: c.handles.lichess }),
    },
    c.handles?.chesscom && {
      k: 'chesscom', icon: '♟', label: tr('Chess.com'),
      href: `https://www.chess.com/member/${encodeURIComponent(c.handles.chesscom)}`,
      title: tr("Chess.com profile: {chesscom}", { chesscom: c.handles.chesscom }),
    },
    c.handles?.fideId && {
      k: 'fide', icon: '🏅', label: tr('FIDE'),
      href: `https://ratings.fide.com/profile/${encodeURIComponent(c.handles.fideId)}`,
      title: tr("FIDE profile: {fideId}", { fideId: c.handles.fideId }),
    },
    c.links?.website && {
      k: 'website', icon: '🌐', label: tr('Website'), href: c.links.website, title: tr('Coach website'),
    },
    c.links?.instagram && {
      k: 'instagram', icon: '📸', label: tr('Instagram'), href: c.links.instagram, title: tr('Instagram'),
    },
    c.links?.youtube && {
      k: 'youtube', icon: '▶️', label: tr('YouTube'), href: c.links.youtube, title: tr('YouTube channel'),
    },
  ].filter(Boolean);

  const gallery = Array.isArray(c.gallery) ? c.gallery : [];

  // How many photos fit beside the achievements text.
  //
  // Driven by the MEASURED height of that text (see the effect above), not by a
  // guessed number: a coach with two lines of achievements and one with twenty
  // need very different counts, and picking a constant would either leave the
  // gap this was meant to fill or run photos far past the end of the prose.
  //
  // Zero when there is no achievements text, when the viewport is too narrow to
  // sit them side by side, or when there is only one photo — a lone photo in a
  // side column reads as a mistake rather than a layout.
  const asideCount = (() => {
    if (!c.achievements || !sideBySide || gallery.length < 2) return 0;
    if (!achHeight) return 0;                      // not measured yet
    const fit = Math.floor(achHeight / PHOTO_SLOT_PX);
    // Never leave exactly one photo for the section below — absorb it here
    // rather than render a "More photos" row containing a single image.
    const capped = Math.min(fit, gallery.length);
    return gallery.length - capped === 1 ? gallery.length : capped;
  })();

  const asidePhotos = gallery.slice(0, asideCount);
  const restPhotos = gallery.slice(asideCount);

  // Arrows only earn their place once there is more than a screenful. With 1-2
  // images they would point at nothing.
  const canScrollGallery = restPhotos.length > 3;

  const firstName = c.name.split(' ')[0];
  const ratings = [
    c.ratings.fide && { k: 'fide', label: tr('FIDE'), v: c.ratings.fide },
    c.ratings.lichess && { k: 'lichess', label: tr('Lichess'), v: c.ratings.lichess },
    c.ratings.chesscom && { k: 'chesscom', label: tr('Chess.com'), v: c.ratings.chesscom },
  ].filter(Boolean);
  // Photo button + caption, used beside the achievements and in the gallery.
  const photo = (img, cls) => (
    <figure key={img.id || img.url} className={cls}>
      <button
        type="button"
        className="pcp-gal-btn"
        /* Index into the FULL gallery, not a slice — the lightbox pages
           through every photo, including the ones beside the achievements. */
        onClick={() => setLightbox(gallery.indexOf(img))}
        aria-label={img.caption || tr('Open photo')}
      >
        <img src={resolveApiAssetUrl(img.url)} alt={img.caption || ''} loading="lazy" />
      </button>
      {img.caption && <figcaption>{img.caption}</figcaption>}
    </figure>
  );

  return (
    <div className="ui-theme ui-page pcp-page">
      <SEO
        title={tr("{v0}{name} — chess coach on Chess Nexus", { v0: c.title ? c.title + ' ' : '', name: c.name })}
        description={
          // htmlToText: the bio is stored as HTML, and a meta description is
          // plain text — without this, search results showed literal tags.
          (htmlToText(c.bio) || tr("{name} teaches chess on Chess Nexus.", { name: c.name })).slice(0, 155)
        }
        canonical={`/coaches/${c.code}`}
      />

      <div className="ui-container">
        <Link to="/coaches" className="pcp-back">{tr("← All coaches")}</Link>

        <div className="pcp-layout">
          {/* ── Main column ─────────────────────────────────────────────── */}
          <div className="pcp-main">
            {/* Player card. One inner child per .ui-card: Tactical paints every
                direct child of a card. */}
            <header className="ui-card pcp-hero">
              <div className="pcp-hero-in">
                <div className="pcp-photo-wrap">
                  <div className="pcp-photo">
                    {c.photo ? <img src={resolveApiAssetUrl(c.photo)} alt="" /> : <span>{initials(c.name)}</span>}
                  </div>
                  {c.verified && (
                    <span className="pcp-verified" title={tr("Verified by the Nexus team")} aria-label={tr("Verified coach")}>✓</span>
                  )}
                </div>

                <div className="pcp-id">
                  <h1 className="ui-page-title pcp-name">
                    {/* FIDE title first, then the Nexus title (NC / NS / NX), then
                        the name — the same order <PlayerName> uses everywhere. */}
                    {c.title && <span className="pcp-title">{c.title}</span>}
                    {c.nexusTitle && (
                      // The global .nexus-title style, so the badge matches every
                      // list rendered by <PlayerName>.
                      <span
                        className="nexus-title"
                        title={c.nexusTitle === 'NC'
                          ? 'Nexus Coach — helps ChessNexus grow'
                          : c.nexusTitle === 'NX'
                            ? 'Nexus Expert — supports ChessNexus'
                            : 'Nexus Supporter — supports ChessNexus'}
                      >{c.nexusTitle}</span>
                    )}
                    <span className="pcp-name-text">{c.name}</span>
                  </h1>

                  {c.specialization && <p className="pcp-tagline">{c.specialization}</p>}

                  <div className="pcp-badges">
                    {c.acceptingStudents
                      ? <span className="ui-badge ui-badge-success">{tr("● Taking new students")}</span>
                      : <span className="ui-badge ui-badge-danger">{tr("Not taking students right now")}</span>}
                    {c.isAcademy && <span className="ui-badge ui-badge-accent">{tr("🏫 Academy")}</span>}
                  </div>
                </div>

                {/* Stats strip: ratings as FACTS plus years teaching. Each tile
                    only when the coach supplied it. */}
                {(ratings.length > 0 || c.experienceYears != null) && (
                  <div className="pcp-stats">
                    {ratings.map(r => (
                      <div key={r.k} className="pcp-stat">
                        <span className="pcp-stat-v">{r.v}</span>
                        <span className="pcp-stat-l">{r.label}</span>
                      </div>
                    ))}
                    {c.experienceYears != null && (
                      <div className="pcp-stat">
                        <span className="pcp-stat-v">{c.experienceYears}</span>
                        <span className="pcp-stat-l">{c.experienceYears === 1 ? 'year teaching' : 'years teaching'}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </header>

            {/* The coach's own words, with THEIR formatting. Sanitised on save
                (backend/helpers/coachRichText.js), never at render time. */}
            {c.bio && (
              <section className="ui-card pcp-section">
                <div className="pcp-section-in">
                  <h2 className="ui-card-title pcp-h2">{tr("About")} {firstName}</h2>
                  <CoachProse html={c.bio} />
                </div>
              </section>
            )}

            {/* Achievements, with photos alongside: a column of photos as tall
                as the text; whatever does not fit continues in the gallery. */}
            {(c.achievements || asidePhotos.length > 0) && (
              <section className="ui-card pcp-section">
                <div className="pcp-section-in">
                  <h2 className="ui-card-title pcp-h2">{tr("Achievements")}</h2>
                  <div className={asidePhotos.length > 0 ? 'pcp-ach-split' : ''}>
                    {c.achievements && (
                      <div className="pcp-ach-text" ref={achTextRef}>
                        <CoachProse html={c.achievements} />
                      </div>
                    )}
                    {asidePhotos.length > 0 && (
                      <aside className="pcp-ach-photos" aria-label={tr("Photos")}>
                        {asidePhotos.map(img => photo(img, 'pcp-ach-photo'))}
                      </aside>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Gallery: up to 10 images scroll in ONE row with arrows; 11 or
                more wrap into TWO rows that scroll together. */}
            {restPhotos.length > 0 && (
              <section className="ui-card pcp-section">
                <div className="pcp-section-in">
                  <div className="pcp-gal-head">
                    <h2 className="ui-card-title pcp-h2">{asidePhotos.length > 0 ? tr('More photos') : tr('Gallery')}</h2>
                    {canScrollGallery && (
                      <div className="pcp-gal-navs">
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm pcp-gal-nav"
                                onClick={() => scrollGallery('left')} aria-label={tr("Scroll gallery left")}>‹</button>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm pcp-gal-nav"
                                onClick={() => scrollGallery('right')} aria-label={tr("Scroll gallery right")}>›</button>
                      </div>
                    )}
                  </div>
                  <div className={`pcp-gal-track${restPhotos.length > 10 ? ' pcp-gal-two-rows' : ''}`} ref={galleryRef}>
                    {restPhotos.map(img => photo(img, 'pcp-gal-item'))}
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* ── Side column: join + details + links (sticky on desktop) ──── */}
          <aside className="pcp-side">
            <section className="ui-card pcp-join" data-open={c.acceptingStudents ? 'yes' : 'no'}>
              <div className="pcp-join-in">
                {c.acceptingStudents ? (
                  <>
                    <h2 className="ui-card-title pcp-h2">{tr("Learn with")} {firstName}</h2>
                    <p className="ui-text-small pcp-join-text">
                      {tr("Send a request to join.")} {firstName} {tr("decides who joins")}
                      {' '}their roster — you will hear back either way.
                    </p>
                    <Link to={`/join-coach/${c.code}`} className="ui-btn ui-btn-primary ui-btn-lg pcp-join-btn">
                      {tr("Ask to join as a student")}
                    </Link>
                  </>
                ) : (
                  <>
                    <h2 className="ui-card-title pcp-h2">{tr("Not taking students right now")}</h2>
                    <p className="ui-text-small pcp-join-text">{tr("This coach's roster is full. Have a look at the other coaches on Chess Nexus.")}</p>
                    <Link to="/coaches" className="ui-btn ui-btn-secondary pcp-join-btn">{tr("Browse all coaches")}</Link>
                  </>
                )}

                {/* Labelled rows: scan the left edge for the fact you want.
                    Each row is dropped when the coach left it blank. */}
                <dl className="pcp-rows">
                  {rate && (
                    <div className="pcp-row">
                      <dt>{tr("Rate")}</dt>
                      {/* The unit travels with the number — see `rate` above. */}
                      <dd className="pcp-rate">{rate}</dd>
                    </div>
                  )}
                  {c.languages.length > 0 && (
                    <div className="pcp-row">
                      <dt>{tr("Languages")}</dt>
                      <dd>{c.languages.join(', ')}</dd>
                    </div>
                  )}
                  {c.teaches.length > 0 && (
                    <div className="pcp-row">
                      <dt>{tr("Levels")}</dt>
                      <dd>{c.teaches.map(t => LEVEL_LABEL[t] || t).join(' · ')}</dd>
                    </div>
                  )}
                  {c.country && (
                    <div className="pcp-row">
                      <dt>{tr("Location")}</dt>
                      <dd>{c.country}</dd>
                    </div>
                  )}
                  {(c.isAcademy && c.academyName) && (
                    <div className="pcp-row">
                      <dt>{tr("Academy")}</dt>
                      <dd>{c.academyName}</dd>
                    </div>
                  )}
                  {years && (
                    <div className="pcp-row">
                      <dt>{tr("On Chess Nexus since")}</dt>
                      <dd>{years}</dd>
                    </div>
                  )}
                </dl>

                {/* ONE strip for every outbound link, chess accounts first. */}
                {profileLinks.length > 0 && (
                  <div className="pcp-links-block">
                    <p className="pcp-links-label">{tr("Find me on")}</p>
                    <div className="pcp-links" aria-label={tr("Coach profiles and links")}>
                      {profileLinks.map(pl => (
                        <a key={pl.k} className="pcp-link" href={pl.href} title={pl.title}
                           target="_blank" rel="noopener noreferrer nofollow">
                          <span aria-hidden="true">{pl.icon}</span> {pl.label}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* Full-size view. Closes on backdrop click or Escape. */}
      {lightbox !== null && gallery[lightbox] && (
        <div
          className="pcp-lightbox"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
          aria-label={tr("Gallery image")}
        >
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon pcp-lightbox-close"
                  onClick={() => setLightbox(null)} aria-label={tr("Close")}>✕</button>
          <figure className="pcp-lightbox-fig" onClick={(e) => e.stopPropagation()}>
            <img src={resolveApiAssetUrl(gallery[lightbox].url)} alt={gallery[lightbox].caption || ''} />
            {gallery[lightbox].caption && <figcaption>{gallery[lightbox].caption}</figcaption>}
          </figure>
        </div>
      )}
    </div>
  );
}
