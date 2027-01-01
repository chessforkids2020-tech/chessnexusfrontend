import React from 'react';
import { Link } from 'react-router-dom';
import '../css/puzzles-hub.css';
import { t as tr } from '../i18n/LanguageContext';
import { UpcomingRaces, RaceModes } from '../components/RacesSection';

// Puzzles Hub — in the theme system (css/puzzles-hub.css on the shared
// .ui-card / .ui-btn components), so all 5 themes style it.
//   top:    upcoming races (left)  ·  Puzzles, Monthly Focus, race types (right)
//   then:   Find the Blunder (wide), then "Just for fun" (TTT, Bingo)
const QUICK = [
  { to: '/training', icon: '🧩', tone: 'success', title: tr("Puzzles"), sub: tr("Daily puzzles and every training mode"), cta: tr("Start Solving →") },
  { to: '/monthly-focus', icon: '🎯', tone: 'danger', title: tr("Monthly Focus"), sub: tr("7-day challenge · earn XP"), cta: tr("Start Challenge →") },
];

const FUN = [
  { to: '/arcade/lobby?game=ttt', icon: '⚔️', tone: 'danger', tag: tr("Strategy"), title: 'TTT', desc: tr("Puzzle-powered Tic‑Tac‑Toe") },
  { to: '/arcade/lobby?game=bingo', icon: '🎰', tone: 'accent', tag: tr("Knowledge"), title: tr("Bingo"), desc: tr("Spot tactical themes") },
];

export default function PuzzlesHub() {
  return (
    <div className="ui-page ph-page">
      <div className="ph-wrap">
        <h1 className="ph-sr-title">{tr("Puzzles Hub")}</h1>

        <div className="ph-top">
          <UpcomingRaces />

          <div className="ph-side">
            {QUICK.map(q => (
              <Link key={q.to} to={q.to} className="ui-card ph-quick" data-tone={q.tone}>
                <span className="ph-ic" aria-hidden="true">{q.icon}</span>
                <span className="ph-quick-body">
                  <span className="ph-quick-title">{q.title}</span>
                  <span className="ph-quick-sub">{q.sub}</span>
                </span>
                <span className="ui-btn ui-btn-primary ui-btn-sm ph-quick-cta">{q.cta}</span>
              </Link>
            ))}

            <RaceModes />
          </div>
        </div>

        {/* Find the Blunder — real training, so it sits above the side-games. */}
        <Link to="/training/find-the-blunder" className="ui-card ph-card ph-card--wide" data-tone="warning">
          <span className="ph-ic ph-ic--lg" aria-hidden="true">🔎</span>
          <span className="ph-card-body">
            <span className="ph-tag">{tr("Analysis")}</span>
            <span className="ph-card-title">{tr("Find the Blunder")}</span>
            <span className="ph-card-desc">{tr("Spot the losing move in a real game")}</span>
          </span>
          <span className="ph-go" aria-hidden="true">→</span>
        </Link>

        {/* Just for fun — side-games, not training, so they close the page. */}
        <section className="ph-fun">
          <h2 className="ph-section-title">{tr("🎲 Just for fun")}</h2>
          <div className="ph-fun-grid">
            {FUN.map(f => (
              <Link key={f.to} to={f.to} className="ui-card ph-card" data-tone={f.tone}>
                <span className="ph-ic" aria-hidden="true">{f.icon}</span>
                <span className="ph-card-body">
                  <span className="ph-tag">{f.tag}</span>
                  <span className="ph-card-title">{f.title}</span>
                  <span className="ph-card-desc">{f.desc}</span>
                </span>
                <span className="ph-go" aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
