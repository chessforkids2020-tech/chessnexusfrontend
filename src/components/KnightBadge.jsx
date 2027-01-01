// KnightBadge: a small knight's shield shown after the name of an entry-tier
// supporter ("Knight", tier id 'simple'). It was a ♞, then a ✦; the horse head
// read as another site's logo, so it is now a shield with a star (KnightShield).
//
// Entry tier ONLY. The paid tiers grant a TITLE instead ("NS Hikaru",
// "NX Hikaru") so they never also carry an icon, and Founding Supporters get
// the permanent 👑 (see FoundingBadge). PlayerName owns that decision; this
// component just draws the mark.
//
// Sizes: 'sm' (default, inline with names) and 'lg' (dashboard heading).
// Styles live in css/knight-badge.css.
import React from 'react';
import { t as tr } from '../i18n/LanguageContext';
import KnightShield from './KnightShield';
import '../css/knight-badge.css';

export default function KnightBadge({ size = 'sm', title = 'Supports ChessNexus' }) {
  return (
    <span
      className="knight-badge"
      data-size={size === 'lg' ? 'lg' : 'sm'}
      title={title}
      role="img"
      aria-label={tr("ChessNexus supporter")}
    >
      <KnightShield />
    </span>
  );
}
