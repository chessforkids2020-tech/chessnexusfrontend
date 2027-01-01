// pages/study-duel/StudyDuelLobby.jsx — /study/duel
// Study Duel entry: an animated arena, then two choices — create a room (you get
// a 6-character code, up to 4 players) or join one with a code.
// Rooms: POST/GET /api/studysparring/rooms (backend routes/studysparring.js).
// Styles: css/study-duel.css (sdl-).

import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import DuelAvatar from './DuelAvatar';
import { PIECES } from './duelPeople';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/study-duel.css';

export const CODE_LEN = 6;
export const MAX_PLAYERS = 4;
// Same alphabet as the backend: no 0/O or 1/I/L, so codes are easy to read out.
const cleanCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[01OIL]/g, '').slice(0, CODE_LEN);

// Background pieces drifting up behind the arena (positions/timing set in CSS).
const DRIFT = ['♞', '♝', '♜', '♛', '♖', '♚', '♗', '♘'];

export function CodeBoxes({ value, onChange, onEnter, autoFocus, invalid }) {
  const ref = useRef(null);
  return (
    <div className={`sdl-code${invalid ? ' is-invalid' : ''}`} onClick={() => ref.current?.focus()}>
      {/* One real input over the boxes: typing, paste and mobile keyboards just work. */}
      <input
        ref={ref}
        className="sdl-code-in"
        value={value}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.(); }}
        maxLength={CODE_LEN}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        inputMode="text"
        aria-label={tr("Room code")}
      />
      {Array.from({ length: CODE_LEN }, (_, i) => (
        <span key={i} aria-hidden="true"
          className={`sdl-code-box${value[i] ? ' is-filled' : ''}${i === Math.min(value.length, CODE_LEN - 1) ? ' is-next' : ''}`}>
          {value[i] || ''}
        </span>
      ))}
    </div>
  );
}

export default function StudyDuelLobby() {
  const navigate = useNavigate();
  const { user } = useAuth() || {};
  const myId = String(user?.id || user?._id || '');
  const myPic = user?.profilePhotoUrl || user?.activeAvatarUrl || null;
  // Right side: the friend's ring, still empty — a chess piece pops in, a
  // different one every couple of seconds.
  const [friend, setFriend] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const id = setInterval(() => setFriend(f => f + 1), 2000);
    return () => clearInterval(id);
  }, []);
  const piece = PIECES[friend % PIECES.length];
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState('');

  const create = async () => {
    setCreating(true); setCreateErr('');
    try {
      const r = await api.post('/api/studysparring/rooms');
      navigate(`/study/duel/${r.data.roomCode}`);
    } catch (e) {
      setCreateErr(e.response?.data?.error || tr('Could not create a room. Try again.'));
      setCreating(false);
    }
  };

  const join = async () => {
    if (code.length !== CODE_LEN) { setJoinErr(tr('Enter all 6 characters of the code.')); return; }
    setJoining(true); setJoinErr('');
    try {
      const r = await api.get(`/api/studysparring/rooms/${code}`);
      if (r.data.full && !r.data.isMember) { setJoinErr(tr('This room is full (4 players max).')); setJoining(false); return; }
      navigate(`/study/duel/${code}`);
    } catch (e) {
      setJoinErr(e.response?.status === 404 ? tr('No room with that code. Check it and try again.') : (e.response?.data?.error || tr('Could not join. Try again.')));
      setJoining(false);
    }
  };

  return (
    <div className="ui-theme ui-page sdl-page">
      <div className="ui-container sdl-wrap">
        <Link to="/study" className="ui-btn ui-btn-ghost ui-btn-sm sdl-back">← {tr("Study")}</Link>

        {/* ── Animated arena ── */}
        <section className="sdl-hero" aria-labelledby="sdl-title">
          <div className="sdl-drift" aria-hidden="true">
            {DRIFT.map((p, i) => <span key={i} className="sdl-drift-p">{p}</span>)}
          </div>
          <div className="sdl-arena" aria-hidden="true">
            <span className="sdl-ring" />
            <span className="sdl-ring is-2" />
            <span className="sdl-fighter is-left">
              <DuelAvatar url={myPic} seed={myId} className="sdl-fighter-pic" />
              <span className="sdl-fighter-l">{user?.username || tr("You")}</span>
            </span>
            <span className="sdl-clash">⚔️</span>
            <span className="sdl-fighter is-right">
              {/* key → a new piece pops in each time it changes */}
              <DuelAvatar key={friend} emoji={piece} className="sdl-fighter-pic is-swap is-piece" />
              {/* keeps the picture level with yours (which has a name tag) */}
              <span className="sdl-fighter-l is-blank" aria-hidden="true">&nbsp;</span>
            </span>
            <span className="sdl-spark" />
          </div>
          <div className="sdl-kicker">{tr("Study Duel")}</div>
          <h1 id="sdl-title" className="sdl-title">{tr("Study together, live")}</h1>
          <p className="sdl-lead">{tr("Open a room, share the code, and bring up to 3 friends.")}</p>
        </section>

        {/* ── Two choices ── */}
        <div className="sdl-choices">
          <section className="sdl-choice" data-tone="accent" aria-labelledby="sdl-create">
            <div className="sdl-choice-icon" aria-hidden="true">🏰</div>
            <h2 id="sdl-create" className="sdl-choice-title">{tr("Create a duel room")}</h2>
            <p className="sdl-choice-text">{tr("You get a 6-character code to share with your friends.")}</p>
            <div className="sdl-seats" aria-label={tr("Up to 4 players")}>
              {Array.from({ length: MAX_PLAYERS }, (_, i) => (
                i === 0
                  ? <DuelAvatar key={i} url={myPic} seed={myId} className="sdl-seat is-you" />
                  : <span key={i} className="sdl-seat" aria-hidden="true" />
              ))}
              <span className="sdl-seats-l">{tr("Max 4 players")}</span>
            </div>
            <button type="button" className="ui-btn ui-btn-primary sdl-go" onClick={create} disabled={creating}>
              {creating ? <><span className="ui-spinner" /> {tr("Creating…")}</> : <>➕ {tr("Create room")}</>}
            </button>
            {createErr && <div className="sdl-err" role="alert">{createErr}</div>}
            <p className="sdl-choice-note sdl-choice-note--host">👑 {tr("As the host, you control the board. Friends watch live, and you can hand the board to one friend at a time.")}</p>
            <p className="sdl-choice-note">🔒 {tr("Nothing studied in this room is saved. When the room ends, everything from it is deleted.")}</p>
          </section>

          <section className="sdl-choice" data-tone="warning" aria-labelledby="sdl-join">
            <div className="sdl-choice-icon" aria-hidden="true">🔑</div>
            <h2 id="sdl-join" className="sdl-choice-title">{tr("Join a room")}</h2>
            <p className="sdl-choice-text">{tr("Enter the code your friend shared with you.")}</p>
            <CodeBoxes value={code} onChange={(v) => { setCode(v); setJoinErr(''); }} onEnter={join} invalid={!!joinErr} />
            <button type="button" className="ui-btn ui-btn-primary sdl-go" onClick={join} disabled={joining || code.length !== CODE_LEN}>
              {joining ? <><span className="ui-spinner" /> {tr("Joining…")}</> : <>🚪 {tr("Join room")}</>}
            </button>
            {joinErr && <div className="sdl-err" role="alert">{joinErr}</div>}
          </section>
        </div>
      </div>
    </div>
  );
}
