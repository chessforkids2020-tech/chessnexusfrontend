// BuyMeACoffee.jsx — the support page.
//
// Supporting ChessNexus grants a TITLE shown before the name, the way a FIDE
// title is: "NS Hikaru". A coffee cup meant nothing to chess players; a title
// is the currency of identity here.
//
//   Knight (shield)    entry tier, a knight's shield beside the name (id 'simple')
//   Nexus Supporter   NS
//   Nexus Expert      NX
//
// Supports INR (Razorpay / UPI / Indian bank) and USD (PayPal / international
// cards via Razorpay International). The file and route keep the "coffee" name
// internally — renaming the model, collection and 10 API paths would be a
// migration for zero user-visible gain.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import KnightShield from '../components/KnightShield';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { useSupporterRefresh } from '../context/SupporterContext';
import SEO from '../components/SEO';
import { t as tr } from '../i18n/LanguageContext';
import '../css/nexus-supporter.css';


// Two choices combine to set the price and how long the title lasts:
//   1. A tier (base price)                 2. A duration (1 / 3 / 6 / 12 months)
// Final price = base × months. The title then lives for that many months. A
// single payment — no auto-renewal.
//
// THE `id` VALUES ARE A DATA CONTRACT. They are written to
// CoffeeSupporter.tier and mapped to titles by TIER_TITLES in
// backend/models/CoffeeSupporter.js. Renaming an id silently strips the title
// from everyone who bought that tier — change the `name` shown to users, never
// the id.
const COFFEE_TIERS_INR = [
  { id: 'simple',   emoji: null, name: tr('Knight'),          rank: tr('Knight'),    title: null, base: 149 },
  { id: 'espresso', emoji: '⚔', name: tr('Nexus Supporter'), rank: tr('Supporter'), title: 'NS', base: 250 },
  { id: 'latte',    emoji: '👑', name: tr('Nexus Expert'),    rank: tr('Expert'),    title: 'NX', base: 500 }
];

const COFFEE_TIERS_USD = [
  { id: 'simple',   emoji: null, name: tr('Knight'),          rank: tr('Knight'),    title: null, base: 3 },
  { id: 'espresso', emoji: '⚔', name: tr('Nexus Supporter'), rank: tr('Supporter'), title: 'NS', base: 5 },
  { id: 'latte',    emoji: '👑', name: tr('Nexus Expert'),    rank: tr('Expert'),    title: 'NX', base: 10 }
];

// Duration options shown as tabs above the tiers. They multiply the price and
// set how long the title lasts.
const DURATIONS = [
  { months: 1,  label: tr('1 Month')   },
  { months: 3,  label: tr('3 Months')  },
  { months: 6,  label: tr('6 Months')  },
  { months: 12, label: tr('12 Months') }
];

const DEFAULT_MONTHS = 3;          // 3 months selected by default

// How many early backers get the permanent 👑 Founding Supporter badge. Purely a
// front-end display incentive for the empty/early state — honest scarcity ("first N").
const FOUNDING_LIMIT = 100;

