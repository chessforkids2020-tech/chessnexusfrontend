// pages/game/LiveTournamentBoard.jsx — a small board on the Play page that
// follows the TOP game of a live arena tournament, so anyone can spectate.
//
// "Top game" = the game the leader (rank 1) is playing right now. Between
// games the leader is waiting for a pairing, so we fall back to the
// highest-ranked player who IS playing (#2, #3…).
// The board is never left empty: it stays on a game while it is being played
// (no jumping mid-game), switches as soon as that game ends, and if nothing
// else is being played yet it keeps the finished game up with its result.
//
// Data (no socket, plain polling of public routes):
//   GET /api/arenatournament/leaderboard/:id  → ranking        (every 15 s)
//   GET /api/arenatournament/:id/games        → active games   (every 15 s)
//   GET /api/arenatournament/game/:gameId     → fen + clocks   (every 2.5 s)
// Clocks: the stored time is as of lastMoveAt, so the side to move's clock is
// stored − (server now − lastMoveAt); it then ticks down locally.
//
// Styles: css/play.css (pl-live-).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chess } from "chess.js";
import api from "../../api";
import Chessboard from "../../components/Chessboard";
import { t as tr } from "../../i18n/LanguageContext";

const PICK_MS = 15000;
const GAME_MS = 2500;
// Spectating (the "All games" link) is off for everyone until many real
// players are in tournaments. Flip to true to show the link again.
const SHOW_ALL_GAMES = false;

const RESULT = { white_won: "1-0", black_won: "0-1", draw: "½-½" };

// Still marked active, but the side to move ran out of time over 3 s ago
// (an abandoned game the server never ended).
function isOutOfTime(d) {
  if (d?.status !== "active" || !d.lastMoveAt) return false;
  const stm = (d.fen || "").split(" ")[1] === "b" ? d.blackTimeRemaining : d.whiteTimeRemaining;
  const serverNow = d.serverTime ? new Date(d.serverTime).getTime() : Date.now();
  return stm != null && stm - (serverNow - new Date(d.lastMoveAt).getTime()) < -3000;
}

const fmtClock = (ms) => {
  if (ms == null) return "–:––";
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
};

// Last move from the SAN list, replayed from the start position.
function lastMoveOf(startFen, moves) {
  if (!Array.isArray(moves) || moves.length === 0) return null;
  try {
    const g = new Chess(startFen || undefined);
    let mv = null;
    for (const san of moves) mv = g.move(san);
    return mv ? { from: mv.from, to: mv.to } : null;
  } catch {
    return null;
  }
}

