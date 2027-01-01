// pages/coach/CoachSchedulePage.jsx
// Coach class calendar: set weekly recurring class slots per batch (CoachGroup)
// or all students — days, time, duration, and a Zoom/Meet link. The coach picks
// the time in THEIR OWN local timezone; it's stored in UTC and shown to each
// student in the student's local time. Students get an auto chat notice on change.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { buildJoinLink } from './MyMeetingsPage';
import { DAY_NAMES, localToUtc, localDow, localTimeValue, localTimeLabel, localDayLabel, classesOnLocalDate, zoneSchedule } from '../../utils/istSchedule';

// The coach's own browser zone — students in other zones are listed per slot.
const MY_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
import '../../css/coach-schedule.css';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// Local timezone label for the coach, e.g. "Asia/Kolkata" / "Europe/London".
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || tr('your local time');

// The form holds the coach's LOCAL day set + LOCAL "HH:MM".
const BLANK = { groupId: '', title: '', days: [], time: '18:00', durationMinutes: 60, meetingLink: '' };

// Convert a stored slot (UTC days + timeUTC) into the coach's local form shape.
function slotToLocalForm(slot) {
  const time = localTimeValue((slot.days || [])[0] ?? slot.days?.[0] ?? 1, slot.timeUTC);
  const days = [...new Set((slot.days || []).map(d => localDow(d, slot.timeUTC)))].sort();
  return { days, time };
}

// Convert the coach's local form (days + time) into UTC { days:[], timeUTC }.
function localFormToUtc(localDays, localTime) {
  const utcDays = [];
  let timeUTC = null;
  for (const d of localDays) {
    const u = localToUtc(d, localTime);
    if (u) { utcDays.push(u.day); timeUTC = u.time; }
  }
  return { days: [...new Set(utcDays)].sort(), timeUTC };
}

