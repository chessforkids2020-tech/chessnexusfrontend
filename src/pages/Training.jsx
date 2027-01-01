import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api';
import '../css/training.css';
import { t as tr } from '../i18n/LanguageContext';
import { prefetchTrainingLists, cachedList, fetchList } from '../services/trainingLists';

// The four ways to train. Tone colours the card (css/training.css).
const PUZZLE_MODES = [
  { id: 'healthy-mix', image: '/images/healthymixcard.png', tone: 'violet', recommended: true,
    title: tr('Healthy Mix'), desc: tr('A balanced mix of all puzzle types from Lichess.'),
    btnLabel: tr('Start Healthy Mix'), to: '/training/healthy-mix' },
  { id: 'themes', image: '/images/piecescard.png', tone: 'success',
    title: tr('Themes'), desc: tr('Pick one theme — get puzzles only from it, near your rating.'),
    btnLabel: tr('Choose Theme'), to: '/puzzles/themes' },
  { id: 'pieces', image: '/images/themecard.png', tone: 'accent',
    title: tr('Pieces'), desc: tr('Pick how many pieces are on the board — fewer = simpler positions.'),
    btnLabel: tr('Select Pieces'), to: '/puzzles/pieces' },
  { id: 'rating', image: '/images/ratingcard.png', tone: 'warning',
    title: tr('Rating'), desc: tr('Practice puzzles based on your desired rating range.'),
    btnLabel: tr('Choose Rating'), to: '/puzzles/rating' },
];

export default function Training() {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  // Rating ranges: the last list shows at once; a fresh one replaces it.
  const [ratingBands, setRatingBands] = useState(() => cachedList('bands') || []);
  const [momentsCount, setMomentsCount] = useState(null); // unsolved moments from own games

  useEffect(() => {
    api.get('/api/public/puzzle-stats/last7')
      .then(res => setStats(res.data))
      .catch(() => setStats(null));

    // Themes, Pieces and the Rating popup open at once: fetch their lists now,
    // while the player is still choosing.
    prefetchTrainingLists();
    fetchList('bands').then(setRatingBands).catch(() => {});

    // Unsolved "My Moments" count for the header card badge (silent if none/guest).
    api.get('/api/game-insights/puzzles?solved=false')
      .then(res => setMomentsCount(res.data.unsolved || 0))
      .catch(() => setMomentsCount(null));
  }, []);

  // Bands are already prefetched on mount; just open the popup.
  const openRatingModal = () => setShowRatingModal(true);

  const chooseBand = (band) => {
    setShowRatingModal(false);
    navigate(`/training/healthy-mix?min=${band.min}&max=${band.max}`);
  };

  const STAT_CARDS = stats ? [
    { icon: '🏆', value: stats.rating,         label: tr('Puzzle Rating'),  tone: 'warning' },
    { icon: '🧩', value: stats.solved,         label: tr('Solved'),         tone: 'success' },
    { icon: '❌', value: stats.failed,         label: tr('Failed'),         tone: 'danger'  },
    { icon: '🎯', value: `${stats.accuracy}%`, label: tr('Accuracy'),       tone: 'accent'  },
    { icon: '🔥', value: stats.streak,         label: tr('Current Streak'), tone: 'violet'  },
  ] : [];

  return (
    <div className="ui-page tr-page">
      <div className="tr-wrap">

        {/* ── Header: title left, Daily Puzzles + My Moments right ── */}
        <header className="tr-head">
          <div className="tr-head-text">
            <p className="ui-eyebrow">🧩 {tr("Training")}</p>
            <h1 className="tr-title">{tr("Train with Puzzles")}</h1>
            <p className="tr-sub">{tr("Choose a mode to practice and improve your chess.")}</p>
          </div>

          <div className="tr-head-cards">
            <Link to="/puzzles" className="ui-card tr-mini" data-tone="success">
              <span className="tr-mini-ic" aria-hidden="true">🧩</span>
              <span className="tr-mini-text">
                <span className="tr-mini-title">{tr("Daily Puzzles")}</span>
                <span className="tr-mini-sub">{tr("New five every day")}</span>
              </span>
            </Link>
            <Link to="/training/my-moments" className="ui-card tr-mini" data-tone="danger">
              <span className="tr-mini-ic" aria-hidden="true">🎯</span>
              <span className="tr-mini-text">
                <span className="tr-mini-title">{tr("My Moments")}</span>
                <span className="tr-mini-sub">
                  {momentsCount > 0 ? tr("{momentsCount} to practise", { momentsCount: momentsCount }) : tr('Mistakes from your games')}
                </span>
              </span>
              {momentsCount > 0 && <span className="tr-mini-badge">{momentsCount}</span>}
            </Link>
          </div>
        </header>

        {/* ── The four modes ── */}
        <div className="tr-grid">
          {PUZZLE_MODES.map(mode => (
            <article key={mode.id} className="ui-card tr-card" data-tone={mode.tone}>
              <div className="tr-card-img">
                {mode.recommended && <span className="tr-badge">⭐ {tr("Recommended")}</span>}
                <img src={mode.image} alt="" loading="lazy" />
              </div>
              <div className="tr-card-body">
                <h2 className="tr-card-title">{mode.title}</h2>
                <p className="tr-card-desc">{mode.desc}</p>
                {/* Rating opens the range picker; the others navigate. */}
                {mode.id === 'rating' ? (
                  <button type="button" className="ui-btn ui-btn-primary ui-btn-block tr-btn" onClick={openRatingModal}>
                    {mode.btnLabel} <span aria-hidden="true">›</span>
                  </button>
                ) : (
                  <Link to={mode.to} className="ui-btn ui-btn-primary ui-btn-block tr-btn">
                    {mode.btnLabel} <span aria-hidden="true">›</span>
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>

        {/* ── Your puzzle stats (last 7 days) ── */}
        {stats && (
          <section className="ui-card tr-stats">
            <div className="tr-stats-head">
              <h2 className="tr-stats-title">📊 {tr("Your Puzzle Stats")}</h2>
              <span className="ui-badge">{tr("Last 7 days")}</span>
            </div>
            <div className="tr-stats-grid">
              {STAT_CARDS.map(s => (
                <div key={s.label} className="tr-stat" data-tone={s.tone}>
                  <span className="tr-stat-ic" aria-hidden="true">{s.icon}</span>
                  <span className="tr-stat-value">{s.value}</span>
                  <span className="tr-stat-label">{s.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* ── Rating range picker ── */}
      {showRatingModal && (
        <div className="tr-modal-backdrop" onClick={() => setShowRatingModal(false)}>
          <div className="ui-card tr-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="tr-modal-head">
              <div>
                <h3 className="tr-modal-title">{tr("Choose a Rating Range")}</h3>
                <p className="tr-modal-sub">{tr("You'll only get puzzles from the range you pick.")}</p>
              </div>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon ui-btn-sm" onClick={() => setShowRatingModal(false)} aria-label={tr("Close")}>✕</button>
            </div>

            {ratingBands.length === 0 ? (
              <div className="tr-modal-loading"><span className="ui-spinner" /> {tr("Loading ranges…")}</div>
            ) : (
              <div className="tr-bands">
                {ratingBands.map(b => (
                  <button type="button" key={b.min} className="tr-band" onClick={() => chooseBand(b)}>
                    <span className="tr-band-range">{b.min}–{b.max}</span>
                    <span className="tr-band-count">{b.count.toLocaleString()} {tr("puzzles")}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
