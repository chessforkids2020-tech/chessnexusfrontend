// src/components/FideTitleCard.jsx
// "Claim your FIDE title" card — Settings → Profile, directly above the coach card.
//
// A FIDE ID is public information, so it can't prove identity on its own. Like
// Lichess and Chess.com, we gate titles behind human review: the user uploads
// their FIDE title certificate and the ChessNexus team approves it. Approval is
// the only thing that sets the title on the account.
import React, { useState, useEffect } from 'react';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { TITLES, formatPlayerName } from '../utils/playerName';
import { t as tr } from '../i18n/LanguageContext';
import '../css/profile-panel.css';

// Modern theme: ui-card / ui-field / ui-input etc. (css/ui.css) laid out by
// css/profile-panel.css (fide-*).
function Head({ icon, title, children }) {
  return (
    <div className="fide-head">
      <span className="fide-icon" aria-hidden="true">{icon}</span>
      <div className="fide-head-text">
        <h2 className="fide-title">{title}</h2>
        <p className="ui-text-small">{children}</p>
      </div>
    </div>
  );
}

export default function FideTitleCard() {
  const { user } = useAuth();
  const [state, setState] = useState(null);   // { claim, chessTitle, fideId }
  const [form, setForm] = useState({ fideId: '', fideName: '', claimedTitle: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = () => api.get('/api/title-claim/mine')
    .then(r => setState(r.data))
    .catch(() => setState({ claim: null, chessTitle: null }));

  useEffect(() => { load(); }, []);

  if (!state) return null;

  // Already titled → show it, nothing to do.
  if (state.chessTitle) {
    return (
      <section className="ui-card fide-card">
        <div className="ui-card-body">
          <Head icon="🏅" title={tr("{title} — title verified", { title: state.chessTitle })}>
            {tr("You appear as {name} everywhere in ChessNexus.", { name: formatPlayerName({ ...user, chessTitle: state.chessTitle }) })}
          </Head>
        </div>
      </section>
    );
  }

  // Claim awaiting review.
  if (state.claim?.status === 'pending') {
    return (
      <section className="ui-card fide-card">
        <div className="ui-card-body">
          <Head icon="⏳" title={tr("Your title proof is uploaded")}>
            {tr("Waiting for the ChessNexus team to verify and approve your {title} title. We'll approve shortly.", { title: state.claim.claimedTitle })}
          </Head>
        </div>
      </section>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setDone('');
    if (!file) return setError(tr('Please attach your FIDE title certificate.'));
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('fideId', form.fideId);
      fd.append('fideName', form.fideName);
      fd.append('claimedTitle', form.claimedTitle);
      fd.append('proof', file);
      const r = await api.post('/api/title-claim', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setDone(r.data.message);
      await load();
    } catch (err) {
      setError(err?.response?.data?.error || tr('Could not submit your claim. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const rejected = state.claim?.status === 'rejected';

  return (
    <section className="ui-card fide-card" aria-labelledby="fide-title">
      <div className="ui-card-body">
        <Head icon="🏅" title={<span id="fide-title">{tr("Are you a titled player?")}</span>}>
          {tr("Carry your FIDE title with you — it will appear before your name everywhere.")}
        </Head>

        <form className="fide-form" onSubmit={submit}>
          {rejected && (
            <p className="ui-alert ui-alert-error" role="alert">
              {state.claim.reviewNote
                ? tr("Your previous claim wasn't approved: {note} You can submit again.", { note: state.claim.reviewNote })
                : tr("Your previous claim wasn't approved. You can submit again.")}
            </p>
          )}

          <div className="fide-grid">
            <div className="ui-field">
              <label className="ui-label" htmlFor="fide-id">{tr("FIDE ID")}</label>
              <input
                id="fide-id" className="ui-input" inputMode="numeric" placeholder={tr("e.g. 1503014")} required
                value={form.fideId}
                onChange={e => setForm({ ...form, fideId: e.target.value.replace(/\D/g, '') })}
              />
            </div>
            <div className="ui-field">
              <label className="ui-label" htmlFor="fide-name">{tr("Full name (as on FIDE)")}</label>
              <input
                id="fide-name" className="ui-input" placeholder={tr("Surname, Given name")} required
                value={form.fideName}
                onChange={e => setForm({ ...form, fideName: e.target.value })}
              />
            </div>
            <div className="ui-field">
              <label className="ui-label" htmlFor="fide-claim">{tr("Title")}</label>
              <select
                id="fide-claim" className="ui-select" required value={form.claimedTitle}
                onChange={e => setForm({ ...form, claimedTitle: e.target.value })}
              >
                <option value="">{tr("Select…")}</option>
                {TITLES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="fide-proof">{tr("FIDE title certificate (image or PDF)")}</label>
            <input
              id="fide-proof" type="file" className="ui-input fide-file" aria-describedby="fide-proof-hint"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={e => setFile(e.target.files?.[0] || null)}
            />
            <p id="fide-proof-hint" className="ui-hint">
              {tr("Only used to verify your title. Deleted as soon as your claim is reviewed.")}
            </p>
          </div>

          {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}
          {done && <p className="ui-alert ui-alert-success" role="status">{done}</p>}

          <div className="fide-actions">
            <button type="submit" className="ui-btn ui-btn-primary" disabled={busy}>
              {busy && <span className="ui-spinner" aria-hidden="true" />}
              {busy ? tr('Submitting…') : tr('Submit for verification')}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
