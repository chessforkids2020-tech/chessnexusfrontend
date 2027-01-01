import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../../api';
import CoachChatFab from '../../components/coach/CoachChatFab';
import InlineBoardEditor from '../../components/PositionEditor/InlineBoardEditor';
import AssignmentReview from '../../components/coach/AssignmentReview';
import '../../css/coach-assignments.css';
import { t as tr } from '../../i18n/LanguageContext';

// Time options mirror the Study Test feature (UserTestTimeSelection).
const TEST_TIME_OPTIONS = [
  { value: 60,   label: tr('1 minute') },
  { value: 120,  label: tr('2 minutes') },
  { value: 180,  label: tr('3 minutes') },
  { value: 300,  label: tr('5 minutes') },
  { value: 600,  label: tr('10 minutes') },
  { value: 900,  label: tr('15 minutes') },
  { value: 1200, label: tr('20 minutes') },
  { value: 1800, label: tr('30 minutes') },
];

const ASSIGNMENT_TYPES = [
  { id: 'puzzle_topic', label: tr('🧩 Puzzle topic'), hint: tr('Assign puzzles from a specific topic') },
  { id: 'puzzle_rush',  label: tr('⚡ Timed race'), hint: tr('Beat the clock — solve as many as possible in time') },
  { id: 'arena_tournament', label: tr('🏆 Play a tournament'), hint: tr('Play a real-game Arena Tournament — wins, losses & score') },
  { id: 'custom',       label: tr('🔍 Find the blunders'), hint: tr('Post PGNs with blunder answers — students find them') },
  { id: 'fen_solution', label: tr('🤖 Play vs Stockfish'), hint: 'Post positions (FEN) — student plays them out; Stockfish scores' }
];

// Puzzle Rush durations (minutes), mirroring the Timed Race options.
const RUSH_TIME_OPTIONS = [
  { value: 1,  label: tr('1 minute') },
  { value: 3,  label: tr('3 minutes') },
  { value: 5,  label: tr('5 minutes') },
  { value: 10, label: tr('10 minutes') },
];

// Difficulty bands a coach can pick for a puzzle assignment. Chosen so a coach
// never has to reason about Elo numbers: a beginner gets 400-800 regardless of
// what the student's own rating happens to be.
const RATING_BANDS = [
  { min: 400,  max: 800,  label: tr('400 – 800 · Beginner') },
  { min: 801,  max: 1200, label: tr('801 – 1200 · Improving') },
  { min: 1201, max: 1600, label: tr('1201 – 1600 · Intermediate') },
  { min: 1601, max: 2000, label: tr('1601 – 2000 · Advanced') },
  { min: 2001, max: 2400, label: tr('2001 – 2400 · Strong') },
  { min: 2401, max: 3000, label: tr('2401+ · Expert') },
];

