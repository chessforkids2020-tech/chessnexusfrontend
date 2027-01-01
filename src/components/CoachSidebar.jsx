// components/CoachSidebar.jsx
// Dedicated sidebar for the /coach/* workspace. Replaces the main Sidebar while
// a coach is inside their coaching area (swapped in by UserLayout).
//
// Built on the main sidebar's classes (css/sidebar.css: .sb, .sb-item,
// .sb-icon, .sb-dock-btn, .sb-pop …) so it follows every App Theme and looks
// the same as the main app menu. Coach-only touches live in
// css/coach-sidebar.css (`csb-`). Same three states as the main sidebar:
//   .is-closed   phone/tablet portrait, menu not open
//   .is-rail     landscape ≤1024px, a 60px icon strip (tap to expand)
//   .is-overlay  expanded over the page (phone drawer / tapped-open rail)
import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { t as tr } from '../i18n/LanguageContext';
import UserAvatar from './UserAvatar';
import '../css/sidebar.css';
import '../css/coach-sidebar.css';

// Line icons (follow currentColor = the theme accent), same stroke as the main sidebar.
const line = (children) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const I = {
  home: line(<><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/><circle cx="12" cy="14" r="1.2" fill="currentColor"/></>),
  assign: line(<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3"/><path d="m9 13 2 2 4-4"/></>),
  courses: line(<><path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/></>),
  library: line(<><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></>),
  batches: line(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>),
  schedule: line(<><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></>),
  activities: line(<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></>),
  attendance: line(<><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></>),
  trophy: line(<><path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/></>),
  live: line(<><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4V8z"/></>),
  academy: line(<><path d="M3 21h18"/><path d="M5 21V10M19 21V10M9 21v-7M15 21v-7"/><path d="m2 10 10-6 10 6"/></>),
  students: line(<><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>),
  back: line(<><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></>),
};

const NAV = [
  { icon: I.home,       label: tr('Dashboard'),   path: '/coach/dashboard' },
  { icon: I.assign,     label: tr('Assignments'), path: '/coach/assignments' },
  { icon: I.courses,    label: tr('Courses'),     path: '/coach/courses' },
  { icon: I.library,    label: tr('Library'),     path: '/coach/library' },
  { icon: I.batches,    label: tr('Batches'),     path: '/coach/batches' },
  { icon: I.schedule,   label: tr('Schedule'),    path: '/coach/schedule' },
  { icon: I.activities, label: tr('Activities'),  path: '/coach/activities' },
  { icon: I.attendance, label: tr('Attendance'),  path: '/coach/attendance' },
  { icon: I.trophy,     label: tr('Leaderboard'), path: '/coach/leaderboard' },
];

// Live Class — shown to any coach (verified or pending) so an unverified coach
// can open it and see the "verification in progress" screen. Appended below.
const LIVE_NAV = { icon: I.live, label: tr('Classroom'), path: '/coach/live' };
// Academy entry — the academy MANAGEMENT area, for the academy head (owner)
// only. Every /academy/* page is wrapped in AcademyGate, which bounces a
// non-owner back to /coach/dashboard, so member coaches don't get the tab.
const ACADEMY_NAV = { icon: I.academy, label: tr('Academy'), path: '/academy/dashboard', match: '/academy' };

export default function CoachSidebar({ onNavigate }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { canHostLiveClassroom: authCanHost, isAdmin } = useAuth();

  // Rail state, same rules as the main Sidebar. Controlled by UserLayout on
  // phones (onNavigate given) → starts expanded as the drawer.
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
  // On phones UserLayout only mounts this inside its drawer, so it is always open there.
  const drawer = isMobile && !isLandscape && !!onNavigate;
  const collapsed = (isMobile || isLandscape) && !isExpanded && !drawer;
  const overlay = (isMobile || isLandscape) && (isExpanded || drawer);
  const showLabels = !collapsed;

  // Plan/status → the Classroom entry and the bottom upgrade link.
  const [plan, setPlan] = useState(null);
  const hostState = plan?.liveClassroomHostState;
  const showClassroom = isAdmin || authCanHost || (hostState ? hostState !== 'no' : true);
  const [academy, setAcademy] = useState(null); // { academy, role, status, isOwner } | null
  // Owner only — must match AcademyGate in App.jsx.
  const isAcademyOwner = !!(academy?.academy && academy?.status === 'active' && academy?.isOwner);
  let navItems = showClassroom ? [...NAV, LIVE_NAV] : [...NAV];
  if (isAcademyOwner) navItems = [...navItems, ACADEMY_NAV];

  // Students online (mirrors the main sidebar's "friends online").
  const [onlineStudents, setOnlineStudents] = useState([]);
  const [showOnline, setShowOnline] = useState(false);
  const onlineDisabled = useRef(false);

  useEffect(() => {
    let alive = true;
    api.get('/api/coach/status').then(r => { if (alive) setPlan(r.data || null); }).catch(() => {});
    api.get('/api/academy/me').then(r => { if (alive) setAcademy(r.data || null); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Poll which students are online (lastActivity < 5 min). Refresh every 45s.
  useEffect(() => {
    let alive = true;
    const fetchOnline = async () => {
      if (onlineDisabled.current) return;
      try {
        const r = await api.get('/api/coach/students/online');
        if (alive) setOnlineStudents(r.data?.students || []);
      } catch (err) {
        // Stop polling if the endpoint isn't available on this backend.
        if (err?.response?.status === 404) onlineDisabled.current = true;
      }
    };
    fetchOnline();
    const id = setInterval(fetchOnline, 45000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const leave = (path) => {
    navigate(path);
    if (isMobile || isLandscape) setIsExpanded(false);
    if (onNavigate) onNavigate();
  };
  // A collapsed rail's first tap expands it; once open, items navigate.
  const go = (path) => { if (collapsed) setIsExpanded(true); else leave(path); };
  const isActive = (item) => {
    const p = item.match || item.path;
    return location.pathname === p || location.pathname.startsWith(p + '/');
  };

  // "Upgrade" for free coaches (or lapsed → downgraded); "Manage plan" otherwise.
  // Admins/elite/privileged/comped/promo NEVER see an upgrade prompt.
  const planId = plan?.coachSubscription?.plan;
  const isFree = !plan || planId === 'free' || planId === 'trial' || plan?.access?.downgraded;
  const reason = plan?.access?.reason;
  const isPrivileged = isAdmin || reason === 'privileged' || reason === 'elite_free' || reason === 'comped' || reason === 'promo';
  const sponsoredByAcademy = !!plan?.coachSubscription?.sponsoredByAcademy;
  const upgradeLabel = (isPrivileged || sponsoredByAcademy) ? null : (isFree ? tr('⚡ Upgrade') : tr('💳 Manage plan'));

  const n = onlineStudents.length;

  return (
    <>
      <aside
        className={`sb csb${collapsed ? ' is-rail' : ''}${overlay ? ' is-overlay' : ''}`}
        aria-label={tr('Coach navigation')}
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

          <button type="button" className="sb-brand csb-brand" onClick={() => go('/coach/dashboard')} title={tr('ChessNexus Coach')}>
            <img src="/logo.png" alt="Chess Nexus" className="sb-brand-logo" width="88" height="76" />
          </button>
          <div className="sb-rule" aria-hidden="true" />

          <nav className="sb-nav">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                className="sb-item"
                aria-current={isActive(item) ? 'page' : undefined}
                onClick={() => go(item.path)}
                title={item.label}
              >
                <span className="sb-icon" aria-hidden="true">{item.icon}</span>
                {showLabels && <span className="sb-label">{item.label}</span>}
              </button>
            ))}
          </nav>

          <div className="sb-foot">
            {upgradeLabel && showLabels && (
              <button type="button" className="csb-upgrade" onClick={() => leave('/coach/subscription')}>
                {upgradeLabel}
              </button>
            )}
            <div className="sb-dock csb-dock">
              <button
                type="button"
                className={`sb-dock-btn is-friends${showOnline ? ' is-on' : ''}`}
                onClick={() => (collapsed ? setIsExpanded(true) : setShowOnline(v => !v))}
                title={n > 0 ? tr('{length} student{v1} online — click to see who', { length: n, v1: n === 1 ? '' : 's' }) : tr('No students online')}
                aria-label={tr('Students online')}
              >
                {I.students}
                {n > 0 && <span className="sb-badge is-success">{n}</span>}
              </button>
              <button
                type="button"
                className="csb-back"
                onClick={() => leave('/dashboard')}
                title={tr('Back to the main app')}
              >
                {I.back}
                {showLabels && <span>{tr('Main app')}</span>}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Students-online panel — opens above the dock (positions in coach-sidebar.css). */}
      {showOnline && createPortal(
        <>
          <div className="sb-backdrop" onClick={() => setShowOnline(false)} />
          <div className="sb-pop is-friends csb-pop" role="dialog" aria-label={tr('Students online')}>
            <div className="sb-pop-head">
              <span className="sb-pop-title">
                <span className="sb-live-dot" aria-hidden="true" />
                {tr('Students online')} <span className="sb-pop-count">{n}</span>
              </span>
              <button type="button" className="sb-pop-close" onClick={() => setShowOnline(false)} title={tr('Close')} aria-label={tr('Close')}>✕</button>
            </div>
            {n === 0 ? (
              <div className="sb-pop-empty">{tr('None of your students are online right now.')}</div>
            ) : (
              <div className="sb-scroll">
                {onlineStudents.map(s => (
                  <div
                    key={s._id}
                    className="sb-person"
                    data-tone="success"
                    onClick={() => { setShowOnline(false); leave('/coach/dashboard'); }}
                    title={s.groupTag ? `${tr('Batch')}: ${s.groupTag}` : ''}
                  >
                    <div className="sb-avatar-wrap">
                      <UserAvatar user={s} size={30} />
                      <span className="sb-avatar-dot" aria-hidden="true" />
                    </div>
                    <div className="sb-person-main">
                      <div className="sb-person-name">{s.displayName}</div>
                      <div className="sb-person-sub is-online">{s.groupTag || tr('● Online')}</div>
                    </div>
                    <span className="sb-person-go" aria-hidden="true">→</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>,
        document.body
      )}
    </>
  );
}
