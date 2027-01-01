// pages/study-duel/duelPuzzleRun.js — my own board in a "Puzzles together" race.
// The server (socket/duelPuzzle.js) keeps the solution: each move goes to it
// and comes back right (with the opponent's reply) or wrong (I'm out for the
// round). Once the round is over everyone can step through the solution here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { t as tr } from '../../i18n/LanguageContext';

const REPLY_DELAY_MS = 420;    // let my move land before the reply is played

// The puzzle's start position, then each solution move → [{ fen, last }].
export function solutionFens(puzzle) {
  if (!puzzle?.fen) return [];
  const out = [{ fen: puzzle.fen, last: puzzle.setupMove || null }];
  if (!Array.isArray(puzzle.solution)) return out;
  try {
    const c = new Chess(puzzle.fen);
    for (const san of puzzle.solution) {
      const mv = c.move(san);
      if (!mv) break;
      out.push({ fen: c.fen(), last: { from: mv.from, to: mv.to } });
    }
  } catch { /* stop at a bad move */ }
  return out;
}

export const sideToMove = (fen) => (String(fen || '').split(' ')[1] === 'b' ? 'black' : 'white');

// Seconds, one decimal under a minute: 8.4 s · 1:12
export function fmtMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export function useDuelPuzzle({ puzzle, puzzleMine, send, code }) {
  const [mine, setMine] = useState(puzzleMine || null);
  const [shown, setShown] = useState(null);      // a move waiting for the server
  const [feedback, setFeedback] = useState('');   // 'right' | 'wrong' | ''
  const [error, setError] = useState('');
  const [solIdx, setSolIdx] = useState(0);
  const busyRef = useRef(false);
  const timers = useRef([]);
  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const round = puzzle?.active ? puzzle.round : 0;
  const running = !!puzzle?.active && puzzle.status === 'running';

  // A new round (or a page that joined mid-round): fetch my own board.
  useEffect(() => { if (puzzleMine) setMine(puzzleMine); }, [puzzleMine]);
  useEffect(() => {
    setShown(null); setFeedback(''); setError(''); setSolIdx(0); busyRef.current = false;
    if (!round) { setMine(null); return undefined; }
    let alive = true;
    send('duelPuzzle', { roomCode: code, action: 'mine' }).then(r => { if (alive && r?.ok) setMine(r.mine || null); });
    return () => { alive = false; };
  }, [round, send, code]);

  // Clock: the server's time when the view was sent, against mine.
  const offsetRef = useRef(0);
  useEffect(() => { if (puzzle?.now) offsetRef.current = Date.now() - puzzle.now; }, [puzzle?.now]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setTick(t => t + 1), 200);
    return () => clearInterval(id);
  }, [running]);
  const elapsed = running ? Math.max(0, Date.now() - offsetRef.current - puzzle.startedAt) : null;

  const myState = mine && mine.round === round ? mine.state : null;   // solving | solved | out
  const canMove = running && myState === 'solving' && !busyRef.current;

  const onDrop = useCallback((from, to, promotion) => {
    if (!running || !mine || mine.state !== 'solving' || busyRef.current) return false;
    const c = new Chess(mine.fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { mv = null; }
    if (!mv) return false;
    busyRef.current = true;
    setError('');
    setShown({ fen: c.fen(), last: { from: mv.from, to: mv.to } });
    send('duelPuzzle', { roomCode: code, action: 'move', from, to, promotion: mv.promotion || undefined }).then(r => {
      if (!r?.ok) {
        busyRef.current = false; setShown(null);
        if (r?.error) setError(r.error);
        return;
      }
      if (!r.right) {
        setFeedback('wrong');
        setMine(m => (m ? { ...m, state: 'out' } : m));
        later(() => { setShown(null); busyRef.current = false; }, 900);
        return;
      }
      setFeedback('right');
      const apply = () => {
        setMine(m => (m ? { ...m, fen: r.fen, last: r.last, state: r.solved ? 'solved' : 'solving' } : m));
        setShown(null); busyRef.current = false;
      };
      if (r.reply) later(apply, REPLY_DELAY_MS); else apply();
      later(() => setFeedback(f => (f === 'right' ? '' : f)), 1200);
    });
    return true;
  }, [running, mine, send, code]);

  // After the round: the solution, step by step.
  const line = useMemo(() => (puzzle?.active && puzzle.status === 'done' ? solutionFens(puzzle) : []), [puzzle]);
  useEffect(() => { setSolIdx(0); }, [line]);

  let view;
  if (line.length) view = line[Math.min(solIdx, line.length - 1)];
  else if (shown) view = shown;
  else if (mine && mine.round === round) view = { fen: mine.fen, last: mine.last };
  else view = puzzle?.active ? { fen: puzzle.fen, last: puzzle.setupMove } : null;

  return { view, myState, canMove, onDrop, feedback, error, elapsed, tick, line, solIdx, setSolIdx };
}

// The line above the board: what to do now.
export function puzzleStatusText(puzzle, run, nameOf) {
  const side = sideToMove(puzzle.fen) === 'white' ? tr('White') : tr('Black');
  if (puzzle.status === 'done') {
    const w = puzzle.winner ? puzzle.players.find(p => p.userId === puzzle.winner) : null;
    return w ? `🏆 ${tr("{v0} solved it first", { v0: nameOf(w.userId) })} · ${fmtMs(w.ms)}` : `🧩 ${tr("Nobody solved this one")}`;
  }
  if (run.feedback === 'wrong' || run.myState === 'out') return `✗ ${tr("Wrong move — you're out this round")}`;
  if (run.myState === 'solved') return `✓ ${tr("Solved! Waiting for the others…")}`;
  if (run.feedback === 'right') return `✓ ${tr("Good — keep going")}`;
  if (!run.myState) return `👀 ${tr("Watching this round")}`;
  return `🧩 ${tr("Find the best move for {v0}", { v0: side })}`;
}
