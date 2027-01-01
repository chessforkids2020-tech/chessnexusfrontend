// pages/academy/AcademyBilling.jsx — /academy/billing
// The academy buys ONE academy plan (Starter/Growth/Institute, ±live). The plan
// covers all its coaches. Shows plan cards, current plan, and checkout.
import React, { useEffect, useState } from 'react';
import api from '../../api';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';
import ProtectionFeeCard from '../../components/ProtectionFeeCard';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}
const curSym = (c) => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' }[c] || c + ' ');
const fmt = (minor, c) => `${curSym(c)}${((minor || 0) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

// Per-coach live-class line. meetingsPerDay === -1 means Unlimited (wire form).
function liveLine(lc) {
  if (!lc) return 'Live classes included';
  const per = lc.meetingsPerDay === -1 ? 'Unlimited live classes' : tr("{meetingsPerDay} live class{v1}/day", { meetingsPerDay: lc.meetingsPerDay, v1: lc.meetingsPerDay === 1 ? '' : 'es' });
  const room = lc.maxStudents === -1 ? 'unlimited students' : tr("up to {maxStudents} students (+ coach)", { maxStudents: lc.maxStudents });
  const len = lc.unlimitedLength ? tr("up to {durationMin} min or unlimited", { durationMin: lc.durationMin }) : tr("up to {durationMin} min", { durationMin: lc.durationMin });
  return tr("{per} · {len} · {room} each", { per: per, len: len, room: room });
}

export default function AcademyBilling() {
  const [data, setData] = useState(null);
  const [currency, setCurrency] = useState('INR');
  const [months, setMonths] = useState(1);
  const [family, setFamily] = useState('noLive');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async (mo = months) => {
    try {
      const r = await api.get('/api/academy/billing', { params: { months: mo } });
      setData(r.data);
      if (r.data?.currency) setCurrency(r.data.currency); // server-resolved from head's country
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load billing.');
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  const buy = async (planId) => {
    setErr(''); setMsg(''); setBusy(planId);
    try {
      const orderRes = await api.post('/api/academy/billing/order', { plan: planId, currency, months });
      const d = orderRes.data;
      if (d.devMode) {
        await api.post('/api/academy/billing/dev-activate', { paymentRecordId: d.paymentRecordId });
        setMsg(tr('✅ Academy plan activated (dev mode). All your coaches are now covered.'));
        await load();
        return;
      }
      const ok = await loadRazorpayScript();
      if (!ok) throw new Error('Could not load the payment SDK.');
      const rzp = new window.Razorpay({
        key: d.keyId, amount: d.amount, currency: d.currency, order_id: d.orderId,
        name: tr('Chess Academy'), description: tr("{academyPlan} · {months} month(s) · {coaches} coaches", { academyPlan: d.academyPlan, months: months, coaches: d.coaches }),
        theme: { color: 'var(--color-accent)' },
        handler: async (r) => {
          try {
            await api.post('/api/academy/billing/verify', {
              razorpay_order_id: r.razorpay_order_id,
              razorpay_payment_id: r.razorpay_payment_id,
              razorpay_signature: r.razorpay_signature,
              paymentRecordId: d.paymentRecordId,
            });
            setMsg(tr('✅ Payment successful — your academy plan is active and all coaches are covered.'));
            await load();
          } catch (e) { setErr(e.response?.data?.message || tr('Verification failed.')); }
        },
        modal: { ondismiss: () => setBusy('') },
      });
      rzp.open();
    } catch (e) {
      setErr(e.response?.data?.message || e.message || 'Could not start checkout.');
    } finally {
      setBusy('');
    }
  };

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-wrap">{children}</div>
    </section>
  );

  if (!data) return frame(
    err
      ? <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>
      : <div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading billing…")}</div>
  );

  const fam = (data.families || []).find(f => f.key === family) || data.families?.[0];
  const shown = (fam?.order || []).map(id => ({ id, ...data.plans[id] })).filter(p => p.name);

  return frame(
    <>
      <header className="acad-top-text">
        <h1 className="acad-h1"><span className="acad-h1-icon" aria-hidden="true">💳</span>{plain(tr("💳 Academy billing"))}</h1>
        <p className="acad-lead">
          {tr("Your academy buys ONE plan that covers all your coaches. You currently have")}{' '}
          <strong>{data.coachCount}</strong> {tr("coach")}{data.coachCount === 1 ? '' : 'es'}.
          {data.currentPlan && <> {tr("Current plan:")} <strong className="acad-lead-plan">{data.plans[data.currentPlan]?.name || data.currentPlan}</strong>.</>}
        </p>
      </header>

      {/* One-time protection fee — the head pays once for every coach. */}
      <ProtectionFeeCard showPaid />

      {!data.currentPlan && (
        <div className="acad-req">
          <p className="acad-req-lock">
            {tr("🔒 Buy a plan to unlock your academy — add coaches, share your join link, and see your dashboard. Your academy pays for its coaches.")}
          </p>
        </div>
      )}
      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

      <div className="acad-controls">
        <span className="acad-controls-note">{tr("Prices in")} <strong>{currency}</strong> {tr("(based on your country)")}</span>
        <label className="acad-inline-field">{tr("Duration")}
          <select className="ui-select acad-select" value={months} onChange={e => { const m = Number(e.target.value); setMonths(m); load(m); }}>
            {[1, 3].map(m => <option key={m} value={m}>{m} month{m === 1 ? '' : 's'}{m === 3 ? ' (save 10%)' : ''}</option>)}
          </select>
        </label>
        <div className="acad-seg" role="group" aria-label={tr("Plan type")}>
          {(data.families || []).map(f => (
            <button key={f.key} type="button" className="acad-seg-btn" aria-pressed={family === f.key} onClick={() => setFamily(f.key)}>
              {f.key === 'live' ? '🎥 ' : ''}{f.title}
            </button>
          ))}
        </div>
      </div>

      <div className="acad-plans">
        {shown.map(p => {
          const isCurrent = p.id === data.currentPlan;
          const tooManyCoaches = !p.fitsCoachCount;
          // -1 means UNLIMITED. The server sends it because JSON cannot carry
          // Infinity; rendering it raw showed "Covers up to -1 coaches" and a
          // total of "-100 students".
          const unlimitedCoaches = p.maxCoaches === -1;
          return (
            <div key={p.id} className="acad-plan" data-current={isCurrent ? '' : undefined}>
              {isCurrent && <span className="acad-plan-badge">{tr("Current plan")}</span>}
              <div className="acad-plan-name">{p.name}</div>
              <div className="acad-plan-price">
                {p.free ? tr("Free") : <>{fmt(p.price, currency)}<span className="acad-plan-per"> / {months}{tr("mo")}</span></>}
              </div>

              {/* Academy-level: how many coaches this ONE price covers */}
              <div className="acad-plan-coaches">
                {unlimitedCoaches
                  ? <>{tr("Covers")} <strong>{tr("unlimited coaches")}</strong> {tr("· one price")}</>
                  : <>{tr("Covers up to")} <strong>{p.maxCoaches} coaches</strong> {tr("· one price")}</>}
              </div>

              {/* Per-coach entitlements — the differentiator: EVERY coach gets the full thing */}
              <div className="acad-plan-percoach">
                <div className="acad-plan-percoach-head">{tr("✨ Every coach gets:")}</div>
                <ul className="acad-plan-feats">
                  <li>{tr("👥 Up to")} <strong>{p.studentsPerCoach} {tr("students")}</strong> {tr("— each")}</li>
                  <li>🎥 {liveLine(p.liveClass)}</li>
                  {(p.features || []).map(f => <li key={f}>✓ {f}</li>)}
                </ul>
              </div>
              <div className="acad-plan-total">
                {unlimitedCoaches
                  ? <>= unlimited coaches × {p.studentsPerCoach} students = <strong>{tr("no cap")}</strong> {tr("on your academy")}</>
                  : <>= {p.maxCoaches} coaches × {p.studentsPerCoach} students = up to{' '}
                      <strong>{(p.maxCoaches * p.studentsPerCoach).toLocaleString()} {tr("students")}</strong> {tr("across your academy")}</>}
              </div>

              {isCurrent ? (
                <button type="button" className="ui-btn ui-btn-secondary acad-plan-cta" disabled>{tr("Current plan")}</button>
              ) : p.free ? (
                // Free is never bought — the server switches it on by itself for
                // academies with up to 10 coaches and no paid plan.
                <button type="button" className="ui-btn ui-btn-secondary acad-plan-cta" disabled>
                  {tooManyCoaches ? tr("Max {maxCoaches} coaches", { maxCoaches: p.maxCoaches }) : tr("Free — no card needed")}
                </button>
              ) : (
                <button
                  type="button"
                  className="acad-btn-main acad-plan-cta"
                  disabled={busy === p.id || tooManyCoaches}
                  onClick={() => buy(p.id)}
                >
                  {busy === p.id ? 'Processing…' : tooManyCoaches ? tr("Max {maxCoaches} coaches", { maxCoaches: p.maxCoaches }) : tr("Buy {name}", { name: p.name })}
                  {/* tooManyCoaches can never be true on the unlimited plan, so
                      the -1 label above is unreachable there. */}
                </button>
              )}
              {tooManyCoaches && <div className="acad-plan-warn">You have {data.coachCount} coaches — this plan allows {p.maxCoaches}.</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}