export default function BuyMeACoffee() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const refreshSupporters = useSupporterRefresh();
  const [currency, setCurrency] = useState('INR');
  const [months, setMonths] = useState(DEFAULT_MONTHS); // duration tab; 3 by default
  const [selectedCoffeeId, setSelectedCoffeeId] = useState('espresso'); // espresso default
  const [info, setInfo] = useState({ payment: {}, supporters: [] });
  const [myStatus, setMyStatus] = useState({ active: false, pendingCount: 0 });
  // Founding spots remaining, from the backend's DISTINCT founder count. Never derive
  // this from `supporters.length` — that list is newest-first and capped at 20, so it
  // would report "80 spots left" forever. Falls back to the limit if the field is
  // missing (older backend), which just keeps the offer visible.
  const foundingLeft = Math.max(
    0,
    (info.foundingLimit ?? FOUNDING_LIMIT) - (info.foundingTaken ?? 0)
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [thankYou, setThankYou] = useState(false);
  const [step, setStep] = useState('pick'); // 'pick' | 'confirm'
  // Once the user manually picks a currency, never let the async /info response
  // override it.
  const userToggledCurrency = useRef(false);

  const coffees = currency === 'INR' ? COFFEE_TIERS_INR : COFFEE_TIERS_USD;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [infoRes, meRes] = await Promise.all([
          api.get('/api/coffee/info'),
          user ? api.get('/api/coffee/me').catch(() => ({ data: { active: false, pendingCount: 0 } })) : Promise.resolve({ data: { active: false, pendingCount: 0 } })
        ]);
        if (!mounted) return;
        setInfo(infoRes.data || { payment: {}, supporters: [] });
        setMyStatus(meRes.data || { active: false, pendingCount: 0 });
        // Apply the server's suggested currency (from saved pref or geolocation),
        // unless the user has already toggled it manually.
        const suggested = infoRes.data?.suggestedCurrency;
        if (!userToggledCurrency.current && ['INR', 'USD'].includes(suggested)) {
          setCurrency(prev => (prev === suggested ? prev : suggested));
        }
      } catch (err) {
        // non-fatal — page still renders, payment buttons just lack provider URLs
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [user]);

  // The three tiers are the only options.
  //
  // A free-text "Your Amount" card used to sit beside them. It is gone: the
  // thing being bought is a TITLE, and a title is defined by its tier. An
  // arbitrary amount has no title, so the page had to guess one from the
  // number — which meant ₹500 typed and ₹500 clicked could give different
  // results, and nothing on screen explained why.
  const selectedCoffee = useMemo(
    () => coffees.find(c => c.id === selectedCoffeeId) || coffees[1],
    [coffees, selectedCoffeeId]
  );
  const baseAmount = selectedCoffee?.base || 0;

  const effectiveMonths = months;
  const effectiveAmount = baseAmount * months;            // tier price × months
  const effectiveTierId = selectedCoffee?.id || 'espresso';
  const canContinue = baseAmount > 0;

  // The name used in the "this is how it will look" previews. Falls back to a
  // placeholder for a signed-out visitor, who is exactly the person the preview
  // has to convince.
  const previewName = user?.displayName || user?.username || tr('YourName');

  const switchCurrency = (c) => {
    userToggledCurrency.current = true;
    setCurrency(c); // tier/month selection preserved; prices recompute for the new currency
  };

  const pickCoffee = (id) => setSelectedCoffeeId(id);

  const handleContinue = () => {
    if (!user) { navigate('/login'); return; }
    if (!canContinue) return;
    setThankYou(false);
    setStep('confirm');
  };

  const loadRazorpayScript = () => new Promise((resolve) => {
    if (window.Razorpay) { resolve(true); return; }
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

  const handlePayNow = async () => {
    if (!user) { navigate('/login'); return; }
    if (effectiveAmount <= 0) return;
    setSubmitting(true);
    try {
      // 1. Create Razorpay order on backend
      const orderRes = await api.post('/api/coffee/create-order', {
        amount: effectiveAmount,
        currency,
        tier: effectiveTierId,
        months: effectiveMonths
      });
      const { orderId, keyId } = orderRes.data;

      // 2. Load Razorpay Checkout script
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        alert(tr('Could not load payment gateway. Please check your connection and try again.'));
        setSubmitting(false);
        return;
      }

      // 3. Open Razorpay Checkout
      const rzp = new window.Razorpay({
        key: keyId,
        amount: Math.round(effectiveAmount * 100),
        currency,
        name: 'ChessNexus',
        description: tr("{name} — {effectiveMonths} {v2} supporter badge", { name: selectedCoffee?.name, effectiveMonths: effectiveMonths, v2: effectiveMonths === 1 ? 'month' : 'months' }),
        order_id: orderId,
        prefill: { name: user?.displayName || '' },
        theme: { color: 'var(--color-warning)' },
        modal: {
          ondismiss: () => setSubmitting(false)
        },
        handler: async (response) => {
          // 4. Verify + record on backend → badge activates instantly
          try {
            await api.post('/api/coffee/record', {
              amount: effectiveAmount,
              currency,
              tier: effectiveTierId,
              months: effectiveMonths,
              provider: 'razorpay',
              providerRef: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              razorpaySignature: response.razorpay_signature
            });
            setThankYou(true);
            try { await refreshUser(); } catch (_) {}
            try { await refreshSupporters(); } catch (_) {} // update the title instantly everywhere
            try {
              const meRes = await api.get('/api/coffee/me');
              setMyStatus(meRes.data || { active: true, pendingCount: 0 });
            } catch (_) {}
          } catch (err) {
            alert(
              'Payment received but badge activation had an issue. ' +
              'Contact support with payment ID: ' + response.razorpay_payment_id
            );
          } finally {
            setSubmitting(false);
          }
        }
      });
      rzp.open();
      // submitting stays true until handler fires or modal dismissed
    } catch (err) {
      alert(err?.response?.data?.message || 'Could not initiate payment. Please try again.');
      setSubmitting(false);
    }
  };

  // ─── CONFIRM STEP ────────────────────────────────────────────────────
  if (step === 'confirm') {
    const coffeeObj = selectedCoffee;
    const symbol = currency === 'INR' ? '₹' : '$';
    const monthsLabel = effectiveMonths === 1 ? '1 month' : tr("{effectiveMonths} months", { effectiveMonths: effectiveMonths });
    return (
      <section className="ui-theme ui-page nsp">
        <div className="ui-container nsp-wrap">
          <button
            type="button"
            className="nsp-back"
            onClick={() => { setStep('pick'); setThankYou(false); }}
          >
            {tr("← Back")}
          </button>

          <div className="nsp-confirm">
            {!thankYou ? (
              <div className="nsp-confirm-card">
                {/* Amount header */}
                <div className="nsp-confirm-sec nsp-amount">
                  <div className="nsp-amount-icon" aria-hidden="true"><TierMark tier={coffeeObj} /></div>
                  <div className="nsp-amount-what">{coffeeObj?.name || tr('Custom amount')} · {monthsLabel}</div>
                  <div className="nsp-amount-big">{symbol}{effectiveAmount}</div>
                  <div className="nsp-amount-calc">
                    {symbol}{baseAmount} × {effectiveMonths} {effectiveMonths === 1 ? 'month' : 'months'} · {currency}
                  </div>
                </div>

                {/* Title preview */}
                <div className="nsp-confirm-sec">
                  <div className="nsp-eyebrow">{tr("What you'll get")}</div>
                  <div className="nsp-preview">
                    {/* Live preview of the exact title this tier grants, in the
                        same order it renders app-wide: title, then name. */}
                    {coffeeObj?.title && <span className="nexus-title">{coffeeObj.title}</span>}
                    <span className="nsp-preview-name">{user?.displayName || 'You'}</span>
                    {!coffeeObj?.title && <span className="nsp-knight" aria-hidden="true"><KnightShield className="nsp-shield" /></span>}
                    <span className="nsp-preview-tag">{tr("Preview")}</span>
                  </div>
                  <p className="nsp-preview-text">
                    {coffeeObj?.title ? (
                      <>{tr("The")} <strong className="nexus-title">{coffeeObj.title}</strong> {tr("title appears before your name for")}{' '}</>
                    ) : (
                      <><strong className="nsp-knight">{tr("A knight's shield")}</strong> {tr("appears beside your name for")}{' '}</>
                    )}
                    <strong>{monthsLabel}</strong> {tr("— visible on your dashboard, leaderboards, chat and everywhere on ChessNexus. One-time payment, no auto-renewal.")}
                  </p>
                </div>

                {/* Pay */}
                <div className="nsp-confirm-sec">
                  <button
                    type="button"
                    className="nsp-btn-main nsp-btn-block"
                    disabled={submitting}
                    onClick={handlePayNow}
                  >
                    {submitting ? tr('Opening payment…') : tr('Confirm & Pay with Razorpay')}
                  </button>
                  <p className="nsp-pay-note">{tr("Accepts UPI · Credit card · Debit card")}</p>
                </div>
              </div>
            ) : (
              <div className="nsp-thanks">
                <div className="nsp-thanks-icon" aria-hidden="true">✨</div>
                <h2 className="nsp-thanks-title">{tr("Welcome, supporter!")}</h2>
                <p className="nsp-thanks-text">
                  {tr("Your title is now live next to your name — visible on your dashboard, leaderboards, and everywhere on ChessNexus. You're literally fuelling the next feature.")}
                </p>
                <button type="button" className="nsp-btn-main" onClick={() => navigate('/dashboard')}>
                  {tr("Go to my dashboard →")}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="ui-theme ui-page nsp">
      {/* Without this the prerendered page inherits index.html's canonical,
          which points at '/' — Google would fold this page into the homepage
          as a duplicate and never index it. */}
      <SEO
        title={tr("Support Chess Nexus — Earn Your Nexus Title")}
        description={tr("Chess Nexus is free with no ads. If it has helped you or your students, support it once and earn a Nexus title — NS or NX — shown before your name across the site.")}
        keywords="support chess nexus, donate chess platform, nexus title, chess supporter title"
        canonical="/nexus-supporter"
      />

      <div className="ui-container nsp-wrap">
        {/* Stage: hero text + title picker, with the title BANNER beside them */}
        <div className="nsp-card nsp-stage">
          <header className="nsp-stage-text">
            <div className="nsp-eyebrow">{plain(tr("♞ Support ChessNexus"))}</div>
            <h1 className="nsp-h1">
              {tr("Your support keeps")} <span className="nsp-h1-accent">{tr("ChessNexus")}</span> {tr("alive")}
            </h1>
            {myStatus.active && (
              <div className="nsp-pill" data-tone="success">{plain(tr("♞ You're an active supporter — thank you! Your badge is showing next to your name."))}</div>
            )}
            {!myStatus.active && myStatus.pendingCount > 0 && (
              <div className="nsp-pill" data-tone="accent">{tr("We've got your message — your badge will appear shortly.")}</div>
            )}
            {/* Founding-supporter draw — only while early spots remain and the viewer
                isn't already a supporter. Honest scarcity, not fake proof. */}
            {!myStatus.active && !loading && foundingLeft > 0 && (
              <div className="nsp-pill" data-tone="warning">
                {tr("👑 Founding Supporter — our first")} {FOUNDING_LIMIT} {tr("backers get a")} <strong>{tr("permanent")}</strong> {tr("badge that never expires.")}
              </div>
            )}
          </header>

          <div className="nsp-stage-banner">
            <TitleBanner
              tier={selectedCoffee}
              tierIndex={Math.max(0, coffees.indexOf(selectedCoffee))}
              name={previewName}
              duration={effectiveMonths === 1 ? tr('1 month') : tr("{effectiveMonths} months", { effectiveMonths })}
            />
          </div>

          <div className="nsp-stage-pick">
            <div className="nsp-choose-head">
              <h2 className="nsp-h2">{tr("Choose your title")}</h2>
              <div className="nsp-seg" role="group" aria-label="Currency">
                {['INR', 'USD'].map(c => (
                  <button
                    key={c}
                    type="button"
                    className="nsp-seg-btn"
                    aria-pressed={currency === c}
                    onClick={() => switchCurrency(c)}
                  >
                    {c === 'INR' ? '₹ INR' : '$ USD'}
                  </button>
                ))}
              </div>
            </div>

            {/* Title tiers — price shown is base × selected months */}
            <div className="nsp-tiers">
              {coffees.map(coffee => {
                const price = coffee.base * months;
                return (
                  <button
                    key={coffee.id}
                    type="button"
                    className="nsp-tier"
                    aria-pressed={selectedCoffeeId === coffee.id}
                    onClick={() => pickCoffee(coffee.id)}
                  >
                    <div className="nsp-tier-title" aria-hidden={!coffee.title || undefined}>{coffee.title || <TierMark tier={coffee} />}</div>
                    <div className="nsp-tier-name">{coffee.name}</div>
                    <div className="nsp-tier-price">{currency === 'INR' ? `₹${price}` : `$${price}`}</div>
                  </button>
                );
              })}
            </div>

            {/* Duration selector — sets title length and multiplies the price */}
            <div className="nsp-dur">
              <div className="nsp-dur-label">{tr("How long should your title last?")}</div>
              <div className="nsp-dur-tabs">
                {DURATIONS.map(d => (
                  <button
                    key={d.months}
                    type="button"
                    className="nsp-dur-btn"
                    aria-pressed={months === d.months}
                    onClick={() => setMonths(d.months)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <p className="nsp-dur-note">
                {tr("One-time payment, no auto-renewal. Tier price ×")} {effectiveMonths}{' '}
                {effectiveMonths === 1 ? 'month' : 'months'}.
              </p>
            </div>

            <button type="button" className="nsp-btn-main nsp-btn-block" disabled={!canContinue} onClick={handleContinue}>
              {tr("Continue ·")} {currency === 'INR' ? '₹' : '$'}{effectiveAmount} {tr("for")} {effectiveMonths}{' '}
              {effectiveMonths === 1 ? 'month' : 'months'} →
            </button>
          </div>
        </div>

        {/* Supporter XP perk — shown to EVERYONE, not just people mid-purchase.
            Wording is scoped to "locked activities" deliberately: every XP-gated
            FEATURE waives its cost for supporters (books, premium endgames,
            endgame play-out vs Stockfish, opening repertoire — all check
            CoffeeSupporter.isActive), but avatar unlocks still charge XP, since
            routes/auth.js keeps "no privileged free pass for cosmetics". Saying
            "everything" here would be a promise the backend does not keep. */}
        <div className="nsp-xp">
          <span className="nsp-xp-icon" aria-hidden="true">🔓</span>
          <div>
            <p className="nsp-xp-title">{tr("Supporters never spend XP on locked activities")}</p>
            <p className="nsp-xp-text">
              {tr("While your support is active, every locked activity opens for free — no XP needed.")}
              <strong> {tr("Premium endgames")}</strong>,
              <strong> {tr("playing endgames out against Stockfish")}</strong>,
              {' '}{tr("the")} <strong>{tr("opening repertoire trainer")}</strong> {tr("and")}
              {' '}{tr("all")} <strong>{tr("Nexus books")}</strong> {tr("unlock instantly.")}
              {' '}Save your XP — or never earn it at all.
            </p>
          </div>
        </div>

        {/* What every supporter can do. These are the real gates in the code,
            each enforced through helpers/privileged.js on the server. Any tier
            unlocks all of them; the tier only decides the title. */}
        <div className="nsp-card">
          <div className="nsp-perks-head">
            <span className="nsp-eyebrow">{plain(tr("♞ EVERY SUPPORTER GETS"))}</span>
            <span className="nsp-perks-sub">{tr("Any tier — the tier only sets your title")}</span>
          </div>
          <div className="nsp-perks">
            <Perk icon="🎯" title={tr("Create Monthly Focus challenges")}
                  text={tr("Design your own month-long training plans and share them.")} />
            <Perk icon="🏁" title={tr("Host Team Races")}
                  text={tr("Create races, build teams, assign players and run the whole event.")} />
            <Perk icon="☁️" title={tr("Opening repertoire in the cloud")}
                  text={tr("Unlimited saves — no XP, no cap.")} />
            <Perk icon="♜" title={tr("Endgame trainer and play")}
                  text={tr("Every position open, against the engine or as a drill. No XP.")} />
            <Perk icon="📚" title={tr("All Nexus books")}
                  text={tr("Read the full library free.")} />
            <Perk icon="📊" title={tr("Weekly practice report")}
                  text={tr("Your 5-day report, free every time. Normally 100 XP.")} />
            <Perk icon="🎨" title={tr("Every app theme")}
                  text={tr("Including the 11 that cost 1,000 XP each.")} />
          </div>
          <p className="nsp-perks-foot">
            Everything above is unlocked for as long as your support runs — no XP
            spent on any of it. Board colours and piece sets stay free for
            everyone, supporter or not.
          </p>
        </div>

        {/* Where the money goes */}
        <div className="nsp-rule"><span className="nsp-rule-text">{plain(tr("♞ WHERE YOUR SUPPORT GOES"))}</span></div>
        <div className="nsp-why">
          <WhyCard icon="🖥️" tone="accent" step="01"
            title={tr("Always-On Servers")}
            text={tr("Every cup helps keep ChessNexus.in running 24 × 7. No downtime, no slow nights — just fast, reliable chess for everyone, always.")} />
          <WhyCard icon="🗄️" tone="success" step="02"
            title={tr("Your Progress, Remembered")}
            text={tr("Your games, ratings, streaks, and puzzle history need a home. Your support keeps our databases healthy so every move you make is recorded and learned from.")} />
          <WhyCard icon="👨‍💻" tone="accent-2" step="03"
            title={tr("Full-Time Developers")}
            text={tr("The people who build arenas, 3D rooms, team races, and everything in between work full time for ChessNexus. Your support is what keeps them here — building for you.")} />
          <WhyCard icon="🧑‍🏫" tone="warning" step="04"
            title={tr("Live Classroom")}
            text={tr("Real-time video classes where coaches teach on a shared board — the servers, video, and tools that let every lesson happen live keep running on your support.")} />
        </div>

        {/* Recent supporters */}
        <h2 className="nsp-h2">{tr("Recent supporters")}</h2>
        {loading ? (
          <p className="nsp-muted">{tr("Loading…")}</p>
        ) : info.supporters.length === 0 ? (
          // Honest empty state: a warm "be the first" card. Being first is a
          // draw, not a red flag — and it sells the permanent Founding
          // Supporter badge that early backers get.
          <div className="nsp-card nsp-first">
            <div className="nsp-first-icon" aria-hidden="true">👑</div>
            <h3 className="nsp-first-title">{tr("Be our very first supporter")}</h3>
            <p className="nsp-first-text">
              ChessNexus is brand new and built by a tiny team. Our <strong>first {FOUNDING_LIMIT} supporters</strong> get a
              {' '}{tr("permanent")} <strong>{tr("👑 Founding Supporter")}</strong> {tr("badge — it never expires, as a thank-you for believing early.")}
            </p>
            <button
              type="button"
              className="nsp-btn-main"
              onClick={() => { if (!user) { navigate('/login'); return; } window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            >
              {tr("Claim Founding Supporter")}
            </button>
          </div>
        ) : (
          <>
            {/* Founding-supporter incentive stays visible while spots remain. */}
            {foundingLeft > 0 && (
              <div className="nsp-pill" data-tone="warning">
                👑 <strong>{foundingLeft} {tr("Founding Supporter")} {foundingLeft === 1 ? 'spot' : 'spots'} {tr("left")}</strong>
                {' '}{tr("— early supporters get a permanent badge that never expires.")}
              </div>
            )}
            <div className="nsp-chips">
              {info.supporters.map((s, i) => (
                <div key={i} className="nsp-chip">
                  {/* Founder status comes from the STORED flag, not list position —
                      the list is newest-first and capped. */}
                  <span className="nsp-chip-mark" aria-hidden="true">{s.founding ? '👑' : <KnightShield className="nsp-shield" />}</span>
                  <span>{s.displayName}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// A tier's mark: the knight's shield for the entry tier (it has no title or
// emoji), the tier's emoji otherwise.
function TierMark({ tier }) {
  return tier?.emoji ? tier.emoji : <KnightShield className="nsp-shield" />;
}

// Strip a leading emoji/symbol ("♞ Support ChessNexus" → "Support ChessNexus")
// where the symbol already sits in the icon tile. Keeps the tr() keys intact.
function plain(s) {
  return String(s || '').replace(/^[^\p{L}\p{N}]+/u, '');
}

// The title, embroidered on a hanging banner: the rank word, the title letters
// (a knight's shield for Knight), the supporter's name and how long it lasts. Keyed on the tier
// so picking another title unfurls it again. Decorative: the tier buttons
// beside it carry the same information for screen readers.
function TitleBanner({ tier, tierIndex, name, duration }) {
  return (
    <div className="nsp-banner" data-tier={tierIndex} aria-hidden="true">
      <span className="nsp-banner-glow" />
      <span className="nsp-banner-rod" />
      <div className="nsp-banner-cloth" key={tier?.id}>
        <div className="nsp-banner-fab">
          <span className="nsp-banner-rank">{tier?.rank}</span>
          <span className="nsp-banner-title" data-mark={tier?.title ? undefined : 'shield'}>{tier?.title || <KnightShield className="nsp-shield" />}</span>
          <span className="nsp-banner-line" />
          <span className="nsp-banner-name">{name}</span>
          <span className="nsp-banner-dur">{duration}</span>
          <span className="nsp-banner-holo" />
          <svg className="nsp-banner-trim" viewBox="0 0 210 330" preserveAspectRatio="none" aria-hidden="true">
            <polygon className="is-outer" points="1.5,1.5 208.5,1.5 208.5,327 105,283.5 1.5,327" />
            <polygon className="is-inner" points="9,9 201,9 201,316 105,276 9,316" />
          </svg>
        </div>
        <span className="nsp-banner-tassel is-l" />
        <span className="nsp-banner-tassel is-r" />
      </div>
    </div>
  );
}

function WhyCard({ icon, title, text, tone, step }) {
  return (
    <div className="nsp-why-card" data-tone={tone}>
      {step && <div className="nsp-why-step" aria-hidden="true">{step}</div>}
      <div className="nsp-why-icon" aria-hidden="true">{icon}</div>
      <h3 className="nsp-why-title">{title}</h3>
      <p className="nsp-why-text">{text}</p>
    </div>
  );
}

function Perk({ icon, title, text }) {
  return (
    <div className="nsp-perk">
      <span className="nsp-perk-icon" aria-hidden="true">{icon}</span>
      <span>
        <span className="nsp-perk-title">{title}</span>
        <span className="nsp-perk-text">{text}</span>
      </span>
    </div>
  );
}
