// pages/study-duel/duelTools.js — the Tools grid of a started Study Duel room.
// `tab` = which DuelLibrary tab the tool opens, `puzzle` = the puzzle race
// picker (DuelPuzzle.jsx), `game` = Play with friends (DuelGame.jsx).
export const LIB_TABS = [
  ['games', '🎮', 'My games'],
  ['import', '📥', 'Import PGN'],
  ['studies', '📚', 'Studies'],
  ['masters', '🏆', 'Master games'],
];

export const TOOLS = [
  { icon: '🎮', label: 'My games', tab: 'games' },
  { icon: '🧩', label: 'Puzzles together', puzzle: true },
  { icon: '📥', label: 'Import PGN', tab: 'import' },
  { icon: '📚', label: 'Studies', tab: 'studies' },
  { icon: '🏆', label: 'Master games', tab: 'masters' },
  { icon: '⚔️', label: 'Play with friends', game: true },
];
