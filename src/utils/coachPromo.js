// COACH FREE PROMO (decided 2026-11-26) — TEMPORARY. Frontend mirror of
// backend/config/coachPlans.js COACH_FREE_PROMO.
//
// While true: every individual coach gets the full Coach plan for free, and it
// is the only coach plan shown. Pro and the 30-student Free plan are hidden,
// the founding-coach "Pro free for a year" offer is hidden.
//
// Owner's wording rules while this is on:
//   • show the plan as just "Free" — NEVER "free forever"
//   • never quote a student cap for free (no "up to 30 students")
//   • never promise free for a time period ("first 3 months", "a year", …)
//
// TO GO BACK TO PAID: set false here AND in the backend, then restore the paid
// copy from frontend/backups/coach-paid-2026-11-26/ (see its README).
export const COACH_FREE_PROMO = true;
