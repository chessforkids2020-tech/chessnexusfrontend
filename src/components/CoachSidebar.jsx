// components/CoachSidebar.jsx
// Dedicated sidebar for the /coach/* workspace. Replaces the main Sidebar while
// a coach is inside their coaching area (swapped in by UserLayout). Mirrors the
// main sidebar's look (170px, cyan accent, Poppins) so it feels native.
import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { t as tr } from '../i18n/LanguageContext';

const NAV = [
  { icon: '🏠', label: tr('Dashboard'),   path: '/coach/dashboard' },
  { icon: '📝', label: tr('Assignments'), path: '/coach/assignments' },
  { icon: '📚', label: tr('Courses'),     path: '/coach/courses' },
  { icon: '📖', label: tr('Library'),     path: '/coach/library' },
  { icon: '👥', label: tr('Batches'),     path: '/coach/batches' },
  { icon: '📅', label: tr('Schedule'),    path: '/coach/schedule' },
  { icon: '🎯', label: tr('Activities'),  path: '/coach/activities' },
  { icon: '📋', label: tr('Attendance'),  path: '/coach/attendance' },
  { icon: '🏆', label: tr('Leaderboard'), path: '/coach/leaderboard' },
];

// Live Class is host-only (the 2 allowed accounts). Appended conditionally below.
const LIVE_NAV = { icon: '🔴', label: tr('Classroom'), path: '/coach/live' };
// Academy entry — the academy MANAGEMENT area, so it is for the academy head
// (owner) only. Every page under /academy/* is wrapped in AcademyGate, which
// redirects a non-owner back to /coach/dashboard: showing this to an ordinary
// member coach gave them a tab that bounced them straight back where they came
// from. A member coach is a normal coach — the academy is an overlay over their
// account, not somewhere they manage.
const ACADEMY_NAV = { icon: '🏛️', label: tr('Academy'), path: '/academy/dashboard' };
// A MEMBER coach still has no management area, but they do have one academy
// page: the academy-wide activities their own students get pulled into. That
// page uses AcademyMemberGate (not AcademyGate), so this entry lands rather
// than bouncing. Without it a head could schedule an event across a coach's
// class and the coach would have no way to see it existed.
const ACADEMY_ACTIVITIES_NAV = { icon: '🏛️', label: tr('Academy'), path: '/academy/activities' };

