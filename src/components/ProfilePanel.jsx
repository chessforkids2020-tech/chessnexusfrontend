// src/components/ProfilePanel.jsx
// Your Profile — rendered inline inside the Settings page (no longer a sidebar popup).
// Reuses the auth context (user + refreshUser) and the same API endpoints the sidebar used.
import React, { useState } from 'react';
import api from '../api';
import { validateDisplayName } from '../utils/usernameRules';
import { useAuth } from '../contexts/AuthContext';
import CoachPromptCard from './CoachPromptCard';
import FideTitleCard from './FideTitleCard';
import { t as tr } from '../i18n/LanguageContext';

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

function CountryFlag({ country, height = 14, style }) {
  const code = getCountryCode(country);
  if (!code) return null;
  return (
    <img
      src={`https://flagcdn.com/${code.toLowerCase()}.svg`}
      alt={code}
      height={height}
      style={{ display: 'inline-block', verticalAlign: 'middle', borderRadius: '2px', boxShadow: '0 0 1px var(--color-black-a35)', ...style }}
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

const styles = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '16px',
  },
  infoCard: {
    background: 'var(--color-white-a04)',
    borderRadius: 'var(--radius-xl)',
    border: '1px solid var(--color-white-a07)',
    textAlign: 'left',
    padding: '18px 20px',
    color: 'var(--color-text)',
    position: 'relative',
    overflow: 'hidden',
  },
  infoCardH4: {
    margin: 0,
    color: 'var(--color-accent)',
    fontWeight: 600,
    fontFamily: "'Poppins', sans-serif",
    marginBottom: '10px',
    fontSize: '15px',
    display: 'flex',
    alignItems: 'center',
  },
  infoCardP: {
    margin: 0,
    color: 'var(--color-text)',
    fontWeight: 700,
    fontFamily: "'Poppins', sans-serif",
    fontSize: '18px',
  },
  editIcon: {
    marginLeft: '10px', background: 'none', border: 'none', cursor: 'pointer',
    fontSize: '14px', color: 'var(--color-accent)', transition: 'all 0.3s ease',
  },
  input: {
    padding: '8px 12px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-accent-a30)',
    width: '100%', fontFamily: "'Poppins', sans-serif", background: 'var(--color-black-a35)',
    color: 'var(--color-text)', boxSizing: 'border-box',
  },
  saveBtn: {
    cursor: 'pointer', background: 'linear-gradient(135deg, var(--color-accent-2) 0%, var(--color-accent) 100%)',
    color: 'white', border: 'none', borderRadius: 'var(--radius-lg)', padding: '8px 12px', fontWeight: 600,
  },
  cancelBtn: {
    cursor: 'pointer', background: 'var(--color-danger-a12)', color: 'var(--color-danger)',
    border: '1px solid var(--color-danger-a30)', borderRadius: 'var(--radius-lg)', padding: '8px 12px', fontWeight: 600,
  },
};

