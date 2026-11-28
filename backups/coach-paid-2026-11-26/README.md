# Individual coach PAID plans — backup (2026-11-26)

On 2026-11-26 every individual coach was given the full **Coach** plan for free
(temporary promo). Only that one plan is shown, as "Free". The Free (30
students) and Pro (70 students) plans are hidden, not deleted.

Owner's wording rules while the promo runs: say **"free"** — never "free
forever", never quote "up to 30 students", never promise free for a time period
(no "first 3 months", "a year", "two years", etc.).

The files in this folder (same folder layout as the frontend) are the versions
from just before the change. Some of them already contained the academy-promo
edits from the same day — see `../academy-paid-2026-11-26/` for those.

## To switch back to paid
1. Backend `backend/config/coachPlans.js` → `COACH_FREE_PROMO = false`.
   That restores the Free / Pro / Coach order (`PLAN_ORDER_PAID`), turns buying
   back on (`routes/coachSubscription.js`) and stops the access upgrade in
   `middleware/coachAccess.js` (`applyCoachFreePromo`).
2. Frontend `src/utils/coachPromo.js` → `COACH_FREE_PROMO = false`.
   That brings back the founding-coaches offer on /coach-hub and the
   /founding-chess-coaches page (also re-add it to `prerender.js` and
   `public/sitemap.xml`, where it is commented out, and remove
   `PROMO_EXCLUDED` in `scripts/buildHelpAnswers.mjs`).
3. Copy the files from `src/` here back over the live ones (merge, don't
   overwrite blindly, if those pages were edited since). Then run
   `node scripts/buildHelpAnswers.mjs` and `npm run i18n:missing`.
4. The in-app subscription page (`CoachSubscription.jsx`) shows the paid view
   again automatically once the server stops marking the coach plan `free`.
5. Decide what happens to coaches who joined during the promo: their stored plan
   is still `free`, so they drop to the 30-student caps when the flag flips
   (students over the cap are kept, they just can't add more).

## Update 2026-11-27
- The Founding Coaches page file was DELETED (route redirects to /chess-coach-pricing).
  Its full source — and every coaching/payment page as of 2026-11-27 — is in
  `backups/coaching-and-payment-pages-2026-11-27.md`.
- /chess-coach-pricing was rewritten from scratch (free for every coach); its
  previous version is in that same file.
