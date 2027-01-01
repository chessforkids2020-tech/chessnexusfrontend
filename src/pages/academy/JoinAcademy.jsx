// pages/academy/JoinAcademy.jsx — /join-academy/:code
// A coach lands here from an academy's shared join link. Shows the academy and a
// "Request to join" button; the academy head approves before they're added.
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../../api';
import '../../css/academy.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function JoinAcademy() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get(`/api/academy/by-code/${code}`)
      .then(r => { if (alive) setInfo(r.data); })
      .catch(e => { if (alive) setErr(e.response?.data?.message || tr('This academy link is not valid.')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [code]);

  const requestJoin = async () => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await api.post('/api/academy/join', { code });
      setMsg(r.data?.message || 'Request sent.');
      setInfo(prev => prev ? { ...prev, myStatus: 'requested' } : prev);
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not send your join request.');
    } finally {
      setBusy(false);
    }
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
      {err && !info ? (
        <>
          <h1 className="acad-join-title">{tr("Academy link")}</h1>
          <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>
          <Link to="/coach/dashboard" className="ui-btn ui-btn-secondary">{tr("← Back")}</Link>
        </>
      ) : info ? (
        <>
          <h1 className="acad-join-title">{info.academy.name}</h1>
          <p className="acad-join-sub">{tr("You've been invited to join this academy as a coach.")}</p>

          {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
          {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

          {info.isOwnerOfThis ? (
            <>
              <p className="acad-join-text">{tr("This is your own academy.")}</p>
              <button type="button" className="acad-btn-main" onClick={() => navigate('/academy/dashboard')}>{tr("Go to dashboard")}</button>
            </>
          ) : info.myStatus === 'active' ? (
            <>
              <p className="acad-join-text">{tr("You're already a member of this academy.")}</p>
              {/* A member has no management area — only the activities page. */}
              <button type="button" className="acad-btn-main" onClick={() => navigate('/coach/activities?tab=academy')}>{tr("Academy activities")}</button>
            </>
          ) : info.myStatus === 'requested' ? (
            <p className="acad-join-text">{tr("✓ Your request is pending. The academy head will approve you shortly.")}</p>
          ) : info.myStatus === 'in_other' ? (
            <p className="acad-join-text">{tr("You already belong to another academy, so you can't join this one.")}</p>
          ) : (
            <>
              <p className="acad-join-note">
                When you join, the academy may cover your subscription plan. Your own students and
                data stay yours. The academy head approves your request before you're added.
              </p>
              <button type="button" className="acad-btn-main" onClick={requestJoin} disabled={busy}>
                {busy ? tr('Sending…') : tr('Request to join')}
              </button>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
