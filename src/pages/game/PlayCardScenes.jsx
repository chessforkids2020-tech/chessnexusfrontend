// pages/game/PlayCardScenes.jsx — 3D-style illustrations for the Play page
// cards: friends talking over a board, a player facing a robot, replay
// training and an arena with a trophy. Decorative only (aria-hidden).
//
// Everything is drawn with SVG shapes, shaded with gradients for depth. The
// card's --tone colours the shirts and lights, so each scene follows the theme.
// Styles and motion: css/play.css (pl-sc-). No chess glyphs are used.
import React from "react";

const W = 360, H = 220;

// Perspective helpers for a board seen from the front.
function boardGeom(cx, top, bottom, backW, frontW) {
  const at = (f, r) => {           // f 0..8 left→right, r 0..8 back→front
    const y = top + ((bottom - top) * r) / 8;
    const w = backW + ((frontW - backW) * r) / 8;
    return { x: cx - w / 2 + (w * f) / 8, y, s: w / frontW };
  };
  return { at };
}

// A wooden board with thickness, on a table.
function Board3D({ cx = 180, top = 112, bottom = 150, backW = 118, frontW = 166, id }) {
  const g = boardGeom(cx, top, bottom, backW, frontW);
  const cells = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const a = g.at(f, r), b = g.at(f + 1, r), c = g.at(f + 1, r + 1), d = g.at(f, r + 1);
      cells.push(<polygon key={`${r}${f}`} className={(r + f) % 2 ? "pl-sc-dark" : "pl-sc-light"}
                          points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`} />);
    }
  }
  const bl = g.at(0, 0), br = g.at(8, 0), fr = g.at(8, 8), fl = g.at(0, 8);
  return (
    <g>
      {/* table top + front edge + pedestal */}
      <polygon className="pl-sc-table-top" points={`${cx - backW / 2 - 22},${top - 8} ${cx + backW / 2 + 22},${top - 8} ${cx + frontW / 2 + 34},${bottom + 10} ${cx - frontW / 2 - 34},${bottom + 10}`} />
      <rect className="pl-sc-table-front" x={cx - frontW / 2 - 34} y={bottom + 10} width={frontW + 68} height="10" rx="2" />
      <rect className="pl-sc-table-leg" x={cx - 9} y={bottom + 20} width="18" height={H - bottom - 34} />
      <ellipse className="pl-sc-table-leg" cx={cx} cy={H - 13} rx="34" ry="5" />
      {/* board: frame, squares, thickness */}
      <polygon className="pl-sc-frame" points={`${bl.x - 5},${bl.y - 4} ${br.x + 5},${br.y - 4} ${fr.x + 7},${fr.y + 3} ${fl.x - 7},${fl.y + 3}`} />
      {cells}
      <rect className="pl-sc-frame-front" x={fl.x - 7} y={fl.y + 3} width={fr.x - fl.x + 14} height="6" rx="1" />
      <defs>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pl-sc-shine-a" />
          <stop offset="1" className="pl-sc-shine-b" />
        </linearGradient>
      </defs>
      <polygon fill={`url(#${id}-shine)`} points={`${bl.x},${bl.y} ${br.x},${br.y} ${fr.x},${fr.y} ${fl.x},${fl.y}`} />
    </g>
  );
}

// A small piece standing on square (f, r): body + head, scaled by depth.
function Piece({ g, f, r, dark, tall, className = "" }) {
  const p = g.at(f + 0.5, r + 0.6);
  const s = 0.75 + p.s * 0.35;
  const h = (tall ? 17 : 12) * s, w = 7 * s;
  return (
    <g className={`pl-sc-piece ${dark ? "is-dark" : "is-light"} ${className}`}>
      <ellipse cx={p.x} cy={p.y} rx={w * 0.8} ry={w * 0.32} className="pl-sc-piece-shadow" />
      <path d={`M${p.x - w / 2} ${p.y} L${p.x - w / 3} ${p.y - h} L${p.x + w / 3} ${p.y - h} L${p.x + w / 2} ${p.y} Z`} className="pl-sc-piece-body" />
      <circle cx={p.x} cy={p.y - h - w * 0.35} r={w * 0.42} className="pl-sc-piece-body" />
    </g>
  );
}

// A seated person facing right, at the left of the table. `flip` mirrors to the right side.
function Person({ flip, skin = "a", hair = "a", shirt = "a", pose = "play", headset, children }) {
  return (
    <g transform={flip ? `translate(${W} 0) scale(-1 1)` : undefined} className="pl-sc-person">
      <ellipse cx="66" cy={H - 10} rx="44" ry="6" className="pl-sc-shadow" />
      {/* chair: backrest with a lit edge, seat with a front face */}
      <rect x="24" y="92" width="11" height="86" rx="5" className="pl-sc-chair" />
      <rect x="31" y="95" width="3" height="78" rx="1.5" className="pl-sc-lit" />
      <rect x="27" y="150" width="58" height="10" rx="4" className="pl-sc-chair-seat" />
      <rect x="29" y="157" width="54" height="5" rx="2" className="pl-sc-chair-front" />
      <rect x="31" y="160" width="6" height="44" className="pl-sc-chair" />
      <rect x="76" y="160" width="6" height="44" className="pl-sc-chair" />
      {/* legs */}
      <path d="M50 154 L96 158 L98 200" className="pl-sc-legs" />
      <g className={`pl-sc-upper ${pose === "think" ? "is-think" : ""}`}>
        {/* torso, shaded */}
        <path d="M42 156 Q38 112 58 100 Q78 92 92 108 L90 156 Z" className={`pl-sc-shirt shirt-${shirt}`} />
        <path d="M42 156 Q38 112 58 100 L62 156 Z" className="pl-sc-shade" />
        {/* light from the board/screen side */}
        <path d="M80 102 Q91 108 92 120 L90 156 L82 156 Q84 128 80 102 Z" className="pl-sc-hl" />
        {/* head */}
        <ellipse cx="63" cy="84" rx="3.5" ry="5" className={`pl-sc-skin skin-${skin}`} />
        <circle cx="74" cy="80" r="17" className={`pl-sc-skin skin-${skin}`} />
        <circle cx="66" cy="86" r="12" className="pl-sc-face-shade" />
        <circle cx="81" cy="74" r="7" className="pl-sc-face-hl" />
        <circle cx="83" cy="86" r="3" className="pl-sc-cheek" />
        <path d="M57 80 Q55 60 74 60 Q92 60 90 74 Q80 66 66 70 Q60 76 61 86 Z" className={`pl-sc-hair hair-${hair}`} />
        <circle cx="83" cy="79" r="1.9" className="pl-sc-eye" />
        <path d="M84 89 Q87 90 89 88" className="pl-sc-mouth" />
        {headset && (
          <g className="pl-sc-headset">
            <path d="M58 82 A17 17 0 0 1 90 76" className="pl-sc-band" />
            <rect x="54" y="76" width="8" height="13" rx="3" className="pl-sc-cup" />
            <rect x="55.5" y="78" width="2.5" height="8" rx="1.2" className="pl-sc-cup-hl" />
            <path d="M60 89 Q66 100 82 96" className="pl-sc-band" />
            <circle cx="83" cy="96" r="2.4" className="pl-sc-mic" />
          </g>
        )}
        {/* arms */}
        {pose === "think" ? (
          <>
            <path d="M84 114 Q102 124 104 108 Q102 98 92 96" className={`pl-sc-arm shirt-${shirt}`} />
            <circle cx="91" cy="95" r="5" className={`pl-sc-skin skin-${skin}`} />
          </>
        ) : (
          <>
            <path d="M84 114 Q102 128 122 128" className={`pl-sc-arm shirt-${shirt}`} />
            <circle cx="125" cy="128" r="5" className={`pl-sc-skin skin-${skin}`} />
          </>
        )}
      </g>
      {children}
    </g>
  );
}

// Sound waves coming from a speaker's mouth (drawn facing right).
function Waves({ x = 96, y = 92, className = "" }) {
  return (
    <g className={`pl-sc-waves ${className}`}>
      <path d={`M${x} ${y - 5} Q${x + 5} ${y} ${x} ${y + 5}`} />
      <path d={`M${x + 6} ${y - 9} Q${x + 13} ${y} ${x + 6} ${y + 9}`} />
      <path d={`M${x + 12} ${y - 13} Q${x + 21} ${y} ${x + 12} ${y + 13}`} />
    </g>
  );
}

// A speech bubble with a live voice level inside.
function Bubble({ x, y, className = "" }) {
  return (
    <g className={`pl-sc-bubble ${className}`}>
      <rect x={x} y={y} width="64" height="30" rx="12" />
      <path d={`M${x + 18} ${y + 29} L${x + 12} ${y + 40} L${x + 28} ${y + 29}`} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} className="pl-sc-bar" x={x + 13 + i * 9} y={y + 8} width="4" height="14" rx="2" />
      ))}
    </g>
  );
}

