// components/MemberPanel.jsx
// Settings → Member tab. Lets the logged-in user leave a star-rated testimonial
// (admins read them in the dashboard). The support prompt now lives in the
// UpgradeCard at the top of this tab, next to "Become a Coach" — the separate
// support card ("Buy us a coffee", now "Support ChessNexus") that used to sit at the bottom was a second ask for
// the same thing, so it was removed.
import React from 'react';
import UpgradeCard from './UpgradeCard';
import TestimonialCard from './TestimonialCard';
// Modern theme: ui-card / ui-textarea / ui-btn (css/ui.css), laid out by
// css/member-panel.css (mp-*).
import '../css/member-panel.css';

export default function MemberPanel() {
  return (
    <div className="mp-stack">
      {/* ── Community + memberships (held = lit, rest dim) ── */}
      <UpgradeCard />
      {/* ── Testimonial (shared with Coach → Profile, which uses coach wording) ── */}
      <TestimonialCard />
    </div>
  );
}
