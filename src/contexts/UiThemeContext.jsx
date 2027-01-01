// contexts/UiThemeContext.jsx
//
// The APP's colour theme — the palettes in styles/tokens/themes.css (nine
// classic, six gaming; the gaming ones also switch on a skin in css/ui-styles.css).
//
// Deliberately separate from BoardThemeContext and PieceThemeContext. Those pick
// the colours of the chessboard squares and the piece set: chess CONTENT, which a
// player may well want to keep constant while changing the surrounding UI (and
// which, for board colours, is a paid feature stored server-side). This context
// only ever sets one thing: the `data-theme` attribute on <html>. All the actual
// colour lives in CSS.
//
// Storage mirrors BoardThemeContext exactly, including the per-user key. That is
// not incidental — coaches sign into many student accounts from one browser, and
// a single global `uiTheme` key would drag one student's theme onto the next
// student who logs in on that machine.

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api from '../api';
import { applyPairedBoard, THEME_BOARD_PAIRS } from './BoardThemeContext';
import { t as tr } from '../i18n/LanguageContext';

// The palettes. `id` MUST match a [data-theme="..."] block in
// styles/tokens/themes.css. `swatch` is only for the picker UI — it is a
// duplicate of the CSS values, kept small on purpose: enough to render a
// preview chip, never the source of truth for what the app actually looks like.
export const UI_THEMES = [
  // ── Gaming themes (listed first in the picker) ──
  // Each is a palette in themes.css AND a full skin in src/css/ui-styles.css
  // (fonts, card shapes, buttons, backgrounds), both keyed on this id.
  {
    id: 'quest',
    name: 'Quest',
    description: tr('Fantasy RPG: torch-lit stone, gold frames and parchment.'),
    swatch: { bg: '#0c0a09', surface: '#1a1613', accent: '#d4a857', text: '#e9dcc0' },
  },
  {
    id: 'neon',
    name: 'Neon',
    description: tr('Cyberpunk: glowing cyan and fuchsia on midnight.'),
    swatch: { bg: '#05040d', surface: '#0d0b1a', accent: '#00e5ff', text: '#eef2ff' },
  },
  {
    id: 'arcade',
    name: 'Arcade',
    description: tr('Retro pixel art: 8-bit type and chunky buttons.'),
    swatch: { bg: '#0d0826', surface: '#1b1446', accent: '#ffd60a', text: '#e6e2ff' },
  },
  {
    id: 'ronin',
    name: 'Ronin',
    description: tr('Samurai ink: brush script, rice paper and vermilion.'),
    swatch: { bg: '#0b0a09', surface: '#13110f', accent: '#d7372b', text: '#ece6da' },
  },
  {
    id: 'prism',
    name: 'Prism',
    description: tr('Holographic foil and liquid chrome.'),
    swatch: { bg: '#0a0a10', surface: '#101018', accent: '#c8a6ff', text: '#ececf4' },
  },
  {
    id: 'tactical',
    name: 'Tactical',
    description: tr('Military HUD: cut corners, hazard stripes, signal orange.'),
    swatch: { bg: '#09090b', surface: '#0e0e11', accent: '#ff8c1a', text: '#f4f4f5' },
  },

  // ── Classic colour themes ──
  {
    id: 'obsidianGlass',
    name: 'Obsidian Glass',
    description: tr('Pure obsidian dark with a cyan accent.'),
    swatch: { bg: '#050505', surface: '#151515', accent: '#19c6d3', text: '#f2f2f2' },
  },
  {
    id: 'midnightCyan',
    name: 'Midnight Cyan',
    description: 'Cool dark base with cyan glow; modern and focused.',
    swatch: { bg: '#0B0C0C', surface: '#151922', accent: '#22d3ee', text: '#e5e7eb' },
  },
  {
    id: 'slateBlueSteel',
    name: 'Slate Blue Steel',
    description: tr('Neutral, professional, easy on the eyes.'),
    swatch: { bg: '#0B0C0C', surface: '#151820', accent: '#60a5fa', text: '#e5e7eb' },
  },
  {
    id: 'deepEmber',
    name: 'Deep Ember',
    description: tr('Warm, energetic, inviting dark mode.'),
    swatch: { bg: '#0B0C0C', surface: '#1a1612', accent: '#fbbf24', text: '#e5e7eb' },
  },
  {
    id: 'purpleHaze',
    name: 'Purple Haze',
    description: tr('Premium, slightly gaming, memorable.'),
    swatch: { bg: '#0B0C0C', surface: '#161320', accent: '#a78bfa', text: '#e5e7eb' },
  },
  {
    id: 'obsidianRose',
    name: 'Obsidian Rose',
    description: 'Bold and playful; stands out from the usual blue-grey.',
    swatch: { bg: '#0B0C0C', surface: '#1a1318', accent: '#f472b6', text: '#e5e7eb' },
  },
  {
    id: 'obsidianEmerald',
    name: 'Obsidian Emerald',
    description: tr('Deep black with rich emerald. Serious and premium.'),
    swatch: { bg: '#0B0F0E', surface: '#121817', accent: '#10b981', text: '#e6edeb' },
  },
  {
    id: 'royalViolet',
    name: 'Royal Violet',
    description: tr('Very dark violet with refined purple. Luxury and gaming.'),
    swatch: { bg: '#0F0A1F', surface: '#1A1133', accent: '#8b5cf6', text: '#f0ecff' },
  },
  {
    id: 'goldSovereign',
    name: 'Gold Sovereign',
    description: tr('Black with muted gold. Prestigious and chess-like.'),
    swatch: { bg: '#0A0A0C', surface: '#111114', accent: '#c6a87c', text: '#edebe6' },
  },
];