export default function LiveTournamentBoard({ tournament, boardSize = 232 }) {
  const navigate = useNavigate();
  const tid = tournament?._id;
  const [pick, setPick] = useState(null);       // { gameId, rank: {white, black} }
  const [game, setGame] = useState(null);       // /game/:id payload
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const offsetRef = useRef(0);                  // server clock − local clock
  const fetchedAtRef = useRef(0);
  const followRef = useRef({ gameId: null, active: false }); // the game on the board
  // Games still marked active whose clock has run out (abandoned, never
  // ended by the server): skipped, so the board moves on to a real game.
  const deadRef = useRef(new Set());

  // Choose the top game.
  const choose = useCallback(async () => {
    if (!tid) return;
    try {
      const [lb, gs] = await Promise.all([
        api.get(`/api/arenatournament/leaderboard/${tid}`),
        api.get(`/api/arenatournament/${tid}/games`),
      ]);
      const board = lb.data?.leaderboard || [];
      const all = gs.data?.games || [];
      const active = all.filter((g) => g.status === "active" && !deadRef.current.has(String(g._id)));
      const rankOf = new Map(board.map((p, i) => [String(p.userId), i + 1]));
      // Still being played: stay on it.
      const cur = followRef.current;
      if (cur.gameId && cur.active && active.some((g) => String(g._id) === cur.gameId)) return;
      // Best-ranked first; check each candidate's clock before showing it.
      const ranked = active
        .map((g) => ({ g, r: Math.min(rankOf.get(String(g.whitePlayerId)) || 1e9, rankOf.get(String(g.blackPlayerId)) || 1e9) }))
        .sort((a, b) => a.r - b.r);
      let best = null;
      for (const c of ranked) {
        try {
          const r = await api.get(`/api/arenatournament/game/${c.g._id}`);
          if (isOutOfTime(r.data)) { deadRef.current.add(String(c.g._id)); continue; }
        } catch { /* can't check: show it anyway */ }
        best = c;
        break;
      }
      const rankPair = (g) => ({ white: rankOf.get(String(g.whitePlayerId)) || null, black: rankOf.get(String(g.blackPlayerId)) || null });
      if (!best) {
        // Nothing is being played right now. Keep a finished game that is
        // already on the board; otherwise show the most recent finished game
        // (one with a top-10 player first), so the card is never blank.
        if (cur.gameId) return;
        const lastAt = (g) => new Date(g.finishedAt || g.lastMoveAt || g.startedAt || 0).getTime();
        const over = all
          .filter((g) => g.status === "finished" || deadRef.current.has(String(g._id)))
          .sort((a, b) => lastAt(b) - lastAt(a));
        const top10 = (g) => Math.min(rankOf.get(String(g.whitePlayerId)) || 99, rankOf.get(String(g.blackPlayerId)) || 99) <= 10;
        const recent = over.slice(0, 12).find(top10) || over[0];
        if (!recent) return;
        followRef.current = { gameId: String(recent._id), active: false };
        setPick({ gameId: String(recent._id), rank: rankPair(recent) });
        return;
      }
      followRef.current = { gameId: String(best.g._id), active: true };
      setPick({
        gameId: String(best.g._id),
        rank: rankPair(best.g),
      });
    } catch {
      /* keep whatever is on the board */
    } finally {
      setLoaded(true);
    }
  }, [tid]);

  useEffect(() => {
    choose();
    const id = setInterval(choose, PICK_MS);
    return () => clearInterval(id);
  }, [choose]);

  // Follow the chosen game.
  useEffect(() => {
    if (!pick?.gameId) { setGame(null); return undefined; }
    let alive = true;
    const load = async () => {
      try {
        const r = await api.get(`/api/arenatournament/game/${pick.gameId}`);
        if (!alive) return;
        const d = r.data;
        if (d?.serverTime) offsetRef.current = new Date(d.serverTime).getTime() - Date.now();
        fetchedAtRef.current = Date.now();
        // Out of time for over 3 s but still "active": shown as over
        // (status "timeout": no running clock, a ⏱ chip instead of a result).
        const timedOut = isOutOfTime(d);
        setGame(timedOut ? { ...d, status: "timeout" } : d);
        if (timedOut) deadRef.current.add(pick.gameId);
        followRef.current = { gameId: pick.gameId, active: d?.status === "active" && !timedOut };
        if (timedOut) { choose(); return; }
        // The game has ended: look for the next top game on every poll
        // (every few seconds) until one is found.
        if (d?.status && d.status !== "active") choose();
      } catch { /* keep the last position */ }
    };
    load();
    const id = setInterval(load, GAME_MS);
    return () => { alive = false; clearInterval(id); };
  }, [pick?.gameId, choose]);

  // Local tick for the running clock.
  useEffect(() => {
    if (!game || game.status !== "active") return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [game]);

  const turn = (game?.fen || "").split(" ")[1] === "b" ? "b" : "w";
  const clocks = useMemo(() => {
    if (!game) return { w: null, b: null };
    let w = game.whiteTimeRemaining ?? null;
    let b = game.blackTimeRemaining ?? null;
    if (game.status === "active" && game.lastMoveAt) {
      const serverNow = now + offsetRef.current;
      const spent = Math.max(0, serverNow - new Date(game.lastMoveAt).getTime());
      if (turn === "w" && w != null) w -= spent;
      if (turn === "b" && b != null) b -= spent;
    }
    return { w, b };
  }, [game, now, turn]);

  const lastMove = useMemo(() => lastMoveOf(game?.startFen, game?.moves), [game?.startFen, game?.moves]);

  const name = (tournament?.name || "").replace(/\s*[–-]\s*\d{1,2}\s+\w+\s+\d{4}\s*$/, "").trim();
  const tc = tournament?.timeControl ? `${tournament.timeControl.minutes}+${tournament.timeControl.seconds}` : "";

  // Nothing to show until we know; then a quiet "waiting" card.
  if (!loaded) return null;

  // A plain function, not a component: re-rendering every clock tick must not
  // remount the rows (that would restart their animations).
  const player = (color) => {
    const isW = color === "w";
    const label = isW ? game.whitePlayerUsername : game.blackPlayerUsername;
    const rank = isW ? pick?.rank.white : pick?.rank.black;
    const toMove = game.status === "active" && turn === color;
    const ms = isW ? clocks.w : clocks.b;
    return (
      <div className="pl-live-player" data-to-move={toMove ? "true" : undefined}>
        <span className="pl-live-swatch" data-color={color} aria-hidden="true" />
        <span className="pl-live-name" title={label}>{label}</span>
        {rank ? <span className="pl-live-rank" title={tr("Rank in the tournament")}>#{rank}</span> : null}
        <span className="pl-live-clock" data-low={ms != null && ms < 20000 ? "true" : undefined}
              aria-label={isW ? tr("White's clock") : tr("Black's clock")}>{fmtClock(ms)}</span>
      </div>
    );
  };

  return (
    <aside className="ui-card pl-live" aria-label={tr("Live tournament game")} data-testid="live-board">
      <div className="pl-live-head">
        <span className="pl-live-badge"><span className="pl-live-dot" aria-hidden="true" />{tr("Live")}</span>
        <span className="pl-live-title" title={name}>{name}</span>
        {game && game.status !== "active"
          ? <span className="pl-live-result" title={tr("Game over")}>{RESULT[game.result] || (game.status === "timeout" ? tr("⏱ Time") : tr("Over"))}</span>
          : tc && <span className="pl-live-tc">⏱ {tc}</span>}
      </div>

      {game ? (
        <>
          {player("b")}
          <div className="pl-live-board">
            <Chessboard
              position={game.fen}
              boardWidth={boardSize}
              resizable={false}
              draggable={false}
              showCoordinates={false}
              lastMove={lastMove}
            />
          </div>
          {player("w")}
        </>
      ) : (
        <div className="pl-live-wait">
          <img src="/logo.png" alt="" aria-hidden="true" className="pl-live-wait-logo" width="88" height="76" />
          <p>{tr("Players are being paired — the top game will appear here.")}</p>
        </div>
      )}

      {SHOW_ALL_GAMES && (
        <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm pl-live-more" onClick={() => navigate(`/arenatournament/games/${tid}`)}>
          {tr("All games →")}
        </button>
      )}
    </aside>
  );
}
