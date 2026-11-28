import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import {
  COACH_VIDEO_GUIDES,
  coachVideoEmbedUrl,
} from '../../data/coachVideoGuides';
import './CoachOnboarding.css';
import { t as tr } from '../../i18n/LanguageContext';
import { COACH_FREE_PROMO } from '../../utils/coachPromo';

const COUNTRIES = [
  'India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany',
  'France', 'Spain', 'Italy', 'Netherlands', 'Brazil', 'Argentina', 'Mexico',
  'Russia', 'Ukraine', 'Poland', 'Turkey', 'UAE', 'Singapore', 'Philippines',
  'Vietnam', 'Indonesia', 'Japan', 'South Korea', 'China', 'Other'
];

// Example link shown in the proof field for the platform the coach picked.
const PROOF_PLACEHOLDER = {
  lichess_team: 'https://lichess.org/team/your-club',
  website: 'https://your-academy.com',
  facebook: 'https://facebook.com/your-page',
  instagram: 'https://instagram.com/your-handle',
  chesscom: 'https://chess.com/member/your-name',
  youtube: 'https://youtube.com/@your-channel',
};

// Referral wallet figures — keep in step with backend/config/coachPlans.js
// (REFERRAL_REWARD_PCT = 0.25, REFERRAL_MAX_DISCOUNT_PCT = 0.50).
const REWARD_PCT = 25;
const MAX_DISCOUNT_PCT = 50;

