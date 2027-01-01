import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import {
  COACH_VIDEO_GUIDES,
  coachVideoEmbedUrl,
} from '../../data/coachVideoGuides';
import '../../css/coach-onboarding.css';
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
    if (ref) { try { localStorage.setItem('coachRefCode', code); } catch { /* storage blocked */ } }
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
      try { localStorage.removeItem('coachRefCode'); } catch { /* storage blocked */ } // don't leak to next coach on shared browser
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
      <section className="ui-theme ui-page onb-page">
        <div className="ui-container ui-container-narrow">
          <div className="onb-card onb-card-center">
            <div className="onb-emoji" aria-hidden="true">🎓</div>
            <h1 className="onb-title">{tr("Create an account to coach")}</h1>
            <p className="onb-sub">
              {tr("You are signed in as a guest. Coaching needs a real account — your students, classes and directory profile are all tied to it, and a guest account is temporary.")}
            </p>
            <div className="onb-actions onb-actions-center">
              <button type="button" className="ui-btn ui-btn-ghost" onClick={() => navigate('/dashboard')}>
                {tr("Back")}
              </button>
              <button type="button" className="onb-btn-main" onClick={() => navigate('/signup-request')}>
                {tr("Create a free account")}
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="ui-theme ui-page onb-page">
      <div className="ui-container ui-container-narrow">
        <div className="onb-card" key={step}>
          {step === 'prompt' && (
            <>
              <div className="onb-hero">
                <span className="onb-kicker"><i aria-hidden="true" />{tr("For chess coaches")}</span>
                {/* Same headline as the homepage hero (CoachHomeD). */}
                <h1 className="onb-title onb-title-hero">
                  {tr("You teach chess.")} <span className="onb-title-accent">{tr("We run the rest.")}</span>
                </h1>
                <p className="onb-sub">
                  {tr("Turn your students into champions. Manage them in one place — assignments, progress tracking, parent reports, attendance, class schedule, and more.")}
                </p>
                {/* COACH FREE PROMO (2026-11-26): never "free forever" / no time period. */}
                <div className="onb-pills">
                  <span className="onb-pill" data-good="true">✓ {tr("Free")}</span>
                  <span className="onb-pill">✓ {tr("No card required")}</span>
                </div>
              </div>

              {/* What's included — four short tiles. The full list lives on
                  /chess-coach-software-features. Tiles rise in turn (data-i). */}
              <div className="onb-block">
                <p className="onb-label">{tr("Included free")}</p>
                <div className="onb-tiles">
                  {[
                    ['🎥', tr("Live classroom"), tr("Unlimited classes, HD video & a shared board")],
                    ['📝', tr("Teaching & courses"), tr("7 assignment types, courses & premium tools")],
                    ['📊', tr("Progress & parents"), tr("Student dashboards & parent reports")],
                    ['🗂', tr("Run your academy"), tr("Batches, schedule, attendance & fees")],
                  ].map(([icon, title, line], i) => (
                    <div className="onb-tile" key={icon} data-i={i}>
                      <span className="onb-tile-icon" aria-hidden="true">{icon}</span>
                      <span className="onb-tile-title">{title}</span>
                      <span className="onb-tile-line">{line}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Referral wallet — figures mirror backend/config/coachPlans.js.
                  COACH FREE PROMO (2026-11-26): hidden while nothing is sold. */}
              {!COACH_FREE_PROMO && (
                <div className="onb-wallet">
                  <p className="onb-wallet-title">{tr("💰 Refer coaches, earn wallet credit")}</p>
                  <p className="onb-wallet-note">
                    {tr("Every coach gets a personal referral link. When a coach you invite takes their first paid subscription, you earn")}{' '}
                    <strong>{REWARD_PCT}{tr("% of what they paid")}</strong> {tr("as credit in your referral wallet — in your own currency.")}
                  </p>
                  <p className="onb-wallet-note">
                    {tr("That credit is spendable as a discount toward your own subscription (covers up to")} {MAX_DISCOUNT_PCT}{tr("% of a purchase). No cap on referrals, no cost to invite.")}
                  </p>
                </div>
              )}

              <div className="onb-verify">
                <span className="onb-verify-icon" aria-hidden="true">🛡️</span>
                <div>
                  <p>{tr("New coaches are verified by the Nexus team (usually within 12 hours) before adding students — this keeps the community safe for kids.")}</p>
                  {/* 7-day rule (2026-11-28): stated up front so nobody is surprised. */}
                  <p>{tr("A small one-time verification fee is due within your first 7 days — live classes need it before the first class.")}</p>
                </div>
              </div>

              {/* Videos come BEFORE the reading links and before the decision:
                  the walkthrough answers "what am I signing up for?". */}
              <div className="onb-refs">
                {videoGuides.length > 0 && (
                  <div className="onb-videos">
                    <button
                      type="button"
                      className="onb-vid-toggle"
                      data-open={showVideos ? 'true' : undefined}
                      onClick={() => { setShowVideos(s => !s); setOpenVideo(null); }}
                      aria-expanded={showVideos}
                    >
                      <span className="onb-vid-play" aria-hidden="true">{showVideos ? '▲' : '▶'}</span>
                      <span className="onb-vid-title">{tr("See how it works")}</span>
                      <span className="onb-vid-count">
                        {videoGuides.length === 1 ? tr("1 video") : tr("{n} videos", { n: videoGuides.length })}
                      </span>
                    </button>
                    {showVideos && (
                      <div className="onb-vid-list">
                        {videoGuides.map(v => {
                          const isOpen = openVideo === v.id;
                          return (
                            <div className="onb-vid" data-open={isOpen ? 'true' : undefined} key={v.id}>
                              <button
                                type="button"
                                className="onb-vid-head"
                                onClick={() => setOpenVideo(isOpen ? null : v.id)}
                                aria-expanded={isOpen}
                              >
                                <span className="onb-vid-play" aria-hidden="true">{isOpen ? '▲' : '▶'}</span>
                                <span className="onb-vid-title">{v.title}</span>
                              </button>
                              {isOpen && (
                                <div className="onb-vid-player">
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
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Reference pages open in a new tab so onboarding isn't lost. */}
                <p className="onb-label">{tr("Learn more before you start")}</p>
                <div className="onb-links">
                  <a href="/chess-coach-guide" target="_blank" rel="noopener noreferrer">{tr("Coach Guide")}</a>
                  {!COACH_FREE_PROMO && <a href="/chess-coach-referral" target="_blank" rel="noopener noreferrer">{tr("Referral & Wallet")}</a>}
                  <a href="/chess-coach-pricing" target="_blank" rel="noopener noreferrer">{tr("Pricing")}</a>
                  <a href="/chess-coaching-questions" target="_blank" rel="noopener noreferrer">{tr("Coach FAQ")}</a>
                </div>
              </div>

              <div className="onb-actions">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => navigate('/dashboard')}>
                  {tr("No, maybe later")}
                </button>
                <button type="button" className="onb-btn-main" onClick={() => setStep('form')}>
                  {tr("Yes — I'm a coach")}
                </button>
              </div>
            </>
          )}

          {step === 'form' && (
            <form className="onb-form" onSubmit={submit}>
              <div className="onb-form-head">
                <span className="onb-kicker"><i aria-hidden="true" />{tr("Step 2 of 2")}</span>
                <h2 className="onb-title">{tr("Set up your coach profile")}</h2>
                <p className="onb-sub">{tr("Takes less than a minute.")}</p>
              </div>

              <div className="ui-form-row">
                <label className="ui-field">
                  <span className="ui-label">{tr("Coach name *")}</span>
                  <input
                    type="text"
                    className="ui-input"
                    value={form.coachName}
                    onChange={e => update('coachName', e.target.value)}
                    placeholder={tr("e.g. Coach Queen")}
                    maxLength={100}
                    required
                  />
                </label>

                <label className="ui-field">
                  <span className="ui-label">{tr("Country *")}</span>
                  <select
                    className="ui-select"
                    value={form.coachCountry}
                    onChange={e => update('coachCountry', e.target.value)}
                    required
                  >
                    <option value="">{tr("— Select country —")}</option>
                    {COUNTRIES.map(c => <option key={c} value={c}>{c === 'Other' ? tr('Other') : c}</option>)}
                  </select>
                </label>
              </div>
              {form.coachCountry === 'Other' && (
                <label className="ui-field">
                  <span className="ui-label">{tr("Your country *")}</span>
                  <input
                    type="text"
                    className="ui-input"
                    value={form.coachCountryOther}
                    onChange={e => update('coachCountryOther', e.target.value)}
                    placeholder={tr("Type your country")}
                    maxLength={60}
                    required
                    autoFocus
                  />
                </label>
              )}

              {/* WHO TEACHES, NOT WHAT YOU CALL YOURSELF. Coaches used to pick
                  "Academy" because their business is CALLED an academy, then hit
                  the academy paywall and lost the free coach plan they qualified
                  for. The question is now the one that decides it: does anyone
                  else teach under you? */}
              <div className="ui-field">
                <span className="ui-label">{tr("How does your coaching run? *")}</span>
                <p className="ui-hint">
                  {tr("Pick by")} <strong>{tr("who teaches")}</strong> {tr("— not by what your business is called. Running an academy on your own? That's the first option.")}
                </p>
                <div className="onb-choices">
                  <label className="onb-choice" data-active={form.coachType === 'individual' ? 'true' : undefined}>
                    <input
                      type="radio"
                      name="coachType"
                      value="individual"
                      checked={form.coachType === 'individual'}
                      onChange={() => update('coachType', 'individual')}
                    />
                    <span className="onb-choice-icon" aria-hidden="true">👤</span>
                    <span className="onb-choice-body">
                      <span className="onb-choice-title">{tr("I'm the only coach")}</span>
                      <span className="onb-choice-hint">
                        {tr("Solo coach")} <strong>{tr("or a one-coach academy")}</strong> {tr("— you teach every student yourself. Most coaches here are this.")}
                      </span>
                      <span className="onb-tags">
                        <span className="onb-tag" data-good="true">{tr("Free")}</span>
                        <span className="onb-tag">{tr("Your academy name still shows on your profile")}</span>
                      </span>
                    </span>
                  </label>
                  <label className="onb-choice" data-active={form.coachType === 'academy' ? 'true' : undefined}>
                    <input
                      type="radio"
                      name="coachType"
                      value="academy"
                      checked={form.coachType === 'academy'}
                      onChange={() => update('coachType', 'academy')}
                    />
                    <span className="onb-choice-icon" aria-hidden="true">🏛️</span>
                    <span className="onb-choice-body">
                      <span className="onb-choice-title">{tr("Other coaches teach under me")}</span>
                      <span className="onb-choice-hint">
                        {tr("An academy with")} <strong>{tr("two or more coaches")}</strong>{tr(". You're the head: coaches join your academy, you approve them and manage them all together.")}
                      </span>
                      <span className="onb-tags">
                        {/* ACADEMY FREE PROMO (2026-11-26): was "Needs a paid academy plan before it unlocks" */}
                        <span className="onb-tag" data-good="true">{tr("Free for up to 10 coaches")}</span>
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              {form.coachType === 'academy' && (
                <>
                  {/* Last chance to catch a solo coach who picked this because
                      their business is called an academy. */}
                  <div className="onb-confirm">
                    <p className="onb-confirm-title">{tr("🏛️ You're setting up a multi-coach academy")}</p>
                    <p>
                      {tr("You'll be the head. After signup you share your academy join link, approve the coaches who join, and your academy pays for their plans — so this needs an")}{' '}
                      <strong>{tr("active academy plan before it unlocks")}</strong>.
                    </p>
                    <p className="onb-confirm-alt">
                      {tr("Teaching all your students yourself, even under an academy name?")}{' '}
                      <button type="button" onClick={() => update('coachType', 'individual')}>
                        {tr("Pick “I'm the only coach” instead")}
                      </button>{' '}
                      {tr("— it's free and keeps your academy name on your profile.")}
                    </p>
                  </div>

                  <div className="ui-field">
                    <span className="ui-label">{tr("Will you also teach? *")}</span>
                    <div className="onb-choices onb-choices-2">
                      <label className="onb-choice onb-choice-sm" data-active={form.usesCoachingTools ? 'true' : undefined}>
                        <input
                          type="radio"
                          name="usesCoachingTools"
                          checked={form.usesCoachingTools === true}
                          onChange={() => update('usesCoachingTools', true)}
                        />
                        <span className="onb-choice-icon" aria-hidden="true">🎓</span>
                        <span className="onb-choice-body">
                          <span className="onb-choice-title">{tr("Yes, I coach too")}</span>
                          <span className="onb-choice-hint">{tr("Full coaching tools + academy")}</span>
                        </span>
                      </label>
                      <label className="onb-choice onb-choice-sm" data-active={!form.usesCoachingTools ? 'true' : undefined}>
                        <input
                          type="radio"
                          name="usesCoachingTools"
                          checked={form.usesCoachingTools === false}
                          onChange={() => update('usesCoachingTools', false)}
                        />
                        <span className="onb-choice-icon" aria-hidden="true">🏛️</span>
                        <span className="onb-choice-body">
                          <span className="onb-choice-title">{tr("Just manage")}</span>
                          <span className="onb-choice-hint">{tr("Only the academy dashboard")}</span>
                        </span>
                      </label>
                    </div>
                    <p className="ui-hint">{tr("You can turn coaching tools on later from Academy settings.")}</p>
                  </div>

                  {/* Academy name is asked ONLY of academies. */}
                  <label className="ui-field">
                    <span className="ui-label">{tr("Academy name *")}</span>
                    <input
                      type="text"
                      className="ui-input"
                      value={form.academyName}
                      onChange={e => update('academyName', e.target.value)}
                      placeholder={tr("e.g. Queen's Chess Academy")}
                      required
                    />
                  </label>
                </>
              )}

              {/* PROOF OF COACHING — not proof of identity: one link a reviewer
                  can open to see real coaching activity in seconds. Required
                  (2026-11-28). */}
              <div className="onb-proof">
                <div className="ui-form-row">
                  <label className="ui-field">
                    <span className="ui-label">{tr("Where can we see your coaching? *")}</span>
                    <select
                      className="ui-select"
                      value={form.proofType}
                      onChange={e => update('proofType', e.target.value)}
                    >
                      <option value="lichess_team">{tr("Lichess team / club")}</option>
                      <option value="website">{tr("Website")}</option>
                      <option value="facebook">{tr("Facebook page")}</option>
                      <option value="instagram">{tr("Instagram")}</option>
                      <option value="chesscom">{tr("Chess.com profile")}</option>
                      <option value="youtube">{tr("YouTube channel")}</option>
                    </select>
                  </label>

                  <label className="ui-field">
                    <span className="ui-label">{tr("Link *")}</span>
                    <input
                      type="url"
                      className="ui-input"
                      required
                      value={form.proofUrl}
                      onChange={e => update('proofUrl', e.target.value)}
                      placeholder={PROOF_PLACEHOLDER[form.proofType] || 'https://'}
                    />
                  </label>
                </div>
                <p className="ui-hint">
                  {tr("This is how our team confirms you really coach — it keeps the platform safe for the children learning here. A club page, class photos, or a profile with your students all work.")}
                </p>
              </div>

              <label className="ui-field">
                <span className="ui-label">{tr("Specialization")} <span className="ui-label-hint">{tr("(optional)")}</span></span>
                <input
                  type="text"
                  className="ui-input"
                  value={form.specialization}
                  onChange={e => update('specialization', e.target.value)}
                  placeholder={tr("e.g. Openings, Endgame, Kids beginner")}
                  maxLength={100}
                />
              </label>

              <label className="ui-field">
                <span className="ui-label">{tr("Short bio")} <span className="ui-label-hint">{tr("(optional)")}</span></span>
                <textarea
                  rows={3}
                  className="ui-textarea onb-bio"
                  value={form.bio}
                  onChange={e => update('bio', e.target.value)}
                  placeholder={tr("Tell students about your coaching style...")}
                  maxLength={600}
                />
              </label>

              {/* COACH FREE PROMO: the field is hidden, but a ?ref= code from the URL
                  is still captured in form state and saved with the coach. */}
              {!COACH_FREE_PROMO && (
                <label className="ui-field">
                  <span className="ui-label">{tr("Referral code")} <span className="ui-label-hint">{tr("(optional)")}</span></span>
                  <input
                    type="text"
                    className="ui-input"
                    value={form.referredByCoachCode}
                    onChange={e => update('referredByCoachCode', e.target.value.toUpperCase())}
                    placeholder={tr("Were you invited by another coach? Enter their code")}
                    maxLength={20}
                    autoCapitalize="characters"
                  />
                  <p className="ui-hint">
                    {tr("If a coach referred you, add their code — they'll earn")} {REWARD_PCT}{tr("% wallet credit when you first subscribe.")}
                  </p>
                </label>
              )}

              <label className="ui-check-row onb-terms">
                <input
                  type="checkbox"
                  className="ui-checkbox onb-check"
                  checked={agreedTerms}
                  onChange={e => setAgreedTerms(e.target.checked)}
                />
                <span>
                  {tr("I agree to the ChessNexus coach terms. I confirm I will keep")}{' '}
                  <strong>{tr("only one coach account")}</strong>{tr(". If the Nexus team finds a coach running multiple accounts, that coach may be")}{' '}
                  <strong>{tr("removed")}</strong>.
                </span>
              </label>

              {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

              <div className="onb-actions onb-actions-form">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setStep('prompt')} disabled={submitting}>
                  {tr("Back")}
                </button>
                <button type="submit" className="onb-btn-main" disabled={submitting || !agreedTerms}>
                  {submitting ? tr('Creating…') : tr('Create my free coach account →')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