export default function CoachSidebar({ onNavigate }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { canHostLiveClassroom: authCanHost, isAdmin } = useAuth();
  // Plan/status state → drives the bottom button AND the Classroom entry. We fetch
  // /api/coach/status fresh below.
  const [plan, setPlan] = useState(null);
  // Show the Classroom entry to any COACH — verified OR pending-verification — so an
  // unverified coach can click it and see the friendly "verification in progress"
  // screen (rather than the entry being invisible). We only hide it for confirmed
  // non-coaches. hostState: 'yes' | 'pending' | 'no'. Default to showing during load
  // (this sidebar only renders for coaches) to avoid the "hidden until reload" race.
  const hostState = plan?.liveClassroomHostState;
  const showClassroom = isAdmin || authCanHost || (hostState ? hostState !== 'no' : true);
  // Academy membership (drives the Academy nav entry).
  const [academy, setAcademy] = useState(null); // { academy, role, status, isOwner } | null
  // Owner only — must match AcademyGate in App.jsx, which is what actually
  // guards the destination.
  const isAcademyOwner = !!(academy?.academy && academy?.status === 'active' && academy?.isOwner);
  // An active member who is NOT the owner: no management area, but they do get
  // the academy activities page.
  const isAcademyMember = !!(academy?.academy && academy?.status === 'active' && !academy?.isOwner);
  let navItems = showClassroom ? [...NAV, LIVE_NAV] : [...NAV];
  if (isAcademyOwner) navItems = [...navItems, ACADEMY_NAV];
  else if (isAcademyMember) navItems = [...navItems, ACADEMY_ACTIVITIES_NAV];
  // Students online (mirrors the main sidebar's "friends online").
  const [onlineStudents, setOnlineStudents] = useState([]);
  const [showOnline, setShowOnline] = useState(false);
  const onlineBtnRef = useRef(null);
  const onlineDisabled = useRef(false);

  useEffect(() => {
    let alive = true;
    api.get('/api/coach/status')
      .then(r => { if (alive) setPlan(r.data || null); })
      .catch(() => {});
    // Academy membership (for the Academy nav entry).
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
        // Disable polling if the endpoint isn't available on this backend.
        if (err?.response?.status === 404) onlineDisabled.current = true;
      }
    };
    fetchOnline();
    const id = setInterval(fetchOnline, 45000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const go = (path) => { navigate(path); if (onNavigate) onNavigate(); };
  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  // "Upgrade" for free coaches (or lapsed → downgraded); "Manage plan" otherwise.
  // Admins/elite/privileged/comped NEVER see an upgrade prompt — they already have
  // full access (the admin built the app; showing them "Upgrade" is absurd).
  const planId = plan?.coachSubscription?.plan;
  const isFree = !plan || planId === 'free' || planId === 'trial' || plan?.access?.downgraded;
  const reason = plan?.access?.reason;
  // 'promo' = COACH FREE PROMO (every coach on the full plan free) — nothing to upgrade to.
  const isPrivileged = isAdmin || reason === 'privileged' || reason === 'elite_free' || reason === 'comped' || reason === 'promo';
  // Academy-sponsored coaches don't buy their own plan — hide upgrade/manage.
  const sponsoredByAcademy = !!plan?.coachSubscription?.sponsoredByAcademy;
  const upgradeLabel = (isPrivileged || sponsoredByAcademy) ? null : (isFree ? tr('⚡ Upgrade') : tr('💳 Manage plan'));

  return (
    <div style={styles.sidebar}>
      <div style={styles.content}>
        {/* Brand */}
        <div style={styles.brand} onClick={() => go('/coach/dashboard')} title={tr("ChessNexus Coach")}>
          {/* The twin-knight mark. Without it the wordmark was just two words in
              the nav font and read as a heading rather than a brand. */}
          <img src="/logo- no name.png" alt="" style={styles.brandLogo} />
          <span style={styles.brandWords}>
            <span style={styles.brandText}>{tr("CHESSNEXUS")}</span>
            <span style={styles.brandSub}>{tr("Coach")}</span>
          </span>
        </div>

        <div style={styles.separator} />

        {/* Nav */}
        <nav style={styles.navMenu}>
          {navItems.map(item => {
            const active = isActive(item.path);
            return (
              <div
                key={item.path}
                style={active ? styles.navItemActive : styles.navItem}
                onClick={() => go(item.path)}
                onMouseEnter={(e) => { if (!active) { e.currentTarget.style.background = 'var(--color-accent-a12)'; e.currentTarget.style.color = 'var(--color-accent)'; } }}
                onMouseLeave={(e) => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--color-text)'; } }}
              >
                <span style={styles.navIcon}>{item.icon}</span>
                <span style={styles.navLabel}>{item.label}</span>
              </div>
            );
          })}
        </nav>

        {/* Footer: online + back-to-app in one card, then a slim upgrade link */}
        <div style={styles.footer}>
          <div style={styles.separator} />

          {/* One card, split left/right: Students online · Back to app */}
          <div style={styles.footerCard}>
            <div
              ref={onlineBtnRef}
              style={styles.footerHalf}
              onClick={() => setShowOnline(v => !v)}
              title={onlineStudents.length > 0 ? tr("{length} student{v1} online — click to see who", { length: onlineStudents.length, v1: onlineStudents.length === 1 ? '' : 's' }) : 'No students online'}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(34,197,94,0.10)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 'var(--radius-pill)', flexShrink: 0,
                background: onlineStudents.length > 0 ? 'var(--color-success)' : 'var(--color-text-faint)',
                boxShadow: onlineStudents.length > 0 ? '0 0 6px var(--color-success)' : 'none' }} />
              <span>👥 {onlineStudents.length}</span>
            </div>

            <div style={styles.footerDivider} />

            <div
              style={styles.footerHalf}
              onClick={() => go('/dashboard')}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-white-a07)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
              title={tr("Back to the main app")}
            >
              <span>{tr("← Back")}</span>
            </div>
          </div>

          {upgradeLabel && (
            <button
              style={styles.upgradeBtn}
              onClick={() => go('/coach/subscription')}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-accent-a12)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              {upgradeLabel}
            </button>
          )}
        </div>
      </div>

      {/* Students-online panel — anchored above the button */}
      {showOnline && (() => {
        const rect = onlineBtnRef.current?.getBoundingClientRect();
        if (!rect) return null;
        return createPortal(
          <>
            <div onClick={() => setShowOnline(false)}
              style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'transparent' }} />
            <div style={{
              position: 'fixed', bottom: window.innerHeight - rect.top + 8, left: rect.left,
              width: 'max-content', minWidth: 240, maxWidth: 320,
              background: 'var(--color-bg)', border: '1px solid rgba(34,197,94,0.3)',
              borderRadius: 'var(--radius-lg)', boxShadow: '0 -8px 32px var(--color-black-a65)', zIndex: 9999,
              backdropFilter: 'blur(16px)', maxHeight: '60vh', overflowY: 'auto', padding: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--color-white-a07)' }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 'var(--radius-pill)', background: 'var(--color-success)', boxShadow: '0 0 6px var(--color-success)' }} />
                  {tr("Students online")} <span style={{ color: 'var(--color-success)', fontWeight: 800 }}>{onlineStudents.length}</span>
                </span>
                <button onClick={() => setShowOnline(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', fontSize: 15 }} title={tr("Close")}>✕</button>
              </div>
              {onlineStudents.length === 0 ? (
                <div style={{ color: 'var(--color-text-faint)', fontSize: 13, textAlign: 'center', padding: '18px 4px' }}>
                  {tr("None of your students are online right now.")}
                </div>
              ) : (
                onlineStudents.map(s => (
                  <div key={s._id}
                    onClick={() => { setShowOnline(false); go('/coach/dashboard'); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--color-white-a04)', border: '1px solid var(--color-white-a07)', borderRadius: 'var(--radius-md)', padding: '9px 11px', marginBottom: 8, cursor: 'pointer' }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(34,197,94,0.4)'; e.currentTarget.style.background = 'rgba(34,197,94,0.08)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--color-white-a07)'; e.currentTarget.style.background = 'var(--color-white-a04)'; }}
                    title={s.groupTag ? `Batch: ${s.groupTag}` : ''}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: 'var(--radius-pill)', background: 'var(--color-success)', boxShadow: '0 0 5px var(--color-success)', flexShrink: 0 }} />
                    {s.profilePhotoUrl
                      ? <img src={s.profilePhotoUrl} alt="" style={{ width: 26, height: 26, borderRadius: 'var(--radius-pill)', objectFit: 'cover', flexShrink: 0 }} />
                      : <span style={{ width: 26, height: 26, borderRadius: 'var(--radius-pill)', background: 'rgba(34,197,94,0.2)', color: '#86efac', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{(s.displayName || '?').charAt(0).toUpperCase()}</span>}
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.displayName}</span>
                  </div>
                ))
              )}
            </div>
          </>,
          document.body
        );
      })()}
    </div>
  );
}

