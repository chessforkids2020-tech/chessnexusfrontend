// pages/academy/AcademyPayments.jsx — /academy/payments
// Oversight of the student fee-requests raised by the academy's coaches.
import React, { useEffect, useState } from 'react';
import api from '../../api';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';

const curSym = (c) => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' }[c] || (c || '') + ' ');

export default function AcademyPayments() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.get('/api/academy/payment-requests')
      .then(r => setRows(r.data?.requests || []))
      .catch(e => setErr(e.response?.data?.message || tr('Could not load payment requests.')));
  }, []);

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-wrap">{children}</div>
    </section>
  );
  const TONE = { approved: 'ok', rejected: 'bad' };

  if (err) return frame(<div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>);
  if (!rows) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>);

  return frame(
    <>
      <header className="acad-top-text">
        <h1 className="acad-h1"><span className="acad-h1-icon" aria-hidden="true">🧾</span>{plain(tr("🧾 Payment requests"))}</h1>
        <p className="acad-sub">{tr("Fee requests your coaches have raised to their students. View-only oversight.")}</p>
      </header>
      {rows.length === 0 ? (
        <p className="acad-empty-inline">{tr("No payment requests yet.")}</p>
      ) : (
        <div className="acad-table-wrap">
          <table className="acad-table">
            <thead><tr><th>{tr("Coach")}</th><th>{tr("Student")}</th><th>{tr("Amount")}</th><th>{tr("For")}</th><th>{tr("Status")}</th><th>{tr("Raised")}</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="acad-td-strong">{r.coachName}</td>
                  <td>{r.studentName || '—'}</td>
                  <td className="acad-td-strong acad-td-nowrap">{curSym(r.currency)}{((r.amount || 0) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                  <td>{r.forMonth || '—'}</td>
                  <td><span className="acad-pill acad-pill-cap" data-tone={TONE[r.status] || 'warn'}>{r.status}</span></td>
                  <td className="acad-td-nowrap">{new Date(r.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
