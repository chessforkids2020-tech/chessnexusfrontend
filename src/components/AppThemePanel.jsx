// AppThemePanel — the App Theme picker in Settings.
//
// THREE FREE, SIX EARNED. Obsidian Glass, Midnight Cyan and Deep Ember are
// free for everyone — one pure black, one cool, one warm, so a user who never
// spends XP still has a real choice. The other six cost XP.
//
// The free three are fixed at three because the original six all shipped free
// and users are already choosing them: locking more would take a theme away
// from people who had picked one. Themes added since (Obsidian Emerald, Royal
// Violet, Gold Sovereign) were never free, so making them paid takes nothing
// from anyone and keeps XP worth earning past the first three unlocks.
//
// Quest is free too: it is the default theme, and a default nobody may use
// would make no sense. The other gaming themes cost XP like the paid classics.
//
// Admins, elites and active supporters see every theme unlocked, matching the
// server rule in backend/helpers/privileged.js.
import React, { useCallback, useEffect, useState } from 'react';
import api from '../api';
import { useUiTheme } from '../contexts/UiThemeContext';
import { t as tr } from '../i18n/LanguageContext';
// Modern theme: shared .ui-* components plus css/app-theme-panel.css.
import '../css/app-theme-panel.css';

// Mirrors FREE_THEME_IDS in backend/models/ThemeUnlock.js. Only used when the
// server cannot be reached — the real list comes from GET /api/auth/themes, and
// the server re-checks every unlock regardless.
const FREE_FALLBACK = ['obsidianGlass', 'midnightCyan', 'deepEmber', 'quest'];

export default function AppThemePanel() {
  const { themeId: activeId, themes, setThemeId } = useUiTheme();

  const [owned, setOwned] = useState(null);      // Set of ids, null while loading
  const [price, setPrice] = useState(1000);
  const [walletXp, setWalletXp] = useState(0);
  const [privileged, setPrivileged] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/api/auth/themes');
      const d = res.data || {};
      setOwned(new Set(d.unlocked || []));
      setPrice(d.price ?? 1000);
      setWalletXp(d.walletXp || 0);
      setPrivileged(!!d.privileged);
    } catch {
      // Never leave the picker unusable because a lookup failed — fall back to
      // "only the free theme is owned", which is the safe assumption.
      setOwned(new Set(FREE_FALLBACK));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const unlock = async (id, name) => {
    if (busyId) return;
    setBusyId(id); setError('');
    try {
      await api.post('/api/auth/themes/unlock', { themeId: id });
      await load();
      setThemeId(id);          // apply what they just bought, immediately
    } catch (e) {
      const d = e?.response?.data;
      setError(
        d?.shortfall
          ? tr("{name} costs {price} XP — you need {shortfall} more.", { name: name, price: d.price, shortfall: d.shortfall })
          : (d?.message || 'Could not unlock that theme.')
      );
    } finally {
      setBusyId(null);
    }
  };

  // GRANDFATHERING. All six themes shipped free, so somebody may already be
  // using one that now costs XP. Their choice is honoured: the theme they are
  // ALREADY ON counts as owned, and they are never asked to buy back something
  // they were using before the price existed.
  //
  // It is also the honest thing to render. The active theme is applied from
  // localStorage on page load regardless of this panel, so showing it as locked
  // while the whole app is painted in it would just look broken.
  const isOwned = (id) =>
    privileged
    || id === activeId
    || (owned ? owned.has(id) : FREE_FALLBACK.includes(id));

  return (
    <section className="ui-card">
      <div className="ui-card-body">
        <div className="ui-card-header atp-head">
          <div className="atp-head-text">
            <h2 className="ui-card-title">{tr("✨ App Theme")}</h2>
            <p className="ui-text-small">
              {tr("Changes the look of the whole app. Classic themes change the colours; gaming themes also restyle cards, buttons and type. Your choice is saved to this account, and your profile is shown in it to anyone who visits.")}
            </p>
          </div>
          {!privileged && owned && (
            <div className="atp-wallet" title={tr("Earn XP from puzzles, games and streaks")}>
              <span className="atp-wallet-num">{walletXp.toLocaleString()}</span>
              <span className="atp-wallet-label">{"XP"}</span>
            </div>
          )}
        </div>

        {error && <p role="alert" className="ui-alert ui-alert-error atp-error">{error}</p>}

        <ul className="atp-grid">
          {themes.map(t => {
            const unlocked = isOwned(t.id);
            const active = t.id === activeId;
            const busy = busyId === t.id;
            const affordable = walletXp >= price;

            return (
              <li key={t.id} className="atp-tile" data-active={active || undefined}>
                {/* Swatch: a miniature drawn in the theme's OWN colours, not the
                    active ones, so they are all comparable without switching to
                    each in turn. Dimmed while locked. Colours are data, so they
                    stay inline. */}
                <button
                  type="button"
                  className="atp-swatch"
                  onClick={() => unlocked && setThemeId(t.id)}
                  disabled={!unlocked}
                  aria-pressed={active}
                  aria-label={unlocked ? tr("Use {name}", { name: t.name }) : tr("{name} (locked)", { name: t.name })}
                  style={{ background: t.swatch.bg }}
                >
                  <span
                    className="atp-swatch-panel"
                    style={{ background: t.swatch.surface, borderColor: `${t.swatch.accent}55` }}
                  />
                  <span className="atp-swatch-lines">
                    <span style={{ background: t.swatch.text }} />
                    <span style={{ background: t.swatch.accent }} />
                  </span>
                  {!unlocked && <span className="atp-lock" aria-hidden="true">🔒</span>}
                </button>

                <div className="atp-body">
                  <p className="atp-name">{t.name}{active ? ' ✓' : ''}</p>
                  <p className="atp-desc">{t.description}</p>

                  {unlocked ? (
                    FREE_FALLBACK.includes(t.id) && !privileged
                      ? <p className="atp-free">{tr("Free for everyone")}</p>
                      : null
                  ) : (
                    <button
                      type="button"
                      className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-block atp-buy"
                      onClick={() => unlock(t.id, t.name)}
                      disabled={busy || !affordable}
                      title={affordable ? tr("Unlock for {price} XP", { price: price }) : tr("You need {v0} more XP", { v0: price - walletXp })}
                    >
                      {busy ? tr('Unlocking…') : tr("🔓 {v0} XP", { v0: price.toLocaleString() })}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <p className="ui-alert ui-alert-info atp-note">
          {tr("♞ Each theme brings its own chessboard. You can still pick a different board in the Board Theme tab.")}
        </p>

        {!privileged && (
          <p className="ui-caption atp-foot">
            {tr("Earn XP from puzzles, games, streaks and studies. Each theme unlocks permanently: {price} XP once, then it is yours.", { price: price.toLocaleString() })}
          </p>
        )}
      </div>
    </section>
  );
}
