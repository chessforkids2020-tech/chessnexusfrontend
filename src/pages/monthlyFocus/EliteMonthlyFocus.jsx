// src/pages/monthlyFocus/EliteMonthlyFocus.jsx
import React, { useEffect, useState, useCallback } from "react";
import api from "../../api";
import { useNavigate } from "react-router-dom";
import InlineBoardEditor from "../../components/PositionEditor/InlineBoardEditor";
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/elite-monthly-focus.css';


const EMPTY_DAY_FORM = {
  dayNumber: 1,
  title: '',
  description: '',
  taskType: 'puzzles',
  timerEnabled: false,
  timeLimit: 600,
  xpReward: 100,
  perfectBonus: 50,
  scoring: {
    puzzlePoints: 100, bestMovePoints: 150, blunderPoints: 150,
    tacticsPoints: 100, multipleChoicePoints: 100, blunderAnalysisPoints: 200,
    perfectMultiplier: 2.0
  },
  // Engine-judged puzzles (Stockfish WASM judges moves within a tolerance)
  engineJudged: false,
  engineToleranceCp: 80,
  engineDepth: 12,
  puzzles: [{ fen: '', solution: '', tag: '', userMoveCount: 1 }],
  findMistakes: {
    pgn: '', mode: 'best_moves', side: 'both',
    bestMoves: [{ moveNumber: 1, move: '', explanation: '' }],
    blunders: [{ moveNumber: 1, move: '', betterMove: '', explanation: '' }]
  },
  tacticsItems: [{ fen: '', tacticsName: '' }],
  multipleChoiceItems: [{ fen: '', question: '', options: ['', ''], correctAnswer: '', explanation: '' }],
  blunderTask: { blunderLimit: 2, thresholdCp: 150, stockfishDepth: 15 }
};

