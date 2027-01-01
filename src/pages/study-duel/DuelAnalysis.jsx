// pages/study-duel/DuelAnalysis.jsx
// Study Duel Phase 4 — shared Analyze. Whoever has the board presses
// "🔍 Analyze"; THEIR browser runs the same Lichess-rule review as the
// dashboard's game Analyze (components/masterGames/analyzeGame.js, judge
// 'lichess') over the main line, reports progress, then sends the result. The
// server keeps it in the room's live board (socket/studyDuelLive.js →
// analysis*), so every player sees the same thing: ?! ? ?? on the moves,
// accuracy per side, the eval graph, and on a marked move what went wrong and
// the best move (drawn as an arrow on everyone's board).
// The engine runner + helpers: ./duelAnalysisRun.js. Styles: css/study-duel.css (sdl-an-).

import React, { useState } from 'react';
import { t as tr } from '../../i18n/LanguageContext';

export const DEPTH = 18;
const MARK = { inaccuracy: '?!', mistake: '?', blunder: '??' };
const LABEL = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };

// White win % per move; click to jump (whoever has the board).
function EvalGraph({ points, cursor, onSeek }) {
  const W = 600, H = 120, n = points.length;
  if (!n) return null;
  const x = (i) => (i / n) * W;
  const y = (w) => H - (w / 100) * H;
  const pts = [[0, y(50)], ...points.map((p, i) => [x(i + 1), y(p.w)])];
  const area = `M0,${H} ` + pts.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join(' ') + ` L${W},${H} Z`;
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const click = (e) => {
    if (!onSeek) return;
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
  };
  return (
    <svg className={`sdl-an-graph${onSeek ? ' is-link' : ''}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onClick={click}
      role="img" aria-label={tr("Evaluation graph")}>
      <rect x="0" y="0" width={W} height={H} className="sdl-an-graph-bg" />
      <path d={area} className="sdl-an-graph-area" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="sdl-an-graph-mid" />
      <path d={line} className="sdl-an-graph-line" />
      {points.map((p, i) => (p.cls === 'blunder' || p.cls === 'mistake') && (
        <circle key={i} cx={x(i + 1)} cy={y(p.w)} r="4" className={`sdl-an-dot is-${p.cls}`} />
      ))}
      {cursor != null && <line x1={x(cursor)} x2={x(cursor)} y1="0" y2={H} className="sdl-an-graph-cursor" />}
    </svg>
  );
}

export default function DuelAnalysisPanel({ live, canControl, myId, nameOf, act, go }) {
  const an = live.analysis;
  const { tree, currentId } = live;
  const [busy, setBusy] = useState(false);
  const mainLen = (() => { let n = 0, id = tree.nodes[tree.rootId].children[0]; while (id && n < 2) { n++; id = tree.nodes[id]?.children[0]; } return n; })();

  const start = async () => { setBusy(true); await act({ type: 'analysisStart', depth: DEPTH }); setBusy(false); };
  const stop = () => act({ type: 'analysisStop' });
  const canStop = canControl || an?.by === myId;

  if (!an) {
    if (!canControl) return null;
    return (
      <div className="sdl-an">
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm sdl-an-go" onClick={start} disabled={busy || mainLen < 2}
          title={mainLen < 2 ? tr("Play or load a game first") : tr("Find the blunders, mistakes and inaccuracies — everyone sees the review")}>
          🔍 {tr("Analyze game")}
        </button>
      </div>
    );
  }

  if (an.status === 'running' || an.status === 'stopped') {
    return (
      <div className="sdl-an">
        <div className="sdl-an-run">
          <span className="sdl-an-run-l">
            {an.status === 'running'
              ? <><span className="ui-spinner" /> {tr("Analyzing… {v0}%", { v0: an.pct })} · {nameOf(an.by) || tr('a player')}</>
              : <>⏸ {tr("Analysis stopped")}</>}
          </span>
          {an.status === 'running' && canStop && <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={stop}>{tr("Stop")}</button>}
          {an.status === 'stopped' && canControl && (
            <>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={start}>🔍 {tr("Analyze again")}</button>
              <button type="button" className="sdl-chat-x" onClick={stop} aria-label={tr("Close")}>×</button>
            </>
          )}
        </div>
        {/* Width comes from the progress, so it stays inline. */}
        {an.status === 'running' && <div className="sdl-an-bar"><span className="sdl-an-bar-fill" style={{ width: `${an.pct}%` }} /></div>}
      </div>
    );
  }

  // Done: per-side summary, graph, the current move's verdict, mistake jumps.
  const ids = an.nodeIds.filter(id => tree.nodes[id] && an.rows[id]);
  const points = ids.map(id => ({ id, w: an.rows[id].wa ?? 50, cls: an.rows[id].cls }));
  const count = (side, cls) => ids.filter(id => an.rows[id].side === side && an.rows[id].cls === cls).length;
  const white = live.meta?.white || tr('White');
  const black = live.meta?.black || tr('Black');
  const cursorIdx = currentId ? ids.indexOf(currentId) : -1;
  const row = currentId ? an.rows[currentId] : null;
  const node = currentId ? tree.nodes[currentId] : null;
  const bad = ids.filter(id => an.rows[id].cls === 'mistake' || an.rows[id].cls === 'blunder' || an.rows[id].cls === 'inaccuracy');
  const nextBad = bad.find(id => ids.indexOf(id) > cursorIdx);
  const prevBad = [...bad].reverse().find(id => ids.indexOf(id) < cursorIdx);
  const mover = (w, side) => Math.round(side === 'w' ? w : 100 - w);

  const sideRow = (side, name, accKey) => (
    <div className="sdl-an-side">
      <span className={`sdl-an-king is-${side}`} aria-hidden="true">{side === 'w' ? '♔' : '♚'}</span>
      <span className="sdl-an-name">{name}</span>
      <span className="sdl-an-acc">{an.accuracy?.[accKey] != null ? `${Math.round(an.accuracy[accKey])}%` : '—'}</span>
      <span className="sdl-an-counts">
        <span className="is-inaccuracy" title={tr("Inaccuracies")}>{count(side, 'inaccuracy')}?!</span>
        <span className="is-mistake" title={tr("Mistakes")}>{count(side, 'mistake')}?</span>
        <span className="is-blunder" title={tr("Blunders")}>{count(side, 'blunder')}??</span>
      </span>
    </div>
  );

  return (
    <div className="sdl-an is-done">
      <div className="sdl-an-head">
        <span className="sdl-an-title">🔍 {tr("Game review")}</span>
        <span className="sdl-an-acc-l">{tr("accuracy")}</span>
        {canControl && <button type="button" className="sdl-chat-x" onClick={stop} aria-label={tr("Close the review")} title={tr("Close the review")}>×</button>}
      </div>
      {sideRow('w', white, 'white')}
      {sideRow('b', black, 'black')}
      <EvalGraph points={points} cursor={cursorIdx >= 0 ? cursorIdx + 1 : (currentId ? null : 0)}
        onSeek={canControl ? (i) => go(i === 0 ? null : ids[i - 1]) : undefined} />
      {row?.cls && node ? (
        <div className={`sdl-an-verdict is-${row.cls}`} role="status">
          <b>{node.san}{MARK[row.cls]} {tr(LABEL[row.cls])}.</b>{' '}
          {row.mate === 'mateLost' ? tr('Lost forced checkmate sequence.')
            : row.mate === 'mateCreated' ? tr('Checkmate is now unavoidable.')
            : tr('Win chance dropped from {v0}% to {v1}% (−{v2}%).', { v0: mover(row.wb, row.side), v1: mover(row.wa, row.side), v2: Math.round(row.drop) })}
          {row.bestSan && <> {tr('{v0} was best.', { v0: row.bestSan })}</>}
        </div>
      ) : (
        <div className="sdl-an-hint">{bad.length ? tr("Step to a marked move to see what went wrong.") : tr("No mistakes found — well played!")}</div>
      )}
      {canControl && bad.length > 0 && (
        <div className="sdl-an-jumps">
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={!prevBad} onClick={() => go(prevBad)}
            title={tr("Previous marked move")} aria-label={tr("Previous marked move")}>◀ {tr("Previous")}</button>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" disabled={!nextBad} onClick={() => go(nextBad)}
            title={tr("Next marked move")} aria-label={tr("Next marked move")}>{tr("Next")} ▶</button>
        </div>
      )}
    </div>
  );
}