export default function CoachSchedulePage() {
  const { canHostLiveClassroom } = useAuth();
  const [slots, setSlots] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  // Host-only: the host's reusable Live Class meetings, to auto-fill the link.
  const [liveMeetings, setLiveMeetings] = useState([]);

  const [form, setForm] = useState(BLANK);
  const [editingId, setEditingId] = useState(null); // null = creating
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  // Holidays (academy-closed days).
  const [holidays, setHolidays] = useState([]);
  const [holForm, setHolForm] = useState({ date: '', end: '', label: '' });
  const [holMode, setHolMode] = useState('single'); // 'single' | 'range'
  const [holSaving, setHolSaving] = useState(false);
  const [holErr, setHolErr] = useState('');

  // Collapsible monthly calendar preview (classes + holidays, coach's local time).
  const [calOpen, setCalOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, g, h] = await Promise.all([
        api.get('/api/coach-schedule', { params: { tz: MY_TZ } }),
        api.get('/api/coach/groups').catch(() => ({ data: { groups: [] } })),
        api.get('/api/coach-schedule/holidays').catch(() => ({ data: { holidays: [] } })),
      ]);
      setSlots(s.data?.slots || []);
      setGroups(g.data?.groups || []);
      setHolidays(h.data?.holidays || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your schedule.');
    } finally {
      setLoading(false);
    }
  };

  const addHoliday = async (e) => {
    e.preventDefault();
    setHolErr('');
    if (!holForm.date) { setHolErr(tr('Pick a date.')); return; }
    if (holMode === 'range') {
      if (!holForm.end) { setHolErr(tr('Pick an end date.')); return; }
      if (holForm.end < holForm.date) { setHolErr(tr('End date must be on or after the start date.')); return; }
    }
    setHolSaving(true);
    try {
      if (holMode === 'range') {
        const r = await api.post('/api/coach-schedule/holidays/range', {
          start: holForm.date, end: holForm.end, label: holForm.label,
        });
        const { created = 0, skipped = 0 } = r.data || {};
        setMsg(`${created} holiday${created === 1 ? '' : 's'} added${skipped ? ` · ${skipped} skipped (already marked)` : ''} — students notified.`);
      } else {
        await api.post('/api/coach-schedule/holidays', { date: holForm.date, label: holForm.label });
        setMsg(tr('Holiday added — students notified.'));
      }
      setHolForm({ date: '', end: '', label: '' });
      await loadAll();
    } catch (err) {
      setHolErr(err.response?.data?.message || 'Could not add holiday.');
    } finally {
      setHolSaving(false);
    }
  };

  const removeHoliday = async (h) => {
    if (!window.confirm(tr('Remove this holiday?'))) return;
    try {
      await api.delete(`/api/coach-schedule/holidays/${h._id}`);
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Could not remove holiday.');
    }
  };

  const fmtHolidayDate = (d) =>
    new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  useEffect(() => { loadAll(); }, []); // eslint-disable-line

  // Host-only: load the host's reusable Live Class meetings for the dropdown.
  useEffect(() => {
    if (!canHostLiveClassroom) return;
    let alive = true;
    api.get('/api/coach-live/meetings')
      .then(r => { if (alive) setLiveMeetings(Array.isArray(r.data) ? r.data : []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [canHostLiveClassroom]);

  const resetForm = () => { setForm(BLANK); setEditingId(null); setFormErr(''); };

  const startEdit = (slot) => {
    setEditingId(slot._id);
    const local = slotToLocalForm(slot);
    setForm({
      groupId: slot.groupId || '',
      title: slot.title || '',
      days: local.days,
      time: local.time || '18:00',
      durationMinutes: slot.durationMinutes || 60,
      meetingLink: slot.meetingLink || '',
    });
    setFormErr('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleDay = (d) => {
    setForm(f => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d].sort(),
    }));
  };

  const save = async (e) => {
    e.preventDefault();
    setFormErr('');
    if (form.days.length === 0) { setFormErr(tr('Pick at least one day.')); return; }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) { setFormErr(tr('Enter a valid time.')); return; }
    if (form.meetingLink && !/^https?:\/\/\S+$/i.test(form.meetingLink)) {
      setFormErr(tr('Meeting link must start with http:// or https://')); return;
    }
    const { days, timeUTC } = localFormToUtc(form.days, form.time);
    if (!timeUTC || days.length === 0) { setFormErr(tr('Enter a valid time.')); return; }
    setSaving(true);
    try {
      const body = {
        groupId: form.groupId || null,
        title: form.title,
        days,
        timeUTC,
        durationMinutes: Number(form.durationMinutes) || 60,
        meetingLink: form.meetingLink,
      };
      if (editingId) await api.patch(`/api/coach-schedule/${editingId}`, body);
      else await api.post('/api/coach-schedule', body);
      setMsg(editingId ? 'Class updated — students notified.' : 'Class added — students notified.');
      resetForm();
      await loadAll();
    } catch (err) {
      setFormErr(err.response?.data?.message || 'Could not save class.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (slot) => {
    if (!window.confirm(tr('Delete this class from the schedule? Students will be notified.'))) return;
    try {
      await api.delete(`/api/coach-schedule/${slot._id}`);
      setMsg(tr('Class removed — students notified.'));
      if (editingId === slot._id) resetForm();
      await loadAll();
    } catch (err) {
      alert(err.response?.data?.message || 'Could not delete class.');
    }
  };

  const batchLabel = (slot) =>
    slot.title || slot.groupName || 'All students';

  // Slots reshaped for classesOnLocalDate() (same fields the student calendar uses).
  const calClasses = slots
    .filter(s => s.active !== false)
    .map(s => ({ ...s, title: batchLabel(s), coachName: tr('You') }));
  const holidayByDate = {};
  for (const h of holidays) holidayByDate[h.date] = h;

  if (loading) {
    return (
      <section className="ui-theme ui-page csc">
        <div className="csc-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading your class schedule…")}</div>
      </section>
    );
  }

  return (
    <section className="ui-theme ui-page csc">
      <div className="ui-container csc-wrap">
        <header className="csc-top">
          <h1 className="csc-h1">
            <span className="csc-h1-icon" aria-hidden="true">📅</span>
            {tr("📅 Class Schedule").replace(/^📅\s*/u, '')}
          </h1>
          <p className="csc-sub">
            {tr("Set your weekly class days, times and meeting link. Students see it on their My Coach page.")}
          </p>
        </header>

        {error && <div className="ui-alert ui-alert-error">⚠️ {error}</div>}
        {msg && (
          <div className="ui-alert ui-alert-success csc-msg" role="status">
            <span>✅ {msg}</span>
            <button type="button" className="csc-msg-x" onClick={() => setMsg('')} aria-label={tr("Dismiss")}>✕</button>
          </div>
        )}

        {/* ── Monthly calendar preview (expand/collapse) ── */}
        <div className="csc-card">
          <div className="csc-card-head">
            <h2 className="csc-h2"><span className="csc-h-icon" aria-hidden="true">🗓️</span>{tr("Monthly view")}</h2>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setCalOpen(o => !o)} aria-expanded={calOpen}>
              {calOpen ? tr('Collapse ▲') : tr('Expand ▼')}
            </button>
          </div>
          {calOpen && (() => {
            const y = calMonth.getFullYear();
            const m = calMonth.getMonth();
            const daysInMonth = new Date(y, m + 1, 0).getDate();
            const lead = new Date(y, m, 1).getDay();
            const today = new Date();
            const isToday = (d) => today.getFullYear() === y && today.getMonth() === m && today.getDate() === d;
            const pad = (n) => String(n).padStart(2, '0');
            const cells = [];
            for (let i = 0; i < lead; i++) cells.push(null);
            for (let d = 1; d <= daysInMonth; d++) cells.push(d);
            return (
              <div className="csc-cal">
                <div className="csc-cal-head">
                  <button type="button" className="csc-cal-nav" onClick={() => setCalMonth(new Date(y, m - 1, 1))} aria-label={tr("Previous month")}>‹</button>
                  <div className="csc-cal-title">{MONTHS[m]} {y}</div>
                  <button type="button" className="csc-cal-nav" onClick={() => setCalMonth(new Date(y, m + 1, 1))} aria-label={tr("Next month")}>›</button>
                </div>
                <div className="csc-cal-grid">
                  {DAY_NAMES.map(dn => <div key={dn} className="csc-cal-dow">{dn}</div>)}
                  {cells.map((d, i) => {
                    if (d === null) return <div key={`b${i}`} className="csc-cal-cell" data-empty="1" />;
                    const iso = `${y}-${pad(m + 1)}-${pad(d)}`;
                    const holiday = holidayByDate[iso];
                    const dayClasses = holiday ? [] : classesOnLocalDate(calClasses, new Date(y, m, d));
                    const has = dayClasses.length > 0;
                    return (
                      <div
                        key={d}
                        className="csc-cal-cell"
                        data-kind={holiday ? 'holiday' : has ? 'class' : undefined}
                        data-today={isToday(d) ? '1' : undefined}
                        title={holiday ? (holiday.label || 'Holiday') : (has ? dayClasses.map(dc => `${dc.cls.title} · ${dc.time}`).join('\n') : undefined)}
                      >
                        <div className="csc-cal-date">{d}</div>
                        {holiday ? (
                          <div className="csc-cal-tag" data-kind="holiday">🎉 <span className="csc-cal-tag-text">{holiday.label || 'Holiday'}</span></div>
                        ) : (
                          <>
                            {dayClasses.slice(0, 2).map((dc, j) => (
                              <div key={j} className="csc-cal-tag">{dc.time}</div>
                            ))}
                            {dayClasses.length > 2 && <div className="csc-cal-more">+{dayClasses.length - 2}</div>}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="csc-cal-legend">
                  <span className="csc-legend-item"><span className="csc-swatch" data-kind="class" /> {tr("Class day")}</span>
                  <span className="csc-legend-item"><span className="csc-swatch" data-kind="holiday" /> {tr("Holiday")}</span>
                  <span>{tr("Times in your local zone (")}{LOCAL_TZ})</span>
                </div>
              </div>
            );
          })()}
        </div>

        <div className="csc-layout">
          {/* ── Add / edit form ── */}
          <div className="csc-card" data-tour="schedule-add" data-editing={editingId ? '1' : undefined}>
            <div className="csc-card-head">
              <h2 className="csc-h2">
                <span className="csc-h-icon" aria-hidden="true">{editingId ? '✏️' : '➕'}</span>
                {editingId ? tr('Edit class') : tr('Add a class')}
              </h2>
              {editingId && <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={resetForm}>{tr("Cancel edit")}</button>}
            </div>

            <form onSubmit={save} className="csc-form">
              <div className="ui-field">
                <label className="ui-label" htmlFor="csc-batch">{tr("Batch")}</label>
                <select id="csc-batch" className="ui-select" value={form.groupId} onChange={e => setForm(f => ({ ...f, groupId: e.target.value }))}>
                  <option value="">{tr("All my students")}</option>
                  {groups.map(g => (
                    <option key={g._id} value={g._id}>{g.name} ({g.memberCount})</option>
                  ))}
                </select>
                {groups.length === 0 && (
                  <span className="ui-hint">
                    {tr("Tip: create named batches in")} <Link className="ui-link" to="/coach/batches">{tr("Batches")}</Link> {tr("to schedule different timings per batch.")}
                  </span>
                )}
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="csc-title">{tr("Label (optional)")}</label>
                <input
                  id="csc-title"
                  className="ui-input"
                  type="text"
                  placeholder={tr("e.g. Beginners · Advanced group")}
                  value={form.title}
                  maxLength={80}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                />
              </div>

              <div className="ui-field">
                <span className="ui-label">{tr("Days")}</span>
                <div className="csc-days" role="group" aria-label={tr("Days")}>
                  {DAY_NAMES.map((name, d) => (
                    <button
                      type="button"
                      key={d}
                      className="csc-day"
                      aria-pressed={form.days.includes(d)}
                      onClick={() => toggleDay(d)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="csc-two">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="csc-time">{tr("Time (your local time)")}</label>
                  <input
                    id="csc-time"
                    className="ui-input"
                    type="time"
                    value={form.time}
                    onChange={e => setForm(f => ({ ...f, time: e.target.value }))}
                  />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="csc-dur">{tr("Duration (min)")}</label>
                  <input
                    id="csc-dur"
                    className="ui-input"
                    type="number"
                    min={5}
                    max={600}
                    value={form.durationMinutes}
                    onChange={e => setForm(f => ({ ...f, durationMinutes: e.target.value }))}
                  />
                </div>
              </div>
              <span className="ui-hint csc-tz-hint">{tr("Your timezone:")} {LOCAL_TZ}{tr(". Students see this in their own local time.")}</span>

              {canHostLiveClassroom && liveMeetings.length > 0 && (
                <div className="ui-field">
                  <label className="ui-label" htmlFor="csc-live">{tr("Use one of my Live Class meetings (in-app video)")}</label>
                  <select
                    id="csc-live"
                    className="ui-select"
                    value=""
                    onChange={e => {
                      const m = liveMeetings.find(x => String(x.id) === e.target.value);
                      if (m) setForm(f => ({ ...f, meetingLink: buildJoinLink(m.joinCode) }));
                    }}
                  >
                    <option value="">{tr("— pick a meeting to fill the link —")}</option>
                    {liveMeetings.map(m => (
                      <option key={m.id} value={m.id}>{(m.title || tr('Meeting'))} · {m.durationMinutes} {tr("min")}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="ui-field">
                <label className="ui-label" htmlFor="csc-link">{tr("Meeting link (in-app Live Class, Zoom / Meet — optional)")}</label>
                <input
                  id="csc-link"
                  className="ui-input"
                  type="url"
                  placeholder="https://zoom.us/j/…"
                  value={form.meetingLink}
                  onChange={e => setForm(f => ({ ...f, meetingLink: e.target.value }))}
                />
              </div>

              {formErr && <div className="ui-alert ui-alert-error">⚠️ {formErr}</div>}

              <button type="submit" className="ui-btn ui-btn-primary csc-submit" disabled={saving}>
                {saving ? tr('Saving…') : editingId ? tr('Save changes') : tr('＋ Add class')}
              </button>
            </form>
          </div>

          {/* ── Existing slots ── */}
          <div className="csc-card">
            <div className="csc-card-head">
              <h2 className="csc-h2">
                <span className="csc-h-icon" aria-hidden="true">🕒</span>
                {tr("Your classes")}
                {slots.length > 0 && <span className="csc-count">{slots.length}</span>}
              </h2>
            </div>
            {slots.length === 0 ? (
              <div className="ui-empty csc-empty">
                <div className="ui-empty-icon" aria-hidden="true">📅</div>
                <div className="ui-empty-title">{tr("No classes scheduled yet. Add your first class above.")}</div>
              </div>
            ) : (
              <div className="csc-slots">
                {slots.map(slot => {
                  // Students in other timezones see a different day/time. Zones
                  // that read the same as the coach's (e.g. Asia/Kolkata vs
                  // Asia/Calcutta aliases) are dropped.
                  const mine = zoneSchedule(slot.days, slot.timeUTC, MY_TZ);
                  const abroad = (slot.studentZones || [])
                    .filter(z => z.tz && z.tz !== MY_TZ)
                    .map(z => ({ ...z, view: zoneSchedule(slot.days, slot.timeUTC, z.tz) }))
                    .filter(z => z.view && !(mine && z.view.days === mine.days && z.view.time === mine.time));
                  return (
                    <div key={slot._id} className="csc-slot" data-inactive={slot.active ? undefined : '1'} data-editing={editingId === slot._id ? '1' : undefined}>
                      <div className="csc-slot-head">
                        <span className="csc-slot-name">{batchLabel(slot)}</span>
                        <span className="csc-slot-dur">{slot.durationMinutes} {tr("min")}</span>
                      </div>
                      <div className="csc-slot-when">
                        <span className="csc-slot-days">{[...new Set((slot.days || []).map(d => localDayLabel(d, slot.timeUTC)))].join(', ')}</span>
                        <span className="csc-slot-time">{localTimeLabel((slot.days || [])[0] ?? 1, slot.timeUTC)}</span>
                        <span className="csc-muted">{tr("(your time)")}</span>
                      </div>
                      {slot.memberCount != null && (
                        <div className="csc-muted">{tr(" · {memberCount} in batch", { memberCount: slot.memberCount }).replace(/^\s*·\s*/, '')}</div>
                      )}
                      {abroad.length > 0 && (
                        <div className="csc-abroad">
                          <div className="csc-abroad-head">{tr("🌎 Students in other timezones see:")}</div>
                          {abroad.map(z => (
                            <div key={z.tz} className="csc-abroad-row">
                              <strong className="csc-abroad-when">{z.view.days} · {z.view.time}</strong>
                              <span className="csc-muted">
                                {' '}— {z.view.place}{z.view.abbr ? ` (${z.view.abbr})` : ''} · {z.count} student{z.count === 1 ? '' : 's'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="csc-slot-tools">
                        {slot.meetingLink && (
                          <a href={slot.meetingLink} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-secondary ui-btn-sm">
                            {tr("🔗 Open link")}
                          </a>
                        )}
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => startEdit(slot)}>{tr("Edit")}</button>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm csc-danger" onClick={() => remove(slot)}>{tr("Delete")}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Holidays (academy closed — no classes) ── */}
        <div className="csc-card" data-tour="schedule-holidays">
          <div className="csc-card-head">
            <h2 className="csc-h2"><span className="csc-h-icon" aria-hidden="true">🎉</span>{tr("Holidays")}</h2>
          </div>
          <p className="csc-hint">
            {tr("Mark days your academy is closed. Students see them on their schedule and no class shows on those days.")}
          </p>

          {/* Single day vs a whole date range (e.g. a Diwali week). */}
          <div className="csc-seg" role="group" aria-label={tr("Holiday type")}>
            <button type="button" className="csc-seg-btn" aria-pressed={holMode === 'single'}
              onClick={() => { setHolMode('single'); setHolErr(''); }}>{tr("Single day")}</button>
            <button type="button" className="csc-seg-btn" aria-pressed={holMode === 'range'}
              onClick={() => { setHolMode('range'); setHolErr(''); }}>{tr("Date range")}</button>
          </div>

          <form onSubmit={addHoliday} className="csc-hol-form" data-mode={holMode}>
            <div className="ui-field">
              <label className="ui-label" htmlFor="csc-hol-from">{holMode === 'range' ? 'From' : 'Date'}</label>
              <input id="csc-hol-from" className="ui-input" type="date" value={holForm.date}
                onChange={e => setHolForm(f => ({ ...f, date: e.target.value }))} />
            </div>
            {holMode === 'range' && (
              <div className="ui-field">
                <label className="ui-label" htmlFor="csc-hol-to">{tr("To")}</label>
                <input id="csc-hol-to" className="ui-input" type="date" value={holForm.end} min={holForm.date || undefined}
                  onChange={e => setHolForm(f => ({ ...f, end: e.target.value }))} />
              </div>
            )}
            <div className="ui-field csc-hol-reason">
              <label className="ui-label" htmlFor="csc-hol-label">{tr("Reason (optional)")}</label>
              <input id="csc-hol-label" className="ui-input" type="text" placeholder={tr("e.g. Diwali, Public holiday")}
                value={holForm.label} maxLength={80}
                onChange={e => setHolForm(f => ({ ...f, label: e.target.value }))} />
            </div>
            <button type="submit" className="ui-btn ui-btn-primary csc-hol-submit" disabled={holSaving}>
              {holSaving ? 'Adding…' : (holMode === 'range' ? '＋ Add holidays' : '＋ Add holiday')}
            </button>
          </form>
          {holErr && <div className="ui-alert ui-alert-error">⚠️ {holErr}</div>}

          {holidays.length === 0 ? (
            <p className="csc-hint csc-hol-empty">{tr("No holidays marked yet.")}</p>
          ) : (
            <div className="csc-hols">
              {holidays.map(h => (
                <span key={h._id} className="csc-hol">
                  <span className="csc-hol-date">{fmtHolidayDate(h.date)}</span>
                  {h.label && <span className="csc-hol-label">{h.label}</span>}
                  <button type="button" className="csc-hol-x" onClick={() => removeHoliday(h)} title={tr("Remove")} aria-label={tr("Remove holiday")}>✕</button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

import { t as tr } from '../../i18n/LanguageContext';
