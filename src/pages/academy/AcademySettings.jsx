// pages/academy/AcademySettings.jsx — /academy/settings
// Academy name, join link, and the "do you also teach" coaching-tools toggle.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { resolveApiAssetUrl } from '../../api';
import '../../css/academy.css';
import { plain } from './academyText';
import { t as tr } from '../../i18n/LanguageContext';

export default function AcademySettings() {
  const [s, setS] = useState(null);
  const [name, setName] = useState('');
  const [usesCoachingTools, setUses] = useState(true);
  // Who may run an activity across EVERY coach's students. 'head' | 'any'.
  const [activityCreators, setActivityCreators] = useState('head');
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  // Logo is uploaded on its own endpoint (multipart), not through Save — so it
  // has its own state and applies immediately rather than waiting for the form.
  const [logoUrl, setLogoUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    api.get('/api/academy/settings').then(r => {
      setS(r.data); setName(r.data.name || ''); setUses(r.data.usesCoachingTools !== false);
      setActivityCreators(r.data.academyActivityCreators || 'head');
      setLogoUrl(r.data.branding?.logoUrl || '');
    }).catch(e => setErr(e.response?.data?.message || tr('Could not load settings.')));
  }, []);

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0];
    // Clear the input so picking the SAME file again still fires onChange.
    e.target.value = '';
    if (!file) return;
    setUploading(true); setErr(''); setMsg('');
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const res = await api.post('/api/academy/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setLogoUrl(res.data?.logoUrl || '');
      setMsg(tr('✅ Logo updated.'));
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Could not upload the logo.');
    } finally {
      setUploading(false);
    }
  };

  const removeLogo = async () => {
    if (!window.confirm(tr('Remove the academy logo?'))) return;
    setUploading(true); setErr(''); setMsg('');
    try {
      await api.delete('/api/academy/logo');
      setLogoUrl('');
      setMsg(tr('Logo removed.'));
    } catch (e2) {
      setErr(e2.response?.data?.message || 'Could not remove the logo.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true); setErr(''); setMsg('');
    try {
      await api.post('/api/academy/settings', { name, usesCoachingTools, academyActivityCreators: activityCreators });
      setMsg(tr('✅ Settings saved.'));
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const frame = (children) => (
    <section className="ui-theme ui-page acad">
      <div className="ui-container acad-narrow acad-wrap">{children}</div>
    </section>
  );

  if (!s) return frame(
    err
      ? <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>
      : <div className="acad-state"><span className="ui-spinner" aria-hidden="true" />{tr("Loading…")}</div>
  );
  const joinLink = `${window.location.origin}/join-academy/${s.academyCode}`;

  return frame(
    <>
      <h1 className="acad-h1"><span className="acad-h1-icon" aria-hidden="true">⚙️</span>{plain(tr("⚙️ Academy settings"))}</h1>
      {msg && <div className="ui-alert ui-alert-success" role="status">{msg}</div>}
      {err && <div className="ui-alert ui-alert-error" role="alert">⚠️ {err}</div>}

      {/* Current plan + coach capacity */}
      <div className="acad-card">
        <div className="acad-status-head">
          <h2 className="acad-h2"><span className="acad-h-icon" aria-hidden="true">📦</span>{plain(tr("📦 Current plan"))}</h2>
          <Link to="/academy/billing" className="ui-link acad-status-link">{tr("Manage / change →")}</Link>
        </div>
        {s.plan && s.planStatus === 'active' ? (
          <>
            <div className="acad-status-name">{s.planName}</div>
            <div className="acad-status-grid">
              <div className="acad-status-cell"><strong className="acad-status-num">{s.coachCount}</strong><span className="acad-status-lbl">{tr("Coaches joined")}</span></div>
              {/* -1 means UNLIMITED — the server sends it because JSON cannot
                  carry Infinity. Rendered raw it read as "-1 coaches". */}
              <div className="acad-status-cell"><strong className="acad-status-num">{s.maxCoaches === -1 ? '∞' : (s.maxCoaches ?? '—')}</strong><span className="acad-status-lbl">{tr("Plan allows")}</span></div>
              <div className="acad-status-cell"><strong className="acad-status-num">{s.coachesRemaining === -1 ? '∞' : (s.coachesRemaining ?? '—')}</strong><span className="acad-status-lbl">{tr("Seats left")}</span></div>
              <div className="acad-status-cell"><strong className="acad-status-num">{s.studentsPerCoach ?? '—'}</strong><span className="acad-status-lbl">{tr("Students / coach")}</span></div>
            </div>
            {s.coachesRemaining === 0 && (
              <div className="acad-status-warn">
                {tr("You've filled all coach seats. Upgrade to a larger plan to add more coaches.")}
              </div>
            )}
            {s.currentPeriodEnd && (
              <div className="acad-status-renew">{tr("Renews / expires")} {new Date(s.currentPeriodEnd).toLocaleDateString()}</div>
            )}
          </>
        ) : (
          <div className="acad-status-none">
            <div>{tr("No academy plan yet. Your academy pays for its coaches —")} <strong>{tr("buy a plan before adding coaches")}</strong>.</div>
            <Link to="/academy/billing" className="acad-btn-main">{tr("Choose a plan")}</Link>
            <div className="acad-subtle">
              {s.coachCount} {tr("coach")}{s.coachCount === 1 ? '' : 'es'} {tr("in your academy so far.")}
            </div>
          </div>
        )}
      </div>

      <div className="acad-card">
        <div className="ui-field">
          <label className="ui-label" htmlFor="acad-name">{tr("Academy name")}</label>
          <input id="acad-name" className="ui-input" value={name} onChange={e => setName(e.target.value)} maxLength={120} />
        </div>

        {/* Academy logo — the academy's badge. It marks every academy-wide
            activity card so a student can tell an academy event from their own
            coach's, and watermarks the student's My Coach page. */}
        <div className="ui-field">
          <span className="ui-label">{tr("Academy logo")}</span>
          <div className="acad-logo-row">
            <div className="acad-logo-preview">
              {logoUrl
                ? <img src={resolveApiAssetUrl(logoUrl)} alt={tr("Academy logo")} className="acad-logo-img" />
                : <span aria-hidden="true">🏛️</span>}
            </div>
            <div className="acad-logo-actions">
              <div className="acad-logo-btns">
                <label className="ui-btn ui-btn-sm ui-btn-secondary" aria-disabled={uploading || undefined}>
                  {uploading ? tr('Uploading…') : (logoUrl ? tr('Replace logo') : tr('Upload logo'))}
                  <input
                    type="file"
                    className="acad-file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    disabled={uploading}
                    onChange={uploadLogo}
                  />
                </label>
                {logoUrl && (
                  <button type="button" className="ui-btn ui-btn-sm ui-btn-ghost acad-danger" onClick={removeLogo} disabled={uploading}>
                    {tr("Remove")}
                  </button>
                )}
              </div>
              <p className="acad-hint">
                PNG, JPG, WEBP, GIF or SVG · up to 2 MB. Shown on academy activity
                cards and to your students.
              </p>
            </div>
          </div>
        </div>

        <div className="ui-field">
          <span className="ui-label">{tr("Join link")}</span>
          <div className="acad-joinlink">
            <div className="acad-joinlink-url">{joinLink}</div>
            <button
              type="button"
              className="ui-btn ui-btn-sm ui-btn-secondary acad-copy"
              data-copied={copied ? '' : undefined}
              onClick={() => { navigator.clipboard?.writeText(joinLink).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}
            >
              {copied ? tr('✓ Copied') : tr('Copy')}
            </button>
          </div>
        </div>
      </div>

      <div className="acad-card">
        <div className="ui-field">
          <span className="ui-label">{tr("Do you also teach?")}</span>
          <label className="ui-check-row acad-option">
            <input type="checkbox" className="ui-checkbox acad-check" checked={usesCoachingTools} onChange={e => setUses(e.target.checked)} />
            <span>{tr("Show me the coaching tools (I coach too). Turn off to see only the academy.")}</span>
          </label>
        </div>

        {/* Academy-wide activities. A coach can ALWAYS run races for their own
            students — this only governs the roster that spans every coach in the
            academy, which is why the default is head-only: five coaches each able
            to summon the whole academy is how you get clashing events. */}
        <div className="ui-field">
          <span className="ui-label">{tr("Who can run academy-wide activities?")}</span>
          <label className="ui-check-row acad-option">
            <input
              type="radio"
              className="ui-checkbox acad-radio"
              name="activityCreators"
              checked={activityCreators === 'head'}
              onChange={() => setActivityCreators('head')}
            />
            <span><b>{tr("Only me (head)")}</b> {tr("— I set up races and tournaments for every student in the academy.")}</span>
          </label>
          <label className="ui-check-row acad-option">
            <input
              type="radio"
              className="ui-checkbox acad-radio"
              name="activityCreators"
              checked={activityCreators === 'any'}
              onChange={() => setActivityCreators('any')}
            />
            <span><b>{tr("Any coach in the academy")}</b> {tr("— any of my coaches can run an activity for all academy students.")}</span>
          </label>
          <p className="acad-hint">
            {tr("Either way, every coach can still run activities for their own students.")}
          </p>
        </div>
      </div>

      <button type="button" className="acad-btn-main acad-save" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
    </>
  );
}
