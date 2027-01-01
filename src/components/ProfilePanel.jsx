// src/components/ProfilePanel.jsx
// Your Profile — rendered inline inside the Settings page (no longer a sidebar popup).
// Reuses the auth context (user + refreshUser) and the same API endpoints the sidebar used.
//
// Modern theme: shared .ui-* components (css/ui.css) plus css/profile-panel.css.
// Layout: an identity card (avatar, name, badges) and then grouped rows — each
// row shows a label and value, and its Edit button swaps the value for an
// inline form (Enter saves, Escape cancels). Errors show under the row, not in
// alert() pop-ups.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { validateDisplayName } from '../utils/usernameRules';
import { useAuth } from '../contexts/AuthContext';
import CoachPromptCard from './CoachPromptCard';
import FideTitleCard from './FideTitleCard';
import UserAvatar from './UserAvatar';
import useCoachRole from '../hooks/useCoachRole';
import { t as tr } from '../i18n/LanguageContext';
import '../css/profile-panel.css';

// ── Country helpers (image flags render on Windows; Unicode flags don't) ──────
function getCountryCode(country) {
  if (!country) return '';
  const trimmed = country.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase();
  const nameToCode = {
    'Afghanistan':'AF','Albania':'AL','Algeria':'DZ','Angola':'AO','Argentina':'AR',
    'Armenia':'AM','Australia':'AU','Austria':'AT','Azerbaijan':'AZ','Bahrain':'BH',
    'Bangladesh':'BD','Belarus':'BY','Belgium':'BE','Bolivia':'BO','Brazil':'BR',
    'Bulgaria':'BG','Cambodia':'KH','Canada':'CA','Chile':'CL','China':'CN',
    'Colombia':'CO','Croatia':'HR','Cuba':'CU','Czechia':'CZ','Czech Republic':'CZ',
    'Denmark':'DK','Ecuador':'EC','Egypt':'EG','Ethiopia':'ET','Finland':'FI',
    'France':'FR','Georgia':'GE','Germany':'DE','Ghana':'GH','Greece':'GR',
    'Hungary':'HU','Iceland':'IS','India':'IN','Indonesia':'ID','Iran':'IR',
    'Iraq':'IQ','Ireland':'IE','Israel':'IL','Italy':'IT','Jamaica':'JM',
    'Japan':'JP','Jordan':'JO','Kazakhstan':'KZ','Kenya':'KE','Kuwait':'KW',
    'Kyrgyzstan':'KG','Latvia':'LV','Lebanon':'LB','Lithuania':'LT','Malaysia':'MY',
    'Mexico':'MX','Moldova':'MD','Mongolia':'MN','Morocco':'MA','Myanmar':'MM',
    'Nepal':'NP','Netherlands':'NL','New Zealand':'NZ','Nigeria':'NG','Norway':'NO',
    'Pakistan':'PK','Paraguay':'PY','Peru':'PE','Philippines':'PH','Poland':'PL',
    'Portugal':'PT','Qatar':'QA','Romania':'RO','Russia':'RU','Saudi Arabia':'SA',
    'Senegal':'SN','Serbia':'RS','Singapore':'SG','Slovakia':'SK','Slovenia':'SI',
    'South Africa':'ZA','South Korea':'KR','Spain':'ES','Sri Lanka':'LK','Sweden':'SE',
    'Switzerland':'CH','Syria':'SY','Taiwan':'TW','Tajikistan':'TJ','Tanzania':'TZ',
    'Thailand':'TH','Tunisia':'TN','Turkey':'TR','Turkmenistan':'TM','Uganda':'UG',
    'Ukraine':'UA','United Arab Emirates':'AE','United Kingdom':'GB','United States':'US',
    'Uruguay':'UY','Uzbekistan':'UZ','Venezuela':'VE','Vietnam':'VN','Yemen':'YE','Zimbabwe':'ZW',
  };
  return nameToCode[trimmed]
    || nameToCode[trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()]
    || (() => {
         const lower = trimmed.toLowerCase();
         const key = Object.keys(nameToCode).find(k => k.toLowerCase() === lower);
         return key ? nameToCode[key] : '';
       })();
}

