import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Sidebar from './Sidebar';
import CoachSidebar from './CoachSidebar';
import AcademySidebar from './AcademySidebar';
import StudyPuzzleSidebar from './StudyPuzzleSidebar';
import Footer from './Footer';
import FeedbackPromptGate from './FeedbackPromptGate';
import ChatToasts from './ChatToasts';
import CoachVerificationGate from './CoachVerificationGate';
import CoachTour from './coach/CoachTour';
import './UserLayout.css';
import { t as tr } from '../i18n/LanguageContext';

// Pages that use the slim 60px icon rail instead of the 170px main sidebar,
// because they need the horizontal room.
const NARROW_SIDEBAR_PATHS = [];

// Pages that hide the sidebar entirely on desktop, because they lay out their own
// full-width workspace (e.g. the Healthy Mix board + side cards). The mobile
// hamburger still works, so the sidebar stays reachable at every size.
//
// My Coach is here rather than on the narrow rail: the rail cost 60px across
// the whole page for navigation the student rarely needs mid-lesson, and the
// page has its own tabs. It carries a "Back to dashboard" button instead, which
// is the one thing they actually leave this page to do.
const HIDDEN_SIDEBAR_PATHS = ['/training/healthy-mix', '/my-coach'];
// Same, for routes with an id in them. The coach's student page is a wide
// two-column report built for the full laptop width; beside the 170px coach
// sidebar its columns wrap. It has its own "Back to students" button. A Study
// Duel room (/study/duel/ABC123) needs the full width for its board.
const HIDDEN_SIDEBAR_PATTERNS = [/^\/coach\/students\/[^/]+\/?$/, /^\/study\/duel\/[A-Za-z0-9]{6}\/?$/];

// Pages that place the app menu in their own fixed bar rather than using the
// floating ☰. They open the sidebar with an 'open-app-sidebar' event.
const SELF_MENU_PATHS = ['/my-coach'];

