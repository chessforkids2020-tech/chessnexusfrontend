// components/masterGames/TreeMoveList.jsx
// Lichess-style move list over a move TREE (components/masterGames/moveTree.js
// shape). Used by the repertoire builder and the Study Duel room.
// Styles: css/master-games.css (mrp-moves …).
//
// Props: tree, activeId (current move, highlighted), onGo(nodeId) — or no
// onGo for a read-only list — emptyText, and optional marks
// { nodeId: 'inaccuracy' | 'mistake' | 'blunder' } (engine review: ?! ? ??).

import React from 'react';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/master-games.css';

// ── Lichess-style move list over a move TREE ─────────────────────────────────
// Main line = a 2-column numbered table (White | Black). Whenever a main-line move
// has a comment or a real sideline (2nd+ child), a full-width block is inserted
// right after it: the comment text, then each variation rendered inline as (…).

// Render a variation (a sideline) inline: "d5 4.exd5 Na5 …", following firstborn,
// and recursing into its own nested sidelines/comments as parenthesised groups.
function VariationInline({ tree, nodeId, ply, activeId, onGo, first }) {
  const out = [];
  let cur = nodeId; let p = ply; let showNum = first;
  while (cur) {
    const id = cur; // block-scoped copy so each onClick closes over the RIGHT id
    const n = tree.nodes[id];
    if (!n || !n.san) break;
    const label = p % 2 === 1 ? `${Math.ceil(p / 2)}.` : (showNum ? `${Math.ceil(p / 2)}…` : '');
    out.push(
      <span key={id}>
        {label && <span className="mrp-vnum">{label}</span>}
        <button type="button" className={`mrp-vmove${id === activeId ? ' is-current' : ''}`} onClick={onGo ? () => onGo(id) : undefined} disabled={!onGo}>{n.san}</button>{' '}
      </span>
    );
    if (n.comment) out.push(<span key={`c${id}`} className="mrp-vcomment">{n.comment} </span>);
    const kids = n.children || [];
    for (let i = 1; i < kids.length; i++) {
      out.push(<span key={`v${id}-${i}`}>(<VariationInline tree={tree} nodeId={kids[i]} ply={p + 1} activeId={activeId} onGo={onGo} first />) </span>);
    }
    cur = kids[0] || null; p += 1; showNum = kids.length > 1; // after a branch, re-show black number
  }
  return <>{out}</>;
}

const MARK = { inaccuracy: '?!', mistake: '?', blunder: '??' };

export default function MoveList({ tree, activeId, onGo, emptyText, marks }) {
  const root = tree?.nodes?.[tree?.rootId];
  if (!root || (root.children || []).length === 0) {
    return <div className="mrp-moves-empty">{emptyText || tr("Play moves on the board to build your line.")}</div>;
  }
  // Walk the main line (firstborn chain) collecting nodes.
  const main = [];
  let cur = root;
  while (cur && (cur.children || []).length) { const c = tree.nodes[cur.children[0]]; if (!c) break; main.push({ node: c, parent: cur }); cur = c; }

  const cellFor = (item) => {
    if (!item) return <span className="mrp-vnum">…</span>;
    const n = item.node;
    const mark = marks?.[n.id];
    return (
      <button type="button" className={`mrp-move${n.id === activeId ? ' is-current' : ''}${n.comment ? ' is-noted' : ''}${mark ? ` is-${mark}` : ''}`}
        onClick={onGo ? () => onGo(n.id) : undefined} disabled={!onGo}>
        {n.san}{mark && <span className="mrp-mark">{MARK[mark]}</span>}
      </button>
    );
  };

  const rows = [];
  for (let i = 0; i < main.length; i += 2) rows.push({ no: i / 2 + 1, white: main[i], black: main[i + 1] || null });

  const extras = (item) => {
    if (!item) return null;
    const n = item.node;
    const hasSide = (n.children || []).length > 1;
    if (!n.comment && !hasSide) return null;
    return (
      <div className="mrp-extra" key={`x${n.id}`}>
        {n.comment && <span>{n.comment} </span>}
        {(n.children || []).slice(1).map((cid) => (
          <span key={cid} className="mrp-var">(<VariationInline tree={tree} nodeId={cid} ply={main.indexOf(item) + 2} activeId={activeId} onGo={onGo} first />)</span>
        ))}
      </div>
    );
  };

  return (
    <div className="mrp-moves">
      {rows.map((r) => (
        <React.Fragment key={r.no}>
          <div className="mrp-row">
            <span className="mrp-num">{r.no}</span>
            <span className="mrp-cell">{cellFor(r.white)}</span>
            <span className="mrp-cell">{cellFor(r.black)}</span>
          </div>
          {extras(r.white)}
          {extras(r.black)}
        </React.Fragment>
      ))}
    </div>
  );
}

