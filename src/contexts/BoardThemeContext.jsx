import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';

// Board themes — index 0 is the default (current green)
export const BOARD_THEMES = [
  { id: 'green',        name: tr('Classic Green'),    light: '#EEEED2', dark: '#769656' },
  { id: 'brown',        name: tr('Standard Brown'),    light: '#F0D9B5', dark: '#B58863' },
  { id: 'ocean',        name: tr('Blue Ocean'),       light: '#C8D4E3', dark: '#6E8BAA' },
  { id: 'slate',        name: tr('Gray Slate'),       light: '#D0D3D6', dark: '#7A8288' },
  { id: 'wood',         name: tr('Wood Tournament'),  light: '#E2C39B', dark: '#A66D3B' },
  { id: 'purple',       name: tr('Purple Royal'),     light: '#C9B7D6', dark: '#6D537F' },
  { id: 'mahogany',     name: tr('Red Mahogany'),     light: '#D7B08A', dark: '#8B3A3A' },
  { id: 'dark',         name: tr('Dark Tournament'),  light: '#645F58', dark: '#3F3A33' },
  { id: 'marble',       name: tr('Marble Stone'),     light: '#E8E8E8', dark: '#B8B8BB' },
  { id: 'darkgold',     name: tr('Dark Gold'),        light: '#A2895B', dark: '#3F3A33' },
  { id: 'tan',          name: tr('Tan Coral'),        light: '#EBCFAC', dark: '#9D6756' },
  { id: 'gray',         name: tr('Gray Board'),       light: '#8B8A89', dark: '#696867' },
  { id: 'blue',         name: tr('Blue Board'),       light: '#F2F6FA', dark: '#5596F2' },
  { id: 'wood1',        name: tr('Wood Board'),       light: '#BC9E7B', dark: '#73533C' },
  { id: 'hunter',       name: tr('Hunter Green'),     light: '#D7E0D0', dark: '#355E3B' },
  // Added for the Royal Violet app theme. Purple Royal was the closest existing
  // board (18° of hue away) but is a soft lilac, where Royal Violet is a deep
  // saturated violet — pairing them left the board looking washed out beside
  // the UI. Contrast is 5.25:1, inside the range the other 16 already span.
  { id: 'violetroyale', name: tr('Violet Royale'),    light: '#D6CCEB', dark: '#5B4485' },
];

export const DEFAULT_THEME = BOARD_THEMES[0];

// The chessboard each app theme suggests (BOARD_THEMES ids). Lives here, not in
// UiThemeContext, because the board's DEFAULT also comes from it and that
// module already imports this one. UiThemeContext re-exports it.
//
// SUGGESTIONS, not part of the theme: the board remains a separate setting the
// user can change at any time, and once they do, themes never touch it again
// (see applyPairedBoard below).
export const THEME_BOARD_PAIRS = Object.freeze({
  obsidianGlass:   'green',        // Classic Green — the long-time default
  midnightCyan:    'ocean',        // Blue Ocean
  slateBlueSteel:  'blue',         // Blue Board
  deepEmber:       'wood',         // Wood Tournament
  purpleHaze:      'purple',       // Purple Royal
  obsidianRose:    'mahogany',     // Red Mahogany
  obsidianEmerald: 'hunter',       // Hunter Green — Emerald Green was retired
  royalViolet:     'violetroyale', // Violet Royale
  goldSovereign:   'wood1',        // Wood Board
  quest:           'wood',         // Wood Tournament — Quest is the app default
  neon:            'ocean',        // Blue Ocean
  arcade:          'ocean',        // Blue Ocean
  ronin:           'mahogany',     // Red Mahogany
  prism:           'purple',       // Purple Royal
  tactical:        'tan',          // Tan Coral
});

// The app theme on screen right now. index.html's blocking script sets
// data-theme on <html> before React starts; Quest is the app's default theme.
function currentUiThemeId() {
  try { return document.documentElement.dataset.theme || 'quest'; } catch { return 'quest'; }
}

