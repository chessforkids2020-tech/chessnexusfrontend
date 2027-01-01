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
import '../css/protection-fee.css';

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
// className: extra classes from the caller (e.g. pfc-flush drops the bottom margin).
export default function ProtectionFeeCard({ showPaid = false, onPaid, className = '', hideText = false }) {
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

  const cls = (extra) => ['pfc', extra, className].filter(Boolean).join(' ');

  if (!st) return null;
  if (st.paid) {
    if (!showPaid || st.scope === 'admin') return msg ? <div className={cls('pfc-ok')}>{msg}</div> : null;
    return (
      <div className={cls('pfc-ok')}>
        🛡️ <strong className="pfc-ok-title">{tr('Verification fee paid')}</strong>
        {st.paidAt ? <> · {new Date(st.paidAt).toLocaleDateString()}</> : null}
        {st.scope === 'academy' && <> · {tr('covers every coach in your academy')}</>}
      </div>
    );
  }

  const academyCoach = st.scope === 'academy' && !st.academy?.isHead;
  return (
    <div className={cls()}>
      <div className="pfc-title">
        🛡️ {tr('One-time coach verification fee')}{st.canPay && <> — {formatFee(st.price)}</>}
      </div>
      {!hideText && <div className="pfc-text">
        {academyCoach
          ? tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts. For your academy, the academy head pays it once and it covers every coach — you don\'t pay anything. Ask your academy head to pay it from Academy billing.')
          : st.scope === 'academy'
            ? tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts, and the live classrooms stay safe for kids. As academy head you pay it once, and it covers every coach in your academy.')
            : tr('Every coach on Chess Nexus is verified with a small one-time fee before teaching live, so only real coaches can teach live — no bots or fake accounts, and the live classrooms stay safe for kids. You pay once, never again.')}
      </div>}
      {st.canPay && (
        <button type="button" onClick={pay} disabled={busy} className="pfc-btn">
          {busy ? tr('Opening payment…') : tr('Pay {fee} — one time', { fee: formatFee(st.price) })}
        </button>
      )}
      {msg && <div className="pfc-msg" data-tone="success">{msg}</div>}
      {err && <div className="pfc-msg" data-tone="danger">⚠️ {err}</div>}
    </div>
  );
}