function CountryFlag({ country, height = 14 }) {
  const code = getCountryCode(country);
  if (!code) return null;
  return (
    <img
      src={`https://flagcdn.com/${code.toLowerCase()}.svg`}
      alt=""
      height={height}
      className="pp-flag"
      onError={(e) => { e.currentTarget.style.display = 'none'; }}
    />
  );
}

function getCountryFlag(country) {
  const code = getCountryCode(country);
  if (!code) return '';
  return [...code].map(c => String.fromCodePoint(c.charCodeAt(0) + 127397)).join('');
}

const COUNTRY_LIST = [
  'Afghanistan','Albania','Algeria','Angola','Argentina','Armenia','Australia','Austria',
  'Azerbaijan','Bahrain','Bangladesh','Belarus','Belgium','Bolivia','Brazil','Bulgaria',
  'Cambodia','Canada','Chile','China','Colombia','Croatia','Cuba','Czechia','Denmark',
  'Ecuador','Egypt','Ethiopia','Finland','France','Georgia','Germany','Ghana','Greece',
  'Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Israel','Italy',
  'Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kuwait','Kyrgyzstan','Latvia','Lebanon',
  'Lithuania','Malaysia','Mexico','Moldova','Mongolia','Morocco','Myanmar','Nepal',
  'Netherlands','New Zealand','Nigeria','Norway','Pakistan','Paraguay','Peru','Philippines',
  'Poland','Portugal','Qatar','Romania','Russia','Saudi Arabia','Senegal','Serbia',
  'Singapore','Slovakia','Slovenia','South Africa','South Korea','Spain','Sri Lanka',
  'Sweden','Switzerland','Syria','Taiwan','Tajikistan','Tanzania','Thailand','Tunisia',
  'Turkey','Turkmenistan','Uganda','Ukraine','United Arab Emirates','United Kingdom',
  'United States','Uruguay','Uzbekistan','Venezuela','Vietnam','Yemen','Zimbabwe',
];

// ── Building blocks ──────────────────────────────────────────────────────────

// One labelled row. `action` (the Edit button) sits on the right; `msg` is the
// row's latest success/error, shown under the value.
function Row({ icon, label, children, action, msg, hint }) {
  return (
    <li className="pp-row">
      <div className="pp-row-main">
        <span className="pp-row-label">
          <span className="pp-row-icon" aria-hidden="true">{icon}</span>
          {label}
        </span>
        <div className="pp-row-value">{children}</div>
        {hint && <p className="ui-caption pp-row-hint">{hint}</p>}
        {msg && (
          <p
            className={`ui-alert ${msg.type === 'ok' ? 'ui-alert-success' : 'ui-alert-error'} pp-msg`}
            role={msg.type === 'ok' ? 'status' : 'alert'}
          >
            {msg.text}
          </p>
        )}
      </div>
      {action && <div className="pp-row-action">{action}</div>}
    </li>
  );
}

function EditButton({ onClick, label }) {
  return (
    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={onClick} aria-label={label}>
      {tr('Edit')}
    </button>
  );
}

// Inline editor: Enter (submit) saves, Escape cancels.
function InlineForm({ onSave, onCancel, saving, saveLabel, children, extra }) {
  return (
    <form
      className="pp-edit"
      onSubmit={(e) => { e.preventDefault(); onSave(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !saving) { e.stopPropagation(); onCancel(); } }}
    >
      {children}
      <div className="pp-edit-actions">
        {extra}
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onCancel} disabled={saving}>
          {tr('Cancel')}
        </button>
        <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm" disabled={saving}>
          {saving && <span className="ui-spinner" aria-hidden="true" />}
          {saving ? tr('Saving…') : (saveLabel || tr('Save'))}
        </button>
      </div>
    </form>
  );
}

