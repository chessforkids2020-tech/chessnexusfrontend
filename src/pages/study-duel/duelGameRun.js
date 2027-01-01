// pages/study-duel/duelGameRun.js — helpers for "Play with friends" in a room:
// the ticking clocks and the result wording. The game itself runs on the
// server (backend socket/duelGame.js); DuelGame.jsx draws it.
import { useEffect, useRef, useState } from 'react';
import { t as tr } from '../../i18n/LanguageContext';

export const TIME_CONTROLS = [
  { base: 0, inc: 0, label: 'No clock' },
  { base: 1, inc: 0, label: '1+0' },
  { base: 3, inc: 0, label: '3+0' },
  { base: 3, inc: 2, label: '3+2' },
  { base: 5, inc: 0, label: '5+0' },
  { base: 5, inc: 3, label: '5+3' },
  { base: 10, inc: 0, label: '10+0' },
  { base: 10, inc: 5, label: '10+5' },
  { base: 15, inc: 10, label: '15+10' },
];

// 5:00 · 0:42 · 0:09.4 (tenths under 10 seconds)
export function fmtClock(ms) {
  if (ms == null) return '';
  const t = Math.max(0, ms);
  if (t < 10000) return `0:0${(Math.floor(t / 100) / 10).toFixed(1)}`;
  const s = Math.ceil(t / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

// Both clocks now: the server's reading when it sent the view, minus the time
// since then for the side to move (corrected for this device's clock).
export function useGameClock(game, serverNow) {
  const offsetRef = useRef(0);
  useEffect(() => { if (serverNow) offsetRef.current = Date.now() - serverNow; }, [serverNow]);
  const running = !!game?.clockRunning;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setTick(t => t + 1), 100);
    return () => clearInterval(id);
  }, [running]);
  if (!game?.clock) return null;
  const since = running ? Math.max(0, Date.now() - offsetRef.current - serverNow) : 0;
  return {
    w: game.turn === 'w' ? game.clock.w - since : game.clock.w,
    b: game.turn === 'b' ? game.clock.b - since : game.clock.b,
  };
}

// "Ana won by checkmate" · "Draw by repetition" · "Game aborted"
export function resultText(g, nameOf) {
  if (!g) return '';
  const w = g.winner ? nameOf(g.winner) : '';
  switch (g.reason) {
    case 'checkmate': return tr('{v0} won by checkmate', { v0: w });
    case 'resign': return tr('{v0} won — the other player resigned', { v0: w });
    case 'timeout': return tr('{v0} won on time', { v0: w });
    case 'left': return tr('{v0} won — the other player left the room', { v0: w });
    case 'agreed': return tr('Draw agreed');
    case 'stalemate': return tr('Draw by stalemate');
    case 'insufficient': return tr('Draw — not enough pieces left to mate');
    case 'repetition': return tr('Draw by repetition');
    case 'fifty-moves': return tr('Draw — 50 moves without a capture or pawn move');
    case 'timeout-draw': return tr('Draw — time ran out, but the other side could not mate');
    case 'left-draw': return tr('Draw — a player left and the other could not mate');
    case 'too-long': return tr('Draw — the game got too long');
    case 'aborted': return tr('Game stopped');
    default: return g.result || '';
  }
}
