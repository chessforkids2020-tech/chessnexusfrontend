// components/CoachVerificationGate.jsx
//
// THE 7-DAY RULE for the one-time coach verification fee (backend
// utils/protectionAccess.js, decided 2026-11-28):
//   • Live classroom needs the fee first (enforced on /coach/live itself).
//   • Every other coach tool is open for 7 days, then needs the fee too.
//
// Wraps the coach + academy areas (UserLayout):
//   unpaid, inside the 7 days → a slim "N days left" bar above the page
//   unpaid, 7 days over       → one screen: pay once to continue (nothing deleted)
//   paid / admin / not a coach → the page, untouched
//
// Students never pass through here — this only wraps /coach/* and /academy/*.
// Wording rule: never "free for 7 days" — the plan is Free; the FEE is due in 7 days.
import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../api';
import ProtectionFeeCard from './ProtectionFeeCard';
import CoachWelcomeNotice from './CoachWelcomeNotice';
import { startCoachTour, autoStartCoachTour } from './coach/CoachTour';
import './CoachVerificationGate.css';
import { t as tr } from '../i18n/LanguageContext';

// Pages that already show the pay card themselves (no bar), and that must stay
// reachable while locked so the coach/head can pay or edit their profile.
const CARD_PAGES = ['/coach/live', '/academy/billing'];
const OPEN_WHILE_LOCKED = ['/academy/billing', '/coach/profile'];

// Fired by ProtectionFeeCard after a successful payment.
const PROTECTION_PAID_EVENT = 'protection-paid';

export default function CoachVerificationGate({ children }) {
  const { pathname } = useLocation();
  const [st, setSt] = useState(null);
  const [showPay, setShowPay] = useState(false);
  // One-time welcome card (all free + double verification). Closed for this
  // visit immediately; the server remembers it so it never shows again.
  const [noticeClosed, setNoticeClosed] = useState(false);
  // Closing it starts the guided coach tour — it shows once, so the tour does too.
  const closeNotice = useCallback(() => {
    setNoticeClosed(true);
    api.post('/api/protection/notice-seen').catch(() => {});
    startCoachTour();
  }, []);

  const load = useCallback(() => {
    api.get('/api/protection/status').then(r => setSt(r.data)).catch(() => setSt(null));
  }, []);
  useEffect(() => { load(); }, [load, pathname]);
  // Guided tour, once per coach — new AND existing coaches. If the welcome card
  // is about to show, closing it starts the tour instead (closeNotice).
  // tourSeen is undefined on an older server → no auto-start.
  useEffect(() => {
    if (!st || st.tourSeen !== false) return;
    const gated = !st.paid && st.daysLeft != null;
    if (gated && st.locked) return;                              // lock screen — not now
    if (gated && st.noticeSeen === false && !noticeClosed) return; // welcome card first
    autoStartCoachTour();
  }, [st, noticeClosed]);
  // A payment made anywhere (e.g. the card on /coach/live) clears the bar/lock.
  useEffect(() => {
    const on = () => { setShowPay(false); load(); };
    window.addEventListener(PROTECTION_PAID_EVENT, on);
    return () => window.removeEventListener(PROTECTION_PAID_EVENT, on);
  }, [load]);

  if (!st || st.paid || st.daysLeft == null) return children;

  const academyMember = st.scope === 'academy' && !st.academy?.isHead;

  if (st.locked && !OPEN_WHILE_LOCKED.includes(pathname)) {
    return (
      <div className="cvg-lock">
        <div className="cvg-lock-card">
          <div className="cvg-lock-icon" aria-hidden="true">🛡️</div>
          <h1 className="cvg-lock-title">{tr("Complete your coach verification")}</h1>
          <p className="cvg-lock-sub">
            {academyMember
              ? tr("Your academy's 7 days to complete the one-time verification fee are over. Your academy head pays it once for every coach — ask them to pay it from Academy billing. Your students, courses and assignments are all kept, and your students can keep practising.")
              : tr("Your 7 days to complete the one-time verification fee are over. Pay it once to keep using the coach tools — your students, courses and assignments are all kept exactly as they were, and your students can keep practising.")}
          </p>
          {!academyMember && <ProtectionFeeCard hideText onPaid={load} style={{ textAlign: 'left', marginBottom: 0 }} />}
        </div>
      </div>
    );
  }

  const showNotice = st.noticeSeen === false && !noticeClosed && !st.locked;
  const urgent = st.daysLeft <= 2;
  const showBar = !CARD_PAGES.includes(pathname);
  return (
    <>
      {showBar && (
        <div className={`cvg-bar${urgent ? ' is-urgent' : ''}`} role="status">
          <span className="cvg-bar-text">
            🛡️ {st.locked
              ? tr("Your 7 days are over — complete the one-time verification fee to keep using the coach tools.")
              : st.daysLeft <= 1
                ? tr("Last day to complete your one-time coach verification fee.")
                : tr("{n} days left to complete your one-time coach verification fee.", { n: st.daysLeft })}
            {' '}<span className="cvg-bar-note">{tr("Live classes need it first.")}</span>
          </span>
          {!academyMember && (
            <button type="button" className="cvg-bar-btn" onClick={() => setShowPay(s => !s)}>
              {showPay ? tr("Hide") : tr("Pay now")}
            </button>
          )}
          {academyMember && <span className="cvg-bar-note">{tr("Your academy head pays it once for everyone.")}</span>}
        </div>
      )}
      {showBar && showPay && (
        <div className="cvg-pay"><ProtectionFeeCard onPaid={load} /></div>
      )}
      {children}
      {showNotice && (
        <CoachWelcomeNotice st={st} onClose={closeNotice} onPaid={() => { closeNotice(); load(); }} />
      )}
    </>
  );
}
