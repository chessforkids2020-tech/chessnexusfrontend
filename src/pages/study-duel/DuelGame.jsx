// pages/study-duel/DuelGame.jsx — ⚔️ Play with friends inside a Study Duel room.
//   DuelGameSetup   who plays White / Black + the clock (host or board holder)
//   DuelGameBoard   the game board, as big as the study board (middle column)
//   DuelGamePanel   both players + clocks, moves, draw offers, resign, stop
//                   (right column; on phones it sits right under the board)
//   DuelGameResult  the pop-up on the study board once the game is over (+ Analyze)
// Two seated players play; everyone else watches. The server runs the game
// (backend socket/duelGame.js) and, when it ends, puts it on the shared study
// board at the final position. Nothing is saved or rated.
// Styles: css/study-duel.css (sdl-g-).

import React, { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import Chessboard from '../../components/Chessboard';
import { t as tr } from '../../i18n/LanguageContext';
import DuelAvatar from './DuelAvatar';
import { TIME_CONTROLS, fmtClock, resultText } from './duelGameRun';

export function DuelGameSetup({ players, myId, canLead, onClose, onStart }) {
  const online = players.filter(p => p.online);
  const pool = online.length >= 2 ? online : players;
  const firstOther = pool.find(p => p.userId !== myId);
  const [white, setWhite] = useState(pool.some(p => p.userId === myId) ? myId : pool[0]?.userId || '');
  const [black, setBlack] = useState(firstOther ? firstOther.userId : '');
  const [tc, setTc] = useState('5+0');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const swap = () => { setWhite(black); setBlack(white); };
  const random = () => { if (Math.random() < 0.5) swap(); };
  const start = async () => {
    const t = TIME_CONTROLS.find(x => x.label === tc) || TIME_CONTROLS[0];
    setBusy(true); setErr('');
    const r = await onStart({ white, black, tc: { base: t.base, inc: t.inc } });
    setBusy(false);
    if (!r?.ok) setErr(tr(r?.error || 'Could not start the game.'));
  };
  const ready = white && black && white !== black;
  const pick = (value, set, label) => (
    <label className="sdl-save-l">{label}
      <select className="ui-select" value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{tr("Choose a player…")}</option>
        {players.map(p => <option key={p.userId} value={p.userId}>{p.username}{p.online ? '' : ` (${tr("away")})`}</option>)}
      </select>
    </label>
  );

  return (
    <div className="sdl-lib-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sdl-lib sdl-save sdl-g-setup" role="dialog" aria-modal="true" aria-label={tr("Play with friends")} tabIndex={-1} ref={ref}>
        <header className="sdl-lib-head">
          <span className="sdl-save-title">⚔️ {tr("Play with friends")}</span>
          <button type="button" className="sdl-chat-x" onClick={onClose} aria-label={tr("Close")}>×</button>
        </header>
        {!canLead && <div className="sdl-lib-note">{tr("Only the host or whoever has the board can start a game.")}</div>}
        <div className="sdl-lib-body">
          <p className="sdl-lib-muted">{tr("Two of you play, everyone else watches. When the game ends it goes straight onto the study board so you can go through it together. Nothing is saved or rated.")}</p>
          {players.length < 2 ? (
            <div className="sdl-lib-err">{tr("You need at least two players in the room.")}</div>
          ) : (
            <>
              <div className="sdl-g-sides">
                <div className="sdl-g-side"><span className="sdl-g-king" aria-hidden="true">♔</span>{pick(white, setWhite, tr("White"))}</div>
                <div className="sdl-g-side-btns">
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={swap} title={tr("Swap colours")} aria-label={tr("Swap colours")}>⇅</button>
                  <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={random} title={tr("Random colours")} aria-label={tr("Random colours")}>🎲</button>
                </div>
                <div className="sdl-g-side"><span className="sdl-g-king" aria-hidden="true">♚</span>{pick(black, setBlack, tr("Black"))}</div>
              </div>
              <div className="sdl-save-l">{tr("Clock")}
                <div className="sdl-g-tcs" role="radiogroup" aria-label={tr("Clock")}>
                  {TIME_CONTROLS.map(t => (
                    <button key={t.label} type="button" role="radio" aria-checked={tc === t.label} className="sdl-g-tc" onClick={() => setTc(t.label)}>
                      {t.base ? t.label : tr(t.label)}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          {white && white === black && <div className="sdl-lib-err">{tr("Pick two different players.")}</div>}
          {err && <div className="sdl-lib-err" role="alert">{err}</div>}
          <div className="sdl-lib-row">
            <span className="sdl-lib-grow" />
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onClose}>{tr("Close")}</button>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm sdl-g-go" disabled={!canLead || !ready || busy} onClick={start}>
              {busy ? <span className="ui-spinner" /> : '▶'} {tr("Start game")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// One player's strip above / below the board: picture, name, clock.
function Strip({ id, side, game, clocks, nameOf, picOf, myId }) {
  const active = game.status === 'active' && game.turn === side;
  const ms = clocks ? clocks[side] : null;
  return (
    <div className={`sdl-g-strip${active ? ' is-turn' : ''}`}>
      <DuelAvatar url={picOf(id)} seed={id} className="sdl-person-pic" />
      <span className="sdl-g-name">
        <span className="sdl-g-piece" aria-hidden="true">{side === 'w' ? '♔' : '♚'}</span>
        <span className="sdl-player-n">{nameOf(id)}</span>
        {id === myId && <span className="sdl-you">{tr("You")}</span>}
      </span>
      {clocks && (
        <span className={`sdl-g-clock${active ? ' is-on' : ''}${ms != null && ms < 20000 ? ' is-low' : ''}`} aria-label={tr("Time left")}>{fmtClock(ms)}</span>
      )}
    </div>
  );
}

export function DuelGameBoard({ game, myId, send, code, boardSize, isDesktop, resizeProps }) {
  const mySide = game.white === myId ? 'w' : game.black === myId ? 'b' : null;
  const [pending, setPending] = useState(null);       // my move, until the server answers
  const sansKey = game.sans.length;
  useEffect(() => { setPending(null); }, [sansKey]);

  const onDrop = (from, to, promotion) => {
    if (!mySide || game.status !== 'active' || game.turn !== mySide || pending) return false;
    const c = new Chess(game.fen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { mv = null; }
    if (!mv) return false;
    setPending({ fen: c.fen(), last: { from: mv.from, to: mv.to } });
    send('duelGame', { roomCode: code, action: 'move', from, to, promotion: mv.promotion || undefined })
      .then(r => { if (!r?.ok) setPending(null); });
    return true;
  };

  const bottom = mySide || 'w';
  const shownFen = pending ? pending.fen : game.fen;
  const size = boardSize;

  return (
    <div className="sdl-board sdl-g-board" style={isDesktop ? { width: size } : undefined}>
        <Chessboard
          position={shownFen}
          boardWidth={size}
          orientation={bottom === 'w' ? 'white' : 'black'}
          draggable={!!mySide && game.status === 'active' && game.turn === mySide && !pending}
          onDrop={onDrop}
          lastMove={pending ? pending.last : game.lastMove}
          coordinatesInside
          desktopHeightRatio={1}
        {...resizeProps}
          coordinateScale={size > 700 ? 0.38 : size > 480 ? 0.48 : 0.7}
        />
    </div>
  );
}

export function DuelGamePanel({ game, clocks, myId, nameOf, picOf, canLead, send, code, flash }) {
  const mySide = game.white === myId ? 'w' : game.black === myId ? 'b' : null;
  // Like the board: my side (White for watchers) at the bottom, the other on top.
  const bottom = mySide || 'w';
  const top = bottom === 'w' ? 'b' : 'w';
  const idOf = s => (s === 'w' ? game.white : game.black);
  const strip = (s) => <Strip id={idOf(s)} side={s} game={game} clocks={clocks} nameOf={nameOf} picOf={picOf} myId={myId} />;
  const listRef = useRef(null);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [game.sans.length]);
  const act = async (action) => {
    const r = await send('duelGame', { roomCode: code, action });
    if (!r?.ok && r?.error) flash(tr(r.error));
  };
  const offeredToMe = game.drawOffer && mySide && game.drawOffer !== myId;
  const iOffered = game.drawOffer === myId;
  const rows = [];
  for (let i = 0; i < game.sans.length; i += 2) rows.push([i / 2 + 1, game.sans[i], game.sans[i + 1]]);

  return (
    <div className="sdl-g">
      <div className="sdl-pz-head">
        <span className="sdl-pz-title">⚔️ {tr("Room game")}</span>
        <span className="sdl-pz-round">{game.tc.base ? game.tcLabel : tr("No clock")}</span>
      </div>
      {strip(top)}
      <ol className="sdl-g-moves" ref={listRef} aria-label={tr("Moves")}>
        {rows.length === 0 && <li className="sdl-an-hint">{tr("White to play the first move.")}</li>}
        {rows.map(([n, w, b], i) => (
          <li key={n} className="sdl-g-row">
            <span className="sdl-g-n">{n}.</span>
            <span className={`sdl-g-san${!b && i === rows.length - 1 ? ' is-last' : ''}`}>{w}</span>
            <span className={`sdl-g-san${b && i === rows.length - 1 ? ' is-last' : ''}`}>{b || ''}</span>
          </li>
        ))}
      </ol>
      {offeredToMe && (
        <div className="sdl-g-offer" role="alert">
          <span>🤝 {tr("{v0} offers a draw", { v0: nameOf(game.drawOffer) })}</span>
          <span className="sdl-g-offer-btns">
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => act('draw')}>{tr("Accept")}</button>
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => act('decline')}>{tr("Decline")}</button>
          </span>
        </div>
      )}
      {strip(bottom)}
      {game.drawOffer && !mySide && <p className="sdl-an-hint">🤝 {tr("{v0} offered a draw", { v0: nameOf(game.drawOffer) })}</p>}
      {/* One row: Draw · Resign (players) · Stop (host / board holder). Short
          labels so they fit the card; the full wording is the tooltip. */}
      {(mySide || canLead) && (
        <div className="sdl-g-acts">
          {mySide && (
            <>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" data-act="draw" disabled={iOffered || !!offeredToMe}
                onClick={() => act('draw')} title={iOffered ? tr("Draw offered") : tr("Offer draw")}>
                🤝 {iOffered ? tr("Offered") : tr("Draw")}
              </button>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm sdl-del" data-act="resign" title={tr("Resign")}
                onClick={() => { if (window.confirm(tr("Resign this game?"))) act('resign'); }}>🏳 {tr("Resign")}</button>
            </>
          )}
          {canLead && (
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" data-act="stop" title={tr("Stop game")}
              onClick={() => { if (window.confirm(tr("Stop this game for everyone? It still goes onto the board."))) act('abort'); }}>⏹ {tr("Stop")}</button>
          )}
        </div>
      )}
      {!mySide && <p className="sdl-an-hint">{tr("You're watching. When the game ends it goes onto the study board.")}</p>}
    </div>
  );
}

// A pop-up card over the study board. Analyze only for whoever has the board
// (the same shared review as the right panel's "🔍 Analyze game").
export function DuelGameResult({ last, nameOf, onClose, onAnalyze }) {
  const icon = last.reason === 'aborted' ? '⏹' : last.winner ? '🏆' : '🤝';
  const [busy, setBusy] = useState(false);
  const analyze = async () => { setBusy(true); await onAnalyze(); setBusy(false); onClose(); };
  return (
    <div className="sdl-g-result" role="dialog" aria-modal="false" aria-label={tr("Game over")}>
      <div className="sdl-g-result-card">
        <button type="button" className="sdl-chat-x sdl-g-result-x" onClick={onClose} aria-label={tr("Close")}>×</button>
        <span className="sdl-g-result-i" aria-hidden="true">{icon}</span>
        <span className="sdl-g-result-k">{tr("Game over")}</span>
        <b className="sdl-g-result-h">{resultText(last, nameOf)}</b>
        {last.result && last.result !== '*' && <span className="sdl-g-result-s">{last.result}</span>}
        {last.plies > 0 && <p className="sdl-g-result-t">{tr("The game is on the board — go through it together.")}</p>}
        <div className="sdl-g-result-acts">
          {onAnalyze && (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={analyze} disabled={busy}>
              🔍 {tr("Analyze")}
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onClose}>{tr("Close")}</button>
        </div>
      </div>
    </div>
  );
}