// The board for a user who has never picked one: the current theme's board
// (Wood Tournament under Quest, Classic Green under Obsidian Glass).
function defaultBoardTheme() {
  return findBoardTheme(THEME_BOARD_PAIRS[currentUiThemeId()]) || DEFAULT_THEME;
}

// Retired presets → the nearest one still offered. A user (or the physical
// board, which shares this setting via the account) may still have an old id
// saved; without this they would silently drop to Classic Green.
//   emerald (Emerald Green) — removed 2026-12; Hunter Green is the closest green.
const RETIRED_BOARD_IDS = Object.freeze({ emerald: 'hunter' });

// Look up a preset by id, following retired ids. undefined if unknown.
function findBoardTheme(id) {
  const key = RETIRED_BOARD_IDS[id] || id;
  return BOARD_THEMES.find(t => t.id === key);
}

const BoardThemeContext = createContext({
  theme: DEFAULT_THEME,
  setThemeById: () => {},
  setCustomTheme: () => {},
  customTheme: null,
});

// Id used for a user's own colours, so it never collides with a preset.
export const CUSTOM_THEME_ID = 'custom';

function storageKey(userId) {
  return userId ? `boardTheme_${userId}` : 'boardTheme_guest';
}

// Server time (ms) of the board choice this browser last synced with the account.
// The board colours are one setting shared with the physical ChessNexus board
// (Board tools → Theme): when the account's time is newer, the choice was made
// there (or on another device) and this browser adopts it. See User.boardThemeAt.
function syncedAtKey(userId) {
  return userId ? `boardThemeAt_${userId}` : 'boardThemeAt_guest';
}
function readBoardSyncedAt(userId) {
  try { return Number(localStorage.getItem(syncedAtKey(userId))) || 0; } catch { return 0; }
}
function writeBoardSyncedAt(userId, at) {
  if (!at) return;
  try { localStorage.setItem(syncedAtKey(userId), String(at)); } catch { /* ignore */ }
}
// POST /appearance answers with the new boardThemeAt; remember it.
function postBoard(userId, body) {
  return api.post('/api/auth/appearance', body)
    .then(r => writeBoardSyncedAt(userId, Number(r?.data?.boardThemeAt) || 0));
}

// Write the selection to this browser only. Used when RESTORING a board from
// the account, where posting it back to the server would be a pointless
// round-trip for a value that came from there.
function persistLocal(userId, boardId) {
  try { localStorage.setItem(storageKey(userId), boardId); } catch { /* ignore */ }
}

// WAS THE CURRENT BOARD CHOSEN BY THE USER, OR APPLIED BY A THEME?
//
// Every theme carries a matching board, and picking a theme should bring its
// board along — every time, not just the first. But a board the user chose
// themselves must never be overwritten.
//
// Those two rules only coexist if we can tell the two apart. The board id alone
// cannot: applyPairedBoard writes the same key a manual pick does, so after one
// pairing the user looked like they had chosen a board and every later theme
// left it alone. "Each theme comes with a matching chessboard" was true exactly
// once.
//
// Hence a marker written ALONGSIDE the board id, holding the id it applies to
// rather than a bare boolean. Storing the id is what makes it self-correcting:
// if the board is changed by any path that does not clear the marker, the
// stored id no longer matches and the board is treated as manual — the safe
// direction, since the cost is a board that stops following the theme, not one
// that overwrites a deliberate choice.
function autoKey(userId) {
  return userId ? `boardThemeAuto_${userId}` : 'boardThemeAuto_guest';
}

function markBoardAuto(userId, boardId) {
  try { localStorage.setItem(autoKey(userId), boardId); } catch { /* ignore */ }
}

function clearBoardAuto(userId) {
  try { localStorage.removeItem(autoKey(userId)); } catch { /* ignore */ }
}

/**
 * Has the user picked a board THEMSELVES?
 *
 * Distinct from hasExplicitBoardChoice, which answers the narrower "is there a
 * board stored at all" — that is true even for a board a theme applied, and is
 * what applyPairedBoard needs internally. This is the question the UI asks:
 * "will themes still change this person's board?"
 */