export default function UserLayout({ children, showFooter = true }) {
  const { user } = useAuth();
  const location = useLocation();
  const [isMobile, setIsMobile] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Hide the floating hamburger while scrolling DOWN, bring it back on the first
  // scroll UP. It is the only control that opens the sidebar on mobile, so it
  // cannot simply scroll away for good — but pinned at all times it sat on top
  // of the page content the user is trying to read.
  const [menuHidden, setMenuHidden] = useState(false);
  // Red dot on the mobile ☰ when a chat message arrives: on a phone the
  // sidebar's unread badge is inside the closed drawer, so nothing else shows.
  // Cleared once they open the menu or the chat page.
  const [newMsgDot, setNewMsgDot] = useState(false);

  useEffect(() => {
    // Only meaningful where the button exists; the listener is cheap and
    // passive, and the state simply stays false on desktop.
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;                       // coalesce to one check per frame
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const delta = y - last;
        // Ignore sub-pixel jitter and rubber-band bounce at the very top.
        if (Math.abs(delta) < 6) return;
        if (y < 60) setMenuHidden(false);      // near the top: always visible
        else setMenuHidden(delta > 0);         // down = hide, up = show
        last = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // Never leave the button hidden behind an open sidebar overlay.
  useEffect(() => {
    if (isSidebarOpen) { setMenuHidden(false); setNewMsgDot(false); }
  }, [isSidebarOpen]);

  useEffect(() => {
    if (location.pathname.startsWith('/chat')) setNewMsgDot(false);
  }, [location.pathname]);

  // Inside the coaching workspace, show the dedicated coach sidebar instead of
  // the main one. Onboarding is excluded — you're not a coach yet there.
  const inCoachArea = location.pathname.startsWith('/coach/') &&
    location.pathname !== '/coach/onboarding';

  // Academy workspace gets its own dedicated sidebar.
  const inAcademyArea = location.pathname.startsWith('/academy/');

  // NOTE: the "no-tools academy owner → academy" redirect used to live here, but
  // it raced with CoachDashboard's own redirect and made the page flip. It now
  // lives in CoachRoute (App.jsx), which resolves it once before rendering.

  // Slim icon rail on cramped pages. It renders its own fixed 60px bar (and its
  // own hamburger on mobile portrait), so it needs no onNavigate.
  // The slim rail exists to give My Coach's nine tabs horizontal room on a
  // DESKTOP. On mobile there is no rail beside the content anyway — it is an
  // overlay — so the page should use the SAME sidebar and floating ☰ as the
  // dashboard, rather than the rail's own top-right burger.
  const useNarrowSidebar =
    NARROW_SIDEBAR_PATHS.includes(location.pathname) && !(isMobile && !isLandscape);

  // Hide the persistent sidebar on these pages (desktop + landscape). On mobile
  // portrait the hamburger + overlay below still render, so it stays accessible.
  // Master Games / the repertoire builder with the Masters DB open (?db=1): the
  // explorer card takes the sidebar's place on the left of the board.
  const mastersDbOpen = (location.pathname === '/master-games' || location.pathname === '/repertoire')
    && new URLSearchParams(location.search).get('db') === '1';
  const hideSidebar = HIDDEN_SIDEBAR_PATHS.includes(location.pathname)
    || HIDDEN_SIDEBAR_PATTERNS.some(re => re.test(location.pathname))
    || mastersDbOpen;
  const selfMenu = SELF_MENU_PATHS.includes(location.pathname);

  const renderSidebar = (onNavigate) =>
    useNarrowSidebar
      ? <StudyPuzzleSidebar />
      : inAcademyArea
        ? <AcademySidebar onNavigate={onNavigate} />
        : inCoachArea
          ? <CoachSidebar onNavigate={onNavigate} />
          : <Sidebar user={user} onNavigate={onNavigate} />;

  // A page can render the app menu in its OWN fixed bar instead of relying on
  // the floating ☰ — My Coach does this, because a floating burger plus the
  // page's own tab burger meant two identical icons with different jobs.
  useEffect(() => {
    const open = () => setIsSidebarOpen(true);
    window.addEventListener('open-app-sidebar', open);
    return () => window.removeEventListener('open-app-sidebar', open);
  }, []);

  // Detect screen size changes
  useEffect(() => {
    const checkScreenSize = () => {
      const mobile = window.innerWidth <= 1024; // Increased to include tablets
      const landscape = window.innerHeight < window.innerWidth && window.innerWidth <= 1024;
      setIsMobile(mobile);
      setIsLandscape(landscape);
      // Auto-close sidebar on mobile when resizing to desktop
      if (!mobile) {
        setIsSidebarOpen(false);
      }
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    window.addEventListener('orientationchange', checkScreenSize);
    
    return () => {
      window.removeEventListener('resize', checkScreenSize);
      window.removeEventListener('orientationchange', checkScreenSize);
    };
  }, []);

  return (
    <div className="user-layout-container">
      {/* Fixed-position message toasts (desktop only; the component no-ops on
          narrow screens). Mounted at the layout root so a card can appear on any
          in-app page, not just the chat page. */}
      <ChatToasts onNewMessage={() => setNewMsgDot(true)} />
      <div className="user-content-wrapper">
        <>
          {/* The narrow rail renders itself at every size — including its own
              hamburger + overlay on mobile portrait — so it opts out of the
              layout's mobile chrome below. */}
          {useNarrowSidebar ? renderSidebar() : (
            <>
              {/* Desktop Sidebar or Landscape Mode Sidebar (always visible) */}
              {(!isMobile || isLandscape) && !hideSidebar && renderSidebar()}

              {/* Mobile Portrait Sidebar Overlay */}
              {isMobile && !isLandscape && isSidebarOpen && (
                <>
                  <div
                    className="sidebar-overlay"
                    onClick={() => setIsSidebarOpen(false)}
                  />
                  <div className="sidebar-mobile">
                    {renderSidebar(() => setIsSidebarOpen(false))}
                  </div>
                </>
              )}

              {/* Floating Hamburger Button - Only show when sidebar is closed.
                  Pages in SELF_MENU_PATHS render the app menu inside their own
                  fixed header instead, so it is not shown there. */}
              {isMobile && !isLandscape && !isSidebarOpen && !selfMenu && (
                <button
                  className={`ui-menu-btn${menuHidden ? ' is-hidden' : ''}`}
                  onClick={() => setIsSidebarOpen(true)}
                  aria-label={tr("Open menu")}
                >
                  ☰
                  {newMsgDot && <span className="ui-menu-dot" aria-hidden="true" />}
                </button>
              )}
            </>
          )}

          <div className={`user-main-content ${hideSidebar ? 'no-sidebar' : 'with-sidebar'} ${useNarrowSidebar ? 'narrow-sidebar' : ''} ${isMobile ? 'mobile' : 'desktop'} ${isLandscape ? 'landscape' : ''}`}>
            {/* Coach + academy areas: one-time verification fee — "days left" bar,
                then a pay screen once the 7 days are over. Students never see it. */}
            {(inCoachArea || inAcademyArea)
              ? <CoachVerificationGate>{children}</CoachVerificationGate>
              : children}
            {/* Guided coach tour — idle unless started (welcome card closed,
                or Help → Take the tour); resumes across the pages it visits. */}
            {inCoachArea && <CoachTour />}
          </div>
        </>
      </div>
      {showFooter !== false && <Footer />}
      {/* First-session feedback prompt (self-gating: shows once, ~3 min in, to new
          signups and guests). Mounted here so it can appear on any in-app page. */}
      <FeedbackPromptGate />
    </div>
  );
}