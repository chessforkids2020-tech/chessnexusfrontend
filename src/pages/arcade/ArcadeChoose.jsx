// FILE: src/pages/arcade/ArcadeChoose.jsx
// Shared "choose board size → find opponent / private room" screen for the
// two arcade games. TTTChoose (/arcade/ttt) and BingoChoose (/arcade/bingo)
// were two 880-line copies of the same page that differed only in the game
// name, icons and texts; both now render this with their own `game`.
//
// Screens: pick (board size) → matchmaking (searching) | waiting (room).
// Styled with the theme system (css/arcade-choose.css): no inline styles.

import { useState, useEffect, useRef } from "react";
import PlayerName from "../../components/PlayerName";
import { useNavigate, useLocation } from "react-router-dom";
import { io } from "socket.io-client";
import { SOCKET_URL, BOARD_SIZES } from "./arcadeTheme";
import { useAuth } from "../../contexts/AuthContext";
import Sidebar from "../../components/Sidebar";
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arcade-choose.css';

// Per-game texts and icons. Strings are the same ones the two old pages used,
// so their translations still apply.
const GAMES = {
  ttt: {
    tag: 'TTTChoose',
    icon: '⚔️',
    title: () => tr("Chess Tic-Tac-Toe"),
    subQuick: "Quick Match — Find an opponent and claim your squares",
    subCreate: "Create Private Room — Invite a friend to battle",
    pickTitle: () => tr("Choose Your Battlefield"),
    modeLine: () => tr("⚔️ Tic-Tac-Toe •"),
    playerIcons: ['✕', '○'],
    freeCenter: false,
  },
  bingo: {
    tag: 'BingoChoose',
    icon: '🎯',
    title: () => tr("Chess Bingo"),
    subQuick: "Quick Match — Test your puzzle knowledge and mark your card",
    subCreate: "Create Private Room — Challenge a friend to bingo",
    pickTitle: () => tr("Choose Your Bingo Card Size"),
    modeLine: () => tr("🎯 Chess Bingo •"),
    playerIcons: ['🎯', '⭐'],
    // Bingo cards with an odd size have a free ★ square in the middle.
    freeCenter: true,
  },
};

function getGuestId() {
  let gid = sessionStorage.getItem('arcade_guest_id');
  if (!gid) { gid = 'guest_' + Math.random().toString(36).slice(2, 9); sessionStorage.setItem('arcade_guest_id', gid); }
  return gid;
}