export function hasManualBoardChoice(userId) {
  return hasExplicitBoardChoice(userId) && !boardIsAutoApplied(userId);
}

/** True when the board currently in use was applied by a theme, not chosen. */
function boardIsAutoApplied(userId) {
  try {
    const auto = localStorage.getItem(autoKey(userId));
    if (!auto) return false;
    return auto === localStorage.getItem(storageKey(userId));
  } catch {
    return false;
  }
}

// Whether the account's stored board has been fetched yet, per user id.
//
// On a NEW DEVICE localStorage is empty, so hasExplicitBoardChoice() answers
// "never picked one" until /board-colors comes back — a window in which a theme
// change would apply its paired board over the user's real one, on this device
// AND on the server. Themes therefore wait for this to be true before touching
// the board. Nothing else is delayed by it.
const boardLoaded = new Set();
function markBoardLoaded(userId) {
  boardLoaded.add(userId || 'guest');
}
function isBoardLoaded(userId) {
  // Signed-out users have no account board to wait for.
  return !userId || boardLoaded.has(userId);
}

// Has this user ever chosen a board themselves?
//
// The key is written ONLY as a result of the user picking one, or of a paired
// board being applied — after which they count as having one either way. So its
// presence is exactly "there is a board to preserve", and its absence is "still
// on the untouched default". That is the signal app themes use to decide
// whether they may suggest a board: an explicit choice is never overwritten.
//
// Deliberately not a separate "hasChosen" flag. A second key could drift out of
// step with the real one, and this needs no migration for existing users —
// anyone who ever picked a board already has it set.
export function hasExplicitBoardChoice(userId) {
  try {
    return !!localStorage.getItem(storageKey(userId));
  } catch {
    // Storage unavailable: treat as "has chosen" so we never override a board
    // we simply cannot read. Doing nothing is the safe failure here.
    return true;
  }
}

// Apply a theme's suggested board, but ONLY for a user who has never picked one.
// Returns true if the board was actually changed, so callers can tell the user.
//
// force: the user just picked a theme themselves (the theme picker) — then the
// theme's board comes along even over a board they chose earlier. They can
// still pick another board afterwards in the Board Theme tab.
export function applyPairedBoard(userId, boardId, { force = false } = {}) {
  // Not yet known whether the account has a board — see boardLoaded above.
  // Skipping is safe: the pairing is a nicety, overwriting a real choice is not.
  if (!isBoardLoaded(userId)) return false;
  if (!boardId) return false;

  // Apply when the user has NO board, or when the board they have was itself
  // applied by a theme. Only a board they picked themselves blocks this.
  //
  // The second case is what makes "every theme brings its board" work: without
  // it the first pairing looked like a manual choice and froze the board
  // forever, so a user who switched from Gold Sovereign to Royal Violet kept
  // the wooden board from the theme they had left behind.
  if (!force && hasExplicitBoardChoice(userId) && !boardIsAutoApplied(userId)) return false;

  const found = findBoardTheme(boardId);
  if (!found) return false;
  try {
    // Written under the SAME key a manual pick uses — every consumer reads one
    // key, so the board applies everywhere immediately. What separates the two
    // is the companion marker written below, not a separate storage slot.
    localStorage.setItem(storageKey(userId), boardId);
  } catch {
    return false;
  }
  // Record that THIS board came from a theme, so the next theme may replace it.
  markBoardAuto(userId, boardId);

  // Persist to the account as well, so the paired board follows the user to
  // another device instead of that device re-deriving it (or not, once its own
  // localStorage has a theme but no board).
  if (userId) {
    postBoard(userId, { boardTheme: boardId, boardThemeAuto: true })
      .catch(() => { /* offline — applied locally regardless */ });
  }
  // Tell any mounted provider to re-read, so boards on screen update without a
  // reload. A plain localStorage write fires no event in the writing tab.
  try {
    window.dispatchEvent(new CustomEvent('boardtheme:changed', { detail: { userId, boardId } }));
  } catch { /* no window — nothing to update */ }
  return true;
}

