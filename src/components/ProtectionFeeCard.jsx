// components/ProtectionFeeCard.jsx
//
// ONE-TIME PROTECTION FEE (backend config/protectionFee.js, routes/protectionFee.js).
// Every coach pays once (an academy head pays once for the whole academy) before
// their first live class — it keeps bots and fake "coach" accounts out of the
// live rooms. Shown on the live-classes page and on academy billing.
//
//   unpaid + can pay      → explanation + "Pay ₹100" button (Razorpay)
//   unpaid + academy coach → "your academy head needs to pay"
//   paid                  → nothing, or a one-line receipt when showPaid is set
//
// Owner's rule: show only the final price — never explain a currency surcharge.
import React, { useCallback, useEffect, useState } from 'react';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', SGD: 'S$', AED: 'د.إ' };
const formatFee = (p) => p ? `${SYM[p.currency] || p.currency + ' '}${(p.amount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '';

// hideText: just title + pay button — used where the surrounding screen already
// explains why (CoachVerificationGate's lock screen).
export default function ProtectionFeeCard({ showPaid = false, onPaid, style, hideText = false }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    api.get('/api/protection/status').then(r => setSt(r.data)).catch(() => setSt(null));
  }, []);
  useEffect(() => { load(); }, [load]);

  const done = async () => {
    setMsg(tr('✅ Verification fee paid — thank you! Live classes and every coach tool are unlocked.'));
    await load();
    // Lets CoachVerificationGate drop its "days left" bar / lock screen.
    try { window.dispatchEvent(new Event('protection-paid')); } catch { /* old browsers */ }
    if (onPaid) onPaid();
  };

  const pay = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const { data: d } = await api.post('/api/protection/order');
      if (d.devMode) {
        await api.post('/api/protection/dev-activate', { paymentRecordId: d.paymentRecordId });
        await done();
        setBusy(false);
        return;
      }
      if (!(await loadRazorpayScript())) throw new Error(tr('Could not load the payment window.'));
      const rzp = new window.Razorpay({
        key: d.keyId, amount: d.amount, currency: d.currency, order_id: d.orderId,
        name: tr('Chess Nexus'),
        description: tr('Coach verification fee (one-time)'),
        theme: { color: '#06b6d4' },
        handler: async (r) => {
          try {
            await api.post('/api/protection/verify', {
              razorpay_order_id: r.razorpay_order_id,
              razorpay_payment_id: r.razorpay_payment_id,
              razorpay_signature: r.razorpay_signature,
              paymentRecordId: d.paymentRecordId,
            });
            await done();
          } catch (e) { setErr(e.response?.data?.message || tr('Verification failed.')); }
          setBusy(false);
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.open();
    } catch (e) {
      setErr(e.response?.data?.message || e.message || tr('Could not start the payment.'));
      setBusy(false);
    }
  };

  if (!st) return null;
  if (st.paid) {
    if (!showPaid || st.scope === 'admin') return msg ? <div style={{ ...box, ...okBox, ...style }}>{msg}</div> : null;
    return (
      <div style={{ ...box, ...okBox, ...style }}>
        🛡️ <strong>{tr('Verification fee paid')}</strong>
        {st.paidAt ? <> · {new Date(st.paidAt).toLocaleDateString()}</> : null}
        {st.scope === 'academy' && <> · {tr('covers every coach in your academy')}</>}
      </div>
    );
  }

  const academyCoach = st.scope === 'academy' && !st.academy?.isHead;
  return (
    <div style={{ ...box, ...style }}>
      <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>
        🛡️ {tr('One-time coach verification fee')}{st.canPay && <> — {formatFee(st.price)}</>}
      </div>
      {!hideText && <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--color-text-muted, #9aa4ad)' }}>
        {academyCoach
          ? tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts. For your academy, the academy head pays it once and it covers every coach — you don\'t pay anything. Ask your academy head to pay it from Academy billing.')
          : st.scope === 'academy'
            ? tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts, and the live classrooms stay safe for kids. As academy head you pay it once, and it covers every coach in your academy.')
            : tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts, and the live classrooms stay safe for kids. You pay once, never again.')}
      </div>}
      {st.canPay && (
        <button type="button" onClick={pay} disabled={busy} style={btn}>
          {busy ? tr('Opening payment…') : tr('Pay {fee} — one time', { fee: formatFee(st.price) })}
        </button>
      )}
      {msg && <div style={{ marginTop: 8, color: 'var(--color-success, #22c55e)', fontSize: 13 }}>{msg}</div>}
      {err && <div style={{ marginTop: 8, color: 'var(--color-danger, #ef4444)', fontSize: 13 }}>⚠️ {err}</div>}
    </div>
  );
}

const box = {
  padding: '16px 18px', borderRadius: 'var(--radius-lg, 14px)', marginBottom: 16,
  border: '1px solid rgba(6,182,212,0.45)',
  background: 'linear-gradient(135deg, rgba(6,182,212,0.14), rgba(16,185,129,0.06))',
  color: 'var(--color-text)',
};
const okBox = { padding: '10px 14px', fontSize: 13.5, borderColor: 'rgba(34,197,94,0.4)', background: 'rgba(34,197,94,0.08)' };
const btn = {
  marginTop: 12, padding: '10px 18px', borderRadius: 10, border: 'none', cursor: 'pointer',
  fontWeight: 700, fontSize: 14, color: '#04121a',
  background: 'linear-gradient(135deg, #22d3ee, #10b981)',
};
