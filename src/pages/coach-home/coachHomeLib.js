// Hooks + facts for the coach-first homepage previews (/home-preview-a|b|c).
// No components here, so React fast refresh keeps working.
// Facts are taken from the coach pricing / free plan pages — keep them true:
// free for coaches, ₹100 one-time verification, 150 active students, academies
// free up to 10 coaches. Wording rule: "free", never "free forever".
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { t as tr } from "../../i18n/LanguageContext";

export const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Every .ch-reveal inside the root fades/rises in once as it scrolls into view.
// Content is only hidden after JS adds .ch-anim, so the page is never blank.
export function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === "undefined" || reduceMotion()) return undefined;
    root.classList.add("ch-anim");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    root.querySelectorAll(".ch-reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

// Cycles 0..count-1 every `ms` (paused for reduced motion). Returns [i, setI].
export function useCycle(count, ms = 4000) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduceMotion()) return undefined;
    const id = setTimeout(() => setI((i + 1) % count), ms);
    return () => clearTimeout(id);
  }, [i, count, ms]);
  return [i, setI];
}

// A new coach needs an account first — send signed-out visitors to SIGN-UP
// (the live homepage sends them to /login, which loses people).
export function useCoachCta() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const signedIn = !!(user && user.role !== "guest");
  return {
    signedIn,
    start: () => navigate(signedIn ? "/coach/onboarding" : "/signup-request"),
  };
}

// Core facts, said the same way on every preview.
export const FACTS = {
  free: tr("Free for coaches"),
  verify: tr("₹100 one-time verification"),
  students: tr("Up to 150 active students"),
  academy: tr("Academies free up to 10 coaches"),
};

export const FAQ = [
  [tr("Is it really free?"), tr("Yes. Every coaching tool is free for individual coaches, and academies are free for up to 10 coaches. The only payment is a one-time ₹100 verification (₹250 for a whole academy), due within your first 7 days and before your first live class. It proves every coach is real, so the platform stays safe for kids.")],
  [tr("Do my students have to pay?"), tr("No. Students join free with their own account, and parents see progress through a shareable link — no account needed.")],
  [tr("Can I bring the students I already teach?"), tr("Yes. Invite them into your roster (up to 150 active students), group them into batches by level, age or class time, and you are ready to teach.")],
  [tr("Do I still need Zoom?"), tr("No. The live classroom is built in: HD video, screen share, one shared board you can hand to a student, drawing, a waiting room and raise hand. No time limit and no class-size limit.")],
  [tr("What about my students' Lichess and Chess.com games?"), tr("Their parent progress link includes recent Lichess and Chess.com games next to rating, puzzles, assignments and attendance.")],
  [tr("I run an academy with several coaches."), tr("Invite your coaches by link or username and see every coach, student and class on one academy dashboard. Free for up to 10 coaches.")],
];
