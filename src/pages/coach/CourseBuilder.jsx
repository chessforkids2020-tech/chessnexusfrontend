// pages/coach/CourseBuilder.jsx
// Coach Course / Curriculum Builder ("syllabus"). A course is an ordered list of
// lessons; each lesson is one of the coach's own studies (UserStudy — public OR
// private). Enrolled students get read access to private course studies and walk
// them in order, marking each "studied" to unlock the next. See routes/courses.js.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import '../../css/coach-ui.css';
import '../../css/coach-courses.css';
import { t as tr } from '../../i18n/LanguageContext';

export default function CourseBuilder() {
  const [courses, setCourses] = useState([]);
  const [limits, setLimits] = useState({ subscribed: true, maxCourses: null, maxLessons: null });
  const [, setStudents] = useState([]); // loaded with the rest; not shown on this page
  const [myStudies, setMyStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newCourse, setNewCourse] = useState({ title: '', description: '' });
  const [creating, setCreating] = useState(false);

  const [selected, setSelected] = useState(null);
  const [editingCourse, setEditingCourse] = useState(false);   // course-header edit form
  const [courseForm, setCourseForm] = useState({ title: '', description: '' });
  const [savingCourse, setSavingCourse] = useState(false);
  const [lessonMode, setLessonMode] = useState('study'); // 'study' | 'video' | 'masterGame' | 'endgame'
  const [pickStudyId, setPickStudyId] = useState('');
  const [pickChapterId, setPickChapterId] = useState(''); // '' = whole study
  const [studySource, setStudySource] = useState('mine');  // 'mine' | 'public' | 'nexus'
  const [studySearch, setStudySearch] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [addingLesson, setAddingLesson] = useState(false);
  const [lessonErr, setLessonErr] = useState('');

  // Master game picker (searches the public master-games API).
  //
  // Searching by player name only was too blunt for building a course: a coach
  // teaching the Sicilian wants Sicilian games, not to remember which players
  // played it. The API already supported family + opening filters — the same
  // two-level pair the Master Games page uses — they were simply never offered
  // here.
  const [mgQuery, setMgQuery] = useState('');
  const [mgResults, setMgResults] = useState([]);
  const [mgSearching, setMgSearching] = useState(false);
  const [mgFamilies, setMgFamilies] = useState([]);     // major openings
  const [mgFamily, setMgFamily] = useState('');
  const [mgVariations, setMgVariations] = useState([]); // variations within one
  const [mgOpening, setMgOpening] = useState('');
  const [mgSearched, setMgSearched] = useState(false);  // so "no results" only shows after a search

  // Load the opening list once, when the coach first opens this tab.
  useEffect(() => {
    if (lessonMode !== 'masterGame' || mgFamilies.length) return;
    api.get('/api/master-games/filters')
      .then(r => setMgFamilies(r.data?.families || []))
      .catch(() => {});
  }, [lessonMode, mgFamilies.length]);

  // Variations belong to a family, so reload them whenever the family changes.
  useEffect(() => {
    setMgOpening('');
    if (!mgFamily) { setMgVariations([]); return; }
    api.get(`/api/master-games/variations?family=${encodeURIComponent(mgFamily)}`)
      .then(r => setMgVariations(r.data?.variations || []))
      .catch(() => setMgVariations([]));
  }, [mgFamily]);
  // Endgame picker. Source 'free' = public endgames collection; source 'premium'
  // = admin premium endgame trainer picks (subscribed coaches only, free for their
  // enrolled students within the course).
  const [egSource, setEgSource] = useState('free'); // 'free' | 'premium'
  const [egFamilies, setEgFamilies] = useState([]);   // [{key,label}]
  const [egFamily, setEgFamily] = useState('');
  const [egPositions, setEgPositions] = useState([]); // positions in the chosen family
  const [egLoading, setEgLoading] = useState(false);
  const [egPremium, setEgPremium] = useState(null); // { fam: [picks] } cache for premium picks

  const [enrollGroupIds, setEnrollGroupIds] = useState([]); // batches selected to enroll
  const [enrollMsg, setEnrollMsg] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // Real named batches (multi-group; a student can be in many). Created/managed
  // on the dedicated Batches page (/coach/batches); here they're only used to
  // enroll a whole batch into a course.
  const [groups, setGroups] = useState([]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [c, s, st, g] = await Promise.all([
        api.get('/api/coach/courses'),
        api.get('/api/coach/students'),
        api.get('/api/coach/courses-my-studies'),
        api.get('/api/coach/groups'),
      ]);
      setCourses(c.data?.courses || []);
      if (c.data?.limits) setLimits(c.data.limits);
      setStudents(s.data?.students || []);
      setMyStudies(st.data?.studies || []);
      setGroups(g.data?.groups || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load courses.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadAll(); }, []); // eslint-disable-line

  const openCourse = async (courseId) => {
    setLessonErr(''); setEnrollMsg(''); setPickStudyId(''); setEnrollGroupIds([]);
    setEditingCourse(false);
    try {
      const r = await api.get(`/api/coach/courses/${courseId}`);
      setSelected(r.data?.course || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not open course.');
    }
  };

  const startEditCourse = () => {
    setCourseForm({ title: selected.title || '', description: selected.description || '' });
    setEditingCourse(true);
  };

  const saveCourse = async () => {
    if (!courseForm.title.trim()) return;
    setSavingCourse(true);
    try {
      const r = await api.patch(`/api/coach/courses/${selected._id}`, {
        title: courseForm.title.trim(),
        description: courseForm.description,
      });
      setSelected(r.data?.course || selected);
      setEditingCourse(false);
      await loadAll();  // refresh the list so the renamed title shows there too
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save course.');
    } finally {
      setSavingCourse(false);
    }
  };

  const deleteCourse = async () => {
    if (!window.confirm(
      tr("Delete \"{title}\"?\\n\\n", { title: selected.title }) +
      `It disappears from your courses and from students' syllabus. ` +
      `Enrollment and progress records are kept.`
    )) return;
    try {
      await api.delete(`/api/coach/courses/${selected._id}`);
      setSelected(null);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not delete course.');
    }
  };

  const createCourse = async (e) => {
    e.preventDefault();
    if (!newCourse.title.trim()) return;
    setCreating(true);
    try {
      const r = await api.post('/api/coach/courses', newCourse);
      setNewCourse({ title: '', description: '' });
      await loadAll();
      if (r.data?.course?._id) openCourse(r.data.course._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create course.');
    } finally {
      setCreating(false);
    }
  };

  // Load studies for the picker by source (mine | nexus) + optional search.
  const loadStudies = async (source = studySource, search = studySearch) => {
    try {
      const r = await api.get('/api/coach/courses-my-studies', { params: { source, search } });
      setMyStudies(r.data?.studies || []);
    } catch { setMyStudies([]); }
    setPickStudyId(''); setPickChapterId('');
  };

  const addLesson = async () => {
    if (!pickStudyId) return;
    // A Nexus (official) study is always added one chapter at a time.
    if (studySource === 'nexus' && !pickChapterId) return;
    setLessonErr('');
    setAddingLesson(true);
    try {
      await api.post(`/api/coach/courses/${selected._id}/lessons`, {
        studyId: pickStudyId,
        source: studySource,
        ...(pickChapterId ? { chapterId: pickChapterId } : {})
      });
      setPickStudyId(''); setPickChapterId('');
      await openCourse(selected._id);
      await loadAll();
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not add lesson.');
    } finally {
      setAddingLesson(false);
    }
  };

  const addVideoLesson = async () => {
    if (!videoUrl.trim()) return;
    setLessonErr('');
    setAddingLesson(true);
    try {
      await api.post(`/api/coach/courses/${selected._id}/lessons/video`, {
        videoUrl: videoUrl.trim(), title: videoTitle.trim(),
      });
      setVideoUrl(''); setVideoTitle('');
      await openCourse(selected._id);
      await loadAll();
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not add video.');
    } finally {
      setAddingLesson(false);
    }
  };

  // ── Master game lesson ──
  const searchMasterGames = async () => {
    // Any ONE filter is enough — player, opening, or a specific variation. A
    // coach building an opening course should not have to name a player.
    if (!mgQuery.trim() && !mgFamily && !mgOpening) return;
    setMgSearching(true);
    try {
      const qs = new URLSearchParams({ limit: '20' });
      if (mgQuery.trim()) qs.set('player', mgQuery.trim());
      if (mgFamily) qs.set('family', mgFamily);
      // `opening` is the variation; it already implies the family, but sending
      // both keeps the query specific if the same variation name appears twice.
      if (mgOpening) qs.set('opening', mgOpening);
      const r = await api.get(`/api/master-games/?${qs.toString()}`);
      setMgResults(r.data?.games || []);
    } catch { setMgResults([]); } finally { setMgSearching(false); setMgSearched(true); }
  };
  const addMasterGameLesson = async (masterGameId) => {
    setLessonErr('');
    setAddingLesson(true);
    try {
      await api.post(`/api/coach/courses/${selected._id}/lessons/master-game`, { masterGameId });
      setMgQuery(''); setMgResults([]);
      await openCourse(selected._id);
      await loadAll();
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not add game.');
    } finally { setAddingLesson(false); }
  };

  // ── Free endgame lesson ──
  const API_BASE = import.meta.env.VITE_API_URL || '';
  // Load the FREE public endgames collection families.
  const loadFreeEndgameFamilies = async () => {
    try {
      const r = await fetch(`${API_BASE}/api/public/endgames/index.json`).then(x => x.json());
      // index.json shape: array of families or {families:[...]}. Normalize to {key,label}.
      const fams = Array.isArray(r) ? r : (r.families || []);
      return fams.map(f => (typeof f === 'string' ? { key: f, label: f } : { key: f.key || f.family || f.id, label: f.label || f.name || f.key || f.family }));
    } catch { return []; }
  };
  // Load the PREMIUM admin endgame trainer picks (subscribed coaches only),
  // grouped into families the same shape as the free source.
  const loadPremiumEndgames = async () => {
    if (egPremium) return egPremium;
    try {
      const r = await api.get('/api/endgame-trainer/positions');
      const fams = r.data?.families || {};
      setEgPremium(fams);
      return fams;
    } catch { setEgPremium({}); return {}; }
  };
  const loadEndgameFamilies = async () => {
    if (egFamilies.length > 0) return;
    setEgFamilies(await loadFreeEndgameFamilies());
  };
  // Switch source; reload the family list for that source.
  const switchEgSource = async (src) => {
    setEgSource(src);
    setEgFamily('');
    setEgPositions([]);
    if (src === 'premium') {
      const fams = await loadPremiumEndgames();
      const FAM_LABEL = { pawn: tr('Pawn'), knight: tr('Knight'), bishop: tr('Bishop'), bishop_knight: tr('Bishop + Knight'), rook: tr('Rook'), queen: tr('Queen'), queen_rook: tr('Queen + Rook'), other_mixed: tr('Mixed') };
      setEgFamilies(Object.keys(fams).map(k => ({ key: k, label: FAM_LABEL[k] || k })));
    } else {
      setEgFamilies(await loadFreeEndgameFamilies());
    }
  };
  const loadEndgamePositions = async (family) => {
    setEgFamily(family);
    setEgPositions([]);
    if (!family) return;
    if (egSource === 'premium') {
      const fams = egPremium || await loadPremiumEndgames();
      setEgPositions((fams[family] || []).filter(p => p && p.fen).slice(0, 200));
      return;
    }
    setEgLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/public/endgames/${encodeURIComponent(family)}.json`).then(x => x.json());
      const list = Array.isArray(r) ? r : (r.positions || r.items || []);
      setEgPositions(list.filter(p => p && p.fen).slice(0, 200));
    } catch { setEgPositions([]); } finally { setEgLoading(false); }
  };
  const addEndgameLesson = async (pos) => {
    setLessonErr('');
    setAddingLesson(true);
    try {
      const title = pos.white || pos.black
        ? `${pos.white || tr('White')} vs ${pos.black || tr('Black')}${pos.year ? ` (${pos.year})` : ''}`
        : (pos.title || 'Endgame position');
      // Premium picks are added by id (server trusts its stored FEN + gates to paid).
      const body = egSource === 'premium'
        ? { pickId: pos._id, family: egFamily, title }
        : { fen: pos.fen, family: egFamily, title };
      await api.post(`/api/coach/courses/${selected._id}/lessons/endgame`, body);
      await openCourse(selected._id);
      await loadAll();
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not add position.');
    } finally { setAddingLesson(false); }
  };

  const deleteLesson = async (lessonIndex) => {
    if (!window.confirm(tr('Remove this lesson from the course?'))) return;
    try {
      await api.delete(`/api/coach/courses/${selected._id}/lessons/${lessonIndex}`);
      await openCourse(selected._id);
      await loadAll();
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not remove lesson.');
    }
  };

  const moveLesson = async (lessonIndex, dir) => {
    const lessons = [...(selected.lessons || [])].sort((a, b) => a.lessonIndex - b.lessonIndex);
    const pos = lessons.findIndex(l => l.lessonIndex === lessonIndex);
    const swap = pos + dir;
    if (swap < 0 || swap >= lessons.length) return;
    [lessons[pos], lessons[swap]] = [lessons[swap], lessons[pos]];
    const order = lessons.map(l => l._id);
    try {
      await api.patch(`/api/coach/courses/${selected._id}/lessons/reorder`, { order });
      await openCourse(selected._id);
    } catch (err) {
      setLessonErr(err.response?.data?.message || 'Could not reorder.');
    }
  };

  const toggleEnrollGroup = (id) =>
    setEnrollGroupIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  // Enroll every selected batch into the course. Each batch is enrolled via the
  // existing (idempotent) endpoint, so a course can hold students from many batches.
  const enroll = async () => {
    if (enrollGroupIds.length === 0) return;
    setEnrollMsg('');
    setEnrolling(true);
    try {
      let totalStudents = 0, totalNew = 0, batches = 0;
      for (const gid of enrollGroupIds) {
        const r = await api.post(`/api/coach/courses/${selected._id}/enroll`, { groupId: gid });
        totalStudents += r.data.enrolled || 0;
        totalNew += r.data.newlyEnrolled || 0;
        batches += 1;
      }
      setEnrollMsg(tr("Enrolled {batches} batch{v1} · {totalStudents} student(s) ({totalNew} new).", { batches: batches, v1: batches === 1 ? '' : 'es', totalStudents: totalStudents, totalNew: totalNew }));
      setEnrollGroupIds([]);
      await loadAll();
    } catch (err) {
      setEnrollMsg(err.response?.data?.message || 'Could not enroll.');
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) {
    return (
      <section className="ui-theme ui-page crs">
        <div className="crs-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>
      </section>
    );
  }

  const sortedLessons = (selected?.lessons || []).slice().sort((a, b) => a.lessonIndex - b.lessonIndex);
  // Nexus (official) studies must be added one chapter at a time — no "whole study".
  const isNexus = studySource === 'nexus';
  const lessonIcon = (kind) => (kind === 'video' ? '🎥' : kind === 'masterGame' ? '👑' : kind === 'endgame' ? '🏁' : '📖');
  // Segmented-button helper: the pressed one is the current choice.
  const seg = (on) => ({ className: 'crs-seg-btn', 'aria-pressed': on });

  return (
    <section className="ui-theme ui-page crs">
      <div className="ui-container crs-wrap">
        <header className="crs-top">
          <div className="crs-top-text">
            <h1 className="crs-h1">
              <span className="crs-h1-icon" aria-hidden="true">📚</span>
              {tr("Courses")}
              <button type="button" className="cui-icon-btn crs-help-btn"
                aria-label={tr("How courses work")}
                title={tr("How courses work")}
                aria-expanded={showHelp}
                onClick={() => setShowHelp(h => !h)}>?</button>
            </h1>
            <p className="crs-sub">{tr("Build a syllabus from your studies. Students work through them in order.")}</p>
          </div>
          {/* No "← Dashboard" button: the coach sidebar already has Dashboard. */}
        </header>

        {error && <div className="ui-alert ui-alert-error">⚠️ {error}</div>}

        {/* How batches + enrollment work — toggled by the ? next to the header */}
        {showHelp && (
          <div className="crs-help">
            <div className="crs-help-head">
              <strong className="crs-strong">{tr("💡 How students join a course")}</strong>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setShowHelp(false)}>{tr("Close ✕")}</button>
            </div>
            <ol className="crs-steps">
              <li className="crs-step">
                <strong className="crs-strong">{tr("Make a batch.")}</strong> {tr("On the")} <Link className="ui-link" to="/coach/batches">{tr("Batches")}</Link> {tr("page,")}
                {' '}{tr("create a batch (e.g.")} <em>{tr("Batch A")}</em>{tr(") and tick the students who belong to it. A student can be in")}
                <strong className="crs-strong"> {tr("several batches")}</strong> {tr("at once.")}
              </li>
              <li className="crs-step">
                <strong className="crs-strong">{tr("Build the course")}</strong> {tr("— add your studies and YouTube videos as lessons, in order.")}
              </li>
              <li className="crs-step">
                <strong className="crs-strong">{tr("Enroll batches.")}</strong> {tr("Open the course → tick")} <strong className="crs-strong">{tr("one or more batches")}</strong> →
                <strong className="crs-strong"> {tr("Enroll selected batches")}</strong>{tr(". You can add more batches to the same course any time.")}
                {' '}This is what actually gives those students access.
              </li>
              <li className="crs-step">
                {tr("Students then see it under")} <strong className="crs-strong">{tr("My Coach → 📚 My Syllabus")}</strong> {tr("and work through the")}
                {' '}{tr("lessons one by one. Private studies are visible")} <strong className="crs-strong">{tr("only")}</strong> {tr("to enrolled students.")}
              </li>
            </ol>
          </div>
        )}

        <div className="crs-layout">
          {/* LEFT: create + course list */}
          <div className="crs-col">
            {(() => {
              const atCourseCap = limits.maxCourses != null && courses.length >= limits.maxCourses;
              return (
                <form onSubmit={createCourse} className="crs-card">
                  <h2 className="crs-h2">
                    <span className="crs-h-icon" aria-hidden="true">➕</span>
                    {tr("New course")}
                    {limits.maxCourses != null && <span className="crs-count">{courses.length}/{limits.maxCourses}</span>}
                  </h2>
                  {atCourseCap ? (
                    <p className="crs-hint">
                      {tr("You've reached the free limit of")} {limits.maxCourses} {tr("courses.")}{' '}
                      <Link className="ui-link" to="/coach/subscription">{tr("Subscribe")}</Link> {tr("for unlimited courses.")}
                    </p>
                  ) : (
                    <>
                      <input className="ui-input" aria-label={tr("Course title")} placeholder={tr("Course title (e.g. Beginner → 1200)")}
                        value={newCourse.title} onChange={e => setNewCourse({ ...newCourse, title: e.target.value })} />
                      <textarea className="ui-textarea" aria-label={tr("Description (optional)")} placeholder={tr("Description (optional)")} rows={2}
                        value={newCourse.description} onChange={e => setNewCourse({ ...newCourse, description: e.target.value })} />
                      <button type="submit" className="ui-btn ui-btn-primary" disabled={creating || !newCourse.title.trim()}>
                        {creating ? tr('Creating…') : tr('Create course')}
                      </button>
                    </>
                  )}
                </form>
              );
            })()}

            <div className="crs-card">
              <h2 className="crs-h2">
                <span className="crs-h-icon" aria-hidden="true">🗂</span>
                {tr("Your courses")}
              </h2>
              {courses.length === 0 && <p className="crs-hint">{tr("No courses yet.")}</p>}
              <div className="crs-course-list">
                {courses.map(c => (
                  <button
                    type="button"
                    key={c._id}
                    className="crs-course"
                    aria-current={selected?._id === c._id ? 'true' : undefined}
                    onClick={() => openCourse(c._id)}
                  >
                    <span className="crs-course-title">{c.title}</span>
                    <span className="crs-course-meta">
                      {c.lessonCount} {tr("lesson")}{c.lessonCount === 1 ? '' : 's'} · {c.enrollmentCount} {tr("student")}{c.enrollmentCount === 1 ? '' : 's'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: selected course */}
          <div className="crs-col">
            {!selected && (
              <div className="crs-card ui-empty">
                <div className="ui-empty-icon" aria-hidden="true">📚</div>
                <div className="ui-empty-title">{tr("Select or create a course to add lessons.")}</div>
              </div>
            )}
            {selected && (
              <>
                <div className="crs-card">
                  {editingCourse ? (
                    <div className="crs-form">
                      <div className="ui-field">
                        <label className="ui-label" htmlFor="crs-edit-title">{tr("Course title")}</label>
                        <input id="crs-edit-title" className="ui-input" value={courseForm.title}
                          onChange={e => setCourseForm(f => ({ ...f, title: e.target.value }))}
                          placeholder={tr("Course title")} maxLength={200} />
                      </div>
                      <div className="ui-field">
                        <label className="ui-label" htmlFor="crs-edit-desc">{tr("Description (optional)")}</label>
                        <textarea id="crs-edit-desc" className="ui-textarea" rows={3} value={courseForm.description}
                          onChange={e => setCourseForm(f => ({ ...f, description: e.target.value }))}
                          placeholder={tr("Description (optional)")} maxLength={2000} />
                      </div>
                      <div className="crs-actions">
                        <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setEditingCourse(false)} disabled={savingCourse}>
                          {tr("Cancel")}
                        </button>
                        <button type="button" className="ui-btn ui-btn-primary" onClick={saveCourse}
                          disabled={savingCourse || !courseForm.title.trim()}>
                          {savingCourse ? tr('Saving…') : tr('Save')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="crs-course-head">
                      <div className="crs-course-head-text">
                        <h2 className="crs-course-name">{selected.title}</h2>
                        {selected.description && <p className="crs-hint crs-desc">{selected.description}</p>}
                      </div>
                      <div className="crs-course-tools">
                        <Link className="ui-btn ui-btn-secondary ui-btn-sm" to={`/coach/courses/${selected._id}/progress`}>{tr("📊 Progress")}</Link>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={startEditCourse}>{tr("✏️ Edit")}</button>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm crs-danger" onClick={deleteCourse}>{tr("🗑 Delete")}</button>
                      </div>
                    </div>
                  )}

                  {groups.length > 0 ? (
                    <div className="crs-enroll">
                      <div className="crs-label">{tr("Enroll one or more batches into this course:")}</div>
                      <div className="crs-pills">
                        {groups.map(g => {
                          const on = enrollGroupIds.includes(g._id);
                          return (
                            <label key={g._id} className="crs-pill" data-on={on ? '1' : undefined}>
                              <input type="checkbox" className="crs-pill-input" checked={on} onChange={() => toggleEnrollGroup(g._id)} />
                              <span>{on ? '✓ ' : ''}{g.name} ({g.memberCount})</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        className="ui-btn ui-btn-primary ui-btn-sm crs-enroll-btn"
                        onClick={enroll}
                        disabled={enrollGroupIds.length === 0 || enrolling}
                      >
                        {enrolling
                          ? 'Enrolling…'
                          : enrollGroupIds.length <= 1
                            ? 'Enroll selected batch'
                            : tr("Enroll {length} selected batches", { length: enrollGroupIds.length })}
                      </button>
                    </div>
                  ) : (
                    <p className="crs-hint">
                      {tr("No batches yet — create one on the")} <Link className="ui-link" to="/coach/batches">{tr("Batches")}</Link> {tr("page, then enroll it here.")}
                    </p>
                  )}
                  {enrollMsg && <div className="ui-alert ui-alert-info">{enrollMsg}</div>}
                </div>

                <div className="crs-card">
                  <h2 className="crs-h2">
                    <span className="crs-h-icon" aria-hidden="true">🧭</span>
                    {tr("Lessons (your studies, in order)")}
                    {limits.maxLessons != null && <span className="crs-count">{sortedLessons.length}/{limits.maxLessons}</span>}
                  </h2>
                  {sortedLessons.length === 0 && <p className="crs-hint">{tr("No lessons yet — add a study below.")}</p>}
                  <ol className="crs-lessons">
                    {sortedLessons.map((l, i) => (
                      <li key={l.lessonIndex} className="crs-lesson">
                        <span className="crs-lesson-idx">{l.lessonIndex}</span>
                        <span className="crs-lesson-title">
                          <span aria-hidden="true">{lessonIcon(l.kind)}</span> {l.title}
                        </span>
                        <span className="crs-lesson-tools">
                          <button type="button" className="crs-icon-btn" disabled={i === 0} onClick={() => moveLesson(l.lessonIndex, -1)} aria-label={tr("Move up")}>↑</button>
                          <button type="button" className="crs-icon-btn" disabled={i === sortedLessons.length - 1} onClick={() => moveLesson(l.lessonIndex, 1)} aria-label={tr("Move down")}>↓</button>
                          <button type="button" className="crs-icon-btn" data-tone="danger" onClick={() => deleteLesson(l.lessonIndex)} aria-label={tr("Remove lesson")}>✕</button>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                {limits.maxLessons != null && sortedLessons.length >= limits.maxLessons ? (
                  <div className="crs-card">
                    <h2 className="crs-h2"><span className="crs-h-icon" aria-hidden="true">➕</span>{tr("Add a lesson")}</h2>
                    <p className="crs-hint">
                      {tr("This course has reached the free limit of")} {limits.maxLessons} {tr("lessons.")}{' '}
                      <Link className="ui-link" to="/coach/subscription">{tr("Subscribe")}</Link> {tr("for unlimited lessons per course.")}
                    </p>
                  </div>
                ) : (
                  <div className="crs-card">
                    <h2 className="crs-h2"><span className="crs-h-icon" aria-hidden="true">➕</span>{tr("Add a lesson")}</h2>
                    {lessonErr && <div className="ui-alert ui-alert-error">⚠️ {lessonErr}</div>}

                    {/* Lesson type */}
                    <div className="crs-types" role="group" aria-label={tr("Lesson type")}>
                      <button type="button" className="crs-type" aria-pressed={lessonMode === 'study'}
                        onClick={() => { setLessonMode('study'); setLessonErr(''); }}>{tr("📖 Study")}</button>
                      <button type="button" className="crs-type" aria-pressed={lessonMode === 'video'}
                        onClick={() => { setLessonMode('video'); setLessonErr(''); }}>{tr("🎥 Video")}</button>
                      <button type="button" className="crs-type" aria-pressed={lessonMode === 'masterGame'}
                        onClick={() => { setLessonMode('masterGame'); setLessonErr(''); }}>{tr("👑 Master Game")}</button>
                      <button type="button" className="crs-type" aria-pressed={lessonMode === 'endgame'}
                        onClick={() => { setLessonMode('endgame'); setLessonErr(''); loadEndgameFamilies(); }}>{tr("🏁 Endgame")}</button>
                    </div>

                    {lessonMode === 'study' && (
                      <div className="crs-pane">
                        {/* Source: my studies · any public study · the official Nexus studies */}
                        <div className="crs-seg" role="group" aria-label={tr("Study source")}>
                          <button type="button" {...seg(studySource === 'mine')}
                            onClick={() => { setStudySource('mine'); loadStudies('mine', studySearch); }}>{tr("My studies")}</button>
                          <button type="button" {...seg(studySource === 'public')}
                            onClick={() => { setStudySource('public'); loadStudies('public', studySearch); }}>{tr("🌐 Public studies")}</button>
                          <button type="button" {...seg(studySource === 'nexus')}
                            onClick={() => { setStudySource('nexus'); loadStudies('nexus', studySearch); }}>{tr("✦ Nexus studies")}</button>
                        </div>
                        <input className="ui-input" aria-label={tr("Search studies by name…")} placeholder={tr("Search studies by name…")}
                          value={studySearch}
                          onChange={e => setStudySearch(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') loadStudies(studySource, studySearch); }} />

                        {myStudies.length === 0 ? (
                          <p className="crs-hint">
                            {studySource === 'nexus' ? 'No Nexus studies found.'
                              : studySource === 'public' ? 'No public studies found.'
                              : <>{tr("You have no studies yet.")} <Link className="ui-link" to="/my-studies">{tr("Create a study")}</Link> first.</>}
                          </p>
                        ) : (
                          <>
                            <select className="ui-select" aria-label={tr("Pick a study…")} value={pickStudyId}
                              onChange={e => { setPickStudyId(e.target.value); setPickChapterId(''); }}>
                              <option value="">{tr("Pick a study…")}</option>
                              {myStudies.map(s => (
                                <option key={s._id} value={s._id}>
                                  {s.name}{s.isPublic ? '' : ' (private)'}
                                  {studySource === 'public' && s.username ? tr(" · by {username}", { username: s.username }) : ''}
                                  {' · '}{s.chapters?.length || 0} {tr("ch.")}
                                </option>
                              ))}
                            </select>

                            {/* Whole study OR a single chapter. Nexus studies are always one chapter. */}
                            {pickStudyId && (() => {
                              const st = myStudies.find(s => s._id === pickStudyId);
                              const chs = st?.chapters || [];
                              return (
                                <select className="ui-select" aria-label={tr("Chapter")} value={pickChapterId} onChange={e => setPickChapterId(e.target.value)}>
                                  <option value="">
                                    {isNexus ? tr('— Pick a chapter —') : tr("📚 Whole study ({length} chapters)", { length: chs.length })}
                                  </option>
                                  {chs.map(c => (
                                    <option key={c._id} value={c._id}>
                                      — {c.name}{c.puzzleCount != null ? ` (${c.puzzleCount} positions)` : ''}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}

                            {isNexus && pickStudyId && !pickChapterId && (
                              <p className="crs-hint">{tr("Pick a chapter to add it as a lesson.")}</p>
                            )}

                            <button type="button" className="ui-btn ui-btn-primary crs-self-start"
                              onClick={addLesson}
                              disabled={!pickStudyId || (isNexus && !pickChapterId) || addingLesson}>
                              {addingLesson ? tr('Adding…') : pickChapterId ? tr('Add chapter') : tr('Add study')}
                            </button>
                          </>
                        )}
                        <p className="crs-note">
                          {tr("Add a whole study or a single chapter. Your private studies become visible to enrolled students automatically.")}
                        </p>
                      </div>
                    )}

                    {lessonMode === 'video' && (
                      <div className="crs-pane">
                        <input className="ui-input" aria-label={tr("Video title")} placeholder={tr("Video title (e.g. How pins work)")}
                          value={videoTitle} onChange={e => setVideoTitle(e.target.value)} />
                        <div className="crs-inline">
                          <input className="ui-input crs-grow" aria-label={tr("YouTube link")}
                            placeholder={tr("YouTube link (https://youtu.be/… )")}
                            value={videoUrl} onChange={e => setVideoUrl(e.target.value)} />
                          <button type="button" className="ui-btn ui-btn-primary" onClick={addVideoLesson} disabled={!videoUrl.trim() || addingLesson}>
                            {addingLesson ? tr('Adding…') : tr('Add video')}
                          </button>
                        </div>
                        <p className="crs-note">
                          {tr("Paste a YouTube link — the video plays embedded inside the student's syllabus.")}
                        </p>
                      </div>
                    )}

                    {lessonMode === 'masterGame' && (
                      <div className="crs-pane">
                        {/* Opening filters: a major opening, then a variation.
                            Either can be used on its own, with or without a player. */}
                        <div className="crs-two">
                          <select className="ui-select" aria-label={tr("Opening")} value={mgFamily} onChange={e => setMgFamily(e.target.value)}>
                            <option value="">{tr("All openings")}</option>
                            {mgFamilies.map(f => <option key={f} value={f}>{f}</option>)}
                          </select>
                          <select
                            className="ui-select"
                            aria-label={tr("Variation")}
                            value={mgOpening}
                            onChange={e => setMgOpening(e.target.value)}
                            disabled={!mgFamily || mgVariations.length === 0}
                            title={mgFamily ? tr('Narrow to one variation') : tr('Choose an opening first')}
                          >
                            <option value="">
                              {mgFamily ? tr("All {mgFamily} variations", { mgFamily: mgFamily }) : tr('All variations')}
                            </option>
                            {mgVariations.map(v => <option key={v} value={v}>{v}</option>)}
                          </select>
                        </div>

                        <div className="crs-inline">
                          <input className="ui-input crs-grow" aria-label={tr("Player name")}
                            placeholder={tr("Player name (optional, e.g. Kasparov)")}
                            value={mgQuery}
                            onChange={e => setMgQuery(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') searchMasterGames(); }} />
                          <button type="button" className="ui-btn ui-btn-primary"
                            onClick={searchMasterGames}
                            disabled={(!mgQuery.trim() && !mgFamily && !mgOpening) || mgSearching}>
                            {mgSearching ? tr('Searching…') : tr('Search')}
                          </button>
                        </div>
                        {mgResults.length > 0 && (
                          <div className="crs-results">
                            {mgResults.map(g => (
                              <div key={g._id} className="crs-result">
                                <span className="crs-result-text">
                                  {g.white} vs {g.black}{g.year ? ` · ${g.year}` : ''}{g.result ? ` · ${g.result}` : ''}
                                </span>
                                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={addingLesson} onClick={() => addMasterGameLesson(g._id)}>{tr("Add")}</button>
                              </div>
                            ))}
                          </div>
                        )}
                        {mgSearched && !mgSearching && mgResults.length === 0 && (
                          <p className="crs-hint">{tr("No games matched. Try a broader opening, or clear the player name.")}</p>
                        )}
                        <p className="crs-note">
                          Master games are free professional games — students replay them move by move.
                          Filter by opening to build a themed course, or search a player for their classics.
                        </p>
                      </div>
                    )}

                    {lessonMode === 'endgame' && (
                      <div className="crs-pane">
                        {/* Source: free public collection vs premium admin trainer (paid coaches) */}
                        <div className="crs-seg" role="group" aria-label={tr("Endgame source")}>
                          <button type="button" {...seg(egSource === 'free')} onClick={() => switchEgSource('free')}>{tr("Free collection")}</button>
                          {limits.subscribed ? (
                            <button type="button" {...seg(egSource === 'premium')} onClick={() => switchEgSource('premium')}>{tr("⭐ Premium endgames")}</button>
                          ) : (
                            <button type="button" className="crs-seg-btn" disabled title={tr("Subscribe to add premium endgames")}>{tr("🔒 Premium endgames")}</button>
                          )}
                        </div>
                        <select className="ui-select" aria-label={tr("Pick an endgame type…")} value={egFamily} onChange={e => loadEndgamePositions(e.target.value)}>
                          <option value="">{tr("Pick an endgame type…")}</option>
                          {egFamilies.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                        </select>
                        {egLoading ? (
                          <p className="crs-hint">{tr("Loading positions…")}</p>
                        ) : egPositions.length > 0 ? (
                          <div className="crs-results">
                            {egPositions.map((p, i) => (
                              <div key={i} className="crs-result">
                                <span className="crs-result-text">
                                  {p.white || p.black ? tr("{v0} vs {v1}", { v0: p.white || tr('White'), v1: p.black || tr('Black') }) : (p.title || tr('Position'))}
                                  {p.year ? ` · ${p.year}` : ''}{p.result ? ` · ${p.result}` : ''}
                                </span>
                                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={addingLesson} onClick={() => addEndgameLesson(p)}>{tr("Add")}</button>
                              </div>
                            ))}
                          </div>
                        ) : egFamily ? (
                          <p className="crs-hint">{tr("No positions in this type.")}</p>
                        ) : null}
                        <p className="crs-note">
                          {egSource === 'premium'
                            ? 'Premium endgames from the trainer — free for your enrolled students inside this course (no XP needed).'
                            : 'Free endgame positions from the collection — students study & replay them (no XP needed).'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
