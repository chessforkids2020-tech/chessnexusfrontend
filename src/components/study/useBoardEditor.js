// components/study/useBoardEditor.js
// State and pointer handling for the study page's "Edit position" board
// (components/study/StudyEditBoard.jsx — see there for what it does).
import { useEffect, useRef, useState } from 'react';

export const FILES = 'abcdefgh';
const DRAG_START = 6;      // px the pointer must travel before a press becomes a drag
export const CURSOR_GAP = 10;     // the cursor ghost sits this far below-right of the pointer

export const pieceCode = (p) => (p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase();

export function parsePlacement(fen) {
  const map = {};
  const rows = (fen || '').split(' ')[0].split('/');
  rows.slice(0, 8).forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { if (f < 8) map[FILES[f] + (8 - r)] = ch; f += 1; }
    }
  });
  return map;
}

function placementOf(map) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    let row = '';
    let empty = 0;
    for (const file of FILES) {
      const p = map[file + rank];
      if (p) { if (empty) { row += empty; empty = 0; } row += p; } else empty += 1;
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join('/');
}

export function useBoardEditor({ fen, onFenChange, orientation }) {
  const [tool, setTool] = useState(undefined);
  const [pointer, setPointer] = useState(null);   // mouse position, for the cursor ghost
  const [drag, setDrag] = useState(null);         // { piece, from, x, y } while dragging
  const [flyers, setFlyers] = useState([]);
  const [bump, setBump] = useState(0);            // the basket wiggles when this changes
  const [tracking, setTracking] = useState(false);
  const boardRef = useRef(null);
  const pressRef = useRef(null);
  const flyId = useRef(0);

  // Everything the window listeners need, always current.
  const live = useRef({});
  live.current = { fen, onFenChange, orientation, tool };

  const commit = (mutate) => {
    const cur = live.current.fen;
    if (!cur) return;
    const m = parsePlacement(cur);
    mutate(m);
    const f = cur.split(' ');
    f[0] = placementOf(m);
    live.current.onFenChange(f.join(' '));
  };

  const geom = () => {
    const r = boardRef.current?.getBoundingClientRect();
    return r ? { r, sq: r.width / 8 } : null;
  };
  const squareAt = (x, y) => {
    const g = geom();
    if (!g) return null;
    const c = Math.floor((x - g.r.left) / g.sq);
    const w = Math.floor((y - g.r.top) / g.sq);
    if (c < 0 || c > 7 || w < 0 || w > 7) return null;
    return live.current.orientation === 'black' ? FILES[7 - c] + (w + 1) : FILES[c] + (8 - w);
  };
  const centerOf = (s) => {
    const g = geom();
    if (!g) return null;
    const fi = FILES.indexOf(s[0]);
    const rank = Number(s[1]);
    const black = live.current.orientation === 'black';
    const col = black ? 7 - fi : fi;
    const row = black ? rank - 1 : 8 - rank;
    return { x: g.r.left + (col + 0.5) * g.sq, y: g.r.top + (row + 0.5) * g.sq, size: g.sq };
  };
  const cursorSize = () => Math.max(28, Math.round((geom()?.sq || 60) * 0.6));
  // Centre of the cursor ghost (piece or basket) for a pointer position.
  const ghostCenter = (x, y, size) => ({ x: x + CURSOR_GAP + size / 2, y: y + CURSOR_GAP + size / 2 });

  const fly = (f) => setFlyers((list) => [...list, { id: ++flyId.current, ...f }]);
  const landed = (id) => setFlyers((list) => {
    const f = list.find((x) => x.id === id);
    if (f?.done) f.done();
    return list.filter((x) => x.id !== id);
  });

  // A press that did not move: the tool's action on that square.
  const clickSquare = (sq, x, y, mouse) => {
    const t = live.current.tool;
    const here = parsePlacement(live.current.fen)[sq];
    const c = centerOf(sq);
    if (!c) return;
    if (t === null) {
      if (!here) return;
      commit((m) => { delete m[sq]; });
      const size = cursorSize();
      const to = mouse ? ghostCenter(x, y, size) : { x: c.x, y: c.y - c.size };
      fly({ piece: here, kind: 'trash', from: c, to: { ...to, size: size * 0.25 }, done: () => setBump((b) => b + 1) });
      return;
    }
    if (typeof t === 'string') {
      if (here === t) {
        // Clicking the same piece again takes it off.
        commit((m) => { delete m[sq]; });
        fly({ piece: here, kind: 'poof', from: c, to: { ...c, size: c.size * 0.2 } });
        return;
      }
      const size = cursorSize();
      const from = mouse ? { ...ghostCenter(x, y, size), size } : { x: c.x, y: c.y - c.size * 0.7, size: c.size * 1.25 };
      fly({ piece: t, kind: 'place', from, to: c, done: () => commit((m) => { m[sq] = t; }) });
    }
  };

  const press = (e, from, piece, palette) => {
    if (e.button > 0) return;
    e.preventDefault();
    pressRef.current = {
      piece, from, palette, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
      moved: false, mouse: e.pointerType === 'mouse',
    };
    setTracking(true);
  };
  const onBoardPointerDown = (e) => {
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    press(e, sq, parsePlacement(live.current.fen)[sq] || null, false);
  };
  const paletteDown = (piece) => (e) => press(e, null, piece, true);

  const handlers = useRef({});
  handlers.current = {
    move(e) {
      const d = pressRef.current;
      if (!d) return;
      d.x = e.clientX;
      d.y = e.clientY;
      if (!d.moved && d.piece && Math.hypot(d.x - d.sx, d.y - d.sy) > DRAG_START) d.moved = true;
      if (d.moved) setDrag({ piece: d.piece, from: d.from, x: d.x, y: d.y });
    },
    up(e) {
      const d = pressRef.current;
      pressRef.current = null;
      setTracking(false);
      setDrag(null);
      if (!d) return;
      if (!d.moved) {
        if (d.palette) setTool((t) => (t === d.piece ? undefined : d.piece));
        else clickSquare(d.from, e.clientX, e.clientY, d.mouse);
        return;
      }
      const to = squareAt(e.clientX, e.clientY);
      if (to) {
        if (to !== d.from) commit((m) => { if (d.from) delete m[d.from]; m[to] = d.piece; });
      } else if (d.from) {
        // Dropped off the board: the piece is removed.
        commit((m) => { delete m[d.from]; });
        const size = geom()?.sq || 60;
        fly({ piece: d.piece, kind: 'poof', from: { x: e.clientX, y: e.clientY, size }, to: { x: e.clientX, y: e.clientY + 20, size: size * 0.1 } });
      }
    },
    cancel() {
      pressRef.current = null;
      setTracking(false);
      setDrag(null);
    },
  };

  useEffect(() => {
    if (!tracking) return undefined;
    const move = (e) => handlers.current.move(e);
    const up = (e) => handlers.current.up(e);
    const cancel = () => handlers.current.cancel();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [tracking]);

  // The chosen piece / basket follows the mouse (not on touch: no hover there).
  useEffect(() => {
    if (tool === undefined) { setPointer(null); return undefined; }
    const mv = (e) => setPointer(e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null);
    const key = (e) => { if (e.key === 'Escape') setTool(undefined); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('keydown', key);
    };
  }, [tool]);

  return {
    fen, tool, setTool, drag, pointer, flyers, landed, bump, boardRef,
    onBoardPointerDown, paletteDown, cursorSize,
  };
}
