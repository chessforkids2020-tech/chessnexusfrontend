// components/coach/CoachTour.jsx
//
// A short guided tour of how a coach manages students, page by page:
//   intro → Dashboard (Add student) → Attendance (Students tab) → Batches →
//   Classroom (create, or "waiting for review") → Schedule (add class, then
//   holidays) → done, with "Book a call with the team".
//
// STARTS: once per coach account (server flag coachProfile.tourSeenAt, any
// device) — right after the one-time welcome / verification card closes, or,
// for coaches who never get that card (existing / paid coaches), on their next
// visit to the coach area (CoachVerificationGate fires autoStartCoachTour).
// Any time from Help → "Take the tour". Waits while the dashboard's one-time
// "you're verified" pop-up is open, so the two never stack.
//
// STATE lives in localStorage, scoped by user id (coaches log into several
// accounts on one browser), because every route mounts its own UserLayout and
// this component re-mounts on each page the tour visits.
//
// TARGETS are elements marked data-tour="…" on each page. The tour waits for
// the element to appear (pages load their data first); if it never does, the
// step is shown as a centred card so the tour never gets stuck.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../api';
import BookDemoModal from '../BookDemoModal';
import './CoachTour.css';
import { t as tr } from '../../i18n/LanguageContext';

export const COACH_TOUR_START_EVENT = 'coach-tour:start';
export const startCoachTour = () => window.dispatchEvent(new Event(COACH_TOUR_START_EVENT));
// The one-time automatic start. Ignored if this account's tour already ran in
// this page load or is in progress (the gate re-mounts on every page).
export const autoStartCoachTour = () =>
  window.dispatchEvent(new CustomEvent(COACH_TOUR_START_EVENT, { detail: { auto: true } }));
const autoStartedFor = new Set();   // module-level: survives page re-mounts
// One-time pop-ups the tour waits behind (dashboard "you're verified").
const BLOCKING_POPUPS = '.coach-verified-modal';

const keyFor = (uid) => `coachTour:${uid}`;
const FIND_TIMEOUT_MS = 6000;

// `variants`: the first whose target exists on the page is used (Classroom has
// two states). A step without a target is a centred card.
const STEPS = [
  {
    path: null,
    title: tr("Let us show you around"),
    body: tr("A small tour of how to manage your students in Chess Nexus. It takes about a minute."),
    ok: tr("Show me"),
  },
  {
    path: '/coach/dashboard',
    variants: [{ target: 'add-student' }],
    title: tr("1. Add your students"),
    body: tr("Click Add student and enter your student's username. This sends your request to the student — they accept it from their account."),
  },
  {
    path: '/coach/attendance',
    variants: [{ target: 'attendance-students' }],
    title: tr("2. Enroll them in attendance"),
    body: tr("Once a student accepts your request, they appear here under Students. Enroll them to track their classes, attendance and fees."),
  },
  {
    path: '/coach/batches',
    variants: [{ target: 'batches-new' }],
    title: tr("3. Group them into batches"),
    body: tr("Create batches like \"Beginners · Batch A\". Then you can assign homework, courses and class times to a whole batch at once."),
  },
  {
    path: '/coach/live',
    variants: [
      {
        target: 'live-pending',
        body: tr("This is your live classroom. Our team is reviewing your coach request — once the team approves it, you create your classroom here."),
      },
      {
        target: 'live-create',
        body: tr("This is your live classroom. Create a classroom here — it gets a permanent link you share with your batch."),
      },
    ],
    title: tr("4. Your live classroom"),
  },
  {
    path: '/coach/schedule',
    variants: [{ target: 'schedule-add' }],
    title: tr("5. Schedule your classes"),
    body: tr("Enter your class day and time in your own time zone. Students in other countries automatically see the class in their own day and time."),
  },
  {
    path: '/coach/schedule',
    variants: [{ target: 'schedule-holidays' }],
    title: tr("6. Holidays"),
    body: tr("Mark holidays here. Your students are notified, and those days show as holidays on their calendar."),
  },
  {
    path: null,
    final: true,
    title: tr("🎉 Everything is set!"),
    body: tr("Want to know more about how coaching works on Chess Nexus? Book a call with our team — we'll walk you through it."),
  },
];

