// pages/academy/AcademyCoaches.jsx — /academy/coaches
// The coach roster: join link to share, pending join-request approvals, and a
// per-coach table (students, joined, classes, plan) with roster drill-down.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import CoachChatFab from '../../components/coach/CoachChatFab';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';

const CURRENCY_SYMBOL = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', AED: 'د.إ', SGD: 'S$' };

// Fees a coach RECEIVED this calendar month, as two fixed compartments — INR
// and USD — so the column lines up down the table instead of shifting with
// whatever currencies each coach happens to use. Never summed: ₹ and $ cannot
// be added into one honest figure.
//
// Anything outside those two (a coach billing in EUR, say) still appears, on
// its own line — dropping real money to keep the layout tidy would be worse
// than an occasional third row.
const FEE_COLUMNS = ['INR', 'USD'];

function fmtFees(c) {
  const by = c.feesByCurrency || {};
  const others = Object.keys(by).filter(k => !FEE_COLUMNS.includes(k) && by[k] > 0);
  const nothing = FEE_COLUMNS.every(k => !by[k]) && others.length === 0;
  if (nothing) return <span className="acad-subtle">—</span>;

  return (
    <div className="acad-fee-cells" title={tr("{feesCount} approved payment{v1} this month", { feesCount: c.feesCount, v1: c.feesCount === 1 ? '' : 's' })}>
      {FEE_COLUMNS.map(code => (
        <div key={code} className="acad-fee-cell" data-empty={by[code] ? undefined : ''}>
          <span className="acad-fee-cell-cur">{code}</span>
          <span className="acad-fee-cell-amt">
            {by[code] ? `${CURRENCY_SYMBOL[code]}${by[code].toLocaleString()}` : '—'}
          </span>
        </div>
      ))}
      {others.map(code => (
        <div key={code} className="acad-fee-cell">
          <span className="acad-fee-cell-cur">{code}</span>
          <span className="acad-fee-cell-amt">
            {CURRENCY_SYMBOL[code] || ''}{by[code].toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function AcademyCoaches() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);

  const [openCoach, setOpenCoach] = useState(null);
  const [roster, setRoster] = useState(null);
  const [rosterLoading, setRosterLoading] = useState(false);

  // "Add coach" — invite an EXISTING account by username. Deliberately not open
  // to guests/strangers: we attach the invite to a real user, so there has to be
  // an account already.
  const [showInvite, setShowInvite] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteErr, setInviteErr] = useState('');
  const [invites, setInvites] = useState([]);

  const loadInvites = async () => {
    try {
      const r = await api.get('/api/academy/invites');
      setInvites(r.data?.invites || []);
    } catch { setInvites([]); }
  };

  const sendInvite = async () => {
    const u = inviteName.trim();
    if (!u) return;
    setInviteBusy(true); setInviteErr('');
    try {
      const r = await api.post('/api/academy/invite', { username: u });
      setMsg(r.data?.message || 'Invitation sent.');
      setInviteName(''); setShowInvite(false);
      loadInvites();
    } catch (e) {
      setInviteErr(e.response?.data?.message || 'Could not send the invitation.');
    } finally { setInviteBusy(false); }
  };

  const withdrawInvite = async (id, name) => {
    if (!window.confirm(tr("Withdraw the invitation to {name}?", { name: name }))) return;
    try { await api.delete(`/api/academy/invites/${id}`); loadInvites(); }
    catch (e) { setErr(e.response?.data?.message || tr('Could not withdraw the invitation.')); }
  };

  const load = async () => {
    setLoading(true); setErr('');
    try {
      const res = await api.get('/api/academy/overview'); // reuses overview (default period)
      setData(res.data);
      if (res.data?.isOwner) {
        api.get('/api/academy/requests').then(r => setRequests(r.data?.requests || [])).catch(() => setRequests([]));
        loadInvites();
      }
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load coaches.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const approveRequest = async (id, name) => {
    try { await api.post(`/api/academy/requests/${id}/approve`); setMsg(`${name} approved.`); load(); }
    catch (e) { setErr(e.response?.data?.message || tr('Could not approve.')); }
  };
  const messageCoach = async (coachId, name) => {
    try {
      await api.post(`/api/academy/chat/${coachId}/start`);
      setMsg(tr("💬 Chat with {name} opened — find it in your coach messages (💬 button).", { name: name }));
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not open chat.');
    }
  };
  const declineRequest = async (id) => {
    try { await api.post(`/api/academy/requests/${id}/decline`); setRequests(rs => rs.filter(r => r.id !== id)); }
    catch (e) { setErr(e.response?.data?.message || tr('Could not decline.')); }
  };
  const removeCoach = async (coachId, name) => {
    if (!window.confirm(tr("Remove {name} from the academy? Their own students and data stay with them.", { name: name }))) return;
    try {
      await api.delete(`/api/academy/members/${coachId}`);
      setMsg(`${name} removed.`);
      if (openCoach === coachId) { setOpenCoach(null); setRoster(null); }
      load();
    } catch (e) { setErr(e.response?.data?.message || tr('Could not remove the coach.')); }
  };
  const toggleRoster = async (coachId) => {
    if (openCoach === coachId) { setOpenCoach(null); setRoster(null); return; }
    setOpenCoach(coachId); setRoster(null); setRosterLoading(true);
    try { const res = await api.get(`/api/academy/coach/${coachId}/students`); setRoster(res.data?.students || []); }
    catch { setRoster([]); }
    finally { setRosterLoading(false); }
  };

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-wrap">{children}</div>
    </section>
  );

  if (loading && !data) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading coaches…")}</div>);
  if (err && !data) return frame(<div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>);
  if (!data) return null;

  const { academy, isOwner, coaches } = data;
  const joinLink = `${window.location.origin}/join-academy/${academy.academyCode}`;

  return frame(
    <>
      <header className="acad-top">
        <div className="acad-top-text">
          <h1 className="acad-h1"><span className="acad-h1-icon" aria-hidden="true">👨‍🏫</span>{plain(tr("👨‍🏫 Coaches"))}</h1>
          <p className="acad-sub">{academy.name} · <strong>{coaches.length}</strong> {tr("coach")}{coaches.length === 1 ? '' : 'es'}</p>
        </div>
        {isOwner && (
          <div className="acad-top-actions">
            <button type="button" className="acad-btn-main" onClick={() => { setShowInvite(true); setInviteErr(''); }}>
              {tr("+ Add coach")}
            </button>
          </div>
        )}
      </header>
      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

      {/* ── Invite a coach by username ── */}
      {/* Rendered on <body> so the site footer can't paint over the dialog. */}
      {showInvite && createPortal(
        <div className="acad-modal-bg ui-theme" onClick={() => setShowInvite(false)}>
          <div className="acad-modal" role="dialog" aria-modal="true" aria-labelledby="acad-invite-h" onClick={e => e.stopPropagation()}>
            <h3 id="acad-invite-h" className="acad-modal-h">{plain(tr("➕ Add a coach"))}</h3>
            <p className="acad-modal-text">
              {tr("Enter the coach's")} <b>{tr("Chess Nexus username")}</b>{tr(". They'll get an invitation")}{' '}
              in their notifications and join once they accept.
              <span className="acad-modal-note">
                {tr("They need an account already — ask them to sign up first if they don't have one.")}
              </span>
            </p>

            <div className="ui-field">
              <label className="ui-label" htmlFor="acad-invite-name">{tr("Coach username")}</label>
              <input
                id="acad-invite-name"
                className="ui-input"
                value={inviteName}
                onChange={e => setInviteName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !inviteBusy) sendInvite(); }}
                placeholder={tr("e.g. coachqueen")}
                autoFocus
              />
            </div>
            {inviteErr && <div className="ui-alert ui-alert-error" role="alert">⚠️ {inviteErr}</div>}

            <div className="acad-modal-btns">
              <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setShowInvite(false)} disabled={inviteBusy}>{tr("Cancel")}</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={sendInvite} disabled={inviteBusy || !inviteName.trim()}>
                {inviteBusy ? tr('Sending…') : tr('Send invitation')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {isOwner && (
        <>
          <div className="acad-joinlink">
            <div className="acad-joinlink-text">
              <div className="acad-joinlink-label">{tr("Share this link — coaches use it to join your academy")}</div>
              <div className="acad-joinlink-url">{joinLink}</div>
            </div>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-secondary acad-copy"
              data-copied={linkCopied ? '' : undefined}
              onClick={() => { navigator.clipboard?.writeText(joinLink).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000); }); }}
            >
              {linkCopied ? tr('✓ Copied') : tr('Copy link')}
            </button>
          </div>

          {invites.length > 0 && (
            <div className="acad-req" data-tone="accent">
              <h3 className="acad-req-h">✉️ <strong>{invites.length}</strong> {tr("invitation")}{invites.length === 1 ? '' : 's'} {tr("waiting to be accepted")}</h3>
              {invites.map(i => (
                <div key={i.id} className="acad-req-row">
                  <span className="acad-req-who">
                    <strong>{i.name}</strong>{i.username ? ` · @${i.username}` : ''}
                    {!i.isCoach && (
                      <span className="acad-req-note">
                        {tr("· will onboard as a coach when they accept")}
                      </span>
                    )}
                  </span>
                  <div className="acad-req-btns">
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost acad-danger" onClick={() => withdrawInvite(i.id, i.name)}>{tr("Withdraw")}</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {requests.length > 0 && (
            <div className="acad-req">
              <h3 className="acad-req-h">🔔 <strong>{requests.length}</strong> {tr("coach")}{requests.length === 1 ? '' : 'es'} {tr("requesting to join")}</h3>
              {requests.map(r => (
                <div key={r.id} className="acad-req-row">
                  <span className="acad-req-who"><strong>{r.name}</strong>{r.username ? ` · @${r.username}` : ''}{r.country ? ` · ${r.country}` : ''}</span>
                  <div className="acad-req-btns">
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-primary" onClick={() => approveRequest(r.id, r.name)}>{tr("Approve")}</button>
                    <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost acad-danger" onClick={() => declineRequest(r.id)}>{tr("Decline")}</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {coaches.length === 0 ? (
        <p className="acad-empty-inline">{tr("No coaches yet. Share your join link above.")}</p>
      ) : (
        <div className="acad-table-wrap">
          <table className="acad-table">
            <thead>
              <tr>
                <th>{tr("Coach")}</th><th>{tr("Role")}</th><th>{tr("Plan")}</th>
                <th>{tr("Students")}</th><th>{tr("Joined (period)")}</th>
                {/* Fees RECEIVED this calendar month (approved requests only) —
                    what the coach actually collected, not what was asked for. */}
                <th>{tr("Fees this month")}</th>
                {isOwner && <th><span className="acad-sr">{tr("Actions")}</span></th>}
              </tr>
            </thead>
            <tbody>
              {coaches.map(c => (
                <React.Fragment key={c.coachId}>
                  <tr>
                    <td>
                      <button type="button" className="acad-coach-name" aria-expanded={openCoach === c.coachId} onClick={() => toggleRoster(c.coachId)}>
                        <span className="acad-caret" aria-hidden="true">{openCoach === c.coachId ? '▾' : '▸'}</span>{c.name}
                      </button>
                    </td>
                    <td><span className="acad-pill acad-pill-cap" data-tone={c.role === 'head' ? 'accent' : undefined}>{c.role}</span></td>
                    <td className="acad-td-nowrap">{c.plan}{c.sponsored && <span className="acad-pill acad-pill-gap" data-tone="ok">sponsored</span>}</td>
                    <td><strong>{c.students}</strong></td>
                    <td>{c.joinedInPeriod}</td>
                    <td>{fmtFees(c)}</td>
                    {isOwner && (
                      <td>
                        <div className="acad-row-btns">
                          {/* Full drill-down: profile, calendars, roster, fees. */}
                          <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => navigate(`/academy/coaches/${c.coachId}`)}>
                            {tr("📊 View")}
                          </button>
                          {c.role !== 'head' && (
                            <>
                              <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary" onClick={() => messageCoach(c.coachId, c.name)}>{tr("💬 Message")}</button>
                              <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost acad-danger" onClick={() => removeCoach(c.coachId, c.name)}>{tr("Remove")}</button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                  {openCoach === c.coachId && (
                    <tr>
                      <td colSpan={isOwner ? 7 : 6} className="acad-roster-cell">
                        {rosterLoading ? <span className="acad-muted">{tr("Loading students…")}</span>
                          : !roster?.length ? <span className="acad-muted">{tr("No students yet.")}</span>
                          : (
                            <div className="acad-roster">
                              <div className="acad-roster-title">{c.name}{tr("'s students (")}{roster.length})</div>
                              {roster.map(s => (
                                <div key={s.id} className="acad-roster-row">
                                  <span><span className="acad-strong">{s.name}</span>{s.username ? ` · @${s.username}` : ''}{s.country ? ` · ${s.country}` : ''}</span>
                                  <span className="acad-roster-when">{tr("joined")} {new Date(s.joinedAt).toLocaleDateString()}</span>
                                </div>
                              ))}
                            </div>
                          )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CoachChatFab />
    </>
  );
}
