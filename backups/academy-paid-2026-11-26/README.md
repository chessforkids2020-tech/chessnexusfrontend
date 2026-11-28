# Academy PAID pricing — backup (2026-11-26)

On 2026-11-26 academies were made FREE for up to 10 coaches (temporary promo).
Only the Institute plan (unlimited coaches, ₹19,999 / $199 a month) is sold.

These files are the PAID versions (Starter 5 coaches ₹7,999/$89, Growth 10
coaches ₹11,999/$129, Institute unlimited) as they were just before the change.

## To switch back to paid
1. Backend: `backend/config/academyPlans.js` → set `ACADEMY_FREE_PROMO = false`.
   Starter/Growth were never deleted; the plan order goes back to
   starter / growth / institute and the free plan stops being handed out.
   Decide what to do with academies already on plan `free` (their period end is
   2099-12-31, so nothing expires them — they need a migration or a notice).
2. Frontend: copy these files back over the live ones (paths below), then run
   `node scripts/buildHelpAnswers.mjs` and `npm run i18n:missing`.
   - ChessAcademyPage.jsx, ChessAcademyPricingPage.jsx, ChessCoachingPage.jsx,
     CoachPricingPage.jsx → src/pages/marketing/
   - AudienceSplit.jsx → src/components/marketing/
   - AcademyBilling.jsx → src/pages/academy/
   - helpAnswers.generated.js → src/data/ (or just rebuild it)
   - HomePage.jsx: the paid line is kept in a comment next to the free one.
   Note: if these pages were edited after 2026-11-26 for other reasons, merge
   rather than overwrite.
