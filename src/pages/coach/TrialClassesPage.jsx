// pages/coach/TrialClassesPage.jsx
//
// TRIAL CLASSES — one-time links for teaching someone who is NOT a student yet.
//
// The gap this fills: a coach could only teach people already on their roster,
// so the one lesson that WINS a student was impossible to give without first
// enrolling a stranger. Here the coach makes a link, sends it on WhatsApp, and
// the parent joins with no account at all.
//
// The link is spent when someone ACTUALLY ARRIVES, not when the coach opens the
// room — so starting early, or a parent who never turns up, costs nothing.
//
// Styling deliberately mirrors MyMeetingsPage (same stylesheet, same line
// icons): this is the same product doing a neighbouring job, and it should not
// look like a different one. Classes: `ctr-` in css/coach-classroom.css.
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/coach-classroom.css';

const DURATIONS = [10, 20, 30, 40, 60, 120];

const Ic = ({ d, size = 18, sw = 1.7 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="ccl-ic" aria-hidden="true">
    <path d={d} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconPlus  = (p) => <Ic {...p} d="M12 5v14M5 12h14" sw={2} />;
const IconCopy  = (p) => <Ic {...p} d="M9 9h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />;
const IconCheck = (p) => <Ic {...p} d="M5 12.5 10 17.5 19 7" sw={2} />;
const IconTrash = (p) => <Ic {...p} d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M10 11v6M14 11v6" />;
const IconClock = (p) => <Ic {...p} d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />;

// The link points at the APP origin (the /trial/:code page lives in the client,
// not on the API host) — correct in dev and prod without configuration.
const buildTrialLink = (code) => `${window.location.origin}/trial/${code}`;

// `tone` picks the pill colour in css/coach-classroom.css.
const STATE_META = {
  unused:   { label: tr('Ready to send'),  tone: 'ok',    hint: tr('Not used yet — share it whenever you like.') },
  consumed: { label: tr('In use'),         tone: 'warn',  hint: tr('Someone has joined with this link. No one new can use it.') },
  closed:   { label: tr('Closed'),         tone: 'muted', hint: tr('Finished. This link no longer works.') },
};

// `embedded` = rendered as a TAB inside the Classroom page (the normal case).
// The standalone route is kept so a direct link still works, and then the panel
// prints its own title.
export default function TrialClassesPage({ embedded = false }) {
  const nav = useNavigate();
  // The "?" explainer. Collapsed by default: a coach who already knows what a
  // trial is should not have to scroll past the pitch every visit.
  const [showHelp, setShowHelp] = useState(false);
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('');
  const [duration, setDuration] = useState(30);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get('/api/trial-class/links');
      setLinks(Array.isArray(r.data?.links) ? r.data.links : []);
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load your trial links.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setCreating(true); setErr(''); setMsg('');
    try {
      const r = await api.post('/api/trial-class/links', {
        label: label.trim(),
        durationMinutes: duration,
      });
      setLinks(prev => [r.data.link, ...prev]);
      setLabel('');
      setMsg(tr('Trial link created — copy it and send it to the parent.'));
    } catch (e) {
      // PROTECTION_REQUIRED carries a friendly message; the pay card sits above.
      setErr(e.response?.data?.message || 'Could not create the trial link.');
    } finally {
      setCreating(false);
    }
  };

  // Open the room. Reuses the normal meeting-start endpoint — a trial IS a live
  // class, and that route already reserves the coach's daily slot and enforces
  // the plan's duration, which a trial must obey like any other class.
  const start = async (row) => {
    setErr('');
    try {
      const r = await api.post(`/api/coach-live/meetings/${row.id}/start`);
      const sid = r.data?.session?.id || r.data?.sessionId;
      if (sid) nav(`/coach/live/session/${sid}`);
      else setErr(tr('Could not open the classroom.'));
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not start the trial class.');
    }
  };

  const copy = async (row) => {
    // ALWAYS build from the browser's own origin — never from the server's
    // `joinUrl`. The /trial/:code page is a React route served by the FRONTEND,
    // but the API builds its link from its own host, so in dev that produced
    // localhost:5000 (the API) and the parent got "Cannot GET /trial/…".
    // Same reasoning as buildJoinLink() in MyMeetingsPage.
    const url = buildTrialLink(row.joinCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(row.id);
      setTimeout(() => setCopied(c => (c === row.id ? '' : c)), 1800);
    } catch {
      // Clipboard can be blocked (insecure origin, permissions). Show the link
      // so the coach can copy it by hand rather than losing the action.
      window.prompt('Copy this trial link:', url);
    }
  };

  const cancel = async (row) => {
    if (!window.confirm(tr('Cancel this trial link? Anyone holding it will no longer be able to join.'))) return;
    try {
      await api.post(`/api/trial-class/links/${row.id}/cancel`);
      setLinks(prev => prev.filter(l => l.id !== row.id));
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not cancel that link.');
    }
  };

  const panel = (
    <div className="ctr">
      <div className="ctr-head">
        {!embedded && (
          <h1 className="ccl-h1">
            <span className="ccl-h1-icon" aria-hidden="true">🎟️</span>
            {tr("Trial classes")}
          </h1>
        )}
        {embedded && <div className="ctr-title">{tr("Trial classroom")}</div>}
        {/* The "?" — everything a coach needs to know about trials, on demand. */}
        <button
          type="button"
          className="ctr-help-btn"
          onClick={() => setShowHelp(v => !v)}
          aria-expanded={showHelp}
          aria-label={tr("What is a trial class?")}
          title={tr("What is a trial class?")}
        >?</button>
      </div>

      {showHelp && (
        <div className="ctr-help">
          <p className="ctr-help-lead">
            {tr("Teach someone who is")} <strong className="ccl-strong">{tr("not your student yet")}</strong>{tr(". Create a link, send it on")}{' '}
            {tr("WhatsApp, and they join with")} <strong className="ccl-strong">{tr("no account and no signup")}</strong> {tr("— they just type")}{' '}
            their name and knock. You let them in exactly like a normal class.
          </p>
          <div className="ctr-help-list">
            <div>🎟️ <strong className="ccl-strong">{tr("One link, one trial.")}</strong> {tr("It is used up when someone actually joins — if nobody turns up, the link still works next time.")}</div>
            <div>📋 <strong className="ccl-strong">{tr("No attendance is recorded.")}</strong> {tr("They are not on your roster, so nothing touches your register or your reports.")}</div>
            <div>⏱️ <strong className="ccl-strong">{tr("The clock starts when they arrive")}</strong>{tr(", not when you open the room — so you can set up early.")}</div>
          </div>
        </div>
      )}

      {/* ── Create ── */}
      <div className="ccl-card">
        <h3 className="ccl-h2"><span className="ccl-h-icon"><IconPlus size={16} /></span>{tr("New trial link")}</h3>

        <div className="ccl-create-row">
          <div className="ui-field ccl-grow">
            <label className="ui-label" htmlFor="ctr-label">Who is it for? (only you see this)</label>
            <input
              id="ctr-label"
              className="ui-input"
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder={tr("e.g. Aarav — trial Tuesday")}
              maxLength={80}
            />
          </div>

          <div className="ui-field ccl-dur">
            <label className="ui-label" htmlFor="ctr-dur">{tr("Length")}</label>
            <select id="ctr-dur" className="ui-select" value={duration} onChange={e => setDuration(Number(e.target.value))}>
              {DURATIONS.map(d => <option key={d} value={d}>{d} min</option>)}
            </select>
          </div>

          <button type="button" className="ccl-btn-main" onClick={create} disabled={creating}>
            <IconPlus size={16} /> {creating ? tr('Creating…') : tr('Create link')}
          </button>
        </div>

        <p className="ccl-hint">
          {tr("A trial uses one of your daily live classes, the same as any other class.")}
        </p>
      </div>

      {msg && <div className="ui-alert ui-alert-success">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error">{err}</div>}

      {/* ── The links ── */}
      {loading ? (
        <div className="ccl-skeletons">{[0, 1].map(i => <div key={i} className="ccl-skeleton" />)}</div>
      ) : links.length === 0 ? (
        <div className="ccl-card">
          <div className="ui-empty ccl-empty">
            <div className="ui-empty-icon" aria-hidden="true">🎟️</div>
            <div className="ui-empty-title">{tr("No trial links yet.")}</div>
            <p className="ccl-hint">{tr("Create one above and send it to a parent who wants to try a class.")}</p>
          </div>
        </div>
      ) : (
        <div className="ccl-list">
          {links.map(row => {
            const meta = STATE_META[row.trialState] || STATE_META.unused;
            return (
              <div key={row.id} className="ccl-meeting" data-state={row.trialState}>
                <div className="ctr-row-head">
                  <strong className="ccl-meeting-name ctr-name">
                    {row.label || tr('Trial class')}
                  </strong>
                  <span className="ctr-state" data-tone={meta.tone}>
                    {meta.label}
                  </span>
                </div>

                <div className="ccl-meeting-meta">
                  <span className="ccl-pill"><IconClock size={13} /> {row.durationMinutes} {tr("min")}</span>
                  {row.guestName && <span className="ccl-pill">👤 {row.guestName}</span>}
                </div>

                <div className="ccl-hint">{meta.hint}</div>

                {row.trialState !== 'closed' && (
                  <div className="ctr-actions">
                    <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => start(row)}>
                      {tr("▶ Start class")}
                    </button>

                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ccl-copy" data-copied={copied === row.id ? '1' : undefined} onClick={() => copy(row)}>
                      {copied === row.id ? <><IconCheck size={14} /> {tr("Copied")}</> : <><IconCopy size={14} /> {tr("Copy link")}</>}
                    </button>

                    {/* Cancel is offered only on an UNUSED link. A trial already in
                        progress is closed by the end-of-class prompt instead, so a
                        coach cannot kill a room mid-lesson by mistake. */}
                    {row.trialState === 'unused' && (
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ccl-danger" onClick={() => cancel(row)}>
                        <IconTrash size={14} /> {tr("Cancel")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // Inside the Classroom page's tab: just the panel. On its own route: a page frame.
  if (embedded) return panel;
  return (
    <section className="ui-theme ui-page ccl">
      <div className="ui-container ui-container-medium ccl-wrap">{panel}</div>
    </section>
  );
}