function Robot() {
  // Faces left, sitting at the right of the table.
  return (
    <g className="pl-sc-robot">
      <ellipse cx="292" cy={H - 10} rx="46" ry="6" className="pl-sc-shadow" />
      <defs>
        <linearGradient id="rb-metal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="pl-sc-metal-a" />
          <stop offset="1" className="pl-sc-metal-b" />
        </linearGradient>
      </defs>
      {/* stool */}
      <rect x="268" y="160" width="50" height="9" rx="4" className="pl-sc-chair-seat" />
      <rect x="289" y="169" width="8" height="38" className="pl-sc-chair" />
      {/* body */}
      <rect x="262" y="104" width="62" height="58" rx="12" fill="url(#rb-metal)" />
      <rect x="276" y="118" width="30" height="16" rx="4" className="pl-sc-panel" />
      <circle cx="284" cy="126" r="2.6" className="pl-sc-led" />
      <circle cx="292" cy="126" r="2.6" className="pl-sc-led is-b" />
      <circle cx="300" cy="126" r="2.6" className="pl-sc-led is-c" />
      {/* neck + head */}
      <rect x="285" y="94" width="16" height="12" className="pl-sc-joint" />
      <rect x="256" y="48" width="72" height="50" rx="14" fill="url(#rb-metal)" />
      <rect x="262" y="56" width="52" height="34" rx="9" className="pl-sc-screen" />
      <g className="pl-sc-eyes">
        <rect x="270" y="66" width="10" height="13" rx="4" className="pl-sc-eye-glow" />
        <rect x="290" y="66" width="10" height="13" rx="4" className="pl-sc-eye-glow" />
      </g>
      <path d="M276 84 Q285 88 294 84" className="pl-sc-robo-mouth" />
      <rect x="324" y="62" width="7" height="20" rx="3" className="pl-sc-joint" />
      {/* antenna */}
      <path d="M292 48 L292 34" className="pl-sc-antenna" />
      <circle cx="292" cy="31" r="5" className="pl-sc-antenna-light" />
      {/* arm reaching to the board, with a claw */}
      <path d="M264 120 Q246 134 232 128" className="pl-sc-robo-arm" />
      <path d="M232 128 L224 122 M232 128 L224 133" className="pl-sc-claw" />
    </g>
  );
}

