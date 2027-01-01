// pages/study-duel/DuelAvatar.jsx
// A player's picture in Study Duel: their profile photo / chosen avatar if they
// have one, otherwise a person emoji. The emoji is picked from their user id,
// so everyone sees the same one for the same player on every visit.
// Size and shape come from the caller's class (css/study-duel.css).

import React, { useState } from 'react';
import { resolveApiAssetUrl } from '../../api';
import { personFor } from './duelPeople';

export default function DuelAvatar({ url, seed, emoji, className = '', label }) {
  const [broken, setBroken] = useState(false);
  const showImg = url && !broken;
  return (
    <span className={`sdl-pic ${className}`.trim()} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {showImg
        ? <img className="sdl-pic-img" src={resolveApiAssetUrl(url)} alt="" decoding="async" onError={() => setBroken(true)} />
        : <span className="sdl-pic-emoji">{emoji || personFor(seed)}</span>}
    </span>
  );
}
