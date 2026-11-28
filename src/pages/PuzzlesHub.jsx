import React from 'react';
import { Link } from 'react-router-dom';
import './PuzzlesHub.css';
import { t as tr } from '../i18n/LanguageContext';
import { UpcomingRaces, RaceModes } from '../components/RacesSection';

export default function PuzzlesHub() {
  return (
    <div className="puzzles-hub-container">

      {/* ── TOP: upcoming races on the left (time-sensitive, so it gets the
          big column), Puzzles and Monthly Focus on the right as short cards
          (title, one line, button) with the three race types under them. */}
      <div className="hub-top">
        <UpcomingRaces />

        <div className="hub-top-side">
          <Link to="/training" className="hub-quick hub-quick--puzzles">
            <span className="hub-quick-icon" aria-hidden="true">🧩</span>
            <span className="hub-quick-body">
              <span className="hub-quick-title">{tr("Puzzles")}</span>
              <span className="hub-quick-sub">{tr("Daily puzzles and every training mode")}</span>
            </span>
            <span className="hub-quick-cta">{tr("Start Solving →")}</span>
          </Link>

          <Link to="/monthly-focus" className="hub-quick hub-quick--focus">
            <span className="hub-quick-icon" aria-hidden="true">🎯</span>
            <span className="hub-quick-body">
              <span className="hub-quick-title">{tr("Monthly Focus")}</span>
              <span className="hub-quick-sub">{tr("7-day challenge · earn XP")}</span>
            </span>
            <span className="hub-quick-cta">{tr("Start Challenge →")}</span>
          </Link>

          {/* The race types fill the rest of the column, beside the list of
              upcoming races. */}
          <RaceModes />
        </div>
      </div>

      {/* ── ROW 3: Find the Blunder — real training, so it sits above the
          arcade games rather than sharing a row with them. */}
      <div className="hub-bottom-row hub-bottom-row--single">
        <Link to="/training/find-the-blunder" className="hub-mini-card hub-mini--blunder hub-mini--wide">
          <div className="hub-mini-icon">🔎</div>
          <div className="hub-mini-body">
            <span className="hub-mini-tag">{tr("Analysis")}</span>
            <h3 className="hub-mini-title">{tr("Find the Blunder")}</h3>
            <p className="hub-mini-desc">{tr("Spot the losing move in a real game")}</p>
          </div>
          <span className="hub-mini-arrow">→</span>
        </Link>
      </div>

      {/* ── ROW 4: Just for fun — TTT and Bingo are side-games, not training,
          so they close the page. */}
      <section className="hub-fun">
        <h2 className="hub-section-title">{tr("🎲 Just for fun")}</h2>
        <div className="hub-bottom-row hub-bottom-row--games">
          <Link to="/arcade/lobby?game=ttt" className="hub-mini-card hub-mini--ttt">
            <div className="hub-mini-icon">⚔️</div>
            <div className="hub-mini-body">
              <span className="hub-mini-tag">{tr("Strategy")}</span>
              <h3 className="hub-mini-title">{"TTT"}</h3>
              <p className="hub-mini-desc">{tr("Puzzle-powered Tic‑Tac‑Toe")}</p>
            </div>
            <span className="hub-mini-arrow">→</span>
          </Link>

          <Link to="/arcade/lobby?game=bingo" className="hub-mini-card hub-mini--bingo">
            <div className="hub-mini-icon">🎰</div>
            <div className="hub-mini-body">
              <span className="hub-mini-tag">{tr("Knowledge")}</span>
              <h3 className="hub-mini-title">{tr("Bingo")}</h3>
              <p className="hub-mini-desc">{tr("Spot tactical themes")}</p>
            </div>
            <span className="hub-mini-arrow">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}