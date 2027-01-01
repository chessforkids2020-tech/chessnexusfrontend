// pages/JoinCoachPage.jsx
//
// /join/:code — a student opens the invite link their coach sent them.
//
// This is the ONLY discoverable way into the coach-request flow, by design.
// There is no directory and no search: the platform teaches children, so a
// student should never be able to browse strangers who coach. The link is the
// permission — the coach chose to send it — and the coach still approves the
// request before the student joins their roster.
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../api';
import { useAuth } from '../contexts/AuthContext';
import '../css/join-coach.css';
import { t as tr } from '../i18n/LanguageContext';

export default function JoinCoachPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [state, setState] = useState({ loading: true, coach: null, status: 'none', error: '' });
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (authLoading) return;
    // Not logged in: remember the code, then send them to log in.
    //
    // NOT ?redirect= — that parameter is cross-app SSO with a host allowlist
    // (see LoginPage), so an internal path is rejected and login always lands on
    // /dashboard. Stash the code instead and pick it up on return, which also
    // survives the student signing UP rather than in.
    if (!user) {
      try { sessionStorage.setItem('pendingCoachInvite', String(code)); } catch { /* private mode */ }
      navigate('/login', { replace: true, state: { message: tr('Log in to join your coach.') } });
      return;
    }
    let alive = true;
    api.get(`/api/coach/by-code/${encodeURIComponent(code)}`)
      .then(r => { if (alive) setState({ loading: false, coach: r.data.coach, status: r.data.status, error: '' }); })
      .catch(e => {
        if (alive) setState({
          loading: false, coach: null, status: 'none',
          error: e.response?.data?.message || 'That invite link is not valid.',
        });
      });
    return () => { alive = false; };
  }, [code, user, authLoading, navigate]);

  const send = async () => {
    if (sending) return;
    setSending(true); setErr('');
    try {
      await api.post('/api/coach/request-coach', { coachCode: code, note });
      setSent(true);
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not send that request.');
    } finally {
      setSending(false);
    }
  };

  // One centred card for every state. One inner child per .ui-card: the
  // Tactical skin paints every direct child of a card.
  const shell = (children) => (
    <div className="ui-theme ui-page jc-page">
      <div className="ui-container ui-container-narrow">
        <div className="ui-card jc-card">
          <div className="jc-card-in">{children}</div>
        </div>
      </div>
    </div>
  );

  if (authLoading || state.loading) {
    return shell(<div className="jc-loading" role="status" aria-label={tr("Loading…")}><span className="ui-spinner" /></div>);
  }

  if (state.error) {
    return shell(
      <div className="jc-state">
        <div className="jc-icon" aria-hidden="true">🔗</div>
        <h1 className="ui-section-title jc-title">{tr("Invite link not valid")}</h1>
        <p className="ui-text-small jc-sub">{state.error}</p>
        <p className="ui-text-small jc-sub">{tr("Ask your coach to send you their link again.")}</p>
        <Link to="/dashboard" className="ui-btn ui-btn-ghost">{tr("← Back to dashboard")}</Link>
      </div>
    );
  }

  const c = state.coach;
  const name = c.displayName || c.username;
  const first = name.split(' ')[0];
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  // Where the request is: drives the 3-step tracker under the coach.
  const isSent = sent || state.status === 'pending_mine';
  const step = state.status === 'already' ? 3 : isSent ? 2 : 1;
  const STEPS = [tr('Send a request'), tr('Coach reviews it'), tr('You join the class')];

  return shell(
    <>
      {/* Coach */}
      <header className="jc-coach">
        <div className="jc-photo-wrap">
          <div className="jc-photo">
            {/* Uploaded photos are stored as relative API paths; resolve them
                against the API base or they 404 on the live site. */}
            {c.photo ? <img src={resolveApiAssetUrl(c.photo)} alt="" /> : <span>{initials}</span>}
          </div>
          {c.verified && <span className="jc-tick" aria-hidden="true">✓</span>}
        </div>
        <p className="ui-eyebrow">{tr("Join a coach")}</p>
        <h1 className="ui-page-title jc-name">{name}</h1>
        {c.academy && <p className="jc-academy">🏫 {c.academy}</p>}
        {c.verified && <span className="ui-badge ui-badge-success">{tr("🎓 Verified by the Nexus team")}</span>}
      </header>

      <ol className="jc-steps" aria-label={tr("How joining works")}>
        {STEPS.map((label, i) => (
          <li key={label} className={i + 1 < step ? 'jc-step is-done' : i + 1 === step ? 'jc-step is-now' : 'jc-step'}>
            <span className="jc-step-n">{i + 1 < step ? '✓' : i + 1}</span>
            <span className="jc-step-l">{label}</span>
          </li>
        ))}
      </ol>

      {isSent ? (
        <div className="jc-state">
          <div className="ui-alert ui-alert-success jc-alert">{tr("✓ Request sent")}</div>
          <p className="ui-text-small jc-sub">
            {name} {tr("will see your request and decide whether to add you. You will")}
            {' '}get a notification either way.
          </p>
          <Link to="/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back to dashboard")}</Link>
        </div>
      ) : state.status === 'already' ? (
        <div className="jc-state">
          <div className="ui-alert ui-alert-success jc-alert">✓ {name} {tr("is already your coach")}</div>
          <Link to="/my-coach" className="ui-btn ui-btn-primary ui-btn-block">{tr("Open My Coach")}</Link>
        </div>
      ) : state.status === 'pending_theirs' ? (
        <div className="jc-state">
          <div className="ui-alert ui-alert-info jc-alert">
            {name} {tr("has already invited you — accept it from your notifications.")}
          </div>
          <Link to="/coach-requests" className="ui-btn ui-btn-primary ui-btn-block">{tr("View the invitation")}</Link>
        </div>
      ) : (
        <div className="jc-form">
          <p className="ui-text-small jc-sub">
            {tr("Ask")} {name} {tr("to add you as their student. They will need to accept")}
            {' '}before you appear on their roster.
          </p>
          {/* Guests cannot ask to join. Saying so up front beats a button
              that fails with a 403 after they have typed a message. */}
          {user?.role === 'guest' ? (
            <>
              <div className="ui-alert ui-alert-warning jc-alert">
                You are playing as a guest. Create a free account to ask a coach
                to take you on.
              </div>
              <Link to="/signup-request" className="ui-btn ui-btn-primary ui-btn-block">{tr("Create a free account")}</Link>
            </>
          ) : (
            <>
              <div className="ui-field">
                <label className="ui-label" htmlFor="jc-note">
                  {tr("Tell")} {first} {tr("a little about yourself")}
                </label>
                <textarea
                  id="jc-note"
                  className="ui-textarea jc-note"
                  rows={4}
                  maxLength={600}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={tr("Your age, your rating if you have one, and what you would like help with. Coaches read this before deciding.")}
                />
                <div className="jc-note-foot">
                  {/* Why the button is disabled, until there is a message. */}
                  <span className="ui-hint">
                    {!note.trim() ? 'Write a short message first — coaches rarely accept a request with nothing in it.' : ''}
                  </span>
                  <span className={note.length > 560 ? 'jc-count is-near' : 'jc-count'}>{note.length}/600</span>
                </div>
              </div>
              {err && <div className="ui-alert ui-alert-error jc-alert">⚠️ {err}</div>}
              <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" onClick={send} disabled={sending || !note.trim()}>
                {sending ? tr('Sending…') : tr("Ask {name} to add me", { name: name })}
              </button>
              <Link to="/dashboard" className="ui-btn ui-btn-ghost jc-later">{tr("Not now")}</Link>
            </>
          )}
        </div>
      )}
    </>
  );
}
