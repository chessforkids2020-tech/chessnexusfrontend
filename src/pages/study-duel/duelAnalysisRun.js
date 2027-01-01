// pages/study-duel/duelAnalysisRun.js
// Study Duel shared Analyze — the engine side (see DuelAnalysis.jsx for the
// panel): runs the Lichess-rule review in the browser of the player who pressed
// Analyze and reports to the room; plus helpers the board and move list use.

import { useEffect, useRef } from 'react';
import { analyzeGame } from '../../components/masterGames/analyzeGame';
import { StockfishService } from '../../services/stockfishService';
import { lichessAccuracy } from '../../utils/lichessAccuracy';

// A little lighter than the dashboard review (depth 20 / 15 s) so a room
// isn't kept waiting: depth 18, at most 8 s a position.
const DEPTH = 18;
const MOVE_TIME = 8000;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Runs the engine when the room's analysis is "running" and I started it.
export function useDuelAnalysisRunner({ live, myId, act }) {
  const an = live.analysis;
  const mine = an?.status === 'running' && an.by === myId;
  const key = mine ? `${an.startedAt}` : null;
  const liveRef = useRef(live);
  liveRef.current = live;

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    const engine = new StockfishService();
    const { tree, analysis } = liveRef.current;
    const nodeIds = analysis.nodeIds;
    const sans = nodeIds.map(id => tree.nodes[id]?.san).filter(Boolean);
    const rootFen = tree.nodes[tree.rootId].fen;
    let lastSent = 0, lastPct = 0;
    (async () => {
      try {
        const { analysis: rows } = await analyzeGame(sans, {
          judge: 'lichess', depth: analysis.depth || DEPTH, moveTime: MOVE_TIME, engine,
          startFen: rootFen !== START ? rootFen : undefined,
          isCancelled: () => cancelled,
          onTick: ({ done, total, depth, targetDepth }) => {
            if (cancelled) return;
            const inPos = done < total && depth > 0 ? Math.pow(1.7, depth - targetDepth) : 0;
            const pct = Math.max(1, Math.min(99, Math.floor(((done + inPos) / Math.max(1, total)) * 100)));
            const now = Date.now();
            if (pct - lastPct >= 2 && now - lastSent > 1200) { lastSent = now; lastPct = pct; act({ type: 'analysisProgress', pct }); }
          },
        });
        if (cancelled) return;
        const acc = lichessAccuracy(rows);
        await act({
          type: 'analysisDone',
          rows: rows.map(r => ({ cls: r.classification, mate: r.mateNote, best: r.bestUci, wb: r.winBefore, wa: r.winAfter, drop: r.drop })),
          accuracy: { white: acc.white ?? null, black: acc.black ?? null },
        });
      } catch (e) {
        if (!cancelled && e?.message !== 'cancelled') act({ type: 'analysisStop' });
      } finally { try { engine.quit(); } catch { /* */ } }
    })();
    return () => { cancelled = true; try { engine.quit(); } catch { /* */ } };
  }, [key, act]);
}

// The best move of the move on the board, as an arrow for everyone.
export function bestMoveArrow(live) {
  const row = live.currentId ? live.analysis?.rows?.[live.currentId] : null;
  if (!row?.cls || !row.best) return null;
  return { from: row.best.slice(0, 2), to: row.best.slice(2, 4), color: 'rgba(34,197,94,0.85)' };
}

// ?! ? ?? per node, for the move list.
export function analysisMarks(live) {
  const rows = live.analysis?.status === 'done' ? live.analysis.rows : null;
  if (!rows) return undefined;
  const out = {};
  for (const [id, r] of Object.entries(rows)) if (r.cls && live.tree.nodes[id]) out[id] = r.cls;
  return out;
}
