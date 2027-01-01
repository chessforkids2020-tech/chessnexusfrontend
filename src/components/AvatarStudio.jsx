// src/components/AvatarStudio.jsx
// Avatar Studio — pick a basic avatar, upload a custom picture, or choose a 3D
// model. Extracted from the profile panel so it can live on the Settings page.
//
// Modern theme: ui-card / ui-btn / ui-badge (css/ui.css) laid out by
// css/avatar-studio.css (av-*). The picker is a modal dialog: Escape or a
// click on the backdrop closes it, and the page behind it doesn't scroll.
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../api';
import { useAuth } from '../contexts/AuthContext';
import UserAvatar from './UserAvatar';
import { t as tr } from '../i18n/LanguageContext';
import '../css/avatar-studio.css';

const AVATAR_TIER_RANK = { none: 0, basic: 1, customPhoto: 2, '3d': 3 };
const tierUnlocked = (userTier, requiredTier) =>
  (AVATAR_TIER_RANK[userTier] || 0) >= (AVATAR_TIER_RANK[requiredTier] || 0);

// Size handed to UserAvatar for 3D previews in the picker. The tile stretches
// the preview to fill itself, so this is only the model's render resolution.
const PREVIEW_SIZE = 128;

export default function AvatarStudio() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [avatarOptions, setAvatarOptions] = useState({ basicOptions: [], model3dOptions: [] });
  const [, setAvatarLoading] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarPickerType, setAvatarPickerType] = useState(null);
  // XP unlock state (alternative to invites).
  const [walletXp, setWalletXp] = useState(0);
  const [xpPrices, setXpPrices] = useState({ customPhoto: 0, '3d': 0 });
  const [unlockTier, setUnlockTier] = useState(null);   // tier currently being purchased

  const loadAvatarOptions = async () => {
    setAvatarLoading(true);
    setAvatarError('');
    try {
      const res = await api.get('/api/auth/avatar-options');
      setAvatarOptions({
        basicOptions: res.data?.basicOptions || [],
        model3dOptions: res.data?.model3dOptions || [],
      });
      setWalletXp(res.data?.walletXp || 0);
      setXpPrices(res.data?.xpPrices || { customPhoto: 0, '3d': 0 });
    } catch {
      setAvatarError(tr('Failed to load avatar gallery'));
    } finally {
      setAvatarLoading(false);
    }
  };

  useEffect(() => {
    loadAvatarOptions();
  }, []);

  // While the picker is open: Escape closes it, the page behind stays still,
  // and focus moves into the dialog (and back to the opening tile after).
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const savingRef = useRef(false);
  savingRef.current = avatarSaving;
  useEffect(() => {
    if (!avatarPickerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !savingRef.current) {
        setAvatarPickerOpen(false);
        setAvatarPickerType(null);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    dialogRef.current?.focus();
    const opener = openerRef.current;
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, [avatarPickerOpen]);

  // Spend wallet XP to unlock a customization tier (customPhoto | 3d).
  // `key` is only used for 3D, where avatars are bought ONE AT A TIME. Passing
  // it buys that single model; customPhoto is still a whole-tier unlock.
  const unlockWithXp = async (tier, key) => {
    if (unlockTier) return;
    setUnlockTier(key || tier);
    setAvatarError('');
    try {
      await api.post('/api/auth/avatar/unlock', key ? { tier, key } : { tier });
      await refreshUser();        // user.unlockedAvatarTier now raised
      await loadAvatarOptions();  // refresh wallet + prices + per-item `owned`
    } catch (error) {
      const d = error.response?.data;
      if (d?.shortfall) setAvatarError(tr("Not enough XP — you need {shortfall} more.", { shortfall: d.shortfall }));
      else setAvatarError(d?.message || tr('Could not unlock this.'));
    } finally {
      setUnlockTier(null);
    }
  };

  const saveAvatarChoice = async (payload) => {
    setAvatarSaving(true);
    setAvatarError('');
    try {
      await api.put('/api/auth/profile/avatar', payload);
      await refreshUser();
      return true;
    } catch (error) {
      setAvatarError(error.response?.data?.message || tr('Failed to save avatar choice'));
      return false;
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleCustomPhotoUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError(tr('Please upload an image file'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError(tr('Image too large. Please use an image up to 2MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      await saveAvatarChoice({ type: 'customPhoto', imageDataUrl: reader.result });
    };
    reader.onerror = () => setAvatarError(tr('Could not read image file'));
    reader.readAsDataURL(file);
  };

  if (!user) return null;

  const selectedBasicAvatar = avatarOptions.basicOptions.find(opt => opt.key === user?.activeAvatar);
  const selected3dModel = avatarOptions.model3dOptions.find(opt => opt.key === user?.active3dModel);
  // Admins & elite members get every avatar tier for free (the admin built the app —
  // they shouldn't have to "unlock" a custom photo). Everyone else uses their
  // earned/purchased tier.
  const avatarPrivileged = user?.role === 'admin' || user?.role === 'elite';
  const currentAvatarTier = avatarPrivileged ? '3d' : (user?.unlockedAvatarTier || 'none');

  const isTierUnlocked = (type) => {
    if (avatarPrivileged) return true;
    if (type === 'basic') return true;
    if (type === 'customPhoto') return tierUnlocked(currentAvatarTier, 'customPhoto');
    if (type === '3d') return tierUnlocked(currentAvatarTier, '3d');
    return false;
  };

  // Which kind the user shows right now (same priority as UserAvatar)
  const activeType = user.profilePhotoUrl ? 'customPhoto' : selectedBasicAvatar ? 'basic' : selected3dModel ? '3d' : null;
  const currentLabel = {
    customPhoto: tr('Custom Picture'),
    basic: tr('Basic Avatar'),
    '3d': tr('3D Avatar'),
  }[activeType] || tr('Initials');

  const openAvatarPicker = (type, opener) => {
    setAvatarError('');
    openerRef.current = opener || null;
    setAvatarPickerType(type);
    setAvatarPickerOpen(true);
  };

  const closeAvatarPicker = () => {
    if (avatarSaving) return;
    setAvatarPickerOpen(false);
    setAvatarPickerType(null);
  };

  const chooseFromGrid = async (type, key) => {
    const ok = await saveAvatarChoice({ type, key });
    if (ok) closeAvatarPicker();
  };

  const getPickerTitle = () => {
    if (avatarPickerType === 'basic') return tr('Choose Basic Avatar');
    if (avatarPickerType === 'customPhoto') return tr('Upload Custom Picture');
    if (avatarPickerType === '3d') return tr('Choose 3D Avatar');
    return tr('Choose Avatar');
  };

  const renderImageGrid = (items, type, activeKey) => (
    <ul className="av-grid">
      {items.map((opt) => {
        // 3D avatars are owned individually. `owned` comes from the server
        // (/avatar-options decorates each option), so the tile shows a price
        // instead of silently letting the user pick something they don't have
        // and getting a 403 back from the save.
        const locked = type === '3d' && opt.owned === false;
        const price = xpPrices?.['3d'] ?? 0;
        const busy = unlockTier === opt.key;
        const short = locked && walletXp < price;
        const active = activeKey === opt.key;
        return (
          <li key={opt.key}>
            <button
              type="button"
              className="av-option"
              data-active={active || undefined}
              data-locked={locked || undefined}
              aria-pressed={locked ? undefined : active}
              onClick={() => (locked ? unlockWithXp('3d', opt.key) : chooseFromGrid(type, opt.key))}
              disabled={avatarSaving || busy || short}
              title={locked ? tr("Unlock this avatar for {price} XP", { price: price }) : undefined}
              aria-label={locked ? tr("Unlock this avatar for {price} XP", { price: price }) : tr("avatar option")}
            >
              {opt.imageUrl ? (
                <img src={resolveApiAssetUrl(opt.imageUrl)} alt="" className="av-option-img" loading="lazy" />
              ) : opt.modelPath ? (
                /* 3D options carry no thumbnail, so render the real model.
                   UserAvatar takes a FIXED pixel `size` (with flexShrink:0), so
                   it is stretched to fill the square tile instead of being
                   pinned — otherwise it draws a small disc that reads as "no
                   preview". pointer-events:none keeps the tile one click target. */
                <span className="av-option-model">
                  <UserAvatar
                    active3dModel={opt.key}
                    size={PREVIEW_SIZE}
                    live
                    className="av-option-model-fill"
                  />
                </span>
              ) : (
                <span className="av-option-emoji" aria-hidden="true">{opt.emoji || '🧩'}</span>
              )}

              {active && <span className="av-option-check" aria-hidden="true">✓</span>}

              {/* Locked 3D avatar: show the price on the tile so the cost is
                  obvious before clicking, and clicking buys THIS avatar. */}
              {locked && (
                <span className="av-option-price" data-short={short || undefined}>
                  {busy ? '…' : tr("🔒 {price} XP", { price: price })}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );

  // Locked tier: price, wallet balance, and the two ways to unlock.
  const renderUnlock = (tier, invites) => {
    const price = xpPrices?.[tier] ?? 0;
    const short = walletXp < price;
    return (
      <div className="av-unlock">
        <span className="av-unlock-icon" aria-hidden="true">🔒</span>
        <h3 className="av-unlock-title">
          {tier === '3d' ? tr("Unlock 3D avatars") : tr("Unlock Custom Picture")}
        </h3>
        <p className="ui-text-small av-unlock-text">
          {tr("Spend {price} XP from your wallet, or invite {count} friends to unlock it free.", { price, count: invites })}
        </p>
        <p className="av-wallet" data-short={short || undefined}>
          {tr("You have {xp} XP", { xp: walletXp })}
        </p>
        <div className="av-unlock-actions">
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={short || unlockTier === tier}
            onClick={() => unlockWithXp(tier)}
          >
            {unlockTier === tier && <span className="ui-spinner" aria-hidden="true" />}
            {unlockTier === tier
              ? tr('Unlocking…')
              : short
                ? tr("Need {v0} more XP", { v0: price - walletXp })
                : tr("👛 Unlock for {v0} XP", { v0: price })}
          </button>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={() => { closeAvatarPicker(); navigate('/social'); }}>
            {tr("Invite Friends")}
          </button>
        </div>
      </div>
    );
  };

  const avatarPickerModal = avatarPickerOpen ? createPortal(
    <div className="ui-theme av-backdrop" onClick={closeAvatarPicker}>
      <div
        ref={dialogRef}
        className="ui-card av-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="av-dialog-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="av-dialog-head">
          <h2 id="av-dialog-title" className="ui-card-title">{getPickerTitle()}</h2>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={closeAvatarPicker} disabled={avatarSaving}>
            {tr("Close")}
          </button>
        </div>

        <div className="av-dialog-body">
          {avatarError && <p className="ui-alert ui-alert-error av-dialog-alert" role="alert">{avatarError}</p>}

          {avatarPickerType === 'basic' && (
            <>
              <p className="ui-text-small">{tr("Choose any picture. Selection is applied immediately.")}</p>
              {renderImageGrid(avatarOptions.basicOptions, 'basic', user.activeAvatar)}
            </>
          )}

          {avatarPickerType === 'customPhoto' && (
            isTierUnlocked('customPhoto') ? (
              <label className="av-drop" data-busy={avatarSaving || undefined}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleCustomPhotoUpload}
                  disabled={avatarSaving}
                  className="av-drop-input"
                />
                <span className="av-drop-icon" aria-hidden="true">{avatarSaving ? '⏳' : '📸'}</span>
                <span className="av-drop-title">
                  {avatarSaving ? tr('Saving…') : tr('Choose an image from your device')}
                </span>
                <span className="ui-caption">{tr("Upload from your device. Image is applied immediately.")} {tr("Max size: 2MB")}</span>
              </label>
            ) : renderUnlock('customPhoto', 5)
          )}

          {avatarPickerType === '3d' && (
            isTierUnlocked('3d') ? (
              <>
                <p className="ui-text-small">{tr("Choose any 3D avatar. Selection is applied immediately.")}</p>
                {renderImageGrid(avatarOptions.model3dOptions, '3d', user.active3dModel)}
              </>
            ) : renderUnlock('3d', 45)
          )}
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  const kinds = [
    { key: 'basic', title: tr('Basic Avatar'), sub: tr('Pick a picture from the gallery'), icon: '🎨' },
    { key: 'customPhoto', title: tr('Custom Picture'), sub: tr('Upload your own photo'), icon: '📸' },
    { key: '3d', title: tr('3D Model'), sub: tr('A live, rotating 3D avatar'), icon: '🌌' },
  ];

  return (
    <section className="ui-card" aria-labelledby="av-title">
      <div className="ui-card-body">
        <div className="ui-card-header av-head">
          <div className="av-head-text">
            <h2 id="av-title" className="ui-card-title">{tr("Avatar Studio")}</h2>
            <p className="ui-text-small">{tr("Choose how you appear in games, chat and on your profile.")}</p>
          </div>
          <span className="ui-badge ui-badge-accent av-xp">{tr("{xp} XP in wallet", { xp: walletXp })}</span>
        </div>

        <div className="av-current">
          <div className="av-current-pic">
            <UserAvatar user={user} size={96} live />
          </div>
          <div className="av-current-text">
            <p className="ui-eyebrow">{tr("Current avatar")}</p>
            <p className="av-current-kind">{currentLabel}</p>
            <p className="ui-caption">{tr("Pick a style below to change it.")}</p>
          </div>
        </div>

        {avatarError && !avatarPickerOpen && (
          <p className="ui-alert ui-alert-error av-error" role="alert">{avatarError}</p>
        )}

        <ul className="av-kinds">
          {kinds.map((k) => {
            const unlocked = isTierUnlocked(k.key);
            const inUse = activeType === k.key;
            return (
              <li key={k.key}>
                <button
                  type="button"
                  className="av-kind"
                  data-active={inUse || undefined}
                  aria-haspopup="dialog"
                  onClick={(e) => openAvatarPicker(k.key, e.currentTarget)}
                >
                  <span className="av-kind-icon" aria-hidden="true">{k.icon}</span>
                  <span className="av-kind-text">
                    <span className="av-kind-title">{k.title}</span>
                    <span className="av-kind-sub">{k.sub}</span>
                  </span>
                  <span className={`ui-badge ${inUse ? 'ui-badge-accent' : unlocked ? 'ui-badge-success' : 'ui-badge-warning'} av-kind-badge`}>
                    {inUse ? tr('In use') : unlocked ? tr('Ready') : tr('Locked')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {avatarPickerModal}
    </section>
  );
}