function readState(uid) {
  try { return JSON.parse(localStorage.getItem(keyFor(uid)) || 'null'); } catch { return null; }
}
function writeState(uid, st) {
  try {
    if (st) localStorage.setItem(keyFor(uid), JSON.stringify(st));
    else localStorage.removeItem(keyFor(uid));
  } catch { /* storage blocked — the tour just won't resume */ }
}

export default function CoachTour() {
  const { user } = useAuth();
  const uid = user?._id || user?.id || null;
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [stepIdx, setStepIdx] = useState(() => (uid ? readState(uid)?.step ?? null : null));
  const [rect, setRect] = useState(null);         // target's box, viewport coords
  const [variant, setVariant] = useState(null);   // the variant whose target was found
  // Which step the target search has FINISHED for (found or timed out). Until it
  // matches stepIdx nothing is drawn, so a step never flashes as a centred card
  // before its target is found.
  const [searchedIdx, setSearchedIdx] = useState(null);
  const [demoOpen, setDemoOpen] = useState(false);

  // Re-read when the account changes (shared browser, several coaches).
  useEffect(() => { setStepIdx(uid ? readState(uid)?.step ?? null : null); }, [uid]);

  const goTo = useCallback((i) => {
    if (!uid) return;
    if (i == null || i >= STEPS.length) { writeState(uid, null); setStepIdx(null); return; }
    writeState(uid, { step: i });
    setStepIdx(i);
  }, [uid]);

  // Start (welcome card closed, or Help → Take the tour).
  useEffect(() => {
    const on = (e) => {
      if (!uid) return;
      if (e?.detail?.auto) {
        if (autoStartedFor.has(uid) || readState(uid)) return;
      }
      autoStartedFor.add(uid);
      goTo(0);
      // Remember on the account so it never auto-starts again, on any device.
      api.post('/api/coach/tour-seen').catch(() => {});
    };
    window.addEventListener(COACH_TOUR_START_EVENT, on);
    return () => window.removeEventListener(COACH_TOUR_START_EVENT, on);
  }, [goTo, uid]);

  const step = stepIdx != null ? STEPS[stepIdx] : null;

  // Pause (draw nothing) while a one-time pop-up such as "you're verified" is
  // open; carry on where we were once the coach closes it.
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (stepIdx == null) { setPaused(false); return; }
    const check = () => setPaused(!!document.querySelector(BLOCKING_POPUPS));
    check();
    const id = setInterval(check, 300);
    return () => clearInterval(id);
  }, [stepIdx]);

  // Take the coach to the step's page.
  useEffect(() => {
    if (step?.path && pathname !== step.path) navigate(step.path);
  }, [step, pathname, navigate]);

  // Find the step's target once we are on its page.
  useEffect(() => {
    setRect(null); setVariant(null);
    if (stepIdx == null) return;
    if (!step.variants) { setSearchedIdx(stepIdx); return; }   // centred card, nothing to find
    if (pathname !== step.path) return;                      // still navigating
    let alive = true;
    let timer = 0;
    const t0 = Date.now();
    const look = () => {
      if (!alive) return;
      for (const v of step.variants) {
        const el = document.querySelector(`[data-tour="${v.target}"]`);
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          setVariant(v);
          setSearchedIdx(stepIdx);
          return;
        }
      }
      // Never found (page changed shape, failed to load): show a centred card
      // rather than leaving the coach stuck on a dimmed page.
      if (Date.now() - t0 > FIND_TIMEOUT_MS) { setSearchedIdx(stepIdx); return; }
      timer = setTimeout(look, 150);
    };
    look();
    return () => { alive = false; clearTimeout(timer); };
  }, [step, stepIdx, pathname]);

  // Keep the spotlight on the target while the page scrolls / resizes / reflows.
  useLayoutEffect(() => {
    if (!variant) return;
    let raf = 0;
    const measure = () => {
      const el = document.querySelector(`[data-tour="${variant.target}"]`);
      if (!el) { setRect(null); return; }
      const r = el.getBoundingClientRect();
      setRect(prev => (prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height)
        ? prev : { top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const loop = () => { measure(); raf = requestAnimationFrame(loop); };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [variant]);

  // Escape skips the tour.
  useEffect(() => {
    if (!step) return;
    const onKey = (e) => { if (e.key === 'Escape') goTo(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, goTo]);

  if (demoOpen) return <BookDemoModal open onClose={() => setDemoOpen(false)} />;
  if (!step || paused) return null;
  // Still navigating, or the page is still loading its target: show nothing yet.
  if (searchedIdx !== stepIdx || (step.path && pathname !== step.path)) return null;

  const body = variant?.body || step.body;
  const total = STEPS.length - 2;            // numbered steps (intro + final excluded)
  const PAD = 6;
  const spot = rect && {
    top: rect.top - PAD, left: rect.left - PAD,
    width: rect.width + PAD * 2, height: rect.height + PAD * 2,
  };

  // Card below the target if it fits, else above; centred when there is no target.
  const vw = window.innerWidth, vh = window.innerHeight;
  const CARD_W = Math.min(340, vw - 24);
  let cardStyle = { width: CARD_W };
  let arrow = null;
  if (spot) {
    const CARD_H = 200;                      // generous estimate of the card's height
    const left = Math.max(12, Math.min(spot.left + spot.width / 2 - CARD_W / 2, vw - CARD_W - 12));
    const ax = Math.max(left + 18, Math.min(spot.left + spot.width / 2, left + CARD_W - 18)) - left;
    if (spot.top + spot.height + 14 + CARD_H < vh) {
      cardStyle = { ...cardStyle, left, top: spot.top + spot.height + 14 };
      arrow = { side: 'top', x: ax };
    } else if (spot.top - 14 - CARD_H > 0) {
      cardStyle = { ...cardStyle, left, bottom: vh - spot.top + 14 };
      arrow = { side: 'bottom', x: ax };
    } else {
      // Target taller than the space around it (e.g. the schedule form): pin
      // the card to the bottom of the screen, over the target, no arrow.
      cardStyle = { ...cardStyle, left, bottom: 16 };
    }
  }

  return createPortal(
    <div className="ctour-layer" role="dialog" aria-modal="true" aria-labelledby="ctour-title">
      {spot
        ? <div className="ctour-spot" style={spot} />
        : <div className="ctour-dim" />}
      <div className={`ctour-card${spot ? '' : ' is-center'}`} style={cardStyle}>
        {arrow && <span className={`ctour-arrow is-${arrow.side}`} style={{ left: arrow.x }} aria-hidden="true" />}
        {stepIdx > 0 && !step.final && (
          <div className="ctour-count">{tr("Step {n} of {total}", { n: stepIdx, total })}</div>
        )}
        <h3 id="ctour-title" className="ctour-title">{step.title}</h3>
        <p className="ctour-body">{body}</p>
        <div className="ctour-actions">
          {step.final ? (
            <>
              <button type="button" className="ctour-skip" onClick={() => goTo(null)}>{tr("Finish")}</button>
              <button type="button" className="ctour-ok" onClick={() => { goTo(null); setDemoOpen(true); }}>
                {tr("📅 Book a call with the team")}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ctour-skip" onClick={() => goTo(null)}>{tr("Skip tour")}</button>
              <button type="button" className="ctour-ok" onClick={() => goTo(stepIdx + 1)} autoFocus>
                {step.ok || tr("OK")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
