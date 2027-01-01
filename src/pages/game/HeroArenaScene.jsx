// pages/game/HeroArenaScene.jsx — the faded 3D tournament hall behind the
// Play page's tournament banner: tables in perspective, two players on chairs
// at each board, spotlights overhead. Pure decoration (aria-hidden); no real
// game is shown. Colour comes from currentColor and the card's --tone, so it
// follows every theme. Styles + gentle motion (timings per table by
// nth-of-type, so no inline styles): css/play.css (pl-scene-).
import React from "react";

// One perspective board: 8 columns × 5 visible rows, narrowing to the back.
function Board() {
  const rows = 5, cols = 8;
  const backW = 100, frontW = 140, top = -14, bottom = 22;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const y0 = top + ((bottom - top) * r) / rows;
    const y1 = top + ((bottom - top) * (r + 1)) / rows;
    const w0 = backW + ((frontW - backW) * r) / rows;
    const w1 = backW + ((frontW - backW) * (r + 1)) / rows;
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2) continue;
      const x00 = -w0 / 2 + (w0 * c) / cols, x01 = -w0 / 2 + (w0 * (c + 1)) / cols;
      const x10 = -w1 / 2 + (w1 * c) / cols, x11 = -w1 / 2 + (w1 * (c + 1)) / cols;
      cells.push(<polygon key={`${r}-${c}`} points={`${x00},${y0} ${x01},${y0} ${x11},${y1} ${x10},${y1}`} />);
    }
  }
  return (
    <g className="pl-scene-board">
      <polygon className="pl-scene-board-base" points={`${-backW / 2 - 6},${top - 4} ${backW / 2 + 6},${top - 4} ${frontW / 2 + 8},${bottom + 4} ${-frontW / 2 - 8},${bottom + 4}`} />
      <g className="pl-scene-cells">{cells}</g>
    </g>
  );
}

// A seated player facing the board (drawn facing right; mirrored for the other side).
function Player() {
  return (
    <g className="pl-scene-player">
      {/* chair */}
      <rect x="-128" y="-46" width="10" height="70" rx="4" className="pl-scene-chair" />
      <rect x="-124" y="10" width="40" height="8" rx="3" className="pl-scene-chair" />
      <rect x="-122" y="18" width="5" height="34" className="pl-scene-chair" />
      <rect x="-92" y="18" width="5" height="34" className="pl-scene-chair" />
      {/* body leaning toward the board, head bobbing while thinking */}
      <g className="pl-scene-think">
        <path d="M-116 12 Q-118 -26 -98 -34 Q-82 -38 -76 -20 L-72 6 Z" className="pl-scene-body" />
        <circle cx="-88" cy="-50" r="13" className="pl-scene-body" />
        {/* arm reaching to the table */}
        <path d="M-84 -18 Q-70 -4 -58 0" className="pl-scene-arm" />
      </g>
      {/* legs */}
      <path d="M-110 14 L-80 16 L-78 50" className="pl-scene-arm" />
    </g>
  );
}

// A table: board on top, base, two players, a spotlight, a piece that hops.
function Table({ x, y, s }) {
  return (
    <g className="pl-scene-tbl" transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="40" rx="150" ry="16" className="pl-scene-spot-floor" />
      <path d="M-40 -140 L40 -140 L120 40 L-120 40 Z" className="pl-scene-spot" />
      <Player />
      <g className="pl-scene-mirror" transform="scale(-1 1)"><Player /></g>
      {/* table */}
      <rect x="-78" y="22" width="156" height="8" rx="3" className="pl-scene-table" />
      <rect x="-8" y="30" width="16" height="30" className="pl-scene-table" />
      <rect x="-30" y="58" width="60" height="6" rx="3" className="pl-scene-table" />
      <Board />
      {/* a few pieces; one hops now and then */}
      <rect x="-34" y="-22" width="7" height="12" rx="2" className="pl-scene-piece" />
      <rect x="18" y="-24" width="7" height="13" rx="2" className="pl-scene-piece" />
      <rect x="-6" y="4" width="8" height="14" rx="2" className="pl-scene-piece pl-scene-hop" />
      <rect x="40" y="6" width="8" height="13" rx="2" className="pl-scene-piece" />
      {/* the table clock */}
      <rect x="54" y="12" width="20" height="10" rx="2" className="pl-scene-clock" />
    </g>
  );
}

export default function HeroArenaScene() {
  // Floor grid converging to a vanishing point.
  const vx = 560, vy = 40;
  const floor = [];
  for (let i = -6; i <= 14; i++) floor.push(<line key={`v${i}`} x1={vx} y1={vy} x2={vx + i * 120 - 600} y2={340} />);
  [120, 170, 230, 300].forEach((y, i) => floor.push(<line key={`h${i}`} x1="0" y1={y} x2="1000" y2={y} />));
  return (
    <svg className="pl-scene" viewBox="0 0 1000 340" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
      <g className="pl-scene-floor">{floor}</g>
      {/* back row (smaller, further away), then the front row */}
      <Table x={470} y={120} s={0.55} />
      <Table x={700} y={112} s={0.5} />
      <Table x={905} y={118} s={0.52} />
      <Table x={580} y={238} s={0.85} />
      <Table x={860} y={246} s={0.9} />
    </svg>
  );
}
