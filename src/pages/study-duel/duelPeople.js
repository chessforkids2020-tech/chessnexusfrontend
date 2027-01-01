// Person emojis for players without a profile picture (pages/study-duel).
// personFor(userId) always gives the same emoji for the same player.

export const PEOPLE = ['🧑', '👩', '👨', '🧒', '👧', '👦', '🧔', '👱', '👩‍🦰', '🧑‍🦱', '👨‍🦳', '👩‍🦳', '🧑‍🎓', '🧑‍💻', '🥷', '🧙', '🦸', '🧑‍🚀'];

export function personFor(seed) {
  const s = String(seed || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PEOPLE[h % PEOPLE.length];
}

// The lobby's empty "friend" ring cycles through chess pieces.
export const PIECES = ['♞', '♝', '♜', '♛', '♚'];
