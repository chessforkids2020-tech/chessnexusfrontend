// pages/OpeningRepertoire.jsx
// Dedicated full page for the premium Opening Repertoire Trainer (route: /repertoire).
// The whole feature (header, mode switch, premium gate) lives in RepertoireTab.
// Reached from the ⭐ Repertoire button under the Master Games board.
// Styles: css/master-games.css (same page shell as Master Games, mrp- classes).

import React from 'react';
import RepertoireTab from '../components/masterGames/RepertoireTab';
import '../css/master-games.css';

export default function OpeningRepertoire() {
  return (
    <div className="ui-theme ui-page mgh-page mrp-page">
      <div className="ui-container">
        <RepertoireTab />
      </div>
    </div>
  );
}
