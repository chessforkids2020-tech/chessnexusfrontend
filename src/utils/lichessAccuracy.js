// utils/lichessAccuracy.js
// Lichess game accuracy (port of lila AccuracyPercent), shared by the game
// review page (pages/SingleGameAnalysis.jsx) and Study Duel's shared Analyze
// (pages/study-duel/DuelAnalysis.jsx), so both show the same numbers.
// Input: analyzeGame rows (components/masterGames/analyzeGame.js) — White win %
// after each move (winAfter) and who moved (side 'w' | 'b').
// Output: { white, black } accuracy 0–100 (a side with no moves is left out).

// Per move: 100 if the mover's win % didn't fall, else the fitted curve on the
// win-% points lost, +1 "uncertainty bonus" for imperfect analysis.
const moveAccuracy = (before, after) => {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
};
const stdDev = (xs) => {
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
};
// Game accuracy per side: weighted mean (weights = how volatile the position
// was around the move) averaged with the harmonic mean, exactly as lila does.
// `rows` are analyzeGame rows (White win % before/after each move).
export function lichessAccuracy(rows) {
  if (!rows.length) return {};
  const initial = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * 15)) - 1);   // Cp.initial = 15
  const wins = [initial, ...rows.map(r => r.winAfter)];
  const size = Math.max(2, Math.min(8, Math.floor(rows.length / 10)));
  const windows = [
    ...Array(Math.max(0, Math.min(size, wins.length) - 2)).fill(wins.slice(0, size)),
    ...Array.from({ length: Math.max(0, wins.length - size + 1) }, (_, i) => wins.slice(i, i + size)),
  ];
  const weights = windows.map(w => Math.max(0.5, Math.min(12, stdDev(w))));
  const per = { white: [], black: [] };
  for (let i = 0; i < rows.length; i++) {
    const side = rows[i].side === 'b' ? 'black' : 'white';
    const prev = wins[i], next = wins[i + 1];
    const acc = side === 'white' ? moveAccuracy(prev, next) : moveAccuracy(100 - prev, 100 - next);
    per[side].push([acc, weights[i] ?? 0.5]);
  }
  const out = {};
  for (const side of ['white', 'black']) {
    const xs = per[side];
    if (!xs.length) continue;
    const weighted = xs.reduce((s, [a, w]) => s + a * w, 0) / xs.reduce((s, [, w]) => s + w, 0);
    const harmonic = xs.some(([a]) => a === 0) ? 0 : xs.length / xs.reduce((s, [a]) => s + 1 / a, 0);
    out[side] = (weighted + harmonic) / 2;
  }
  return out;
}
