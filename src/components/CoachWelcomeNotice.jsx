// components/CoachWelcomeNotice.jsx
//
// One-time welcome card for coaches who haven't paid the verification fee yet
// (shown by CoachVerificationGate, dismissed via POST /api/protection/notice-seen
// so it appears once per coach on any device).
//
// Why it exists: coaches who already had a free account would otherwise open
// their dashboard one day and just see "pay". This leads with the good news —
// every coach service is free — then explains the double verification and the
// one-time fee.
//
// Wording rules: say "free" — never "free forever", never a free time period.
// The 7 days are when the FEE is due, not how long anything is free.
import React from 'react';
import ProtectionFeeCard from './ProtectionFeeCard';
import { t as tr } from '../i18n/LanguageContext';

const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', SGD: 'S$', AED: 'د.إ' };
const formatFee = (p) => p ? `${SYM[p.currency] || p.currency + ' '}${(p.amount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '';

export default function CoachWelcomeNotice({ st, onClose, onPaid }) {
  const academy = st.scope === 'academy';
  const head = academy && !!st.academy?.isHead;
  const member = academy && !head;
  const fee = formatFee(st.price);

  const perks = [
    ['🎥', tr("Unlimited live classroom — no time limit")],
    ['👥', academy ? tr("Up to 100 students for every coach") : tr("Up to 150 students")],
    ['📝', tr("Assignments, courses, schedule, attendance & fees")],
    ['📊', tr("Parent reports, premium endgames & opening repertoire")],
  ];

  return (
    <div className="cwn-overlay" role="dialog" aria-modal="true" aria-labelledby="cwn-title">
      <div className="cwn-card">
        <button type="button" className="cwn-close" onClick={onClose} aria-label={tr("Close")}>✕</button>

        <div className="cwn-kicker">{tr("✨ New for coaches")}</div>
        <h2 id="cwn-title" className="cwn-title">
          <span>{tr("Your Chess Academy.")}</span>{' '}
          <span className="cwn-nowrap">{tr("Your Rules.")}<span className="cwn-zero">₹0</span></span>
        </h2>
        <p className="cwn-lead">
          {academy
            ? tr("Chess Nexus now opens every coach service to your academy — completely free for up to 10 coaches.")
            : tr("Chess Nexus now opens the whole coach app to individual coaches — every coach service, completely free.")}
        </p>

        <ul className="cwn-perks">
          {perks.map(([icon, text]) => (
            <li key={icon}><span aria-hidden="true">{icon}</span>{text}</li>
          ))}
        </ul>

        <div className="cwn-verify">
          <div className="cwn-verify-title">{tr("🛡️ We added double verification")}</div>
          <p className="cwn-verify-text">
            {tr("Chess Nexus is used by children, so every coach is verified twice:")}
          </p>
          <ol className="cwn-steps">
            <li>{tr("Our team reviews every coach.")}</li>
            <li>
              {academy
                ? tr("A one-time verification fee of {fee} for the whole academy — paid once, never again.", { fee })
                : tr("A one-time verification fee of {fee} — paid once, never again.", { fee })}
            </li>
          </ol>
          <p className="cwn-verify-text">
            {member
              ? tr("To continue the coach services, it needs to be completed within 7 days — live classes need it first. Your academy head pays it once for every coach; you pay nothing.")
              : tr("To continue the coach services, complete it within 7 days — live classes need it first.")}
          </p>
        </div>

        {!member && st.canPay && (
          <ProtectionFeeCard hideText onPaid={onPaid} style={{ marginBottom: 10, textAlign: 'left' }} />
        )}
        <button type="button" className="cwn-later" onClick={onClose}>
          {member ? tr("Got it") : tr("Got it — I'll do it later")}
        </button>
      </div>
    </div>
  );
}
