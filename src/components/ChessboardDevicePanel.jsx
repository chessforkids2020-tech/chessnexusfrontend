// components/ChessboardDevicePanel.jsx
// Settings → Chessboard tab. Connects a physical ChessNexus smart board to this
// account: the board shows a 6-digit code on its screen, the user types it here.
// Once connected, the board's puzzles count on this account (rating, history).
// SALES OPEN (2026-12-03): the board is on sale, so the showcase says "Now
// available" and every logged-in user can enter their board's code. Guest
// accounts see the showcase only (a board must belong to a real account).
//
// Modern theme: ui-card / ui-input / ui-btn / ui-badge (css/ui.css), laid out
// by css/chessboard-panel.css (cb-*).
// Order follows what the user needs next:
//   no board yet → showcase, connect form, play accounts
//   has a board  → my boards, play accounts, connect another, showcase last
import React, { useEffect, useState, useCallback, useRef } from 'react';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import { t as tr } from '../i18n/LanguageContext';
import '../css/chessboard-panel.css';

const FEATURES = [
  ['💡', 'Lights show the way', 'Squares light up to show where pieces go and which moves to play.'],
  ['🔊', 'Talks to your child', 'A friendly voice says what to do — "White king, e one" — so kids learn without staring at a screen.'],
  ['♟', 'Feels every move', 'Sensors under each square detect your moves and check the pieces are set up right.'],
  ['🧩', 'Your ChessNexus puzzles', 'Healthy Mix, Daily puzzle, themes and rated puzzles — every solve counts on your account.'],
  ['🤖', 'Play on a real board', 'Play Stockfish at eight levels or a friend across the same board. Those games are saved to your account to analyse later. Lichess games stay on Lichess.'],
  ['📱', 'Simple touch menu', 'A small built-in touchscreen to pick what to play. Connect once with a 6-digit code.'],
];

function BoardShowcase({ compact }) {
  return (
    <section className="ui-card cb-showcase" aria-labelledby="cb-showcase-title">
      <div className="cb-hero">
        <span className="ui-badge cb-now">{tr("Now available")}</span>
        <h2 id="cb-showcase-title" className="cb-hero-title">{tr("♟ The ChessNexus Smart Chessboard")}</h2>
        <p className="ui-text cb-hero-text">
          {tr("A real chessboard that lights up, talks and senses every piece — screen-free chess training for kids, connected to their ChessNexus account and coach.")}
        </p>
      </div>
      <ul className="cb-features">
        {FEATURES.map(([icon, title, text]) => (
          <li key={title} className="cb-feature">
            <span className="cb-feature-icon" aria-hidden="true">{icon}</span>
            <span className="cb-feature-title">{tr(title)}</span>
            <span className="cb-feature-text">{tr(text)}</span>
          </li>
        ))}
      </ul>
      {!compact && (
        <p className="ui-text-small cb-showcase-foot">
          {tr("Got your board? Switch it on and type the 6-digit code from its screen below.")}
        </p>
      )}
    </section>
  );
}

