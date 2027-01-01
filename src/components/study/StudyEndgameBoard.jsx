// components/study/StudyEndgameBoard.jsx
//
// "Try an endgame" on the Study page: a random endgame from the master-games
// collection on a live board. The chips below pick the material (pawn,
// knight, bishop, …); 🎲 deals another position of the same kind, ↺ starts
// this one again.
//
// The student plays the side to move against Stockfish, right here, until
// the game ends (checkmate, stalemate or a draw). Then they're asked whether
// they want to analyse it:
//   yes -> the same endgame opens on the Endgames page (/study/endgames) with
//          every move of their game already played
//   no  -> another position of the same kind
//
// Data: the same static files the Endgames page uses —
//   GET /api/public/endgames/<family>.json -> [{ id, fen, ... }]
// One family is fetched at a time and kept for this visit.
//
// Styles: css/study.css (.seb-*). The board is the app's shared Chessboard.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import api from '../../api';
import Chessboard from '../Chessboard';
import stockfish from '../../services/stockfishService';
import { t as tr } from '../../i18n/LanguageContext';

const BASE = '/api/public/endgames';
// Stockfish's defence: firm but not perfect, and quick to reply.
const ENGINE = { skill: 12, depth: 12, moveTime: 600 };

// The eight families of the Endgames page, as piece chips.
const FAMILIES = [
  { k: 'pawn',          glyph: '♙',  label: 'Pawn' },
  { k: 'knight',        glyph: '♘',  label: 'Knight' },
  { k: 'bishop',        glyph: '♗',  label: 'Bishop' },
  { k: 'bishop_knight', glyph: '♗♘', label: 'B + N', long: 'Bishop + Knight' },
  { k: 'rook',          glyph: '♖',  label: 'Rook' },
  { k: 'queen',         glyph: '♕',  label: 'Queen' },
  { k: 'queen_rook',    glyph: '♕♖', label: 'Q + R', long: 'Queen + Rook' },
  { k: 'other_mixed',   glyph: '♚',  label: 'Mixed', long: 'Mixed material' },
];

// A position worth showing: parses, and the side to move has a move.
function playable(rec) {
  try {
    return !new Chess(rec.fen).isGameOver();
  } catch {
    return false;
  }
}

// How the game ended, from the student's side.
function outcome(c, me) {
  if (c.isCheckmate()) {
    return c.turn() === me
      ? { kind: 'loss', text: tr('Checkmate — Stockfish won this one.') }
      : { kind: 'win', text: tr('Checkmate — you won!') };
  }
  if (c.isStalemate()) return { kind: 'draw', text: tr('Stalemate — it’s a draw.') };
  if (c.isThreefoldRepetition()) return { kind: 'draw', text: tr('Draw by repetition.') };
  if (c.isInsufficientMaterial()) return { kind: 'draw', text: tr('Draw — not enough pieces left to mate.') };
  return { kind: 'draw', text: tr('Draw by the 50-move rule.') };
}