// Quest replaced Obsidian Glass as the default. Anyone who already has a saved
// theme keeps it; only users with no saved choice start in Quest.
export const DEFAULT_UI_THEME_ID = 'quest';

// The chessboard each theme suggests now lives in BoardThemeContext (the
// board's default comes from it too); re-exported here for existing imports.
export { THEME_BOARD_PAIRS };

const VALID_IDS = new Set(UI_THEMES.map(t => t.id));

// Exported so the blocking script in index.html and this module cannot drift
// apart on the key format. If you change this, change index.html too.
export function uiThemeStorageKey(userId) {
  return userId ? `uiTheme_${userId}` : 'uiTheme_guest';
}

// Server time (ms) of the theme version this browser last synced with the
// account — see the reconcile effect. Per user, like the theme itself, because
// coaches sign in to many student accounts on one browser.
function themeSyncedAtKey(userId) {
  return userId ? `uiThemeAt_${userId}` : 'uiThemeAt_guest';
}
function readThemeSyncedAt(userId) {
  try { return Number(localStorage.getItem(themeSyncedAtKey(userId))) || 0; } catch { return 0; }
}
function writeThemeSyncedAt(userId, at) {
  if (!at) return;
  try { localStorage.setItem(themeSyncedAtKey(userId), String(at)); } catch { /* private mode */ }
}

const UiThemeContext = createContext({
  themeId: DEFAULT_UI_THEME_ID,
  themes: UI_THEMES,
  setThemeId: () => {},
});

// Read a saved id, ignoring anything that is not one of ours. A stale id from an
// older build, or a hand-edited localStorage value, must not put the app into a
// state with no palette at all.
//
// Returns null when nothing valid is stored, rather than the default. The
// difference matters: "this user has no saved theme" and "this user chose the
// default" need different handling while auth is still resolving — see the
// mount-time note in the provider.
function readSavedThemeId(userId) {
  try {
    const saved = localStorage.getItem(uiThemeStorageKey(userId));
    if (saved && VALID_IDS.has(saved)) return saved;
  } catch { /* private mode / storage disabled */ }
  return null;
}

// What the blocking script in index.html already put on <html>, if it is one of
// ours. On first mount this is a better starting value than anything we can read
// ourselves: that script had access to `lastUserId` and so resolved the SIGNED-IN
// user's key, whereas React mounts with userId still null while the auth request
// is in flight.
function readAppliedThemeId() {
  try {
    const applied = document.documentElement.dataset.theme;
    if (applied && VALID_IDS.has(applied)) return applied;
  } catch { /* no document */ }
  return null;
}

// The single side effect of this whole module.
function applyThemeToDocument(id) {
  try {
    document.documentElement.dataset.theme = id;
  } catch { /* SSR / prerender — no document */ }
}

