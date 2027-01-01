// components/StreakMilestoneModal.jsx
//
// "You practiced 5 days running" — the moment a report is earned.
//
// Generation takes 30+ minutes, so this never shows a progress bar. The student
// presses Generate, gets a short burst of confetti, and is told they will be
// notified. Styles: css/user-dashboard.css (ud-modal, ud-streak).
import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { Link } from 'react-router-dom';
import api from '../api';
import { confettiBurst } from '../utils/themeConfetti';
import { t as tr } from '../i18n/LanguageContext';

// `onDismiss` marks this milestone as dealt with, so the modal does not reappear.
// It is called ONLY on a real decision: the report was generated, or the student
// chose "Maybe later". It is deliberately NOT called when they close while short
// of the XP price — that student has not had their reward yet.
export default function StreakMilestoneModal({ streak, user, onClose, onDismiss, onGenerated }) {
  const [phase, setPhase] = useState('offer');   // offer | celebrating | queued | error
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // What the report costs THIS user — shown before they press Generate.
  const [cost, setCost] = useState(null);

  useEffect(() => {
    let alive = true;
    api.get('/api/streak-report/price')
      .then(r => { if (alive) setCost(r.data || null); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Five seconds of confetti, then the "queued" message with its button.
  useEffect(() => {
    if (phase !== 'celebrating') return undefined;
    const stop = confettiBurst({ ms: 5000 });
    const next = setTimeout(() => setPhase('queued'), 6500);
    return () => { stop(); clearTimeout(next); };
  }, [phase]);

  // Without these we can only see their Chess Nexus games — worth saying first.
  const missingLichess = !user?.lichessUsername;
  const missingChesscom = !user?.chessComUsername;
  const missingBoth = missingLichess && missingChesscom;

  const generate = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      await api.post('/api/streak-report/generate');
      onDismiss?.();
      onGenerated?.();
      setPhase('celebrating');
    } catch (e) {
      setErr(e.response?.data?.message || 'Could not start your report. Please try again.');
      setPhase('error');
    } finally {
      setBusy(false);
    }
  };

  const short = cost && !cost.affordable;

  return ReactDOM.createPortal(
    <div className="ud-modal-back" role="dialog" aria-modal="true" aria-label={tr("Practice streak reward")}>
      <div className="ui-card ud-modal ud-modal--center">
        <div className="ud-streak">
          <div className="ud-streak-flame" aria-hidden="true">🔥</div>
          <h2 className="ud-streak-title">{streak} {tr("days in a row")}</h2>

          {phase === 'offer' && (
            <>
              <p className="ud-streak-body">
                {tr("You have practiced")} {streak} {tr("days running. That earns you a full report on")}
                {' '}how you have been playing — your games from Chess Nexus, Chess.com and
                Lichess, where your mistakes happen, and what to work on next.
              </p>

              {(missingLichess || missingChesscom) && (
                <div className="ui-alert ui-alert-warning">
                  <strong>{missingBoth ? tr('Add your usernames first?') : tr('One thing missing')}</strong>{' '}
                  {missingBoth
                    ? 'We do not have your Chess.com or Lichess usernames, so this report can only cover games played here.'
                    : tr("We do not have your {v0} username, so those games will not be included.", { v0: missingLichess ? tr('Lichess') : tr('Chess.com') })}
                  {' '}
                  <Link to="/settings?tab=profile" className="ud-link" onClick={onClose}>{tr("Add")} {missingBoth ? 'them' : 'it'} {tr("in your profile")}</Link>
                  {' '}{tr("— or carry on without.")}
                </div>
              )}

              {cost && !cost.free && (
                <div className="ud-cost" data-short={short ? 'true' : undefined}>
                  <span>{tr("Costs")} <b>{cost.price} {tr("XP")}</b></span>
                  <span className="ud-cost-bal">
                    {tr("you have")} {cost.balance}
                    {short && ' — solve a few more puzzles'}
                  </span>
                </div>
              )}
              <div className="ud-modal-actions">
                <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={generate}
                  disabled={busy || (cost ? !cost.affordable : false)}>
                  {busy ? tr('Starting…')
                    : cost && !cost.free ? tr("Generate my report · {price} XP", { price: cost.price })
                    : 'Generate my report'}
                </button>
                {/* "Maybe later" is a real decision ONLY if they could have said
                    yes; someone short of XP keeps the offer for later. */}
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-block"
                  onClick={() => { if (cost ? cost.affordable : true) onDismiss?.(); onClose(); }}>
                  {short ? tr('I will come back for this') : tr('Maybe later')}
                </button>
              </div>
            </>
          )}

          {(phase === 'celebrating' || phase === 'queued') && (
            <>
              <p className="ud-streak-body">
                We are analysing your games now. This takes a while — go and play, and
                we will send you a notification the moment it is ready.
              </p>
              <p className="ud-streak-quiet">
                {tr("You can close this. The report will be waiting on your dashboard under")}
                <b> {tr("Weekly report")}</b> {tr("when it is done.")}
              </p>
              {phase === 'queued' && (
                <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={onClose}>{tr("Got it")}</button>
              )}
            </>
          )}

          {phase === 'error' && (
            <>
              <p className="ud-streak-body" data-tone="danger">{err}</p>
              <div className="ud-modal-actions">
                <button type="button" className="ui-btn ui-btn-primary ui-btn-block" onClick={() => setPhase('offer')}>{tr("Try again")}</button>
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-block" onClick={onClose}>{tr("Close")}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