// "Sign in to play": the two places the board can play, side by side. ChessNexus is
// the board itself (paired with the code below). Lichess is a login on the player's
// own Lichess account, so the board can play random games and tournaments there.
// Lichess only allows rapid and classical games from a board.
function LichessCard() {
  const [st, setSt] = useState({ loading: true, connected: false, username: '', expired: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const finishedLogin = useRef(false);

  const load = useCallback(() => {
    api.get('/api/lichess/status')
      .then(r => setSt({ loading: false, ...r.data }))
      .catch(() => setSt(s0 => ({ ...s0, loading: false })));
  }, []);

  useEffect(() => {
    // Lichess sends the player back here with ?code=...&state=... after they allow it.
    const q = new URLSearchParams(window.location.search);
    const code = q.get('code');
    const state = q.get('state');
    const denied = q.get('error');
    if ((code && state || denied) && !finishedLogin.current) {
      finishedLogin.current = true;
      const clean = () => window.history.replaceState({}, '', `${window.location.pathname}?tab=chessboard`);
      if (denied) { clean(); setErr(tr('Lichess login was cancelled.')); load(); return; }
      setBusy(true);
      api.post('/api/lichess/callback', { code, state })
        .then(() => { setErr(''); })
        .catch(e => setErr(e.response?.data?.message || tr('Could not connect Lichess. Please try again.')))
        .finally(() => { clean(); setBusy(false); load(); });
      return;
    }
    load();
  }, [load]);

  const connect = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await api.post('/api/lichess/connect', { redirectUri: `${window.location.origin}/settings?tab=chessboard` });
      window.location.href = r.data.url;     // off to Lichess; it returns here
    } catch (e) {
      setErr(e.response?.data?.message || tr('Could not start the Lichess login.'));
      setBusy(false);
    }
  };
  const disconnect = async () => {
    if (!window.confirm(tr('Disconnect Lichess? The board will stop playing on your Lichess account.'))) return;
    setBusy(true);
    try { await api.delete('/api/lichess'); } catch { /* shown by reload */ }
    setBusy(false);
    load();
  };

  const connected = st.connected;
  return (
    <li className="cb-account" data-on={connected || undefined}>
      <div className="cb-account-head">
        <span className="cb-account-icon" aria-hidden="true">♞</span>
        <h3 className="cb-account-name">Lichess</h3>
        {connected && <span className="ui-badge ui-badge-success">✓ {tr('Connected')}</span>}
      </div>
      <p className="ui-text-small cb-account-text">
        {connected
          ? <>{tr('Signed in as')} <b className="cb-strong">{st.username}</b>. {tr('On the board: Play > Lichess online.')}</>
          : tr('Play random opponents and tournaments on Lichess from your board. Rapid and classical games.')}
      </p>
      {st.expired && <p className="ui-alert ui-alert-warning">{tr('Your Lichess login expired. Please connect again.')}</p>}
      {err && <p className="ui-alert ui-alert-error" role="alert">{err}</p>}
      <div className="cb-account-actions">
        {connected ? (
          <button type="button" onClick={disconnect} disabled={busy} className="ui-btn ui-btn-ghost ui-btn-sm">
            {tr('Disconnect Lichess')}
          </button>
        ) : (
          <button type="button" onClick={connect} disabled={busy || st.loading} className="ui-btn ui-btn-primary ui-btn-sm">
            {busy && <span className="ui-spinner" aria-hidden="true" />}
            {busy ? tr('Connecting…') : tr('Connect Lichess')}
          </button>
        )}
      </div>
    </li>
  );
}

function PlayAccounts({ boards }) {
  const paired = boards.length > 0;
  return (
    <section className="ui-card" aria-labelledby="cb-play-title">
      <div className="ui-card-body">
        <div className="ui-card-header">
          <h2 id="cb-play-title" className="ui-card-title">{tr("Sign in to play")}</h2>
          <p className="ui-text-small">{tr("Choose where the board plays. You can use either one.")}</p>
        </div>
        <ul className="cb-accounts">
          <li className="cb-account" data-on={paired || undefined}>
            <div className="cb-account-head">
              <span className="cb-account-icon" aria-hidden="true">♟</span>
              <h3 className="cb-account-name">ChessNexus</h3>
              {paired && <span className="ui-badge ui-badge-success">✓ {tr('Connected')}</span>}
            </div>
            <p className="ui-text-small cb-account-text">
              {paired
                ? tr('Your board is connected. Puzzles, Stockfish and friends count on your account.')
                : tr('Connect your board with the 6-digit code above to play puzzles, Stockfish and friends.')}
            </p>
          </li>
          <LichessCard />
        </ul>
      </div>
    </section>
  );
}

function timeAgo(d) {
  if (!d) return tr('never');
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return tr('just now');
  if (s < 3600) return tr("{v0} min ago", { v0: Math.floor(s / 60) });
  if (s < 86400) return tr("{v0} h ago", { v0: Math.floor(s / 3600) });
  return new Date(d).toLocaleDateString();
}

// "123456" → "123 456", matching how the board shows it
const formatCode = (digits) => (digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits);