export default function StudyEndgameBoard() {
  const navigate = useNavigate();
  const cache = useRef({});                         // family -> records
  const gameRef = useRef(null);                     // chess.js game being played
  const runRef = useRef(0);                         // bumps on every new deal: drops stale engine replies
  const [family, setFamily] = useState(() => FAMILIES[Math.floor(Math.random() * FAMILIES.length)].k);
  const [rec, setRec] = useState(null);             // the endgame on the board
  const [fen, setFen] = useState(null);
  const [moves, setMoves] = useState([]);           // [{ from, to, promotion, san }] of this game
  const [lastMove, setLastMove] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState(null);       // { kind, text } once the game is over
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Board width follows its box.
  const boxRef = useRef(null);
  const [boardW, setBoardW] = useState(320);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setBoardW(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const start = useCallback(pick => {
    runRef.current += 1;
    gameRef.current = new Chess(pick.fen);
    setRec(pick);
    setFen(pick.fen);
    setMoves([]);
    setLastMove(null);
    setThinking(false);
    setResult(null);
  }, []);

  const deal = useCallback(async (fam, avoidId) => {
    runRef.current += 1;                            // a pending engine reply is now stale
    setLoading(true);
    setError('');
    try {
      if (!cache.current[fam]) {
        const res = await api.get(`${BASE}/${fam}.json`);
        cache.current[fam] = (Array.isArray(res.data) ? res.data : []).filter(playable);
      }
      const list = cache.current[fam];
      if (!list.length) throw new Error('empty');
      let pick = list[Math.floor(Math.random() * list.length)];
      if (list.length > 1 && pick.id === avoidId) pick = list[(list.indexOf(pick) + 1) % list.length];
      start(pick);
    } catch {
      setError(tr('Could not load endgames. Try again in a moment.'));
    } finally {
      setLoading(false);
    }
  }, [start]);

  useEffect(() => { deal(family); }, [family, deal]);

  // Start the engine early so the first reply isn't slow.
  useEffect(() => {
    if (!stockfish.isReady()) stockfish.init().catch(() => {});
  }, []);

  const me = rec ? rec.fen.split(' ')[1] : 'w';     // the student plays the side to move

  // Play a move on the game; returns the move or null.
  const apply = (from, to, promotion) => {
    const c = gameRef.current;
    let mv = null;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { mv = null; }
    if (!mv) return null;
    setFen(c.fen());
    setMoves(prev => [...prev, { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san }]);
    setLastMove({ from: mv.from, to: mv.to });
    if (c.isGameOver()) setResult(outcome(c, me));
    return mv;
  };

  // Stockfish replies. If the engine can't run, any legal move keeps the game going.
  const reply = async () => {
    const run = runRef.current;
    const c = gameRef.current;
    setThinking(true);
    let uci = null;
    try {
      if (!stockfish.isReady()) await stockfish.init();
      const r = await stockfish.getBestMove(c.fen(), ENGINE);
      uci = r?.bestMove || null;
    } catch { uci = null; }
    if (run !== runRef.current) return;             // a new position was dealt meanwhile
    setThinking(false);
    if (uci && apply(uci.slice(0, 2), uci.slice(2, 4), uci.slice(4, 5) || undefined)) return;
    const legal = c.moves({ verbose: true });
    if (legal.length) { const m = legal[Math.floor(Math.random() * legal.length)]; apply(m.from, m.to, m.promotion); }
  };

  const onDrop = (from, to, promotion) => {
    const c = gameRef.current;
    if (!c || loading || thinking || result || c.turn() !== me) return false;
    if (!apply(from, to, promotion)) return false;
    if (!c.isGameOver()) reply();
    return true;
  };

  const analyse = () => {
    const handOver = moves.map(({ from, to, promotion }) => ({ from, to, promotion }));
    navigate(`/study/endgames?family=${rec.family || family}`, { state: { openEndgame: { id: rec.id, moves: handOver } } });
  };

  const orientation = me === 'b' ? 'black' : 'white';

  // The game so far as numbered rows: 12. Kd4 Kc6 (a row starting on Black's
  // move shows "12. … Kc6").
  const rows = [];
  if (rec) {
    let no = Number(rec.fen.split(' ')[5]) || 1;
    let i = 0;
    if (me === 'b' && moves.length) { rows.push([no, '…', moves[0].san]); i = 1; no += 1; }
    for (; i < moves.length; i += 2, no += 1) rows.push([no, moves[i].san, moves[i + 1]?.san || '']);
  }
  const note = thinking
    ? tr('Stockfish is thinking…')
    : moves.length === 0
      ? (me === 'w' ? tr('You play White — make your move.') : tr('You play Black — make your move.'))
      : tr('Your move — play it out to the end.');

  return (
    <section className="ui-card seb" aria-labelledby="seb-title">
      <div className="seb-in">
        <header className="seb-head">
          <h2 id="seb-title" className="seb-title">{tr("🏁 Try an endgame")}</h2>
          <div className="seb-tools">
            <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm seb-tool"
                    onClick={() => rec && start(rec)} disabled={loading || !rec || moves.length === 0}
                    title={tr("Start this position again")} aria-label={tr("Start this position again")}>
              ↺
            </button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm seb-deal"
                    onClick={() => deal(family, rec?.id)} disabled={loading}
                    title={tr("Another position")}>
              🎲 {tr("Another")}
            </button>
          </div>
        </header>

        <div ref={boxRef} className="seb-board">
          {fen && (
            <Chessboard
              position={fen}
              boardWidth={boardW}
              orientation={orientation}
              draggable={!loading && !thinking && !result}
              onDrop={onDrop}
              lastMove={lastMove}
              resizable={false}
              fullBleed={false}
              coordinatesInside
            />
          )}
          {loading && <div className="seb-veil"><span className="ui-spinner" aria-label={tr("Loading")} /></div>}
          {result && !loading && (
            <div className="seb-veil">
              <div className="seb-over" role="dialog" aria-labelledby="seb-over-t" data-kind={result.kind}>
                <span className="seb-over-icon" aria-hidden="true">{result.kind === 'win' ? '🏆' : result.kind === 'loss' ? '♚' : '🤝'}</span>
                <p id="seb-over-t" className="seb-over-title">{result.text}</p>
                <p className="seb-over-q">{tr("Want to analyze this game?")}</p>
                <div className="seb-over-btns">
                  <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={analyse}>
                    🔍 {tr("Analyze it")}
                  </button>
                  <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => deal(family, rec?.id)}>
                    🎲 {tr("Next position")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {error ? (
          <p className="ui-alert ui-alert-error seb-note" role="alert">{error}</p>
        ) : (
          <p className={thinking ? 'seb-note is-thinking' : 'seb-note'} aria-live="polite">{result ? result.text : note}</p>
        )}

        <ol className={rows.length ? 'seb-moves' : 'seb-moves is-empty'} aria-label={tr("Moves")}>
          {rows.length === 0 && <li className="seb-moves-empty">{tr("Your moves will show here.")}</li>}
          {rows.map(([no, a, b]) => (
            <li key={no} className="seb-move"><span className="seb-move-no">{no}.</span><span>{a}</span><span>{b}</span></li>
          ))}
        </ol>

        <div className="seb-pieces" role="radiogroup" aria-label={tr("Endgame type")}>
          {FAMILIES.map(f => (
            <button key={f.k} type="button" role="radio" aria-checked={family === f.k}
                    className={family === f.k ? 'seb-piece is-on' : 'seb-piece'}
                    onClick={() => (family === f.k ? deal(f.k, rec?.id) : setFamily(f.k))}
                    title={tr(f.long || f.label)} aria-label={tr(f.long || f.label)}>
              <span className="seb-piece-g" aria-hidden="true">{f.glyph}</span>
              <span className="seb-piece-l">{tr(f.label)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
