// components/coach/CoachKpis.jsx
//
// The coach dashboard's four key numbers (students, assignments, activities,
// active students) — shown WITHOUT cards.
//
// One slim band: icon circle + number + label per metric. Assignments and
// Activities are whole-segment links.
import React from 'react';
import { Link } from 'react-router-dom';
import { t as tr } from '../../i18n/LanguageContext';
import './CoachKpis.css';

// Line icons (stroke = currentColor) so each takes its metric's colour.
function KpiIcon({ name, size = 18 }) {
  const common = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9.5" cy="8" r="3.5" />
          <path d="M3 19.5v-1a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v1" />
          <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
          <path d="M21 19.5v-1a4.5 4.5 0 0 0-3-4.2" />
        </svg>
      );
    case 'clipboard':
      return (
        <svg {...common}>
          <rect x="5.5" y="4.5" width="13" height="16.5" rx="2.2" />
          <path d="M9 4.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5" />
          <path d="M9 12l2 2 4-4" />
          <path d="M9 17.5h6" />
        </svg>
      );
    case 'target':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1" fill="currentColor" />
        </svg>
      );
    case 'bolt':
      return (
        <svg {...common}>
          <path d="M13 2.5 4.5 13.5h6.5L10 21.5l8.5-11H12l1-8z" />
        </svg>
      );
    default:
      return null;
  }
}

// Whole item is a link when it has somewhere to go.
function Item({ k, className, children }) {
  const cls = `${className} ckp-tone--${k.tone}${k.to ? ' ckp-link' : ''}`;
  return k.to
    ? <Link to={k.to} className={cls} title={tr('View all')}>{children}</Link>
    : <div className={cls}>{children}</div>;
}

function Value({ k }) {
  return (
    <>
      {k.value}
      {k.cap != null && <span className="ckp-cap">/ {k.cap}</span>}
    </>
  );
}

// ── Compact bar ────────────────────────────────────────────────────────
function Bar({ items }) {
  return (
    <div className="ckp-bar">
      {items.map(k => (
        <Item key={k.key} k={k} className="ckp-b-item">
          <span className="ckp-b-icon"><KpiIcon name={k.icon} size={20} /></span>
          <span className="ckp-b-text">
            <span className="ckp-b-value"><Value k={k} /></span>
            <span className="ckp-b-label">{k.label}</span>
          </span>
          {k.to && <span className="ckp-b-arrow" aria-hidden="true">›</span>}
        </Item>
      ))}
    </div>
  );
}

export default function CoachKpis({ count, max, assignments, activities, active }) {
  const items = [
    { key: 'students', tone: 'cyan', icon: 'users', label: tr('Students'),
      value: count, cap: max },
    { key: 'assignments', tone: 'amber', icon: 'clipboard', label: tr('Active assignments'),
      value: assignments, to: '/coach/assignments' },
    { key: 'activities', tone: 'violet', icon: 'target', label: tr('Activities'),
      value: activities, to: '/coach/activities' },
    { key: 'active', tone: 'green', icon: 'bolt', label: tr('Active students'),
      value: active, cap: count },
  ];

  return (
    <div className="ckp">
      <Bar items={items} />
    </div>
  );
}
