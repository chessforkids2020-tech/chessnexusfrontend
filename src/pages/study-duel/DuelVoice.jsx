// pages/study-duel/DuelVoice.jsx
// Study Duel room audio — each player presses "Join audio" themselves (never
// automatic). Audio only, no video. The call is a LiveKit room
// studyduel-<CODE>; the token comes from POST /api/studysparring/rooms/:code/
// voice-token (players seated in the room only). The parent owns the
// useVoiceCall() hook so the player list can show who is talking.
// Styles: css/study-duel.css (sdl-audio-).

import React, { useState } from 'react';
import api from '../../api';
import { t as tr } from '../../i18n/LanguageContext';

// The shared hook's microphone messages talk about "your friend"; say it for a room.
function micMessage(err) {
  if (!err) return '';
  if (/Microphone blocked/i.test(err)) return tr('Microphone blocked — allow it in your browser. You can still hear the room.');
  if (/Microphone unavailable/i.test(err)) return tr('Microphone unavailable — you can still hear the room.');
  return tr(err);
}

export default function DuelVoice({ code, v, othersInAudio }) {
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState('');
  const inCall = v.state === 'connected' || v.state === 'reconnecting';

  const join = async () => {
    setApiError(''); setBusy(true);
    try {
      const { data } = await api.post(`/api/studysparring/rooms/${code}/voice-token`);
      await v.join(data);
    } catch (e) {
      setApiError(e?.response?.data?.message || 'Could not start audio.');
    } finally { setBusy(false); }
  };

  const err = apiError ? tr(apiError) : micMessage(v.error);
  const talking = v.speakers.length > 0;

  return (
    <div className="sdl-audio">
      {!inCall ? (
        <button type="button" className="ui-btn ui-btn-sm ui-btn-secondary sdl-audio-join" onClick={join}
          disabled={busy || v.state === 'connecting'}>
          {busy || v.state === 'connecting'
            ? <><span className="ui-spinner" /> {tr("Connecting…")}</>
            : <>🎧 {v.state === 'dropped' ? tr("Rejoin audio") : tr("Join audio")}</>}
          {othersInAudio > 0 && !busy && v.state !== 'connecting' && (
            <span className="sdl-audio-count">{tr("{v0} in", { v0: othersInAudio })}</span>
          )}
        </button>
      ) : (
        <div className={`sdl-audio-on${talking ? ' is-talking' : ''}`} role="group" aria-label={tr("Room audio")}>
          <span className="sdl-audio-dot" aria-hidden="true" />
          <span className="sdl-audio-l">
            {v.state === 'reconnecting' ? tr("Reconnecting…") : tr("Audio · {v0}", { v0: v.members.length + 1 })}
          </span>
          <button type="button" className={`sdl-audio-btn${v.micOn ? '' : ' is-off'}`} onClick={v.toggleMic}
            aria-pressed={!v.micOn} title={v.micOn ? tr("Mute") : tr("Unmute")} aria-label={v.micOn ? tr("Mute") : tr("Unmute")}>
            {v.micOn ? '🎙️' : '🔇'}
          </button>
          <button type="button" className="sdl-audio-btn is-leave" onClick={v.leave} title={tr("Leave audio")} aria-label={tr("Leave audio")}>
            ✕
          </button>
        </div>
      )}
      {inCall && v.audioBlocked && (
        <button type="button" className="ui-btn ui-btn-sm ui-btn-primary sdl-audio-unblock" onClick={v.enableAudio}>🔊 {tr("Tap to hear the room")}</button>
      )}
      {err && <span className="sdl-audio-err" role="alert">{err}</span>}
    </div>
  );
}
