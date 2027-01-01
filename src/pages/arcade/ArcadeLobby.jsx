// FILE: src/pages/arcade/ArcadeLobby.jsx
// Route: /arcade/lobby?game=ttt|bingo
// Choose how to play (Quick Match / Play with Friend / Join), join by code,
// and the waiting room for a joined room. Theme system styles
// (css/arcade-choose.css, shared with ArcadeChoose): no inline styles.

import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { io } from "socket.io-client";
import { SOCKET_URL } from "./arcadeTheme";
import Sidebar from "../../components/Sidebar";
import { useAuth } from "../../contexts/AuthContext";
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arcade-choose.css';

const GAME_META = {
  ttt:   { icon: "⚔️", label: tr("Tic-Tac-Toe"),  route: "/arcade/ttt" },
  bingo: { icon: "🎯", label: tr("Chess Bingo"),   route: "/arcade/bingo" },
};

export default function ArcadeLobby() {
  const navigate = useNavigate();
  const [params]  = useSearchParams();
  const gameType  = params.get("game") || "ttt";
  const meta      = GAME_META[gameType] || GAME_META.ttt;

  const { user } = useAuth();
  function getGuestId() {
    let gid = sessionStorage.getItem('arcade_guest_id');
    if (!gid) { gid = 'guest_' + Math.random().toString(36).slice(2, 9); sessionStorage.setItem('arcade_guest_id', gid); }
    return gid;
  }
  const guestId  = user ? null : getGuestId();
  const userId   = user?._id || user?.id || guestId;
  const username = user?.displayName || user?.username || user?.name || ('Guest_' + (guestId || '').slice(-5));

  const socketRef = useRef(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [screen,  setScreen]  = useState("home"); // home | join | matchmaking | waiting
  const [joinCode, setJoinCode] = useState("");
  const [error,   setError]   = useState("");
  const [roomInfo, setRoomInfo] = useState(null);
  const roomInfoRef = useRef(roomInfo);
  useEffect(() => { roomInfoRef.current = roomInfo; }, [roomInfo]);
  const [readyCount, setReadyCount] = useState(0);
  const [iAmReady, setIAmReady]   = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Connecting to arcade socket (URL hidden for security)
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

    socket.on("connect", () => {
      console.log('[ArcadeLobby] socket connected via', socket.io.engine.transport.name, socket.id);
      setSocketConnected(true);
      setError("");
    });
    socket.on("disconnect", (reason) => {
      console.warn('[ArcadeLobby] socket disconnected', reason);
      setSocketConnected(false);
    });
    socket.on("connect_error", (err) => {
      console.error("[ArcadeLobby] socket connect_error:", err?.message);
      if (!socket.active) {
        setError(tr("Unable to connect to game server ({v0}). Please refresh.", { v0: err?.message || tr("unknown error") }));
      }
    });
    socket.on("connect_timeout", () => {
      setError(tr("Connection timed out. Please refresh."));
    });

    socket.on("room_joined", ({ roomCode, playerNum, gameType: gt, boardSize }) => {
      setRoomInfo(prev => ({ ...prev, roomCode, playerNum, gameType: gt, boardSize }));
      setScreen("waiting");
    });

    socket.on("room_ready", ({ players, roomCode, gameType: gt, boardSize }) => {
      setRoomInfo(prev => ({ ...prev, players, roomCode, gameType: gt, boardSize }));
    });

    socket.on("join_error", ({ message }) => setError(message));

    socket.on("player_ready_update", ({ readyCount: rc }) => setReadyCount(rc));

    socket.on("game_start", ({ roomCode, gameType: gt, boardSize, firstPlayer, gameState, playerNum: pnFromServer, players: srvPlayers }) => {
      const pn = pnFromServer ?? roomInfoRef.current?.playerNum;
      navigate("/arcade/game", {
        state: {
          roomCode, gameType: gt, boardSize, firstPlayer, gameState,
          playerNum: pn,
          username, userId,
          players: srvPlayers || roomInfoRef.current?.players,
        },
      });
    });

    socket.on("opponent_disconnected", () => { setError(tr("Opponent disconnected.")); setScreen("home"); setRoomInfo(null); });

    return () => socket.disconnect();
  }, []);

  const handleJoinRoom = (e) => {
    e?.stopPropagation();
    console.log("[ArcadeLobby] handleJoinRoom", { joinCode, socketId: socketRef.current?.id, connected: socketRef.current?.connected });
    if (!joinCode.trim()) return setError(tr("Enter a room code."));
    setError("");
    const sock = socketRef.current;
    if (!sock?.connected) {
      setError(tr("Connecting to server... Please wait."));
      if (sock) {
        const code = joinCode.trim().toUpperCase();
        sock.once('connect', () => {
          setError("");
          sock.emit("join_room", { roomCode: code, username, userId });
        });
        sock.connect();
      } else {
        setError(tr("Unable to connect. Please refresh the page."));
      }
      return;
    }
    sock.emit("join_room", { roomCode: joinCode.trim().toUpperCase(), username, userId });
  };

  const handleReady = async (e) => {
    e?.stopPropagation();
    let themes = [];
    try {
      const backendUrl = import.meta.env.VITE_API_URL || "";
      const res = await fetch(`${backendUrl}/api/arcade/puzzles/themes`);
      if (res.ok) themes = await res.json();
    } catch {}
    socketRef.current?.emit("player_ready", { roomCode: roomInfo?.roomCode, themes });
    setIAmReady(true);
  };

  const handleCancel = (e) => {
    e?.stopPropagation();
    socketRef.current?.emit("cancel_matchmaking", { userId });
    setScreen("home");
    setRoomInfo(null);
    setIAmReady(false);
    setReadyCount(0);
  };

  const goToSizePicker = (mode, e) => {
    e?.stopPropagation();
    if (!socketRef.current?.connected) {
      setError(tr("Connecting to server..."));
      socketRef.current?.connect();
      const checkInterval = setInterval(() => {
        if (socketRef.current?.connected) {
          clearInterval(checkInterval);
          setError("");
          navigate(meta.route, { state: { mode, username, userId, gameType } });
        }
      }, 300);
      setTimeout(() => {
        clearInterval(checkInterval);
        if (!socketRef.current?.connected) {
          setError(tr("Unable to connect. Please refresh and try again."));
        }
      }, 5000);
      return;
    }
    console.log("[ArcadeLobby] goToSizePicker", { mode, route: meta.route, username, userId, gameType });
    navigate(meta.route, { state: { mode, username, userId, gameType } });
  };

  const handleBackToGames = (e) => {
    e?.stopPropagation();
    navigate("/arcade");
  };

  const handleCopyCode = (e) => {
    e.stopPropagation();
    // Only say "Copied!" when it really was (the browser can refuse access).
    Promise.resolve(navigator.clipboard?.writeText(roomInfo.roomCode))
      .then(() => { if (!navigator.clipboard) throw new Error('no clipboard'); setCopied(true); setTimeout(() => setCopied(false), 2000); })
      .catch(() => {});
  };

  const OPTIONS = [
    { id: 'quick',  icon: '🎲', title: tr("Quick Match"),        desc: tr("Get paired with a random opponent instantly. Pick your board size first."), cta: tr("Play"),   primary: true,  onClick: (e) => goToSizePicker("matchmaking", e) },
    { id: 'create', icon: '🏠', title: tr("Play with Friend"),   desc: tr("Create a private room, pick your board size, then share the code."),        cta: tr("Create"), primary: false, onClick: (e) => goToSizePicker("create", e) },
    { id: 'join',   icon: '🔗', title: tr("Join Friend's Room"), desc: tr("Have a room code? Enter it here to join your friend's game."),               cta: tr("Join"),   primary: false, onClick: () => setScreen("join") },
  ];

  return (
    <div className="ac-shell">
      <Sidebar />
      <main className="ui-page ac-page">
        <div className="ac-wrap">

          {/* Header */}
          <header className="ui-card ac-head">
            <h1 className="ac-title">
              <span className="ac-title-icon" aria-hidden="true">{meta.icon}</span>
              {meta.label}
            </h1>
            <p className="ac-sub">{tr("Choose how you want to play")}</p>
          </header>

          {error && (
            <div className="ac-error" role="alert">
              <span>{error}</span>
              <button type="button" className="ac-error-close" onClick={() => setError("")} aria-label={tr("Close")}>×</button>
            </div>
          )}

          {/* ══ HOME: how to play ══ */}
          {screen === "home" && (
            <>
              <div className="ac-options">
                {OPTIONS.map(o => (
                  <div key={o.id} className="ui-card ac-option">
                    <div className="ac-option-icon" aria-hidden="true">{o.icon}</div>
                    <div className="ac-option-text">
                      <h2 className="ac-option-title">{o.title}</h2>
                      <p className="ac-option-desc">{o.desc}</p>
                    </div>
                    <button type="button" className={`ui-btn ${o.primary ? 'ui-btn-primary' : 'ui-btn-secondary'} ac-option-btn`} onClick={o.onClick}>
                      <span>{o.cta}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                ))}
              </div>
              <div className="ac-leave">
                <button type="button" className="ui-btn ui-btn-ghost" onClick={handleBackToGames}>
                  <span aria-hidden="true">←</span>
                  <span>{tr("Back to Games")}</span>
                </button>
              </div>
            </>
          )}

          {/* ══ JOIN BY CODE ══ */}
          {screen === "join" && (
            <section className="ui-card ac-join">
              <div className="ac-join-icon" aria-hidden="true">🔗</div>
              <h2 className="ac-search-title">{tr("Enter Room Code")}</h2>
              <p className="ac-search-hint">{tr("Your friend's 6-character code")}</p>
              <input
                className={`ac-code-input${joinCode.length === 6 ? ' full' : ''}`}
                value={joinCode}
                onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                onKeyDown={e => e.key === "Enter" && handleJoinRoom()}
                placeholder="A3F9C2"
                maxLength={6}
                autoFocus
                aria-label={tr("Enter Room Code")}
              />
              <div className="ac-join-actions">
                <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setScreen("home")}>
                  {tr("← Back")}
                </button>
                <button type="button" className="ui-btn ui-btn-primary" onClick={handleJoinRoom} disabled={joinCode.length < 6}>
                  {tr("Join Room →")}
                </button>
              </div>
            </section>
          )}

          {/* ══ WAITING ROOM ══ */}
          {screen === "waiting" && roomInfo && (
            <section className="ui-card ac-room">
              <div className="ac-room-head">
                <div className="ac-room-icon" aria-hidden="true">🏰</div>
                <h2 className="ac-room-title">{tr("Room")} {roomInfo.roomCode}</h2>
                <p className="ac-room-line">{meta.label} • {roomInfo.boardSize}×{roomInfo.boardSize}</p>
              </div>

              {roomInfo.playerNum && (
                <div className="ac-share">
                  <p className="ac-share-label">{tr("Room Code")}</p>
                  <div className="ac-code">{roomInfo.roomCode}</div>
                  <button type="button" className={`ui-btn ui-btn-secondary ac-copy${copied ? ' copied' : ''}`} onClick={handleCopyCode}>
                    {copied
                      ? <><span aria-hidden="true">✓</span><span>{tr("Copied!")}</span></>
                      : <><span aria-hidden="true">📋</span><span>{tr("Copy Code")}</span></>}
                  </button>
                </div>
              )}

              <div className="ac-players">
                {[1, 2].map(num => {
                  const player = roomInfo.players?.find(p => p.playerNum === num);
                  const isMe = num === roomInfo.playerNum;
                  const isReady = readyCount >= num;
                  return (
                    <div key={num} className={`ac-player${player ? ' filled' : ''}${player && isReady ? ' ready' : ''}`}>
                      <div className="ac-player-icon" aria-hidden="true">
                        {gameType === "ttt" ? (num === 1 ? "✕" : "○") : (num === 1 ? "🎯" : "⭐")}
                      </div>
                      <div className="ac-player-name">
                        {player ? (player.displayName || player.username) : tr("Waiting for player...")}
                      </div>
                      <div className="ac-player-tag">{isMe ? tr("You") : tr("Player {num}", { num })}</div>
                      {player && isReady && <div className="ac-ready-badge">{tr("✓ READY")}</div>}
                      {!player && <div className="ac-spinner" aria-hidden="true" />}
                    </div>
                  );
                })}
              </div>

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
