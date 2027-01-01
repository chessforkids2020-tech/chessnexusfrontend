// pages/academy/AcademyActivities.jsx — /academy/activities
// Academy-wide activities: races, tournaments, team races and Monthly Focus
// whose roster is EVERY student of EVERY coach in the academy, not one coach's
// class. Creating, watching and results all live on this one page.
//
// Two audiences, one page:
//   • the head (or any member coach, when the academy's setting says 'any')
//     creates activities here;
//   • every active member coach READS here — a head schedules an event that
//     pulls in their students, and the coach has to be able to see it.
// `mayCreate` from /context decides which of the two this viewer gets, so a
// coach is never shown a button that would 403.
//
// Every academy coach (head included) also sees this INSIDE their own Activities
// page (🏛️ Academy tab, `embedded`). The /academy/* workspace is the head's only.
// Opening /academy/activities directly as a member redirects to that tab.
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api from '../../api';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

// Arena race + tournament already accept `academyWide` on their own create
// routes, so those two link out to the shared create form in academy mode.
// Team race + Monthly Focus are created inline here (their own create paths are
// admin-only / per-coach-quota, neither of which fits an academy event).
const CREATE_OPTIONS = [
  { id: 'arenaRace', label: tr('🏁 Arena Race'), to: '/arena/create?academy=1' },
  { id: 'arenaTournament', label: tr('🏆 Arena Tournament'), to: '/arenatournament/create?academy=1' },
  { id: 'teamRace', label: tr('🏃 Team Race'), inline: 'teamRace' },
  { id: 'monthlyFocus', label: tr('🎯 Monthly Focus'), inline: 'monthlyFocus' },
];

const TYPE_META = {
  arena_race: { icon: '🏁', label: tr('Arena Race') },
  arena_tournament: { icon: '🏆', label: tr('Arena Tournament') },
  team_race: { icon: '🏃', label: tr('Team Race') },
  monthly_focus: { icon: '🎯', label: tr('Monthly Focus') },
};

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'arena_race', label: tr('🏁 Races') },
  { id: 'arena_tournament', label: tr('🏆 Tournaments') },
  { id: 'team_race', label: tr('🏃 Team Races') },
  { id: 'monthly_focus', label: tr('🎯 Monthly Focus') },
];

// One status vocabulary across four different engines, so the page reads as one
// thing rather than four. Each engine's own words map onto live / upcoming / done.
const STATUS_CHIP = {
  waiting: ['⏳ Waiting', 'wait'],
  created: ['⏳ Waiting', 'wait'],
  scheduled: ['⏳ Scheduled', 'wait'],
  lobby: ['⏳ Lobby', 'wait'],
  draft: ['📝 Draft', 'wait'],
  active: ['🔴 Live', 'live'],
  running: ['🔴 Live', 'live'],
  pairing_stopped: ['🔴 Live', 'live'],
  completed: ['✅ Done', 'done'],
  finished: ['✅ Done', 'done'],
  cancelled: ['✖ Cancelled', 'off'],
  archived: ['✖ Archived', 'off'],
};

function fmtWhen(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
    });
  } catch { return ''; }
}

