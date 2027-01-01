// utils/themeConfetti.js — a short confetti burst in the active theme's colours.
//
// canvas-confetti draws on its own canvas and cannot read CSS variables, so the
// theme's --*-rgb tokens are turned into hex first. Pass `scope` (an element
// inside a ThemeScope) to use that scope's colours instead of the page's.
import canvasConfetti from 'canvas-confetti';

export function themeColors(scope) {
  const cs = getComputedStyle(scope || document.documentElement);
  const hex = (name) => {
    const v = cs.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
    if (v.length !== 3 || v.some(n => Number.isNaN(n))) return null;
    return '#' + v.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
  };
  const list = ['--accent-rgb', '--warning-rgb', '--success-rgb', '--accent-2-rgb'].map(hex).filter(Boolean);
  return list.length ? [...list, '#ffffff'] : ['#ffd700', '#ffa500', '#ff6347', '#ffffff'];
}

/**
 * Confetti from both sides for `ms` milliseconds. Returns a stop function.
 * Skipped entirely for people who ask for reduced motion.
 */
export function confettiBurst({ ms = 4000, scope, zIndex = 10050 } = {}) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return () => {};
  const colors = themeColors(scope);
  const end = Date.now() + ms;
  let id;
  const frame = () => {
    canvasConfetti({ particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors, ticks: 200, zIndex });
    canvasConfetti({ particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors, ticks: 200, zIndex });
    if (Date.now() < end) id = requestAnimationFrame(frame);
  };
  frame();
  return () => cancelAnimationFrame(id);
}
