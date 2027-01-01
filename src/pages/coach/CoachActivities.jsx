// pages/coach/CoachActivities.jsx
// Coach hub for private class activities. V1: Arena Races the coach created for
// their students, each with a live results link. Uses /api/coach-arena only.
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import '../../css/coach-activities.css';
import AcademyActivities from '../academy/AcademyActivities';
import { t as tr } from '../../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

// Activity types a coach can create. Arena race + arena tournament are open to
// all coaches; team race is elite-only. Monthly Focus is a special case: any
// coach gets ONE for free, then it becomes elite-only (id 'monthlyFocus' drives
// the dynamic lock from /can-create).
const ACTIVITY_OPTIONS = [
  { id: 'arenaRace', label: tr('🏁 Arena Race'), to: '/arena/create?coach=1', elite: false },
  { id: 'arenaTournament', label: tr('🏆 Arena Tournament'), to: '/arenatournament/create?coach=1', elite: false },
  { id: 'teamRace', label: tr('🏃 Team Race'), to: '/elite/team-race', elite: true },
  { id: 'monthlyFocus', label: tr('🎯 Monthly Focus'), to: '/elite-monthly-focus', elite: false },
];

export default function CoachActivities() {
  useTopicTitles(); // re-render once topic titles load
  const navigate = useNavigate();
  const [races, setRaces] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [searchParams] = useSearchParams();
  // races | tournaments | monthlyFocus | academy (?tab=academy deep-links it)
  const [tab, setTab] = useState(searchParams.get('tab') === 'academy' ? 'academy' : 'races');
  // Any active academy coach — head included: academy-wide activities show here
  // as a tab, next to the coach's own. null = not in an academy.
  // (The head ALSO keeps the full /academy area; this is a shortcut for them.)
  const [academyMember, setAcademyMember] = useState(null);
  const [isEliteCoach, setIsEliteCoach] = useState(false);
  // Monthly Focus eligibility (any coach gets one free, then elite-only).
  const [mf, setMf] = useState(null); // { canCreate, reason, isTrial }

  const load = async () => {
    setLoading(true);
    try {
      const [rc, tr] = await Promise.all([
        api.get('/api/coach-arena/races'),
        api.get('/api/coach-arena/tournaments').catch(() => ({ data: { tournaments: [] } })),
      ]);
      setRaces(rc.data?.races || []);
      setTournaments(tr.data?.tournaments || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load your activities.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Elite coaches (or admin) unlock Team Race.
  useEffect(() => {
    api.get('/api/coach/status')
      .then(r => {
        const reason = r.data?.access?.reason;
        // isEliteCoach comes from the server's isEliteCoach() — true for every coach
        // during the COACH FREE PROMO ('promo'), and for paid elite-coach plans.
        setIsEliteCoach(!!r.data?.isElite || !!r.data?.isEliteCoach || reason === 'privileged' || reason === 'elite_free' || reason === 'promo');
      })
      .catch(() => {});
    api.get('/api/academy/me')
      .then(r => {
        const m = r.data;
        setAcademyMember(m?.academy && m.status === 'active' ? m.academy : null);
      })
      .catch(() => setAcademyMember(null));
    // Monthly Focus: is this coach allowed to create one now?
    api.get('/api/elite/monthly-focus/can-create')
      .then(r => setMf(r.data || null))
      .catch(() => setMf({ canCreate: false, reason: 'error' }));
  }, []);

  // status → [label, tone]; the tone picks the pill colour in coach-activities.css
  const RACE_STATUS = { waiting: ['⏳ Waiting', 'warning'], active: ['🔴 Live', 'danger'], completed: ['✅ Done', 'success'], cancelled: ['✖ Cancelled', 'muted'] };
  const TOURNEY_STATUS = { scheduled: ['⏳ Scheduled', 'warning'], lobby: ['⏳ Lobby', 'warning'], active: ['🔴 Live', 'danger'], pairing_stopped: ['🔴 Live', 'danger'], finished: ['✅ Done', 'success'] };
  const statusPill = (map, s) => {
    const [label, tone] = map[s] || [s, 'muted'];
    return <span className="cac-pill" data-tone={tone}>{label}</span>;
  };

  if (loading) {
    return (
      <section className="ui-theme ui-page cac">
        <div className="cac-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading activities…")}</div>
      </section>
    );
  }

  const TABS = [
    { id: 'races', label: tr('🏁 Arena Races'), count: races.length },
    { id: 'tournaments', label: tr('🏆 Arena Tournaments'), count: tournaments.length },
    { id: 'monthlyFocus', label: tr('🎯 Monthly Focus') },
    ...(academyMember ? [{ id: 'academy', label: tr('🏛️ Academy') }] : []),
  ];

  return (
    <section className="ui-theme ui-page cac">
      <div className="ui-container cac-wrap">
        <header className="cac-top">
          <div className="cac-top-text">
            <h1 className="cac-h1">
              <span className="cac-h1-icon" aria-hidden="true">🎯</span>
              {tr("🎯 Class Activities").replace(/^🎯\s*/u, '')}
            </h1>
            <p className="cac-sub">Private activities for your students. Only they can join; you watch results live.</p>
          </div>

          {/* Create activity launcher */}
          <div className="cac-menu">
            <button type="button" className="cac-btn-main" onClick={() => setShowMenu(v => !v)} aria-expanded={showMenu} aria-haspopup="menu">
              {tr("➕ Create Activity ▾")}
            </button>
            {showMenu && (
              <>
                <div className="cac-backdrop" onClick={() => setShowMenu(false)} />
                <div className="cac-dropdown" role="menu">
                  {ACTIVITY_OPTIONS.map(opt => {
                    let locked = opt.elite && !isEliteCoach;
                    let tag = locked ? tr('💎 Elite') : null;
                    let tooltip = locked ? tr('Available for Elite coaches') : '';

                    // Monthly Focus: one free per coach, then elite-only.
                    if (opt.id === 'monthlyFocus') {
                      if (isEliteCoach) { locked = false; tag = null; }
                      else if (mf?.canCreate) { locked = false; tag = '✨ 1 free'; tooltip = 'Your one free Monthly Focus'; }
                      else if (mf?.reason === 'coach_trial_used') { locked = true; tag = '💎 Elite'; tooltip = 'You have used your free Monthly Focus — Elite for more'; }
                      else if (mf?.reason === 'month_used') { locked = true; tag = '⏳'; tooltip = 'You already created one this month'; }
                      else { locked = true; tag = '💎 Elite'; tooltip = 'Available for Elite coaches'; }
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitem"
                        className="cac-item"
                        disabled={locked}
                        title={tooltip}
                        onClick={() => { if (!locked) { setShowMenu(false); navigate(opt.to); } }}
                      >
                        <span className="cac-item-label">{opt.label}</span>
                        {tag && <span className="cac-item-tag">{tag}</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </header>

        {error && <div className="ui-alert ui-alert-error">⚠️ {error}</div>}

        {/* ── Activity tabs ── */}
        <div className="ui-tablist cac-tabs" role="tablist" aria-label={tr("Class Activities")} data-count={TABS.length}>
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="ui-tabitem"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.count > 0 && <span className="cac-tab-count">{t.count}</span>}
            </button>
          ))}
        </div>

        {/* ── Arena Races ── */}
        {tab === 'races' && (
          races.length === 0 ? (
            <div className="cac-card">
              <div className="ui-empty cac-empty">
                <div className="ui-empty-icon" aria-hidden="true">🏁</div>
                <div className="ui-empty-title">
                  {tr("No class races yet. Click")} <strong className="cac-strong">{tr("Create Activity")}</strong> {tr("to set one up for your students.")}
                </div>
              </div>
            </div>
          ) : (
            <div className="cac-grid">
              {races.map(r => (
                <div key={r._id} className="cac-item-card">
                  <div className="cac-card-head">
                    <span className="cac-name">{r.name || 'Race'}</span>
                    {statusPill(RACE_STATUS, r.status)}
                  </div>
                  <div className="cac-meta">{getTopicTitle(r.topic)} · {r.timeLimit} {tr("min")}</div>
                  <div className="cac-joined">
                    <span className="cac-joined-text"><strong className="cac-strong">{r.joined}/{r.invited}</strong> {tr("students joined")}</span>
                    <progress className="cac-bar" value={r.joined || 0} max={r.invited || 1} />
                  </div>
                  <Link to={`/coach/arena/${r.roomId}`} className="ui-btn ui-btn-secondary ui-btn-sm cac-open" data-live={r.status === 'active' ? '1' : undefined}>
                    {r.status === 'completed' || r.status === 'cancelled' ? 'View results' : 'Watch live'}
                  </Link>
                </div>
              ))}
            </div>
          )
        )}

        {/* ── Arena Tournaments ── */}
        {tab === 'tournaments' && (
          tournaments.length === 0 ? (
            <div className="cac-card">
              <div className="ui-empty cac-empty">
                <div className="ui-empty-icon" aria-hidden="true">🏆</div>
                <div className="ui-empty-title">
                  {tr("No class tournaments yet. Click")} <strong className="cac-strong">{tr("Create Activity")}</strong> {tr("→ Arena Tournament.")}
                </div>
              </div>
            </div>
          ) : (
            <div className="cac-grid">
              {tournaments.map(t => (
                <div key={t._id} className="cac-item-card">
                  <div className="cac-card-head">
                    <span className="cac-name">{t.name || 'Tournament'}</span>
                    {statusPill(TOURNEY_STATUS, t.status)}
                  </div>
                  <div className="cac-meta"><strong className="cac-strong">{t.participantCount || 0}</strong> {tr("joined")}</div>
                  <Link to={`/coach/arena-tournament/${t._id}`} className="ui-btn ui-btn-secondary ui-btn-sm cac-open" data-live={t.status === 'active' || t.status === 'pairing_stopped' ? '1' : undefined}>
                    {t.status === 'finished' ? 'View results' : 'Watch'}
                  </Link>
                </div>
              ))}
            </div>
          )
        )}

        {/* ── Academy-wide activities (any academy coach, head included) ── */}
        {tab === 'academy' && academyMember && (
          <div className="cac-card cac-academy"><AcademyActivities embedded /></div>
        )}

        {/* ── Monthly Focus ── */}
        {tab === 'monthlyFocus' && (
          <div className="cac-card cac-mf">
            <div className="cac-mf-icon" aria-hidden="true">🎯</div>
            <div className="cac-mf-body">
              <p className="cac-mf-text">
                <strong className="cac-strong">{tr("Monthly Focus")}</strong> {tr("— a multi-day challenge for your students.")}
                {mf?.canCreate
                  ? mf?.isTrial ? ' You have your one free Monthly Focus available.' : ' You can create one this month.'
                  : mf?.reason === 'coach_trial_used' ? ' You’ve used your free Monthly Focus — creating more is an Elite feature.'
                  : mf?.reason === 'month_used' ? ' You already created one this month.'
                  : ' Available for Elite coaches.'}
              </p>
              <Link to="/elite-monthly-focus" className="cac-btn-main cac-mf-btn">
                {tr("Open Monthly Focus →")}
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
