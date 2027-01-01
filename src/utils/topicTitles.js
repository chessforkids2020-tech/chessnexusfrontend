import { useEffect, useState } from 'react';
import { t as tr } from '../i18n/LanguageContext';
import api from '../api';

// Map of topic IDs to human-readable display titles
// Must match the id field in the Topic collection
export const TOPIC_TITLES = {
  queenrookendgame: 'Queen and Rook Endgame',
  pawnendgame: 'Pawn Endgame',
  mate34f: 'Mate in 3 and 4',
  mate12: 'Mate in 1 and 2',
  forkpin: 'Fork and Pin',
  discovereddouble: 'Discovered Attack and Double Check',
  checkmate: 'Checkmate',
  capturingskewer: 'Capture the Defender and Skewer',
  attackingbackrank: 'Back Rank Mate and Attacking f2 or f7',
  // legacy / alternate IDs kept for safety
  mate34: 'Mate in 3 and 4',
  checkmate34: 'Mate in 3 and 4',
  forkandpin: 'Fork and Pin',
  discoveredattack: 'Discovered Attack and Double Check',
  skewerandcapturethedefender: 'Capture the Defender and Skewer',
  backrankf2f7: 'Back Rank Mate and Attacking f2 or f7',
  mixed: 'Mixed Puzzles',
};

// Titles from the Topic collection (id → title), loaded once per visit.
// Admins can add new topics (e.g. "mate123" → "Mate in 1, 2, 3"), so the
// database title wins over the fixed list above.
const dbTitles = {};
let loadPromise = null;

export function loadTopicTitles() {
  if (!loadPromise) {
    loadPromise = api.get('/api/public/racer/topics')
      .then(res => {
        (Array.isArray(res.data) ? res.data : []).forEach(t => {
          if (t?.id && t.title) dbTitles[t.id] = t.title;
        });
      })
      .catch(() => { loadPromise = null; }); // try again on the next page
  }
  return loadPromise;
}

/** Loads topic titles and re-renders the page once they arrive. */
export function useTopicTitles() {
  const [, setReady] = useState(0);
  useEffect(() => {
    let alive = true;
    loadTopicTitles().then(() => { if (alive) setReady(n => n + 1); });
    return () => { alive = false; };
  }, []);
  return getTopicTitle;
}

/** Returns the human-readable title for a topic ID, or the ID itself as fallback */
export function getTopicTitle(topicId) {
  if (!topicId) return '';
  if (dbTitles[topicId]) return tr(dbTitles[topicId]);
  return TOPIC_TITLES[topicId] ? tr(TOPIC_TITLES[topicId]) : topicId;
}