export default function ProfilePanel() {
  const { user, refreshUser, applyUserPatch } = useAuth();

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
  const [editCountryMsg, setEditCountryMsg] = useState(null);
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [editBioValue, setEditBioValue] = useState('');
  const [isSavingBio, setIsSavingBio] = useState(false);
  const [isEditingPassword, setIsEditingPassword] = useState(false);
  const [editCurrentPw, setEditCurrentPw] = useState('');
  const [editNewPw, setEditNewPw] = useState('');
  const [editConfirmPw, setEditConfirmPw] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [editPasswordMsg, setEditPasswordMsg] = useState(null);

  if (!user) {
    return <p style={{ color: 'var(--color-text-faint)', fontSize: 14 }}>{tr("Loading your profile…")}</p>;
  }

  if (user.role === 'guest') {
    return (
      <div style={{
        textAlign: 'center', padding: '40px 24px',
        background: 'rgba(168,85,247,0.07)', border: '1px solid rgba(168,85,247,0.25)',
        borderRadius: 'var(--radius-xl)',
      }}>
        <div style={{ fontSize: 40, marginBottom: 14 }}>🔒</div>
        <div style={{ color: 'var(--color-accent-2)', fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{tr("Guest Account")}</div>
        <div style={{ color: 'var(--color-text-muted)', fontSize: 13, lineHeight: 1.6 }}>
          {tr("Profile settings are not available for guest users.")}<br />
          <strong style={{ color: 'var(--color-accent-2)' }}>{tr("Create a free account")}</strong> {tr("to personalise your profile, save progress, and access all features.")}
        </div>
      </div>
    );
  }

  // ── Handlers (same endpoints as the old sidebar modal) ─────────────────────
  const handleStartEdit = () => { setEditNameValue(user.displayName || user.username); setIsEditingName(true); };
  const handleSaveName = async () => {
    if (!editNameValue.trim()) return;
    // Name rules (start with a letter/number; letters, numbers, spaces, - _ . only;
    // no emoji) — say WHY before sending, and show the server's reason if refused.
    const nameErr = validateDisplayName(editNameValue);
    if (nameErr) { alert(tr(nameErr)); return; }
    setIsSavingName(true);
    try { await api.put('/api/auth/profile', { displayName: editNameValue.trim() }); await refreshUser(); setIsEditingName(false); }
    catch (e) { alert(e.response?.data?.message ? tr(e.response.data.message) : tr('Failed to update name')); }
    finally { setIsSavingName(false); }
  };

  const handleStartEditLichess = () => { setEditLichessValue(user.lichessUsername || ''); setIsEditingLichess(true); };
  const handleSaveLichess = async () => {
    setIsSavingLichess(true);
    try {
      // Apply the value the SERVER stored (normalised/trimmed), not the raw
      // input, so the panel shows the new name immediately instead of waiting
      // on the refetch — the reason a saved name used to appear only on reload.
      const res = await api.put('/api/auth/profile', { lichessUsername: editLichessValue });
      applyUserPatch({ lichessUsername: res?.data?.user?.lichessUsername ?? editLichessValue.trim().toLowerCase() });
      setIsEditingLichess(false);
      await refreshUser();
    }
    catch (e) { alert(e.response?.data?.message || tr('Failed to update Lichess username')); }
    finally { setIsSavingLichess(false); }
  };

  const handleStartEditChessCom = () => { setEditChessComValue(user.chessComUsername || ''); setIsEditingChessCom(true); };
  const handleSaveChessCom = async () => {
    setIsSavingChessCom(true);
    try {
      const res = await api.put('/api/auth/profile', { chessComUsername: editChessComValue });
      applyUserPatch({ chessComUsername: res?.data?.user?.chessComUsername ?? editChessComValue.trim().toLowerCase() });
      setIsEditingChessCom(false);
      await refreshUser();
    }
    catch (e) { alert(e.response?.data?.message || tr('Failed to update Chess.com username')); }
    finally { setIsSavingChessCom(false); }
  };

  const handleStartEditCountry = () => { setEditCountryValue(user.country || ''); setEditCountryMsg(null); setIsEditingCountry(true); };
  const handleSaveCountry = async () => {
    if (!editCountryValue.trim()) return;
    setIsSavingCountry(true); setEditCountryMsg(null);
    try {
      await api.patch('/api/user/update-country', { country: editCountryValue.trim() });
      await refreshUser(); setIsEditingCountry(false); setEditCountryMsg({ type: 'ok', text: tr('Country updated!') });
    } catch (e) { setEditCountryMsg({ type: 'err', text: e.response?.data?.message || tr('Failed to update country') }); }
    finally { setIsSavingCountry(false); }
  };

  const handleStartEditBio = () => { setEditBioValue(user.biography || ''); setIsEditingBio(true); };
  const handleSaveBio = async () => {
    setIsSavingBio(true);
    try { await api.put('/api/auth/profile', { biography: editBioValue }); await refreshUser(); setIsEditingBio(false); }
    catch (e) { alert(e.response?.data?.message || tr('Failed to update biography')); }
    finally { setIsSavingBio(false); }
  };

  const handleSavePassword = async () => {
    setEditPasswordMsg(null);
    if (!editCurrentPw || !editNewPw || !editConfirmPw) return setEditPasswordMsg({ type: 'err', text: tr('Fill all fields.') });
    if (editNewPw.length < 6) return setEditPasswordMsg({ type: 'err', text: tr('New password must be at least 6 characters.') });
    if (editNewPw !== editConfirmPw) return setEditPasswordMsg({ type: 'err', text: tr('New passwords do not match.') });
    setIsSavingPassword(true);
    try {
      await api.patch('/api/user/change-password', { currentPassword: editCurrentPw, newPassword: editNewPw });
      setEditPasswordMsg({ type: 'ok', text: tr('Password changed!') });
      setEditCurrentPw(''); setEditNewPw(''); setEditConfirmPw(''); setIsEditingPassword(false);
    } catch (e) { setEditPasswordMsg({ type: 'err', text: e.response?.data?.message || tr('Failed to change password') }); }
    finally { setIsSavingPassword(false); }
  };

  return (
    <>
    <section style={{
      background: 'var(--color-white-a04)',
      border: '1px solid var(--color-white-a07)',
      borderRadius: 'var(--radius-xl)',
      padding: '28px 24px',
    }}>
      <h2 style={{ fontSize: 18, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>{tr("👤 Your Profile")}</h2>
      <p style={{ color: 'var(--color-text-faint)', fontSize: 13, marginBottom: 24 }}>
        {tr("Manage your account details. Changes are saved to your account and apply everywhere.")}
      </p>

      <div style={styles.grid}>
        {/* Display Name */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>
            {tr("👤 Display Name")}
            {!isEditingName && <button onClick={handleStartEdit} style={styles.editIcon} title={tr("Edit Display Name")}>✏️</button>}
          </h4>
          {isEditingName ? (
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input type="text" value={editNameValue} onChange={(e) => setEditNameValue(e.target.value)} style={styles.input} autoFocus />
              <button onClick={handleSaveName} disabled={isSavingName} style={styles.saveBtn} title={tr("Save")}>✓</button>
              <button onClick={() => setIsEditingName(false)} style={styles.cancelBtn} title={tr("Cancel")}>✕</button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <p style={{ ...styles.infoCardP, margin: 0 }}>{user.displayName}</p>
              {user.role === 'elite' && (
                <span style={{
                  background: 'linear-gradient(135deg, var(--color-warning-a20), var(--color-warning-a12))',
                  border: '1px solid rgba(251,191,36,0.55)', color: 'var(--color-warning)',
                  fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-md)',
                  whiteSpace: 'nowrap', textShadow: '0 0 8px var(--color-warning-a30)',
                }}>{tr("💎 Elite")}</span>
              )}
              <span style={{
                background: user.isCoach ? 'var(--color-accent-a20)' : 'var(--color-success-a12)',
                border: `1px solid ${user.isCoach ? 'var(--color-accent-a40)' : 'var(--color-success-a30)'}`,
                color: user.isCoach ? 'var(--color-accent)' : 'var(--color-success)',
                fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--radius-md)', whiteSpace: 'nowrap',
              }}>{user.isCoach ? tr('🎓 Coach') : tr('♟ Player')}</span>
            </div>
          )}
        </div>

        {/* Login username (read-only): the name they sign in with. It cannot be changed. */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>{tr("🔑 Login Username")}</h4>
          <p style={{ ...styles.infoCardP, fontFamily: 'monospace' }}>{user.username}</p>
          <p style={{ color: 'var(--color-text-faint)', fontSize: 11.5, margin: '4px 0 0' }}>{tr("This is the name you sign in with. It can't be changed.")}</p>
        </div>

        {/* Email (read-only) */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>{tr("📧 Email")}</h4>
          <p style={styles.infoCardP}>{user.email || 'N/A'}</p>
        </div>

        {/* Lichess */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>
            {tr("♟️ Lichess Username")}
            {!isEditingLichess && <button onClick={handleStartEditLichess} style={styles.editIcon} title={tr("Edit Lichess Username")}>✏️</button>}
          </h4>
          {isEditingLichess ? (
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input type="text" value={editLichessValue} onChange={(e) => setEditLichessValue(e.target.value)} placeholder={tr("e.g. my_lichess_id")} style={styles.input} autoFocus />
              <button onClick={handleSaveLichess} disabled={isSavingLichess} style={styles.saveBtn} title={tr("Save")}>✓</button>
              <button onClick={() => setIsEditingLichess(false)} style={styles.cancelBtn} title={tr("Cancel")}>✕</button>
            </div>
          ) : (
            <p style={styles.infoCardP}>{user.lichessUsername || 'Not linked'}</p>
          )}
        </div>

        {/* Chess.com */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>
            {tr("♟️ Chess.com Username")}
            {!isEditingChessCom && <button onClick={handleStartEditChessCom} style={styles.editIcon} title={tr("Edit Chess.com Username")}>✏️</button>}
          </h4>
          {isEditingChessCom ? (
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <input type="text" value={editChessComValue} onChange={(e) => setEditChessComValue(e.target.value)} placeholder={tr("e.g. my_chesscom_id")} style={styles.input} autoFocus />
              <button onClick={handleSaveChessCom} disabled={isSavingChessCom} style={styles.saveBtn} title={tr("Save")}>✓</button>
              <button onClick={() => setIsEditingChessCom(false)} style={styles.cancelBtn} title={tr("Cancel")}>✕</button>
            </div>
          ) : (
            <p style={styles.infoCardP}>{user.chessComUsername || 'Not linked'}</p>
          )}
        </div>

        {/* Password */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>
            {tr("🔒 Password")}
            {!isEditingPassword && (
              <button
                onClick={() => { setIsEditingPassword(true); setEditPasswordMsg(null); setEditCurrentPw(''); setEditNewPw(''); setEditConfirmPw(''); }}
                style={styles.editIcon} title={tr("Change Password")}
              >✏️</button>
            )}
          </h4>
          {isEditingPassword ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                { label: tr('Current password'), val: editCurrentPw, set: setEditCurrentPw },
                { label: tr('New password'), val: editNewPw, set: setEditNewPw },
                { label: tr('Confirm new password'), val: editConfirmPw, set: setEditConfirmPw },
              ].map(({ label, val, set }) => (
                <div key={label}>
                  <div style={{ color: 'var(--color-text-muted)', fontSize: '11px', marginBottom: '3px' }}>{label}</div>
                  <input type="password" value={val} onChange={(e) => set(e.target.value)} autoComplete="off" style={styles.input} />
                </div>
              ))}
              <div style={{ display: 'flex', gap: '5px' }}>
                <button onClick={handleSavePassword} disabled={isSavingPassword} style={{ ...styles.saveBtn, background: 'linear-gradient(135deg, var(--color-accent-2), var(--color-accent-2))', flex: 1 }}>
                  {isSavingPassword ? '...' : tr('Change')}
                </button>
                <button onClick={() => { setIsEditingPassword(false); setEditPasswordMsg(null); }} style={styles.cancelBtn}>✕</button>
              </div>
              {editPasswordMsg && (
                <p style={{ margin: 0, fontSize: '12px', color: editPasswordMsg.type === 'ok' ? '#2dd4bf' : 'var(--color-danger)' }}>{editPasswordMsg.text}</p>
              )}
            </div>
          ) : (
            <>
              <p style={styles.infoCardP}>••••••••</p>
              {editPasswordMsg && (
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: editPasswordMsg.type === 'ok' ? '#2dd4bf' : 'var(--color-danger)' }}>{editPasswordMsg.text}</p>
              )}
            </>
          )}
        </div>

        {/* Country */}
        <div style={styles.infoCard}>
          <h4 style={styles.infoCardH4}>
            {tr("🌍 Country")}
            {!isEditingCountry && <button onClick={handleStartEditCountry} style={styles.editIcon} title={tr("Edit Country")}>✏️</button>}
          </h4>
          {isEditingCountry ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <select value={editCountryValue} onChange={(e) => setEditCountryValue(e.target.value)} style={{ ...styles.input, fontSize: '13px' }} autoFocus>
                <option value="">{tr("— Select country —")}</option>
                {COUNTRY_LIST.map(c => <option key={c} value={c}>{getCountryFlag(c) ? `${getCountryFlag(c)} ${c}` : c}</option>)}
              </select>
              <div style={{ display: 'flex', gap: '5px' }}>
                <button onClick={handleSaveCountry} disabled={isSavingCountry} style={styles.saveBtn} title={tr("Save")}>✓</button>
                <button onClick={() => { setIsEditingCountry(false); setEditCountryMsg(null); }} style={styles.cancelBtn} title={tr("Cancel")}>✕</button>
              </div>
              {editCountryMsg && (
                <p style={{ margin: 0, fontSize: '12px', color: editCountryMsg.type === 'ok' ? '#2dd4bf' : 'var(--color-danger)' }}>{editCountryMsg.text}</p>
              )}
            </div>
          ) : (
            <>
              <p style={styles.infoCardP}>
                {user.country ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <CountryFlag country={user.country} height={16} />
                    {user.country}
                  </span>
                ) : 'Not set'}
              </p>
              {editCountryMsg && (
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: editCountryMsg.type === 'ok' ? '#2dd4bf' : 'var(--color-danger)' }}>{editCountryMsg.text}</p>
              )}
            </>
          )}
        </div>

        {/* Biography — full width */}
        <div style={{ ...styles.infoCard, gridColumn: '1 / -1' }}>
          <h4 style={styles.infoCardH4}>
            {tr("📝 Talk about yourself")}
            {!isEditingBio && <button onClick={handleStartEditBio} style={styles.editIcon} title={tr("Edit Biography")}>✏️</button>}
          </h4>
          {isEditingBio ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <textarea
                value={editBioValue}
                onChange={(e) => setEditBioValue(e.target.value.slice(0, 150))}
                placeholder={tr("Share a little about yourself — your favourite opening, goals, or anything you'd like others to know.")}
                rows={4}
                style={{ ...styles.input, resize: 'vertical', minHeight: '90px', lineHeight: 1.5 }}
                autoFocus
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ color: 'var(--color-text-faint)', fontSize: '11px', marginRight: 'auto' }}>{editBioValue.length}/150</span>
                <button onClick={handleSaveBio} disabled={isSavingBio} style={styles.saveBtn} title={tr("Save")}>{isSavingBio ? '...' : '✓ Save'}</button>
                <button onClick={() => setIsEditingBio(false)} style={styles.cancelBtn} title={tr("Cancel")}>✕</button>
              </div>
            </div>
          ) : (
            <p style={{
              ...styles.infoCardP,
              fontWeight: user.biography ? 500 : 400,
              fontSize: '15px',
              lineHeight: 1.6,
              whiteSpace: 'pre-wrap',
              color: user.biography ? 'var(--color-text)' : 'var(--color-text-faint)',
            }}>
              {user.biography || tr('Not set — tell others about yourself!')}
            </p>
          )}
        </div>
      </div>
    </section>

    {/* FIDE title claim — sits directly above the coach card */}
    <FideTitleCard />

    {/* "Are you a chess coach?" prompt — at the very bottom of the Profile tab */}
    <CoachPromptCard />
    </>
  );
}
