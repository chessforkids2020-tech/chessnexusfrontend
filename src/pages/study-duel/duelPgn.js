// pages/study-duel/duelPgn.js
// The shared board's move tree → PGN text, sidelines included, for the
// "Download PGN" button (nothing in a Study Duel room is saved by us).

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Move number + side to move for the position a node's move is played FROM.
function moveInfo(fen) {
  const parts = String(fen || START_FEN).split(' ');
  return { white: parts[1] !== 'b', no: parseInt(parts[5], 10) || 1 };
}

function line(tree, nodeId, forceNumber) {
  const out = [];
  let id = nodeId;
  let force = forceNumber;
  while (id) {
    const n = tree.nodes[id];
    if (!n) break;
    const { white, no } = moveInfo(tree.nodes[n.parentId]?.fen);
    if (white) out.push(`${no}. ${n.san}`);
    else out.push(force ? `${no}... ${n.san}` : n.san);
    force = false;
    const parent = tree.nodes[n.parentId];
    // Sidelines branch from the parent: print them right after this move.
    if (parent && parent.children[0] === id) {
      for (const alt of parent.children.slice(1)) {
        out.push(`(${line(tree, alt, true)})`);
        force = true;
      }
    }
    id = n.children[0] || null;
  }
  return out.join(' ');
}

export function treeToPgn(tree, { event = 'Study Duel', players = [] } = {}) {
  const root = tree?.nodes?.[tree?.rootId];
  if (!root) return '';
  const d = new Date();
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  const tags = [
    ['Event', event], ['Site', 'Chess Nexus'], ['Date', date],
    ['White', players[0] || '?'], ['Black', players[1] || '?'], ['Result', '*'],
  ];
  if (root.fen !== START_FEN) tags.push(['SetUp', '1'], ['FEN', root.fen]);
  const head = tags.map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n');
  // Black to move first (a FEN start) → "1... e5" style numbering.
  const moves = root.children.length ? line(tree, root.children[0], !moveInfo(root.fen).white) : '';
  return `${head}\n\n${moves} *\n`;
}

export function downloadText(text, filename) {
  const blob = new Blob([text], { type: 'application/x-chess-pgn' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Phase 3 helpers (pages/study-duel/DuelLibrary.jsx) ─────────────────────────
const START_FEN_FULL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NEXUS_RESULT = { white_won: '1-0', black_won: '0-1', draw: '1/2-1/2' };
const tag = (k, v) => `[${k} "${String(v ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;

// A ChessNexus game (flat SAN list, optional custom start) → PGN text.
export function movesToPgn(moves, { startFen, white, black, result, event } = {}) {
  const res = NEXUS_RESULT[result] || (['1-0', '0-1', '1/2-1/2'].includes(result) ? result : '*');
  const tags = [tag('Event', event || '?'), tag('White', white || '?'), tag('Black', black || '?'), tag('Result', res)];
  if (startFen && startFen !== START_FEN_FULL) tags.push(tag('SetUp', '1'), tag('FEN', startFen));
  const parts = (startFen || START_FEN_FULL).split(' ');
  let black2move = parts[1] === 'b';
  let num = parseInt(parts[5], 10) || 1;
  const out = [];
  (moves || []).forEach((san, i) => {
    if (!black2move) out.push(`${num}.`); else if (i === 0) out.push(`${num}...`);
    out.push(san);
    if (black2move) num++;
    black2move = !black2move;
  });
  out.push(res);
  return `${tags.join('\n')}\n\n${out.join(' ')}\n`;
}

// A .pgn file with many games → one PGN text per game (split where a header
// block starts after some movetext).
export function splitPgnGames(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const games = [];
  let cur = [];
  let inMoves = false;
  for (const line of lines) {
    const isTag = /^\s*\[\w+\s+".*"\s*\]\s*$/.test(line);
    if (isTag && inMoves) { games.push(cur.join('\n')); cur = []; inMoves = false; }
    if (!isTag && line.trim()) inMoves = true;
    cur.push(line);
  }
  if (cur.join('').trim()) games.push(cur.join('\n'));
  return games.map(g => g.trim()).filter(Boolean);
}

// The [Tag "value"] pairs of a PGN.
export function pgnTags(pgn) {
  const out = {};
  for (const m of String(pgn || '').matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/gm)) out[m[1]] = m[2].replace(/\\(.)/g, '$1');
  return out;
}

// A single FEN line (not a PGN)?
export function looksLikeFen(text) {
  const t = String(text || '').trim();
  return !/\n/.test(t) && !t.startsWith('[') && /^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+(\s|$)/.test(t);
}
