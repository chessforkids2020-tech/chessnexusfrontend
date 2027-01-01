// src/components/CustomBoardColors.jsx
//
// Paid custom board colours: pick your own light and dark squares instead of
// choosing from the free presets.
//
// Bought ONCE with XP, then the colours can be changed as often as the user
// likes — charging per change would punish someone for adjusting a shade, which
// is the entire point of owning a picker.
//
// The purchase and the chosen hexes live SERVER-side (User.customBoardUnlocked
// / customBoardLight / customBoardDark). The free presets are localStorage-only,
// which is fine while they cost nothing, but a paid feature kept there could be
// granted from DevTools and would vanish on a cache clear or another device.
//
// Modern theme: ui-btn / ui-input / ui-badge / ui-alert (css/ui.css), laid out
// by css/custom-board-colors.css (cbc-*).
import React, { useEffect, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import api from '../api';
import { useBoardTheme, CUSTOM_THEME_ID } from '../contexts/BoardThemeContext';
import { t as tr } from '../i18n/LanguageContext';
import '../css/custom-board-colors.css';

const HEX = /^#[0-9a-f]{6}$/i;

// A 4×4 corner of a board in the chosen colours — reads as "a chessboard" far
// better than a 2×2 swatch at this size.
function MiniBoard({ light, dark }) {
  return (
    <span className="cbc-board" aria-hidden="true">
      {Array.from({ length: 16 }, (_, i) => {
        const isDark = (Math.floor(i / 4) + i) % 2 === 1;
        return <span key={i} style={{ background: isDark ? dark : light }} />;
      })}
    </span>
  );
}

// One square colour: a button that opens the picker, showing chip + hex.
function SlotButton({ label, color, open, onClick }) {
  return (
    <button type="button" className="cbc-slot" aria-pressed={open} aria-expanded={open} onClick={onClick}>
      <span className="cbc-chip" style={{ background: color }} aria-hidden="true" />
      <span className="cbc-slot-text">
        <span className="cbc-slot-label">{label}</span>
        <span className="cbc-hex">{color.toUpperCase()}</span>
      </span>
      <span className="cbc-slot-edit" aria-hidden="true">{open ? '▲' : '✎'}</span>
    </button>
  );
}

export default function CustomBoardColors() {
  const { theme, setCustomTheme, setThemeById } = useBoardTheme();

  const [state, setState] = useState(null);      // { unlocked, light, dark, walletXp, price }
  const [light, setLight] = useState('#EEEED2');
  const [dark, setDark] = useState('#769656');
  const [editing, setEditing] = useState(null);  // 'light' | 'dark' | null
  const [hexText, setHexText] = useState('');    // typed hex for the open slot
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/api/auth/board-colors')
      .then(res => {
        setState(res.data);
        if (res.data?.light) setLight(res.data.light);
        if (res.data?.dark) setDark(res.data.dark);
      })
      .catch(() => setState({ unlocked: false, walletXp: 0, price: 250 }));
  }, []);

  const unlock = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const res = await api.post('/api/auth/board-colors/unlock');
      setState(s => ({ ...s, unlocked: true, walletXp: res.data.walletXp }));
    } catch (e) {
      const d = e.response?.data;
      setErr(d?.shortfall ? tr("Not enough XP — you need {shortfall} more.", { shortfall: d.shortfall }) : (d?.message || tr('Could not unlock.')));
    } finally { setBusy(false); }
  };

  const save = async () => {
    if (busy) return;
    setBusy(true); setErr(''); setSaved(false);
    try {
      const res = await api.put('/api/auth/board-colors', { light, dark });
      // Push into the provider so every board on screen updates immediately.
      setCustomTheme({ light: res.data.light, dark: res.data.dark });
      setSaved(true);
      setEditing(null);
      setTimeout(() => setSaved(false), 2200);
    } catch (e) {
      setErr(e.response?.data?.message || tr('Could not save colours.'));
    } finally { setBusy(false); }
  };

  if (!state) return null;

  // ── Locked: show the offer ──
  if (!state.unlocked) {
    const wallet = state.walletXp || 0;
    const canAfford = wallet >= state.price;
    return (
      <section className="cbc" data-locked aria-labelledby="cbc-title">
        <div className="cbc-head">
          <MiniBoard light={light} dark={dark} />
          <div className="cbc-head-text">
            <h3 id="cbc-title" className="cbc-title">
              {tr("🎨 Your own board colours")}
              <span className="ui-badge ui-badge-warning cbc-lock">🔒 {tr("{price} XP", { price: state.price })}</span>
            </h3>
            <p className="ui-text-small">
              {tr("Pick any light and dark squares you like. Unlock once — after that you can change them as often as you want, free.")}
            </p>
            <p className="cbc-wallet" data-short={!canAfford || undefined}>{tr("You have {xp} XP", { xp: wallet })}</p>
          </div>
          <button
            type="button"
            className="ui-btn ui-btn-primary cbc-head-btn"
            onClick={unlock}
            disabled={busy || !canAfford}
          >
            {busy && <span className="ui-spinner" aria-hidden="true" />}
            {busy ? tr('Unlocking…')
              : canAfford ? tr("👛 Unlock for {price} XP", { price: state.price })
              : tr("Need {v0} more XP", { v0: state.price - wallet })}
          </button>
        </div>
        {err && <p className="ui-alert ui-alert-error cbc-msg" role="alert">{err}</p>}
      </section>
    );
  }

  // ── Unlocked: the picker ──
  const isActive = theme.id === CUSTOM_THEME_ID;
  const current = editing === 'light' ? light : dark;
  const setCurrent = editing === 'light' ? setLight : setDark;

  const toggle = (slot) => {
    const next = editing === slot ? null : slot;
    setEditing(next);
    if (next) setHexText((next === 'light' ? light : dark).toUpperCase());
  };
  const onPick = (c) => { setCurrent(c); setHexText(c.toUpperCase()); };
  const onType = (v) => {
    let t = v.trim();
    if (t && t[0] !== '#') t = `#${t}`;
    setHexText(t.toUpperCase());
    if (HEX.test(t)) setCurrent(t.toLowerCase());
  };

  return (
    <section className="cbc" data-active={isActive || undefined} aria-labelledby="cbc-title">
      <div className="cbc-head">
        <MiniBoard light={light} dark={dark} />
        <div className="cbc-head-text">
          <h3 id="cbc-title" className="cbc-title">
            {tr("🎨 Your own board colours")}
            {isActive && <span className="ui-badge ui-badge-accent">{tr('In use')}</span>}
          </h3>
          <p className="ui-text-small">{tr("Tap a square to change its colour, then save.")}</p>
        </div>
        {!isActive && (
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm cbc-head-btn" onClick={() => setThemeById(CUSTOM_THEME_ID)}>
            {tr("Use my colours")}
          </button>
        )}
      </div>

      <div className="cbc-slots">
        <SlotButton label={tr("Light")} color={light} open={editing === 'light'} onClick={() => toggle('light')} />
        <SlotButton label={tr("Dark")} color={dark} open={editing === 'dark'} onClick={() => toggle('dark')} />
      </div>

      {editing && (
        <div className="cbc-editor">
          <HexColorPicker className="cbc-picker" color={current} onChange={onPick} />
          <div className="cbc-editor-side">
            <label className="ui-label" htmlFor="cbc-hex">
              {editing === 'light' ? tr("Light squares") : tr("Dark squares")}
            </label>
            <input
              id="cbc-hex"
              className="ui-input cbc-hex-input"
              value={hexText}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={(hexText && !HEX.test(hexText)) || undefined}
              onChange={e => onType(e.target.value)}
            />
            <p className="ui-caption">{tr("Drag in the picker, or type a hex code like #EEEED2.")}</p>
          </div>
        </div>
      )}

      <div className="cbc-actions">
        <button type="button" className="ui-btn ui-btn-primary" onClick={save} disabled={busy}>
          {busy && <span className="ui-spinner" aria-hidden="true" />}
          {busy ? tr('Saving…') : tr('Save colours')}
        </button>
        {saved && <span className="cbc-saved" role="status">{tr("✓ Saved")}</span>}
      </div>

      {err && <p className="ui-alert ui-alert-error cbc-msg" role="alert">{err}</p>}
    </section>
  );
}