export default function EliteMonthlyFocus() {
  const navigate = useNavigate();
  const [focuses, setFocuses] = useState([]);
  const [selectedFocus, setSelectedFocus] = useState(null);
  const [focusDays, setFocusDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [canCreate, setCanCreate] = useState(true);
  const [createInfo, setCreateInfo] = useState(null); // { reason, isTrial, message }
  const [nextAllowedDate, setNextAllowedDate] = useState(null);

  // Modals
  // Which board editor is open, as `${kind}:${index}` — e.g. "puzzle:0".
  // Building a position by hand is the normal case; pasting a FEN is the
  // shortcut. A single key means only one editor can be open at a time, so the
  // form never turns into a wall of boards.
  const [boardEditor, setBoardEditor] = useState(null);

  // Auto-start schedule. Minutes past midnight IST, so 18:00 is 1080.
  const [savingSchedule, setSavingSchedule] = useState(false);
  const minuteToTime = (m) => `${String(Math.floor((m ?? 0) / 60)).padStart(2, '0')}:${String((m ?? 0) % 60).padStart(2, '0')}`;
  const timeToMinute = (t) => {
    const [h, m] = String(t || '').split(':').map(Number);
    return (Number.isFinite(h) && Number.isFinite(m)) ? h * 60 + m : 0;
  };
  const saveSchedule = async (patch) => {
    if (!selectedFocus) return;
    setSavingSchedule(true);
    try {
      const body = {
        autoStart: patch.autoStart ?? selectedFocus.autoStart ?? false,
        dailyStartMinute: patch.dailyStartMinute ?? selectedFocus.dailyStartMinute ?? 1080,
        dailyEndMinute: patch.dailyEndMinute ?? selectedFocus.dailyEndMinute ?? 1320,
      };
      const res = await api.post(`/api/elite/monthly-focus/${selectedFocus._id}/schedule`, body);
      setSelectedFocus(res.data.focus);
      setError('');
    } catch (e) {
      setError(e.response?.data?.message || 'Could not save the schedule');
    } finally {
      setSavingSchedule(false);
    }
  };

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDayForm, setShowDayForm] = useState(false);
  const [editingDay, setEditingDay] = useState(null);

  // Day results (which users completed a day + their answers)
  const [showDayResults, setShowDayResults] = useState(null); // dayNumber or null
  const [dayResults, setDayResults] = useState([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [viewingAnswers, setViewingAnswers] = useState(null);  // a single result row

  // Create focus form
  const [focusForm, setFocusForm] = useState({
    title: '', theme: 'tactics',
    startDate: '', endDate: '',
    // 'public' is the safe default. The form switches it to 'private' for a
    // coach who has students, since that is what they usually mean — but for
    // anyone else private is not a valid choice, and defaulting to it would
    // create a challenge nobody could open.
    visibility: 'public',
  });

  // Day form
  const [dayForm, setDayForm] = useState({ ...EMPTY_DAY_FORM });

  const fetchFocuses = useCallback(async (autoSelectId = null) => {
    try {
      const res = await api.get('/api/elite/monthly-focus/my-focuses');
      const list = res.data.focuses || [];
      setFocuses(list);
      // Auto-select: prefer explicitly given id, then current month's focus, then most recent
      if (list.length > 0 && !selectedFocus) {
        const thisMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
        const target =
          (autoSelectId && list.find(f => f._id === autoSelectId)) ||
          list.find(f => f.month === thisMonth) ||
          list[0];
        if (target) loadFocusDetails(target._id);
      }
    } catch {
      setError(tr('Failed to load your challenges'));
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkCanCreate = useCallback(async () => {
    try {
      const res = await api.get('/api/elite/monthly-focus/can-create');
      setCanCreate(res.data.canCreate);
      setCreateInfo(res.data || null);
      setNextAllowedDate(res.data.nextAllowedDate ? new Date(res.data.nextAllowedDate) : null);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchFocuses();
    checkCanCreate();
  }, [fetchFocuses, checkCanCreate]);

  const loadFocusDetails = async (focusId) => {
    try {
      const res = await api.get(`/api/elite/monthly-focus/${focusId}`);
      setSelectedFocus(res.data.focus);
      setFocusDays(res.data.days || []);
    } catch {
      setError(tr('Failed to load challenge details'));
    }
  };

  // ── Create focus ─────────────────────────────────────────────────────────

  const createFocus = async () => {
    if (!focusForm.title.trim()) { setError(tr('Title is required')); return; }
    try {
      const res = await api.post('/api/elite/monthly-focus', focusForm);
      setShowCreateModal(false);
      setFocusForm({ title: '', theme: 'tactics', startDate: '', endDate: '' });
      await checkCanCreate();
      await fetchFocuses(res.data.focus._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create challenge');
    }
  };

  // ── Activate / deactivate ────────────────────────────────────────────────

  const activateFocus = async (focusId) => {
    try {
      await api.post(`/api/elite/monthly-focus/${focusId}/activate`);
      await fetchFocuses(focusId);
      loadFocusDetails(focusId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to activate');
    }
  };

  const deactivateFocus = async (focusId) => {
    try {
      await api.post(`/api/elite/monthly-focus/${focusId}/deactivate`);
      await fetchFocuses(focusId);
      loadFocusDetails(focusId);
    } catch {
      setError(tr('Failed to deactivate'));
    }
  };

  // ── Day start / stop / reset (owner-controlled, like admin) ──────────────

  const isDayRunning = (day) => {
    if (!day || !day.isStarted || !day.endTime) return false;
    return new Date() < new Date(day.endTime);
  };

  const formatTimeRemaining = (endTime) => {
    const remaining = new Date(endTime) - new Date();
    if (remaining <= 0) return 'Ended';
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    return tr("{h}h {m}m left", { h: h, m: m });
  };

  const startDay = async (dayNumber) => {
    if (!window.confirm(tr("Start Day {dayNumber}? Users will have 24 hours to complete it.", { dayNumber: dayNumber }))) return;
    try {
      await api.post(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}/start`);
      loadFocusDetails(selectedFocus._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start day');
    }
  };

  const stopDay = async (dayNumber) => {
    if (!window.confirm(tr("Stop Day {dayNumber}? Users will no longer be able to submit.", { dayNumber: dayNumber }))) return;
    try {
      await api.post(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}/stop`);
      loadFocusDetails(selectedFocus._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to stop day');
    }
  };

  const resetDay = async (dayNumber) => {
    if (!window.confirm(tr("Reset Day {dayNumber}? This clears all user submissions and lets you start it again.", { dayNumber: dayNumber }))) return;
    try {
      await api.post(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}/reset`);
      loadFocusDetails(selectedFocus._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset day');
    }
  };

  const viewDayResults = async (dayNumber) => {
    setShowDayResults(dayNumber);
    setLoadingResults(true);
    setDayResults([]);
    try {
      const res = await api.get(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}/results`);
      setDayResults(res.data.results || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load results');
    } finally {
      setLoadingResults(false);
    }
  };

  // ── Day management ───────────────────────────────────────────────────────

  const resetDayForm = (dayNum = 1) => {
    setDayForm({ ...EMPTY_DAY_FORM, dayNumber: dayNum });
  };

  const openNewDayForm = (dayNum) => {
    resetDayForm(dayNum || (focusDays.length + 1));
    setEditingDay(null);
    setShowDayForm(true);
  };

  const editDay = async (dayNumber) => {
    try {
      const res = await api.get(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}`);
      const d = res.data.day;
      setDayForm({
        dayNumber: d.dayNumber,
        title: d.title || '',
        description: d.description || '',
        taskType: d.taskType,
        timerEnabled: d.timerEnabled,
        timeLimit: d.timeLimit || 600,
        xpReward: d.xpReward,
        perfectBonus: d.perfectBonus || 50,
        scoring: d.scoring || EMPTY_DAY_FORM.scoring,
        engineJudged: d.engineJudged || false,
        engineToleranceCp: d.engineToleranceCp ?? 80,
        engineDepth: d.engineDepth ?? 12,
        puzzles: d.puzzles?.length
          ? d.puzzles.map(p => ({ fen: p.fen || '', solution: p.solution || '', tag: p.tag || '', userMoveCount: p.userMoveCount || 1 }))
          : [{ fen: '', solution: '', tag: '', userMoveCount: 1 }],
        findMistakes: d.findMistakes || EMPTY_DAY_FORM.findMistakes,
        tacticsItems: d.tacticsItems?.length ? d.tacticsItems : [{ fen: '', tacticsName: '' }],
        multipleChoiceItems: d.multipleChoiceItems?.length ? d.multipleChoiceItems : [{ fen: '', question: '', options: ['', ''], correctAnswer: '', explanation: '' }],
        blunderTask: d.blunderTask || EMPTY_DAY_FORM.blunderTask
      });
      setEditingDay(dayNumber);
      setShowDayForm(true);
    } catch {
      setError(tr('Failed to load day for editing'));
    }
  };

  const saveDay = async () => {
    const dayData = {
      dayNumber: dayForm.dayNumber,
      title: dayForm.title || tr("Day {dayNumber}", { dayNumber: dayForm.dayNumber }),
      description: dayForm.description,
      taskType: dayForm.taskType,
      timerEnabled: dayForm.timerEnabled,
      timeLimit: dayForm.timerEnabled ? dayForm.timeLimit : 0,
      xpReward: dayForm.xpReward,
      perfectBonus: dayForm.perfectBonus,
      scoring: dayForm.scoring
    };

    if (dayForm.taskType === 'puzzles') {
      dayData.engineJudged = dayForm.engineJudged;
      dayData.engineToleranceCp = dayForm.engineToleranceCp;
      dayData.engineDepth = dayForm.engineDepth;
      if (dayForm.engineJudged) {
        // Engine-judged: keep puzzles with a FEN; solution optional, move count required
        dayData.puzzles = dayForm.puzzles
          .filter(p => p.fen)
          .map(p => ({ fen: p.fen, solution: p.solution || '', tag: p.tag || '', userMoveCount: parseInt(p.userMoveCount) || 1 }));
      } else {
        dayData.puzzles = dayForm.puzzles.filter(p => p.fen && p.solution);
      }
    } else if (dayForm.taskType === 'find_mistakes') {
      dayData.findMistakes = {
        pgn: dayForm.findMistakes.pgn, mode: dayForm.findMistakes.mode, side: dayForm.findMistakes.side,
        bestMoves: dayForm.findMistakes.mode !== 'blunders' ? dayForm.findMistakes.bestMoves.filter(m => m.move) : [],
        blunders: dayForm.findMistakes.mode !== 'best_moves' ? dayForm.findMistakes.blunders.filter(b => b.move) : []
      };
    } else if (dayForm.taskType === 'tactics_identification') {
      dayData.tacticsItems = dayForm.tacticsItems.filter(t => t.fen && t.tacticsName);
    } else if (dayForm.taskType === 'multiple_choice') {
      dayData.multipleChoiceItems = dayForm.multipleChoiceItems.filter(i => i.fen && i.question && i.options.length >= 2 && i.correctAnswer);
    } else if (dayForm.taskType === 'pgn_blunder_analysis') {
      dayData.blunderTask = dayForm.blunderTask;
    }

    try {
      await api.post(`/api/elite/monthly-focus/${selectedFocus._id}/day`, dayData);
      setShowDayForm(false);
      setEditingDay(null);
      loadFocusDetails(selectedFocus._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save day');
    }
  };

  const deleteDay = async (dayNumber) => {
    if (!window.confirm(tr("Delete Day {dayNumber}?", { dayNumber: dayNumber }))) return;
    try {
      await api.delete(`/api/elite/monthly-focus/${selectedFocus._id}/day/${dayNumber}`);
      loadFocusDetails(selectedFocus._id);
    } catch {
      setError(tr('Failed to delete day'));
    }
  };

  // ── Array helpers ────────────────────────────────────────────────────────

  const updatePuzzle = (i, field, val) => {
    const p = [...dayForm.puzzles]; p[i] = { ...p[i], [field]: val };
    setDayForm({ ...dayForm, puzzles: p });
  };
  const addPuzzle = () => {
    if (dayForm.puzzles.length < 20) setDayForm({ ...dayForm, puzzles: [...dayForm.puzzles, { fen: '', solution: '', tag: '', userMoveCount: 1 }] });
  };
  const removePuzzle = (i) => {
    const p = dayForm.puzzles.filter((_, idx) => idx !== i);
    setDayForm({ ...dayForm, puzzles: p.length ? p : [{ fen: '', solution: '', tag: '', userMoveCount: 1 }] });
  };

  const updateTactics = (i, field, val) => {
    const t = [...dayForm.tacticsItems]; t[i] = { ...t[i], [field]: val };
    setDayForm({ ...dayForm, tacticsItems: t });
  };
  const addTactics = () => setDayForm({ ...dayForm, tacticsItems: [...dayForm.tacticsItems, { fen: '', tacticsName: '' }] });
  const removeTactics = (i) => {
    const t = dayForm.tacticsItems.filter((_, idx) => idx !== i);
    setDayForm({ ...dayForm, tacticsItems: t.length ? t : [{ fen: '', tacticsName: '' }] });
  };

  const updateMC = (i, field, val) => {
    const mc = [...dayForm.multipleChoiceItems]; mc[i] = { ...mc[i], [field]: val };
    setDayForm({ ...dayForm, multipleChoiceItems: mc });
  };
  const addMC = () => setDayForm({ ...dayForm, multipleChoiceItems: [...dayForm.multipleChoiceItems, { fen: '', question: '', options: ['', ''], correctAnswer: '', explanation: '' }] });
  const removeMC = (i) => {
    const mc = dayForm.multipleChoiceItems.filter((_, idx) => idx !== i);
    setDayForm({ ...dayForm, multipleChoiceItems: mc.length ? mc : [{ fen: '', question: '', options: ['', ''], correctAnswer: '', explanation: '' }] });
  };
  const updateMCOption = (mi, oi, val) => {
    const mc = [...dayForm.multipleChoiceItems];
    const opts = [...mc[mi].options]; opts[oi] = val;
    mc[mi] = { ...mc[mi], options: opts };
    setDayForm({ ...dayForm, multipleChoiceItems: mc });
  };
  const addMCOption = (mi) => {
    const mc = [...dayForm.multipleChoiceItems];
    if (mc[mi].options.length < 6) { mc[mi] = { ...mc[mi], options: [...mc[mi].options, ''] }; setDayForm({ ...dayForm, multipleChoiceItems: mc }); }
  };
  const removeMCOption = (mi, oi) => {
    const mc = [...dayForm.multipleChoiceItems];
    const opts = mc[mi].options.filter((_, i) => i !== oi);
    mc[mi] = { ...mc[mi], options: opts.length >= 2 ? opts : mc[mi].options };
    setDayForm({ ...dayForm, multipleChoiceItems: mc });
  };

  const updateBestMove = (i, field, val) => {
    const bm = [...dayForm.findMistakes.bestMoves]; bm[i] = { ...bm[i], [field]: val };
    setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, bestMoves: bm } });
  };
  const addBestMove = () => setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, bestMoves: [...dayForm.findMistakes.bestMoves, { moveNumber: dayForm.findMistakes.bestMoves.length + 1, move: '', explanation: '' }] } });
  const removeBestMove = (i) => {
    const bm = dayForm.findMistakes.bestMoves.filter((_, idx) => idx !== i);
    setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, bestMoves: bm.length ? bm : [{ moveNumber: 1, move: '', explanation: '' }] } });
  };

  const updateBlunder = (i, field, val) => {
    const bl = [...dayForm.findMistakes.blunders]; bl[i] = { ...bl[i], [field]: val };
    setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, blunders: bl } });
  };
  const addBlunder = () => setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, blunders: [...dayForm.findMistakes.blunders, { moveNumber: dayForm.findMistakes.blunders.length + 1, move: '', betterMove: '', explanation: '' }] } });
  const removeBlunder = (i) => {
    const bl = dayForm.findMistakes.blunders.filter((_, idx) => idx !== i);
    setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, blunders: bl.length ? bl : [{ moveNumber: 1, move: '', betterMove: '', explanation: '' }] } });
  };

  // One board-editor toggle + inline editor, shared by puzzles, tactics and MCQ.
  const fenField = (key, value, onChange) => (
    <div className="ui-field">
      <div className="emf-fen-head">
        <label className="ui-label">{tr("FEN *")}</label>
        <button
          type="button"
          className="ui-btn ui-btn-secondary ui-btn-sm"
          onClick={() => setBoardEditor(boardEditor === key ? null : key)}
        >
          {boardEditor === key ? '✕ Close board' : '♞ Set up on board'}
        </button>
      </div>
      <input className="ui-input" placeholder={tr("Paste a FEN, or build the position on the board")} value={value}
        onChange={e => onChange(e.target.value)} />
      {boardEditor === key && (
        <div className="emf-board-editor">
          <InlineBoardEditor
            initialFen={value}
            onApply={fen => { onChange(fen); setBoardEditor(null); }}
            onCancel={() => setBoardEditor(null)}
          />
        </div>
      )}
    </div>
  );

  const closeDayForm = () => { setShowDayForm(false); setEditingDay(null); };

  if (loading) {
    return (
      <div className="ui-page emf-page">
        <div className="emf-wrap"><div className="ui-card emf-state">{tr("Loading your challenges…")}</div></div>
      </div>
    );
  }

  return (
    <div className="ui-page emf-page">
     <div className="emf-wrap">
      {/* Header */}
      <header className="emf-head">
        <h1 className="emf-title">{tr("✨ My Monthly Focus Challenges")}</h1>
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm emf-back" onClick={() => navigate('/monthly-focus')}>
          {tr("← Back to Challenges")}
        </button>
      </header>

      {error && (
        <div className="ui-alert ui-alert-error emf-error" role="alert">
          <span className="emf-error-text">{error}</span>
          <button type="button" className="emf-error-close" onClick={() => setError('')} aria-label={tr("Close")}>×</button>
        </div>
      )}

      <div className="emf-grid">
        {/* Sidebar */}
        <aside className="ui-card emf-side">
          <h2 className="emf-side-title">{tr("My Challenges")}</h2>

          {/* Can create banner */}
          {canCreate ? (
            <div className="emf-note emf-note--ok">
              {createInfo?.isTrial
                ? '✨ You can create your ONE free Monthly Focus. After this, it becomes an Elite feature.'
                : '✅ You can create 1 challenge this month'}
            </div>
          ) : createInfo?.reason === 'coach_trial_used' ? (
            <div className="emf-note">
              {tr("💎 You've used your free Monthly Focus.")}<br />
              {tr("Creating more is an")} <strong>{tr("Elite")}</strong> {tr("feature.")}
            </div>
          ) : createInfo?.reason === 'month_used' ? (
            <div className="emf-note">
              {tr("⏳ Already created this month.")}<br />
              {tr("Next allowed:")} <strong>{nextAllowedDate ? nextAllowedDate.toDateString() : tr('1st of next month')}</strong>
            </div>
          ) : (
            <div className="emf-note">
              {tr("💎 Monthly Focus creation is an")} <strong>{tr("Elite")}</strong> {tr("feature.")}
            </div>
          )}

          <button
            type="button"
            className="ui-btn ui-btn-primary ui-btn-block"
            onClick={() => {
              if (!canCreate) return;
              // Pre-select private for a coach who has students — that is almost
              // always what they mean — while leaving it public for everyone
              // else, for whom private is not a workable choice.
              setFocusForm(f => ({
                ...f,
                visibility: (createInfo?.isCoach && createInfo?.studentCount > 0) ? 'private' : 'public',
              }));
              setShowCreateModal(true);
            }}
            disabled={!canCreate}
          >
            {tr("+ Create Challenge")}
          </button>

          <div className="emf-focus-list">
            {focuses.map(focus => (
              <button
                type="button"
                key={focus._id}
                className={`emf-focus${selectedFocus?._id === focus._id ? ' on' : ''}`}
                onClick={() => loadFocusDetails(focus._id)}
                aria-pressed={selectedFocus?._id === focus._id}
              >
                <span className="emf-focus-title">{focus.title}</span>
                <span className="emf-focus-month">{focus.month}</span>
                <span className={focus.status === 'active' ? 'ui-badge ui-badge-success' : focus.status === 'draft' ? 'ui-badge ui-badge-warning' : 'emf-chip'}>
                  {focus.status}
                </span>
              </button>
            ))}
          </div>

          {focuses.length === 0 && (
            <div className="emf-side-empty">{tr("No challenges yet. Create your first one!")}</div>
          )}
        </aside>

        {/* Main panel */}
        <section className="ui-card emf-main">
          {!selectedFocus ? (
            <div className="emf-main-empty">
              <h2 className="emf-main-empty-title">{tr("Select or Create a Challenge")}</h2>
              <p className="emf-main-empty-text">{tr("Choose a challenge from the sidebar or create a new one")}</p>
            </div>
          ) : (
            <>
              {/* Focus header */}
              <div className="emf-focus-head">
                <div className="emf-focus-head-text">
                  <h2 className="emf-focus-name">{selectedFocus.title}</h2>
                  <p className="emf-focus-meta">
                    {selectedFocus.month} {tr("• Theme:")} {selectedFocus.theme}
                    {/* Say who can join. A coach needs to see at a glance whether
                        a challenge is going out to the whole platform. */}
                    {' • '}
                    <span className="emf-visibility">
                      {selectedFocus.visibility === 'private' ? '🔒 My students only' : '🌍 Public'}
                    </span>
                  </p>
                </div>
                <div className="emf-focus-actions">
                  {selectedFocus.status === 'draft' && (
                    <button type="button" className="ui-btn ui-btn-primary" onClick={() => activateFocus(selectedFocus._id)}>
                      {tr("✓ Activate")}
                    </button>
                  )}
                  {selectedFocus.status === 'active' && (
                    <button type="button" className="ui-btn ui-btn-secondary" onClick={() => deactivateFocus(selectedFocus._id)}>
                      {tr("Deactivate")}
                    </button>
                  )}
                </div>
              </div>

              {/* Info */}
              {selectedFocus.status === 'draft' && (
                <div className="ui-alert ui-alert-warning emf-alert">
                  {tr("📝 Draft — Add at least 1 day, then activate to make it live for all users.")}
                </div>
              )}
              {selectedFocus.status === 'active' && (
                <div className="ui-alert ui-alert-success emf-alert">
                  <span>
                    {tr("🟢 Active — This challenge is live. Press")} <strong>{tr("▶️ Start Day")}</strong> {tr("on a day below to open it for 24 hours (one day runs at a time).")}
                  </span>
                </div>
              )}

              {/* AUTO-START — only once all 7 days exist. A partial challenge is
                  still being built, and opening its days automatically would
                  push unfinished content to students, so 1-6 days stay manual. */}
              <div className={`emf-auto${focusDays.length >= 7 ? ' ready' : ''}`}>
                {focusDays.length >= 7 ? (
                  <>
                    <label className="ui-check-row emf-auto-toggle">
                      <input
                        type="checkbox"
                        className="ui-checkbox"
                        checked={!!selectedFocus.autoStart}
                        disabled={savingSchedule}
                        onChange={e => saveSchedule({ autoStart: e.target.checked })}
                      />
                      {tr("⏰ Start each day automatically")}
                    </label>
                    <p className="emf-auto-text emf-indent">
                      {selectedFocus.autoStart
                        ? 'Day 1 opens on the start date, day 2 the next day, and so on — you do not have to be here.'
                        : 'You start each day yourself. Turn this on and the days open on schedule.'}
                    </p>
                    {selectedFocus.autoStart && (
                      <div className="emf-row emf-indent">
                        <div className="ui-field">
                          <label className="ui-label" htmlFor="emf-opens">{tr("Opens at (IST)")}</label>
                          <input id="emf-opens" className="ui-input" type="time" disabled={savingSchedule}
                            value={minuteToTime(selectedFocus.dailyStartMinute ?? 1080)}
                            onChange={e => saveSchedule({ dailyStartMinute: timeToMinute(e.target.value) })} />
                        </div>
                        <div className="ui-field">
                          <label className="ui-label" htmlFor="emf-closes">{tr("Closes at (IST)")}</label>
                          <input id="emf-closes" className="ui-input" type="time" disabled={savingSchedule}
                            value={minuteToTime(selectedFocus.dailyEndMinute ?? 1320)}
                            onChange={e => saveSchedule({ dailyEndMinute: timeToMinute(e.target.value) })} />
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="emf-auto-text">
                    ⏰ <strong>{tr("Auto-start needs all 7 days.")}</strong> {tr("You have")} {focusDays.length} —{' '}
                    {tr("add")} {7 - focusDays.length} {tr("more and you can have the days open themselves.")}{' '}
                    Until then you start each day yourself.
                  </p>
                )}
              </div>

              {/* Days section */}
              <div className="emf-days-head">
                <h3 className="emf-days-title">{tr("Days (1–7)")}</h3>
                <button
                  type="button"
                  className="ui-btn ui-btn-primary ui-btn-sm"
                  onClick={() => openNewDayForm()}
                  disabled={focusDays.length >= 7}
                >
                  {tr("+ Add Day")}
                </button>
              </div>

              {focusDays.length === 0 ? (
                <div className="emf-days-empty">
                  <p>{tr("No days yet. Add days 1–7 to build your challenge cycle.")}</p>
                </div>
              ) : (
                <div className="emf-days">
                  {[1, 2, 3, 4, 5, 6, 7].map(dayNum => {
                    const day = focusDays.find(d => d.dayNumber === dayNum);
                    const running = day && isDayRunning(day);
                    return (
                      <div key={dayNum} className={`emf-day${day ? '' : ' empty'}`}>
                        <div className="emf-day-info">
                          <strong className="emf-day-num">{tr("Day")} {dayNum}</strong>
                          {day ? (
                            <>
                              <span className="emf-day-title">{day.title}</span>
                              <span className="emf-chip">{day.taskType.replace(/_/g, ' ')}</span>
                              <span className="emf-day-xp">{day.xpReward} {tr("XP")}</span>
                              {day.isStarted ? (
                                <span className={running ? 'ui-badge ui-badge-success' : 'emf-chip'}>
                                  {running ? tr("LIVE — {v0}", { v0: formatTimeRemaining(day.endTime) }) : tr('ENDED')}
                                </span>
                              ) : (
                                <span className="emf-chip">{tr("NOT STARTED")}</span>
                              )}
                            </>
                          ) : (
                            <span className="emf-day-title">{tr("Not created")}</span>
                          )}
                        </div>
                        <div className="emf-day-actions">
                          {day ? (
                            <>
                              {/* Start / Stop / Reset — only when challenge is active */}
                              {selectedFocus.status === 'active' && !day.isStarted && (
                                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => startDay(dayNum)}>
                                  {tr("▶️ Start Day")}
                                </button>
                              )}
                              {selectedFocus.status === 'active' && running && (
                                <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => stopDay(dayNum)}>
                                  {tr("⏹️ Stop")}
                                </button>
                              )}
                              {selectedFocus.status === 'active' && day.isStarted && !running && (
                                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => resetDay(dayNum)}>
                                  {tr("🔄 Reset")}
                                </button>
                              )}
                              {day.isStarted && (
                                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => viewDayResults(dayNum)}>
                                  {tr("📊 Results")}
                                </button>
                              )}
                              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => editDay(dayNum)}>
                                {tr("✏️ Edit")}
                              </button>
                              <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => deleteDay(dayNum)}
                                aria-label={tr("Delete Day {dayNumber}?", { dayNumber: dayNum })}>
                                🗑️
                              </button>
                            </>
                          ) : (
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openNewDayForm(dayNum)}>
                              {tr("+ Create")}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
     </div>

      {/* ── Create Challenge Modal ─────────────────────────────────────────── */}
      {showCreateModal && (
        <div className="emf-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="ui-card emf-modal" role="dialog" aria-modal="true" aria-labelledby="emf-create-title" onClick={e => e.stopPropagation()}>
            <h2 id="emf-create-title" className="emf-modal-title">{tr("✨ Create Monthly Focus Challenge")}</h2>
            <p className="emf-modal-sub">
              {tr("You can create")} <strong>{tr("1 challenge per month")}</strong>{tr(". Once created, add up to 7 days then activate.")}
            </p>

            <div className="emf-form">
              <div className="ui-field">
                <label className="ui-label" htmlFor="emf-f-title">{tr("Title *")}</label>
                <input id="emf-f-title" className="ui-input" placeholder={tr("e.g., Endgame Mastery — June 2026")}
                  value={focusForm.title} onChange={e => setFocusForm({ ...focusForm, title: e.target.value })} />
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="emf-f-theme">{tr("Theme")}</label>
                <select id="emf-f-theme" className="ui-select" value={focusForm.theme} onChange={e => setFocusForm({ ...focusForm, theme: e.target.value })}>
                  <option value="tactics">{tr("Tactics")}</option>
                  <option value="strategy">{tr("Strategy")}</option>
                  <option value="endgame">{tr("Endgame")}</option>
                  <option value="opening">{tr("Opening")}</option>
                  <option value="mixed">{tr("Mixed")}</option>
                </select>
              </div>

              <div className="emf-row">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-f-start">{tr("Start Date")}</label>
                  <input id="emf-f-start" className="ui-input" type="date" value={focusForm.startDate}
                    onChange={e => setFocusForm({ ...focusForm, startDate: e.target.value })} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-f-end">{tr("End Date")}</label>
                  <input id="emf-f-end" className="ui-input" type="date" value={focusForm.endDate}
                    onChange={e => setFocusForm({ ...focusForm, endDate: e.target.value })} />
                </div>
              </div>

              {/* "My students only" is a COACH concept. An elite member or
                  supporter has no students, so offering it would be a choice that
                  cannot work — their challenges are always public. A coach with no
                  accepted students yet is told why the option is unavailable. */}
              {createInfo?.isCoach && createInfo?.studentCount > 0 ? (
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-f-vis">{tr("Who can join?")}</label>
                  <select id="emf-f-vis" className="ui-select" value={focusForm.visibility}
                    onChange={e => setFocusForm({ ...focusForm, visibility: e.target.value })}>
                    <option value="private">{tr("My students only (private)")}</option>
                    <option value="public">{tr("Anyone on Chess Nexus (public)")}</option>
                  </select>
                  <p className="ui-hint">
                    {focusForm.visibility === 'private'
                      ? tr("Only your {studentCount} accepted student{v1} can join. Everyone else sees it listed as a closed activity under your name. The student list is fixed when you create it.", { studentCount: createInfo.studentCount, v1: createInfo.studentCount === 1 ? '' : 's' })
                      : 'Every player on Chess Nexus can find and join this challenge.'}
                  </p>
                </div>
              ) : (
                <p className="ui-hint">
                  {tr("🌍 This challenge will be")} <strong>{tr("open to everyone")}</strong> {tr("on Chess Nexus.")}
                  {createInfo?.isCoach && createInfo?.studentCount === 0
                    ? ' Enrol students to be able to run a private, students-only challenge.'
                    : ''}
                </p>
              )}
            </div>

            <div className="emf-modal-actions">
              <button type="button" className="ui-btn ui-btn-primary" onClick={createFocus}>
                {tr("Create Challenge")}
              </button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowCreateModal(false)}>
                {tr("Cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Day Form Modal ─────────────────────────────────────────────────── */}
      {showDayForm && (
        <div className="emf-overlay" onClick={closeDayForm}>
          <div className="ui-card emf-modal emf-modal--wide" role="dialog" aria-modal="true" aria-labelledby="emf-day-title" onClick={e => e.stopPropagation()}>
            <h2 id="emf-day-title" className="emf-modal-title">
              {editingDay ? tr("Edit Day {editingDay}", { editingDay: editingDay }) : tr("Add Day {dayNumber}", { dayNumber: dayForm.dayNumber })}
            </h2>

            <div className="emf-form">
              {/* Day Number + Title */}
              <div className="emf-row emf-row--1-2">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-d-num">{tr("Day Number")}</label>
                  <select id="emf-d-num" className="ui-select" value={dayForm.dayNumber}
                    onChange={e => setDayForm({ ...dayForm, dayNumber: parseInt(e.target.value) })}
                    disabled={!!editingDay}>
                    {[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>Day {n}</option>)}
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-d-title">{tr("Title")}</label>
                  <input id="emf-d-title" className="ui-input" placeholder={tr("Day {dayNumber}", { dayNumber: dayForm.dayNumber })}
                    value={dayForm.title} onChange={e => setDayForm({ ...dayForm, title: e.target.value })} />
                </div>
              </div>

              <div className="ui-field">
                <label className="ui-label" htmlFor="emf-d-desc">{tr("Description (optional)")}</label>
                <input id="emf-d-desc" className="ui-input" placeholder={tr("Brief description of this day's task")}
                  value={dayForm.description} onChange={e => setDayForm({ ...dayForm, description: e.target.value })} />
              </div>

              {/* Task type + XP */}
              <div className="emf-row emf-row--2-1-1">
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-d-type">{tr("Task Type *")}</label>
                  <select id="emf-d-type" className="ui-select" value={dayForm.taskType}
                    onChange={e => setDayForm({ ...dayForm, taskType: e.target.value })}>
                    <option value="puzzles">{tr("🧩 Puzzles (FEN + Solution)")}</option>
                    <option value="find_mistakes">{tr("🔍 Find Mistakes (PGN)")}</option>
                    <option value="tactics_identification">{tr("🎯 Tactics Identification")}</option>
                    <option value="multiple_choice">{tr("❓ Multiple Choice")}</option>
                    <option value="pgn_blunder_analysis">{tr("📊 PGN Blunder Analysis")}</option>
                  </select>
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-d-xp">{tr("XP Reward")}</label>
                  <input id="emf-d-xp" className="ui-input" type="number" value={dayForm.xpReward}
                    onChange={e => setDayForm({ ...dayForm, xpReward: parseInt(e.target.value) || 100 })} />
                </div>
                <div className="ui-field">
                  <label className="ui-label" htmlFor="emf-d-bonus">{tr("Perfect Bonus XP")}</label>
                  <input id="emf-d-bonus" className="ui-input" type="number" value={dayForm.perfectBonus}
                    onChange={e => setDayForm({ ...dayForm, perfectBonus: parseInt(e.target.value) || 50 })} />
                </div>
              </div>

              {/* Timer */}
              <div className="emf-stack">
                <label className="ui-check-row">
                  <input type="checkbox" className="ui-checkbox" checked={dayForm.timerEnabled}
                    onChange={e => setDayForm({ ...dayForm, timerEnabled: e.target.checked })} />
                  {tr("Enable Timer")}
                </label>
                {dayForm.timerEnabled && (
                  <div className="ui-field emf-indent emf-narrow">
                    <label className="ui-label" htmlFor="emf-d-time">{tr("Time Limit (seconds)")}</label>
                    <input id="emf-d-time" className="ui-input" type="number" value={dayForm.timeLimit}
                      onChange={e => setDayForm({ ...dayForm, timeLimit: parseInt(e.target.value) || 600 })} />
                    <span className="ui-hint">= {Math.floor(dayForm.timeLimit / 60)} min</span>
                  </div>
                )}
              </div>

              {/* Task-specific content */}

              {/* PUZZLES */}
              {dayForm.taskType === 'puzzles' && (
                <div className="emf-group">
                  {/* Engine-judged toggle */}
                  <div className="emf-engine">
                    <label className="ui-check-row emf-engine-toggle">
                      <input type="checkbox" className="ui-checkbox" checked={dayForm.engineJudged}
                        onChange={e => setDayForm({ ...dayForm, engineJudged: e.target.checked })} />
                      {tr("🤖 Stockfish-judged (accept any strong move, not just one saved line)")}
                    </label>
                    <p className="ui-hint emf-indent">
                      The user plays, Stockfish replies in their browser. A move counts if it's within the tolerance of the engine's best.
                      You don't enter a solution line — just how many moves the user must play.
                    </p>
                    {dayForm.engineJudged && (
                      <div className="emf-row emf-indent">
                        <div className="ui-field">
                          <label className="ui-label" htmlFor="emf-e-tol">{tr("Tolerance (centipawns)")}</label>
                          <input id="emf-e-tol" className="ui-input" type="number" min="0" max="500" value={dayForm.engineToleranceCp}
                            onChange={e => setDayForm({ ...dayForm, engineToleranceCp: parseInt(e.target.value) || 0 })} />
                          <span className="ui-hint">{tr("Lower = stricter. ~50 strict, ~100 lenient.")}</span>
                        </div>
                        <div className="ui-field">
                          <label className="ui-label" htmlFor="emf-e-depth">{tr("Engine depth")}</label>
                          <input id="emf-e-depth" className="ui-input" type="number" min="6" max="18" value={dayForm.engineDepth}
                            onChange={e => setDayForm({ ...dayForm, engineDepth: parseInt(e.target.value) || 12 })} />
                          <span className="ui-hint">{tr("Higher = stronger but slower in-browser.")}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="emf-group-head">
                    <strong className="emf-group-title">{tr("Puzzles (")}{dayForm.puzzles.length}/20)</strong>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={addPuzzle}>{tr("+ Add Puzzle")}</button>
                  </div>
                  {dayForm.puzzles.map((p, i) => (
                    <div key={i} className="emf-item">
                      <div className="emf-item-head">
                        <strong className="emf-item-title">{tr("Puzzle")} {i + 1}</strong>
                        {dayForm.puzzles.length > 1 && (
                          <button type="button" className="emf-remove" onClick={() => removePuzzle(i)}>{tr("Remove")}</button>
                        )}
                      </div>
                      {fenField('puzzle:' + i, p.fen, v => updatePuzzle(i, 'fen', v))}
                      {dayForm.engineJudged ? (
                        <>
                          <div className="ui-field emf-narrow">
                            <label className="ui-label">{tr("User moves required *")}</label>
                            <input className="ui-input" type="number" min="1" max="10"
                              value={p.userMoveCount || 1}
                              onChange={e => updatePuzzle(i, 'userMoveCount', parseInt(e.target.value) || 1)} />
                          </div>
                          <div className="ui-field">
                            <label className="ui-label">{tr("Solution line (optional — hint/reference only)")}</label>
                            <input className="ui-input" placeholder={tr("optional, e.g., Qh5 g6 Qxe5")} value={p.solution}
                              onChange={e => updatePuzzle(i, 'solution', e.target.value)} />
                          </div>
                        </>
                      ) : (
                        <div className="ui-field">
                          <label className="ui-label">{tr("Solution *")}</label>
                          <input className="ui-input" placeholder={tr("e.g., e4 d5 Nf3")} value={p.solution}
                            onChange={e => updatePuzzle(i, 'solution', e.target.value)} />
                        </div>
                      )}
                      <div className="ui-field">
                        <label className="ui-label">{tr("Tag (optional)")}</label>
                        <input className="ui-input" placeholder={tr("e.g., pin, fork, skewer")} value={p.tag || ''}
                          onChange={e => updatePuzzle(i, 'tag', e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* FIND MISTAKES */}
              {dayForm.taskType === 'find_mistakes' && (
                <div className="emf-group">
                  <strong className="emf-group-title">{tr("Find Mistakes")}</strong>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="emf-fm-pgn">{tr("PGN *")}</label>
                    <textarea id="emf-fm-pgn" className="ui-textarea emf-mono" placeholder={tr("Paste PGN here")}
                      value={dayForm.findMistakes.pgn}
                      onChange={e => setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, pgn: e.target.value } })} />
                  </div>
                  <div className="emf-row">
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="emf-fm-mode">{tr("Mode")}</label>
                      <select id="emf-fm-mode" className="ui-select" value={dayForm.findMistakes.mode}
                        onChange={e => setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, mode: e.target.value } })}>
                        <option value="best_moves">{tr("Best Moves")}</option>
                        <option value="blunders">{tr("Blunders")}</option>
                        <option value="both">{tr("Both")}</option>
                      </select>
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="emf-fm-side">{tr("Side")}</label>
                      <select id="emf-fm-side" className="ui-select" value={dayForm.findMistakes.side}
                        onChange={e => setDayForm({ ...dayForm, findMistakes: { ...dayForm.findMistakes, side: e.target.value } })}>
                        <option value="both">{tr("Both")}</option>
                        <option value="white">{tr("White")}</option>
                        <option value="black">{tr("Black")}</option>
                      </select>
                    </div>
                  </div>

                  {dayForm.findMistakes.mode !== 'blunders' && (
                    <>
                      <div className="emf-group-head">
                        <strong className="emf-item-title">{tr("Best Moves")}</strong>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={addBestMove}>{tr("+ Add")}</button>
                      </div>
                      {dayForm.findMistakes.bestMoves.map((m, i) => (
                        <div key={i} className="emf-item">
                          <div className="emf-inline">
                            <input className="ui-input emf-move-no" type="number" placeholder={tr("Move #")} value={m.moveNumber}
                              onChange={e => updateBestMove(i, 'moveNumber', parseInt(e.target.value))} aria-label={tr("Move #")} />
                            <input className="ui-input" placeholder={tr("Best move (e.g., Nf3)")} value={m.move}
                              onChange={e => updateBestMove(i, 'move', e.target.value)} />
                            {dayForm.findMistakes.bestMoves.length > 1 && (
                              <button type="button" className="emf-remove" onClick={() => removeBestMove(i)} aria-label={tr("Remove")}>✕</button>
                            )}
                          </div>
                          <input className="ui-input" placeholder={tr("Explanation (optional)")} value={m.explanation}
                            onChange={e => updateBestMove(i, 'explanation', e.target.value)} />
                        </div>
                      ))}
                    </>
                  )}

                  {dayForm.findMistakes.mode !== 'best_moves' && (
                    <>
                      <div className="emf-group-head">
                        <strong className="emf-item-title">{tr("Blunders")}</strong>
                        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={addBlunder}>{tr("+ Add")}</button>
                      </div>
                      {dayForm.findMistakes.blunders.map((b, i) => (
                        <div key={i} className="emf-item">
                          <div className="emf-inline">
                            <input className="ui-input emf-move-no" type="number" placeholder={tr("Move #")} value={b.moveNumber}
                              onChange={e => updateBlunder(i, 'moveNumber', parseInt(e.target.value))} aria-label={tr("Move #")} />
                            <input className="ui-input" placeholder={tr("Blunder move")} value={b.move}
                              onChange={e => updateBlunder(i, 'move', e.target.value)} />
                            <input className="ui-input" placeholder={tr("Better move")} value={b.betterMove}
                              onChange={e => updateBlunder(i, 'betterMove', e.target.value)} />
                            {dayForm.findMistakes.blunders.length > 1 && (
                              <button type="button" className="emf-remove" onClick={() => removeBlunder(i)} aria-label={tr("Remove")}>✕</button>
                            )}
                          </div>
                          <input className="ui-input" placeholder={tr("Explanation (optional)")} value={b.explanation}
                            onChange={e => updateBlunder(i, 'explanation', e.target.value)} />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}

              {/* TACTICS IDENTIFICATION */}
              {dayForm.taskType === 'tactics_identification' && (
                <div className="emf-group">
                  <div className="emf-group-head">
                    <strong className="emf-group-title">{tr("Tactics Items")}</strong>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={addTactics}>{tr("+ Add")}</button>
                  </div>
                  {dayForm.tacticsItems.map((t, i) => (
                    <div key={i} className="emf-item">
                      <div className="emf-item-head">
                        <strong className="emf-item-title">{tr("Item")} {i + 1}</strong>
                        {dayForm.tacticsItems.length > 1 && (
                          <button type="button" className="emf-remove" onClick={() => removeTactics(i)}>{tr("Remove")}</button>
                        )}
                      </div>
                      {fenField('tactics:' + i, t.fen, v => updateTactics(i, 'fen', v))}
                      <div className="ui-field">
                        <label className="ui-label">{tr("Tactics Name *")}</label>
                        <input className="ui-input" placeholder={tr("e.g., Fork, Pin, Skewer")} value={t.tacticsName}
                          onChange={e => updateTactics(i, 'tacticsName', e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* MULTIPLE CHOICE */}
              {dayForm.taskType === 'multiple_choice' && (
                <div className="emf-group">
                  <div className="emf-group-head">
                    <strong className="emf-group-title">{tr("Multiple Choice Items")}</strong>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={addMC}>{tr("+ Add")}</button>
                  </div>
                  {dayForm.multipleChoiceItems.map((item, mi) => (
                    <div key={mi} className="emf-item">
                      <div className="emf-item-head">
                        <strong className="emf-item-title">{tr("Question")} {mi + 1}</strong>
                        {dayForm.multipleChoiceItems.length > 1 && (
                          <button type="button" className="emf-remove" onClick={() => removeMC(mi)}>{tr("Remove")}</button>
                        )}
                      </div>
                      {fenField('mc:' + mi, item.fen, v => updateMC(mi, 'fen', v))}
                      <div className="ui-field">
                        <label className="ui-label">{tr("Question *")}</label>
                        <input className="ui-input" placeholder={tr("What is the best move?")} value={item.question}
                          onChange={e => updateMC(mi, 'question', e.target.value)} />
                      </div>
                      <div className="ui-field">
                        <label className="ui-label">{tr("Options (")}{item.options.length}/6) *</label>
                        {item.options.map((opt, oi) => (
                          <div key={oi} className="emf-inline">
                            <input className="ui-input" placeholder={tr("Option {v0}", { v0: oi + 1 })} value={opt}
                              onChange={e => updateMCOption(mi, oi, e.target.value)} />
                            {item.options.length > 2 && (
                              <button type="button" className="emf-remove" onClick={() => removeMCOption(mi, oi)} aria-label={tr("Remove")}>✕</button>
                            )}
                          </div>
                        ))}
                        {item.options.length < 6 && (
                          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm emf-add-option" onClick={() => addMCOption(mi)}>{tr("+ Option")}</button>
                        )}
                      </div>
                      <div className="ui-field">
                        <label className="ui-label">{tr("Correct Answer *")}</label>
                        <select className="ui-select" value={item.correctAnswer}
                          onChange={e => updateMC(mi, 'correctAnswer', e.target.value)}>
                          <option value="">{tr("— Select correct answer —")}</option>
                          {item.options.filter(o => o).map((opt, oi) => (
                            <option key={oi} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                      <div className="ui-field">
                        <label className="ui-label">{tr("Explanation (optional)")}</label>
                        <input className="ui-input" placeholder={tr("Why is this the correct answer?")} value={item.explanation || ''}
                          onChange={e => updateMC(mi, 'explanation', e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* PGN BLUNDER ANALYSIS */}
              {dayForm.taskType === 'pgn_blunder_analysis' && (
                <div className="emf-group">
                  <strong className="emf-group-title">{tr("PGN Blunder Analysis Settings")}</strong>
                  <p className="ui-hint">{tr("Users submit their own PGN game. Stockfish analyzes it to count blunders.")}</p>
                  <div className="emf-row emf-row--3">
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="emf-b-limit">{tr("Blunder Limit (target to beat) *")}</label>
                      <input id="emf-b-limit" className="ui-input" type="number" min="0" max="20" value={dayForm.blunderTask.blunderLimit}
                        onChange={e => setDayForm({ ...dayForm, blunderTask: { ...dayForm.blunderTask, blunderLimit: parseInt(e.target.value) || 0 } })} />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="emf-b-cp">{tr("Threshold (centipawns)")}</label>
                      <input id="emf-b-cp" className="ui-input" type="number" value={dayForm.blunderTask.thresholdCp}
                        onChange={e => setDayForm({ ...dayForm, blunderTask: { ...dayForm.blunderTask, thresholdCp: parseInt(e.target.value) || 150 } })} />
                    </div>
                    <div className="ui-field">
                      <label className="ui-label" htmlFor="emf-b-depth">{tr("Stockfish Depth")}</label>
                      <input id="emf-b-depth" className="ui-input" type="number" min="5" max="20" value={dayForm.blunderTask.stockfishDepth}
                        onChange={e => setDayForm({ ...dayForm, blunderTask: { ...dayForm.blunderTask, stockfishDepth: parseInt(e.target.value) || 15 } })} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="emf-modal-actions">
              <button type="button" className="ui-btn ui-btn-primary" onClick={saveDay}>
                {editingDay ? tr('Update Day') : tr('Save Day')}
              </button>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={closeDayForm}>
                {tr("Cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Day Results Modal ──────────────────────────────────────────────── */}
      {showDayResults !== null && (
        <div className="emf-overlay" onClick={() => setShowDayResults(null)}>
          <div className="ui-card emf-modal" role="dialog" aria-modal="true" aria-labelledby="emf-res-title" onClick={e => e.stopPropagation()}>
            <h2 id="emf-res-title" className="emf-modal-title">{tr("📊 Day")} {showDayResults} {tr("Results")}</h2>

            {loadingResults ? (
              <div className="emf-modal-empty">{tr("Loading results…")}</div>
            ) : dayResults.length === 0 ? (
              <div className="emf-modal-empty">{tr("No results yet for this day.")}</div>
            ) : (
              <div className="emf-results">
                <div className="emf-results-count">
                  <strong>{dayResults.length}</strong> {tr("user")}{dayResults.length !== 1 ? 's' : ''} {tr("completed this day")}
                </div>

                <div className="emf-table-wrap">
                  <table className="emf-table">
                    <thead>
                      <tr>
                        <th>{tr("User")}</th>
                        <th>{tr("Score")}</th>
                        <th>{tr("Time")}</th>
                        <th>{tr("XP Earned")}</th>
                        <th>{tr("Perfect")}</th>
                        <th>{tr("Action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dayResults.map((result, index) => (
                        <tr key={index}>
                          <td className="emf-td-user">
                            {result.userId?.displayName || result.userId?.username || tr('Unknown')}
                          </td>
                          <td>
                            {result.total ? `${result.correct}/${result.total} (${Math.round(result.correct / result.total * 100)}%)` : '-'}
                          </td>
                          <td>
                            {result.totalTime ? `${Math.floor(result.totalTime / 60)}:${(result.totalTime % 60).toString().padStart(2, '0')}` : '-'}
                          </td>
                          <td className="emf-td-xp">
                            +{(result.xpEarned || 0) + (result.bonusXpEarned || 0)}
                          </td>
                          <td>{result.isPerfect ? '⭐' : '-'}</td>
                          <td>
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setViewingAnswers(result)}>
                              {tr("Solutions")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="emf-modal-actions">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowDayResults(null)}>
                {tr("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Solutions Modal (per user) ─────────────────────────────────────── */}
      {viewingAnswers && (
        <div className="emf-overlay" onClick={() => setViewingAnswers(null)}>
          <div className="ui-card emf-modal" role="dialog" aria-modal="true" aria-labelledby="emf-sol-title" onClick={e => e.stopPropagation()}>
            <div className="emf-modal-head">
              <h2 id="emf-sol-title" className="emf-modal-title">{tr("🧠 Solutions:")} {viewingAnswers.userId?.displayName || viewingAnswers.userId?.username}</h2>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setViewingAnswers(null)}>
                {tr("Close")}
              </button>
            </div>

            <div className="emf-answers">
              {!viewingAnswers.answers || viewingAnswers.answers.length === 0 ? (
                <p className="emf-modal-empty">{tr("No detailed answers recorded for this result.")}</p>
              ) : (
                viewingAnswers.answers.map((ans, idx) => (
                  <div key={idx} className={`emf-answer ${ans.isCorrect ? 'ok' : 'no'}`}>
                    <div className="emf-answer-head">
                      <strong className="emf-answer-q">{tr("Question #")}{idx + 1}</strong>
                      <span className={`ui-badge ${ans.isCorrect ? 'ui-badge-success' : 'ui-badge-danger'}`}>
                        {ans.isCorrect ? tr('CORRECT') : tr('INCORRECT')}
                      </span>
                    </div>

                    {ans.fen && <div className="emf-answer-fen">FEN: {ans.fen}</div>}

                    <div className="emf-answer-grid">
                      <div>
                        <div className="emf-answer-label">{tr("USER ANSWER")}</div>
                        <div className="emf-answer-box emf-answer-box--user">
                          {ans.userAnswer || ans.userTag || tr('(No answer)')}
                        </div>
                      </div>
                      <div>
                        <div className="emf-answer-label">
                          {ans.engineJudged ? tr('STOCKFISH') : tr('EXPECTED')}
                        </div>
                        <div className="emf-answer-box">
                          {ans.engineJudged
                            ? (ans.isCorrect
                                ? 'Accepted by Stockfish'
                                : (ans.engineBestMove ? `Preferred: ${ans.engineBestMove}` : tr('Gave up the advantage')))
                            : (ans.correctAnswer || ans.correctTag || '(No answer)')}
                        </div>
                      </div>
                    </div>

                    {ans.timeTaken && (
                      <div className="emf-answer-time">
                        {tr("Time taken:")} <strong>{ans.timeTaken}s</strong>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <button type="button" className="ui-btn ui-btn-secondary ui-btn-block emf-done" onClick={() => setViewingAnswers(null)}>
              {tr("Done")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
