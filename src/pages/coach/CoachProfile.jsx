// pages/coach/CoachProfile.jsx
// "All about the coach" — everything on coachProfile, plus plan/limits and a
// few live counts, with inline editing of the fields PUT /api/coach/profile
// already accepts. No new backend: GET /api/coach/status returns the whole
// coachProfile + coachSubscription + access, and /api/coach/dashboard has counts.
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../../api';
import { copyText } from '../../utils/clipboard';
import CoachRichText from '../../components/CoachRichText';
import CoachProse from '../../components/CoachProse';
import TestimonialCard from '../../components/TestimonialCard';
import '../../css/coach-profile-page.css';
import { t as tr } from '../../i18n/LanguageContext';
import { COACH_FREE_PROMO } from '../../utils/coachPromo';
import ProtectionFeeCard from '../../components/ProtectionFeeCard';
import { currencyOptions, formatRate } from '../../utils/currencies';

// Only these are editable server-side (routes/coach.js `allowed`). Keep in sync.
const EDITABLE = ['coachName', 'coachCountry', 'hourlyRate', 'monthlyRate', 'rateCurrency',
  'coachType', 'academyName', 'bio', 'specialization',
  // Public profile — everything below appears on /coach/<code> and in the
  // /coaches directory. All optional; a coach who fills in none of it simply
  // has a sparser page.
  // No 'title': a chess title is claimed once per user in Settings → Profile
  // and granted only by an approved TitleClaim (admin checks an ID document).
  // The server ignores it here too — see routes/coach.js.
  'profilePhotoUrl', 'publicListed', 'acceptingStudents',
  'fideRating', 'lichessRating', 'chessComRating', 'experienceYears',
  'coachAchievements', 'languages', 'teaches',
  // Opt-in public links. Lichess / Chess.com / FIDE are NOT here: those are
  // already linked from the account handles and shown beside the ratings.
  'instagramUrl', 'youtubeUrl', 'websiteUrl'];
const LEVELS = [
  { key: 'beginner', label: tr('Beginner') },
  { key: 'intermediate', label: tr('Intermediate') },
  { key: 'advanced', label: tr('Advanced') },
];

// Built once: ~300 ISO currencies with names and symbols.
const CURRENCY_OPTIONS = currencyOptions();
const NOT_SET = <span className="cpp-not-set">{tr("Not set")}</span>;

// Gallery limits. Mirrored from routes/coach.js — the server enforces both;
// these exist so a coach is told before a doomed upload, not after it.
const GALLERY_MAX = 20;
// 900 KB, matching the server. The proxy in front of the API rejects request
// bodies over 1 MB before Express sees them, so a larger file failed with a raw
// 413 rather than a useful message. Keep this in sync with routes/coach.js.
const GALLERY_MAX_BYTES = 900 * 1024;
// The profile PHOTO is sent as a base64 data URL inside JSON, not as a file
// upload, and base64 adds ~33%. So its raw-file ceiling has to be lower than the
// gallery's or the browser would happily accept a file the server must refuse:
// 700 KB -> ~955 KB of JSON, which still fits the 1 MB body and proxy caps.
const PHOTO_MAX_BYTES = 700 * 1024;

// Pretty label for the verification-handle platform (stored as a short enum).
const SOCIAL_LABEL = { facebook: tr('Facebook'), instagram: tr('Instagram'), chesscom: tr('Chess.com'), lichess: tr('Lichess') };

// Initials for the avatar (up to 2 letters).
function initials(name) {
  if (!name) return '🎓';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map(w => w[0]?.toUpperCase() || '').join('') || '🎓';
}

function Row({ label, children }) {
  return (
    <div className="cpp-row">
      <span className="cpp-row-label">{label}</span>
      <span className="cpp-row-value">{children}</span>
    </div>
  );
}