export default function ArcadeChoose({ game }) {
  const G = GAMES[game];
  const navigate  = useNavigate();
  const { state } = useLocation();
  const { user } = useAuth();
  const guestId  = user ? null : getGuestId();
  const username = state?.username || user?.displayName || user?.username || user?.name || ('Guest_' + (guestId || '').slice(-5));
  const userId   = state?.userId   || user?._id || user?.id || guestId;
  const mode     = state?.mode     || "matchmaking"; // "matchmaking" | "create"

  const socketRef    = useRef(null);
  const [boardSize, setBoardSize]   = useState(3);
  const [screen, setScreen]         = useState("pick"); // pick | matchmaking | waiting
  const [error, setError]           = useState("");
  const [roomInfo, setRoomInfo]     = useState(null);
  const roomInfoRef = useRef(roomInfo);
  useEffect(() => { roomInfoRef.current = roomInfo; }, [roomInfo]);
  const [readyCount, setReadyCount] = useState(0);
  const [iAmReady, setIAmReady]     = useState(false);
  const [copied, setCopied]         = useState(false);

  useEffect(() => {
    const socket = io(`${SOCKET_URL}/arcade`, {
      auth: { token: localStorage.getItem("authToken") || localStorage.getItem("token") || "" },
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 10,
      timeout: 30000,
      upgrade: true,
    });
    socketRef.current = socket;
    socket.on('connect', () => { console.log(`[${G.tag}] socket connected via`, socket.io.engine.transport.name, socket.id); });
    socket.on("connect_error", (err) => {
      console.error(`[${G.tag}] socket connect_error:`, err);
      setError(tr("Connection error: {v0}. Retrying...", { v0: err?.message || String(err) }));
    });
    socket.on("connect_timeout", () => {
      console.error(`[${G.tag}] socket connect_timeout`);
      setError(tr("Connection timed out. Please refresh."));
    });

    // Room created (create mode)
    socket.on("room_created", ({ roomCode, playerNum, boardSize: bs }) => {
      setRoomInfo({ roomCode, playerNum, boardSize: bs, gameType: game, players: [{ username, playerNum }] });
      setScreen("waiting");
    });

    // Match found (matchmaking mode)
    socket.on("match_found", ({ roomCode, boardSize: bs, players }) => {
      setRoomInfo(prev => ({ ...prev, roomCode, boardSize: bs, gameType: game, players }));
      setScreen("waiting");
    });

    socket.on("your_player_num", ({ playerNum }) => {
      setRoomInfo(prev => ({ ...prev, playerNum }));
    });

    socket.on("matchmaking_waiting", () => setScreen("matchmaking"));

    socket.on("matchmaking_cancelled", () => setScreen("pick"));

    socket.on("room_ready", ({ players, roomCode, boardSize: bs }) => {
      setRoomInfo(prev => ({ ...prev, players, roomCode, boardSize: bs }));
    });

    socket.on("player_ready_update", ({ readyCount: rc }) => setReadyCount(rc));

    socket.on("join_error",  ({ message }) => setError(message));

    socket.on("game_start", ({ roomCode, boardSize: bs, firstPlayer, gameState, playerNum: pnFromServer, players: srvPlayers }) => {
      const pn = pnFromServer ?? roomInfoRef.current?.playerNum;
      navigate("/arcade/game", {
        state: {
          roomCode, gameType: game, boardSize: bs,
          firstPlayer, gameState,
          playerNum: pn,
          username, userId,
          players: srvPlayers || roomInfoRef.current?.players,
        },
      });
    });

    socket.on("opponent_disconnected", () => { setError(tr("Opponent disconnected.")); setScreen("pick"); setRoomInfo(null); });

    return () => socket.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const emitStart = (sock) => {
    if (mode === "matchmaking") sock.emit("join_matchmaking", { gameType: game, boardSize, username, userId });
    else sock.emit("create_room", { gameType: game, boardSize, username, userId });
  };

  const handleStart = (e) => {
    e.stopPropagation();
    const sock = socketRef.current;
    if (!sock?.connected) {
      setError(tr("Connecting to server..."));
      if (sock) {
        sock.once('connect', () => { setError(""); emitStart(sock); });
        sock.connect();
      }
      return;
    }
    emitStart(sock);
  };

  const handleReady = (e) => {
    e.stopPropagation();
    // The server picks the puzzles/themes itself — just mark ready.
    socketRef.current?.emit("player_ready", { roomCode: roomInfo?.roomCode, themes: [] });
    setIAmReady(true);
  };

  const handleCancel = (e) => {
    e?.stopPropagation();
    socketRef.current?.emit("cancel_matchmaking", { userId });
    setScreen("pick");
    setRoomInfo(null);
    setIAmReady(false);
    setReadyCount(0);
  };

  const handleCopyCode = (e) => {
    e.stopPropagation();
    // Only say "Copied!" when it really was: the browser can refuse clipboard
    // access (permission, insecure page), which used to throw an error here.
    Promise.resolve(navigator.clipboard?.writeText(roomInfo.roomCode))
      .then(() => { if (!navigator.clipboard) throw new Error('no clipboard'); setCopied(true); setTimeout(() => setCopied(false), 2000); })
      .catch(() => {});
  };

  const handleBack = (e) => {
    e.stopPropagation();
    navigate(`/arcade/lobby?game=${game}`);
  };

  return (
    <div className="ac-shell">
      <Sidebar />
      <main className="ui-page ac-page">
        <div className="ac-wrap">

          {/* Header */}
          <header className="ui-card ac-head">
            <h1 className="ac-title">
              <span className="ac-title-icon" aria-hidden="true">{G.icon}</span>
              {G.title()}
            </h1>
            <p className="ac-sub">{mode === "matchmaking" ? G.subQuick : G.subCreate}</p>
          </header>

          {error && (
            <div className="ac-error" role="alert">
              <span>{error}</span>
              <button type="button" className="ac-error-close" onClick={() => setError("")} aria-label={tr("Close")}>×</button>
            </div>
          )}

          {/* ══ PICK SIZE ══ */}
          {screen === "pick" && (
            <>
              <section className="ui-card ac-pick">
                <h2 className="ac-section-title">{G.pickTitle()}</h2>
                <div className="ac-sizes">
                  {BOARD_SIZES.map(({ s, label, tag }) => {
                    const on = boardSize === s;
                    return (
                      <div key={s} className={`ac-size${on ? ' on' : ''}`}>
                        <div className="ac-size-label">{label}</div>
                        <span className="ac-size-tag">{tag}</span>
                        <div className="ac-preview" data-size={s} aria-hidden="true">
                          {Array.from({ length: s * s }).map((_, i) => {
                            const isCenter = G.freeCenter && s % 2 === 1 && i === Math.floor(s * s / 2);
                            return <span key={i} className={`ac-cell${isCenter ? ' free' : ''}`}>{isCenter ? '★' : ''}</span>;
                          })}
                        </div>
                        {/* The Select button is the only clickable part of the card. */}
                        <button
                          type="button"
                          className={`ui-btn ui-btn-sm ui-btn-block ac-size-btn ${on ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                          onClick={() => setBoardSize(s)}
                          aria-pressed={on}
                        >
                          {on ? (
                            <>
                              <span className="ac-btn-full">✓ Selected</span>
                              {/* Phones: the button is too narrow for the words. */}
                              <span className="ac-btn-short" aria-hidden="true">✓</span>
                            </>
                          ) : "Select"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="ac-actions">
                <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block ac-start" onClick={handleStart}>
                  <span>{mode === "matchmaking" ? "🎲 Find Opponent" : "🏠 Create Room"}</span>
                  <span aria-hidden="true">→</span>
                </button>
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-block" onClick={handleBack}>
                  {tr("← Back to Game Selection")}
                </button>
              </div>
            </>
          )}

          {/* ══ MATCHMAKING ══ */}
          {screen === "matchmaking" && (
            <section className="ui-card ac-search">
              <div className="ac-radar" aria-hidden="true">
                <span className="ac-ring" />
                <span className="ac-ring ac-ring--2" />
                <span className="ac-radar-icon">{G.icon}</span>
              </div>
              <h2 className="ac-search-title">{tr("Finding Opponent...")}</h2>
              <p className="ac-search-line">{G.modeLine()} {boardSize}×{boardSize}</p>
              <p className="ac-search-hint">{tr("Matching with someone on the same board size")}</p>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={handleCancel}>
                {tr("Cancel Search")}
              </button>
            </section>
          )}

          {/* ══ WAITING ROOM ══ */}
          {screen === "waiting" && roomInfo && (
            <section className="ui-card ac-room">
              <div className="ac-room-head">
                <div className="ac-room-icon" aria-hidden="true">🏰</div>
                <h2 className="ac-room-title">{tr("Room")} {roomInfo.roomCode}</h2>
                <p className="ac-room-line">{G.modeLine()} {roomInfo.boardSize}×{roomInfo.boardSize}</p>
              </div>

              {/* Share code — for the room creator */}
              {roomInfo.playerNum === 1 && (
                <div className="ac-share">
                  <p className="ac-share-label">{tr("Share this code with your friend")}</p>
                  <div className="ac-code">{roomInfo.roomCode}</div>
                  <button type="button" className={`ui-btn ui-btn-secondary ac-copy${copied ? ' copied' : ''}`} onClick={handleCopyCode}>
                    {copied
                      ? <><span aria-hidden="true">✓</span><span>{tr("Copied!")}</span></>
                      : <><span aria-hidden="true">📋</span><span>{tr("Copy Room Code")}</span></>}
                  </button>
                </div>
              )}

              {/* Players */}
              <div className="ac-players">
                {[1, 2].map(num => {
                  const p = roomInfo.players?.find(pl => pl.playerNum === num);
                  const isMe = num === roomInfo.playerNum;
                  const isReady = readyCount >= num;
                  return (
                    <div key={num} className={`ac-player${p ? ' filled' : ''}${p && isReady ? ' ready' : ''}`}>
                      <div className="ac-player-icon" aria-hidden="true">{G.playerIcons[num - 1]}</div>
                      <div className="ac-player-name">
                        {p ? <PlayerName displayName={p.displayName} username={p.username} /> : tr("Waiting for player...")}
                      </div>
                      <div className="ac-player-tag">{isMe ? tr("You") : tr("Player {num}", { num })}</div>
                      {p && isReady && <div className="ac-ready-badge">{tr("✓ READY")}</div>}
                      {!p && <div className="ac-spinner" aria-hidden="true" />}
                    </div>
                  );
                })}
              </div>

              {/* Ready */}
              {roomInfo.players?.length === 2 ? (
                <div className="ac-ready">
                  {!iAmReady ? (
                    <button type="button" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block ac-ready-btn" onClick={handleReady}>
                      <span aria-hidden="true">✅</span>
                      <span>{tr("I'm Ready!")}</span>
                    </button>
                  ) : (
                    <div className="ac-ready-done">
                      <div className="ac-ready-text">{tr("✅ You're ready!")}</div>
                      <progress className="ac-progress" value={readyCount} max={2} />
                    </div>
                  )}
                  <p className="ac-ready-count">{readyCount}{tr("/2 players ready")}</p>
                </div>
              ) : (
                <div className="ac-wait">
                  <div>{tr("⏳ Waiting for opponent to join...")}</div>
                  <div className="ac-spinner ac-spinner--lg" aria-hidden="true" />
                </div>
              )}

              <div className="ac-leave">
                <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={handleCancel}>
                  {tr("← Leave Room")}
                </button>
              </div>
            </section>
          )}

        </div>
      </main>
    </div>
  );
}
