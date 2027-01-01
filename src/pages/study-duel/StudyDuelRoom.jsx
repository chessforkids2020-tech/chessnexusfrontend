// pages/study-duel/StudyDuelRoom.jsx — /study/duel/:code
// A Study Duel room. Before the host starts: the code to share, the 4 seats
// (who's in, who's online, who hosts), the host's Start + Lock. Once started:
// the live room (StudyDuelLive.jsx) — one shared board for everyone.
// Live over the /studysparring socket: duelRoomJoin / duelRoomLeave /
// duelRoomStart / duelRoomLock, duelRoomUpdate whenever someone joins, leaves
// or drops, duelLive for the board, duelChatMsg for chat, duelPuzzle for a
// puzzle race, duelGame for a game between two players (backend
// socket/studySparringSocket.js). Nothing is saved. Styles: css/study-duel.css.

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import studySparringSocket from '../../services/studySparringSocket';
import { useAuth } from '../../contexts/AuthContext';
import { t as tr } from '../../i18n/LanguageContext';
import { MAX_PLAYERS } from './StudyDuelLobby';
import DuelAvatar from './DuelAvatar';
import StudyDuelLive from './StudyDuelLive';
import '../../css/study-duel.css';

export default function StudyDuelRoom() {
  const { code: rawCode } = useParams();
  const code = String(rawCode || '').toUpperCase();
  const navigate = useNavigate();
  const { user } = useAuth() || {};
  const myId = String(user?.id || user?._id || '');

  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null); // { text, full, locked }
  const [live, setLive] = useState(null);   // the shared board, once started
  const [chat, setChat] = useState([]);
  const [puzzle, setPuzzle] = useState(null);         // the puzzle race everyone sees
  const [puzzleMine, setPuzzleMine] = useState(null); // my own board in it (from the join)
  const [game, setGame] = useState(null);             // { now, game, lastGame } — Play with friends
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(true);
  const [copied, setCopied] = useState(''); // 'code' | 'link'

  useEffect(() => {
    const s = studySparringSocket.connect();
    const join = () => {
      setConnected(true);
      s.emit('duelRoomJoin', { roomCode: code }, (res) => {
        if (res?.ok) {
          setRoom(res.room); setError(null);
          if (res.live) setLive(res.live);
          if (Array.isArray(res.chat)) setChat(res.chat);
          if (res.puzzle) { setPuzzle(res.puzzle); setPuzzleMine(res.puzzleMine || null); }
          if (res.game) setGame(res.game);
        } else setError({ text: res?.error || tr('Could not join the room.'), full: !!res?.full, locked: !!res?.locked });
      });
    };
    const onUpdate = (r) => { if (r?.roomCode === code) setRoom(r); };
    // duelLive = { roomCode, ...board snapshot }
    const onLive = (d) => { if (d?.roomCode === code && d.tree) { const { roomCode: _rc, ...board } = d; setLive(board); } };
    const onMsg = (d) => { if (d?.roomCode === code && d.msg) setChat(c => [...c.slice(-99), d.msg]); };
    const onPuzzle = (d) => { if (d?.roomCode === code) { const { roomCode: _rc, ...view } = d; setPuzzle(view); } };
    const onGame = (d) => { if (d?.roomCode === code) { const { roomCode: _rc, ...view } = d; setGame(view); } };
    const onDown = () => setConnected(false);
    const onConnErr = () => setConnected(false);
    // Rejoin after every (re)connect: a new connection isn't in the room yet.
    s.on('connect', join);
    s.on('disconnect', onDown);
    s.on('connect_error', onConnErr);
    s.on('duelRoomUpdate', onUpdate);
    s.on('duelLive', onLive);
    s.on('duelChatMsg', onMsg);
    s.on('duelPuzzle', onPuzzle);
    s.on('duelGame', onGame);
    if (s.connected) join();
    return () => {
      s.off('connect', join);
      s.off('disconnect', onDown);
      s.off('connect_error', onConnErr);
      s.off('duelRoomUpdate', onUpdate);
      s.off('duelLive', onLive);
      s.off('duelChatMsg', onMsg);
      s.off('duelPuzzle', onPuzzle);
      s.off('duelGame', onGame);
      // Closing the connection keeps the seat for a minute (a refresh comes back);
      // Leave gives it up for good.
      studySparringSocket.disconnect();
    };
  }, [code]);

  const copy = async (what) => {
    const text = what === 'link' ? `${window.location.origin}/study/duel/${code}` : code;
    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
    setCopied(what);
    setTimeout(() => setCopied(''), 1600);
  };

  // Emit and wait for the server's answer (resolves { ok:false } if it never comes).
  const send = useCallback((event, data) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: tr('No answer from the server.') }), 8000);
    studySparringSocket.emit(event, data, (res) => { clearTimeout(timer); resolve(res); });
  }), []);

  const start = async () => {
    setBusy(true);
    await send('duelRoomStart', { roomCode: code });
    setBusy(false);
  };
  const toggleLock = () => send('duelRoomLock', { roomCode: code, locked: !room?.locked });

  const leave = () => {
    studySparringSocket.emit('duelRoomLeave', { roomCode: code }, () => navigate('/study/duel'));
    // Don't wait forever if the server is unreachable.
    setTimeout(() => navigate('/study/duel'), 1500);
  };

  if (error) {
    return (
      <div className="ui-theme ui-page sdl-page">
        <div className="ui-container sdl-wrap">
          <div className="ui-card ui-empty sdl-gone">
            <div className="ui-empty-icon" aria-hidden="true">{error.full || error.locked ? '🔒' : '🔍'}</div>
            <div className="ui-empty-title">{tr(error.text)}</div>
            <p className="sdl-gone-text">
              {error.locked ? tr('The host locked this room so nobody new can join. Ask them to unlock it, or create your own.')
                : error.full ? tr('A room holds up to 4 players. Ask the host for a new room, or create your own.')
                : tr('The code may be wrong, or everyone has left this room.')}
            </p>
            <Link to="/study/duel" className="ui-btn ui-btn-primary">{tr("Back to Study Duel")}</Link>
          </div>
        </div>
      </div>
    );
  }

  const players = room?.players || [];
  const seats = Array.from({ length: room?.maxPlayers || MAX_PLAYERS }, (_, i) => players[i] || null);
  const amHost = room && room.hostId === myId;

  if (room?.status === 'active' && live) {
    return (
      <div className="ui-theme ui-page sdl-page">
        <div className="ui-container sdl-live-wrap">
          {!connected && <div className="sdl-offline" role="status"><span className="ui-spinner" /> {tr("Reconnecting…")}</div>}
          <StudyDuelLive code={code} room={room} live={live} myId={myId} chat={chat} send={send} onLeave={leave}
            puzzle={puzzle} puzzleMine={puzzleMine} game={game} />
        </div>
      </div>
    );
  }

  return (
    <div className="ui-theme ui-page sdl-page">
      <div className="ui-container sdl-room">
        <header className="sdl-room-head">
          <Link to="/study/duel" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon sdl-room-back"
            aria-label={tr("Study Duel")} title={tr("Study Duel")}>←</Link>
          <div className="sdl-room-titles">
            <h1 className="sdl-room-title">⚔️ {tr("Duel Room")}</h1>
            <div className="sdl-room-sub">
              {room ? tr("{v0} of {v1} players", { v0: players.length, v1: room.maxPlayers }) : tr("Joining…")}
              {amHost && <span className="sdl-host-tag">👑 {tr("You're the host")}</span>}
            </div>
          </div>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-leave" onClick={leave}>🚪 <span className="sdl-leave-l">{tr("Leave")}</span></button>
        </header>

        {!connected && <div className="sdl-offline" role="status"><span className="ui-spinner" /> {tr("Reconnecting…")}</div>}

        {/* Code to share */}
        <section className="sdl-share" aria-label={tr("Room code")}>
          <div className="sdl-share-l">{tr("Room code")}</div>
          <div className="sdl-share-code">
            {code.split('').map((ch, i) => <span key={i} className="sdl-share-ch">{ch}</span>)}
          </div>
          <div className="sdl-share-btns">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => copy('code')}>
              {copied === 'code' ? `✓ ${tr("Copied")}` : `📋 ${tr("Copy code")}`}
            </button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => copy('link')}>
              {copied === 'link' ? `✓ ${tr("Copied")}` : `🔗 ${tr("Copy invite link")}`}
            </button>
          </div>
        </section>

        {/* Seats */}
        <section className="sdl-room-seats" aria-label={tr("Players")}>
          {seats.map((p, i) => (
            p ? (
              <div key={p.userId} className={`sdl-player${p.online ? ' is-online' : ''}${p.userId === myId ? ' is-me' : ''}`}>
                <DuelAvatar url={p.avatarUrl} seed={p.userId} className="sdl-avatar" />
                <div className="sdl-player-text">
                  <div className="sdl-player-name">
                    <span className="sdl-player-n">{p.username}</span>
                    {p.userId === myId && <span className="sdl-you">{tr("You")}</span>}
                  </div>
                  <div className="sdl-player-state">
                    <span className="sdl-dot" aria-hidden="true" />
                    {p.online ? tr('Online') : tr('Away')}
                  </div>
                </div>
                {p.isHost && <span className="sdl-crown" title={tr("Host")} aria-label={tr("Host")}>👑</span>}
              </div>
            ) : (
              <div key={`empty-${i}`} className="sdl-player is-empty">
                <span className="sdl-avatar" aria-hidden="true">?</span>
                <div className="sdl-player-text">
                  <div className="sdl-player-name">{tr("Open seat")}</div>
                  <div className="sdl-player-state">{tr("Waiting for a player…")}</div>
                </div>
              </div>
            )
          ))}
        </section>

        {/* Waiting for the host to start */}
        {room && (
          <section className="sdl-start" aria-label={tr("Start")}>
            <div className="sdl-start-icon" aria-hidden="true">{amHost ? '⚔️' : '⏳'}</div>
            <h2 className="sdl-start-title">{amHost ? tr("Ready when you are") : tr("Waiting for the host to start")}</h2>
            <p className="sdl-start-text">
              {amHost
                ? tr("Start when your friends are in. Anyone with the code can still join later — lock the room to stop that.")
                : tr("You'll all see the same board. The host has control and can pass the board to you.")}
            </p>
            {amHost && (
              <div className="sdl-start-btns">
                <button type="button" className="ui-btn ui-btn-primary sdl-start-go" onClick={start} disabled={busy}>
                  {busy ? <span className="ui-spinner" /> : '▶'} {tr("Start studying")}
                </button>
                <button type="button" className="ui-btn ui-btn-secondary sdl-lock" aria-pressed={!!room.locked} onClick={toggleLock}>
                  {room.locked ? `🔒 ${tr("Locked")}` : `🔓 ${tr("Lock room")}`}
                </button>
              </div>
            )}
            {!amHost && room.locked && <span className="sdl-host-tag">🔒 {tr("Locked")}</span>}
          </section>
        )}
      </div>
    </div>
  );
}