// A desk with a computer showing a chessboard, in front of the left-hand
// person (mirrored for the right-hand one).
function ComputerDesk() {
  const cells = [];
  for (let r = 0; r < 4; r++) for (let f = 0; f < 4; f++) {
    const x0 = 120 + f * 11 + r * 0.4, y0 = 84 + r * 8.5 - f * 1.2;
    cells.push(<polygon key={`${r}${f}`} className={(r + f) % 2 ? "pl-sc-dark" : "pl-sc-light"}
                        points={`${x0},${y0} ${x0 + 11},${y0 - 1.2} ${x0 + 11.4},${y0 + 7.3} ${x0 + 0.4},${y0 + 8.5}`} />);
  }
  return (
    <g>
      <ellipse cx="134" cy="206" rx="58" ry="7" className="pl-sc-shadow" />
      {/* the screen's light falling on the player's face */}
      <polygon points="116,80 116,119 60,104 60,70" className="pl-sc-glow-cone" />
      {/* desk: top, lit front edge, front face, legs with a lit side */}
      <polygon className="pl-sc-table-top" points="90,130 176,128 184,140 82,142" />
      <polygon className="pl-sc-table-front" points="82,142 184,140 184,150 82,152" />
      <path d="M82 142 L184 140" className="pl-sc-edge" />
      <rect className="pl-sc-table-leg" x="88" y="151" width="7" height="53" />
      <rect className="pl-sc-lit" x="88" y="151" width="2" height="53" />
      <rect className="pl-sc-table-leg" x="172" y="150" width="7" height="54" />
      <rect className="pl-sc-lit" x="172" y="150" width="2" height="54" />
      {/* keyboard with a front face */}
      <polygon className="pl-sc-keyboard" points="102,132 134,131 137,136 99,137" />
      <polygon className="pl-sc-keyboard-front" points="99,137 137,136 137,138 99,139" />
      {/* mug with steam */}
      <path d="M160 120 Q158 114 161 110 M166 120 Q164 113 167 108" className="pl-sc-steam" />
      <rect x="157" y="121" width="11" height="10" rx="2" className="pl-sc-mug" />
      <ellipse cx="162.5" cy="121" rx="5.5" ry="1.8" className="pl-sc-mug-top" />
      <path d="M168 124 Q172 126 168 129" className="pl-sc-mug-handle" />
      {/* monitor: stand, back slab (thickness), frame, glowing screen */}
      <rect className="pl-sc-joint" x="140" y="118" width="7" height="14" />
      <ellipse className="pl-sc-joint" cx="143.5" cy="132" rx="13" ry="2.5" />
      <polygon className="pl-sc-monitor-back" points="117,74 179,68 179,121 117,120" />
      <polygon className="pl-sc-monitor" points="113,77 175,71 175,124 113,122" />
      <polygon className="pl-sc-screen pl-sc-screen-glow" points="116,80 172,74.5 172,120 116,119" />
      <g className="pl-sc-screen-board">{cells}</g>
      <circle cx="155" cy="96" r="3" className="pl-sc-screen-piece" />
      <polygon points="116,80 140,78 122,119 116,119" className="pl-sc-glare" />
    </g>
  );
}