export default function CoachOnboarding() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser, isGuest } = useAuth();

  const [step, setStep] = useState('prompt'); // 'prompt' | 'form'
  // Which walkthrough is expanded on the prompt screen. null = none open, so
  // the decision buttons stay visible until someone actually asks to watch.
  const [openVideo, setOpenVideo] = useState(null);
  // The walkthrough videos sit behind ONE "See how it works" button; opening it
  // lists the videos (each still opens on its own, one at a time).
  const [showVideos, setShowVideos] = useState(false);
  const videoGuides = COACH_VIDEO_GUIDES.filter(v => v.preOnboarding && v.videoId);
  const [form, setForm] = useState({
    coachName: user?.displayName || '',
    // The dropdown's choice. A profile country that isn't in the short list
    // starts as "Other" with that country already typed in coachCountryOther.
    coachCountry: COUNTRIES.includes(user?.country) ? user.country : (user?.country ? 'Other' : ''),
    coachCountryOther: user?.country && !COUNTRIES.includes(user.country) ? user.country : '',
    coachType: 'individual',   // 'individual' | 'academy' (academy = you're the head)
    usesCoachingTools: true,   // academy owner: will they also teach (show coach tools)?
    academyName: '',
    // Proof of coaching — asked of EVERYONE. See the field in the form below for
    // why this replaced "academy name" as the thing a reviewer actually acts on.
    proofType: 'lichess_team',
    proofUrl: '',
    proofNote: '',
    bio: '',
    specialization: '',
    referredByCoachCode: '',    // optional — another coach's code (referral)
  });

  // Prefill referral code from a shared link (?ref=CODE). Persist it so it
  // survives the login/signup redirect (ProtectedRoute drops the query when it
  // bounces a logged-out invitee to /login). Falls back to the stored value.
  useEffect(() => {
    const ref = searchParams.get('ref');
    const stored = (() => { try { return localStorage.getItem('coachRefCode') || ''; } catch { return ''; } })();
    const code = (ref || stored || '').trim().toUpperCase();
    if (ref) { try { localStorage.setItem('coachRefCode', code); } catch {} }
    if (code) setForm(prev => (prev.referredByCoachCode ? prev : { ...prev, referredByCoachCode: code }));
  }, [searchParams]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);

  useEffect(() => {
    // If already a coach, jump straight to their workspace. An academy OWNER goes
    // to the academy area (a "just manage" owner has no coach dashboard); everyone
    // else goes to the coach dashboard. Resolve academy membership FIRST so we
    // don't send a manager to /coach/dashboard only to be bounced out again.
    let alive = true;
    api.get('/api/coach/status').then(async (r) => {
      if (!alive || !r.data?.isCoach) return;
      let dest = '/coach/dashboard';
      try {
        const me = await api.get('/api/academy/me');
        if (me.data?.isOwner) dest = '/academy/overview'; // AcademyGate sends to billing if unpaid
      } catch { /* not an academy member → coach dashboard */ }
      if (alive) navigate(dest, { replace: true });
    }).catch(() => {});
    return () => { alive = false; };
  }, [navigate]);

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.coachName.trim()) return setError(tr('Please enter your coach name.'));
    if (!form.coachCountry) return setError(tr('Please pick your country.'));
    // "Other" is never saved as a country — the coach types the real one.
    if (form.coachCountry === 'Other' && !form.coachCountryOther.trim()) {
      return setError(tr('Please type your country.'));
    }
    // Only an ACADEMY has an academy name. Asking individuals for one is what
    // produced a queue full of "no" and "n/a".
    if (form.coachType === 'academy' && !form.academyName.trim()) {
      return setError(tr('Please enter your academy name.'));
    }
    // A link is required — see the proof field below.
    if (!form.proofUrl.trim()) {
      return setError(tr('Please add a link where we can see your coaching.'));
    }
    if (!/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(form.proofUrl.trim())) {
      return setError(tr('That link does not look valid — include https://'));
    }
    if (!agreedTerms) return setError(tr('Please accept the coach terms to continue.'));


    setSubmitting(true);
    try {
      const { coachCountryOther, ...payload } = form;
      if (payload.coachCountry === 'Other') payload.coachCountry = coachCountryOther.trim();
      await api.post('/api/coach/onboard', payload);
      try { localStorage.removeItem('coachRefCode'); } catch {} // don't leak to next coach on shared browser
      if (refreshUser) await refreshUser();

      // Onboarded only in order to accept an academy invitation? Send them back
      // to it instead of the dashboard, where the invite would sit unanswered.
      if (form.coachType !== 'academy') {
        try {
          const inv = await api.get('/api/academy/my-invite');
          if (inv.data?.invite) { navigate('/academy/invite', { replace: true }); return; }
        } catch { /* no invite — fall through to the normal destination */ }
      }

      // A new academy must buy a plan before anything unlocks → straight to billing.
      navigate(form.coachType === 'academy' ? '/academy/billing' : '/coach/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete onboarding.');
    } finally {
      setSubmitting(false);
    }
  };

  // A guest cannot become a coach: the account is ephemeral and unverified, and
  // coaches appear in a public directory parents choose from. Blocked here as
  // well as on the server so a guest is told BEFORE filling in the whole form
  // rather than after submitting it.
  if (isGuest) {
    return (
      <div className="coach-onboard-wrap">
        <div className="coach-onboard-card">
          <div className="coach-onboard-emoji">🎓</div>
          <h1 className="coach-onboard-title">{tr("Create an account to coach")}</h1>
          <p className="coach-onboard-sub">
            You are signed in as a guest. Coaching needs a real account — your
            students, classes and directory profile are all tied to it, and a
            guest account is temporary.
          </p>
          <div className="coach-onboard-actions">
            <button className="btn-primary" onClick={() => navigate('/signup-request')}>
              {tr("Create a free account")}
            </button>
            <button className="btn-ghost" onClick={() => navigate('/dashboard')}>
              {tr("Back")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="coach-onboard-wrap">
      <div className="coach-onboard-card">
        {step === 'prompt' && (
          <>
            <div className="coach-onboard-emoji">🎓</div>
            {/* Same headline as the homepage hero. */}
            <h1 className="coach-onboard-title">
              <span className="coach-onboard-title-line">{tr("Your Chess Academy.")}</span>{' '}
              <span className="coach-onboard-title-line">
                {tr("Your Rules.")}<span className="coach-onboard-zero">₹0</span>
              </span>
            </h1>
            <p className="coach-onboard-sub">
              Turn your students into champions. Manage them in one place — assignments,
              progress tracking, parent reports, attendance, class schedule, and more.
            </p>
            {/* COACH FREE PROMO (2026-11-26): never "free forever" / no time period.
                Streamers/bloggers collab box removed 2026-11-28 — every coach
                already gets all coach features free. */}
            <div className="coach-onboard-pills">
              <span className="coach-onboard-pill">✓ {tr("Free")}</span>
              <span className="coach-onboard-pill">✓ {tr("No card required")}</span>
            </div>

            {/* What's included — four short tiles instead of a long list. The full
                list lives on /chess-coach-software-features. Tiles fade up in turn. */}
            <div className="coach-onboard-tiles-label">{tr("Included free")}</div>
            <div className="coach-onboard-tiles">
              {[
                ['🎥', tr("Live classroom"), tr("Unlimited classes, HD video & a shared board")],
                ['📝', tr("Teaching & courses"), tr("7 assignment types, courses & premium tools")],
                ['📊', tr("Progress & parents"), tr("Student dashboards & parent reports")],
                ['🗂', tr("Run your academy"), tr("Batches, schedule, attendance & fees")],
              ].map(([icon, title, line], i) => (
                <div className="coach-onboard-tile" key={icon} style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
                  <span className="coach-onboard-tile-icon" aria-hidden="true">{icon}</span>
                  <span className="coach-onboard-tile-title">{title}</span>
                  <span className="coach-onboard-tile-line">{line}</span>
                </div>
              ))}
            </div>

            {/* Referral wallet — earn 25% as store credit for referring coaches.
                Figures mirror backend/config/coachPlans.js (REFERRAL_REWARD_PCT
                = 0.25, REFERRAL_MAX_DISCOUNT_PCT = 0.50). */}
            {/* COACH FREE PROMO (2026-11-26): wallet + coach referrals hidden while nothing is sold. */}
            {!COACH_FREE_PROMO && (
            <div className="coach-onboard-wallet">
              <div className="coach-onboard-wallet-title">{tr("💰 Refer coaches, earn wallet credit")}</div>
              <div className="coach-onboard-wallet-note">
                Every coach gets a personal referral link. When a coach you invite takes
                {tr("their")} <strong>{tr("first paid subscription")}</strong>{tr(", you earn")}{' '}
                <strong>{REWARD_PCT}{tr("% of what they paid")}</strong> {tr("as credit in your referral")}
                {tr("wallet — in")} <strong>{tr("your own currency")}</strong>.
              </div>
              <div className="coach-onboard-wallet-note">
                That credit is spendable as a discount toward your own subscription (covers
                {tr("up to")} {MAX_DISCOUNT_PCT}{tr("% of a purchase). No cap on referrals, no cost to invite.")}
              </div>
            </div>
            )}

            <div className="coach-onboard-verify-note">
              {tr("🛡️ New coaches are verified by the Nexus team (usually within 12 hours) before adding students — this keeps the community safe for kids.")}
              {/* 7-day rule (2026-11-28): stated up front so nobody is surprised. */}
              <div style={{ marginTop: 6 }}>
                {tr("A small one-time verification fee is due within your first 7 days — live classes need it before the first class.")}
              </div>
            </div>

            {/* Coach reference pages — open in a new tab so onboarding isn't lost. */}
            <div className="coach-onboard-refs">
              {/* Videos come BEFORE the reading links, and before the decision.
                  The onboarding walkthrough is most useful to someone deciding
                  whether to sign up — showing it only afterwards, in Help, meant
                  the one video that answers "what am I signing up for?" arrived
                  after the question had already been answered. */}
              {videoGuides.length > 0 && (
              <div className="coach-onboard-videos">
                <button
                  type="button"
                  className={`cob-vids-toggle ${showVideos ? 'is-open' : ''}`}
                  onClick={() => { setShowVideos(s => !s); setOpenVideo(null); }}
                  aria-expanded={showVideos}
                >
                  <span className="cob-vid-play" aria-hidden="true">{showVideos ? '▲' : '▶'}</span>
                  <span className="cob-vid-title">{tr("See how it works")}</span>
                  <span className="cob-vids-count">
                    {videoGuides.length === 1 ? tr("1 video") : tr("{n} videos", { n: videoGuides.length })}
                  </span>
                </button>
                {showVideos && <div className="cob-vids-list">{videoGuides.map(v => {
                  const isOpen = openVideo === v.id;
                  return (
                    <div className={`cob-vid ${isOpen ? 'is-open' : ''}`} key={v.id}>
                      <button
                        type="button"
                        className="cob-vid-head"
                        onClick={() => setOpenVideo(isOpen ? null : v.id)}
                        aria-expanded={isOpen}
                      >
                        <span className="cob-vid-play" aria-hidden="true">{isOpen ? '▲' : '▶'}</span>
                        <span className="cob-vid-title">{v.title}</span>
                      </button>
                      {isOpen && (
                        <div className="cob-vid-player">
                          <iframe
                            src={coachVideoEmbedUrl(v.videoId)}
                            title={v.title}
                            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      )}
                    </div>
                  );
                })}</div>}
              </div>
              )}

              <div className="coach-onboard-refs-title">{tr("📚 Learn more before you start")}</div>
              <div className="coach-onboard-refs-links">
                <a href="/chess-coach-guide" target="_blank" rel="noopener noreferrer">{tr("Coach Guide")}</a>
                {!COACH_FREE_PROMO && <a href="/chess-coach-referral" target="_blank" rel="noopener noreferrer">Referral &amp; Wallet</a>}
                <a href="/chess-coach-pricing" target="_blank" rel="noopener noreferrer">{tr("Pricing")}</a>
                <a href="/chess-coaching-questions" target="_blank" rel="noopener noreferrer">{tr("Coach FAQ")}</a>
              </div>
            </div>

            <div className="coach-onboard-actions">
              <button className="btn-primary" onClick={() => setStep('form')}>
                {tr("Yes — I'm a coach")}
              </button>
              <button className="btn-ghost" onClick={() => navigate('/dashboard')}>
                {tr("No, maybe later")}
              </button>
            </div>
          </>
        )}

        {step === 'form' && (
          <form className="coach-onboard-form" onSubmit={submit}>
            <h2 className="coach-onboard-title">{tr("Set up your coach profile")}</h2>
            <p className="coach-onboard-sub-small">{tr("Takes less than a minute.")}</p>

            <label className="field">
              <span>{tr("Coach name *")}</span>
              <input
                type="text"
                value={form.coachName}
                onChange={e => update('coachName', e.target.value)}
                placeholder={tr("e.g. Coach Queen")}
                maxLength={100}
                required
              />
            </label>

            <label className="field">
              <span>{tr("Country *")}</span>
              <select
                value={form.coachCountry}
                onChange={e => update('coachCountry', e.target.value)}
                required
              >
                <option value="">{tr("— Select country —")}</option>
                {COUNTRIES.map(c => <option key={c} value={c}>{c === 'Other' ? tr('Other') : c}</option>)}
              </select>
            </label>
            {form.coachCountry === 'Other' && (
              <label className="field">
                <span>{tr("Your country *")}</span>
                <input
                  type="text"
                  value={form.coachCountryOther}
                  onChange={e => update('coachCountryOther', e.target.value)}
                  placeholder={tr("Type your country")}
                  maxLength={60}
                  required
                  autoFocus
                />
              </label>
            )}

            {/* ── WHO TEACHES, NOT WHAT YOU CALL YOURSELF ──────────────────────
                This used to read "Individual coach" vs "Academy / institute",
                and coaches picked by what their business is CALLED in real
                life. Someone running "Queen's Chess Academy" alone would pick
                Academy — then hit the academy paywall (AcademyGate sends an
                unpaid academy straight to billing), lose the free-forever coach
                plan they actually qualified for, and be unable to switch back
                on their own.

                So the question is now the one that actually decides the
                answer: does anyone else teach under you? A one-coach academy is
                named as its own option so those coaches recognise themselves
                and stop guessing — and the copy states plainly that they keep
                their academy name on their public profile either way. */}
            <div className="field">
              <span>{tr("How does your coaching run? *")}</span>
              <div className="coach-onboard-social-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                {tr("Pick by")} <strong>{tr("who teaches")}</strong> {tr("— not by what your business is")}
                called. Running an academy on your own? That's the first option.
              </div>
              <div className="radio-row radio-row-stack">
                <label className={`radio-card radio-card-wide ${form.coachType === 'individual' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="coachType"
                    value="individual"
                    checked={form.coachType === 'individual'}
                    onChange={() => update('coachType', 'individual')}
                  />
                  <span className="radio-icon">👤</span>
                  <span className="radio-label">{tr("I'm the only coach")}</span>
                  <span className="radio-hint">
                    {tr("Solo coach")} <strong>{tr("or a one-coach academy")}</strong> {tr("— you teach every")}
                    student yourself. Most coaches here are this.
                  </span>
                  <span className="radio-tags">
                    <span className="radio-tag good">{tr("Free")}</span>
                    <span className="radio-tag">{tr("Your academy name still shows on your profile")}</span>
                  </span>
                </label>
                <label className={`radio-card radio-card-wide ${form.coachType === 'academy' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="coachType"
                    value="academy"
                    checked={form.coachType === 'academy'}
                    onChange={() => update('coachType', 'academy')}
                  />
                  <span className="radio-icon">🏛️</span>
                  <span className="radio-label">{tr("Other coaches teach under me")}</span>
                  <span className="radio-hint">
                    {tr("An academy with")} <strong>{tr("two or more coaches")}</strong>{tr(". You're the head:")}
                    coaches join your academy, you approve them and manage them all together.
                  </span>
                  <span className="radio-tags">
                    {/* ACADEMY FREE PROMO (2026-11-26): was "Needs a paid academy plan before it unlocks" */}
                    <span className="radio-tag good">{tr("Free for up to 10 coaches")}</span>
                  </span>
                </label>
              </div>
              <div className="coach-onboard-social-hint">
                {tr("Not sure? Choose")} <strong>{tr("“I'm the only coach”")}</strong> {tr("— it's free, and you")}
                can upgrade to a multi-coach academy later from your profile when you
                take on your first coach.
              </div>
            </div>

            {form.coachType === 'academy' && (
              <>
                {/* Last chance to catch a solo coach who picked this because
                    their business is called an academy. The paid plan is stated
                    here too — previously they met it only as a redirect to
                    /academy/billing right after finishing signup. */}
                <div className="coach-onboard-academy-confirm">
                  <div className="coach-onboard-academy-confirm-title">
                    {tr("🏛️ You're setting up a multi-coach academy")}
                  </div>
                  <div>
                    You'll be the head. After signup you share your academy join link,
                    approve the coaches who join, and your academy pays for their plans —
                    {tr("so this needs an")} <strong>{tr("active academy plan before it unlocks")}</strong>.
                  </div>
                  <div className="coach-onboard-academy-confirm-alt">
                    {tr("Teaching all your students yourself, even under an academy name?")}{' '}
                    <button type="button" onClick={() => update('coachType', 'individual')}>
                      {tr("Pick “I'm the only coach” instead")}
                    </button>{' '}
                    — it's free and keeps your academy name on your profile.
                  </div>
                </div>
                <div className="field">
                  <span>{tr("Will you also teach? *")}</span>
                  <div className="radio-row">
                    <label className={`radio-card ${form.usesCoachingTools ? 'active' : ''}`}>
                      <input
                        type="radio"
                        name="usesCoachingTools"
                        checked={form.usesCoachingTools === true}
                        onChange={() => update('usesCoachingTools', true)}
                      />
                      <span className="radio-icon">🎓</span>
                      <span className="radio-label">{tr("Yes, I coach too")}</span>
                      <span className="radio-hint">{tr("Full coaching tools + academy")}</span>
                    </label>
                    <label className={`radio-card ${!form.usesCoachingTools ? 'active' : ''}`}>
                      <input
                        type="radio"
                        name="usesCoachingTools"
                        checked={form.usesCoachingTools === false}
                        onChange={() => update('usesCoachingTools', false)}
                      />
                      <span className="radio-icon">🏛️</span>
                      <span className="radio-label">{tr("Just manage")}</span>
                      <span className="radio-hint">{tr("Only the academy dashboard")}</span>
                    </label>
                  </div>
                  <div className="coach-onboard-social-hint">
                    {tr("You can turn coaching tools on later from Academy settings.")}
                  </div>
                </div>
              </>
            )}

            {/* Academy name is asked ONLY of academies. Asking an INDIVIDUAL coach
                for an "academy name" is a contradictory question, and they were
                answering it honestly with "no" / "n/a" — which told the reviewer
                nothing. Individuals who do trade under a brand can still add one
                later from their profile. */}
            {form.coachType === 'academy' && (
              <label className="field">
                <span>{tr("Academy name *")}</span>
                <input
                  type="text"
                  value={form.academyName}
                  onChange={e => update('academyName', e.target.value)}
                  placeholder={tr("e.g. Queen's Chess Academy")}
                  required
                />
              </label>
            )}

            {/* PROOF OF COACHING — the field that replaced the old social handle.
                A previous version removed that handle on the grounds that a
                throwaway account proves nothing, which is true. This is not asked
                as PROOF OF IDENTITY: it exists so a human reviewer can open one
                link and see real coaching activity (or an empty page) in seconds.
                An academy name alone never gave them that. */}
            <div className="coach-onboard-proof">
              <label className="field">
                <span>{tr("Where can we see your coaching? *")}</span>
                <select
                  value={form.proofType}
                  onChange={e => update('proofType', e.target.value)}
                >
                  <option value="lichess_team">{tr("Lichess team / club")}</option>
                  <option value="website">{tr("Website")}</option>
                  <option value="facebook">{tr("Facebook page")}</option>
                  <option value="instagram">{tr("Instagram")}</option>
                  <option value="chesscom">{tr("Chess.com profile")}</option>
                  <option value="youtube">{tr("YouTube channel")}</option>
                  {/* "Something else" removed 2026-11-28 — pick a real platform. */}
                </select>
              </label>

              <label className="field">
                <span>{tr("Link *")}</span>
                <input
                  type="url"
                  required
                  value={form.proofUrl}
                  onChange={e => update('proofUrl', e.target.value)}
                  placeholder={PROOF_PLACEHOLDER[form.proofType] || 'https://'}
                />
              </label>

              {/* A link is REQUIRED (2026-11-28). The old "No link? Tell us where
                  you teach instead" text box is gone: this is an online teaching
                  platform, so every coach joining it has some online presence,
                  and a written note gave the reviewer nothing to open. */}
              <div className="coach-onboard-social-hint">
                {tr("This is how our team confirms you really coach — it keeps the platform safe for the children learning here. A club page, class photos, or a profile with your students all work.")}
              </div>
            </div>

            <label className="field">
              <span>{tr("Specialization (optional)")}</span>
              <input
                type="text"
                value={form.specialization}
                onChange={e => update('specialization', e.target.value)}
                placeholder={tr("e.g. Openings, Endgame, Kids beginner")}
                maxLength={100}
              />
            </label>

            <label className="field">
              <span>{tr("Short bio (optional)")}</span>
              <textarea
                rows={3}
                value={form.bio}
                onChange={e => update('bio', e.target.value)}
                placeholder={tr("Tell students about your coaching style...")}
                maxLength={600}
              />
            </label>

            {/* COACH FREE PROMO: the field is hidden, but a ?ref= code from the URL
                is still captured in form state and saved with the coach. */}
            {!COACH_FREE_PROMO && (
            <label className="field">
              <span>{tr("Referral code (optional)")}</span>
              <input
                type="text"
                value={form.referredByCoachCode}
                onChange={e => update('referredByCoachCode', e.target.value.toUpperCase())}
                placeholder={tr("Were you invited by another coach? Enter their code")}
                maxLength={20}
                autoCapitalize="characters"
              />
              <div className="coach-onboard-social-hint">
                {tr("If a coach referred you, add their code — they'll earn")} {REWARD_PCT}{tr("% wallet credit when you first subscribe.")}
              </div>
            </label>
            )}

            <label className="coach-onboard-terms">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={e => setAgreedTerms(e.target.checked)}
              />
              <span>
                {tr("I agree to the ChessNexus coach terms. I confirm I will keep")}{' '}
                <strong>{tr("only one coach account")}</strong>{tr(". If the Nexus team finds a coach")}
                {tr("running multiple accounts, that coach may be")} <strong>{tr("removed")}</strong>.
              </span>
            </label>

            {error && <div className="form-error">{error}</div>}

            <div className="coach-onboard-actions">
              <button type="button" className="btn-ghost" onClick={() => setStep('prompt')} disabled={submitting}>
                {tr("Back")}
              </button>
              <button type="submit" className="btn-primary" disabled={submitting || !agreedTerms}>
                {submitting ? tr('Creating…') : tr('Create my free coach account →')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
