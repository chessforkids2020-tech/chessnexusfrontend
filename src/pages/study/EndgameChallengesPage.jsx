// src/pages/study/EndgameChallengesPage.jsx
//
// Dedicated page for the curated "Endgame Challenges" — the play-out-vs-engine
// positions an admin picks (/api/endgame-trainer/*). The Endgames page links
// here with a banner. Styled with css/endgames.css (eg- / egt-) on the shared
// theme components, so every theme and gaming skin applies.
import React from "react";
import { useNavigate } from "react-router-dom";
import EndgameTrainer from "../../components/EndgameTrainer";
import "../../css/endgames.css";
import { t as tr } from '../../i18n/LanguageContext';

export default function EndgameChallengesPage() {
  const navigate = useNavigate();

  return (
    <div className="ui-theme ui-page eg-page">
      <div className="ui-container">
        <header className="eg-head">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon eg-back" onClick={() => navigate("/study/endgames")}
                  aria-label={tr("Back to Endgames")} title={tr("Back to Endgames")}>←</button>
          <h1 className="ui-page-title eg-title">{tr("👑 Endgame Challenges")}</h1>
        </header>
        <p className="eg-sub">
          {tr("Hand-picked endgames to play out against the engine. Convert the win — or hold the draw — to master each one.")}
        </p>

        {/* Renders its own family list / board. On its own page an empty state
            must say something — a blank screen reads as broken. */}
        <EndgameTrainer
          emptyFallback={
            <div className="ui-card egt-empty">
              <span className="ui-empty-icon" aria-hidden="true">👑</span>
              <p className="ui-empty-title">{tr("No challenges yet")}</p>
              <p className="egt-empty-text">
                {tr("Your coach hasn't added any endgame challenges. In the meantime you can browse thousands of real endgames by type.")}
              </p>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate("/study/endgames")}>
                {tr("Browse endgames →")}
              </button>
            </div>
          }
        />
      </div>
    </div>
  );
}
