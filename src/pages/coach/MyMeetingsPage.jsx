// pages/coach/MyMeetingsPage.jsx
// Host-only (verified coaches + admin). Create/manage REUSABLE live-classroom
// meetings — each has a fixed duration and a stable shareable link that can be
// reused any day / pasted into a class-schedule slot. "Start" opens the classroom.
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import TrialClassesPanel from './TrialClassesPage';
import ProtectionFeeCard from '../../components/ProtectionFeeCard';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/coach-classroom.css';

// Meeting lengths a coach may pick. 0 = UNLIMITED (runs until the coach ends
// it) and is offered only on plans with unlimited classes a day — matching the
// server's rule in helpers/liveClassLimits.js.
const UNLIMITED = 0;
const DURATIONS = [10, 20, 30, 40, 60, 120];

// ── Crisp line icons (replace the emoji — the main "modern SaaS" upgrade) ──────
const Ic = ({ d, size = 18, sw = 1.7 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="ccl-ic" aria-hidden="true">
    <path d={d} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconVideo   = (p) => <Ic {...p} d="M4 6.5h10a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5ZM15.5 10.5 21 7.5v9l-5.5-3Z" />;
const IconPlus    = (p) => <Ic {...p} d="M12 5v14M5 12h14" sw={2} />;
const IconClock   = (p) => <Ic {...p} d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />;
const IconUsers   = (p) => <Ic {...p} d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M9.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 19v-1.4a3.2 3.2 0 0 0-2.4-3.1M16 5.2a3.2 3.2 0 0 1 0 6" />;
const IconPlay    = (p) => <Ic {...p} d="M7 5.5v13l11-6.5-11-6.5Z" sw={1.5} />;
const IconLink    = (p) => <Ic {...p} d="M9.5 14.5 14.5 9.5M10 6.5l1.2-1.2a3.5 3.5 0 0 1 5 5L15 11.5M14 17.5l-1.2 1.2a3.5 3.5 0 0 1-5-5L9 12.5" />;
const IconCopy    = (p) => <Ic {...p} d="M9 9h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />;
const IconCheck   = (p) => <Ic {...p} d="M5 12.5 10 17.5 19 7" sw={2} />;
const IconTrash   = (p) => <Ic {...p} d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M10 11v6M14 11v6" />;
const IconLock    = (p) => <Ic {...p} d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" />;

// Build the shareable link on the FRONTEND origin (the /join/:code page lives in
// the app, not the API server). This is always correct in dev and prod.
export function buildJoinLink(joinCode) {
  return `${window.location.origin}/join/${joinCode}`;
}

export default function MyMeetingsPage() {
  const nav = useNavigate();
  const { canHostLiveClassroom: authCanHost, isAdmin } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(30);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');
  // Host eligibility state: 'yes' (verified) | 'pending' (coach awaiting review) |
  // 'no' (not a coach) | null (not loaded yet).
  const [hostState, setHostState] = useState(null);
  // The coach's live-class plan limits (meetings/day, max minutes, room size).
  const [limits, setLimits] = useState(null); // { durationMin, meetingsPerDay(-1=∞), maxStudents, usedToday, limitToday }
  // Which kind of classroom the coach is looking at. 'meeting' = the reusable
  // classrooms they already had; 'trial' = one-time links for people who are
  // not students yet. Tabs rather than a second sidebar entry: both are the
  // same room doing the same job, so they belong on the same page.
  const [tab, setTab] = useState('meeting');
  // Bumped when a start is refused for the one-time protection fee, so the card
  // re-reads its status and the coach is scrolled to it.
  const [protKey, setProtKey] = useState(0);
  // The "?" explainer beside the Trial tab. Collapsed by default — a coach who
  // already knows what a trial is should not have to scroll past the pitch.

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The meetings call 403s for an unverified coach — catch it here so it does
      // NOT short-circuit the status call. Otherwise hostState never resolves to
      // 'pending' and the coach sees a raw error instead of the friendly wait screen.
      const [r, st] = await Promise.all([
        api.get('/api/coach-live/meetings').catch(() => null),
        api.get('/api/coach/status').catch(() => null),
      ]);
      setMeetings(Array.isArray(r?.data) ? r.data : []);
      if (st?.data) {
        setHostState(st.data.liveClassroomHostState || (st.data.canHostLiveClassroom ? 'yes' : 'no'));
      }
      const lc = st?.data?.liveClass;
      if (lc) {
        setLimits(lc);
        // Clamp the default duration selection to what the plan allows.
        setDuration(d => (d === UNLIMITED ? d : Math.min(d, lc.durationMin || 30)));
      }
    } catch (e) {
      // Fallback only — the 'pending' screen above is the primary path for unverified
      // coaches. Keep the wording friendly (not "not enabled", which sounds fixable).
      if (e.response?.status === 403) setMsg(tr('Please wait for the Nexus team to verify you. Once verified, you can start your live classroom.'));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Durations the plan allows (≤ the plan's max). Falls back to all if unknown.
  const allowedDurations = DURATIONS.filter(d => !limits || d <= (limits.durationMin || 60));
  // No-time-limit classes are a paid-plan feature (liveClass.unlimitedLength),
  // exactly what the server checks. NOT "unlimited classes a day": Free has
  // that too since 2026-11-24, but every free class stays capped at 40 min.
  const canPickUnlimited = limits?.unlimitedLength === true;

  const create = async () => {
    setCreating(true); setMsg('');
    try {
      await api.post('/api/coach-live/meetings', { title: title.trim(), durationMinutes: duration });
      setTitle('');
      await load();
    } catch (e) { setMsg(e.response?.data?.message || tr('Could not create meeting.')); }
    finally { setCreating(false); }
  };

  const remove = async (id) => {
    if (!window.confirm(tr('Deactivate this meeting? Its link will stop working.'))) return;
    try { await api.delete(`/api/coach-live/meetings/${id}`); setMeetings(m => m.filter(x => x.id !== id)); }
    catch { alert(tr('Failed to deactivate')); }
  };

  const start = async (id) => {
    try {
      const r = await api.post(`/api/coach-live/meetings/${id}/start`);
      const sid = r.data?.session?.id;
      nav(`/coach/live/session/${sid}`);
    } catch (e) {
      if (e.response?.data?.code === 'PROTECTION_REQUIRED') {
        setProtKey(k => k + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      alert(e.response?.data?.message || tr('Could not start the class.'));
    }
  };

  const copy = async (link, id) => {
    try { await navigator.clipboard.writeText(link); setCopied(id); setTimeout(() => setCopied(''), 1500); }
    catch { /* clipboard blocked */ }
  };

  const privileged = isAdmin || authCanHost;

  // A coach who isn't verified yet → friendly "pending review" screen. Only show
  // once we've confirmed the state (never during load), and never to admins.
  if (!privileged && hostState === 'pending') {
    return (
      <section className="ui-theme ui-page ccl">
        <div className="ui-container ui-container-medium ccl-wrap">
          <div className="ccl-pending" data-tour="live-pending">
            <div className="ccl-pending-icon"><IconVideo size={30} /></div>
            <h1 className="ccl-pending-title">{tr("Verification in progress")}</h1>
            <p className="ccl-pending-text">
              {tr("Please")} <b className="ccl-strong">{tr("wait for the Nexus team to verify you")}</b>.
              Once verified, you can start your live classroom.
            </p>
            <p className="ccl-pending-small">{tr("Thanks for your patience! 🙏")}</p>
            <div className="ccl-pending-hint">
              {tr("💡 Meanwhile, you can set up your courses, assignments, batches and schedule — everything’s ready for your first class.")}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Confirmed not a coach at all → generic message.
  if (!privileged && hostState === 'no') {
    return (
      <section className="ui-theme ui-page ccl">
        <div className="ui-container ui-container-medium ccl-wrap">
          <div className="ccl-card">
            <div className="ui-empty ccl-empty">
              <div className="ui-empty-icon" aria-hidden="true">🎥</div>
              <div className="ui-empty-title">{tr("This area is only available to coaches.")}</div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const unlimited = limits?.limitToday === -1;
  const atDailyLimit = !unlimited && limits && (limits.usedToday ?? 0) >= limits.limitToday;
  // Header line: "Unlimited classrooms · Unlimited duration · Unlimited students
  // per meeting" — or the plan's real caps when it has them.
  const planLine = limits ? [
    unlimited ? tr('Unlimited classrooms') : limits.limitToday === 1 ? tr('1 class a day') : tr('{n} classes a day', { n: limits.limitToday }),
    canPickUnlimited ? tr('Unlimited duration') : tr('Up to {n} min per class', { n: limits.durationMin }),
    limits.maxStudents === -1 ? tr('Unlimited students per meeting') : tr('Up to {n} students per meeting', { n: limits.maxStudents }),
  ].join(' · ') : '';

  return (
    <section className="ui-theme ui-page ccl">
      <div className="ui-container ui-container-medium ccl-wrap">
        <header className="ccl-top">
          <h1 className="ccl-h1">
            <span className="ccl-h1-icon" aria-hidden="true">🎥</span>
            {tr("🎥 Live Classroom").replace(/^🎥\s*/u, '')}
          </h1>
          {/* The plan in one line, instead of a separate number bar. */}
          <p className="ccl-sub">
            {limits ? planLine : tr("Your live classrooms.")}
          </p>
        </header>

        {/* One-time protection fee — required before starting any live class. */}
        <ProtectionFeeCard key={protKey} className="pfc-flush" />

        {/* ── TABS ── Classroom meeting vs Trial classroom. Deliberately NOT a
            second sidebar item: a trial is the same live room with the roster
            check removed, and splitting them in the nav implied two products. */}
        <div className="ui-tablist ccl-tabs" role="tablist" aria-label={tr("Live Classroom")}>
          <button type="button" role="tab" aria-selected={tab === 'meeting'} className="ui-tabitem"
            onClick={() => setTab('meeting')}>
            {tr("Classroom meeting")}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'trial'} className="ui-tabitem"
            onClick={() => setTab('trial')}>
            {tr("Trial classroom")}
          </button>
        </div>

        {tab === 'meeting' && (<>
          {/* Shown only when it stops being a statistic and becomes a blocker. */}
          {limits && !unlimited && atDailyLimit && (
            <div className="ccl-limit">
              <span className="ccl-limit-text">
                <IconLock size={16} /> {tr("You’ve used today’s live class (")}{limits.usedToday}/{limits.limitToday}{tr("). Resets at midnight IST.")}
              </span>
              <a className="ui-link ccl-limit-link" href="/coach/subscription">{tr("Get more →")}</a>
            </div>
          )}

          {/* ── Create ── */}
          <div className="ccl-card" data-tour="live-create">
            <h3 className="ccl-h2"><span className="ccl-h-icon"><IconPlus size={16} /></span>{tr("➕ New meeting").replace(/^➕\s*/u, '')}</h3>
            <div className="ccl-create-row">
              <div className="ui-field ccl-grow">
                <label className="ui-label" htmlFor="ccl-title">{tr("Title")}</label>
                <input id="ccl-title" className="ui-input" value={title} maxLength={100} placeholder={tr("e.g. Beginner Batch — Tuesday")}
                  onChange={e => setTitle(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !creating) create(); }} />
              </div>
              <div className="ui-field ccl-dur">
                <label className="ui-label" htmlFor="ccl-dur">{tr("Duration")}</label>
                <select id="ccl-dur" className="ui-select" value={duration} onChange={e => setDuration(Number(e.target.value))}>
                  {allowedDurations.map(d => <option key={d} value={d}>{d} min</option>)}
                  {canPickUnlimited && <option value={UNLIMITED}>{tr("Unlimited")}</option>}
                </select>
              </div>
              <button type="button" className="ccl-btn-main" disabled={creating} onClick={create}>
                <IconPlus size={16} />{creating ? tr('Creating…') : tr('Create meeting')}
              </button>
            </div>
            {limits && !canPickUnlimited && (
              <p className="ccl-hint">
                💡 {tr("Longer classes (up to 120 minutes, or no time limit) and unlimited students in the room come with the")}{' '}
                <a className="ui-link" href="/coach/subscription">{tr("Pro and Coach")}</a> {tr("plans.")}
              </p>
            )}
            {msg && <div className="ui-alert ui-alert-error">{msg}</div>}
          </div>

          {/* ── List ── */}
          <div className="ccl-card">
            <h3 className="ccl-h2">
              <span className="ccl-h-icon"><IconVideo size={16} /></span>
              {tr("Your meetings")}
              {meetings.length > 0 && <span className="ccl-count">{meetings.length}</span>}
            </h3>

            {loading ? (
              <div className="ccl-skeletons">{[0, 1].map(i => <div key={i} className="ccl-skeleton" />)}</div>
            ) : meetings.length === 0 ? (
              <div className="ui-empty ccl-empty">
                <div className="ui-empty-icon" aria-hidden="true">🎥</div>
                <div className="ui-empty-title">{tr("Create one above — you’ll get a link to share with your batch.")}</div>
              </div>
            ) : (
              <div className="ccl-list">
                {meetings.map(m => (
                  <div key={m.id} className="ccl-meeting">
                    <div className="ccl-meeting-top">
                      <div className="ccl-meeting-lead">
                        <div className="ccl-meeting-avatar"><IconVideo size={18} /></div>
                        <div className="ccl-meeting-info">
                          <div className="ccl-meeting-name">{m.title || 'Untitled meeting'}</div>
                          <div className="ccl-meeting-meta">
                            <span className="ccl-pill"><IconClock size={13} />{m.durationMinutes > 0 ? tr("{durationMinutes} min", { durationMinutes: m.durationMinutes }) : 'Unlimited'}</span>
                            {limits && (
                              <span className="ccl-pill"><IconUsers size={13} />
                                {limits.maxStudents === -1 ? 'Unlimited students' : tr("up to {maxStudents} students (+ coach)", { maxStudents: limits.maxStudents })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="ccl-meeting-actions">
                        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => start(m.id)}><IconPlay size={14} />{tr("Start class")}</button>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm ccl-copy" data-copied={copied === m.id ? '1' : undefined} onClick={() => copy(buildJoinLink(m.joinCode), m.id)}>
                          {copied === m.id ? <><IconCheck size={14} />{tr("Copied")}</> : <><IconCopy size={14} />{tr("Copy link")}</>}
                        </button>
                        <button type="button" className="ccl-del" title={tr("Deactivate meeting")} aria-label={tr("Deactivate meeting")} onClick={() => remove(m.id)}><IconTrash size={15} /></button>
                      </div>
                    </div>
                    <div className="ccl-link-row">
                      <span className="ccl-link-label"><IconLink size={13} />{tr("Share link")}</span>
                      <code className="ccl-link">{buildJoinLink(m.joinCode)}</code>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>)}

        {/* ── TRIAL CLASSROOM ── the same panel, rendered inside this page so a
            trial is plainly a kind of classroom rather than a separate product.
            It carries its own "?" explainer. */}
        {tab === 'trial' && <TrialClassesPanel embedded />}
      </div>
    </section>
  );
}
