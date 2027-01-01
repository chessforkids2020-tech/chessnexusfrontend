// services/mastersCache.js
// Instant Master Games: the page shows saved data straight away and refreshes
// it in the background (stale-while-revalidate).
//
//   peekHome() / peekFilters()   → data to render NOW (memory → localStorage →
//                                  for home, a snapshot shipped in the bundle)
//   loadHome() / loadFilters()   → fresh data from the API (one request at a
//                                  time; the result is saved for next time)
//   prefetchMasters({ filters }) → warm the cache before the page opens (the
//                                  Study hub calls this when idle / on hover)
//
// Why: /api/master-games/home can take seconds on a cold server, and
// /filters is ~90 KB (4,000+ tournament names). Neither changes often.
import api from '../api';
import homeSnapshot from '../data/mastersHomeSnapshot.json';

const KEYS = { home: 'mg_home_v1', filters: 'mg_filters_v1' };
const URLS = { home: '/api/master-games/home', filters: '/api/master-games/filters' };
// Within this age a saved copy counts as fresh: no background refresh.
const FRESH_MS = 10 * 60 * 1000;

const mem = {};       // name → { at, data }
const inflight = {};  // name → Promise

function readSaved(name) {
  if (mem[name]) return mem[name];
  try {
    const raw = localStorage.getItem(KEYS[name]);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && v.data) { mem[name] = v; return v; }
    }
  } catch { /* storage blocked or corrupt — ignore */ }
  return null;
}

function save(name, data) {
  const v = { at: Date.now(), data };
  mem[name] = v;
  try { localStorage.setItem(KEYS[name], JSON.stringify(v)); } catch { /* quota — memory copy still works */ }
}

function load(name, { force = false } = {}) {
  const saved = readSaved(name);
  if (!force && saved && Date.now() - saved.at < FRESH_MS) return Promise.resolve(saved.data);
  if (!inflight[name]) {
    inflight[name] = api.get(URLS[name])
      .then((r) => { save(name, r.data); return r.data; })
      .finally(() => { delete inflight[name]; });
  }
  return inflight[name];
}

export const peekHome = () => readSaved('home')?.data || homeSnapshot;
export const peekFilters = () => readSaved('filters')?.data || null;
export const loadHome = (opts) => load('home', opts);
export const loadFilters = (opts) => load('filters', opts);

export function prefetchMasters({ filters = false } = {}) {
  loadHome().catch(() => {});
  if (filters) loadFilters().catch(() => {});
}

// ── Any other Master Games GET: games lists, players, explorer, a game ──────
// Kept in memory for the session (going back is instant, the same request is
// never sent twice at once); `persist` also saves it on the device — used for
// the slow, unchanging ones (the unfiltered games list, the explorer's start).
const qmem = new Map();
const qflight = new Map();
const LS_PREFIX = 'mgq:';

const keyOf = (url, params) => {
  const q = new URLSearchParams(
    Object.entries(params || {})
      .filter(([, v]) => v !== '' && v != null)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  ).toString();
  return q ? `${url}?${q}` : url;
};

function readQuery(k) {
  if (qmem.has(k)) return qmem.get(k);
  try {
    const raw = localStorage.getItem(LS_PREFIX + k);
    if (raw) { const v = JSON.parse(raw); if (v && 'data' in v) { qmem.set(k, v); return v; } }
  } catch { /* ignore */ }
  return null;
}

/** Saved data for this request, to render immediately (or null). */
export function peekGet(url, params) {
  return readQuery(keyOf(url, params))?.data ?? null;
}

/** The request, answered from the saved copy when it is fresh. */
export function cachedGet(url, params, { persist = false } = {}) {
  const k = keyOf(url, params);
  const saved = readQuery(k);
  if (saved && Date.now() - saved.at < FRESH_MS) return Promise.resolve(saved.data);
  if (!qflight.has(k)) {
    qflight.set(k, api.get(url, { params })
      .then((r) => {
        const v = { at: Date.now(), data: r.data };
        qmem.set(k, v);
        if (persist) { try { localStorage.setItem(LS_PREFIX + k, JSON.stringify(v)); } catch { /* quota */ } }
        return r.data;
      })
      .finally(() => qflight.delete(k)));
  }
  return qflight.get(k);
}

// The two slow first requests a visitor makes after the home page: the
// unfiltered games list (Search with no filters) and the explorer's start.
export const FIRST_GAMES = ['/api/master-games', { page: 1, limit: 25 }];
export const EXPLORER_START = ['/api/master-games/explorer', { source: 'masters', moves: '', limit: 24 }];
export function prefetchMastersDeep() {
  cachedGet(...FIRST_GAMES, { persist: true }).catch(() => {});
  cachedGet(...EXPLORER_START, { persist: true }).catch(() => {});
}