function ConnectForm({ onPaired, another }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const digits = code.replace(/\D/g, '');

  const pair = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    if (digits.length !== 6) { setError(tr('Enter the 6-digit code shown on the board.')); return; }
    setBusy(true);
    try {
      await api.post('/api/board/pair', { code: digits });
      setSuccess(tr('Board connected! It is now showing your menu.'));
      setCode('');
      onPaired();
    } catch (err) {
      setError(err.response?.data?.message || tr('Could not connect. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="ui-card" aria-labelledby="cb-connect-title">
      <div className="ui-card-body">
        <div className="ui-card-header">
          <h2 id="cb-connect-title" className="ui-card-title">
            {another ? tr("Connect another board") : tr("♟ Connect your ChessNexus board")}
          </h2>
          <p className="ui-text-small">
            {tr("Switch on the board. Its screen shows a 6-digit code — type it below. Puzzles solved on the board then count on this account, just like on the website.")}
          </p>
        </div>

        <form onSubmit={pair} className="cb-connect">
          <ol className="cb-steps" aria-label={tr("How to connect")}>
            <li><span className="cb-step-num">1</span>{tr("Switch on the board")}</li>
            <li><span className="cb-step-num">2</span>{tr("Find the code on its screen")}</li>
            <li><span className="cb-step-num">3</span>{tr("Type it here")}</li>
          </ol>
          <div className="cb-code-row">
            <input
              value={code}
              onChange={e => setCode(formatCode(e.target.value.replace(/\D/g, '').slice(0, 6)))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123 456"
              aria-label={tr("Board code")}
              aria-invalid={!!error || undefined}
              className="ui-input cb-code"
            />
            <button type="submit" disabled={busy} className="ui-btn ui-btn-primary ui-btn-lg cb-code-btn">
              {busy && <span className="ui-spinner" aria-hidden="true" />}
              {busy ? tr('Connecting…') : tr('Connect board')}
            </button>
          </div>
          {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}
          {success && <p className="ui-alert ui-alert-success" role="status">{success}</p>}
        </form>
      </div>
    </section>
  );
}

function MyBoards({ boards, loading, onRelease, error }) {
  return (
    <section className="ui-card" aria-labelledby="cb-boards-title">
      <div className="ui-card-body">
        <div className="ui-card-header">
          <h2 id="cb-boards-title" className="ui-card-title">{tr("My boards")}</h2>
        </div>
        {error && <p className="ui-alert ui-alert-error cb-boards-error" role="alert">{error}</p>}
        {loading ? (
          <p className="ui-text-small cb-loading"><span className="ui-spinner" aria-hidden="true" /> {tr("Loading…")}</p>
        ) : boards.length === 0 ? (
          <p className="ui-text-small">{tr("No board connected yet.")}</p>
        ) : (
          <ul className="cb-boards">
            {boards.map(b => (
              <li key={b.boardId} className="cb-board">
                <span className="cb-board-icon" aria-hidden="true">♟</span>
                <div className="cb-board-text">
                  <span className="cb-board-name">{b.name}</span>
                  <span className="cb-board-meta">
                    <span className="cb-mono">{b.boardId}</span>
                    {b.fw ? tr(" · fw {fw}", { fw: b.fw }) : ''}
                  </span>
                </div>
                <span className={`ui-badge ${b.online ? 'ui-badge-success' : ''} cb-board-status`}>
                  <span className="cb-dot" data-online={b.online || undefined} aria-hidden="true" />
                  {b.online ? tr('online now') : tr("last seen {v0}", { v0: timeAgo(b.lastSeen) })}
                </span>
                <button type="button" onClick={() => onRelease(b.boardId)} className="ui-btn ui-btn-ghost ui-btn-sm cb-board-btn">
                  {tr("Disconnect")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function ChessboardDevicePanel() {
  const { user } = useAuth();
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.get('/api/board/mine')
      .then(r => setBoards(r.data.boards || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const release = async (boardId) => {
    if (!window.confirm(tr('Disconnect this board from your account? It will show a new code.'))) return;
    setError('');
    try {
      await api.delete(`/api/board/${boardId}`);
      load();
    } catch (err) {
      setError(err.response?.data?.message || tr('Could not disconnect.'));
    }
  };

  // Sales are open: any real account can connect a board. Guests can't.
  if (!user || user.role === 'guest') {
    return (
      <div className="cb-stack">
        <BoardShowcase compact />
        <section className="ui-card">
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">🔒</span>
            <h2 className="ui-empty-title">{tr("♟ Connect your ChessNexus board")}</h2>
            <p className="ui-text-small cb-guest-text">
              {tr("Log in with your ChessNexus account (not a guest account) to connect your board.")}
            </p>
          </div>
        </section>
      </div>
    );
  }

  // Until /api/board/mine answers, we don't know which layout applies — show
  // the boards card loading rather than flashing the wrong one.
  if (loading) {
    return (
      <div className="cb-stack">
        <MyBoards boards={[]} loading onRelease={release} error="" />
      </div>
    );
  }

  return (
    <div className="cb-stack">
      {boards.length > 0 ? (
        <>
          <MyBoards boards={boards} loading={loading} onRelease={release} error={error} />
          <PlayAccounts boards={boards} />
          <ConnectForm onPaired={load} another />
          <BoardShowcase compact />
        </>
      ) : (
        <>
          <BoardShowcase />
          <ConnectForm onPaired={load} />
          <PlayAccounts boards={boards} />
          {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}
