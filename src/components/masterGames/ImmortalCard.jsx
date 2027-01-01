import React from 'react';
import Chessboard from '../Chessboard';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/master-games.css';

// ── Immortal-game card ────────────────────────────────────────────────────────
// A clickable card with a small static board thumbnail + the game's headers,
// matching the Master Games "famous games" look. Click → opens the analysis popup
// (handled by the parent via onOpen).

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Stored "Last, First" → "Last, F." compact label like the mockup.
function compactName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${last}, ${first.charAt(0).toUpperCase()}.` : last;
}

export default function ImmortalCard({ game, onOpen, size = 128 }) {
  return (
    <button type="button" className="mic-card" onClick={() => onOpen?.(game._id)}>
      {/* The thumbnail size is a prop, so its width/height stay inline. */}
      <div className="mic-board" style={{ width: size, height: size }}>
        <Chessboard
          position={game.thumbFen || START_FEN}
          boardWidth={size}
          draggable={false}
          showCoordinates={false}
          transitionDuration={0}
          mute
        />
      </div>
      <div className="mic-info">
        <div className="mic-players">
          <div>{compactName(game.white)}</div>
          <div>{compactName(game.black)}</div>
        </div>
        <div className="mic-event">{game.event || '—'}{game.year ? `, ${game.year}` : ''}</div>
        {game.opening && <div className="mic-opening">{game.opening}</div>}
      </div>
      <span className="mic-star" title={tr("Immortal game")}>★</span>
    </button>
  );
}
