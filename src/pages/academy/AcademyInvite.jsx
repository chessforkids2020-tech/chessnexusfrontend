// pages/academy/AcademyInvite.jsx — /academy/invite
// The INVITED coach's side of an academy invitation.
//
// The academy head invites by username from /academy/coaches; the invitee gets a
// bell notification pointing here. Unlike /join-academy/:code there is no code to
// type — the academy is already attached to the invitation.
//
// Two cases:
//   • already a coach  → Accept sends a join request the head confirms.
//   • not a coach yet  → Accept first routes through coach onboarding; the
//     invitation stays pending until they come back.
import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../api';
import '../../css/academy.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function AcademyInvite() {
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let alive = true;
    api.get('/api/academy/my-invite')
      .then(r => { if (alive) setInvite(r.data?.invite || null); })
      .catch(() => { if (alive) setInvite(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const accept = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await api.post('/api/academy/my-invite/accept');
      setMsg(r.data?.message || 'Accepted.');
      setInvite(null);
    } catch (e) {
      // Not a coach yet — send them to onboarding; the invite waits for them.
      if (e.response?.data?.needsOnboarding) {
        navigate('/coach/onboarding');
        return;
      }
      setErr(e.response?.data?.message || 'Could not accept the invitation.');
    } finally { setBusy(false); }
  };

  const decline = async () => {
    if (!window.confirm(tr('Decline this invitation?'))) return;
    setBusy(true); setErr('');
    try {
      await api.post('/api/academy/my-invite/decline');
      setInvite(null);
      setMsg(tr('Invitation declined.'));
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not decline.');
    } finally { setBusy(false); }
  };

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-narrow acad-wrap">{children}</div>
    </section>
  );

  if (loading) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>);

  return frame(
    <div className="acad-join">
      <div className="acad-join-emoji" aria-hidden="true">🏛️</div>

      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

      {!invite ? (
        <>
          <h1 className="acad-join-title">{tr("No pending invitation")}</h1>
          <p className="acad-join-text">
            You don't have an academy invitation waiting. If you were expecting one,
            ask the academy to send it to your username.
          </p>
          <Link to="/coach/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back to coaching")}</Link>
        </>
      ) : (
        <>
          <h1 className="acad-join-title">{invite.academyName}</h1>
          <p className="acad-join-sub">{tr("has invited you to join as a coach.")}</p>
          {invite.blurb && <p className="acad-join-text">{invite.blurb}</p>}

          <p className="acad-join-note">
            The academy covers your subscription plan. Your own students, courses and
            data stay yours.
            {invite.needsOnboarding && (
              <> {tr("You'll set up your coach profile first — it only takes a moment.")}</>
            )}
          </p>

          <div className="acad-join-btns">
            <button type="button" className="acad-btn-main" onClick={accept} disabled={busy}>
              {busy ? tr('Working…') : invite.needsOnboarding ? tr('Accept & set up my profile') : tr('Accept invitation')}
            </button>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={decline} disabled={busy}>{tr("Decline")}</button>
          </div>
        </>
      )}
    </div>
  );
}