export default function CoachAssignments() {
  const location = useLocation();
  const navigate = useNavigate();
  const [assignments, setAssignments] = useState([]);
  // Which assignment is open in the board review (null = none).
  const [reviewing, setReviewing] = useState(null);
  const [students, setStudents] = useState([]);
  const [groups, setGroups] = useState([]); // named batches, for one-click assign
  const [templates, setTemplates] = useState([]); // coach's saved reusable templates
  const [templateMax, setTemplateMax] = useState(10);
  const [subscribed, setSubscribed] = useState(true); // subscribed coaches skip free-tier caps
  const FREE_MAX_BLUNDER_GAMES = 3;
  // Premium endgame picker (fen_solution assignments; subscribed coaches only).
  const [egPremium, setEgPremium] = useState(null); // { fam: [picks] }
  const [egFam, setEgFam] = useState('');
  const [library, setLibrary] = useState([]);     // admin blunder library (read-only)
  const [themes, setThemes] = useState([]);      // real theme catalogue for the picker
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplMsg, setTplMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Study picker state
  const [studies, setStudies] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  // Puzzle Rush topic list (racer topics)
  const [rushTopics, setRushTopics] = useState([]);

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');
  const [expanded, setExpanded] = useState({});   // assignmentId -> bool (show per-student results)
  const [form, setForm] = useState({
    title: '',
    description: '',
    assignmentType: 'puzzle_topic',
    topicName: '',
    puzzleMode: 'mix',        // 'mix' | 'theme' | 'rating'
    puzzleTheme: '',
    puzzleMinRating: 1000,
    puzzleMaxRating: 1400,
    studyId: '',
    chapterId: '',
    targetCount: 10,
    // Study Test (study_chapter type): time + grade oriented
    testTimeLimit: 300,
    targetGrade: 0,
    // Puzzle Rush (puzzle_rush type): topic + duration
    rushTopic: 'mixed',
    rushMinutes: 5,
    rushTargetSolved: 0,
    // Arena Tournament (arena_tournament type): code/link + optional goals
    arenaTournamentCode: '',
    targetGames: 0,
    targetScore: 0,
    targetRank: 0,
    targetWins: 0,
    targetMaxLosses: 0,
    studentIds: [],
    dueDate: '',
    // Empty = release now. See the Release field in the form.
    releaseAt: '',
    // PGN "find the blunders" (custom type)
    pgnFindTarget: 2,
    pgnGames: [{ pgn: '', blunders: [{ move: '', betterMove: '', explanation: '' }] }],
    // "Play vs Stockfish" (fen_solution type)
    fenTolerance: 80,
    fenPositions: [{ fen: '', solution: '', userMoveCount: 1, tag: '' }]
  });
  // The templates that can actually be loaded into the task being built.
  //
  // The picker listed EVERY saved template regardless of type, so building a
  // play-vs-Stockfish assignment offered blunder templates — choosing one would
  // have replaced the form with a task of the wrong kind. A template only
  // applies to its own assignment type.
  //
  // NOTE the save-limit below still counts ALL templates (templates.length),
  // because the server's cap is on the total, not per type.
  const isFen = form.assignmentType === 'fen_solution';
  const myTemplates = templates.filter(t => t.assignmentType === form.assignmentType);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [a, s, st, rt, g, tpl, lib, th, status] = await Promise.all([
        api.get('/api/coach/assignments'),
        api.get('/api/coach/students'),
        api.get('/api/testpuzzle/studies'),
        api.get('/api/public/racer/topics').catch(() => ({ data: [] })),
        api.get('/api/coach/groups').catch(() => ({ data: { groups: [] } })),
        api.get('/api/coach/assignment-templates').catch(() => ({ data: { templates: [] } })),
        api.get('/api/coach/blunder-library').catch(() => ({ data: { library: [] } })),
        // Same catalogue the students see, so the picker can never offer a
        // theme that does not exist.
        api.get('/api/public/healthymix/themes').catch(() => ({ data: { themes: [] } })),
        api.get('/api/coach/status').catch(() => ({ data: {} }))
      ]);
      setAssignments(a.data?.assignments || []);
      setStudents(s.data?.students || []);
      setStudies(Array.isArray(st.data) ? st.data : []);
      setRushTopics(Array.isArray(rt.data) ? rt.data : []);
      setGroups(g.data?.groups || []);
      setTemplates(tpl.data?.templates || []);
      setTemplateMax(tpl.data?.max || 10);
      setLibrary(lib.data?.library || []);
      setThemes(th.data?.themes || []);
      const reason = status.data?.access?.reason;
      setSubscribed(!!status.data?.isElite || reason === 'paid' || reason === 'privileged' || reason === 'elite_free' || reason === 'comped' || reason === 'promo');
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load assignments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []); // eslint-disable-line

  // When study changes, load its chapters and clear the chapter selection
  const handleStudyChange = async (studyId) => {
    update('studyId', studyId);
    update('chapterId', '');
    setChapters([]);
    if (!studyId) return;
    setLoadingChapters(true);
    try {
      const r = await api.get(`/api/testpuzzle/studies/${studyId}/chapters`);
      setChapters(Array.isArray(r.data) ? r.data : []);
    } catch {
      setChapters([]);
    } finally {
      setLoadingChapters(false);
    }
  };

  const update = (k, v) => setForm(prev => ({ ...prev, [k]: v }));
  const toggleStudent = (id) => {
    setForm(prev => ({
      ...prev,
      studentIds: prev.studentIds.includes(id)
        ? prev.studentIds.filter(x => x !== id)
        : [...prev.studentIds, id]
    }));
  };
  const selectAllStudents = () => {
    setForm(prev => ({ ...prev, studentIds: students.map(s => s.studentId?._id).filter(Boolean) }));
  };
  const clearStudents = () => setForm(prev => ({ ...prev, studentIds: [] }));
  // Add a whole batch to the current selection (union). Intersect with the
  // visible roster so a since-removed group member never shows as "selected".
  const applyBatch = (groupId) => {
    if (!groupId) return;
    const g = groups.find(x => String(x._id) === String(groupId));
    if (!g) return;
    const roster = new Set(students.map(s => String(s.studentId?._id)).filter(Boolean));
    const ids = (g.studentIds || []).map(String).filter(id => roster.has(id));
    setForm(prev => ({ ...prev, studentIds: [...new Set([...prev.studentIds, ...ids])] }));
  };

  // Build the pgnTask/fenTask from the CURRENT form (same as the create flow),
  // for saving as a template. Returns {pgnTask} or {fenTask} or {error}.
  const buildTaskFromForm = () => {
    if (form.assignmentType === 'custom') {
      const games = (form.pgnGames || []).map(g => ({
        pgn: g.pgn.trim(),
        blunders: (g.blunders || []).filter(b => b.move.trim()).map(b => ({
          move: b.move.trim(), betterMove: b.betterMove.trim(), explanation: b.explanation.trim()
        }))
      })).filter(g => g.pgn && g.blunders.length > 0);
      if (games.length === 0) return { error: 'Add at least one PGN with a blunder answer first.' };
      const derived = games.reduce((n, g) => n + (g.blunders || []).length, 0) || 1;
      return { pgnTask: { findTarget: derived, games } };
    }
    if (form.assignmentType === 'fen_solution') {
      const positions = (form.fenPositions || []).map(p => ({
        fen: (p.fen || '').trim(), solution: (p.solution || '').trim(),
        // 0 = play to the end; clamp only the positive counts.
        userMoveCount: Number(p.userMoveCount) === 0 ? 0 : Math.max(1, Number(p.userMoveCount) || 1),
        tag: (p.tag || '').trim()
      })).filter(p => p.fen);
      if (positions.length === 0) return { error: 'Add at least one position first.' };
      return { fenTask: { engineToleranceCp: Number(form.fenTolerance) || 80, engineDepth: 12, positions } };
    }
    return { error: tr('This assignment type cannot be saved.') };
  };

  const saveAsTemplate = async () => {
    setTplMsg('');
    if (!form.title.trim()) { setCreateErr(tr('Give the assignment a title before saving it as a template.')); return; }
    const built = buildTaskFromForm();
    if (built.error) { setCreateErr(built.error); return; }
    setSavingTpl(true);
    try {
      await api.post('/api/coach/assignment-templates', {
        assignmentType: form.assignmentType,
        title: form.title, description: form.description,
        ...built
      });
      setTplMsg(tr('Saved to your templates.'));
      const r = await api.get('/api/coach/assignment-templates');
      setTemplates(r.data?.templates || []);
    } catch (err) {
      setCreateErr(err.response?.data?.message || 'Could not save template.');
    } finally {
      setSavingTpl(false);
    }
  };

  const deleteTemplate = async (id) => {
    try {
      await api.delete(`/api/coach/assignment-templates/${id}`);
      setTemplates(prev => prev.filter(t => t._id !== id));
    } catch (err) {
      alert(err.response?.data?.message || 'Could not delete template.');
    }
  };

  // Load a saved template into the form (coach then picks batch + due date).
  const applyTemplate = (tpl) => {
    if (!tpl) return;
    if (tpl.assignmentType === 'custom') {
      setForm(prev => ({
        ...prev,
        assignmentType: 'custom',
        title: tpl.title || prev.title,
        description: tpl.description || '',
        pgnFindTarget: tpl.pgnTask?.findTarget || 1,
        pgnGames: (tpl.pgnTask?.games || []).map(g => ({
          pgn: g.pgn || '',
          blunders: (g.blunders || []).map(b => ({ move: b.move || '', betterMove: b.betterMove || '', explanation: b.explanation || '' }))
        }))
      }));
    } else if (tpl.assignmentType === 'fen_solution') {
      setForm(prev => ({
        ...prev,
        assignmentType: 'fen_solution',
        title: tpl.title || prev.title,
        description: tpl.description || '',
        fenTolerance: tpl.fenTask?.engineToleranceCp || 80,
        fenPositions: (tpl.fenTask?.positions || []).map(p => ({
          fen: p.fen || '', solution: p.solution || '',
          userMoveCount: p.userMoveCount === 0 ? 0 : (p.userMoveCount || 1), tag: p.tag || ''
        }))
      }));
    }
    setCreateErr('');
  };

  // Load an admin blunder-library SET (multiple games) into the form as a
  // custom blunder task — one pgnGames entry per game in the set.
  const applyLibraryItem = (item) => {
    if (!item) return;
    if (item.locked) { setCreateErr(tr('That set is Premium — subscribe to use built-in premium content.')); return; }
    const games = (item.games || []).map(g => ({
      pgn: g.pgn || '',
      blunders: (g.blunders || []).map(b => ({ move: b.move || '', betterMove: b.betterMove || '', explanation: b.explanation || '' }))
    }));
    setForm(prev => ({
      ...prev,
      assignmentType: 'custom',
      title: item.title || prev.title,
      pgnFindTarget: item.blunderCount || 1,
      pgnGames: games.length > 0 ? games : prev.pgnGames
    }));
    setCreateErr('');
  };

  // Load a saved single position (fen/endgame) into the form as a fen_solution task.
  const applySavedFen = (item) => {
    if (!item?.fen) return;
    setForm(prev => ({
      ...prev,
      assignmentType: 'fen_solution',
      title: item.title || prev.title,
      fenTolerance: 80,
      fenPositions: [{ fen: item.fen, solution: item.solution || '',
        userMoveCount: item.userMoveCount === 0 ? 0 : (item.userMoveCount || 1), tag: item.tag || '' }],
    }));
    setCreateErr('');
  };

  // Handle a "Reuse" hand-off from the Library page (router state). Prefill the
  // form, open the create modal, then clear the state so a refresh doesn't repeat.
  useEffect(() => {
    const reuse = location.state?.reuse;
    if (!reuse) return;
    if (reuse.kind === 'template') applyTemplate(reuse.template);
    else if (reuse.kind === 'library') applyLibraryItem(reuse.item);
    else if (reuse.kind === 'savedFen') applySavedFen(reuse.item);
    setShowCreate(true);
    navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // ── PGN "find the blunders" builder helpers ──
  const setGames = (games) => setForm(prev => ({ ...prev, pgnGames: games }));
  const addGame = () => setGames([...form.pgnGames, { pgn: '', blunders: [{ move: '', betterMove: '', explanation: '' }] }]);
  const removeGame = (gi) => setGames(form.pgnGames.filter((_, i) => i !== gi));
  const updateGamePgn = (gi, pgn) => setGames(form.pgnGames.map((g, i) => i === gi ? { ...g, pgn } : g));
  const addBlunder = (gi) => setGames(form.pgnGames.map((g, i) => i === gi ? { ...g, blunders: [...g.blunders, { move: '', betterMove: '', explanation: '' }] } : g));
  const removeBlunder = (gi, bi) => setGames(form.pgnGames.map((g, i) => i === gi ? { ...g, blunders: g.blunders.filter((_, j) => j !== bi) } : g));
  const updateBlunder = (gi, bi, field, val) => setGames(form.pgnGames.map((g, i) => i === gi ? { ...g, blunders: g.blunders.map((b, j) => j === bi ? { ...b, [field]: val } : b) } : g));

  // ── "Play vs Stockfish" (fen_solution) builder helpers ──
  // Index of the position whose visual board editor is open (null = none).
  const [fenEditorOpen, setFenEditorOpen] = useState(null);
  const setFenPositions = (positions) => setForm(prev => ({ ...prev, fenPositions: positions }));
  // Load admin premium endgame picks (subscribed coaches only), grouped by family.
  const loadPremiumEndgames = async () => {
    if (egPremium) return egPremium;
    try {
      const r = await api.get('/api/endgame-trainer/positions');
      const fams = r.data?.families || {};
      setEgPremium(fams);
      return fams;
    } catch { setEgPremium({}); return {}; }
  };
  // Append a premium endgame position (by FEN) as a new fen_solution position.
  const addPremiumFen = (pick) => {
    if (!pick?.fen) return;
    const label = pick.title || (pick.white || pick.black ? tr("{v0} vs {v1}", { v0: pick.white || tr('White'), v1: pick.black || tr('Black') }) : tr('Premium endgame'));
    const positions = form.fenPositions.filter(p => String(p.fen || '').trim());
    setFenPositions([...positions, { fen: pick.fen, solution: '', userMoveCount: 1, tag: label.slice(0, 80) }]);
  };
  const addFenPosition = () => setFenPositions([...form.fenPositions, { fen: '', solution: '', userMoveCount: 1, tag: '' }]);
  const removeFenPosition = (i) => setFenPositions(form.fenPositions.filter((_, j) => j !== i));
  const updateFenPosition = (i, field, val) => setFenPositions(form.fenPositions.map((p, j) => j === i ? { ...p, [field]: val } : p));

  const create = async (e) => {
    e.preventDefault();
    setCreateErr('');
    if (!form.title.trim()) return setCreateErr(tr('Please enter a title.'));
    if (form.studentIds.length === 0) return setCreateErr(tr('Pick at least one student.'));

    // Build the PGN task payload for the "Find the blunders" (custom) type.
    let pgnTask;
    if (form.assignmentType === 'custom') {
      const games = (form.pgnGames || [])
        .map(g => ({
          pgn: g.pgn.trim(),
          blunders: (g.blunders || []).filter(b => b.move.trim()).map(b => ({
            move: b.move.trim(), betterMove: b.betterMove.trim(), explanation: b.explanation.trim()
          }))
        }))
        .filter(g => g.pgn && g.blunders.length > 0);
      const totalBlunders = games.reduce((n, g) => n + g.blunders.length, 0);
      if (games.length === 0 || totalBlunders === 0) return setCreateErr(tr('Add at least one PGN with at least one blunder move.'));
      // Derived, never typed: every blunder in every game must be found.
      const findTarget = totalBlunders || 1;
      pgnTask = { findTarget, games };
    }

    // Build the FEN task payload for the "Play vs Stockfish" (fen_solution) type.
    let fenTask;
    if (form.assignmentType === 'fen_solution') {
      const positions = (form.fenPositions || [])
        .map(p => ({
          fen: (p.fen || '').trim(),
          solution: (p.solution || '').trim(),
          // 0 = play to the end; clamp only the positive counts.
          userMoveCount: Number(p.userMoveCount) === 0 ? 0 : Math.max(1, Number(p.userMoveCount) || 1),
          tag: (p.tag || '').trim()
        }))
        .filter(p => p.fen);
      if (positions.length === 0) return setCreateErr(tr('Add at least one position (FEN).'));
      // Basic FEN shape check: 8 ranks separated by "/" and a side-to-move field.
      const bad = positions.find(p => !/^\s*([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+\s+[wb]\s/.test(p.fen + ' '));
      if (bad) return setCreateErr(tr('One of the FENs looks invalid. Paste a full FEN (e.g. "r1bqkbnr/... w KQkq - 0 1").'));
      fenTask = { engineToleranceCp: Number(form.fenTolerance) || 80, engineDepth: 12, positions };
    }

    if (form.assignmentType === 'study_chapter' && (!form.studyId || !form.chapterId)) {
      return setCreateErr(tr('Pick a study and a chapter for the test.'));
    }

    if (form.assignmentType === 'arena_tournament' && !form.arenaTournamentCode.trim()) {
      return setCreateErr(tr('Paste a tournament code or join link.'));
    }

    // Resolve the rush topic's display label so the coach UI/student card can
    // show a friendly name without re-fetching topics.
    const rushTopicDoc = rushTopics.find(t => t.id === form.rushTopic);
    const rushTopicLabel = form.assignmentType === 'puzzle_rush'
      ? (rushTopicDoc?.title || rushTopicDoc?.label || form.rushTopic)
      : '';

    setCreating(true);
    try {
      // topicName is still stored so every existing display ("· Mate in 2" on
      // the card, the student's assignment list) keeps reading naturally — it is
      // now DERIVED from the picked mode instead of typed.
      const topicName = form.assignmentType !== 'puzzle_topic' ? form.topicName
        : form.puzzleMode === 'theme'
          ? (themes.find(t => t.key === form.puzzleTheme)?.label || form.puzzleTheme)
          : form.puzzleMode === 'theme_rating'
            // Name both parts, so the student sees what they were set and the
            // coach can tell two similar assignments apart in the list.
            ? `${themes.find(t => t.key === form.puzzleTheme)?.label || form.puzzleTheme} · ${form.puzzleMinRating}–${form.puzzleMaxRating}`
            : form.puzzleMode === 'rating'
              ? tr("Rating {puzzleMinRating}–{puzzleMaxRating}", { puzzleMinRating: form.puzzleMinRating, puzzleMaxRating: form.puzzleMaxRating })
              : 'Healthy Mix';

      await api.post('/api/coach/assignments', {
        ...form,
        topicName,
        targetCount: Number(form.targetCount) || 10,
        rushTopicLabel,
        pgnTask,
        fenTask
      });
      setShowCreate(false);
      setForm({
        title: '', description: '', assignmentType: 'puzzle_topic',
        topicName: '', studyId: '', chapterId: '',
        puzzleMode: 'mix', puzzleTheme: '', puzzleMinRating: 1000, puzzleMaxRating: 1400,
        targetCount: 10, testTimeLimit: 300, targetGrade: 0,
        rushTopic: 'mixed', rushMinutes: 5, rushTargetSolved: 0,
        arenaTournamentCode: '', targetGames: 0, targetScore: 0, targetRank: 0, targetWins: 0, targetMaxLosses: 0,
        studentIds: [], dueDate: '', releaseAt: '',
        pgnFindTarget: 2, pgnGames: [{ pgn: '', blunders: [{ move: '', betterMove: '', explanation: '' }] }],
        fenTolerance: 80, fenPositions: [{ fen: '', solution: '', userMoveCount: 1, tag: '' }]
      });
      setChapters([]);
      await loadAll();
    } catch (err) {
      setCreateErr(err.response?.data?.message || 'Could not create assignment.');
    } finally {
      setCreating(false);
    }
  };

  const toggleExpand = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const statusLabel = (s) =>
    s === 'completed' ? 'Completed' : s === 'in_progress' ? 'In progress' : 'Not started';

  const fmtSecs = (s) => {
    const n = Number(s) || 0;
    const m = Math.floor(n / 60);
    const sec = n % 60;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  // ── Edit who an assignment is for ───────────────────────────────────────────
  // Coaches miss a student when tagging, or tag one who shouldn't get the work.
  // Deleting and recreating was the only fix before, which threw away everyone's
  // progress. Only the recipient list is editable — the task itself is frozen.
  const [editingIds, setEditingIds] = useState(null);   // assignment _id being edited
  const [editSel, setEditSel] = useState([]);           // studentIds being chosen
  const [editBusy, setEditBusy] = useState(false);

  const openEditStudents = (a) => {
    setEditingIds(a._id);
    setEditSel((a.studentIds || []).map(String));
  };
  const toggleEditStudent = (id) =>
    setEditSel(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const saveEditStudents = async (id) => {
    if (!editSel.length) { alert(tr('Select at least one student.')); return; }
    setEditBusy(true);
    try {
      const r = await api.put(`/api/coach/assignments/${id}/students`, { studentIds: editSel });
      // Reflect the new recipient list without a full refetch.
      setAssignments(prev => prev.map(a => (a._id === id ? r.data.assignment : a)));
      setEditingIds(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Could not update students.');
    } finally {
      setEditBusy(false);
    }
  };

  const removeAssignment = async (id) => {
    if (!window.confirm(tr('Delete this assignment?'))) return;
    try {
      await api.delete(`/api/coach/assignments/${id}`);
      setAssignments(prev => prev.filter(a => a._id !== id));
    } catch (err) {
      alert(err.response?.data?.message || 'Could not delete.');
    }
  };

  const statusPill = (s) => <span className="cas-status" data-status={s}>{statusLabel(s)}</span>;
  // A result cell that turns green/red only when the coach set a goal.
  const goalTone = (hasGoal, met) => (hasGoal ? (met ? 'ok' : 'no') : undefined);

  if (loading) {
    return (
      <section className="ui-theme ui-page cas">
        <div className="cas-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading assignments…")}</div>
      </section>
    );
  }
  if (error) {
    return (
      <section className="ui-theme ui-page cas">
        <div className="ui-container cas-wrap"><div className="ui-alert ui-alert-error">⚠️ {error}</div></div>
      </section>
    );
  }

  return (
    <section className="ui-theme ui-page cas">
      <div className="ui-container cas-wrap">
        <header className="cas-top">
          <div className="cas-top-text">
            <h1 className="cas-h1">
              <span className="cas-h1-icon" aria-hidden="true">📝</span>
              {tr("Assignments")}
            </h1>
            <p className="cas-sub">{tr("Give your students structured work and track completion.")}</p>
          </div>
          <button type="button" className="cas-btn-main" onClick={() => setShowCreate(true)} disabled={students.length === 0}>
            {tr("＋ New assignment")}
          </button>
        </header>

        {students.length === 0 ? (
          <div className="cas-card ui-empty">
            <div className="ui-empty-icon" aria-hidden="true">👥</div>
            <div className="ui-empty-title">{tr("You don't have any students yet.")}</div>
            <p className="cas-hint"><a className="ui-link" href="/coach/dashboard">{tr("Add a student")}</a> {tr("first.")}</p>
          </div>
        ) : assignments.length === 0 ? (
          <div className="cas-card ui-empty">
            <div className="ui-empty-icon" aria-hidden="true">📝</div>
            <div className="ui-empty-title">{tr("No assignments yet.")}</div>
            <p className="cas-hint">{tr("Click")} <strong className="cas-strong">{tr("New assignment")}</strong> {tr("above.")}</p>
          </div>
        ) : (
          <div className="cas-list">
            {assignments.map((a, ai) => {
              const completions = a.completions || [];
              const completed = completions.filter(c => c.status === 'completed').length;
              const total = a.studentIds?.length || 0;
              const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
              const isBlunder = a.assignmentType === 'custom';
              const isStudyTest = a.assignmentType === 'study_chapter';
              const isRush = a.assignmentType === 'puzzle_rush';
              const isArena = a.assignmentType === 'arena_tournament';
              const isFen = a.assignmentType === 'fen_solution';
              // Only students who have actually started/submitted have results worth showing.
              const withResults = completions.filter(c => c.status !== 'pending');
              const isOpen = !!expanded[a._id];
              return (
                <article key={a._id} className="cas-card cas-item cas-rise" data-i={Math.min(ai, 5)}>
                  <div className="cas-item-head">
                    <div className="cas-item-text">
                      <h2 className="cas-title">{a.title}</h2>
                      <div className="cas-meta">
                        <span className="cas-type-pill">{isStudyTest ? 'study test' : isRush ? 'timed race' : isArena ? 'tournament' : isFen ? 'play vs stockfish' : isBlunder ? 'find the blunders' : a.assignmentType.replace('_', ' ')}</span>
                        {a.topicName && <span>· {a.topicName}</span>}
                        {a.assignmentType === 'puzzle_topic' && a.targetCount > 0 && <span>· {a.targetCount} puzzles</span>}
                        {isBlunder && a.pgnTask?.findTarget && <span>· find {a.pgnTask.findTarget}</span>}
                        {isFen && a.fenTask?.positions?.length > 0 && <span>· 🎯 {a.fenTask.positions.length} position{a.fenTask.positions.length > 1 ? 's' : ''}</span>}
                        {isStudyTest && <span>· ⏱ {fmtSecs(a.testTimeLimit || 300)}</span>}
                        {isStudyTest && a.targetGrade > 0 && <span>· goal {a.targetGrade}%</span>}
                        {isRush && <span>· {a.rushTopicLabel || a.rushTopic || tr('Mixed')}</span>}
                        {isRush && <span>· ⚡ {a.rushMinutes || 5} min</span>}
                        {isRush && a.rushTargetSolved > 0 && <span>· goal {a.rushTargetSolved} solved</span>}
                        {isArena && a.arenaTournamentCode && <span>· 🏆 {a.arenaTournamentCode}</span>}
                        {isArena && a.targetGames > 0 && <span>· {a.targetGames}+ games</span>}
                        {isArena && a.targetScore > 0 && <span>· {a.targetScore}+ pts</span>}
                        {isArena && a.targetRank > 0 && <span>· top {a.targetRank}</span>}
                        {isArena && a.targetWins > 0 && <span>· {a.targetWins}+ wins</span>}
                        {isArena && a.targetMaxLosses > 0 && <span>· ≤{a.targetMaxLosses} losses</span>}
                        {a.dueDate && <span>· due {new Date(a.dueDate).toLocaleDateString()}</span>}
                        {/* A post-dated assignment is invisible to students until
                            its moment, so the coach needs to see that here. */}
                        {a.releaseAt && new Date(a.releaseAt) > new Date() && (
                          <span className="cas-preset-chip" title={tr("Preset — students cannot see this yet")}>
                            📅 Preset · {new Date(a.releaseAt).toLocaleString([], {
                              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="cas-item-actions">
                      <button
                        type="button"
                        className="ui-btn ui-btn-secondary ui-btn-sm"
                        aria-expanded={editingIds === a._id}
                        onClick={() => (editingIds === a._id ? setEditingIds(null) : openEditStudents(a))}
                        title={tr("Add or remove students for this assignment")}
                      >
                        {tr("👥 Students (")}{(a.studentIds || []).length})
                      </button>
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm cas-delete" onClick={() => removeAssignment(a._id)}>{tr("Delete")}</button>
                    </div>
                  </div>

                  {editingIds === a._id && (
                    <div className="cas-edit">
                      <div className="cas-edit-head">
                        <strong className="cas-strong">{tr("Who gets this assignment?")}</strong>
                        <span className="cas-hint">
                          {tr("Removing a student hides it from them — their progress is kept if you add them back.")}
                        </span>
                      </div>
                      <div className="cas-pills">
                        {students.map((s) => {
                          const sid = String(s.studentId?._id || '');
                          if (!sid) return null;
                          const on = editSel.includes(sid);
                          const name = s.studentId?.displayName || s.studentId?.username || s.studentName || tr('Student');
                          return (
                            <label key={sid} className="cas-pill" data-on={on ? '1' : undefined}>
                              <input type="checkbox" className="cas-pill-input" checked={on} onChange={() => toggleEditStudent(sid)} />
                              <span>{on ? '✓ ' : ''}{name}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="cas-edit-foot">
                        <span className="cas-count">{editSel.length} {tr("selected")}</span>
                        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setEditingIds(null)}>{tr("Cancel")}</button>
                        <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" disabled={editBusy} onClick={() => saveEditStudents(a._id)}>
                          {editBusy ? tr('Saving…') : tr('Save students')}
                        </button>
                      </div>
                    </div>
                  )}

                  {a.description && <p className="cas-desc">{a.description}</p>}

                  <div className="cas-progress">
                    <div className="cas-progress-label">
                      <span>{completed} / {total} {tr("students completed")}</span>
                      <span className="cas-progress-pct">{pct}%</span>
                    </div>
                    <progress className="cas-bar" value={pct} max={100} aria-label={tr("Completion")} />
                  </div>

                  {/* Roster: who this assignment was given to, with each
                      student's status — visible even before anyone starts. */}
                  {completions.length > 0 && (
                    <div className="cas-assigned">
                      <span className="cas-assigned-label">{tr("Assigned to:")}</span>
                      {completions.map(c => (
                        <span key={c.studentId} className="cas-status" data-status={c.status}>
                          {c.studentName} · {statusLabel(c.status)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="cas-item-foot">
                    <button type="button" className="cas-toggle" aria-expanded={isOpen} onClick={() => toggleExpand(a._id)}>
                      {isOpen ? tr('▾ Hide student results') : tr("▸ View student results ({length})", { length: withResults.length })}
                    </button>
                    {/* Board review — for every type where a position means something. */}
                    {(a.assignmentType === 'fen_solution' || isBlunder || a.assignmentType === 'puzzle_topic') && (
                      <button type="button" className="cas-toggle" onClick={() => setReviewing(a)}>
                        {tr("🔎 Show assignment")}
                      </button>
                    )}
                  </div>

                  {isOpen && (
                    <div className="cas-results">
                      {withResults.length === 0 ? (
                        <div className="cas-results-empty">{tr("No student has started this assignment yet.")}</div>
                      ) : (
                        <div className="cas-table-wrap">
                          {isBlunder ? (
                            // ── Find the blunders: attempts + what each student submitted ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Found")}</th><th>{tr("Attempts")}</th><th>{tr("Their answers (last try)")}</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => {
                                  const target = a.pgnTask?.findTarget || 1;
                                  const history = c.submissionHistory || [];
                                  const histKey = `${a._id}-${c.studentId}`;
                                  const histOpen = !!expanded[histKey];
                                  // "tries to finish correct" = the attempt index that first passed.
                                  const passedIdx = history.findIndex(h => h.passed);
                                  const triesToSolve = passedIdx >= 0 ? passedIdx + 1 : null;
                                  return (
                                    <React.Fragment key={c.studentId}>
                                      <tr>
                                        <td className="cas-td-name">{c.studentName}</td>
                                        <td>{c.foundCount || 0} / {target}</td>
                                        <td>
                                          {c.attempts || history.length || (c.status !== 'pending' ? 1 : 0)}
                                          {triesToSolve != null
                                            ? <span className="cas-cell" data-tone="ok"> · done on #{triesToSolve}</span>
                                            : (c.status !== 'completed' && (c.attempts || history.length)
                                                ? <span className="cas-cell" data-tone="warn"> {tr("· not yet")}</span>
                                                : null)}
                                          {history.length > 0 && (
                                            <button type="button" className="cas-mini-btn" onClick={() => toggleExpand(histKey)}>
                                              {histOpen ? 'hide' : 'tries'}
                                            </button>
                                          )}
                                        </td>
                                        <td>
                                          {(c.submittedMoves && c.submittedMoves.length)
                                            ? c.submittedMoves.map((m, i) => {
                                                const ok = (c.foundMoves || []).some(fm => fm.toLowerCase().replace(/[+#!?\s]/g,'') === m.toLowerCase().replace(/[+#!?\s]/g,''));
                                                return <span key={i} className="cas-move" data-tone={ok ? 'ok' : 'no'}>{m}</span>;
                                              })
                                            : (c.foundMoves && c.foundMoves.length)
                                              ? c.foundMoves.map((m, i) => <span key={i} className="cas-move" data-tone="ok">{m}</span>)
                                              : <span className="cas-muted">—</span>}
                                        </td>
                                        <td>{statusPill(c.status)}</td>
                                      </tr>
                                      {histOpen && history.length > 0 && (
                                        <tr className="cas-hist-row">
                                          <td colSpan={5}>
                                            <ol className="cas-hist">
                                              {history.map((h, hi) => (
                                                <li key={hi} className="cas-hist-item" data-passed={h.passed ? '1' : undefined}>
                                                  <span className="cas-hist-idx">{tr("Try")} {hi + 1}</span>
                                                  <span className="cas-hist-moves">
                                                    {(h.submittedMoves || []).length
                                                      ? h.submittedMoves.map((m, mi) => <span key={mi} className="cas-move">{m}</span>)
                                                      : <span className="cas-muted">{tr("— (nothing submitted)")}</span>}
                                                  </span>
                                                  <span className="cas-hist-result">
                                                    {h.foundCount}/{target} {tr("found")} {h.passed ? '✓' : ''}
                                                  </span>
                                                </li>
                                              ))}
                                            </ol>
                                          </td>
                                        </tr>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : isStudyTest ? (
                            // ── Study Test: grade % + points + time per student ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Grade")}</th><th>{tr("Points")}</th><th>{tr("Solved")}</th>
                                <th>{tr("Time")}</th><th>{tr("Runs")}</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => {
                                  const goal = a.targetGrade || 0;
                                  const grade = c.testGrade || 0;
                                  const met = goal > 0 && grade >= goal;
                                  return (
                                    <tr key={c.studentId}>
                                      <td className="cas-td-name">{c.studentName}</td>
                                      <td>
                                        <span className="cas-cell" data-tone={goalTone(goal > 0, met)}>{grade}%</span>
                                        {goal > 0 && <span className="cas-muted"> / {goal}% {met ? '✓' : ''}</span>}
                                      </td>
                                      <td>{c.testPoints || 0}{c.testMaxPoints ? ` / ${c.testMaxPoints}` : ''}</td>
                                      <td>{c.testSolved || 0}{c.testAttempted ? ` / ${c.testAttempted}` : ''}</td>
                                      <td>{fmtSecs(c.testTimeTaken)}</td>
                                      <td>{c.testRuns || 1}</td>
                                      <td>{statusPill(c.status)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : isRush ? (
                            // ── Puzzle Rush: solved / streak / accuracy per student ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Solved")}</th><th>{tr("Wrong")}</th><th>{tr("Best streak")}</th>
                                <th>{tr("Accuracy")}</th><th>{tr("Runs")}</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => {
                                  const goal = a.rushTargetSolved || 0;
                                  const solved = c.rushSolved || 0;
                                  const met = goal > 0 && solved >= goal;
                                  return (
                                    <tr key={c.studentId}>
                                      <td className="cas-td-name">{c.studentName}</td>
                                      <td>
                                        <span className="cas-cell" data-tone={goal > 0 ? (met ? 'ok' : 'no') : 'ok'}>{solved}</span>
                                        {goal > 0 && <span className="cas-muted"> / {goal} {met ? '✓' : ''}</span>}
                                      </td>
                                      <td><span className="cas-cell" data-tone="no">{c.rushWrong || 0}</span></td>
                                      <td>🔥 {c.rushMaxStreak || 0}</td>
                                      <td>{c.rushAccuracy || 0}%</td>
                                      <td>{c.rushRuns || 1}</td>
                                      <td>{statusPill(c.status)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : isArena ? (
                            // ── Arena Tournament: score / W-L-D / games / rank per student ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Score")}</th><th>W-L-D</th><th>{tr("Games")}</th>
                                <th>{tr("Rank")}</th><th>🔥</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => {
                                  // A goal is "met" only when the coach set it (>0) and the result clears it.
                                  const scoreMet  = a.targetScore > 0 && (c.arenaScore || 0) >= a.targetScore;
                                  const gamesMet  = a.targetGames > 0 && (c.arenaGamesPlayed || 0) >= a.targetGames;
                                  const rankMet   = a.targetRank > 0 && c.arenaRank > 0 && c.arenaRank <= a.targetRank;
                                  const winsMet   = a.targetWins > 0 && (c.arenaWins || 0) >= a.targetWins;
                                  const lossOk    = a.targetMaxLosses > 0 && (c.arenaLosses || 0) <= a.targetMaxLosses;
                                  return (
                                    <tr key={c.studentId}>
                                      <td className="cas-td-name">{c.studentName}</td>
                                      <td>
                                        <span className="cas-cell" data-tone={goalTone(a.targetScore > 0, scoreMet)}>{c.arenaScore || 0}</span>
                                        {a.targetScore > 0 && <span className="cas-muted"> / {a.targetScore} {scoreMet ? '✓' : ''}</span>}
                                      </td>
                                      <td>
                                        <span className="cas-cell" data-tone={winsMet ? 'ok' : undefined}>{c.arenaWins || 0}</span>
                                        -<span className="cas-cell" data-tone={lossOk || a.targetMaxLosses === 0 ? undefined : 'no'}>{c.arenaLosses || 0}</span>
                                        -{c.arenaDraws || 0}
                                        {(a.targetWins > 0 || a.targetMaxLosses > 0) && (
                                          <span className="cas-muted">
                                            {a.targetWins > 0 ? ` (${a.targetWins}+ W${winsMet ? '✓' : ''})` : ''}
                                            {a.targetMaxLosses > 0 ? ` (≤${a.targetMaxLosses} L${lossOk ? '✓' : ''})` : ''}
                                          </span>
                                        )}
                                      </td>
                                      <td>
                                        <span className="cas-cell" data-tone={goalTone(a.targetGames > 0, gamesMet)}>{c.arenaGamesPlayed || 0}</span>
                                        {a.targetGames > 0 && <span className="cas-muted"> / {a.targetGames} {gamesMet ? '✓' : ''}</span>}
                                      </td>
                                      <td>
                                        <span className="cas-cell" data-tone={goalTone(a.targetRank > 0, rankMet)}>{c.arenaRank > 0 ? `#${c.arenaRank}` : '—'}</span>
                                        {a.targetRank > 0 && <span className="cas-muted"> / top {a.targetRank} {rankMet ? '✓' : ''}</span>}
                                      </td>
                                      <td>{c.arenaMaxStreak ? `${c.arenaMaxStreak}🔥` : '—'}</td>
                                      <td>{statusPill(c.status)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : isFen ? (
                            // ── Play vs Stockfish: positions solved / accuracy per student ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Solved")}</th><th>{tr("Accuracy")}</th><th>{tr("Runs")}</th><th>{tr("Per position")}</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => {
                                  const posTotal = c.fenTotal || a.fenTask?.positions?.length || 0;
                                  return (
                                    <tr key={c.studentId}>
                                      <td className="cas-td-name">{c.studentName}</td>
                                      <td><span className="cas-cell" data-tone="ok">{c.fenSolved || 0} / {posTotal}</span></td>
                                      <td>{c.fenAccuracy || 0}%</td>
                                      <td>{c.fenRuns || 1}</td>
                                      <td>
                                        {(c.fenResults && c.fenResults.length)
                                          ? c.fenResults.map((r, i) => (
                                              <span key={i} className="cas-move" data-tone={r.passed ? 'ok' : 'no'} title={r.passed ? 'Solved' : (r.engineBestMove ? `Best: ${r.engineBestMove}` : 'Missed')}>
                                                {i + 1}{r.passed ? '✓' : '✗'}
                                              </span>
                                            ))
                                          : <span className="cas-muted">—</span>}
                                      </td>
                                      <td>{statusPill(c.status)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          ) : (
                            // ── Puzzle / study: solved / failed / streak per student ──
                            <table className="cas-table">
                              <thead><tr>
                                <th>{tr("Student")}</th><th>{tr("Progress")}</th><th>{tr("Solved")}</th><th>{tr("Failed")}</th>
                                <th>{tr("Best streak")}</th><th>{tr("Accuracy")}</th><th>{tr("Status")}</th>
                              </tr></thead>
                              <tbody>
                                {withResults.map(c => (
                                  <tr key={c.studentId}>
                                    <td className="cas-td-name">{c.studentName}</td>
                                    <td>{c.progress || 0} / {a.targetCount || 0}</td>
                                    <td><span className="cas-cell" data-tone="ok">{c.solved || 0}</span></td>
                                    <td><span className="cas-cell" data-tone="no">{c.failed || 0}</span></td>
                                    <td>🔥 {c.maxStreak || 0}</td>
                                    <td>{c.accuracy || 0}%</td>
                                    <td>{statusPill(c.status)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Rendered on <body> so the site footer can't paint over the dialog. */}
      {showCreate && createPortal(
        <div className="cas-overlay ui-theme" onClick={() => setShowCreate(false)}>
          <div className="cas-modal" role="dialog" aria-modal="true" aria-labelledby="cas-modal-title" onClick={e => e.stopPropagation()}>
            <div className="cas-modal-head">
              <h2 id="cas-modal-title" className="cas-modal-title">{tr("Create assignment")}</h2>
              <button type="button" className="cas-x" onClick={() => setShowCreate(false)} aria-label={tr("Close")}>✕</button>
            </div>
            <form className="cas-form" onSubmit={create}>
              <div className="ui-field">
                <label className="ui-label" htmlFor="cas-title">{tr("Title *")}</label>
                <input
                  id="cas-title"
                  className="ui-input"
                  type="text"
                  value={form.title}
                  onChange={e => update('title', e.target.value)}
                  placeholder={tr("e.g. Daily puzzles week 1")}
                  maxLength={200}
                  required
                />
              </div>

              <div className="ui-field">
                <span className="ui-label">{tr("Type *")}</span>
                <div className="cas-types">
                  {ASSIGNMENT_TYPES.map(t => (
                    <label key={t.id} className="cas-type" data-active={form.assignmentType === t.id ? '1' : undefined}>
                      <input
                        type="radio"
                        name="atype"
                        className="cas-type-input"
                        checked={form.assignmentType === t.id}
                        onChange={() => update('assignmentType', t.id)}
                      />
                      <span className="cas-type-label">{t.label}</span>
                      <span className="cas-type-hint">{t.hint}</span>
                    </label>
                  ))}
                </div>
              </div>

              {form.assignmentType === 'puzzle_topic' && (
                <>
                  {/* Pick HOW the puzzles are chosen. This replaced a free-text
                      "Topic name" box: a typo left the student on the theme picker. */}
                  <div className="cas-row">
                    <div className="ui-field cas-grow">
                      <label className="ui-label" htmlFor="cas-pmode">{tr("Which puzzles")}</label>
                      <select id="cas-pmode" className="ui-select" value={form.puzzleMode} onChange={e => update('puzzleMode', e.target.value)}>
                        <option value="mix">{tr("Healthy Mix — a bit of everything")}</option>
                        <option value="theme">{tr("A specific theme")}</option>
                        <option value="rating">{tr("A rating range")}</option>
                        <option value="theme_rating">{tr("A theme at a set difficulty")}</option>
                      </select>
                    </div>
                    <div className="ui-field cas-narrow">
                      <label className="ui-label" htmlFor="cas-count">{tr("Target count")}</label>
                      <input id="cas-count" className="ui-input" type="number" min="1" value={form.targetCount} onChange={e => update('targetCount', e.target.value)} />
                    </div>
                  </div>

                  {(form.puzzleMode === 'theme' || form.puzzleMode === 'theme_rating') && (
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-theme">{tr("Theme")}</label>
                      <select id="cas-theme" className="ui-select" value={form.puzzleTheme} onChange={e => update('puzzleTheme', e.target.value)}>
                        <option value="">{tr("Choose a theme…")}</option>
                        {themes.map(t => (
                          <option key={t.key} value={t.key}>
                            {t.icon ? `${t.icon} ` : ''}{t.label}
                            {typeof t.count === 'number' ? ` (${t.count})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {form.puzzleMode === 'theme_rating' && (
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-band">{tr("Difficulty")}</label>
                      <select
                        id="cas-band"
                        className="ui-select"
                        value={`${form.puzzleMinRating}-${form.puzzleMaxRating}`}
                        onChange={e => {
                          const [mn, mx] = e.target.value.split('-');
                          update('puzzleMinRating', mn);
                          update('puzzleMaxRating', mx);
                        }}
                      >
                        {RATING_BANDS.map(b => (
                          <option key={b.min} value={`${b.min}-${b.max}`}>{b.label}</option>
                        ))}
                      </select>
                      <span className="ui-hint">
                        Puzzles come from this range, not from the student's own rating —
                        so a beginner gets easy puzzles on the theme you are teaching.
                      </span>
                    </div>
                  )}

                  {form.puzzleMode === 'rating' && (
                    <div className="cas-row">
                      <div className="ui-field cas-narrow">
                        <label className="ui-label" htmlFor="cas-rmin">{tr("From rating")}</label>
                        <input id="cas-rmin" className="ui-input" type="number" min="400" max="3000" step="50"
                               value={form.puzzleMinRating} onChange={e => update('puzzleMinRating', e.target.value)} />
                      </div>
                      <div className="ui-field cas-narrow">
                        <label className="ui-label" htmlFor="cas-rmax">{tr("To rating")}</label>
                        <input id="cas-rmax" className="ui-input" type="number" min="400" max="3000" step="50"
                               value={form.puzzleMaxRating} onChange={e => update('puzzleMaxRating', e.target.value)} />
                      </div>
                    </div>
                  )}
                </>
              )}

              {form.assignmentType === 'study_chapter' && (
                <div className="cas-row">
                  <div className="ui-field cas-grow">
                    <label className="ui-label" htmlFor="cas-study">{tr("Study")}</label>
                    <select id="cas-study" className="ui-select" value={form.studyId} onChange={e => handleStudyChange(e.target.value)}>
                      <option value="">{tr("— Select a study —")}</option>
                      {studies.map(s => (
                        <option key={s._id} value={s._id}>{s.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ui-field cas-grow">
                    <label className="ui-label" htmlFor="cas-chapter">{tr("Chapter")}</label>
                    <select id="cas-chapter" className="ui-select" value={form.chapterId} onChange={e => update('chapterId', e.target.value)}
                            disabled={!form.studyId || loadingChapters}>
                      <option value="">{loadingChapters ? tr('Loading…') : tr('— Select a chapter —')}</option>
                      {chapters.map(c => (
                        <option key={c._id} value={c._id}>
                          {c.title}{c.puzzleCount != null ? ` (${c.puzzleCount} puzzles)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {form.assignmentType === 'study_chapter' && (
                <div className="cas-row">
                  <div className="ui-field cas-grow">
                    <label className="ui-label" htmlFor="cas-ttime">{tr("Time limit")}</label>
                    <select id="cas-ttime" className="ui-select" value={form.testTimeLimit} onChange={e => update('testTimeLimit', Number(e.target.value))}>
                      {TEST_TIME_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ui-field cas-narrow">
                    <label className="ui-label" htmlFor="cas-grade">{tr("Target grade % (optional)")}</label>
                    <input id="cas-grade" className="ui-input" type="number" min="0" max="100" value={form.targetGrade}
                           onChange={e => update('targetGrade', e.target.value)} placeholder="e.g. 70" />
                  </div>
                </div>
              )}

              {/* Puzzle Rush (puzzle_rush) — racer topic + duration */}
              {form.assignmentType === 'puzzle_rush' && (
                <div className="cas-row">
                  <div className="ui-field cas-grow">
                    <label className="ui-label" htmlFor="cas-rtopic">{tr("Topic")}</label>
                    <select id="cas-rtopic" className="ui-select" value={form.rushTopic} onChange={e => update('rushTopic', e.target.value)}>
                      {rushTopics.length === 0 && <option value="mixed">{tr("Mixed")}</option>}
                      {rushTopics.map(t => {
                        const name = t.title || t.label || t.id;
                        return (
                          <option key={t.id} value={t.id}>
                            {t.icon ? `${t.icon} ` : ''}{name}{t.puzzles != null ? ` (${t.puzzles})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="ui-field cas-grow">
                    <label className="ui-label" htmlFor="cas-rmin2">{tr("Duration")}</label>
                    <select id="cas-rmin2" className="ui-select" value={form.rushMinutes} onChange={e => update('rushMinutes', Number(e.target.value))}>
                      {RUSH_TIME_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ui-field cas-narrow">
                    <label className="ui-label" htmlFor="cas-rgoal">{tr("Goal solved (optional)")}</label>
                    <input id="cas-rgoal" className="ui-input" type="number" min="0" value={form.rushTargetSolved}
                           onChange={e => update('rushTargetSolved', e.target.value)} placeholder="e.g. 25" />
                  </div>
                </div>
              )}

              {/* Arena Tournament (arena_tournament) — link a tournament + optional goals */}
              {form.assignmentType === 'arena_tournament' && (
                <div className="cas-box">
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="cas-arena">{tr("Tournament code or join link")}</label>
                    <input id="cas-arena" className="ui-input" type="text" value={form.arenaTournamentCode}
                           onChange={e => update('arenaTournamentCode', e.target.value)}
                           placeholder={tr("e.g. AB12CD34  —  or paste a join link")} />
                    <span className="ui-hint">
                      {tr("Paste the code or full link of an existing tournament, or")}{' '}
                      <button
                        type="button"
                        className="cas-link-btn"
                        /* ?coach=1 — the tournament is private to this coach's
                           students and must never appear in the public list. */
                        onClick={() => window.open('/arenatournament/create?coach=1', '_blank')}
                      >
                        {tr("create a new tournament")}
                      </button>{' '}
                      and copy its code back here.
                    </span>
                  </div>

                  <div className="cas-sublabel">Goals (optional — leave 0 to skip; finishing always completes the assignment)</div>
                  <div className="cas-goals">
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-g1">{tr("Min games")}</label>
                      <input id="cas-g1" className="ui-input" type="number" min="0" value={form.targetGames} onChange={e => update('targetGames', e.target.value)} placeholder="0" />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-g2">{tr("Min score")}</label>
                      <input id="cas-g2" className="ui-input" type="number" min="0" value={form.targetScore} onChange={e => update('targetScore', e.target.value)} placeholder="0" />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-g3">{tr("Finish top-N")}</label>
                      <input id="cas-g3" className="ui-input" type="number" min="0" value={form.targetRank} onChange={e => update('targetRank', e.target.value)} placeholder="0" />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-g4">{tr("Min wins")}</label>
                      <input id="cas-g4" className="ui-input" type="number" min="0" value={form.targetWins} onChange={e => update('targetWins', e.target.value)} placeholder="0" />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="cas-g5">{tr("Max losses")}</label>
                      <input id="cas-g5" className="ui-input" type="number" min="0" value={form.targetMaxLosses} onChange={e => update('targetMaxLosses', e.target.value)} placeholder="0" />
                    </div>
                  </div>
                </div>
              )}

              {/* ── Reuse bar: load a saved template or the admin blunder library,
                     and save the current task as a template (custom/fen only) ── */}
              {(form.assignmentType === 'custom' || form.assignmentType === 'fen_solution') && (
                <div className="cas-box">
                  <div className="cas-reuse-row">
                    <div className="ui-field cas-grow">
                      <label className="ui-label" htmlFor="cas-reuse">
                        {isFen
                          ? 'Start from a saved template'
                          : 'Start from a saved template or the built-in library'}
                      </label>
                      <select
                        id="cas-reuse"
                        className="ui-select"
                        value=""
                        onChange={e => {
                          const [kind, id] = e.target.value.split(':');
                          if (kind === 'tpl') applyTemplate(templates.find(t => t._id === id));
                          else if (kind === 'lib') applyLibraryItem(library.find(l => l._id === id));
                          e.target.value = '';
                        }}
                      >
                        <option value="">
                          {myTemplates.length === 0
                            ? (isFen
                                ? 'No saved templates yet — build one below and press Save as template'
                                : '＋ Load a library game…')
                            : '＋ Load a template…'}
                        </option>
                        {/* ONLY templates of the type being built. */}
                        {myTemplates.length > 0 && (
                          <optgroup label={tr("My templates")}>
                            {myTemplates.map(t => (
                              <option key={t._id} value={`tpl:${t._id}`}>
                                {t.assignmentType === 'custom' ? '🔎' : '🤖'} {t.title}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {/* The blunder library is PGN games — hidden for play-vs-Stockfish. */}
                        {!isFen && library.length > 0 && (
                          <optgroup label={tr("Blunder library (built-in)")}>
                            {library.map(l => (
                              <option key={l._id} value={`lib:${l._id}`} disabled={l.locked}>
                                {l.locked ? '🔒' : '🔎'} {l.title}{l.premium ? ' 💎' : ''} · {l.gameCount} {tr("game")}{l.gameCount === 1 ? '' : 's'}, {l.blunderCount} {tr("blunder")}{l.blunderCount === 1 ? '' : 's'}{l.locked ? ' — Subscribe to use' : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <button
                      type="button"
                      className="ui-btn ui-btn-secondary cas-reuse-save"
                      onClick={saveAsTemplate}
                      disabled={savingTpl || templates.length >= templateMax}
                      title={templates.length >= templateMax ? tr("Template limit reached ({templateMax})", { templateMax: templateMax }) : tr('Save this task to reuse later')}
                    >
                      {savingTpl ? tr('Saving…') : tr("💾 Save as template ({length}/{templateMax})", { length: templates.length, templateMax: templateMax })}
                    </button>
                  </div>
                  {tplMsg && <div className="ui-alert ui-alert-success">✅ {tplMsg}</div>}
                  {myTemplates.length > 0 && (
                    <div className="cas-pills">
                      {myTemplates.map(t => (
                        <span key={t._id} className="cas-chip">
                          {t.assignmentType === 'custom' ? '🔎' : '🤖'} {t.title}
                          <button type="button" className="cas-chip-x" onClick={() => deleteTemplate(t._id)} title={tr("Delete template")} aria-label={tr("Delete template")}>✕</button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Find the blunders (custom) — PGN games + blunder answers */}
              {form.assignmentType === 'custom' && (
                <div className="cas-box">
                  {/* Read-only: the student must find every blunder in every
                      game, so the target IS the content. */}
                  <div className="cas-note">
                    {tr("Students must find")} <strong className="cas-strong">{tr("every blunder in every game")}</strong>
                    {' — '}
                    {form.pgnGames.reduce((n, g) => n + (g.blunders || []).filter(b => b && b.move.trim()).length, 0)}
                    {' in total across '}{form.pgnGames.length} {tr("game")}{form.pgnGames.length > 1 ? 's' : ''}.
                  </div>

                  {form.pgnGames.map((g, gi) => (
                    <div key={gi} className="cas-sub-card">
                      <div className="cas-sub-head">
                        <strong className="cas-strong">{tr("Game")} {gi + 1}</strong>
                        {form.pgnGames.length > 1 && (
                          <button type="button" className="cas-link-danger" onClick={() => removeGame(gi)}>{tr("Remove game")}</button>
                        )}
                      </div>
                      <div className="ui-field">
                        <label className="ui-label" htmlFor={`cas-pgn-${gi}`}>{"PGN"}</label>
                        <textarea id={`cas-pgn-${gi}`} className="ui-textarea cas-mono" rows={3} value={g.pgn}
                                  onChange={e => updateGamePgn(gi, e.target.value)} placeholder={tr("1. e4 e5 2. Nf3 Nc6 ...")} />
                      </div>
                      <div className="cas-sublabel">{tr("Blunder answers (the moves students must spot)")}</div>
                      {g.blunders.map((b, bi) => (
                        <div key={bi} className="cas-blunder">
                          <input className="ui-input" aria-label={tr("Blunder move")} placeholder={tr("Blunder move e.g. Qh5??")} value={b.move} onChange={e => updateBlunder(gi, bi, 'move', e.target.value)} />
                          <input className="ui-input" aria-label={tr("Better move")} placeholder={tr("Better move (opt.)")} value={b.betterMove} onChange={e => updateBlunder(gi, bi, 'betterMove', e.target.value)} />
                          <input className="ui-input" aria-label={tr("Why")} placeholder={tr("Why (opt.)")} value={b.explanation} onChange={e => updateBlunder(gi, bi, 'explanation', e.target.value)} />
                          {g.blunders.length > 1 && (
                            <button type="button" className="cas-icon-x" onClick={() => removeBlunder(gi, bi)} aria-label={tr("Remove blunder")}>✕</button>
                          )}
                        </div>
                      ))}
                      <button type="button" className="cas-link-add" onClick={() => addBlunder(gi)}>{tr("+ Add blunder")}</button>
                    </div>
                  ))}
                  {subscribed || form.pgnGames.length < FREE_MAX_BLUNDER_GAMES ? (
                    <button type="button" className="cas-link-add" onClick={addGame}>{tr("+ Add another game")}</button>
                  ) : (
                    <p className="cas-hint">
                      {tr("Free plan allows up to")} {FREE_MAX_BLUNDER_GAMES} {tr("games per blunder assignment.")}{' '}
                      <a className="ui-link" href="/coach/subscription">{tr("Subscribe")}</a> {tr("to add more.")}
                    </p>
                  )}
                </div>
              )}

              {/* Play vs Stockfish (fen_solution) — positions + engine tolerance */}
              {form.assignmentType === 'fen_solution' && (
                <div className="cas-box">
                  <p className="cas-hint">
                    The student plays each position out against Stockfish. The engine grades every move
                    and plays a reply; a position is solved when the student plays enough good moves.
                  </p>
                  <div className="ui-field cas-medium">
                    <label className="ui-label" htmlFor="cas-tol">{tr("Move tolerance (centipawns)")}</label>
                    <select id="cas-tol" className="ui-select" value={form.fenTolerance} onChange={e => update('fenTolerance', e.target.value)}>
                      <option value={40}>{tr("Strict (40cp — near-best moves only)")}</option>
                      <option value={80}>{tr("Normal (80cp — good moves accepted)")}</option>
                      <option value={150}>{tr("Lenient (150cp — reasonable moves)")}</option>
                    </select>
                  </div>

                  {form.fenPositions.map((p, i) => (
                    <div key={i} className="cas-sub-card">
                      <div className="cas-sub-head">
                        <strong className="cas-strong">{tr("Position")} {i + 1}</strong>
                        {form.fenPositions.length > 1 && (
                          <button type="button" className="cas-link-danger" onClick={() => removeFenPosition(i)}>{tr("Remove")}</button>
                        )}
                      </div>
                      <div className="ui-field">
                        <label className="ui-label" htmlFor={`cas-fen-${i}`}>{tr("FEN *")}</label>
                        <div className="cas-fen-row">
                          <input
                            id={`cas-fen-${i}`}
                            className="ui-input cas-mono cas-grow"
                            value={p.fen}
                            onChange={e => updateFenPosition(i, 'fen', e.target.value)}
                            placeholder={tr("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4")}
                          />
                          <button
                            type="button"
                            className="cas-editor-btn"
                            data-open={fenEditorOpen === i ? '1' : undefined}
                            onClick={() => setFenEditorOpen(fenEditorOpen === i ? null : i)}
                            title={tr("Set up the position on a board instead of typing a FEN")}
                          >
                            {fenEditorOpen === i ? '✕ Close editor' : '🎨 Board editor'}
                          </button>
                        </div>
                      </div>
                      {fenEditorOpen === i && (
                        <InlineBoardEditor
                          initialFen={p.fen}
                          onApply={fen => { updateFenPosition(i, 'fen', fen); setFenEditorOpen(null); }}
                          onCancel={() => setFenEditorOpen(null)}
                        />
                      )}
                      <div className="cas-row">
                        {/* userMoveCount 0 === play to the end (checkmate /
                            stalemate / draw). */}
                        <div className="ui-field cas-grow">
                          <label className="ui-label" htmlFor={`cas-far-${i}`}>{tr("How far the student must play")}</label>
                          <select
                            id={`cas-far-${i}`}
                            className="ui-select"
                            value={Number(p.userMoveCount) === 0 ? 'end' : 'count'}
                            onChange={e => updateFenPosition(i, 'userMoveCount', e.target.value === 'end' ? 0 : 1)}
                          >
                            <option value="count">{tr("A set number of moves")}</option>
                            <option value="end">{tr("Play to the end (checkmate)")}</option>
                          </select>
                        </div>
                        {Number(p.userMoveCount) !== 0 && (
                          <div className="ui-field cas-narrow">
                            <label className="ui-label" htmlFor={`cas-good-${i}`}>{tr("Good moves required")}</label>
                            <input id={`cas-good-${i}`} className="ui-input" type="number" min="1" max="12"
                                   value={p.userMoveCount} onChange={e => updateFenPosition(i, 'userMoveCount', e.target.value)} />
                          </div>
                        )}
                        <div className="ui-field cas-grow-2">
                          <label className="ui-label" htmlFor={`cas-tag-${i}`}>{tr("Label (optional)")}</label>
                          <input id={`cas-tag-${i}`} className="ui-input" value={p.tag}
                                 onChange={e => updateFenPosition(i, 'tag', e.target.value)} placeholder={tr("e.g. Win the queen")} />
                        </div>
                      </div>
                      <div className="ui-field">
                        <label className="ui-label" htmlFor={`cas-sol-${i}`}>{tr("Solution line (optional — for your reference, not shown to students)")}</label>
                        <input id={`cas-sol-${i}`} className="ui-input cas-mono" value={p.solution}
                               onChange={e => updateFenPosition(i, 'solution', e.target.value)} placeholder={tr("e.g. Nxf7+ Rxf7 Qxc3")} />
                      </div>
                    </div>
                  ))}
                  <button type="button" className="cas-link-add" onClick={addFenPosition}>{tr("+ Add another position")}</button>

                  {/* Premium endgame picker — paid coaches pull admin trainer positions. */}
                  {subscribed ? (
                    <div className="cas-premium">
                      <label className="ui-label" htmlFor="cas-eg">{tr("⭐ Add from premium endgames")}</label>
                      <select
                        id="cas-eg"
                        className="ui-select cas-medium"
                        value={egFam}
                        onChange={async e => { const f = e.target.value; setEgFam(f); await loadPremiumEndgames(); }}
                      >
                        <option value="">{tr("Pick an endgame type…")}</option>
                        {['pawn','knight','bishop','bishop_knight','rook','queen','queen_rook','other_mixed'].map(k => (
                          <option key={k} value={k}>{k.replace('_', ' + ')}</option>
                        ))}
                      </select>
                      {egFam && egPremium && (
                        (egPremium[egFam] || []).length > 0 ? (
                          <div className="cas-premium-list">
                            {(egPremium[egFam] || []).map((p) => (
                              <div key={p._id} className="cas-premium-item">
                                <span>{p.title || (p.white || p.black ? tr("{v0} vs {v1}", { v0: p.white || 'White', v1: p.black || 'Black' }) : 'Position')}</span>
                                <button type="button" className="cas-link-add" onClick={() => addPremiumFen(p)}>{tr("+ Add")}</button>
                              </div>
                            ))}
                          </div>
                        ) : <p className="cas-hint">{tr("No premium positions in this type.")}</p>
                      )}
                    </div>
                  ) : (
                    <p className="cas-hint">
                      ⭐ <a className="ui-link" href="/coach/subscription">{tr("Subscribe")}</a> {tr("to add positions from the premium endgame library.")}
                    </p>
                  )}
                </div>
              )}

              <div className="ui-field">
                <label className="ui-label" htmlFor="cas-desc">{tr("Description / instructions")}</label>
                <textarea id="cas-desc" className="ui-textarea" rows={3} value={form.description}
                          onChange={e => update('description', e.target.value)} placeholder={tr("What should the student do?")} maxLength={2000} />
              </div>

              <div className="cas-row">
                <div className="ui-field cas-grow">
                  <label className="ui-label" htmlFor="cas-due">{tr("Due date (optional)")}</label>
                  <input id="cas-due" className="ui-input" type="date" value={form.dueDate} onChange={e => update('dueDate', e.target.value)} />
                </div>

                {/* ── SCHEDULED RELEASE ("Preset assignment") ─────────────────
                    Until its moment the assignment is invisible to students.
                    `datetime-local` gives the time as well as the day, sent as an
                    ISO instant so every timezone sees it open at the same moment. */}
                <div className="ui-field cas-grow">
                  <label className="ui-label" htmlFor="cas-release">{tr("📅 Preset assignment (optional)")}</label>
                  <div className="cas-fen-row">
                    <input id="cas-release" className="ui-input cas-grow" type="datetime-local" value={form.releaseAt}
                           onChange={e => update('releaseAt', e.target.value)} />
                    {form.releaseAt && (
                      <button type="button" className="ui-btn ui-btn-ghost" onClick={() => update('releaseAt', '')}
                              title={tr("Send this assignment straight away instead")}>
                        {tr("Clear")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <p className="cas-hint cas-release-hint">
                {form.releaseAt
                  ? <>{tr("🕒 Preset — students see this on")} <strong className="cas-strong">{new Date(form.releaseAt).toLocaleString()}</strong>{tr(". Until then it stays hidden from them.")}</>
                  : <>{tr("Leave empty to send it now. Or preset it: pick a day and time, and it reaches your students by itself — so you can set up a whole week in one sitting.")}</>}
              </p>

              <div className="ui-field">
                <span className="ui-label">{tr("Assign to *")}</span>
                <div className="cas-student-controls">
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={selectAllStudents}>{tr("Select all")}</button>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={clearStudents}>{tr("Clear")}</button>
                  {groups.length > 0 && (
                    <select
                      className="ui-select cas-batch"
                      value=""
                      onChange={e => { applyBatch(e.target.value); e.target.value = ''; }}
                      title={tr("Add all students in a batch")}
                      aria-label={tr("Add all students in a batch")}
                    >
                      <option value="">{tr("＋ Add a batch…")}</option>
                      {groups.map(g => (
                        <option key={g._id} value={g._id}>{g.name} ({g.memberCount})</option>
                      ))}
                    </select>
                  )}
                  <span className="cas-count">{form.studentIds.length} {tr("selected")}</span>
                </div>
                <div className="cas-pills cas-pills-scroll">
                  {students.map(s => {
                    const sid = s.studentId?._id;
                    if (!sid) return null;
                    const active = form.studentIds.includes(sid);
                    return (
                      <label key={sid} className="cas-pill" data-on={active ? '1' : undefined}>
                        <input type="checkbox" className="cas-pill-input" checked={active} onChange={() => toggleStudent(sid)} />
                        <span>{active ? '✓ ' : ''}{s.studentName || s.studentId?.displayName || s.studentId?.username || tr('Student')}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {createErr && <div className="ui-alert ui-alert-error">⚠️ {createErr}</div>}

              <div className="cas-modal-actions">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setShowCreate(false)} disabled={creating}>
                  {tr("Cancel")}
                </button>
                <button type="submit" className="ui-btn ui-btn-primary" disabled={creating}>
                  {creating ? tr('Creating…') : tr('Create assignment')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {reviewing && <AssignmentReview assignment={reviewing} onClose={() => setReviewing(null)} />}
      {/* Floating message button (opens coach chat popup). */}
      <CoachChatFab />
    </section>
  );
}