export default function CoachProfile() {
  const [status, setStatus] = useState(null);
  const [counts, setCounts] = useState(null);
  const [wallet, setWallet] = useState(null);   // { balances[], homeCurrency, maxDiscountPct }
  const [editing, setEditing] = useState(false);
  // Set by the "Coach directory" row's button: once the edit form is open,
  // scroll to the "List me in the public coach directory" checkbox and flash it.
  const [jumpToDirectory, setJumpToDirectory] = useState(false);
  useEffect(() => {
    if (!editing || !jumpToDirectory) return;
    setJumpToDirectory(false);
    const el = document.getElementById('cp-directory-toggle');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('is-flash');
    const t = setTimeout(() => el.classList.remove('is-flash'), 2200);
    return () => clearTimeout(t);
  }, [editing, jumpToDirectory]);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // The VERIFIED chess title (User.chessTitle), not anything typed here. Same
  // source the Settings → Profile card uses.
  const [myTitle, setMyTitle] = useState('');
  const [codeCopied, setCodeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [joinCopied, setJoinCopied] = useState(false);
  const [walletHelp, setWalletHelp] = useState(false); // wallet "?" explainer popup
  const [academyInfo, setAcademyInfo] = useState(null); // { academy, role } if a member
  // Gallery photos. Kept in their own state, not in `form`: they are files on
  // the server, saved the moment they are picked, so folding them into the
  // profile form would imply they need "Save changes" to take effect.
  const [gallery, setGallery] = useState([]);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [galleryError, setGalleryError] = useState('');
  // "Grow into an academy" panel in the plan card (solo coach → academy head).
  const navigate = useNavigate();
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeName, setUpgradeName] = useState('');
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [upgradeError, setUpgradeError] = useState('');

  const load = async () => {
    try {
      const [s, d, w, am, t] = await Promise.all([
        api.get('/api/coach/status'),
        api.get('/api/coach/dashboard').catch(() => ({ data: null })), // needs access; may 403
        api.get('/api/coach-subscription/wallet').catch(() => ({ data: null })),
        api.get('/api/academy/me').catch(() => ({ data: null })),
        api.get('/api/title-claim/mine').catch(() => ({ data: null })),
      ]);
      setStatus(s.data);
      setCounts(d.data);
      setWallet(w.data || null);
      setAcademyInfo(am.data?.academy ? am.data : null);
      setMyTitle(t.data?.chessTitle || '');
      // Newest first, matching the order the public page renders.
      const g = Array.isArray(s.data?.coachProfile?.coachGallery)
        ? s.data.coachProfile.coachGallery
        : [];
      setGallery(
        g.slice()
         .sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0))
         .map(x => ({ id: String(x._id), url: x.url, caption: x.caption || '' }))
      );
    } catch {
      setError(tr('Could not load your profile.'));
    }
  };

  // ── Gallery actions ───────────────────────────────────────────────────────
  const onGalleryFile = async (e) => {
    const file = e.target.files?.[0];
    // Reset the input immediately so picking the SAME file twice still fires
    // onChange (the browser suppresses it otherwise).
    e.target.value = '';
    if (!file) return;

    setGalleryError('');
    // Checked client-side too so a coach on a slow connection is told straight
    // away rather than after an upload the proxy will reject outright.
    if (file.size > GALLERY_MAX_BYTES) {
      setGalleryError(tr('That image is over 900 KB. Shrink it first — squoosh.app resizes and compresses in your browser.'));
      return;
    }
    if (gallery.length >= GALLERY_MAX) {
      setGalleryError(tr("You can have at most {GALLERY_MAX} photos.", { GALLERY_MAX: GALLERY_MAX }));
      return;
    }

    setGalleryBusy(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/api/coach/gallery', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const img = res.data?.image;
      if (img) {
        setGallery(prev => [{ id: String(img._id || img.id || img.url), url: img.url, caption: img.caption || '' }, ...prev]);
        // Re-read so the id is the real one Mongo assigned, which delete and
        // caption edits need.
        load();
      }
    } catch (err) {
      setGalleryError(err.response?.data?.message || 'Could not upload that image.');
    } finally {
      setGalleryBusy(false);
    }
  };

  const removeGalleryImage = async (id) => {
    if (!id) return;
    setGalleryError('');
    setGalleryBusy(true);
    try {
      await api.delete(`/api/coach/gallery/${id}`);
      setGallery(prev => prev.filter(g => g.id !== id));
    } catch (err) {
      setGalleryError(err.response?.data?.message || 'Could not remove that image.');
    } finally {
      setGalleryBusy(false);
    }
  };

  const saveGalleryCaption = async (id, caption) => {
    if (!id) return;
    const trimmed = String(caption || '').trim().slice(0, 120);
    const current = gallery.find(g => g.id === id);
    if (!current || current.caption === trimmed) return;   // nothing changed
    try {
      await api.patch(`/api/coach/gallery/${id}`, { caption: trimmed });
      setGallery(prev => prev.map(g => (g.id === id ? { ...g, caption: trimmed } : g)));
    } catch (err) {
      setGalleryError(err.response?.data?.message || 'Could not save that caption.');
    }
  };
  useEffect(() => { load(); }, []);

  const requestLeaveAcademy = async () => {
    if (!window.confirm(tr('Ask your academy to release you as an individual coach? Your students and data stay with you. The academy will review and confirm.'))) return;
    try {
      const r = await api.post('/api/academy/leave');
      setAcademyInfo(prev => prev ? { ...prev, leaveRequested: true } : prev);
      alert(r.data?.message || 'Request sent.');
    } catch (e) {
      alert(e.response?.data?.message || 'Could not send the request.');
    }
  };

  if (error && !status) {
    return (
      <section className="ui-theme ui-page cpp">
        <div className="ui-container ui-container-medium cpp-wrap"><div className="ui-alert ui-alert-error">⚠️ {error}</div></div>
      </section>
    );
  }
  if (!status) {
    return (
      <section className="ui-theme ui-page cpp">
        <div className="cpp-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading your profile…")}</div>
      </section>
    );
  }

  const p = status.coachProfile || {};
  const access = status.access || {};
  const isAcademy = p.coachType === 'academy';
  // A coach teaching UNDER an academy does not own the academy's identity: they
  // cannot relist themselves as independent, nor rename the academy on their own
  // card. The academy's HEAD is exempt — it is their academy. Mirrors the guard
  // in routes/coach.js, which is the real enforcement; this only stops the coach
  // filling in a field that would be rejected on save.
  const academyLocked = !!academyInfo?.academy
    && academyInfo?.status === 'active'
    && academyInfo?.role !== 'head'
    && !academyInfo?.isOwner;
  // Either rate, both, or neither. A coach who quotes only a monthly package
  // used to have nothing to show here, because the display only ever read
  // hourlyRate.
  const rateParts = [];
  if (p.hourlyRate) rateParts.push(`${formatRate(p.hourlyRate, p.rateCurrency)} / hour`);
  if (p.monthlyRate) rateParts.push(`${formatRate(p.monthlyRate, p.rateCurrency)} / month`);
  const rate = rateParts.length ? rateParts.join(' · ') : null;

  const startEdit = () => {
    const next = {};
    EDITABLE.forEach(k => { next[k] = p[k] ?? ''; });
    // `languages` is an array in the document and a comma-separated string in
    // the form. Converted here and back on save, so the coach types naturally.
    next.languages = Array.isArray(p.languages) ? p.languages.join(', ') : '';
    // `teaches` stays an array — it is checkboxes, not free text.
    next.teaches = Array.isArray(p.teaches) ? p.teaches : [];
    next.publicListed = !!p.publicListed;
    next.acceptingStudents = p.acceptingStudents !== false;
    // Chess handles live on the USER document, so they arrive in a separate
    // `chessHandles` object rather than in `coachProfile` like everything else.
    const h = status?.chessHandles || {};
    next.lichessUsername = h.lichessUsername || '';
    next.chessComUsername = h.chessComUsername || '';
    setForm(next);
    setError('');
    setEditing(true);
  };

  // Toggle one teaching level on/off.
  const toggleLevel = (key) => setForm(f => {
    const cur = Array.isArray(f.teaches) ? f.teaches : [];
    return { ...f, teaches: cur.includes(key) ? cur.filter(x => x !== key) : [...cur, key] };
  });

  // Read a chosen image as a data URL. The server validates format and size —
  // this only rejects the obvious cases early so the coach gets a fast answer.
  const onPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      setError(tr('Use a PNG, JPG or WebP image.'));
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError(tr('That photo is over 700 KB. Shrink it first — squoosh.app resizes and compresses in your browser.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { setError(''); setForm(f => ({ ...f, profilePhotoUrl: reader.result })); };
    reader.onerror = () => setError(tr('Could not read that file.'));
    reader.readAsDataURL(file);
  };

  const save = async () => {
    // Switching to "Academy" makes this coach the HEAD of a new academy, and
    // the academy needs a real name (the server would fall back to the coach's
    // own name, which is not what they meant).
    if (form.coachType === 'academy' && !academyLocked && !String(form.academyName || '').trim()) {
      setError(tr('Please enter your academy name.'));
      return;
    }
    const upgrading = form.coachType === 'academy' && !isAcademy && !academyInfo?.academy;
    setSaving(true);
    setError('');
    try {
      const body = {
        ...form,
        hourlyRate: Number(form.hourlyRate) || 0,
        monthlyRate: Number(form.monthlyRate) || 0,
        // The form edits languages as a comma-separated string; the server
        // expects a list (it also accepts the string, but sending the real
        // shape keeps the contract honest).
        languages: String(form.languages || '').split(',').map(x => x.trim()).filter(Boolean),
        // Empty rating boxes mean "not stated", not zero — send null so the
        // server clears the field instead of publishing a rating of 0.
        fideRating: form.fideRating === '' ? null : form.fideRating,
        lichessRating: form.lichessRating === '' ? null : form.lichessRating,
        chessComRating: form.chessComRating === '' ? null : form.chessComRating,
        experienceYears: form.experienceYears === '' ? null : form.experienceYears,
        // Turn the typed ratings into real profile LINKS on the public page.
        lichessUsername: form.lichessUsername ?? '',
        chessComUsername: form.chessComUsername ?? '',
      };
      const res = await api.put('/api/coach/profile', body);
      setStatus(s => ({
        ...s,
        coachProfile: res.data.coachProfile,
        chessHandles: {
          ...(s?.chessHandles || {}),
          lichessUsername: body.lichessUsername,
          chessComUsername: body.chessComUsername,
        },
      }));
      setEditing(false);
      // The server just created the academy and made them its head: re-read so
      // the plan card shows "Open your academy" instead of the upgrade offer.
      if (upgrading) load();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async () => {
    if (await copyText(p.coachCode)) {
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 1800);
    }
  };

  // STUDENT invite link. Deliberately separate from the referral link below:
  // that one recruits other COACHES (and pays commission), this one invites a
  // STUDENT to join this coach's roster. They look alike and do opposite things,
  // so they get their own labelled rows rather than sitting side by side.
  const joinLink = p.coachCode ? `${window.location.origin}/join-coach/${p.coachCode}` : '';
  const copyJoinLink = async () => {
    if (await copyText(joinLink)) {
      setJoinCopied(true);
      setTimeout(() => setJoinCopied(false), 1800);
    }
  };

  // Full shareable referral link — an invited coach lands on onboarding with the
  // code prefilled (?ref=CODE).
  const referralLink = p.coachCode ? `${window.location.origin}/coach/onboarding?ref=${p.coachCode}` : '';
  const copyReferralLink = async () => {
    if (await copyText(referralLink)) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1800);
    }
  };

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  // Solo coach → head of a new multi-coach academy. Same endpoint and same
  // records as onboarding as an academy; then on to the academy area, which
  // sends them to billing first if the academy still needs a plan.
  const upgradeToAcademy = async (e) => {
    e.preventDefault();
    const name = upgradeName.trim();
    if (!name) { setUpgradeError(tr('Please enter your academy name.')); return; }
    setUpgradeBusy(true);
    setUpgradeError('');
    try {
      await api.put('/api/coach/profile', { coachType: 'academy', academyName: name });
      const me = await api.get('/api/academy/me').catch(() => ({ data: null }));
      if (me.data?.isOwner) { navigate('/academy/overview'); return; }
      // Profile saved but no academy came back: show it rather than pretend.
      setUpgradeError(tr('Your profile now says Academy, but the academy could not be set up. Please try again or contact us.'));
      load();
    } catch (err) {
      setUpgradeError(err?.response?.data?.message || tr('Could not upgrade. Please try again.'));
    } finally {
      setUpgradeBusy(false);
    }
  };

  return (
    <section className="ui-theme ui-page cpp">
      <div className="ui-container ui-container-medium cpp-wrap">
        {/* ── Hero ──────────────────────────────────── */}
        <header className="cpp-hero cpp-rise">
          <div className="cpp-avatar" aria-hidden="true">{initials(p.coachName)}</div>
          <div className="cpp-hero-body">
            <h1 className="cpp-name">
              <span className="cpp-name-text">{p.coachName || tr('Your profile')}</span>
              {p.verified
                ? <span className="cpp-chip" data-tone="success">{tr("🎓 Verified Coach")}</span>
                : <span className="cpp-chip" data-tone="warning">{tr("⏳ Awaiting verification")}</span>}
            </h1>
            <p className="cpp-meta">
              <b>{isAcademy ? (p.academyName || tr('Academy')) : tr('Individual coach')}</b>
              {p.coachCountry ? ` · ${p.coachCountry}` : ''}
              {p.specialization ? ` · ${p.specialization}` : ''}
              {p.onboardedAt ? tr(" · Coaching since {v0}", { v0: new Date(p.onboardedAt).toLocaleDateString() }) : ''}
            </p>
            <div className="cpp-hero-chips">
              {rate && <span className="cpp-chip">💵 {rate}</span>}
              {p.coachCode && (
                <span className="cpp-code">
                  <span className="cpp-code-text">{p.coachCode}</span>
                  <button type="button" className="cpp-code-btn" onClick={copyCode}>{codeCopied ? tr('✓ Copied') : tr('Copy')}</button>
                  {!COACH_FREE_PROMO && <button type="button" className="cpp-code-btn" onClick={copyReferralLink}>{linkCopied ? tr('✓ Copied') : tr('🔗 Copy referral link')}</button>}
                </span>
              )}
            </div>
          </div>
          <div className="cpp-hero-actions">
            <Link to="/coach/dashboard" className="ui-btn ui-btn-ghost ui-btn-sm">{tr("← Dashboard")}</Link>
            {!editing && <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={startEdit}>{tr("✏️ Edit profile")}</button>}
          </div>
        </header>

        {error && <div className="ui-alert ui-alert-error">⚠️ {error}</div>}

        {/* ── Wallet ───────────────────────────────────
            Hidden while nothing is sold (COACH_FREE_PROMO), so this renders
            nothing for now. Kept for when paid plans return. */}
        {counts && !COACH_FREE_PROMO && (() => {
          const balances = (wallet?.balances || []).filter(b => b.amount > 0);
          const rewardPct = Math.round((wallet?.rewardPct ?? 0.25) * 100);
          const maxPct = Math.round((wallet?.maxDiscountPct ?? 0.5) * 100);
          const sym = (c) => c === 'INR' ? '₹' : c === 'USD' ? '$' : c === 'EUR' ? '€' : c === 'GBP' ? '£' : c + ' ';
          const display = balances.length > 0
            ? balances.map(b => `${sym(b.currency)}${(b.amount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`).join(' · ')
            : '₹0';
          return (
            <div className="cpp-card cpp-wallet">
              <div className="cpp-wallet-label">
                {tr("Wallet")}
                <button
                  type="button"
                  className="cpp-help-btn"
                  aria-label={tr("How the referral wallet works")}
                  onClick={() => setWalletHelp(v => !v)}
                >?</button>
                {walletHelp && (
                  <>
                    <div className="cpp-help-backdrop" onClick={() => setWalletHelp(false)} />
                    <div className="cpp-help-pop" role="dialog">
                      Invite another coach with your code. When they make their first paid
                      {' '}{tr("subscription, you earn")} <strong>{rewardPct}%</strong> {tr("of what they pay as")}
                      {' '}{tr("wallet credit — spendable on your own plan (covers up to")} {maxPct}{tr("% of a purchase).")}
                      <Link to="/coach/subscription" className="ui-link cpp-help-link">{tr("Use credit →")}</Link>
                    </div>
                  </>
                )}
              </div>
              <div className="cpp-wallet-value">{display}</div>
              <div className="cpp-wallet-foot">{balances.length > 0 ? 'referral credit' : 'No credit yet'}</div>
            </div>
          );
        })()}

        {/* One-time verification fee: receipt once paid, pay card until then. */}
        <ProtectionFeeCard showPaid className="pfc-flush" />

        {/* ── Profile details ──────────────────────── */}
        <div className="cpp-card cpp-rise" data-i="1">
          <div className="cpp-card-head">
            <span className="cpp-h-icon" aria-hidden="true">👤</span>
            <h2 className="cpp-h2">{editing ? tr('Edit your details') : tr('About you')}</h2>
          </div>

          {editing ? (
            <div className="cpp-form">
              <div className="cpp-grid">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-name">{tr("Name")}</label>
                  <input id="cpp-name" className="ui-input" value={form.coachName} onChange={set('coachName')} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-country">{tr("Country")}</label>
                  <input id="cpp-country" className="ui-input" value={form.coachCountry} onChange={set('coachCountry')} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-type">{tr("Coach type")}</label>
                  <select id="cpp-type" className="ui-select" value={form.coachType} onChange={set('coachType')} disabled={academyLocked}>
                    <option value="individual">{tr("Individual")}</option>
                    <option value="academy">{tr("Academy")}</option>
                  </select>
                  {!academyLocked && !isAcademy && form.coachType === 'academy' && (
                    <span className="ui-hint cpp-upgrade-hint">
                      {tr("🏛️ You'll become the head of a new multi-coach academy. You keep all your students and coach tools, and other coaches can join with your academy link.")}
                    </span>
                  )}
                  {academyLocked && (
                    <span className="ui-hint">
                      {tr("🏛️ You teach under")} {academyInfo.academy.name}{tr(", so your profile stays")}
                      {' '}listed as part of it. Leave the academy to be listed as an
                      individual coach.
                    </span>
                  )}
                </div>
                {form.coachType === 'academy' && (
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-academy">{tr("Academy name")}</label>
                    <input
                      id="cpp-academy"
                      className="ui-input"
                      value={academyLocked ? academyInfo.academy.name : form.academyName}
                      onChange={set('academyName')}
                      disabled={academyLocked}
                      placeholder={tr("e.g. Knight Moves Chess Academy")}
                    />
                    {academyLocked && (
                      <span className="ui-hint">
                        {tr("Set by your academy — only")} {academyInfo.academy.name} {tr("can change this.")}
                      </span>
                    )}
                  </div>
                )}
                {/* Two rates, both optional. Leave one blank and only the other is shown. */}
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-hourly">{tr("Hourly rate")} <span className="ui-label-hint">{tr("optional")}</span></label>
                  <input id="cpp-hourly" className="ui-input" type="number" min="0" value={form.hourlyRate} onChange={set('hourlyRate')} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-monthly">{tr("Monthly rate")} <span className="ui-label-hint">{tr("optional")}</span></label>
                  <input id="cpp-monthly" className="ui-input" type="number" min="0" value={form.monthlyRate} onChange={set('monthlyRate')} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-currency">{tr("Currency")}</label>
                  {/* Every ISO currency — popular ones first. */}
                  <select id="cpp-currency" className="ui-select" value={form.rateCurrency || 'INR'} onChange={set('rateCurrency')}>
                    <optgroup label={tr("Common")}>
                      {CURRENCY_OPTIONS.popular.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}
                    </optgroup>
                    <optgroup label={tr("All currencies")}>
                      {CURRENCY_OPTIONS.rest.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}
                    </optgroup>
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="cpp-spec">{tr("Specialization")}</label>
                  <input id="cpp-spec" className="ui-input" placeholder={tr("e.g. Openings, endgames, kids")} value={form.specialization} onChange={set('specialization')} />
                </div>
              </div>
              <div className="ui-field">
                <span className="ui-label">{tr("Bio")}</span>
                {/* Rich text so a coach can head sections and list things. No link
                    button — see components/CoachRichText.jsx. */}
                <CoachRichText
                  value={form.bio}
                  onChange={(html) => setForm(f => ({ ...f, bio: html }))}
                  placeholder={tr("Tell students and parents about your coaching. How long you have taught, how a lesson runs, who you work best with. Write as much as you like — there is no limit.")} />
              </div>

              {/* ── PUBLIC PROFILE ──────────────────────────────────────────
                  Everything below appears on the coach's public page and in the
                  /coaches directory. */}
              <div className="cpp-public">
                <div className="cpp-public-head">
                  <h3 className="cpp-h3">{tr("Your public coach page")}</h3>
                  <p className="cpp-hint">
                    This is what students and parents see at your own page and in
                    the coach directory. Everything here is optional.
                  </p>
                </div>

                {/* Photo. Deliberately not the player avatar: that one is locked
                    behind invite milestones, and a coach needs a face from day one. */}
                <div className="cpp-photo-row">
                  <div className="cpp-photo-prev">
                    {form.profilePhotoUrl
                      ? <img className="cpp-photo-img" src={form.profilePhotoUrl} alt="" />
                      : <span>{initials(form.coachName)}</span>}
                  </div>
                  <div className="cpp-photo-ctl">
                    <label className="ui-btn ui-btn-secondary ui-btn-sm cpp-file-btn">
                      📷 {form.profilePhotoUrl ? tr('Change photo') : tr('Add a photo')}
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onPhoto} hidden />
                    </label>
                    {form.profilePhotoUrl && (
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm"
                              onClick={() => setForm(f => ({ ...f, profilePhotoUrl: '' }))}>
                        {tr("Remove")}
                      </button>
                    )}
                    <span className="ui-hint cpp-photo-hint">{tr("PNG, JPG or WebP · up to 700 KB")}</span>
                  </div>
                </div>

                <div className="cpp-grid">
                  {/* Read-only: a title is claimed once per USER in Settings →
                      Profile and granted only after an admin checks an ID. */}
                  <div className="ui-field">
                    <span className="ui-label">{tr("FIDE title")}</span>
                    <div className="cpp-static">
                      {myTitle
                        ? <span className="cpp-title-badge">{myTitle}</span>
                        : <span className="cpp-not-set">{tr("No verified title")}</span>}
                    </div>
                    <span className="ui-hint">
                      {myTitle
                        ? 'Verified — this shows on your public page.'
                        : <>{tr("Claim your title in")} <Link className="ui-link" to="/settings?tab=profile">{tr("Settings → Profile")}</Link>{tr(". It appears here once approved.")}</>}
                    </span>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-years">{tr("Years teaching")}</label>
                    <input id="cpp-years" className="ui-input" type="number" min="0" max="80" placeholder="e.g. 12"
                           value={form.experienceYears} onChange={set('experienceYears')} />
                  </div>
                  {/* Public links. The server checks the HOST of each of these. */}
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-ig">{tr("Instagram")}</label>
                    <input id="cpp-ig" className="ui-input" type="url" placeholder="https://instagram.com/yourhandle"
                           value={form.instagramUrl} onChange={set('instagramUrl')} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-yt">{tr("YouTube")}</label>
                    <input id="cpp-yt" className="ui-input" type="url" placeholder="https://youtube.com/@yourchannel"
                           value={form.youtubeUrl} onChange={set('youtubeUrl')} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-web">{tr("Website")}</label>
                    <input id="cpp-web" className="ui-input" type="url" placeholder="https://your-academy.com"
                           value={form.websiteUrl} onChange={set('websiteUrl')} />
                    <span className="ui-hint">
                      Optional. Your Lichess, Chess.com and FIDE profiles are already
                      linked from your ratings above.
                    </span>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-fide">{tr("FIDE rating")}</label>
                    <input id="cpp-fide" className="ui-input" type="number" min="0" max="3000" placeholder="e.g. 2145"
                           value={form.fideRating} onChange={set('fideRating')} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-lr">{tr("Lichess rating")}</label>
                    <input id="cpp-lr" className="ui-input" type="number" min="0" max="4000" placeholder="e.g. 2280"
                           value={form.lichessRating} onChange={set('lichessRating')} />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-cr">{tr("Chess.com rating")}</label>
                    <input id="cpp-cr" className="ui-input" type="number" min="0" max="4000" placeholder="e.g. 2190"
                           value={form.chessComRating} onChange={set('chessComRating')} />
                  </div>
                  {/* The handles that turn the ratings above into LINKS. */}
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-lu">{tr("Lichess username")}</label>
                    <input id="cpp-lu" className="ui-input" placeholder={tr("e.g. yourhandle")}
                           value={form.lichessUsername} onChange={set('lichessUsername')} />
                    <span className="ui-hint">{tr("Makes your Lichess rating a link to your profile.")}</span>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-cu">{tr("Chess.com username")}</label>
                    <input id="cpp-cu" className="ui-input" placeholder={tr("e.g. yourhandle")}
                           value={form.chessComUsername} onChange={set('chessComUsername')} />
                    <span className="ui-hint">{tr("Makes your Chess.com rating a link to your profile.")}</span>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cpp-lang">{tr("Teaching languages")}</label>
                    <input id="cpp-lang" className="ui-input" placeholder={tr("English, Tamil, Hindi")}
                           value={form.languages} onChange={set('languages')} />
                    <span className="ui-hint">{tr("Separate with commas")}</span>
                  </div>
                </div>

                <div className="ui-field">
                  <span className="ui-label">{tr("Who you teach")}</span>
                  <div className="cpp-levels">
                    {LEVELS.map(l => {
                      const on = (form.teaches || []).includes(l.key);
                      return (
                        <button key={l.key} type="button" className="cpp-level" data-on={on ? '1' : undefined}
                                aria-pressed={on} onClick={() => toggleLevel(l.key)}>
                          {on ? '✓ ' : ''}{l.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="ui-field">
                  <span className="ui-label">{tr("Achievements")}</span>
                  <CoachRichText
                    value={form.coachAchievements}
                    onChange={(html) => setForm(f => ({ ...f, coachAchievements: html }))}
                    placeholder={tr("Titles, tournament results, students you have coached to norms or national events. A bulleted list reads best.")} />
                </div>

                {/* ── Gallery ─────────────────────────────────────────────────
                    Uploaded one at a time and saved immediately — they are files
                    on the server, not part of the profile form. */}
                <div className="ui-field">
                  <span className="ui-label">{tr("Gallery")}</span>
                  <div className="ui-hint">
                    {tr("Up to")} {GALLERY_MAX} {tr("photos, each under 900 KB. Shown on your")}
                    {' '}public page — medals, classes, tournaments.
                  </div>

                  <div className="cpp-gal-grid">
                    {gallery.map((img) => (
                      <div key={img.id || img.url} className="cpp-gal-cell">
                        {/* Gallery URLs are stored RELATIVE; resolve against the API
                            base or production asks the wrong host. */}
                        <img className="cpp-gal-img" src={resolveApiAssetUrl(img.url)} alt={img.caption || ''} loading="lazy" />
                        <button
                          type="button"
                          className="cpp-gal-del"
                          onClick={() => removeGalleryImage(img.id)}
                          disabled={galleryBusy}
                          aria-label={tr("Remove this photo")}
                          title={tr("Remove")}
                        >✕</button>
                        <input
                          type="text"
                          className="cpp-gal-caption"
                          placeholder={tr("Add a caption…")}
                          defaultValue={img.caption || ''}
                          maxLength={120}
                          onBlur={(e) => saveGalleryCaption(img.id, e.target.value)}
                        />
                      </div>
                    ))}

                    {gallery.length < GALLERY_MAX && (
                      <label className="cpp-gal-add" data-busy={galleryBusy ? '1' : undefined}>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={onGalleryFile}
                          disabled={galleryBusy}
                          hidden
                        />
                        <span className="cpp-gal-add-ic">{galleryBusy ? '…' : '+'}</span>
                        <span className="cpp-gal-add-tx">{galleryBusy ? tr('Uploading…') : tr('Add photo')}</span>
                      </label>
                    )}
                  </div>

                  <div className="cpp-gal-foot">
                    <span>{gallery.length} / {GALLERY_MAX} {tr("photos")}</span>
                    {galleryError && <span className="cpp-gal-err">{galleryError}</span>}
                  </div>
                </div>

                <div className="cpp-toggles">
                  <label className="cpp-toggle">
                    <input type="checkbox" className="ui-checkbox" checked={!!form.acceptingStudents}
                           onChange={e => setForm(f => ({ ...f, acceptingStudents: e.target.checked }))} />
                    <span className="cpp-toggle-text">
                      <strong className="cpp-toggle-title">{tr("I am taking new students")}</strong>
                      <span className="cpp-toggle-sub">{tr("Shows an \"open to students\" badge. Turn it off when you are full.")}</span>
                    </span>
                  </label>
                  <label className="cpp-toggle" id="cp-directory-toggle">
                    <input type="checkbox" className="ui-checkbox" checked={!!form.publicListed}
                           onChange={e => setForm(f => ({ ...f, publicListed: e.target.checked }))} />
                    <span className="cpp-toggle-text">
                      <strong className="cpp-toggle-title">{tr("List me in the public coach directory")}</strong>
                      <span className="cpp-toggle-sub">
                        Off by default. Your page only goes live once you are
                        verified by the Nexus team AND this is on.
                      </span>
                    </span>
                  </label>
                </div>
              </div>
              <div className="cpp-actions">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setEditing(false)} disabled={saving}>{tr("Cancel")}</button>
                <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : '✓ Save changes'}</button>
              </div>
            </div>
          ) : (
            <div className="cpp-rows">
              <Row label={tr("Name")}>{p.coachName || NOT_SET}</Row>
              <Row label={tr("Country")}>{p.coachCountry || NOT_SET}</Row>
              <Row label={tr("Coach type")}>{isAcademy ? tr('Academy') : tr('Individual')}</Row>
              {isAcademy && <Row label={tr("Academy")}>{p.academyName || NOT_SET}</Row>}
              <Row label={tr("Specialization")}>{p.specialization || NOT_SET}</Row>
              {/* "Rate", not "Hourly rate" — hourly, monthly, or both. */}
              <Row label={tr("Rate")}>{rate || NOT_SET}</Row>
              <Row label={tr("Bio")}>
                {p.bio ? <CoachProse html={p.bio} /> : NOT_SET}
              </Row>
              {/* User.chessTitle — granted by an approved title claim. */}
              <Row label={tr("FIDE title")}>
                {myTitle
                  ? <span className="cpp-title-badge">{myTitle}</span>
                  : <>{NOT_SET} · <Link className="ui-link" to="/settings?tab=profile">{tr("claim your title")}</Link></>}
              </Row>
              <Row label={tr("Ratings")}>
                {(p.fideRating || p.lichessRating || p.chessComRating)
                  ? [
                      p.fideRating && tr("FIDE {fideRating}", { fideRating: p.fideRating }),
                      p.lichessRating && tr("Lichess {lichessRating}", { lichessRating: p.lichessRating }),
                      p.chessComRating && tr("Chess.com {chessComRating}", { chessComRating: p.chessComRating }),
                    ].filter(Boolean).join(' · ')
                  : NOT_SET}
              </Row>
              <Row label={tr("Years teaching")}>{p.experienceYears ?? NOT_SET}</Row>
              <Row label={tr("Languages")}>
                {(p.languages || []).length ? p.languages.join(', ') : NOT_SET}
              </Row>
              <Row label={tr("Teaches")}>
                {(p.teaches || []).length
                  ? p.teaches.map(t => t[0].toUpperCase() + t.slice(1)).join(', ')
                  : NOT_SET}
              </Row>
              <Row label={tr("Achievements")}>
                {p.coachAchievements ? <CoachProse html={p.coachAchievements} /> : NOT_SET}
              </Row>
              {/* Both gates are shown: a coach who ticked "list me" and is still
                  unverified would otherwise wonder why their page 404s. */}
              <Row label={tr("Public page")}>
                {!p.publicListed
                  ? <span className="cpp-not-set">{tr("Not listed — turn it on in Edit profile")}</span>
                  : !p.verified
                    ? <span className="cpp-tone" data-tone="warning">{tr("Waiting for verification by the Nexus team")}</span>
                    : (
                      <span className="cpp-link-row">
                        <code className="cpp-url">{`${window.location.origin}/coaches/${p.coachCode}`.replace(/^https?:\/\//, '')}</code>
                        <a className="cpp-code-btn" href={`/coaches/${p.coachCode}`} target="_blank" rel="noreferrer">{tr("View")}</a>
                      </span>
                    )}
              </Row>
              <Row label={tr("Coach code")}>
                {p.coachCode ? (
                  <span className="cpp-code">
                    <span className="cpp-code-text">{p.coachCode}</span>
                    <button type="button" className="cpp-code-btn" onClick={copyCode}>{codeCopied ? tr('✓ Copied') : tr('Copy')}</button>
                  </span>
                ) : NOT_SET}
              </Row>
              <Row label={tr("Student invite link")}>
                {p.coachCode ? (
                  <span className="cpp-link-row">
                    <code className="cpp-url">{joinLink.replace(/^https?:\/\//, '')}</code>
                    <button type="button" className="cpp-code-btn" onClick={copyJoinLink}>{joinCopied ? tr('✓ Copied') : tr('🔗 Copy')}</button>
                    <span className="cpp-link-note">{tr("Send this to a student or parent. They ask to join, and you approve.")}</span>
                  </span>
                ) : NOT_SET}
              </Row>
              <Row label={tr("Verification")}>
                {p.verified
                  ? <span className="cpp-tone" data-tone="success">{tr("🎓 Verified by the Nexus team")}</span>
                  : <span className="cpp-tone" data-tone="warning">{tr("⏳ Awaiting verification")}</span>}
              </Row>
              {p.socialUsername && (
                <Row label={tr("Social")}>{SOCIAL_LABEL[p.socialPlatform] || p.socialPlatform} · @{p.socialUsername}</Row>
              )}
              {p.onboardedAt && (
                <Row label={tr("Coaching since")}>{new Date(p.onboardedAt).toLocaleDateString()}</Row>
              )}
              {/* The directory switch only exists inside Edit profile, so offer a
                  button that opens the form right at it. */}
              <Row label={tr("Coach directory")}>
                {p.publicListed ? (
                  <span className="cpp-tone" data-tone="success">{tr("✓ Listed in the public coach directory")}</span>
                ) : (
                  <span className="cpp-dir">
                    <span className="cpp-dir-text">
                      {tr("Not listed. To show in the coach directory, click Edit profile, scroll to the bottom and tick “List me in the public coach directory”.")}
                    </span>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => { setJumpToDirectory(true); startEdit(); }}>
                      {tr("Turn it on →")}
                    </button>
                  </span>
                )}
              </Row>
            </div>
          )}
        </div>

        {/* ── Plan ─────────────────────────────────── */}
        {!editing && (
          <div className="cpp-card cpp-rise" data-i="2">
            <div className="cpp-card-head">
              <span className="cpp-h-icon" aria-hidden="true">⭐</span>
              <h2 className="cpp-h2">{tr("Your plan")}</h2>
            </div>
            <div className="cpp-rows">
              <Row label={tr("Plan")}><span className="cpp-cap">{access.plan || 'free'}</span></Row>
              <Row label={tr("Student limit")}>{access.maxStudents ?? '—'}</Row>
              {counts && <Row label={tr("Slots remaining")}>{counts.studentsRemaining ?? '—'}</Row>}
              {access.daysRemaining != null && <Row label={tr("Days remaining")}>{access.daysRemaining}</Row>}
              {status?.coachSubscription?.sponsoredByAcademy && academyInfo?.academy && (
                <Row label={tr("Academy")}>
                  <span className="cpp-tone" data-tone="accent">{tr("🏛️ Member of")} {academyInfo.academy.name}</span>
                </Row>
              )}
              {access.downgraded && !status?.coachSubscription?.sponsoredByAcademy && (
                <Row label={tr("Status")}>
                  <span className="cpp-tone" data-tone="warning">{tr("Your paid plan lapsed — you're on the free tier.")}</span>
                </Row>
              )}
            </div>
            {/* Academy head: a way back into the academy area. */}
            {academyInfo?.isOwner && academyInfo?.academy && (
              <div className="cpp-grow">
                <div className="cpp-grow-text">
                  <strong className="cpp-strong">{tr("🏛️ You run")} {academyInfo.academy.name}</strong>
                  <span className="cpp-hint">{tr("Invite coaches, approve them and manage the whole academy.")}</span>
                </div>
                <Link to="/academy/overview" className="ui-btn ui-btn-secondary ui-btn-sm">{tr("Open your academy →")}</Link>
              </div>
            )}

            {/* Solo coach, in no academy: the upgrade the onboarding page
                promises ("start as the only coach, upgrade later"). The server
                creates the academy and head membership (PUT /api/coach/profile). */}
            {!academyInfo?.academy && !isAcademy && (
              <div className="cpp-grow" data-open={upgradeOpen ? '1' : undefined}>
                <div className="cpp-grow-text">
                  <strong className="cpp-strong">{tr("🏛️ Taking on your first coach?")}</strong>
                  <span className="cpp-hint">
                    {tr("Upgrade to a multi-coach academy. You become the head, keep all your students and coach tools, and other coaches join with your academy link.")}
                  </span>
                </div>
                {!upgradeOpen ? (
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm"
                          onClick={() => { setUpgradeName(p.academyName || ''); setUpgradeError(''); setUpgradeOpen(true); }}>
                    {tr("Upgrade to an academy")}
                  </button>
                ) : (
                  <form className="cpp-grow-form" onSubmit={upgradeToAcademy}>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cpp-up-name">{tr("Academy name")}</label>
                      <input id="cpp-up-name" className="ui-input" value={upgradeName} maxLength={120} autoFocus
                             placeholder={tr("e.g. Knight Moves Chess Academy")}
                             onChange={e => { setUpgradeName(e.target.value); setUpgradeError(''); }} />
                    </div>
                    {upgradeError && <div className="ui-alert ui-alert-error">⚠️ {upgradeError}</div>}
                    <div className="cpp-actions">
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setUpgradeOpen(false)} disabled={upgradeBusy}>{tr("Cancel")}</button>
                      <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={upgradeBusy}>
                        {upgradeBusy ? tr('Setting up…') : tr('Create my academy')}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {status?.coachSubscription?.sponsoredByAcademy && academyInfo?.academy ? (
              <div className="cpp-academy">
                <div className="cpp-academy-line">
                  {tr("🏛️ You were added by")} <strong className="cpp-strong">{academyInfo.academy.name}</strong>
                  {academyInfo.role && academyInfo.role !== 'coach' ? ` · ${academyInfo.role}` : ''}
                </div>
                {academyInfo.academy.planName && (
                  <div className="cpp-academy-line">
                    {tr("Plan bought for you:")} <strong className="cpp-strong" data-tone="accent">{academyInfo.academy.planName}</strong>
                    {academyInfo.academy.planStudentsPerCoach ? tr(" · up to {planStudentsPerCoach} students", { planStudentsPerCoach: academyInfo.academy.planStudentsPerCoach }) : ''}
                  </div>
                )}
                {academyInfo.academy.planFeatures?.length > 0 && (
                  <ul className="cpp-academy-feats">
                    {academyInfo.academy.planFeatures.map(f => <li key={f}>✓ {f}</li>)}
                  </ul>
                )}
                <div className="cpp-hint">
                  {tr("Your academy pays for your subscription — you don't buy a plan yourself.")}
                </div>
                {/* Members (not the head) can ask to leave and go independent. */}
                {!academyInfo.isOwner && (
                  academyInfo.leaveRequested ? (
                    <div className="ui-alert ui-alert-warning">{tr("⏳ Your request to become an individual coach is pending with the academy.")}</div>
                  ) : (
                    <div className="cpp-actions cpp-actions-start">
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={requestLeaveAcademy}>
                        {tr("Become an individual coach")}
                      </button>
                    </div>
                  )
                )}
              </div>
            ) : COACH_FREE_PROMO ? null : (
              // COACH FREE PROMO (2026-11-26): nothing to manage while every coach is free.
              <div className="cpp-actions cpp-actions-start">
                <Link to="/coach/subscription" className="ui-btn ui-btn-primary">{tr("Manage subscription")}</Link>
              </div>
            )}
          </div>
        )}

        {/* ── Testimonial ──────────────────────────────
            The same testimonial players leave (POST /api/testimonials), so it
            lands in the same admin list — only the wording speaks to coaches. */}
        {!editing && (
          <div className="cpp-rise" data-i="3">
            <TestimonialCard variant="coach" />
          </div>
        )}
      </div>
    </section>
  );
}
