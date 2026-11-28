// components/StreakReminderModal.jsx
//
// The daily nudge: shown once a day when a student opens their dashboard and
// has not yet earned this milestone's report.
//
// The message CHANGES WITH PROGRESS, which is the whole point — "start today to
// unlock your report" on day 0 and "you are on day 3, two more to go" on day 3
// are different pieces of information. A fixed reminder gets ignored by the
// second week; one that acknowledges what you have already done does not.
//
// Distinct from StreakMilestoneModal, which fires ONCE when a report has been
// earned and offers to generate it. This one is the road to that moment.
import React from 'react';
import { Link } from 'react-router-dom';
import { t as tr } from '../i18n/LanguageContext';

export default function StreakReminderModal({ streak, progress, milestone = 5, user, onClose }) {
  const day = streak || 0;
  const left = Math.max(0, milestone - (day % milestone || (day ? milestone : 0)));
  const remaining = day === 0 ? milestone : left;

  const done = progress?.done || { puzzles: 0, games: 0, endgames: 0 };
  const need = progress?.required || { puzzles: 10, games: 1, endgames: 1 };

  const rows = [
    { key: 'puzzles',  icon: '🧩', label: tr('puzzles'), to: '/training/healthy-mix' },
    { key: 'games',    icon: '⚔️', label: tr('game'), to: '/arenatournament' },
    { key: 'endgames', icon: '♟️', label: tr('endgame'), to: '/study/endgames' },
  ];

  const todayDone = rows.every(r => (done[r.key] || 0) >= (need[r.key] || 1));
  const filled = day % milestone || (day ? milestone : 0);

  // One short line that changes with progress. The report it unlocks is the
  // Guide's "Weekly report" — the detailed one — so it is named that way.
  let title;
  if (day === 0) title = tr('Practise {n} days in a row to unlock your full weekly report', { n: milestone });
  else if (todayDone) title = tr('Day {day} done — {n} more for your full weekly report', { day, n: remaining });
  else title = tr('Day {day} — {n} more for your full weekly report', { day, n: remaining });

  const missingUsernames = !user?.lichessUsername && !user?.chessComUsername;

  return (
    <div style={S.backdrop} role="dialog" aria-modal="true" aria-label={tr("Practice streak")}>
      <div style={S.card}>
        <button type="button" style={S.x} onClick={onClose} aria-label={tr("Close")}>×</button>

        <div style={S.flameRow}>
          <span style={S.flame} aria-hidden="true">🔥</span>
          <span style={S.dayCount}>{day}</span>
          <span style={S.dots} aria-hidden="true">
            {Array.from({ length: milestone }, (_, i) => (
              <span key={i} style={{ ...S.dot, ...(i < filled ? S.dotOn : {}) }} />
            ))}
          </span>
        </div>

        <h2 style={S.title}>{title}</h2>

        <div style={S.listHead}>{todayDone ? tr('Today is done ✓') : tr('Today')}</div>
        <div style={S.list}>
          {rows.map(r => {
            const have = done[r.key] || 0;
            const want = need[r.key] || 1;
            const ok = have >= want;
            return (
              <Link key={r.key} to={r.to} style={{ ...S.chip, ...(ok ? S.chipDone : {}) }} onClick={onClose}>
                <span style={S.chipIc} aria-hidden="true">{ok ? '✓' : r.icon}</span>
                <span style={S.chipCount}>{Math.min(have, want)}/{want}</span>
                <span style={S.chipLbl}>{r.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Only when it matters: without these the report sees ChessNexus games only. */}
        {missingUsernames && (
          <p style={S.foot}>
            <Link to="/settings?tab=profile" style={S.link} onClick={onClose}>{tr('Add your Chess.com / Lichess name')}</Link>
            {' '}{tr('so those games count too.')}
          </p>
        )}

        <button type="button" style={S.primary} onClick={onClose}>
          {todayDone ? tr('Nice — see you tomorrow') : tr('Let’s go')}
        </button>
      </div>
    </div>
  );
}

const S = {
  backdrop: {
    position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.72)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 10000, padding: 16, overflowY: 'auto',
  },
  // Never taller than the screen, so the button is always reachable on laptops.
  card: {
    position: 'relative', margin: 'auto',
    background: 'var(--color-surface)', border: '1px solid var(--color-accent-a30)',
    borderRadius: 'var(--radius-xl)', padding: '20px 20px 18px', maxWidth: 360, width: '100%',
    maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto',
    boxShadow: '0 24px 60px var(--color-black-a50)', textAlign: 'center',
  },
  x: {
    position: 'absolute', top: 8, right: 10,
    background: 'none', border: 'none', color: 'var(--color-text-faint)',
    fontSize: 22, lineHeight: 1, cursor: 'pointer', padding: 4,
  },
  flameRow: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 10 },
  flame: { fontSize: 24 },
  dayCount: {
    fontSize: 30, fontWeight: 800, lineHeight: 1,
    background: 'linear-gradient(135deg, var(--color-accent), var(--color-accent-2))',
    WebkitBackgroundClip: 'text', backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  dots: { display: 'flex', gap: 5, marginLeft: 4 },
  dot: { width: 8, height: 8, borderRadius: 'var(--radius-circle)', background: 'var(--color-border-strong)' },
  dotOn: { background: 'linear-gradient(135deg, var(--color-accent), var(--color-accent-2))' },
  title: { margin: '0 0 14px', fontSize: 16.5, lineHeight: 1.35, fontWeight: 800, color: 'var(--color-text)' },

  listHead: {
    fontSize: 11, fontWeight: 800, letterSpacing: 0.6, textTransform: 'uppercase',
    color: 'var(--color-text-muted)', marginBottom: 6,
  },
  list: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 },
  chip: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
    padding: '10px 4px', borderRadius: 'var(--radius-lg)',
    background: 'var(--color-white-a04)', border: '1px solid var(--color-border)',
    color: 'var(--color-text)', textDecoration: 'none',
  },
  chipDone: { borderColor: 'var(--color-success)', color: 'var(--color-success)' },
  chipIc: { fontSize: 18, lineHeight: 1.2 },
  chipCount: { fontSize: 17, fontWeight: 800, fontVariantNumeric: 'tabular-nums' },
  chipLbl: { fontSize: 12, color: 'var(--color-text-muted)' },

  foot: { margin: '0 0 14px', fontSize: 12.5, lineHeight: 1.45, color: 'var(--color-warning)' },
  link: { color: 'var(--color-accent)', fontWeight: 700, textDecoration: 'none' },
  primary: {
    width: '100%', padding: '11px 16px', borderRadius: 'var(--radius-md)', border: 'none',
    background: 'linear-gradient(135deg, var(--color-accent), var(--color-accent-2))',
    color: '#04210f', fontWeight: 800, fontSize: 14.5, cursor: 'pointer',
  },
};