export function FriendsScene() {
  return (
    <svg className="pl-sc" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {/* floor in perspective */}
      <g className="pl-sc-floor">
        <path d="M0 196 L360 196 M0 210 L360 210 M180 150 L40 220 M180 150 L320 220 M180 150 L120 220 M180 150 L240 220" />
      </g>
      {/* the online link between the two computers */}
      <path d="M170 74 Q180 36 190 74" className="pl-sc-link" />
      <circle cx="180" cy="46" r="5" className="pl-sc-link-dot" />
      <g>
        <ComputerDesk />
        <Person skin="a" hair="a" shirt="a" headset>
          <Waves className="is-a" />
        </Person>
      </g>
      <g transform={`translate(${W} 0) scale(-1 1)`}>
        <ComputerDesk />
        <Person skin="b" hair="b" shirt="b" headset>
          <Waves className="is-b" />
        </Person>
      </g>
      <Bubble x={44} y={14} className="is-a" />
      <Bubble x={252} y={14} className="is-b" />
    </svg>
  );
}

export function RobotScene() {
  const g = boardGeom(180, 112, 150, 118, 166);
  return (
    <svg className="pl-sc" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <Board3D id="rb" />
      <Piece g={g} f={1} r={1} dark tall />
      <Piece g={g} f={4} r={3} dark className="pl-sc-hop is-late" />
      <Piece g={g} f={3} r={6} tall />
      <Piece g={g} f={6} r={5} />
      <Person skin="b" hair="a" shirt="a" pose="think" />
      {/* thinking dots + question mark */}
      <g className="pl-sc-thought">
        <circle cx="104" cy="54" r="3" />
        <circle cx="114" cy="42" r="4.5" />
        <circle cx="130" cy="26" r="13" />
        <text x="130" y="31" textAnchor="middle" className="pl-sc-q">?</text>
      </g>
      <Robot />
    </svg>
  );
}

