// pages/study-duel/DuelPuzzle.jsx — 🧩 Puzzles together (a race).
//   DuelPuzzlePicker  the level + Healthy Mix / theme / pieces dialog
//   DuelPuzzleBoard   my own board for the round (middle column)
//   DuelPuzzlePanel   the race: who's solving, who's out, who won, the
//                     solution afterwards, wins this session (right column)
// Whoever solves the whole line first wins the round; a wrong move puts that
// player out for the round. The host or whoever has the board picks puzzles.
// Rules + the secret solution: backend socket/duelPuzzle.js. Board logic:
// duelPuzzleRun.js. Styles: css/study-duel.css (sdl-pz-).

import React, { useEffect, useRef, useState } from 'react';
import api from '../../api';
import Chessboard from '../../components/Chessboard';
import { t as tr } from '../../i18n/LanguageContext';
import DuelAvatar from './DuelAvatar';
import { fmtMs, sideToMove } from './duelPuzzleRun';

const LEVELS = [[400, 800], [801, 1000], [1001, 1200], [1201, 1400], [1401, 1600], [1601, 1800], [1801, 2000], [2001, 2400], [2401, 3000]];
const PIECES = [3, 4, 5, 6, 7, 8, 10, 12, 16, 20, 24, 32];

// Themes only change when puzzles are imported: one load per page.
let themesCache = null;

export function DuelPuzzlePicker({ onClose, onStart, canLead, last }) {
  const [level, setLevel] = useState(last ? `${last.min}-${last.max}` : '1001-1200');
  const [themes, setThemes] = useState(themesCache);
  const [theme, setTheme] = useState(last?.theme || '');
  const [pieces, setPieces] = useState(last?.pieces ? String(last.pieces) : '');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    if (!themesCache) {
      api.get('/api/studysparring/library/puzzle-themes')
        .then(r => { themesCache = r.data?.themes || []; if (alive) setThemes(themesCache); })
        .catch(() => { if (alive) setThemes([]); });
    }
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => { alive = false; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const start = async (mode) => {
    const [min, max] = level.split('-').map(Number);
    const params = { mode, min, max };
    if (mode === 'theme') params.theme = theme;
    if (mode === 'pieces') params.pieces = Number(pieces);
    setBusy(mode); setErr('');
    const r = await onStart(params);
    setBusy('');
    if (!r?.ok) setErr(tr(r?.error || 'Could not start the puzzle.'));
  };

  const spin = (mode) => (busy === mode ? <span className="ui-spinner" /> : null);

  return (
    <div className="sdl-lib-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sdl-lib sdl-save sdl-pz-pick" role="dialog" aria-modal="true" aria-label={tr("Puzzles together")} tabIndex={-1} ref={ref}>
        <header className="sdl-lib-head">
          <span className="sdl-save-title">🧩 {tr("Puzzles together")}</span>
          <button type="button" className="sdl-chat-x" onClick={onClose} aria-label={tr("Close")}>×</button>
        </header>
        {!canLead && <div className="sdl-lib-note">{tr("Only the host or whoever has the board can start a puzzle.")}</div>}
        <div className="sdl-lib-body">
          <p className="sdl-lib-muted">{tr("Everyone gets the same puzzle on their own board. Whoever solves it first wins the round — one wrong move and you're out for that puzzle.")}</p>
          <label className="sdl-save-l">{tr("Puzzle level")}
            <select className="ui-select" value={level} onChange={(e) => setLevel(e.target.value)}>
              {LEVELS.map(([a, b]) => <option key={a} value={`${a}-${b}`}>{a}–{b}</option>)}
            </select>
          </label>

          <button type="button" className="sdl-pz-mode" disabled={!canLead || !!busy} onClick={() => start('healthymix')}>
            <span className="sdl-pz-mode-i" aria-hidden="true">🥗</span>
            <span className="sdl-pz-mode-t">
              <b>{tr("Healthy Mix")}</b>
              <span>{tr("A bit of everything at this level")}</span>
            </span>
            {spin('healthymix') || <span className="sdl-pz-mode-go" aria-hidden="true">▶</span>}
          </button>

          <div className="sdl-pz-row">
            <span className="sdl-pz-row-i" aria-hidden="true">🎯</span>
            <select className="ui-select" value={theme} onChange={(e) => setTheme(e.target.value)} aria-label={tr("Theme")} disabled={!themes}>
              <option value="">{themes ? tr("Pick a theme…") : tr("Loading…")}</option>
              {(themes || []).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!canLead || !theme || !!busy} onClick={() => start('theme')}>
              {spin('theme')} {tr("Start")}
            </button>
          </div>

          <div className="sdl-pz-row">
            <span className="sdl-pz-row-i" aria-hidden="true">♞</span>
            <select className="ui-select" value={pieces} onChange={(e) => setPieces(e.target.value)} aria-label={tr("Pieces on the board")}>
              <option value="">{tr("Pieces on the board…")}</option>
              {PIECES.map(n => <option key={n} value={n}>{tr("{v0} pieces", { v0: n })}</option>)}
            </select>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!canLead || !pieces || !!busy} onClick={() => start('pieces')}>
              {spin('pieces')} {tr("Start")}
            </button>
          </div>

          {err && <div className="sdl-lib-err" role="alert">{err}</div>}
          <p className="sdl-lib-muted">{tr("Practice only — your puzzle rating never changes here.")}</p>
        </div>
      </div>
    </div>
  );
}

