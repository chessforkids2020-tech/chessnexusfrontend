import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api';
import AdminTestManagement from '../test/AdminTestManagement';
import AdminPuzzleBoardEditor from './AdminPuzzleBoardEditor';
import { parseSolutionsForBoard } from '../../utils/solutionLine';
import '../../css/admin-study.css';

const AdminStudyManagement = () => {
  const navigate = useNavigate();
  const [studies, setStudies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showStudyForm, setShowStudyForm] = useState(false);
  const [editingStudy, setEditingStudy] = useState(null);
  const [studyForm, setStudyForm] = useState({ 
    title: '', 
    description: '', 
    studyType: 'basic' 
  });
  const [filterType, setFilterType] = useState('all'); // Filter for viewing studies
  // Management type: 'study' or 'testPuzzle'
  const [managementType, setManagementType] = useState('study');

  // Chapter management
  const [selectedStudy, setSelectedStudy] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [showChapterForm, setShowChapterForm] = useState(false);
  const [editingChapter, setEditingChapter] = useState(null);
  const [chapterForm, setChapterForm] = useState({
    chapterNumber: '',
    title: ''
  });

  // Puzzle management
  const [selectedChapter, setSelectedChapter] = useState(null);
  const [puzzles, setPuzzles] = useState([]);
  const [showPuzzleForm, setShowPuzzleForm] = useState(false);
  const [editingPuzzle, setEditingPuzzle] = useState(null);
  const [viewingPuzzle, setViewingPuzzle] = useState(null);
  const [chapterInfo, setChapterInfo] = useState(null);
  const [puzzleForm, setPuzzleForm] = useState({
    name: '',
    puzzleFen: '',
    puzzleDescription: '',
    puzzleSolutions: [{ pgn: '', description: '' }]
  });
  // 'board' = set up the position + play the moves on a board (default).
  // 'text'  = the old typed FEN/PGN form — used automatically for an old puzzle
  //           whose solution is written notes rather than moves, so the board
  //           editor can never overwrite it.
  const [puzzleMode, setPuzzleMode] = useState('board');
  const [boardResult, setBoardResult] = useState({ puzzleFen: '', pgn: '' });
  const [puzzleFormErr, setPuzzleFormErr] = useState('');
  const [puzzleFormKey, setPuzzleFormKey] = useState(0); // remounts the board editor per open

  // Single entry point for Add / Edit so the mode is always chosen the same way.
  const openPuzzleForm = (puzzle) => {
    const form = puzzle ? {
      name: puzzle.name || '',
      puzzleFen: puzzle.puzzleFen,
      puzzleDescription: puzzle.puzzleDescription || '',
      puzzleSolutions: puzzle.puzzleSolutions?.length > 0 ? puzzle.puzzleSolutions : [{ pgn: '', description: '' }],
    } : { name: '', puzzleFen: '', puzzleDescription: '', puzzleSolutions: [{ pgn: '', description: '' }] };
    setEditingPuzzle(puzzle || null);
    setPuzzleForm(form);
    setPuzzleMode(puzzle && parseSolutionsForBoard(puzzle.puzzleFen, puzzle.puzzleSolutions) === null ? 'text' : 'board');
    setBoardResult({ puzzleFen: form.puzzleFen, pgn: '' });
    setPuzzleFormErr('');
    setPuzzleFormKey(k => k + 1);
    setShowPuzzleForm(true);
  };

  useEffect(() => {
    fetchStudies();
  }, []);

  const fetchStudies = async () => {
    try {
      const response = await api.get('/api/admin/studies');
      setStudies(response.data);
    } catch (err) {
      setError('Failed to load studies');
    } finally {
      setLoading(false);
    }
  };

  const handleStudySubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingStudy) {
        await api.put(`/api/admin/studies/${editingStudy._id}`, studyForm);
      } else {
        await api.post('/api/admin/studies', studyForm);
      }
      setShowStudyForm(false);
      setEditingStudy(null);
        setStudyForm({ title: '', description: '', studyType: 'basic' });
      fetchStudies();
    } catch (err) {
      setError('Failed to save study');
    }
  };

  const handleDeleteStudy = async (studyId) => {
    if (!confirm('Are you sure you want to delete this study? This will also delete all chapters and puzzles.')) return;

    try {
      await api.delete(`/api/admin/studies/${studyId}`);
      fetchStudies();
    } catch (err) {
      setError('Failed to delete study');
    }
  };

  const fetchChapters = async (studyId) => {
    try {
      const response = await api.get(`/api/admin/studies/${studyId}/chapters`);
      setChapters(response.data);
      setSelectedStudy(studyId);
    } catch (err) {
      setError('Failed to load chapters');
    }
  };

  const handleChapterSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingChapter) {
        await api.put(`/api/admin/chapters/${editingChapter._id}`, chapterForm);
      } else {
        await api.post(`/api/admin/studies/${selectedStudy}/chapters`, chapterForm);
      }
      setShowChapterForm(false);
      setEditingChapter(null);
      setChapterForm({ chapterNumber: '', title: '' });
      fetchChapters(selectedStudy);
    } catch (err) {
      setError('Failed to save chapter');
    }
  };

  const handleDeleteChapter = async (chapterId) => {
    if (!confirm('Are you sure you want to delete this chapter? This will also delete all puzzles.')) return;

    try {
      await api.delete(`/api/admin/chapters/${chapterId}`);
      fetchChapters(selectedStudy);
    } catch (err) {
      setError('Failed to delete chapter');
    }
  };

  const fetchPuzzles = async (chapterId) => {
    try {
      const response = await api.get(`/api/admin/chapters/${chapterId}/puzzles`);
      setPuzzles(response.data);
      setSelectedChapter(chapterId);
      
      // Get the chapter and study info for display
      const currentChapter = chapters.find(ch => ch._id === chapterId);
      if (currentChapter) {
        const currentStudy = studies.find(st => st._id.toString() === currentChapter.studyId.toString());
        // Store chapter and study info for table display
        setChapterInfo({
          chapter: currentChapter,
          study: currentStudy
        });
      }
    } catch (err) {
      setError('Failed to load puzzles');
    }
  };

  const handlePuzzleSubmit = async (e) => {
    e.preventDefault();
    let payload = puzzleForm;
    if (puzzleMode === 'board') {
      if (!boardResult.puzzleFen) { setPuzzleFormErr('Set up the position first.'); return; }
      if (!boardResult.pgn) { setPuzzleFormErr('Play at least one move of the solution on the board.'); return; }
      // The whole board line (mainline + sidelines + comments) is ONE solution.
      // Descriptions of an older multi-solution puzzle are kept, joined.
      const description = puzzleForm.puzzleSolutions.map(s => (s.description || '').trim()).filter(Boolean).join('\n\n');
      payload = { ...puzzleForm, puzzleFen: boardResult.puzzleFen, puzzleSolutions: [{ pgn: boardResult.pgn, description }] };
    } else {
      // The browser `required` checks went with the <form>; check here instead.
      if (!puzzleForm.puzzleFen.trim()) { setPuzzleFormErr('Enter the puzzle FEN.'); return; }
      if (puzzleForm.puzzleSolutions.some(s => !(s.pgn || '').trim())) { setPuzzleFormErr('Every solution needs its moves (PGN).'); return; }
    }
    setPuzzleFormErr('');
    try {
      if (editingPuzzle) {
        await api.put(`/api/admin/puzzles/${editingPuzzle._id}`, payload);
      } else {
        await api.post(`/api/admin/chapters/${selectedChapter}/puzzles`, payload);
      }
      setShowPuzzleForm(false);
      setEditingPuzzle(null);
      setPuzzleForm({ name: '', puzzleFen: '', puzzleDescription: '', puzzleSolutions: [{ pgn: '', description: '' }] });
      fetchPuzzles(selectedChapter);
    } catch (err) {
      setError('Failed to save puzzle');
    }
  };

  const switchPuzzleMode = (mode) => {
    if (mode === puzzleMode) return;
    if (mode === 'text') {
      // Carry the board work over so nothing is lost.
      const sols = puzzleForm.puzzleSolutions.length ? puzzleForm.puzzleSolutions : [{ pgn: '', description: '' }];
      setPuzzleForm({
        ...puzzleForm,
        puzzleFen: boardResult.puzzleFen || puzzleForm.puzzleFen,
        puzzleSolutions: boardResult.pgn ? [{ ...sols[0], pgn: boardResult.pgn }, ...sols.slice(1)] : sols,
      });
    } else if (puzzleForm.puzzleFen && parseSolutionsForBoard(puzzleForm.puzzleFen, puzzleForm.puzzleSolutions) === null) {
      setPuzzleFormErr('These solutions are written notes (or the FEN is invalid), so they can\'t be shown on the board. Keep typing, or clear them first.');
      return;
    }
    setPuzzleFormErr('');
    setPuzzleFormKey(k => k + 1);
    setPuzzleMode(mode);
  };

  const handleDeletePuzzle = async (puzzleId) => {
    if (!confirm('Are you sure you want to delete this puzzle?')) return;

    try {
      await api.delete(`/api/admin/puzzles/${puzzleId}`);
      fetchPuzzles(selectedChapter);
    } catch (err) {
      setError('Failed to delete puzzle');
    }
  };

  const addSolution = () => {
    setPuzzleForm({
      ...puzzleForm,
      puzzleSolutions: [...puzzleForm.puzzleSolutions, { pgn: '', description: '' }]
    });
  };

  const removeSolution = (index) => {
    const newSolutions = puzzleForm.puzzleSolutions.filter((_, i) => i !== index);
    setPuzzleForm({
      ...puzzleForm,
      puzzleSolutions: newSolutions
    });
  };

  const updateSolution = (index, field, value) => {
    const newSolutions = [...puzzleForm.puzzleSolutions];
    newSolutions[index][field] = value;
    setPuzzleForm({
      ...puzzleForm,
      puzzleSolutions: newSolutions
    });
  };

  const typeLabel = (t) => (t === 'positional' ? 'Positional' : t === 'realtime' ? 'Real Time Game' : t === 'tournament' ? 'Tournament' : 'Basic');
  const currentStudy = studies.find(st => st._id === selectedStudy);
  const resetPuzzleForm = () => {
    setShowPuzzleForm(false);
    setEditingPuzzle(null);
    setPuzzleForm({ name: '', puzzleFen: '', puzzleDescription: '', puzzleSolutions: [{ pgn: '', description: '' }] });
  };

  if (loading) {
    return (
      <div className="ui-theme ui-page asm-page">
        <div className="asm-state" role="status"><span className="ui-spinner" /> Loading…</div>
      </div>
    );
  }

  return (
    <div className="ui-theme ui-page asm-page">
      <div className="ui-container">
        <header className="ui-page-header asm-head">
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm asm-back" onClick={() => navigate('/admin')}>
            ← Back to Admin Dashboard
          </button>
          <p className="ui-eyebrow">🛠️ Admin</p>
          <h1 className="ui-page-title">Study Management</h1>
        </header>

        {!selectedStudy && !selectedChapter && (
          <div className="asm-tabs" role="tablist" aria-label="Management">
            <button type="button" role="tab" className="asm-tab" aria-selected={managementType === 'study'} onClick={() => setManagementType('study')}>
              📚 Study Management
            </button>
            <button type="button" role="tab" className="asm-tab" aria-selected={managementType === 'testPuzzle'} onClick={() => setManagementType('testPuzzle')}>
              🧩 Test Puzzle Management
            </button>
          </div>
        )}

        {error && (
          <div className="ui-alert ui-alert-error asm-alert" role="alert">
            <span>{error}</span>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setError(null)} aria-label="Dismiss">✕</button>
          </div>
        )}

        {managementType === 'testPuzzle' && (
          <div className="asm-sub">
            <AdminTestManagement />
          </div>
        )}

        {managementType === 'study' && (
          <>
            {/* Where you are: Studies › study › chapter */}
            {(selectedStudy || selectedChapter) && (
              <nav className="asm-crumbs" aria-label="Breadcrumb">
                <button type="button" className="asm-crumb" onClick={() => { setSelectedChapter(null); setPuzzles([]); setChapterInfo(null); setSelectedStudy(null); setChapters([]); }}>
                  Studies
                </button>
                <span aria-hidden="true">›</span>
                {selectedChapter ? (
                  <>
                    <button type="button" className="asm-crumb" onClick={() => { setSelectedChapter(null); setPuzzles([]); setChapterInfo(null); }}>
                      {chapterInfo?.study?.title || currentStudy?.title || 'Study'}
                    </button>
                    <span aria-hidden="true">›</span>
                    <span className="asm-crumb is-here">Chapter {chapterInfo?.chapter?.chapterNumber}: {chapterInfo?.chapter?.title}</span>
                  </>
                ) : (
                  <span className="asm-crumb is-here">{currentStudy?.title || 'Study'}</span>
                )}
              </nav>
            )}

            {/* Study Form */}
            {showStudyForm && (
              <form className="ui-card asm-form" onSubmit={handleStudySubmit}>
                <div className="asm-form-in">
                  <h2 className="asm-form-title">{editingStudy ? 'Edit Study' : 'Add New Study'}</h2>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="asm-st-type">Study Type</label>
                    <select id="asm-st-type" className="ui-select" value={studyForm.studyType}
                            onChange={(e) => setStudyForm({ ...studyForm, studyType: e.target.value })} required>
                      <option value="basic">Basic Study</option>
                      <option value="positional">Positional Study</option>
                    </select>
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="asm-st-title">Title</label>
                    <input id="asm-st-title" className="ui-input" type="text" value={studyForm.title}
                           onChange={(e) => setStudyForm({ ...studyForm, title: e.target.value })} required />
                  </div>
                  <div className="ui-field">
                    <label className="ui-label" htmlFor="asm-st-desc">Description</label>
                    <textarea id="asm-st-desc" className="ui-textarea" value={studyForm.description}
                              onChange={(e) => setStudyForm({ ...studyForm, description: e.target.value })} required />
                  </div>
                  <div className="asm-form-actions">
                    <button type="submit" className="ui-btn ui-btn-primary">{editingStudy ? 'Update' : 'Create'}</button>
                    <button type="button" className="ui-btn ui-btn-secondary" onClick={() => {
                      setShowStudyForm(false);
                      setEditingStudy(null);
                      setStudyForm({ title: '', description: '', studyType: 'basic' });
                    }}>Cancel</button>
                  </div>
                </div>
              </form>
            )}

            {/* Studies List */}
            {!selectedStudy && !selectedChapter && (
              <section>
                <div className="asm-bar">
                  <h2 className="asm-h2">Studies <span className="asm-count">{studies.length}</span></h2>
                  <div className="asm-bar-tools">
                    <select className="ui-select asm-filter" aria-label="Filter by type" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                      <option value="all">All Types</option>
                      <option value="basic">Basic Study</option>
                      <option value="positional">Positional Study</option>
                    </select>
                    <button type="button" className="ui-btn ui-btn-primary" onClick={() => setShowStudyForm(true)}>+ Add Study</button>
                  </div>
                </div>
                <ul className="asm-grid">
                  {studies
                    .filter(study => filterType === 'all' || study.studyType === filterType)
                    .map((study) => (
                    <li key={study._id} className="ui-card asm-card" data-tone={study.studyType === 'positional' ? 'accent' : 'success'}>
                      <div className="asm-card-in">
                        <div className="asm-card-top">
                          <span className="asm-tag">{typeLabel(study.studyType)}</span>
                          <span className="asm-meta">{study.chapters?.length || 0} chapters</span>
                        </div>
                        <h3 className="asm-card-title">{study.title}</h3>
                        <p className="asm-card-desc">{study.description}</p>
                        <div className="asm-actions">
                          <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => fetchChapters(study._id)}>Manage Chapters</button>
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => {
                            setEditingStudy(study);
                            setStudyForm({ title: study.title, description: study.description, studyType: study.studyType || 'basic' });
                            setShowStudyForm(true);
                          }}>Edit</button>
                          <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeleteStudy(study._id)}>Delete</button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Chapters Management */}
            {selectedStudy && !selectedChapter && (
              <section>
                <div className="asm-bar">
                  <h2 className="asm-h2">Chapters <span className="asm-count">{chapters.length}</span></h2>
                  <button type="button" className="ui-btn ui-btn-primary" onClick={() => setShowChapterForm(true)}>+ Add Chapter</button>
                </div>

                {/* Chapter Form */}
                {showChapterForm && (
                  <form className="ui-card asm-form" onSubmit={handleChapterSubmit}>
                    <div className="asm-form-in">
                      <h2 className="asm-form-title">{editingChapter ? 'Edit Chapter' : 'Add New Chapter'}</h2>
                      <div className="asm-row">
                        <div className="ui-field asm-num-field">
                          <label className="ui-label" htmlFor="asm-ch-num">Chapter Number</label>
                          <input id="asm-ch-num" className="ui-input" type="number" value={chapterForm.chapterNumber}
                                 onChange={(e) => setChapterForm({ ...chapterForm, chapterNumber: e.target.value })} required />
                        </div>
                        <div className="ui-field asm-grow">
                          <label className="ui-label" htmlFor="asm-ch-title">Title</label>
                          <input id="asm-ch-title" className="ui-input" type="text" value={chapterForm.title}
                                 onChange={(e) => setChapterForm({ ...chapterForm, title: e.target.value })} required />
                        </div>
                      </div>
                      <div className="asm-form-actions">
                        <button type="submit" className="ui-btn ui-btn-primary">{editingChapter ? 'Update' : 'Create'}</button>
                        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => {
                          setShowChapterForm(false);
                          setEditingChapter(null);
                          setChapterForm({ chapterNumber: '', title: '' });
                        }}>Cancel</button>
                      </div>
                    </div>
                  </form>
                )}

                {chapters.length === 0 ? (
                  <p className="asm-empty">No chapters yet. Click “+ Add Chapter” to create one.</p>
                ) : (
                  <ul className="asm-grid">
                    {chapters.map((chapter) => (
                      <li key={chapter._id} className="ui-card asm-card" data-tone="accent">
                        <div className="asm-card-in">
                          <div className="asm-card-top">
                            <span className="asm-num">{String(chapter.chapterNumber ?? '').padStart(2, '0')}</span>
                          </div>
                          <h3 className="asm-card-title">{chapter.title}</h3>
                          <p className="asm-card-desc">Manage puzzles for this chapter</p>
                          <div className="asm-actions">
                            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => fetchPuzzles(chapter._id)}>Manage Puzzles</button>
                            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => {
                              setEditingChapter(chapter);
                              setChapterForm({ chapterNumber: chapter.chapterNumber, title: chapter.title });
                              setShowChapterForm(true);
                            }}>Edit</button>
                            <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeleteChapter(chapter._id)}>Delete</button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* Puzzles Management */}
            {selectedChapter && (
              <section>
                {chapterInfo && (
                  <div className="ui-card asm-info">
                    <div className="asm-info-in">
                      <span className="asm-tag">{typeLabel(chapterInfo.study?.studyType)}</span>
                      <h3 className="asm-info-title">📚 {chapterInfo.study?.title || 'Unknown Study'}</h3>
                      <p className="asm-info-sub">Chapter {chapterInfo.chapter?.chapterNumber} — {chapterInfo.chapter?.title}</p>
                    </div>
                  </div>
                )}

                <div className="asm-bar">
                  <h2 className="asm-h2">Puzzles <span className="asm-count">{puzzles.length}</span></h2>
                  <button type="button" className="ui-btn ui-btn-primary" onClick={() => openPuzzleForm(null)}>+ Add Puzzle</button>
                </div>

                {/* Puzzle Form */}
                {showPuzzleForm && (
                  // A plain container, NOT a <form>: the reused board components have
                  // buttons without type="button", which would submit a form on every
                  // click (and Enter in the FEN box would save). Saving happens only on
                  // the Create/Update button below.
                  <div className="ui-card asm-form">
                    <div className="asm-form-in">
                      <h2 className="asm-form-title">{editingPuzzle ? 'Edit Puzzle' : 'Add New Puzzle'}</h2>
                      <div className="ui-field">
                        <label className="ui-label" htmlFor="asm-pz-name">Puzzle Name</label>
                        <input id="asm-pz-name" className="ui-input" type="text" value={puzzleForm.name}
                               onChange={(e) => setPuzzleForm({ ...puzzleForm, name: e.target.value })}
                               placeholder="e.g., Fork Knight, Pin Tactic, Checkmate Pattern" />
                      </div>
                      {/* How the position + solution are entered. */}
                      <div className="asm-modes" role="group" aria-label="How to enter the puzzle">
                        {[['board', '♟ Use the board'], ['text', '⌨ Type FEN / PGN']].map(([m, label]) => (
                          <button key={m} type="button" className="asm-mode" aria-pressed={puzzleMode === m} onClick={() => switchPuzzleMode(m)}>{label}</button>
                        ))}
                      </div>

                      {puzzleMode === 'board' ? (
                        <AdminPuzzleBoardEditor
                          key={puzzleFormKey}
                          initialFen={puzzleForm.puzzleFen}
                          initialSolutions={puzzleForm.puzzleSolutions}
                          onChange={setBoardResult}
                        />
                      ) : (
                        <div className="ui-field">
                          <label className="ui-label" htmlFor="asm-pz-fen">Puzzle FEN</label>
                          <input id="asm-pz-fen" className="ui-input asm-mono" type="text" value={puzzleForm.puzzleFen}
                                 onChange={(e) => setPuzzleForm({ ...puzzleForm, puzzleFen: e.target.value })}
                                 placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" required />
                        </div>
                      )}
                      <div className="ui-field">
                        <label className="ui-label" htmlFor="asm-pz-desc">
                          Puzzle Description <span className="ui-label-hint">(shown to users — leave blank to hide)</span>
                        </label>
                        <textarea id="asm-pz-desc" className="ui-textarea" rows="3" value={puzzleForm.puzzleDescription}
                                  onChange={(e) => setPuzzleForm({ ...puzzleForm, puzzleDescription: e.target.value })}
                                  placeholder="General description of the puzzle concept or strategy" />
                      </div>
                      {puzzleMode === 'text' && (
                        <div className="ui-field">
                          <span className="ui-label">Solutions</span>
                          {puzzleForm.puzzleSolutions.map((solution, index) => (
                            <div key={index} className="asm-sol">
                              <div className="asm-sol-head">
                                <strong>Solution {index + 1}</strong>
                                {puzzleForm.puzzleSolutions.length > 1 && (
                                  <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => removeSolution(index)}>Remove</button>
                                )}
                              </div>
                              <div className="ui-field">
                                <label className="ui-label" htmlFor={`asm-sol-pgn-${index}`}>PGN</label>
                                <textarea id={`asm-sol-pgn-${index}`} className="ui-textarea asm-mono" value={solution.pgn}
                                          onChange={(e) => updateSolution(index, 'pgn', e.target.value)}
                                          placeholder="1. e4 e5 2. Nf3 Nc6" required />
                              </div>
                              <div className="ui-field">
                                <label className="ui-label" htmlFor={`asm-sol-desc-${index}`}>Description <span className="ui-label-hint">(optional)</span></label>
                                <textarea id={`asm-sol-desc-${index}`} className="ui-textarea" rows="2" value={solution.description}
                                          onChange={(e) => updateSolution(index, 'description', e.target.value)}
                                          placeholder="Description of this solution" />
                              </div>
                            </div>
                          ))}
                          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm asm-add-sol" onClick={addSolution}>+ Add Another Solution</button>
                        </div>
                      )}
                      {puzzleFormErr && <p className="ui-field-error" role="alert">⚠️ {puzzleFormErr}</p>}
                      <div className="asm-form-actions">
                        <button type="button" className="ui-btn ui-btn-primary" onClick={handlePuzzleSubmit}>{editingPuzzle ? 'Update' : 'Create'}</button>
                        <button type="button" className="ui-btn ui-btn-secondary" onClick={resetPuzzleForm}>Cancel</button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="ui-card asm-table-card">
                  <div className="asm-table-scroll">
                    <table className="asm-table">
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">Puzzle Name</th>
                          <th scope="col">FEN (Preview)</th>
                          <th scope="col">Solutions</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {puzzles.map((puzzle, index) => (
                          <tr key={puzzle._id}>
                            <td className="asm-td-n">{index + 1}</td>
                            <td>
                              <strong className="asm-td-name">{puzzle.name || 'Untitled Puzzle'}</strong>
                              {puzzle.puzzleDescription && <span className="asm-td-sub">{puzzle.puzzleDescription}</span>}
                            </td>
                            <td><code className="asm-fen">{puzzle.puzzleFen}</code></td>
                            <td><span className="asm-pill">{puzzle.puzzleSolutions?.length || 0} solution(s)</span></td>
                            <td>
                              <div className="asm-actions">
                                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setViewingPuzzle(puzzle)}>View</button>
                                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openPuzzleForm(puzzle)}>Edit</button>
                                <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleDeletePuzzle(puzzle._id)}>Delete</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {puzzles.length === 0 && (
                    <p className="asm-empty">No puzzles yet. Click “+ Add Puzzle” to create one.</p>
                  )}
                </div>
              </section>
            )}

            {/* Puzzle Detail Modal */}
            {viewingPuzzle && (
              <div className="asm-modal-bg" onClick={() => setViewingPuzzle(null)}>
                <div className="ui-card asm-modal" role="dialog" aria-modal="true" aria-labelledby="asm-view-title" onClick={(e) => e.stopPropagation()}>
                  <div className="asm-modal-in">
                    <div className="asm-modal-head">
                      <h2 className="asm-form-title" id="asm-view-title">{viewingPuzzle.name || 'Untitled Puzzle'}</h2>
                      <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={() => setViewingPuzzle(null)} aria-label="Close">✕</button>
                    </div>

                    <div className="asm-block">
                      <span className="asm-block-label">FEN Position</span>
                      <div className="asm-code">{viewingPuzzle.puzzleFen}</div>
                    </div>

                    {viewingPuzzle.puzzleDescription && (
                      <div className="asm-block">
                        <span className="asm-block-label">Description</span>
                        <div className="asm-text">{viewingPuzzle.puzzleDescription}</div>
                      </div>
                    )}

                    <div className="asm-block">
                      <span className="asm-block-label">Solutions ({viewingPuzzle.puzzleSolutions?.length || 0})</span>
                      {viewingPuzzle.puzzleSolutions?.map((sol, idx) => (
                        <div key={idx} className="asm-sol">
                          <span className="asm-tag">Solution {idx + 1}</span>
                          <div className="asm-code">{sol.pgn}</div>
                          {sol.description && <div className="asm-text">{sol.description}</div>}
                        </div>
                      ))}
                    </div>

                    <div className="asm-form-actions">
                      <button type="button" className="ui-btn ui-btn-primary" onClick={() => { openPuzzleForm(viewingPuzzle); setViewingPuzzle(null); }}>Edit This Puzzle</button>
                      <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setViewingPuzzle(null)}>Close</button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AdminStudyManagement;