export function UiThemeProvider({ children, userId }) {
  // Start from whatever the blocking script already applied. Reading storage
  // ourselves here would be WRONG: React mounts before the auth request
  // resolves, so userId is null on the first render and we would look up
  // `uiTheme_guest`, find nothing, and overwrite the signed-in user's correct
  // theme with the default — a visible flash back to cyan a moment after load.
  const [themeId, setThemeIdState] = useState(
    () => readAppliedThemeId() || readSavedThemeId(userId) || DEFAULT_UI_THEME_ID
  );

  // Re-read when the signed-in user actually changes (login, logout, or a coach
  // switching between student accounts). Without this the previous user's theme
  // would persist visually for the rest of the session.
  //
  // `didResolveUser` guards the null->id transition that happens on every load
  // as auth resolves. Treating that as a "user change" would apply the guest
  // theme for a beat before the real one, reintroducing the flash.
  const didResolveUser = useRef(false);
  useEffect(() => {
    if (!didResolveUser.current) {
      didResolveUser.current = true;
      // First run. Only correct the theme if this user has an explicit saved
      // choice that differs from what the blocking script guessed.
      const saved = readSavedThemeId(userId);
      if (saved && saved !== themeId) {
        setThemeIdState(saved);
        applyThemeToDocument(saved);
      }
      return;
    }
    const next = readSavedThemeId(userId) || DEFAULT_UI_THEME_ID;
    setThemeIdState(next);
    applyThemeToDocument(next);
    // themeId is deliberately not a dependency: this effect reacts to the USER
    // changing, and including it would re-run on every theme change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Keep <html data-theme> in step with state.
  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  // RECONCILE LOCAL AND SERVER, once per signed-in user.
  //
  // Two different problems, one exchange:
  //
  //  1. NEW DEVICE (localStorage cold). Without this the user signs in on a
  //     phone or a second browser, sees the default theme, and reasonably
  //     concludes the app forgot their settings. Pull the server value down.
  //
  //  2. EXISTING USER (server null). User.uiTheme was added after themes
  //     shipped, so long-standing users have their only real choice sitting in
  //     this browser. No migration can fix that — the answer exists nowhere
  //     else — so push the local value up.
  //
  //  3. CHANGED ELSEWHERE. The theme is one setting shared with the physical
  //     ChessNexus board (Board tools → Theme). The account records WHEN it
  //     last changed (server clock); this browser remembers the time of the
  //     version it last synced. Account newer → it was changed on the board or
  //     another device → adopt it. Only server times are compared, so a device
  //     clock that is off never matters.
  //
  // Otherwise local wins: it is what the user is looking at right now. A cold
  // browser never pushes (that would overwrite a real choice with the
  // default), and a push only happens when the local choice differs.
  const didSyncTheme = useRef(null);
  useEffect(() => {
    if (!userId || didSyncTheme.current === userId) return;
    didSyncTheme.current = userId;

    api.get('/api/auth/themes')
      .then(res => {
        const serverId = res?.data?.activeThemeId;
        const serverAt = Number(res?.data?.activeThemeAt) || 0;
        const saved = readSavedThemeId(userId);
        const syncedAt = readThemeSyncedAt(userId);
        const serverValid = !!serverId && VALID_IDS.has(serverId);

        // Adopt the account's theme: nothing stored here, or it changed elsewhere.
        if (serverValid && (!saved || (serverAt > syncedAt && serverId !== saved))) {
          setThemeIdState(serverId);
          applyThemeToDocument(serverId);
          try {
            localStorage.setItem(uiThemeStorageKey(userId), serverId);
          } catch { /* private mode — applies for this session anyway */ }
          writeThemeSyncedAt(userId, serverAt);
          return;
        }
        if (serverValid && serverId === saved) { writeThemeSyncedAt(userId, serverAt); return; }

        // This browser holds a choice the account doesn't have yet: push it up.
        if (saved) {
          api.post('/api/auth/themes/active', { themeId: saved })
            .then(r => writeThemeSyncedAt(userId, Number(r?.data?.at) || 0))
            .catch(() => { /* offline — retried next session */ });
        }
      })
      .catch(() => { /* offline — local / default theme stands for this session */ });
  }, [userId]);

  const setThemeId = useCallback((id) => {
    if (!VALID_IDS.has(id)) return;
    setThemeIdState(id);
    applyThemeToDocument(id);          // immediate, before React re-renders
    try {
      localStorage.setItem(uiThemeStorageKey(userId), id);
    } catch { /* private mode — theme still applies for this session */ }

    // Dress the board to match. setThemeId is only called when the user picks
    // a theme (the theme panel), so the theme's board always comes along, even
    // over a board picked earlier. The board stays a separate setting they can
    // change afterwards without touching their theme.
    applyPairedBoard(userId, THEME_BOARD_PAIRS[id], { force: true });
    // Users with no board of their own see the new theme's default board.
    try { window.dispatchEvent(new CustomEvent('boardtheme:changed', { detail: { userId } })); } catch { /* no window */ }

    // Mirror the choice to the server so OTHER people see this profile in it.
    // localStorage stays the source of truth for this user's own session (it is
    // readable before auth resolves, which is what prevents a flash on load);
    // the server copy exists purely so a visitor, who cannot read this
    // browser's storage, can paint the profile in its owner's colours.
    //
    // Deliberately fire-and-forget. Changing a theme must feel instant and must
    // keep working when signed out or offline — a failed write only means the
    // public profile lags a session behind, never that the picker breaks. The
    // server re-checks ownership, so nothing here is trusted anyway.
    if (userId) {
      api.post('/api/auth/themes/active', { themeId: id })
        .then(r => writeThemeSyncedAt(userId, Number(r?.data?.at) || 0))
        .catch(() => { /* offline or signed out — local choice already applied */ });
    }
  }, [userId]);

  return (
    <UiThemeContext.Provider value={{ themeId, themes: UI_THEMES, setThemeId }}>
      {children}
    </UiThemeContext.Provider>
  );
}

export function useUiTheme() {
  return useContext(UiThemeContext);
}