// A board that a theme put there (not one the user picked) should match the
// theme on screen. Run once the account's board is known, so a board applied
// under an older pairing (Quest used to bring Dark Gold) moves to the current
// one. Hand-picked boards are never touched — applyPairedBoard checks that.
function followThemeIfAuto(userId) {
  try {
    const saved = localStorage.getItem(storageKey(userId));
    const pair = THEME_BOARD_PAIRS[currentUiThemeId()];
    if (saved && pair && saved !== pair && boardIsAutoApplied(userId)) applyPairedBoard(userId, pair);
  } catch { /* storage unavailable — leave the board alone */ }
}

export function BoardThemeProvider({ children, userId }) {
  // The user's own colours, bought with XP and stored SERVER-side (the presets
  // below are free and stay in localStorage). Null until loaded / if unbought.
  const [customTheme, setCustomThemeState] = useState(null);

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey(userId));
      if (saved) {
        const found = findBoardTheme(saved);
        if (found) return found;
      }
    } catch { /* ignore */ }
    return defaultBoardTheme();
  });

  // When userId changes (login/logout), reload from that user's saved preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey(userId));
      if (saved) {
        const found = findBoardTheme(saved);
        if (found) { setTheme(found); return; }
      }
    } catch { /* ignore */ }
    setTheme(defaultBoardTheme());
  }, [userId]);

  // Re-read when applyPairedBoard() writes a board on our behalf — picking an
  // app theme can set the paired board, and every board on screen should follow
  // immediately. localStorage writes fire no storage event in the writing tab,
  // hence the explicit custom event.
  useEffect(() => {
    const onChanged = () => {
      try {
        const saved = localStorage.getItem(storageKey(userId));
        const found = saved && findBoardTheme(saved);
        // No board of their own: show the (new) theme's default board.
        if (found) setTheme(found);
        else if (!saved) setTheme(defaultBoardTheme());
      } catch { /* ignore */ }
    };
    window.addEventListener('boardtheme:changed', onChanged);
    return () => window.removeEventListener('boardtheme:changed', onChanged);
  }, [userId]);

  // Load the user's purchased colours from the server. They must be server-side
  // to survive a cache clear or another device — localStorage would also let
  // anyone hand themselves the paid feature from DevTools.
  useEffect(() => {
    let alive = true;
    if (!userId) { setCustomThemeState(null); return undefined; }
    api.get('/api/auth/board-colors')
      .then(res => {
        // Marked before the `alive` bail-out: the answer has arrived for this
        // user regardless of whether this particular effect is still mounted.
        markBoardLoaded(userId);
        if (!alive) return;
        const {
          unlocked, light, dark,
          boardTheme: serverBoard,
          boardThemeAuto: serverAuto,
          boardThemeAt: serverAtRaw,
        } = res.data || {};
        const custom = unlocked && light && dark
          ? { id: CUSTOM_THEME_ID, name: tr('My colours'), light, dark }
          : null;
        setCustomThemeState(custom);

        let localChoice = null;
        try { localChoice = localStorage.getItem(storageKey(userId)); } catch { /* ignore */ }

        // Changed on the physical board (or another device) since this browser
        // last synced: treat the local copy as stale so the restore path below
        // adopts the account's board.
        const serverAt = Number(serverAtRaw) || 0;
        if (serverBoard && serverBoard === localChoice) writeBoardSyncedAt(userId, serverAt);
        else if (serverBoard && localChoice && serverAt > readBoardSyncedAt(userId)) localChoice = null;

        // If custom was the last selection, apply it now that we have the hexes.
        if (custom && localChoice === CUSTOM_THEME_ID) {
          setTheme(custom);
          return;
        }

        // RECONCILE, same rule as the app theme (see UiThemeContext).
        //
        // Nothing stored locally means either a new device or a browser whose
        // storage was cleared. Restoring the account's board here is what stops
        // a user signing in on their phone, seeing Classic Green, and thinking
        // the app forgot their settings.
        if (!localChoice) {
          if (!serverBoard) return;                       // never picked one anywhere
          if (serverBoard === CUSTOM_THEME_ID) {
            if (custom) { setTheme(custom); persistLocal(userId, CUSTOM_THEME_ID); writeBoardSyncedAt(userId, serverAt); }
            return;                                       // bought colours missing — leave default
          }
          const found = findBoardTheme(serverBoard);
          if (found) {
            setTheme(found);
            persistLocal(userId, serverBoard);
            writeBoardSyncedAt(userId, serverAt);
            // Carry the auto/manual distinction across. Without this a board
            // that a theme applied on the laptop would look hand-picked on the
            // phone, and would stop following themes on that device only.
            if (serverAuto) markBoardAuto(userId, serverBoard);
            else clearBoardAuto(userId);
          }
          return;
        }

        // Local choice exists but the account has none (a user from before the
        // board was stored server-side). Push it up so the NEXT device has it,
        // with the auto flag this device holds so the distinction travels too.
        // Also when it differs and the account's copy is NOT newer (it would have
        // been adopted above): this browser's choice is the latest one.
        if (!serverBoard || serverBoard !== localChoice) {
          postBoard(userId, {
            boardTheme: localChoice,
            boardThemeAuto: boardIsAutoApplied(userId),
          }).catch(() => { /* offline — retried next session */ });
        }
      })
      .catch(() => {
        // Also mark loaded on failure. Otherwise one offline request would
        // disable theme/board pairing for the rest of the session — and a user
        // with no stored board would be stuck on the default with no way to
        // discover the pairing. Falling back to the localStorage answer is the
        // pre-existing behaviour and is correct here.
        markBoardLoaded(userId);
        if (alive) setCustomThemeState(null);
      })
      .finally(() => { if (alive) followThemeIfAuto(userId); });
    return () => { alive = false; };
  }, [userId]);

  // Mirror the selection to the account so another device restores it.
  // Fire-and-forget: the board must change instantly and keep working when
  // signed out or offline, where the only cost of a failure is that this
  // device knows the choice and the next one does not.
  const pushBoard = useCallback((boardId) => {
    if (!userId) return;
    postBoard(userId, { boardTheme: boardId, boardThemeAuto: false })
      .catch(() => { /* offline — local choice already applied */ });
  }, [userId]);

  // A DELIBERATE board choice. Clears the auto marker, which is what stops
  // themes from touching the board ever again — the user has now said what they
  // want and no palette change may override it.
  const setThemeById = useCallback((id) => {
    if (id === CUSTOM_THEME_ID) {
      if (!customTheme) return;              // not bought / not set yet
      setTheme(customTheme);
      persistLocal(userId, CUSTOM_THEME_ID);
      clearBoardAuto(userId);
      pushBoard(CUSTOM_THEME_ID);
      return;
    }
    const found = findBoardTheme(id);
    if (!found) return;
    setTheme(found);
    // found.id, not id: a retired id is saved as its replacement
    persistLocal(userId, found.id);
    clearBoardAuto(userId);
    pushBoard(found.id);
  }, [userId, customTheme, pushBoard]);

  // Called by the picker after a successful save, so every board on screen
  // updates immediately without a reload.
  const setCustomTheme = useCallback(({ light, dark }) => {
    const custom = { id: CUSTOM_THEME_ID, name: tr('My colours'), light, dark };
    setCustomThemeState(custom);
    setTheme(custom);
    persistLocal(userId, CUSTOM_THEME_ID);
    // Someone who paid to pick their own square colours has stated a
    // preference more emphatically than anyone — a theme must never replace it.
    clearBoardAuto(userId);
    pushBoard(CUSTOM_THEME_ID);
  }, [userId, pushBoard]);

  return (
    <BoardThemeContext.Provider value={{ theme, setThemeById, setCustomTheme, customTheme }}>
      {children}
    </BoardThemeContext.Provider>
  );
}

export function useBoardTheme() {
  return useContext(BoardThemeContext);
}
