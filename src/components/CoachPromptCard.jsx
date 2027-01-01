// src/components/CoachPromptCard.jsx
// "Are you a chess coach?" prompt card.
// Previously lived inline in UserDashboard; moved here so it can be rendered at
// the bottom of the Profile tab in Settings (and reused elsewhere if needed).
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';
// Modern theme: ui-card / ui-btn (css/ui.css), laid out by css/profile-panel.css (coachp-*).
import '../css/profile-panel.css';

export default function CoachPromptCard() {
  const navigate = useNavigate();
  const [coachStatus, setCoachStatus] = useState(null); // null | { isCoach, access }
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('coachPromptDismissed') === '1');

  useEffect(() => {
    let alive = true;
    api.get('/api/coach/status')
      .then(r => { if (alive) setCoachStatus(r.data); })
      .catch(() => { if (alive) setCoachStatus({ isCoach: false }); });
    return () => { alive = false; };
  }, []);

  if (!coachStatus) return null;

  // Already a coach → show "Go to coach dashboard" mini-card
  if (coachStatus.isCoach) {
    const plan = coachStatus.access?.downgraded
      ? tr("Coach plan ended — you're on the Free plan")
      : coachStatus.access?.daysRemaining != null
        ? tr("{daysRemaining} day(s) remaining", { daysRemaining: coachStatus.access.daysRemaining })
        : tr('Free coach plan — no expiry');
    return (
      <section className="ui-card coachp-card">
        <div className="coachp-body">
          <span className="coachp-icon" aria-hidden="true">🎓</span>
          <div className="coachp-text">
            <h2 className="coachp-title">{tr("You're set up as a coach")}</h2>
            <p className="ui-text-small">{plan}</p>
          </div>
          <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/coach/dashboard')}>
            {tr("Open coach dashboard →")}
          </button>
        </div>
      </section>
    );
  }

  if (dismissed) return null;

  return (
    <section className="ui-card coachp-card">
      <button
        type="button"
        className="ui-btn ui-btn-ghost coachp-dismiss"
        onClick={() => { localStorage.setItem('coachPromptDismissed', '1'); setDismissed(true); }}
        title={tr("Dismiss")}
        aria-label={tr("Dismiss")}
      >×</button>
      <div className="coachp-body">
        <span className="coachp-icon" aria-hidden="true">🎓</span>
        <div className="coachp-text">
          <h2 className="coachp-title coachp-title-gradient">{tr("Are you a chess coach?")}</h2>
          {/* COACH FREE PROMO (2026-11-26): was "Free forever for up to 30 students" */}
          <p className="ui-text-small">
            {tr("Manage your students, give assignments, and track progress — all in one place.")}{' '}
            <strong className="coachp-free">{tr("Free.")}</strong> {tr("No card required.")}
          </p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/coach/onboarding')}>
          {tr("Yes — I'm a coach →")}
        </button>
      </div>
    </section>
  );
}
