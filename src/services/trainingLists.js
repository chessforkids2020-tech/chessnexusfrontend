// The Training → Themes / Pieces lists and the Rating ranges, kept so they
// open at once.
//
// These lists change only when puzzles are imported, so the last copy is kept
// in memory and in localStorage. A picker shows that copy immediately and asks
// the server for a fresh one in the background. /training prefetches them, so
// even the first visit usually has them ready before the player clicks.
import api from '../api';

const LISTS = {
  themes: { url: '/api/public/healthymix/themes', pick: d => d.themes || [] },
  pieces: { url: '/api/public/healthymix/piece-counts', pick: d => d.pieceCounts || [] },
  bands:  { url: '/api/public/healthymix/rating-bands', pick: d => d.bands || [] },
};
const KEY = k => `trainingList_${k}_v1`;
const mem = {};
const inflight = {};

// Last known copy (memory, else localStorage), or null.
export function cachedList(kind) {
  if (mem[kind]) return mem[kind];
  try {
    const raw = localStorage.getItem(KEY(kind));
    if (raw) { const v = JSON.parse(raw); if (Array.isArray(v)) return (mem[kind] = v); }
  } catch { /* private mode / bad JSON: no cache */ }
  return null;
}

// Fresh copy from the server (one request at a time per list); updates the cache.
export function fetchList(kind) {
  if (inflight[kind]) return inflight[kind];
  const { url, pick } = LISTS[kind];
  inflight[kind] = api.get(url)
    .then(res => {
      const list = pick(res.data);
      mem[kind] = list;
      try { localStorage.setItem(KEY(kind), JSON.stringify(list)); } catch { /* quota: memory only */ }
      return list;
    })
    .finally(() => { delete inflight[kind]; });
  return inflight[kind];
}

// Warm all three lists (called when /training opens). Errors are ignored here; the
// picker shows its own message if it still has nothing.
export function prefetchTrainingLists() {
  fetchList('themes').catch(() => {});
  fetchList('pieces').catch(() => {});
  fetchList('bands').catch(() => {});
}