const baseItem = {
  display: 'flex', alignItems: 'center', gap: '10px',
  padding: '7px 12px 7px 10px', color: 'var(--color-text)', cursor: 'pointer',
  borderRadius: 'var(--radius-lg)', transition: 'all 0.2s ease', fontSize: '14px',
  fontWeight: 500, fontFamily: "'Poppins', sans-serif",
  whiteSpace: 'nowrap', overflow: 'hidden', background: 'transparent',
  border: '1px solid transparent',
};

const styles = {
  sidebar: {
    width: '170px', background: 'var(--color-bg)', position: 'fixed',
    top: 0, left: 0, height: '100vh', boxShadow: '2px 0 20px var(--color-black-a50)',
    zIndex: 100, display: 'flex', flexDirection: 'column',
    fontFamily: "'Poppins', sans-serif", borderRight: '1px solid var(--color-white-a04)',
    backdropFilter: 'blur(10px)',
  },
  content: { display: 'flex', flexDirection: 'column', height: '100%', padding: '20px 0', position: 'relative' },
  // ONE line instead of two stacked serif lines. The old wordmark cost 47px of
  // vertical space on a rail that has to carry eleven nav items; Poppins is
  // both narrower than Georgia at the same size and already this sidebar's
  // family, so the brand now reads as part of the UI rather than a masthead.
  brand: {
    display: 'flex', alignItems: 'center', gap: '8px',
    padding: '0 12px 2px', cursor: 'pointer', lineHeight: 1.1,
  },
  // The mark does the identifying, so the type can stay small. 26px keeps the
  // whole lockup near the height of one nav row.
  brandLogo: {
    width: '32px', height: '28px', objectFit: 'contain', flexShrink: 0,
    filter: 'brightness(1.35) contrast(1.1) drop-shadow(0 0 6px var(--color-accent-a30))',
  },
  brandWords: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  // Orbitron is already loaded for the app and is a display face - it reads as
  // a logotype at 11px where Poppins just read as small text.
  brandText: {
    fontFamily: "'Orbitron', 'Poppins', sans-serif",
    fontSize: '11px', fontWeight: 800, letterSpacing: '0.5px',
    background: 'linear-gradient(135deg, var(--color-accent) 0%, var(--color-accent-2) 100%)',
    WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent',
    whiteSpace: 'nowrap',
  },
  brandSub: {
    fontFamily: "'Poppins', sans-serif",
    fontSize: '10px', fontWeight: 600, letterSpacing: '2.4px',
    textTransform: 'uppercase',
    color: 'var(--color-text-faint)',
    marginTop: '1px',
  },
  separator: {
    height: '1px', margin: '8px 12px',
    background: 'linear-gradient(90deg, transparent, var(--color-accent-a30), transparent)',
  },
  inviteBanner: { margin: '0 10px 8px', padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-a12)', border: '1px solid var(--color-warning-a30)' },
  inviteText: { fontSize: 12, color: 'var(--color-warning)', fontWeight: 600, marginBottom: 8, lineHeight: 1.35 },
  inviteBtns: { display: 'flex', gap: 6 },
  inviteAccept: { flex: 1, padding: '5px 0', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--color-success)', color: '#04211d', fontWeight: 700, fontSize: 12, cursor: 'pointer' },
  inviteDecline: { flex: 1, padding: '5px 0', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-white-a13)', background: 'transparent', color: 'var(--color-text-muted)', fontWeight: 600, fontSize: 12, cursor: 'pointer' },
  navMenu: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 10px', flex: 1, overflowY: 'auto' },
  navItem: baseItem,
  navItemActive: {
    ...baseItem, color: 'var(--color-accent)', fontWeight: 600,
    background: 'var(--color-accent-a15)', border: '1px solid var(--color-accent-a30)',
    boxShadow: '0 4px 12px var(--color-accent-a20)',
  },
  navIcon: { fontSize: '17px', flexShrink: 0, width: '20px', textAlign: 'center' },
  navLabel: { flex: 1, fontWeight: 600 },
  footer: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 10px', paddingBottom: '4px' },
  // Single card holding "Online" (left) + "Back to app" (right).
  footerCard: {
    display: 'flex', alignItems: 'stretch',
    background: 'var(--color-white-a04)', border: '1px solid var(--color-white-a07)',
    borderRadius: 'var(--radius-lg)', overflow: 'hidden',
  },
  footerHalf: {
    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
    padding: '7px 4px', cursor: 'pointer', color: 'rgba(226,232,240,0.82)',
    fontSize: '12px', fontWeight: 600, fontFamily: "'Poppins', sans-serif",
    whiteSpace: 'nowrap', transition: 'background 0.2s ease',
  },
  footerDivider: { width: '1px', background: 'var(--color-white-a07)' },
  // Slim outline link — no longer a big filled block that dominates the footer.
  upgradeBtn: {
    margin: 0, padding: '6px 10px',
    background: 'transparent', color: 'var(--color-accent)',
    border: '1px solid var(--color-accent-a40)', borderRadius: 'var(--radius-md)',
    fontSize: '12px', fontWeight: 700, fontFamily: "'Poppins', sans-serif",
    cursor: 'pointer', transition: 'background 0.2s ease',
  },
};