// Default the scheduled start to a round-ish time shortly from now, so the
// create forms open with something valid already filled in.
function defaultStartLocal(minutesAhead = 30) {
  const d = new Date(Date.now() + minutesAhead * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AcademyActivities({ embedded = false }) {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const [ctx, setCtx] = useState(null);       // { academy, mayCreate, studentCount, … }
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState('all');
  const [showMenu, setShowMenu] = useState(false);
  const [form, setForm] = useState(null);     // 'teamRace' | 'monthlyFocus' | null
  const [saving, setSaving] = useState(false);

  // Inline create forms.
  // Team Race form. NOT named `tr` — that shadowed the translation function
  // and crashed the page ("v is not a function") on every tr("…") call.
  const [teamForm, setTeamForm] = useState({ raceName: '', topic: '', duration: 10, scheduledStartTime: defaultStartLocal() });
  const [mf, setMf] = useState({ title: '', theme: 'tactics', startDate: '', endDate: '' });
  const [topics, setTopics] = useState([]);

  const load = async () => {
    setLoading(true);
    try {
      const [c, a] = await Promise.all([
        api.get('/api/academy-activities/context'),
        api.get('/api/academy-activities'),
      ]);
      setCtx(c.data || null);
      setActivities(a.data?.activities || []);
      setErr('');
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not load academy activities.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  // Team Race needs a puzzle topic; reuse the arena topic list.
  useEffect(() => {
    api.get('/api/arena/topics')
      .then(r => {
        const list = r.data?.topics || [];
        setTopics(list);
        if (list.length) setTeamForm(v => (v.topic ? v : { ...v, topic: list[0].id }));
      })
      .catch(() => {});
  }, []);

  const createTeamRace = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true); setErr(''); setMsg('');
    try {
      const res = await api.post('/api/academy-activities/team-race', {
        raceName: teamForm.raceName.trim(),
        topic: teamForm.topic,
        duration: Number(teamForm.duration) * 60, // model stores seconds
        scheduledStartTime: new Date(teamForm.scheduledStartTime).toISOString(),
      });
      const reach = res.data?.reach;
      setMsg(reach
        ? tr("Team Race created for {students} student{v1} across {coaches} coach{v3}.", { students: reach.students, v1: reach.students === 1 ? '' : 's', coaches: reach.coaches, v3: reach.coaches === 1 ? '' : 'es' })
        : 'Team Race created.');
      setForm(null);
      setTeamForm({ raceName: '', topic: topics[0]?.id || '', duration: 10, scheduledStartTime: defaultStartLocal() });
      load();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Could not create the team race.');
    } finally {
      setSaving(false);
    }
  };

  const createMonthlyFocus = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true); setErr(''); setMsg('');
    try {
      const res = await api.post('/api/academy-activities/monthly-focus', {
        title: mf.title.trim(),
        theme: mf.theme,
        ...(mf.startDate ? { startDate: new Date(mf.startDate).toISOString() } : {}),
        ...(mf.endDate ? { endDate: new Date(mf.endDate).toISOString() } : {}),
      });
      const reach = res.data?.reach;
      setMsg(reach
        ? tr("Monthly Focus created for {students} student{v1}. Add days, then activate it.", { students: reach.students, v1: reach.students === 1 ? '' : 's' })
        : 'Monthly Focus created. Add days, then activate it.');
      setForm(null);
      setMf({ title: '', theme: 'tactics', startDate: '', endDate: '' });
      load();
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Could not create the Monthly Focus.');
    } finally {
      setSaving(false);
    }
  };

  // Embedded: no page wrapper (the coach page already has one).
  const frame = (children) => (embedded
    ? <div className="acad-act-embedded">{children}</div>
    : (
      <section className="ui-theme ui-page acad">
        <div className="ui-container acad-wrap">{children}</div>
      </section>
    ));
  if (loading && !ctx) return frame(<div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading activities…")}</div>);
  if (err && !ctx) return frame(<div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>);
  // A member coach belongs in their own Activities page, not the head's area.
  if (!embedded && ctx && !ctx.isOwner) return <Navigate to="/coach/activities?tab=academy" replace />;

  const shown = tab === 'all' ? activities : activities.filter(a => a.type === tab);
  const counts = activities.reduce((m, a) => ({ ...m, [a.type]: (m[a.type] || 0) + 1 }), {});
  const noStudents = (ctx?.studentCount || 0) === 0;
  const logo = ctx?.academy?.logoUrl || '';

  return frame(
    <>
      <header className="acad-top">
        <div className="acad-top-text">
          {embedded ? (
            <h2 className="acad-act-embedded-h2">
              <span className="acad-act-embedded-icon" aria-hidden="true">
                {logo ? <img src={logo} alt="" className="acad-act-headlogo" /> : '🏛️'}
              </span>
              {ctx?.academy?.name || tr('Academy activities')}
            </h2>
          ) : (
            <h1 className="acad-h1">
              <span className="acad-h1-icon" aria-hidden="true">
                {logo ? <img src={logo} alt="" className="acad-h1-logo" /> : '🎯'}
              </span>
              Academy Activities
            </h1>
          )}
          <p className="acad-sub">
            {tr("Run across every coach in")} {ctx?.academy?.name || tr('your academy')} ·{' '}
            <strong>{ctx?.studentCount || 0}</strong> {tr("student")}{ctx?.studentCount === 1 ? '' : 's'} ·{' '}
            <strong>{ctx?.coachCount || 0}</strong> {tr("coach")}{ctx?.coachCount === 1 ? '' : 'es'}
          </p>
        </div>
        <div className="acad-top-actions">
          {ctx?.mayCreate && (
            <div className="acad-act-menu">
              <button
                type="button"
                className="acad-btn-main"
                disabled={noStudents}
                title={noStudents ? tr('No coach in this academy has students yet') : ''}
                aria-haspopup="menu"
                aria-expanded={showMenu}
                onClick={() => setShowMenu(v => !v)}
              >
                {plain(tr("➕ Create Activity ▾"))}
              </button>
              {showMenu && (
                <>
                  <button type="button" className="acad-act-backdrop" aria-label={tr("Close")} onClick={() => setShowMenu(false)} />
                  <div className="acad-act-dropdown" role="menu">
                    {CREATE_OPTIONS.map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitem"
                        className="acad-act-item"
                        onClick={() => {
                          setShowMenu(false);
                          if (opt.inline) { setForm(opt.inline); setMsg(''); setErr(''); }
                          else navigate(opt.to);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {/* Overview is the head's page — a member coach would just bounce. */}
          {ctx?.isOwner && !embedded && <Link to="/academy/overview" className="ui-btn ui-btn-secondary">{tr("← Overview")}</Link>}
        </div>
      </header>

      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}
      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}

      {/* A member coach who may only read is told so explicitly — otherwise the
          missing Create button just looks like something failed to load. */}
      {ctx && !ctx.mayCreate && (
        <p className="acad-act-note">
          👀 You can follow every academy-wide activity here. Only the academy head
          can create them — your own class activities are unaffected and stay in
          the other tabs.
        </p>
      )}

      {ctx?.mayCreate && noStudents && (
        <p className="acad-act-note">
          No coach in this academy has students yet. Once coaches enrol students,
          you can run activities across the whole academy from here.
        </p>
      )}

      {/* ── Inline create: Team Race ── */}
      {form === 'teamRace' && (
        <form className="acad-card" onSubmit={createTeamRace}>
          <h3 className="acad-h2"><span className="acad-h-icon" aria-hidden="true">🏃</span>{plain(tr("🏃 New academy Team Race"))}</h3>
          <div className="acad-act-grid">
            <label className="ui-field">
              <span className="ui-label">{tr("Race name")}</span>
              <input className="ui-input" value={teamForm.raceName} onChange={e => setTeamForm({ ...teamForm, raceName: e.target.value })}
                     placeholder={tr("Friday Team Sprint")} required maxLength={80} />
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Topic")}</span>
              <select className="ui-select" value={teamForm.topic} onChange={e => setTeamForm({ ...teamForm, topic: e.target.value })} required>
                {topics.map(t => <option key={t.id} value={t.id}>{t.name || t.id}</option>)}
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Duration (minutes)")}</span>
              <input className="ui-input" type="number" min={1} max={120} value={teamForm.duration}
                     onChange={e => setTeamForm({ ...teamForm, duration: e.target.value })} required />
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Starts at")}</span>
              <input className="ui-input" type="datetime-local" value={teamForm.scheduledStartTime}
                     onChange={e => setTeamForm({ ...teamForm, scheduledStartTime: e.target.value })} required />
            </label>
          </div>
          <div className="acad-act-formbtns">
            <button type="submit" className="acad-btn-main" disabled={saving}>
              {saving ? tr('Creating…') : tr('Create team race')}
            </button>
            <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setForm(null)}>{tr("Cancel")}</button>
          </div>
        </form>
      )}

      {/* ── Inline create: Monthly Focus ── */}
      {form === 'monthlyFocus' && (
        <form className="acad-card" onSubmit={createMonthlyFocus}>
          <h3 className="acad-h2"><span className="acad-h-icon" aria-hidden="true">🎯</span>{plain(tr("🎯 New academy Monthly Focus"))}</h3>
          <div className="acad-act-grid">
            <label className="ui-field">
              <span className="ui-label">{tr("Title")}</span>
              <input className="ui-input" value={mf.title} onChange={e => setMf({ ...mf, title: e.target.value })}
                     placeholder={tr("March Tactics Push")} required maxLength={120} />
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Theme")}</span>
              <select className="ui-select" value={mf.theme} onChange={e => setMf({ ...mf, theme: e.target.value })}>
                <option value="tactics">{tr("Tactics")}</option>
                <option value="endgame">{tr("Endgame")}</option>
                <option value="opening">{tr("Opening")}</option>
                <option value="strategy">{tr("Strategy")}</option>
                <option value="mixed">{tr("Mixed")}</option>
              </select>
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Starts (optional)")}</span>
              <input className="ui-input" type="date" value={mf.startDate} onChange={e => setMf({ ...mf, startDate: e.target.value })} />
            </label>
            <label className="ui-field">
              <span className="ui-label">{tr("Ends (optional)")}</span>
              <input className="ui-input" type="date" value={mf.endDate} onChange={e => setMf({ ...mf, endDate: e.target.value })} />
            </label>
          </div>
          <p className="acad-hint">
            Created as a draft. Add its days on the Monthly Focus page, then activate
            it — students across the academy see it once it is active.
          </p>
          <div className="acad-act-formbtns">
            <button type="submit" className="acad-btn-main" disabled={saving}>
              {saving ? tr('Creating…') : tr('Create Monthly Focus')}
            </button>
            <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setForm(null)}>{tr("Cancel")}</button>
          </div>
        </form>
      )}

      {/* ── Type tabs ── */}
      <div className="ui-tablist acad-act-tabs" role="tablist" aria-label={tr("Activity type")}>
        {TABS.map(t => {
          const n = t.id === 'all' ? activities.length : (counts[t.id] || 0);
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className="ui-tabitem"
              onClick={() => setTab(t.id)}
            >
              {t.label}{n ? <span className="acad-act-tabn">{n}</span> : null}
            </button>
          );
        })}
      </div>

      {/* ── Activity cards ── */}
      {shown.length === 0 ? (
        <p className="acad-empty-inline">
          {activities.length === 0
            ? (ctx?.mayCreate
                ? 'No academy activities yet. Use Create Activity to run one across every coach’s students.'
                : 'No academy activities yet.')
            : 'Nothing of this type yet.'}
        </p>
      ) : (
        <div className="acad-act-cards">
          {shown.map(a => {
            const meta = TYPE_META[a.type] || { icon: '•', label: a.type };
            const [chipLabel, chipTone] = STATUS_CHIP[a.status] || [a.status, 'off'];
            const done = chipTone === 'done';
            return (
              <div key={`${a.type}-${a._id}`} className="acad-act-card">
                <div className="acad-act-cardtop">
                  {/* The academy logo doubles as the badge: every card here is an
                      academy event, and the crest says so at a glance. */}
                  {logo
                    ? <img src={logo} alt="" className="acad-act-badge" />
                    : <span className="acad-act-badge-ph" aria-hidden="true">{meta.icon}</span>}
                  <div className="acad-act-cardname">
                    <div className="acad-act-title">{a.name || meta.label}</div>
                    <div className="acad-act-type">{meta.icon} {meta.label}</div>
                  </div>
                  <span className="acad-act-chip" data-tone={chipTone}>{chipLabel}</span>
                </div>

                {(a.topic || a.timeLimit || a.month || a.startedAt) && (
                  <div className="acad-act-meta">
                    {a.topic && <span className="acad-act-metapill">{getTopicTitle(a.topic)}</span>}
                    {a.timeLimit ? <span className="acad-act-metapill">{a.timeLimit} min</span> : null}
                    {a.month && <span className="acad-act-metapill">{a.month}</span>}
                    {a.startedAt && <span className="acad-act-metapill">{fmtWhen(a.startedAt)}</span>}
                  </div>
                )}

                <div className="acad-act-reach">
                  {a.joined != null
                    ? <><strong>{a.joined}</strong>/{a.invited} joined</>
                    : <><strong>{a.invited}</strong> invited</>}
                  {a.createdBy && <span className="acad-act-by"> · by {a.createdBy}</span>}
                </div>

                {a.resultsPath && (
                  <Link to={a.resultsPath} className={`ui-btn ui-btn-sm acad-act-open ${done ? 'ui-btn-secondary' : 'ui-btn-primary'}`}>
                    {done ? tr('View results') : tr('Watch live')}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
