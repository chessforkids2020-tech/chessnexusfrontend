import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api';
import AboutFeatureCTA from '../../components/marketing/AboutFeatureCTA';
import { MODEL_KEYS, buildStudy } from '../../components/study/studyModels';
import { mountMultiStage } from '../../components/three/stageKit';
import StudyEndgameBoard from '../../components/study/StudyEndgameBoard';
import '../../css/study.css';
import { t as tr } from '../../i18n/LanguageContext';
import { prefetchMasters } from '../../services/mastersCache';

const StudyOverview = () => {
  const [studyStats, setStudyStats] = useState({
    basic: { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Beginner') },
    positional: { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Advanced') }
  });
  // Whether the admin has published any public books. The Books card only shows
  // when at least one published book exists (GET /api/books returns published only).
  const [hasBooks, setHasBooks] = useState(false);

  // Master Games opens instantly: once this page is idle, warm its data (the
  // small home list); pointing at / focusing the card also fetches the filters.
  useEffect(() => {
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1200));
    const cancel = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => prefetchMasters());
    return () => cancel(id);
  }, []);
  const warm = (k) => { if (k === 'masters') prefetchMasters({ filters: true }); };

  // Fetch real statistics from your backend API
  useEffect(() => {
    const fetchStudyStats = async () => {
      try {
        const response = await api.get('/api/study/stats');
        const data = response.data;
        
        // Ensure data has the correct structure with fallbacks
        setStudyStats({
          basic: data?.basic || { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Beginner') },
          positional: data?.positional || { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Advanced') }
        });
      } catch (error) {
        // Keep default values on error
        console.error('Failed to fetch study stats:', error);
      }
    };

    fetchStudyStats();

    // Only surface the Books card if the admin has published at least one book.
    const fetchBooks = async () => {
      try {
        const res = await api.get('/api/books');
        setHasBooks(Array.isArray(res.data) && res.data.length > 0);
      } catch {
        setHasBooks(false);
      }
    };
    fetchBooks();
  }, []);

  // Single unified "Study" card. Stats combine basic + positional so existing
  // positional studies/chapters/puzzles still get counted in the merged view.
  const basicStats = studyStats?.basic || { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Beginner') };
  const positionalStats = studyStats?.positional || { studies: 0, chapters: 0, puzzles: 0, difficulty: tr('Advanced') };
  const combinedStats = {
    studies: (basicStats.studies || 0) + (positionalStats.studies || 0),
    chapters: (basicStats.chapters || 0) + (positionalStats.chapters || 0),
    puzzles: (basicStats.puzzles || 0) + (positionalStats.puzzles || 0),
    difficulty: tr('All Levels')
  };

  // ── The page's parts, shown as the section cards ─────────────────────────
  const PARTS = [
    { k: 'study', to: '/study/learn?type=basic', icon: '📘', tone: 'success',
      title: tr("Study"), badge: combinedStats.difficulty,
      text: tr("Tactics, openings, endgames and strategy, chapter by chapter."),
      stats: [[combinedStats.studies, tr("Studies")], [combinedStats.chapters, tr("Chapter")], [combinedStats.puzzles, tr("Positions")]] },
    { k: 'public', to: '/public-studies', icon: '📚', tone: 'warning',
      title: tr("Public Studies"),
      text: tr("Studies shared by the community.") },
    { k: 'duel', to: '/study/duel', icon: '⚔️', tone: 'danger',
      title: tr("Study Duel"),
      text: tr("Study the same position with a friend, live.") },
    { k: 'masters', to: '/master-games', icon: '🏆', tone: 'warning',
      title: tr("Masters Games"),
      text: tr("Replay classics from world champions.") },
    { k: 'endgames', to: '/study/endgames', icon: '🏁', tone: 'accent',
      title: tr("Endgames"),
      text: tr("Real grandmaster endgames, by piece type.") },
    { k: 'repertoire', to: '/repertoire', icon: '♟️', tone: 'accent',
      title: tr("Opening Repertoire"),
      text: tr("Build and save your opening repertoire.") },
    // Books only when the admin has published at least one.
    hasBooks && { k: 'books', to: '/study/books', icon: '📖', tone: 'success',
      title: tr("Books"),
      text: tr("Read by chapter. Chapter 1 is free.") },
    { k: 'mine', to: '/my-studies', icon: '🗂️', tone: 'success',
      title: tr("My Studies"),
      text: tr("Your saved studies and positions.") },
  ].filter(Boolean);

  // ── 3D: every card has its own model ─────────────────────────────────────
  // One hidden WebGL renderer draws them all into the cards' canvases (see
  // mountMultiStage). three.js loads after first paint; without WebGL the
  // cards show their icon instead. Remounted when the Books card appears.
  const pageRef = useRef(null);
  const canvasRefs = useRef({});
  const stageRef = useRef(null);
  const [no3d, setNo3d] = useState(false);
  useEffect(() => {
    let disposed = false;
    import('three').then(THREE => {
      if (disposed || !pageRef.current) return;
      try {
        stageRef.current = mountMultiStage(THREE, pageRef.current, {
          build: buildStudy,
          views: MODEL_KEYS.map(k => canvasRefs.current[k] || null),
        });
      } catch {
        setNo3d(true);
      }
    }).catch(() => { if (!disposed) setNo3d(true); });
    return () => { disposed = true; stageRef.current?.dispose(); stageRef.current = null; };
  }, [hasBooks]);
  const replay = k => stageRef.current?.replay(MODEL_KEYS.indexOf(k));

  // Public Studies, Study Duel, Books and My Studies are the small square
  // tiles; the rest are wide.
  const SMALL = ['public', 'duel', 'books', 'mine'];

  // A plain function, not a component: the canvases must survive re-renders
  // (the stats arriving), or the 3D would keep drawing into removed ones.
  const renderCard = p => (
    <article key={p.k} className={`ui-card study-card study-card--${p.k}${SMALL.includes(p.k) ? '' : ' is-wide'}`} data-tone={p.tone} onPointerEnter={() => { replay(p.k); warm(p.k); }} onTouchStart={() => warm(p.k)}>
      <div className="study-card-in">
        <span className="study-card-go" aria-hidden="true">↗</span>
        <div className="study-card-art" aria-hidden="true">
          {no3d
            ? <span className="study-card-art-icon">{p.icon}</span>
            : <canvas ref={el => { canvasRefs.current[p.k] = el; }} className="study-card-gl" />}
        </div>
        <div className="study-card-top">
          <h2 className="study-card-title">
            <Link to={p.to} className="study-card-link" onFocus={() => { replay(p.k); warm(p.k); }}>
              <span aria-hidden="true">{p.icon}</span> {p.title}
            </Link>
          </h2>
          {p.badge && <span className="study-card-badge">{p.badge}</span>}
        </div>
        <p className="study-card-text">{p.text}</p>
        {p.stats && <div className="study-card-foot">
          {p.stats?.map(([v, l]) => <span key={l} className="study-stat"><b>{v}</b> {l}</span>)}
        </div>}
      </div>
    </article>
  );

  return (
    <div ref={pageRef} className="ui-theme ui-page study-page">
      <div className="ui-container">
        {/* One bento grid: the tiles on the left, the endgame board on the
            right from the top (css/study.css places each tile). */}
        <div className="study-bento">
          {/* No visible title; screen readers still get the page's name. */}
          <h1 className="study-sr-title">{tr("Study hub")}</h1>
          <StudyEndgameBoard />
          {PARTS.map(renderCard)}
        </div>
      </div>

      <AboutFeatureCTA
        links={[{ label: tr("About Chess Study"), to: "/chess-study" }]}
      />
    </div>
  );
};

export default StudyOverview;