export function ReplayScene() {
  const g = boardGeom(180, 112, 150, 118, 166);
  const a = g.at(2.5, 5.5), b = g.at(5.5, 2.5);
  return (
    <svg className="pl-sc" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {/* a floating replay screen at the back */}
      <g className="pl-sc-screen3d">
        <polygon points="214,22 334,14 334,86 214,80" className="pl-sc-tv" />
        <polygon points="222,30 326,23 326,78 222,73" className="pl-sc-tv-in" />
        <g className="pl-sc-rewind">
          <path d="M262 50 L250 42 L250 58 Z" />
          <path d="M274 50 L262 42 L262 58 Z" />
        </g>
        <path d="M282 41 L296 50 L282 59 Z" className="pl-sc-playbtn" />
        <rect x="232" y="65" width="86" height="4" rx="2" className="pl-sc-track" />
        <rect x="232" y="65" width="86" height="4" rx="2" className="pl-sc-progress" />
      </g>
      <Board3D id="rp" />
      <Piece g={g} f={2} r={5} />
      <Piece g={g} f={5} r={1} dark tall />
      <Piece g={g} f={1} r={2} dark />
      {/* the move to find: a dashed arrow drawing itself */}
      <path d={`M${a.x} ${a.y - 6} Q${(a.x + b.x) / 2} ${a.y - 40} ${b.x} ${b.y - 6}`} className="pl-sc-arrow" />
      <circle cx={b.x} cy={b.y - 6} r="4" className="pl-sc-arrow-end" />
      <Person skin="a" hair="b" shirt="a" />
    </svg>
  );
}

export function ArenaScene() {
  return (
    <svg className="pl-sc" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {/* spotlights */}
      <path d="M150 0 L210 0 L250 170 L110 170 Z" className="pl-sc-spotlight" />
      {/* podium + trophy */}
      <ellipse cx="180" cy="176" rx="70" ry="10" className="pl-sc-shadow" />
      <polygon points="132,140 228,140 238,150 122,150" className="pl-sc-podium-top" />
      <rect x="122" y="150" width="116" height="28" rx="3" className="pl-sc-podium" />
      <text x="180" y="170" textAnchor="middle" className="pl-sc-podium-no">1</text>
      <g className="pl-sc-trophy">
        <defs>
          <linearGradient id="tr-gold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" className="pl-sc-gold-a" />
            <stop offset=".5" className="pl-sc-gold-b" />
            <stop offset="1" className="pl-sc-gold-a" />
          </linearGradient>
        </defs>
        <path d="M152 52 Q150 36 160 36 L200 36 Q210 36 208 52 Q206 92 180 98 Q154 92 152 52 Z" fill="url(#tr-gold)" />
        <path d="M154 48 Q134 48 138 66 Q142 80 160 82" className="pl-sc-handle" />
        <path d="M206 48 Q226 48 222 66 Q218 80 200 82" className="pl-sc-handle" />
        <rect x="174" y="98" width="12" height="20" fill="url(#tr-gold)" />
        <rect x="160" y="118" width="40" height="10" rx="2" fill="url(#tr-gold)" />
        <rect x="154" y="128" width="52" height="12" rx="3" className="pl-sc-trophy-base" />
        <path d="M166 46 L170 70" className="pl-sc-glint" />
      </g>
      {/* confetti */}
      {[[96, 0], [130, 1], [228, 2], [262, 3], [110, 4], [248, 5]].map(([x, i]) => (
        <rect key={i} x={x} y="-10" width="5" height="9" rx="1" className={`pl-sc-confetti c${i}`} />
      ))}
      {/* two little tables, players at each */}
      <g transform="translate(-18 106) scale(.5)" className="pl-sc-mini">
        <Board3D id="m1" />
        <Person skin="a" hair="a" shirt="a" />
        <Person flip skin="b" hair="b" shirt="b" />
      </g>
      <g transform="translate(198 106) scale(.5)" className="pl-sc-mini">
        <Board3D id="m2" />
        <Person skin="b" hair="b" shirt="b" />
        <Person flip skin="a" hair="a" shirt="a" />
      </g>
    </svg>
  );
}