export function DuelPuzzleBoard({ puzzle, run, boardSize, isDesktop, resizeProps }) {
  const { view, canMove, onDrop, feedback } = run;
  if (!view) return null;
  return (
    <div className={`sdl-board sdl-pz-board${feedback ? ` is-${feedback}` : ''}`} style={isDesktop ? { width: boardSize } : undefined}>
      <Chessboard
        position={view.fen}
        boardWidth={boardSize}
        orientation={sideToMove(puzzle.fen)}
        draggable={canMove}
        onDrop={onDrop}
        lastMove={view.last || null}
        coordinatesInside
        desktopHeightRatio={1}
        {...resizeProps}
        coordinateScale={boardSize > 700 ? 0.38 : boardSize > 480 ? 0.48 : 0.7}
      />
    </div>
  );
}

const STATE_ORDER = { solved: 0, solving: 1, out: 2 };

export function DuelPuzzlePanel({ puzzle, run, players, myId, canLead, onAction, onPick }) {
  const nameOf = (id) => players.find(p => p.userId === id)?.username || tr('Player');
  const picOf = (id) => players.find(p => p.userId === id)?.avatarUrl || null;
  const done = puzzle.status === 'done';
  const racers = [...puzzle.players].sort((a, b) => {
    if (a.state === 'solved' && b.state === 'solved') return puzzle.order.indexOf(a.userId) - puzzle.order.indexOf(b.userId);
    return (STATE_ORDER[a.state] - STATE_ORDER[b.state]) || (b.moves - a.moves);
  });
  const scores = Object.entries(puzzle.scores || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const [busy, setBusy] = useState('');
  const doAct = async (action, extra) => {
    setBusy(action);
    await onAction(action, extra);
    setBusy('');
  };
  const { line, solIdx, setSolIdx } = run;

  return (
    <div className="sdl-pz">
      <div className="sdl-pz-head">
        <span className="sdl-pz-title">🧩 {tr("Puzzle race")}</span>
        <span className="sdl-pz-round">{tr("Round {v0}", { v0: puzzle.round })}</span>
      </div>
      <div className="sdl-pz-chips">
        {puzzle.rating ? <span className="sdl-tag" data-tone="accent">★ {puzzle.rating}</span> : null}
        {puzzle.theme ? <span className="sdl-tag" data-tone="warning">{puzzle.theme}</span> : null}
        <span className="sdl-tag is-muted">{puzzle.solverMoves === 1 ? tr("1 move to find") : tr("{v0} moves to find", { v0: puzzle.solverMoves })}</span>
        {!done && run.elapsed != null && <span className="sdl-pz-clock" aria-label={tr("Time")}>⏱ {fmtMs(run.elapsed)}</span>}
      </div>

      <ul className="sdl-pz-list" aria-label={tr("Players in this round")}>
        {racers.map(p => {
          const first = puzzle.winner === p.userId;
          return (
            <li key={p.userId} className={`sdl-pz-racer is-${p.state}${p.userId === myId ? ' is-me' : ''}${first ? ' is-first' : ''}`}>
              <DuelAvatar url={picOf(p.userId)} seed={p.userId} className="sdl-person-pic" />
              <div className="sdl-pz-racer-t">
                <div className="sdl-person-name">
                  <span className="sdl-player-n">{nameOf(p.userId)}</span>
                  {p.userId === myId && <span className="sdl-you">{tr("You")}</span>}
                </div>
                <div className="sdl-pz-dots" aria-label={tr("{v0} of {v1} moves", { v0: p.moves, v1: puzzle.solverMoves })}>
                  {Array.from({ length: puzzle.solverMoves }, (_, i) => (
                    <span key={i} className={`sdl-pz-dot${i < p.moves ? ' is-on' : ''}${p.state === 'out' && i === p.moves ? ' is-x' : ''}`} />
                  ))}
                </div>
              </div>
              <span className="sdl-pz-res">
                {p.state === 'solved' && <>{first ? '🏆' : '✓'} <span className="sdl-pz-ms">{fmtMs(p.ms)}</span></>}
                {p.state === 'out' && <span className="sdl-pz-out">✗ {done && p.wrong ? p.wrong : tr("Out")}</span>}
                {p.state === 'solving' && <span className="sdl-pz-thinking">{done ? tr("Didn't finish") : tr("Thinking…")}</span>}
              </span>
            </li>
          );
        })}
      </ul>

      {done && line.length > 1 && (
        <div className="sdl-pz-sol">
          <div className="sdl-an-acc-l">{tr("Solution")}</div>
          <div className="sdl-pz-sol-moves">
            {puzzle.solution.map((san, i) => (
              <button key={i} type="button" className={`sdl-pz-san${i % 2 ? ' is-reply' : ''}`} aria-pressed={solIdx === i + 1}
                onClick={() => setSolIdx(i + 1)}>{san}</button>
            ))}
          </div>
          <div className="sdl-pz-sol-nav">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={() => setSolIdx(0)} disabled={solIdx === 0} aria-label={tr("Start")}>⏮</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={() => setSolIdx(Math.max(0, solIdx - 1))} disabled={solIdx === 0} aria-label={tr("Back")}>◀</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={() => setSolIdx(Math.min(line.length - 1, solIdx + 1))} disabled={solIdx >= line.length - 1} aria-label={tr("Forward")}>▶</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-icon mos-nav-btn" onClick={() => setSolIdx(line.length - 1)} disabled={solIdx >= line.length - 1} aria-label={tr("End")}>⏭</button>
          </div>
        </div>
      )}

      {scores.length > 0 && (
        <div className="sdl-pz-wins">
          <span className="sdl-an-acc-l">{tr("Wins")}</span>
          {scores.map(([id, n]) => (
            <span key={id} className={`sdl-pz-win${id === myId ? ' is-me' : ''}`}>{nameOf(id)} <b>{n}</b></span>
          ))}
        </div>
      )}

      {canLead ? (
        <div className="sdl-pz-acts">
          {!done && (
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!!busy}
              onClick={() => doAct('end')}>{busy === 'end' ? <span className="ui-spinner" /> : '⏹'} {tr("End round")}</button>
          )}
          {done && (
            <>
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm sdl-pz-next" disabled={!!busy}
                onClick={() => doAct('start', { params: puzzle.params })}>{busy === 'start' ? <span className="ui-spinner" /> : null} {tr("Next puzzle")} ▶</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={!!busy}
                onClick={() => doAct('toBoard')} title={tr("Study this puzzle on the shared board")}>📋 {tr("Put on board")}</button>
            </>
          )}
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={!!busy} onClick={onPick}>⚙ {tr("Change")}</button>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={!!busy}
            onClick={() => { if (done || window.confirm(tr("Stop this puzzle for everyone?"))) doAct('close'); }}>✕ {tr("Back to the board")}</button>
        </div>
      ) : (
        <p className="sdl-an-hint">{done ? tr("Waiting for the host to pick the next puzzle…") : tr("First to solve it wins — then everyone sees the answer.")}</p>
      )}
      {run.error && <div className="sdl-lib-err" role="alert">{tr(run.error)}</div>}
    </div>
  );
}
