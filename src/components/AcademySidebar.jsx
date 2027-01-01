// components/AcademySidebar.jsx
// Dedicated sidebar for the academy area (/academy/*). Built on the same
// css/sidebar.css as the coach and main sidebars (rail / drawer / themes), so it
// looks and behaves the same. Shown to the academy owner. A "just manage" owner
// (usesCoachingTools = false) sees ONLY this — the coach sidebar/tools are hidden
// for them.
import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api';
import CoachSidebar from './CoachSidebar';
import { t as tr } from '../i18n/LanguageContext';
import '../css/sidebar.css';
import '../css/coach-sidebar.css';
import '../css/academy-sidebar.css';

// Line icons, same stroke as the coach sidebar.
const line = (children) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const I = {
  overview:   line(<><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></>),
  coaches:    line(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>),
  activities: line(<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></>),
  billing:    line(<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></>),
  payments:   line(<><path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2z"/><path d="M9 7h6M9 11h6M9 15h4"/></>),
  settings:   line(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></>),
  coach:      line(<><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></>),
  back:       line(<><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></>),
};

const NAV = [
  { icon: I.overview,   label: tr('Overview'),   path: '/academy/overview' },
  { icon: I.coaches,    label: tr('Coaches'),    path: '/academy/coaches' },
  { icon: I.activities, label: tr('Activities'), path: '/academy/activities' },
  { icon: I.billing,    label: tr('Billing'),    path: '/academy/billing' },
  { icon: I.payments,   label: tr('Payments'),   path: '/academy/payments' },
  { icon: I.settings,   label: tr('Settings'),   path: '/academy/settings' },
];

export default function AcademySidebar({ onNavigate }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [me, setMe] = useState(undefined); // undefined = loading, null = no academy
  const [pending, setPending] = useState(0);

  // Rail state — same rules as CoachSidebar / the main Sidebar. On phones
  // UserLayout mounts this inside its drawer (onNavigate given) → open.
  const [isExpanded, setIsExpanded] = useState(!!onNavigate);
  const [isMobile, setIsMobile] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  useEffect(() => {
    const check = () => {
      const mobile = window.innerWidth <= 1024;
      const landscape = window.innerHeight < window.innerWidth && window.innerWidth <= 1024;
      setIsMobile(mobile);
      setIsLandscape(landscape);
      if (landscape || !mobile) setIsExpanded(false);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => { window.removeEventListener('resize', check); window.removeEventListener('orientationchange', check); };
  }, []);
  const drawer = isMobile && !isLandscape && !!onNavigate;
  const collapsed = (isMobile || isLandscape) && !isExpanded && !drawer;
  const overlay = (isMobile || isLandscape) && (isExpanded || drawer);
  const showLabels = !collapsed;

  useEffect(() => {
    let alive = true;
    api.get('/api/academy/me').then(r => { if (alive) setMe(r.data || null); }).catch(() => { if (alive) setMe(null); });
    api.get('/api/academy/requests').then(r => { if (alive) setPending((r.data?.requests || []).length); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const leave = (path) => {
    navigate(path);
    if (isMobile || isLandscape) setIsExpanded(false);
    if (onNavigate) onNavigate();
  };
  // A collapsed rail's first tap expands it; once open, items navigate.
  const go = (path) => { if (collapsed) setIsExpanded(true); else leave(path); };
  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');
  const usesCoachingTools = me?.usesCoachingTools !== false;

  // The management area is the HEAD's. A member coach reaches exactly one
  // /academy/* page (activities, via AcademyMemberGate); every other entry here
  // is AcademyGate-guarded and bounces them. So a non-owner keeps their own
  // coach sidebar. Until /me answers we don't know who this is — show only the
  // brand, never the owner's links.
  const isOwner = !!me?.isOwner;
  if (me !== undefined && !isOwner) return <CoachSidebar onNavigate={onNavigate} />;

  return (
    <aside
      className={`sb csb asb${collapsed ? ' is-rail' : ''}${overlay ? ' is-overlay' : ''}`}
      aria-label={tr('Academy navigation')}
    >
      <div className="sb-inner">
        {overlay && (
          <button
            type="button"
            className="sb-close"
            onClick={() => { setIsExpanded(false); if (onNavigate) onNavigate(); }}
            title={tr('Collapse sidebar')}
            aria-label={tr('Collapse sidebar')}
          >
            ✕
          </button>
        )}

        <button type="button" className="sb-brand csb-brand" onClick={() => go('/academy/overview')} title={tr("ChessNexus Academy")}>
          <img src="/logo.png" alt="Chess Nexus" className="sb-brand-logo" width="88" height="76" />
          {showLabels && <span className="csb-tag">{tr('Academy')}</span>}
        </button>
        <div className="sb-rule" aria-hidden="true" />

        <nav className="sb-nav">
          {isOwner && NAV.map(item => {
            const badge = item.path === '/academy/coaches' && pending > 0 ? pending : null;
            return (
              <button
                key={item.path}
                type="button"
                className="sb-item"
                aria-current={isActive(item.path) ? 'page' : undefined}
                onClick={() => go(item.path)}
                title={badge ? tr('{label} — {n} waiting', { label: item.label, n: badge }) : item.label}
              >
                <span className="sb-icon asb-icon" aria-hidden="true">
                  {item.icon}
                  {badge != null && <span className="sb-badge is-warning">{badge}</span>}
                </span>
                {showLabels && <span className="sb-label">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sb-foot">
          {/* A "coach too" owner can hop to their coach workspace; a manage-only
              owner sees "Back to app" instead. */}
          {isOwner && (
            <div className="sb-dock csb-dock">
              {usesCoachingTools ? (
                <button type="button" className="csb-back" onClick={() => leave('/coach/dashboard')} title={tr('Coach tools')}>
                  {I.coach}
                  {showLabels && <span>{tr('Coach tools')}</span>}
                </button>
              ) : (
                <button type="button" className="csb-back" onClick={() => leave('/dashboard')} title={tr('Back to the main app')}>
                  {I.back}
                  {showLabels && <span>{tr('Main app')}</span>}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
