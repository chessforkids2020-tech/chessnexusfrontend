// components/admin/AdminVerificationFees.jsx
//
// Admin → Coaches: the ONE-TIME COACH VERIFICATION FEE (backend config/protectionFee.js,
// GET /api/protection/admin/list). Every coach pays it once before teaching live —
// only real coaches teach live — no bots or fake accounts. An
// academy head pays it once for the whole academy.
//
// Two separate tables: individual coaches, and academies. Admin pages are not
// translated (see i18n rules), so plain English here.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../api';

const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', SGD: 'S$', AED: 'د.إ' };
const money = (amount, cur) => amount == null ? '—' : `${SYM[cur] || (cur ? cur + ' ' : '')}${(amount / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const date = (d) => d ? new Date(d).toLocaleDateString() : '—';

export default function AdminVerificationFees() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('individual');   // 'individual' | 'academy'
  const [filter, setFilter] = useState('all');       // 'all' | 'paid' | 'unpaid'
  const [q, setQ] = useState('');

  const load = useCallback(() => {
    setErr('');
    api.get('/api/protection/admin/list')
      .then(r => setData(r.data))
      .catch(e => setErr(e.response?.data?.message || 'Could not load verification fees.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = view === 'individual' ? data.individuals : data.academies;
    const needle = q.trim().toLowerCase();
    return list.filter(r =>
      (filter === 'all' || (filter === 'paid' ? r.paid : !r.paid)) &&
      (!needle || [r.name, r.username, r.email, r.head, r.headUsername].some(v => (v || '').toLowerCase().includes(needle))));
  }, [data, view, filter, q]);

  const sum = data?.summary;
  return (
    <div style={{ marginBottom: 32 }}>
      <h3 style={{ color: '#072b05', marginBottom: 4 }}>🛡️ Coach verification fee (one-time)</h3>
      <p style={{ color: '#475569', fontSize: 13.5, margin: '0 0 14px', maxWidth: 820, lineHeight: 1.5 }}>
        Every coach pays this once before teaching live — it proves the account is a real coach, so only real
        coaches can teach live, with no bots or fake accounts. An academy head pays it once for the whole
        academy; its coaches never pay. Individual coach ₹100 (abroad ~$3) · Academy ₹250 (abroad ~$5).
      </p>

      {err && <div style={{ color: '#b91c1c', marginBottom: 10 }}>⚠️ {err}</div>}
      {!data && !err && <div style={{ color: '#64748b' }}>Loading…</div>}

      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 12, marginBottom: 16 }}>
            <Stat label="Individual coaches paid" value={`${sum.individualsPaid} / ${sum.individualsTotal}`} />
            <Stat label="Academies paid" value={`${sum.academiesPaid} / ${sum.academiesTotal}`} />
            <Stat label="Collected" value={Object.keys(data.totals).length
              ? Object.entries(data.totals).map(([c, a]) => money(a, c)).join(' · ') : '—'} />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <Seg value={view} onChange={setView} options={[
              ['individual', `👤 Individual coaches (${sum.individualsTotal})`],
              ['academy', `🏛️ Academies (${sum.academiesTotal})`],
            ]} />
            <Seg value={filter} onChange={setFilter} options={[['all', 'All'], ['paid', 'Paid'], ['unpaid', 'Not paid']]} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, username, email…"
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', minWidth: 220 }} />
            <button onClick={load} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Refresh</button>
          </div>

          <div style={{ overflowX: 'auto', background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                {view === 'individual' ? (
                  <tr>{['Coach', 'Username', 'Country', 'Admin verified', 'Fee', 'Amount', 'Paid on', 'Joined'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                ) : (
                  <tr>{['Academy', 'Head', 'Coaches', 'Fee', 'Amount', 'Paid on'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                )}
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td style={{ ...td, color: '#64748b' }} colSpan={8}>Nothing to show.</td></tr>
                )}
                {view === 'individual' ? rows.map(r => (
                  <tr key={r.id}>
                    <td style={td}><strong>{r.name}</strong>{r.email && <div style={{ color: '#64748b', fontSize: 12 }}>{r.email}</div>}</td>
                    <td style={td}>@{r.username}</td>
                    <td style={td}>{r.country || '—'}</td>
                    <td style={td}>{r.verified ? '✅ Yes' : '⏳ No'}</td>
                    <td style={td}><Badge paid={r.paid} /></td>
                    <td style={td}>{money(r.amount, r.currency)}</td>
                    <td style={td}>{date(r.paidAt)}</td>
                    <td style={td}>{date(r.joinedAt)}</td>
                  </tr>
                )) : rows.map(r => (
                  <tr key={r.id}>
                    <td style={td}><strong>{r.name}</strong></td>
                    <td style={td}>{r.head || '—'}{r.headUsername && <div style={{ color: '#64748b', fontSize: 12 }}>@{r.headUsername}</div>}</td>
                    <td style={td}>{r.coaches}</td>
                    <td style={td}><Badge paid={r.paid} /></td>
                    <td style={td}>{money(r.amount, r.currency)}</td>
                    <td style={td}>{date(r.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '12px 14px' }}>
      <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{value}</div>
    </div>
  );
}
function Seg({ value, onChange, options }) {
  return (
    <div style={{ display: 'inline-flex', border: '1px solid #d1d5db', borderRadius: 8, overflow: 'hidden' }}>
      {options.map(([k, label]) => (
        <button key={k} onClick={() => onChange(k)} style={{
          padding: '8px 12px', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 13,
          background: value === k ? '#0f766e' : '#fff', color: value === k ? '#fff' : '#334155',
        }}>{label}</button>
      ))}
    </div>
  );
}
function Badge({ paid }) {
  return paid
    ? <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: 999, fontWeight: 700, fontSize: 12 }}>✓ Paid</span>
    : <span style={{ background: '#fef3c7', color: '#92400e', padding: '3px 8px', borderRadius: 999, fontWeight: 700, fontSize: 12 }}>Not paid</span>;
}
const th = { padding: '10px', textAlign: 'left', fontWeight: 700, color: '#374151', borderBottom: '2px solid #e5e7eb', background: '#f9fafb', whiteSpace: 'nowrap' };
const td = { padding: '9px 10px', borderBottom: '1px solid #f3f4f6', verticalAlign: 'top', color: '#0f172a' };
