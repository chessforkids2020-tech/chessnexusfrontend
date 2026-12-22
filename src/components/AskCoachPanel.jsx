// components/AskCoachPanel.jsx
//
// "Ask a coach to add you" — the student side of the coach-request flow.
//
// Shared by the dashboard's My Coach tab and the /my-coach empty state. It used
// to live inside MyCoachPortal, which made it unreachable for the people it is
// for: every link to /my-coach is gated behind ALREADY having a coach, so a
// student with none could never open the page that offered the form.
//
// SEARCH BY NAME (user decided 2026-12-23): typing the exact username, with
// the right upper/lower case, was too hard. The student types the coach's
// name; matching coaches show below as cards (photo if the coach has one,
// coach name, display name, country, coach code) so the right one is easy to
// recognise. Only coaches are searched, at most 8 results, no private data,
// and the coach still approves before anyone joins their roster.
import React, { useEffect, useRef, useState } from 'react';
import api from '../api';
import './AskCoachPanel.css';
import { t as tr } from '../i18n/LanguageContext';

export default function AskCoachPanel() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState('');   // the query `results` belong to
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);       // { ok: boolean, text: string }
  const [pending, setPending] = useState([]);
  const seq = useRef(0);

  const loadPending = async () => {
    try {
      const r = await api.get('/api/coach/my-pending-requests');
      setPending(r.data?.requests || []);
    } catch { /* a failed load just shows nothing */ }
  };
  useEffect(() => { loadPending(); }, []);

  // Search as the student types (debounced; stale replies ignored).
  const runSearch = async (q) => {
    const my = ++seq.current;
    setSearching(true);
    try {
      const r = await api.get('/api/coach/search', { params: { q } });
      if (my !== seq.current) return;
      setResults(r.data?.coaches || []);
      setSearched(q);
    } catch {
      if (my === seq.current) { setResults([]); setSearched(q); }
    } finally {
      if (my === seq.current) setSearching(false);
    }
  };
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { seq.current++; setResults([]); setSearched(''); setSearching(false); return; }
    const id = setTimeout(() => runSearch(q), 300);
    return () => clearTimeout(id);
  }, [query]);

  const send = async (coach) => {
    if (busyId) return;
    setBusyId(coach.id); setMsg(null);
    try {
      const r = await api.post('/api/coach/request-coach', { coachId: coach.id });
      setMsg({ ok: true, text: r.data?.message || tr('Request sent.') });
      setResults(rs => rs.map(c => (c.id === coach.id ? { ...c, status: 'pending_mine' } : c)));
      loadPending();
    } catch (e) {
      setMsg({ ok: false, text: e.response?.data?.message || tr('Could not send that request.') });
    } finally {
      setBusyId(null);
    }
  };

  const q = query.trim();
  return (
    <div className="acp">
      <div className="acp-head">
        <div className="acp-ic" aria-hidden="true">🎓</div>
        <div className="acp-head-txt">
          <h3 className="acp-title">{tr("Connect with your coach")}</h3>
          <p className="acp-sub">{tr("Type your coach's name and pick them from the list. We will send them a request to add you.")}</p>
        </div>
      </div>

      <label className="acp-label" htmlFor="acp-coach-search">{tr("Coach's name")}</label>
      <input
        id="acp-coach-search"
        className="acp-input acp-input-full"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setMsg(null); }}
        placeholder={tr("e.g. Ravi, or a coach code")}
        maxLength={50}
        autoComplete="off"
      />

      {q.length >= 2 && (
        <div className="acp-results" aria-live="polite">
          {searching && searched !== q && results.length === 0 && (
            <div className="acp-hint">{tr("Searching…")}</div>
          )}
          {!searching && searched === q && results.length === 0 && (
            <div className="acp-hint">{tr("No coach found. Check the spelling, or ask your coach for their invite link.")}</div>
          )}
          {results.map((c) => {
            const name = c.coachName || c.displayName || c.username;
            return (
              <div key={c.id} className="acp-coach">
                {c.photo
                  ? <img className="acp-coach-photo" src={c.photo} alt="" />
                  : <div className="acp-coach-photo is-empty" aria-hidden="true">{(name || '?').charAt(0).toUpperCase()}</div>}
                <div className="acp-coach-info">
                  <div className="acp-coach-name">
                    {name}
                    {c.verified && <span className="acp-coach-verified" title={tr("Verified by the Nexus team")}>✓</span>}
                  </div>
                  {c.displayName && c.displayName !== name && (
                    <div className="acp-coach-line">{c.displayName}</div>
                  )}
                  {(c.academy || c.country) && (
                    <div className="acp-coach-line">{[c.academy, c.country].filter(Boolean).join(' · ')}</div>
                  )}
                  {c.coachCode && (
                    <div className="acp-coach-line">{tr("Code {v0}", { v0: c.coachCode })}</div>
                  )}
                </div>
                {c.status === 'already' ? (
                  <span className="acp-chip">{tr("Your coach")}</span>
                ) : c.status === 'pending_mine' ? (
                  <span className="acp-chip">{tr("Pending")}</span>
                ) : c.status === 'pending_theirs' ? (
                  <span className="acp-chip">{tr("Invited you")}</span>
                ) : (
                  <button className="acp-btn acp-btn-sm" onClick={() => send(c)} disabled={!!busyId}>
                    {busyId === c.id ? tr('Sending…') : tr('Send request')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="acp-note">
        <span aria-hidden="true">🔒</span>
        <span>{tr("Your coach approves before you join their roster. Got an invite link instead? Just open it.")}</span>
      </div>

      {msg && (
        <div className={msg.ok ? 'acp-ok' : 'acp-err'}>
          {msg.ok ? '✓ ' : '⚠️ '}{msg.text}
        </div>
      )}

      {pending.length > 0 && (
        <div className="acp-pending">
          <div className="acp-pending-h">{tr("Waiting for a reply")}</div>
          {pending.map((p) => (
            <div key={p._id} className="acp-pending-row">
              <span>{p.coachId?.displayName || p.coachId?.username || tr('Coach')}</span>
              <span className="acp-chip">{tr("Pending")}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
