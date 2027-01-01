// src/components/coach/AssignmentReview.jsx
//
// "Show assignment" — the board view a coach needs to actually review work.
//
// The results table already told a coach WHETHER a student finished (1✓, 100%),
// but not WHICH position it was or WHAT the student played. Every one of those
// facts was already stored (fenTask.positions, pgnTask.games,
// completions[].fenResults[].moves, completions[].submissionHistory) — it was
// simply never rendered. So this is a display over existing data, not new
// capture.
//
// Layout, as asked: board on the LEFT, students on the RIGHT, the assigned
// positions/games listed under the board. Clicking a student shows their answer
// for the selected position, with every attempt.
//
// Only for the two types where a board means anything — 'fen_solution' (Play vs
// Stockfish, which class homework also uses) and 'custom' (find the blunders).
import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import Chessboard from '../Chessboard';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/assignment-review.css';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Seconds → "42s" / "3m 05s". Compact because it sits inside a list label.
function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

// Board size: 360px, but never wider than a phone screen allows.
const fitBoard = () => Math.max(220, Math.min(360, (typeof window !== 'undefined' ? window.innerWidth : 400) - 72));

export default function AssignmentReview({ assignment, onClose }) {
  const a = assignment;
  const isBlunder = a?.assignmentType === 'custom';
  const isFen = a?.assignmentType === 'fen_solution';
  // Puzzle assignments: the items are whatever puzzles the STUDENT was served,
  // so unlike the other two types the list depends on which student is selected.
  const isPuzzle = a?.assignmentType === 'puzzle_topic';

  const [itemIdx, setItemIdx] = useState(0);
  const [studentId, setStudentId] = useState(null);
  // Ply the board is showing while stepping through a student's answer.
  const [ply, setPly] = useState(0);
  const [boardWidth, setBoardWidth] = useState(fitBoard);
  useEffect(() => {
    const onResize = () => setBoardWidth(fitBoard());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const completions = a?.completions || [];
  const student = completions.find(c => String(c.studentId) === String(studentId)) || null;

  // The items a coach assigned: FEN positions, or whole games for blunder hunts.
  // For PUZZLE assignments there is no fixed list — each student is served
  // different puzzles — so the items come from the selected student's results.
  const items = useMemo(() => {
    if (isFen) return (a.fenTask?.positions || []).map((p, i) => ({
      kind: 'fen', idx: i, fen: p.fen, tag: p.tag,
      label: p.tag || tr("Position {v0}", { v0: i + 1 }),
      moveCount: p.userMoveCount,
    }));
    if (isBlunder) return (a.pgnTask?.games || []).map((g, i) => ({
      kind: 'game', idx: i, pgn: g.pgn, blunders: g.blunders || [],
      label: g.title || tr("Game {v0}", { v0: i + 1 }),
    }));
    if (isPuzzle) return (student?.puzzleResults || []).map((r, i) => ({
      kind: 'puzzle', idx: i, fen: r.fen,
      // Time is in the label so the coach can scan the list for the slow ones
      // without opening each puzzle. 0 = recorded before timing existed.
      label: `${r.solved ? '✅' : '❌'} Puzzle ${i + 1}${r.timeTakenSec ? ` · ${fmtDuration(r.timeTakenSec)}` : ''}`,
      attempts: r.attempts || [],
      solution: r.solution || [],
      solved: !!r.solved,
      timeTakenSec: r.timeTakenSec || 0,
    }));
    return [];
  }, [a, isFen, isBlunder, isPuzzle, student]);

  const item = items[itemIdx] || null;

  useEffect(() => { setPly(0); }, [itemIdx, studentId]);

  // The move list to replay: the student's answer for this position, or (with no
  // student picked) the game itself for a blunder hunt.
  const line = useMemo(() => {
    if (!item) return [];
    if (item.kind === 'fen') {
      const r = student?.fenResults?.[item.idx];
      // Prefer the FULL line (student + engine interleaved) — it is a real,
      // legal sequence so the board can be stepped through move by move.
      // `moves` is the student's half only and cannot be replayed; it stays as
      // the fallback for runs recorded before the line was captured.
      if (r?.line?.length) return r.line.map(x => x.san);
      return r?.moves || [];
    }
    // Blunder game: replay the PGN so the coach can see the position in question.
    try {
      const c = new Chess();
      c.loadPgn(item.pgn);
      return c.history();
    } catch { return []; }
  }, [item, student]);

  // Walk the line to the current ply and hand the FEN to the board.
  //
  // IMPORTANT for Play-vs-Stockfish: fenResults[].moves holds ONLY the student's
  // moves — the engine's replies in between were never stored. So a move after
  // the first is illegal from the resulting position and a naive replay silently
  // stalls on move 1. Instead, each student move is shown FROM THE STARTING
  // POSITION: "here is the position, here is the move they chose". That is what a
  // coach is actually judging, and it is honest about the data we have.
  const { fen, lastSan, replayable } = useMemo(() => {
    if (item?.kind === 'puzzle') {
      // Puzzle items are a single position — no line to step through.
      return { fen: item.fen || START_FEN, lastSan: '', replayable: false };
    }
    if (item?.kind === 'fen') {
      const base = item.fen || START_FEN;
      const full = !!student?.fenResults?.[item.idx]?.line?.length;
      if (ply === 0) return { fen: base, lastSan: '', replayable: full };
      let c;
      try { c = new Chess(base); } catch { return { fen: START_FEN, lastSan: '', replayable: full }; }
      if (full) {
        // Real game: walk the whole line up to this ply.
        let san = '';
        for (let i = 0; i < ply && i < line.length; i++) {
          try { const m = c.move(line[i], { sloppy: true }); san = m ? m.san : san; }
          catch { break; }
        }
        return { fen: c.fen(), lastSan: san, replayable: true };
      }
      // LEGACY run: only the student's moves were stored, so each is shown from
      // the start position — move 2 is illegal after move 1 without the engine's
      // reply in between.
      let san = '';
      try { const m = c.move(line[ply - 1], { sloppy: true }); san = m ? m.san : ''; }
      catch { /* not legal from the start — show the start position */ }
      return { fen: san ? c.fen() : base, lastSan: san, replayable: false };
    }
    // Blunder games ARE a full legal line, so they replay properly.
    let c;
    try { c = new Chess(START_FEN); } catch { return { fen: START_FEN, lastSan: '', replayable: true }; }
    let san = '';
    for (let i = 0; i < ply && i < line.length; i++) {
      try { const m = c.move(line[i], { sloppy: true }); san = m ? m.san : san; }
      catch { break; }
    }
    return { fen: c.fen(), lastSan: san, replayable: true };
  }, [item, line, ply]);

  if (!a) return null;

  return (
    <div className="car-backdrop" onClick={onClose}>
      <div className="car-modal" role="dialog" aria-modal="true" aria-label={a.title} onClick={e => e.stopPropagation()}>
        <div className="car-head">
          <div className="car-head-text">
            <div className="car-title">{a.title}</div>
            <div className="car-sub">
              {isFen ? tr('🤖 Play vs Stockfish') : isPuzzle ? tr('🧩 Puzzles') : tr('🔎 Find the blunders')}
              {' · '}{items.length}{' '}
              {isFen ? 'position(s)' : isPuzzle ? 'puzzle(s)' : 'game(s)'}
            </div>
          </div>
          <button type="button" className="car-close" onClick={onClose} aria-label={tr("Close")}>✕</button>
        </div>

        <div className="car-body">
          {/* ── LEFT: board + the assigned items ── */}
          <div className="car-left">
            <div className="car-board">
              <Chessboard position={fen} boardWidth={boardWidth} />
            </div>

            {/* Replay controls — only meaningful once there are moves to step. */}
            {line.length > 0 && (
              <div className="car-nav">
                <button type="button" className="car-nav-btn" onClick={() => setPly(0)} disabled={ply === 0} aria-label={tr("First move")}>⏮</button>
                <button type="button" className="car-nav-btn" onClick={() => setPly(p => Math.max(0, p - 1))} disabled={ply === 0} aria-label={tr("Previous move")}>◀</button>
                <span className="car-nav-info">
                  {ply === 0
                    ? (replayable ? 'Start' : 'Position')
                    : `${replayable ? '' : tr('Move ')}${ply}. ${lastSan}`}
                  <span className="car-nav-of"> / {line.length}</span>
                </span>
                <button type="button" className="car-nav-btn" onClick={() => setPly(p => Math.min(line.length, p + 1))} disabled={ply >= line.length} aria-label={tr("Next move")}>▶</button>
                <button type="button" className="car-nav-btn" onClick={() => setPly(line.length)} disabled={ply >= line.length} aria-label={tr("Last move")}>⏭</button>
              </div>
            )}

            {!replayable && line.length > 1 && (
              <div className="car-muted car-center car-tiny">
                Each move is shown from the starting position — the engine's replies
                in between aren't recorded.
              </div>
            )}

            {/* What the coach assigned. */}
            <div className="car-items-wrap">
              <div className="car-label">{tr("What you assigned")}</div>
              <div className="car-items">
                {items.map((it, i) => (
                  <button
                    type="button"
                    key={i}
                    className="car-item"
                    data-on={i === itemIdx ? '1' : undefined}
                    onClick={() => setItemIdx(i)}
                  >
                    {it.label}
                    {it.kind === 'fen' && it.moveCount === 0 && <span className="car-item-hint"> {tr("· play to the end")}</span>}
                    {it.kind === 'game' && <span className="car-item-hint"> · {it.blunders.length} blunder(s)</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ── RIGHT: students, and the picked student's answer ── */}
          <div className="car-right">
            <div className="car-label">{tr("Students")}</div>
            <div className="car-students">
              {completions.map(c => {
                const done = c.status === 'completed';
                const on = String(c.studentId) === String(studentId);
                return (
                  <button
                    type="button"
                    key={c.studentId}
                    className="car-student"
                    data-on={on ? '1' : undefined}
                    onClick={() => setStudentId(on ? null : c.studentId)}
                  >
                    <span className="car-student-name">{c.studentName || tr('Student')}</span>
                    <span className="car-student-mark" data-done={done ? '1' : undefined}>{done ? '✓' : '·'}</span>
                  </button>
                );
              })}
            </div>

            <div className="car-answer">
              {!student ? (
                <div className="car-muted">{tr("Pick a student to see what they played.")}</div>
              ) : isPuzzle ? (
                <>
                  <PuzzleTimeSummary results={student.puzzleResults || []} />
                  <PuzzleAnswer item={item} />
                </>
              ) : isFen ? (
                <FenAnswer student={student} item={item} onJump={setPly} ply={ply} />
              ) : (
                <BlunderAnswer student={student} item={item} allItems={items} gameIndex={itemIdx} />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Play vs Stockfish: the moves this student played on THIS position ────────
function FenAnswer({ student, item, onJump, ply }) {
  if (!item) return null;
  const r = student.fenResults?.[item.idx];
  if (!r) return <div className="car-muted">{student.studentName} hasn't attempted this position yet.</div>;
  const moves = r.moves || [];
  return (
    <div>
      <div className="car-verdict">
        <span className="car-pill" data-tone={r.passed ? 'ok' : 'no'}>{r.passed ? '✓ Solved' : '✗ Missed'}</span>
        {!r.passed && r.engineBestMove && (
          <span className="car-muted"> {tr("· engine wanted")} <b className="car-strong">{r.engineBestMove}</b></span>
        )}
      </div>
      {/* Prefer the FULL line — student and engine moves interleaved — so the
          coach sees the real game, not a list of orphaned student moves. */}
      {r.line?.length ? (
        <>
          <div className="car-label">{tr("The game — click any move to jump")}</div>
          <div className="car-moves">
            {r.line.map((mv, i) => (
              <button
                type="button"
                key={i}
                className="car-move"
                data-by={mv.by === 'engine' ? 'engine' : 'student'}
                data-on={ply === i + 1 ? '1' : undefined}
                title={mv.by === 'engine' ? 'Stockfish' : student.studentName}
                onClick={() => onJump(i + 1)}
              >
                {mv.san}
              </button>
            ))}
          </div>
          <div className="car-muted car-tiny car-legend">
            <span className="car-dot" data-by="student">●</span> {student.studentName}
            <span className="car-dot" data-by="engine">●</span> {tr("Stockfish")}
          </div>
        </>
      ) : moves.length === 0 ? (
        <div className="car-muted">{tr("No moves recorded.")}</div>
      ) : (
        <>
          <div className="car-label">{tr("Their moves — click to jump")}</div>
          <div className="car-moves">
            {moves.map((m, i) => (
              <button type="button" key={i} className="car-move" data-on={ply === i + 1 ? '1' : undefined} onClick={() => onJump(i + 1)}>
                {i + 1}. {m}
              </button>
            ))}
          </div>
          {/* Older run: the engine's replies were never stored, so these cannot
              be replayed as a game. */}
          <div className="car-muted car-tiny">
            Each move is shown from the starting position — this run predates
            recording the engine's replies.
          </div>
        </>
      )}
      <div className="car-muted car-gap">
        Runs: {student.fenRuns || 1} · overall {student.fenSolved || 0}/{student.fenTotal || 0}
      </div>
    </div>
  );
}

// ── Find the blunders: every attempt this student made ───────────────────────
//
// Two things here have to match the backend (routes/coach.js submit handler) or
// the coach sees colours that contradict the score the student was given:
//
//  1. SCOPE. The backend pools the correct answers across EVERY game in the
//     assignment and scores one submission against that pool — submissionHistory
//     is assignment-wide, not per-game. So a right answer from game 2 must not be
//     painted red just because the coach is looking at game 1.
//  2. NORMALIZATION. The backend strips + # ! ? and lowercases before comparing.
//     Matching with === here would mark "Qxh7+" wrong against a stored "Qxh7"
//     even though the student was credited for it.
const normalizeMove = (m) => String(m || '').toLowerCase().replace(/[+#!?\s]/g, '');

// ── Puzzle assignment: time spent across the whole assignment ───────────────
// Total and average, plus the split between solved and missed puzzles. That
// split is the useful part: fast-and-wrong means guessing, slow-and-wrong means
// the idea itself has not landed, and they need different teaching.
function PuzzleTimeSummary({ results }) {
  const timed = (results || []).filter(r => (r.timeTakenSec || 0) > 0);
  if (timed.length === 0) return null;

  const total = timed.reduce((n, r) => n + (r.timeTakenSec || 0), 0);
  const solvedRows = timed.filter(r => r.solved);
  const missedRows = timed.filter(r => !r.solved);
  const avg = (rows) => (rows.length
    ? Math.round(rows.reduce((n, r) => n + (r.timeTakenSec || 0), 0) / rows.length)
    : 0);

  return (
    <div className="car-time-summary">
      <span className="car-time" title={tr("Total time across timed puzzles")}>
        ⏱ {fmtDuration(total)} {tr("total")}
      </span>
      <span className="car-time" title={tr("Average over {length} timed puzzle{v1}", { length: timed.length, v1: timed.length === 1 ? '' : 's' })}>
        {fmtDuration(avg(timed))} {tr("avg")}
      </span>
      {solvedRows.length > 0 && (
        <span className="car-time" title={tr("Average on the {length} they solved", { length: solvedRows.length })}>
          ✅ {fmtDuration(avg(solvedRows))}
        </span>
      )}
      {missedRows.length > 0 && (
        <span className="car-time" title={tr("Average on the {length} they missed", { length: missedRows.length })}>
          ❌ {fmtDuration(avg(missedRows))}
        </span>
      )}
    </div>
  );
}

// ── Puzzle assignment: what the student played on ONE puzzle ────────────────
// Coaches previously saw only a tally ("7 of 10, 70%"). This shows the actual
// moves, with the engine line beside them so the coach can see how close the
// student was — a near-miss and a wild guess look identical in a percentage.
function PuzzleAnswer({ item }) {
  if (!item) return <div className="car-muted">{tr("Pick a puzzle on the left.")}</div>;
  const attempts = item.attempts || [];
  return (
    <div>
      <div className="car-label car-verdict-line">
        {item.solved ? tr('✅ Solved') : tr('❌ Not solved')}
        {/* Time spent, beside the verdict: a 5-second wrong answer is a guess,
            a 4-minute wrong answer is a misunderstanding — different lessons. */}
        {item.timeTakenSec > 0 && (
          <span className="car-time" title={tr("Time spent on this puzzle")}>
            ⏱ {fmtDuration(item.timeTakenSec)}
          </span>
        )}
      </div>

      <div className="car-label car-gap">{tr("They played")}</div>
      <div className="car-moves">
        {attempts.length === 0
          ? <span className="car-muted">{tr("No moves recorded.")}</span>
          : attempts.map((x, i) => (
              <span key={i} className="car-chip" data-tone={x.correct ? 'ok' : 'no'}>{x.move}</span>
            ))}
      </div>

      <div className="car-label car-gap">{tr("Engine line")}</div>
      <div className="car-moves">
        {(item.solution || []).length === 0
          ? <span className="car-muted">—</span>
          : item.solution.map((m, i) => <span key={i} className="car-answer-chip">{m}</span>)}
      </div>
    </div>
  );
}

function BlunderAnswer({ student, item, allItems, gameIndex = 0 }) {
  const history = student.submissionHistory || [];
  const answers = item?.blunders || [];
  // Every acceptable answer in the assignment, for colouring attempts.
  const allKeys = useMemo(() => {
    const s = new Set();
    for (const g of allItems || []) {
      for (const b of g.blunders || []) if (b.move) s.add(normalizeMove(b.move));
    }
    return s;
  }, [allItems]);
  return (
    <div>
      <div className="car-label">{tr("The answers")}</div>
      <div className="car-moves">
        {answers.map((b, i) => (
          <span key={i} className="car-answer-chip" title={b.explanation || ''}>
            {b.moveNumber}. {b.move}
            {b.betterMove ? ` → ${b.betterMove}` : ''}
          </span>
        ))}
      </div>

      <div className="car-label car-gap">
        {tr("Their attempts (")}{history.length || (student.attempts || 0)})
      </div>
      {history.length === 0 ? (
        <div className="car-muted">
          {(student.submittedMoves || []).length
            ? <>Last try: {(student.submittedMoves || []).join(', ')}</>
            : 'No attempts yet.'}
        </div>
      ) : (
        history.map((h, i) => {
          // Show THIS game's answers when the submission recorded them per game.
          // Older records only have the flat list across all games, so fall back
          // to that rather than showing nothing — but say which it is, so a coach
          // is never misled about who answered what.
          const hasPerGame = Array.isArray(h.perGame) && h.perGame.length > 0;
          const moves = hasPerGame
            ? (h.perGame[gameIndex] || [])
            : (h.submittedMoves || []);
          return (
            <div key={i} className="car-try">
              <span className="car-pill" data-tone={h.passed ? 'ok' : 'no'}>{tr("Try")} {i + 1}</span>
              <span className="car-try-moves">
                {moves.length
                  ? moves.map((m, j) => {
                      const right = allKeys.has(normalizeMove(m));
                      return <span key={j} className="car-chip" data-tone={right ? 'ok' : 'no'}>{m}</span>;
                    })
                  : <span className="car-muted">{tr("nothing submitted")}</span>}
              </span>
              <span className="car-muted car-try-found">
                {hasPerGame ? tr("found {v0} overall", { v0: h.foundCount || 0 }) : tr("found {v0} (all games)", { v0: h.foundCount || 0 })}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}
