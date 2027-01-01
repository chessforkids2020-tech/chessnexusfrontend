// pages/coach/CoachBatches.jsx
// Dedicated coach page to create and manage BATCHES (named groups of students,
// CoachGroup). A student can be in many batches. Batches are used elsewhere to
// enroll a whole cohort into a course or assign homework in one click.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import '../../css/coach-batches.css';

export default function CoachBatches() {
  const [students, setStudents] = useState([]);
  const [groups, setGroups] = useState([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [editing, setEditing] = useState(null); // batch being edited (member checklist)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const studentId = (s) => String(s.studentId?._id || s.studentId || '');
  const studentLabel = (s) => s.studentName || s.studentId?.displayName || s.studentId?.username || tr('Student');

  // Names of the students in a batch. The batch card used to show only a count,
  // so a coach had to open Edit and read a checkbox list to remember who was
  // actually in it — which is the one thing they look at a batch to find out.
  // No extra request: /api/coach/groups already returns studentIds, and the
  // roster is loaded alongside it.
  const memberNames = React.useMemo(() => {
    const byId = new Map(students.map(s => [studentId(s), studentLabel(s)]));
    const out = {};
    for (const g of groups) {
      out[g._id] = (g.studentIds || [])
        .map(id => byId.get(String(id)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
    }
    return out;
  }, [groups, students]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, g] = await Promise.all([
        api.get('/api/coach/students'),
        api.get('/api/coach/groups'),
      ]);
      setStudents(s.data?.students || []);
      setGroups(g.data?.groups || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load batches.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadAll(); }, []);

  const createGroup = async () => {
    const name = newGroupName.trim();
    if (!name) return;
    try {
      await api.post('/api/coach/groups', { name });
      setNewGroupName('');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create batch.');
    }
  };

  const deleteGroup = async (groupId) => {
    if (!window.confirm(tr('Delete this batch? (Students and their enrollments are unaffected.)'))) return;
    try {
      await api.delete(`/api/coach/groups/${groupId}`);
      if (editing?._id === groupId) setEditing(null);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete batch.');
    }
  };

  const toggleMember = (sid) => {
    setEditing(g => {
      const has = g.studentIds.some(x => String(x) === sid);
      return { ...g, studentIds: has ? g.studentIds.filter(x => String(x) !== sid) : [...g.studentIds, sid] };
    });
  };

  // Saves the batch being edited. Returns true when it is safe to close.
  const [savingMembers, setSavingMembers] = useState(false);
  const saveMembers = async () => {
    if (!editing) return true;
    setSavingMembers(true);
    try {
      await api.patch(`/api/coach/groups/${editing._id}`, { studentIds: editing.studentIds.map(String) });
      setEditing(null);
      await loadAll();
      return true;
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save batch.');
      return false;
    } finally {
      setSavingMembers(false);
    }
  };

  // Have the ticks changed since Edit was opened?
  const isDirty = () => {
    if (!editing) return false;
    const orig = groups.find(x => x._id === editing._id);
    const a = new Set((orig?.studentIds || []).map(String));
    const b = new Set(editing.studentIds.map(String));
    return a.size !== b.size || [...b].some(x => !a.has(x));
  };

  // "Done" (and opening another batch) SAVES instead of discarding. Coaches
  // with long student lists ticked names, pressed Done at the top, and lost
  // everything because "Save members" sat at the bottom of the list.
  const toggleEdit = async (g) => {
    if (editing && isDirty()) {
      const ok = await saveMembers();
      if (!ok) return;
      if (editing._id === g._id) return;      // Done on the open batch: saved + closed
    } else if (editing?._id === g._id) {
      setEditing(null);
      return;
    }
    setEditing({ ...g, studentIds: (g.studentIds || []).map(String) });
  };

  if (loading) {
    return (
      <section className="ui-theme ui-page cbt">
        <div className="cbt-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>
      </section>
    );
  }

  return (
    <section className="ui-theme ui-page cbt">
      <div className="ui-container ui-container-medium cbt-wrap">
        <header className="cbt-top">
          <h1 className="cbt-h1">
            <span className="cbt-h1-icon" aria-hidden="true">👥</span>
            {tr("Batches")}
          </h1>
          <p className="cbt-sub">{tr("Group your students into batches. Use them to enroll a whole batch into a course or assign homework in one click.")}</p>
        </header>

        {error && <div className="ui-alert ui-alert-error">⚠️ {error}</div>}

        <div className="cbt-card" data-tour="batches-new">
          <h2 className="cbt-h2">
            <span className="cbt-h-icon" aria-hidden="true">➕</span>
            {tr("New batch")}
          </h2>
          <div className="cbt-inline">
            <input className="ui-input cbt-grow" aria-label={tr("Batch name")} placeholder={tr("Batch name (e.g. Beginners · Batch A)")}
              value={newGroupName} onChange={e => setNewGroupName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') createGroup(); }} />
            <button type="button" className="ui-btn ui-btn-primary" onClick={createGroup} disabled={!newGroupName.trim()}>{tr("Add batch")}</button>
          </div>
          {students.length === 0 && (
            <p className="cbt-hint">
              {tr("Add students on the")} <Link className="ui-link" to="/coach/dashboard">{tr("Coach Dashboard")}</Link> {tr("first, then group them here.")}
            </p>
          )}
        </div>

        <div className="cbt-card">
          <h2 className="cbt-h2">
            <span className="cbt-h-icon" aria-hidden="true">🗂</span>
            {tr("Your batches")}
            {groups.length > 0 && <span className="cbt-count">{groups.length}</span>}
          </h2>
          {groups.length === 0 ? (
            <div className="ui-empty cbt-empty">
              <div className="ui-empty-icon" aria-hidden="true">👥</div>
              <div className="ui-empty-title">{tr("No batches yet. Create your first above.")}</div>
            </div>
          ) : (
            <div className="cbt-list">
              {groups.map((g, gi) => {
                const open = editing?._id === g._id;
                return (
                  <div key={g._id} className="cbt-group" data-open={open ? '1' : undefined} data-i={Math.min(gi, 5)}>
                    <div className="cbt-group-head">
                      <span className="cbt-avatar" aria-hidden="true">{(g.name || '?').trim().charAt(0).toUpperCase()}</span>
                      <span className="cbt-group-text">
                        <span className="cbt-group-name">{g.name}</span>
                        <span className="cbt-group-count">{g.memberCount} {tr("student")}{g.memberCount === 1 ? '' : 's'}</span>
                      </span>
                      <span className="cbt-group-tools">
                        <button type="button" className={`ui-btn ui-btn-sm ${open ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                          onClick={() => toggleEdit(g)} disabled={savingMembers}
                          aria-expanded={open}
                          title={open ? tr('Save and close') : undefined}>
                          {open ? (savingMembers ? tr('Saving…') : tr('Done')) : tr('Edit')}
                        </button>
                        <button type="button" className="cbt-icon-btn" onClick={() => deleteGroup(g._id)}
                          aria-label={tr("Delete batch")} title={tr("Delete batch")}>✕</button>
                      </span>
                    </div>

                    {/* Who is in this batch, at a glance. Hidden while editing — the
                        checkbox list below is showing the same thing. */}
                    {!open && (
                      (memberNames[g._id] || []).length > 0 ? (
                        <div className="cbt-names">
                          {memberNames[g._id].map((n, i) => (
                            <span key={i} className="cbt-name">{n}</span>
                          ))}
                        </div>
                      ) : (
                        <p className="cbt-hint">
                          {tr("No students yet — press")} <strong className="cbt-strong">{tr("Edit")}</strong> {tr("to add some.")}
                        </p>
                      )
                    )}

                    {open && (
                      <div className="cbt-members">
                        {students.length === 0 ? (
                          <p className="cbt-hint">{tr("No students to add yet.")}</p>
                        ) : (
                          <div className="cbt-checks">
                            {students.map(s => {
                              const sid = studentId(s);
                              const checked = editing.studentIds.some(x => String(x) === sid);
                              return (
                                <label key={sid} className="cbt-check" data-on={checked ? '1' : undefined}>
                                  <input type="checkbox" className="ui-checkbox" checked={checked} onChange={() => toggleMember(sid)} />
                                  <span className="cbt-check-name">{studentLabel(s)}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                        {/* Sticks to the bottom of the screen while the list scrolls,
                            so it is always in reach. Done (top) saves too. */}
                        <div className="cbt-save-bar">
                          <span className="cbt-save-text">
                            {tr("{n} selected", { n: editing.studentIds.length })}
                            {isDirty() && <span className="cbt-dirty"> · {tr('unsaved changes')}</span>}
                          </span>
                          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={saveMembers} disabled={savingMembers}>
                            {savingMembers ? tr('Saving…') : tr("Save members")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

import { t as tr } from '../../i18n/LanguageContext';