function Group({ title, children }) {
  return (
    <div className="pp-group">
      <h3 className="pp-group-title">{title}</h3>
      <ul className="pp-rows">{children}</ul>
    </div>
  );
}

export default function ProfilePanel() {
  const { user, refreshUser, applyUserPatch } = useAuth();
  // Not user.isCoach alone: that flag misses academy owners (see useCoachRole).
  const { isCoach } = useCoachRole();

  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  const [isEditingLichess, setIsEditingLichess] = useState(false);
  const [editLichessValue, setEditLichessValue] = useState('');
  const [isSavingLichess, setIsSavingLichess] = useState(false);
  const [isEditingChessCom, setIsEditingChessCom] = useState(false);
  const [editChessComValue, setEditChessComValue] = useState('');
  const [isSavingChessCom, setIsSavingChessCom] = useState(false);
  const [isEditingCountry, setIsEditingCountry] = useState(false);
  const [editCountryValue, setEditCountryValue] = useState('');
  const [isSavingCountry, setIsSavingCountry] = useState(false);
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [editBioValue, setEditBioValue] = useState('');
  const [isSavingBio, setIsSavingBio] = useState(false);
  const [isEditingPassword, setIsEditingPassword] = useState(false);
  const [editCurrentPw, setEditCurrentPw] = useState('');
  const [editNewPw, setEditNewPw] = useState('');
  const [editConfirmPw, setEditConfirmPw] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  // Each row's latest message: { [field]: { type: 'ok'|'err', text } }
  const [msgs, setMsgs] = useState({});
  const msgFor = (field) => msgs[field] || null;
  const setMsg = ({ field, type, text }) => setMsgs((m) => ({ ...m, [field]: { type, text } }));
  const fail = (field, text) => setMsg({ field, type: 'err', text });
  const clearMsg = (field) => setMsgs((m) => { if (!m[field]) return m; const next = { ...m }; delete next[field]; return next; });

  if (!user) {
    return (
      <div className="ui-card">
        <div className="ui-empty">
          <span className="ui-spinner" aria-hidden="true" />
          <p className="ui-text-small">{tr("Loading your profile…")}</p>
        </div>
      </div>
    );
  }

  if (user.role === 'guest') {
    return (
      <section className="ui-card">
        <div className="ui-empty">
          <span className="ui-empty-icon" aria-hidden="true">🔒</span>
          <h2 className="ui-empty-title">{tr("Guest Account")}</h2>
          <p className="ui-text-small pp-guest-text">
            {tr("Profile settings are not available for guest users. Create a free account to personalise your profile, save progress, and access all features.")}
          </p>
          <Link to="/signup-request" className="ui-btn ui-btn-primary">{tr("Create a free account")}</Link>
        </div>
      </section>
    );
  }

  // ── Handlers (same endpoints as the old sidebar modal) ─────────────────────
  const handleStartEdit = () => { setEditNameValue(user.displayName || user.username); clearMsg('name'); setIsEditingName(true); };
  const handleSaveName = async () => {
    if (!editNameValue.trim()) return;
    // Name rules (start with a letter/number; letters, numbers, spaces, - _ . only;
    // no emoji) — say WHY before sending, and show the server's reason if refused.
    const nameErr = validateDisplayName(editNameValue);
    if (nameErr) { fail('name', tr(nameErr)); return; }
    setIsSavingName(true); clearMsg('name');
    try { await api.put('/api/auth/profile', { displayName: editNameValue.trim() }); await refreshUser(); setIsEditingName(false); }
    catch (e) { fail('name', e.response?.data?.message ? tr(e.response.data.message) : tr('Failed to update name')); }
    finally { setIsSavingName(false); }
  };

  const handleStartEditLichess = () => { setEditLichessValue(user.lichessUsername || ''); clearMsg('lichess'); setIsEditingLichess(true); };
  const handleSaveLichess = async () => {
    setIsSavingLichess(true); clearMsg('lichess');
    try {
      // Apply the value the SERVER stored (normalised/trimmed), not the raw
      // input, so the panel shows the new name immediately instead of waiting
      // on the refetch — the reason a saved name used to appear only on reload.
      const res = await api.put('/api/auth/profile', { lichessUsername: editLichessValue });
      applyUserPatch({ lichessUsername: res?.data?.user?.lichessUsername ?? editLichessValue.trim().toLowerCase() });
      setIsEditingLichess(false);
      await refreshUser();
    }
    catch (e) { fail('lichess', e.response?.data?.message || tr('Failed to update Lichess username')); }
    finally { setIsSavingLichess(false); }
  };

  const handleStartEditChessCom = () => { setEditChessComValue(user.chessComUsername || ''); clearMsg('chesscom'); setIsEditingChessCom(true); };
  const handleSaveChessCom = async () => {
    setIsSavingChessCom(true); clearMsg('chesscom');
    try {
      const res = await api.put('/api/auth/profile', { chessComUsername: editChessComValue });
      applyUserPatch({ chessComUsername: res?.data?.user?.chessComUsername ?? editChessComValue.trim().toLowerCase() });
      setIsEditingChessCom(false);
      await refreshUser();
    }
    catch (e) { fail('chesscom', e.response?.data?.message || tr('Failed to update Chess.com username')); }
    finally { setIsSavingChessCom(false); }
  };

  const handleStartEditCountry = () => { setEditCountryValue(user.country || ''); clearMsg('country'); setIsEditingCountry(true); };
  const handleSaveCountry = async () => {
    if (!editCountryValue.trim()) return;
    setIsSavingCountry(true); clearMsg('country');
    try {
      await api.patch('/api/user/update-country', { country: editCountryValue.trim() });
      await refreshUser(); setIsEditingCountry(false); setMsg({ field: 'country', type: 'ok', text: tr('Country updated!') });
    } catch (e) { fail('country', e.response?.data?.message || tr('Failed to update country')); }
    finally { setIsSavingCountry(false); }
  };

  const handleStartEditBio = () => { setEditBioValue(user.biography || ''); clearMsg('bio'); setIsEditingBio(true); };
  const handleSaveBio = async () => {
    setIsSavingBio(true); clearMsg('bio');
    try { await api.put('/api/auth/profile', { biography: editBioValue }); await refreshUser(); setIsEditingBio(false); }
    catch (e) { fail('bio', e.response?.data?.message || tr('Failed to update biography')); }
    finally { setIsSavingBio(false); }
  };

  const handleStartEditPassword = () => {
    setEditCurrentPw(''); setEditNewPw(''); setEditConfirmPw(''); clearMsg('password'); setIsEditingPassword(true);
  };
  const handleSavePassword = async () => {
    clearMsg('password');
    if (!editCurrentPw || !editNewPw || !editConfirmPw) return fail('password', tr('Fill all fields.'));
    if (editNewPw.length < 6) return fail('password', tr('New password must be at least 6 characters.'));
    if (editNewPw !== editConfirmPw) return fail('password', tr('New passwords do not match.'));
    setIsSavingPassword(true);
    try {
      await api.patch('/api/user/change-password', { currentPassword: editCurrentPw, newPassword: editNewPw });
      setMsg({ field: 'password', type: 'ok', text: tr('Password changed!') });
      setEditCurrentPw(''); setEditNewPw(''); setEditConfirmPw(''); setIsEditingPassword(false);
    } catch (e) { fail('password', e.response?.data?.message || tr('Failed to change password')); }
    finally { setIsSavingPassword(false); }
  };

  const notLinked = <span className="pp-empty">{tr('Not linked')}</span>;
  const pwFields = [
    { id: 'pp-pw-current', label: tr('Current password'), val: editCurrentPw, set: setEditCurrentPw, ac: 'current-password' },
    { id: 'pp-pw-new', label: tr('New password'), val: editNewPw, set: setEditNewPw, ac: 'new-password' },
    { id: 'pp-pw-confirm', label: tr('Confirm new password'), val: editConfirmPw, set: setEditConfirmPw, ac: 'new-password' },
  ];

  return (
    <div className="pp-stack">
      {/* ── Identity ── */}
      <section className="ui-card pp-identity" aria-labelledby="pp-name">
        <div className="pp-identity-body">
          <div className="pp-avatar">
            <UserAvatar user={user} size={72} live />
          </div>
          <div className="pp-identity-text">
            <h2 id="pp-name" className="pp-name">{user.displayName || user.username}</h2>
            <p className="pp-handle">@{user.username}</p>
            <div className="pp-badges">
              {user.role === 'elite' && <span className="ui-badge ui-badge-warning">{tr("💎 Elite")}</span>}
              <span className={`ui-badge ${isCoach ? 'ui-badge-accent' : 'ui-badge-success'}`}>
                {isCoach ? tr('🎓 Coach') : tr('♟ Player')}
              </span>
              {user.country && (
                <span className="ui-badge">
                  <CountryFlag country={user.country} height={11} />
                  {user.country}
                </span>
              )}
            </div>
          </div>
          <Link to="/settings?tab=avatar" className="ui-btn ui-btn-secondary ui-btn-sm pp-avatar-link">
            {tr('Change avatar')}
          </Link>
        </div>
      </section>

      {/* ── Details ── */}
      <section className="ui-card" aria-labelledby="pp-details-title">
        <div className="ui-card-body">
          <div className="ui-card-header">
            <h2 id="pp-details-title" className="ui-card-title">{tr("Profile details")}</h2>
            <p className="ui-text-small">
              {tr("Manage your account details. Changes are saved to your account and apply everywhere.")}
            </p>
          </div>

          <Group title={tr('Account')}>
            <Row
              icon="👤" label={tr('Display name')} msg={msgFor('name')}
              action={!isEditingName && <EditButton onClick={handleStartEdit} label={tr("Edit Display Name")} />}
            >
              {isEditingName ? (
                <InlineForm onSave={handleSaveName} onCancel={() => setIsEditingName(false)} saving={isSavingName}>
                  <input
                    type="text" className="ui-input" value={editNameValue} autoFocus
                    aria-label={tr('Display name')}
                    onChange={(e) => setEditNameValue(e.target.value)}
                  />
                </InlineForm>
              ) : (
                <span className="pp-value">{user.displayName}</span>
              )}
            </Row>

            {/* Login username (read-only): the name they sign in with. It cannot be changed. */}
            <Row icon="🔑" label={tr('Login username')} hint={tr("This is the name you sign in with. It can't be changed.")}>
              <span className="pp-value pp-mono">{user.username}</span>
            </Row>

            <Row icon="📧" label={tr('Email')}>
              <span className="pp-value pp-break">{user.email || <span className="pp-empty">{tr('Not set')}</span>}</span>
            </Row>

            <Row
              icon="🔒" label={tr('Password')} msg={msgFor('password')}
              action={!isEditingPassword && <EditButton onClick={handleStartEditPassword} label={tr("Change Password")} />}
            >
              {isEditingPassword ? (
                <InlineForm
                  onSave={handleSavePassword} onCancel={() => { setIsEditingPassword(false); clearMsg('password'); }}
                  saving={isSavingPassword} saveLabel={tr('Change password')}
                >
                  <div className="pp-pw-grid">
                    {pwFields.map(({ id, label, val, set, ac }, i) => (
                      <div className="ui-field" key={id}>
                        <label className="ui-label" htmlFor={id}>{label}</label>
                        <input
                          id={id} type="password" className="ui-input" value={val} autoComplete={ac}
                          autoFocus={i === 0} onChange={(e) => set(e.target.value)}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="ui-caption">{tr("At least 6 characters.")}</p>
                </InlineForm>
              ) : (
                <span className="pp-value pp-dots" aria-label={tr('Password hidden')}>••••••••</span>
              )}
            </Row>
          </Group>

          <Group title={tr('Chess accounts')}>
            <Row
              icon="♞" label={tr('Lichess username')} msg={msgFor('lichess')}
              action={!isEditingLichess && <EditButton onClick={handleStartEditLichess} label={tr("Edit Lichess Username")} />}
            >
              {isEditingLichess ? (
                <InlineForm onSave={handleSaveLichess} onCancel={() => setIsEditingLichess(false)} saving={isSavingLichess}>
                  <input
                    type="text" className="ui-input" value={editLichessValue} autoFocus
                    aria-label={tr('Lichess username')} placeholder={tr("e.g. my_lichess_id")}
                    onChange={(e) => setEditLichessValue(e.target.value)}
                  />
                </InlineForm>
              ) : (
                <span className="pp-value">{user.lichessUsername || notLinked}</span>
              )}
            </Row>

            <Row
              icon="♟" label={tr('Chess.com username')} msg={msgFor('chesscom')}
              action={!isEditingChessCom && <EditButton onClick={handleStartEditChessCom} label={tr("Edit Chess.com Username")} />}
            >
              {isEditingChessCom ? (
                <InlineForm onSave={handleSaveChessCom} onCancel={() => setIsEditingChessCom(false)} saving={isSavingChessCom}>
                  <input
                    type="text" className="ui-input" value={editChessComValue} autoFocus
                    aria-label={tr('Chess.com username')} placeholder={tr("e.g. my_chesscom_id")}
                    onChange={(e) => setEditChessComValue(e.target.value)}
                  />
                </InlineForm>
              ) : (
                <span className="pp-value">{user.chessComUsername || notLinked}</span>
              )}
            </Row>
          </Group>

          <Group title={tr('About you')}>
            <Row
              icon="🌍" label={tr('Country')} msg={msgFor('country')}
              action={!isEditingCountry && <EditButton onClick={handleStartEditCountry} label={tr("Edit Country")} />}
            >
              {isEditingCountry ? (
                <InlineForm onSave={handleSaveCountry} onCancel={() => { setIsEditingCountry(false); clearMsg('country'); }} saving={isSavingCountry}>
                  <select
                    className="ui-select" value={editCountryValue} autoFocus aria-label={tr('Country')}
                    onChange={(e) => setEditCountryValue(e.target.value)}
                  >
                    <option value="">{tr("— Select country —")}</option>
                    {COUNTRY_LIST.map(c => <option key={c} value={c}>{getCountryFlag(c) ? `${getCountryFlag(c)} ${c}` : c}</option>)}
                  </select>
                </InlineForm>
              ) : user.country ? (
                <span className="pp-value pp-country">
                  <CountryFlag country={user.country} height={16} />
                  {user.country}
                </span>
              ) : (
                <span className="pp-value"><span className="pp-empty">{tr('Not set')}</span></span>
              )}
            </Row>

            <Row
              icon="📝" label={tr('Bio')} msg={msgFor('bio')}
              action={!isEditingBio && <EditButton onClick={handleStartEditBio} label={tr("Edit Biography")} />}
            >
              {isEditingBio ? (
                <InlineForm
                  onSave={handleSaveBio} onCancel={() => setIsEditingBio(false)} saving={isSavingBio}
                  extra={<span className="ui-caption pp-count" aria-live="polite">{editBioValue.length}/150</span>}
                >
                  <textarea
                    className="ui-textarea pp-bio-input" value={editBioValue} rows={4} maxLength={150} autoFocus
                    aria-label={tr('Bio')}
                    placeholder={tr("Share a little about yourself — your favourite opening, goals, or anything you'd like others to know.")}
                    onChange={(e) => setEditBioValue(e.target.value.slice(0, 150))}
                  />
                </InlineForm>
              ) : user.biography ? (
                <p className="pp-bio">{user.biography}</p>
              ) : (
                <p className="pp-bio pp-empty">{tr('Not set — tell others about yourself!')}</p>
              )}
            </Row>
          </Group>
        </div>
      </section>

      {/* FIDE title claim — sits directly above the coach card */}
      <FideTitleCard />

      {/* "Are you a chess coach?" prompt — at the very bottom of the Profile tab */}
      <CoachPromptCard />
    </div>
  );
}
