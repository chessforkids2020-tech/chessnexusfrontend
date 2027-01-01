// Shared components for the coach-first homepage previews (/home-preview-a|b|c).
// Hooks and facts live in coachHomeLib.js.
import React, { useEffect, useRef, useState } from "react";
import { reduceMotion, FAQ } from "./coachHomeLib";

// Counts up from 0 the first time it scrolls into view.
// money=true formats like 34,769 (Indian grouping); counts stay plain.
export function CountUp({ value, suffix = "", ms = 1200, money = false }) {
  const ref = useRef(null);
  const [n, setN] = useState(() => (reduceMotion() ? value : 0));
  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion() || typeof IntersectionObserver === "undefined") return undefined;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / ms);
        setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, ms]);
  return <span ref={ref}>{money ? n.toLocaleString("en-IN") : n}{suffix}</span>;
}

// ── A small CSS chessboard (no pawns, by house rule) ──────────────────────
// pieces: { "e4": "♞", ... } (white = outline glyphs, black = solid glyphs).
// Static: `hl` squares glow and `arrow` [from, to] draws once.
// Animated: `moves` = [[from, to, checkSq?], ...] plays on a loop while the
// board is on screen: the coach's arrow draws, then the piece slides there.
const FILES = "abcdefgh";
const WHITE = "♔♕♖♗♘";
const SOLID = { "♔": "♚", "♕": "♛", "♖": "♜", "♗": "♝", "♘": "♞" };
const fileOf = (sq) => FILES.indexOf(sq[0]);
const rowOf = (sq) => 8 - Number(sq[1]); // 0 = top (rank 8)

function positionAfter(start, moves, k) {
  const list = start.map((p) => ({ ...p }));
  for (let i = 0; i < k; i++) {
    const [from, to] = moves[i];
    list.forEach((p) => { if (!p.gone && p.sq === to) p.gone = true; });
    const mover = list.find((p) => !p.gone && p.sq === from);
    if (mover) mover.sq = to;
  }
  return list;
}

export function MiniBoard({ pieces = {}, hl = [], arrow = null, moves = null, className = "" }) {
  const ref = useRef(null);
  const [start] = useState(() => Object.entries(pieces).map(([sq, g], id) => ({ id, sq, g })));
  const [step, setStep] = useState(0);
  const animated = Array.isArray(moves) && moves.length > 0;

  useEffect(() => {
    const el = ref.current;
    if (!animated || !el || reduceMotion() || typeof IntersectionObserver === "undefined") return undefined;
    let timer = 0; let visible = false;
    const tick = () => {
      if (!visible) return;
      setStep((s) => (s >= moves.length ? 0 : s + 1));
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      clearInterval(timer);
      if (visible) timer = setInterval(tick, 1700);
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); clearInterval(timer); };
  }, [animated, moves]);

  const list = animated ? positionAfter(start, moves, step) : start;
  const last = animated && step > 0 ? moves[step - 1] : null;
  const next = animated ? (step < moves.length ? moves[step] : null) : arrow;
  const lit = animated ? (last ? [last[0], last[1]] : []) : hl;
  const check = last && last[2];

  const squares = [];
  for (let r = 8; r >= 1; r--) {
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + r;
      squares.push(
        <span key={sq} className="ch-sq" data-dark={(f + r) % 2 === 0 ? "true" : "false"}
          data-hl={lit.includes(sq) ? "true" : undefined} data-check={check === sq ? "true" : undefined}>
          {f === 0 && <i className="ch-coord" data-k="rank">{r}</i>}
          {r === 1 && <i className="ch-coord" data-k="file">{FILES[f]}</i>}
        </span>
      );
    }
  }
  const at = (sq) => [fileOf(sq) * 12.5 + 6.25, rowOf(sq) * 12.5 + 6.25];
  return (
    <div ref={ref} className={`ch-board ${className}`} data-anim={animated ? "true" : undefined} aria-hidden="true">
      {squares}
      {list.map((p) => (
        <b key={p.id} className="ch-pc" data-side={WHITE.includes(p.g) ? "w" : "b"}
          data-f={fileOf(p.sq)} data-r={rowOf(p.sq)} data-gone={p.gone ? "true" : undefined}
          data-moved={last && !p.gone && p.sq === last[1] ? "true" : undefined}>
          {SOLID[p.g] || p.g}
        </b>
      ))}
      {next && (() => {
        const [x1, y1] = at(next[0]); const [x2, y2] = at(next[1]);
        return (
          <svg key={`${step}-${next[0]}${next[1]}`} className="ch-board-arrow" viewBox="0 0 100 100" preserveAspectRatio="none">
            <defs><marker id="ch-ah" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 Z" className="ch-ah" /></marker></defs>
            <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength="1" markerEnd="url(#ch-ah)" />
          </svg>
        );
      })()}
    </div>
  );
}

export function Faq({ className = "" }) {
  const [open, setOpen] = useState(0);
  return (
    <div className={`ch-faq ${className}`}>
      {FAQ.map(([q, a], i) => (
        <div key={q} className="ch-faq-item" data-open={open === i ? "true" : "false"}>
          <button type="button" className="ch-faq-q" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
            <span>{q}</span><i aria-hidden="true">+</i>
          </button>
          <div className="ch-faq-a" role="region"><p>{a}</p></div>
        </div>
      ))}
    </div>
  );
}

export function Kicker({ children }) {
  return <span className="ch-kicker"><i aria-hidden="true" />{children}</span>;
}

