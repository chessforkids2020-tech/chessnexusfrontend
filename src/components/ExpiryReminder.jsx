// components/ExpiryReminder.jsx
// A renewal-reminder banner for coach + academy plans.
//   > 15 days left  → nothing
//   ≤ 15 days       → a small heads-up "your plan is about to expire"
//   ≤ 7 days        → a stronger daily countdown ("N days left"), so it's never missed
//
// Props:
//   daysRemaining : number | null  (days until the plan/period ends)
//   what          : string         (e.g. "coach plan" or "academy plan")
//   to            : string         (route to the billing/subscription page)
//   ctaLabel      : string         (button text, e.g. "Renew" / "Manage plan")
import React from 'react';
import { Link } from 'react-router-dom';
import { t as tr } from '../i18n/LanguageContext';
import '../css/expiry-reminder.css';

export default function ExpiryReminder({ daysRemaining, what = 'plan', to, ctaLabel = 'Renew now' }) {
  if (daysRemaining == null || daysRemaining > 15 || daysRemaining < 0) return null;
  const urgent = daysRemaining <= 7;
  const dayText = daysRemaining === 0 ? tr('today') : tr("in {daysRemaining} day{v1}", { daysRemaining: daysRemaining, v1: daysRemaining === 1 ? '' : 's' });

  return (
    <div className="xr" data-urgent={urgent ? 'true' : undefined} role="status">
      <span className="xr-text">
        {urgent ? '⏰' : '🔔'} {tr("Your")} {what} {tr("expires")} {dayText}{tr(". Renew to keep your access without interruption.")}
      </span>
      {to && <Link to={to} className="xr-cta">{ctaLabel}</Link>}
    </div>
  );
}
