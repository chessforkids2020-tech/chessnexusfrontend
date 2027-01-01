import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Chess } from 'chess.js';
import EditableBoard from './EditableBoard';
import SetupControls from './SetupControls';
import { PIECE_SVG_MAP } from './PieceSelector';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/inline-board-editor.css';

const WHITE_PIECES = ['K', 'Q', 'R', 'B', 'N', 'P'];
const BLACK_PIECES = ['k', 'q', 'r', 'b', 'n', 'p'];

// A compact, embeddable board editor for building a FEN inside a form (e.g. the
// coach "Play vs Stockfish" assignment builder). Unlike the full PositionEditor,
// this has NO save-to-study modal and no navigation — it just lets the coach set
// up a position visually and hands the FEN back via onApply. Cheap to drop next
// to any FEN input.
//
// Layout: board on the LEFT, with black pieces above it and white pieces below;
// all other controls (setup + actions) on the RIGHT.

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const BOARD_WIDTH = 224; // compact board; 28px squares

function validatePosition(chess) {
  try {
    const board = chess.board();
    let wk = 0, bk = 0;
    for (const row of board) {
      for (const sq of row) {
        if (!sq) continue;
        if (sq.type === 'k' && sq.color === 'w') wk++;
        if (sq.type === 'k' && sq.color === 'b') bk++;
      }
    }
    if (wk !== 1) return 'White must have exactly 1 king';
    if (bk !== 1) return 'Black must have exactly 1 king';
    return null;
  } catch (e) {
    return e.message || tr('Invalid position');
  }
}

export default function InlineBoardEditor({ initialFen, onApply, onCancel }) {
  const [chess, setChess] = useState(() => {
    const seed = (initialFen || '').trim();
    try { return new Chess(seed || START_FEN, { skipValidation: true }); }
    catch { return new Chess(START_FEN); }
  });
  const [selectedPiece, setSelectedPiece] = useState(undefined); // undefined = drag, null = eraser, string = piece
  // Which way the board faces. EditableBoard already reversed its ranks and
  // files for this, but the value was hardcoded to 'white' — so building a
  // Black-to-move position meant placing every piece mentally inverted.
  const [orientation, setOrientation] = useState('white');
  // Once the user flips manually, stop auto-following the side to move — their
  // choice should not be undone the next time they touch the turn toggle.
  const orientationPinned = useRef(false);
  const flipBoard = useCallback(() => {
    orientationPinned.current = true;
    setOrientation(o => (o === 'white' ? 'black' : 'white'));
  }, []);

  // Face the side to move. Setting up a Black-to-move puzzle from White's view
  // means placing everything upside down, so the board follows the turn toggle
  // until the user overrides it with the Flip button.
  const turn = chess.fen().split(' ')[1] || 'w';
  useEffect(() => {
    if (orientationPinned.current) return;
    setOrientation(turn === 'b' ? 'black' : 'white');
  }, [turn]);

  const handleFenChange = useCallback((newFen) => {
    try { setChess(new Chess(newFen, { skipValidation: true })); } catch { /* ignore malformed intermediate FEN */ }
  }, []);

  const handleClear = () => { try { setChess(new Chess(EMPTY_FEN, { skipValidation: true })); } catch { /* ignore */ } };
  const handleReset = () => setChess(new Chess(START_FEN));

  const validationError = validatePosition(chess);
  const isEraser = selectedPiece === null;

  // A single selectable piece button for the strips above/below the board.
  const pieceBtn = (piece) => {
    const isSelected = selectedPiece === piece;
    return (
      <button
        key={piece}
        type="button"
        title={piece}
        className="ibe-piece"
        aria-pressed={isSelected}
        onClick={() => setSelectedPiece(isSelected ? undefined : piece)}
      >
        <img className="ibe-piece-img" src={PIECE_SVG_MAP[piece]} alt={piece} />
      </button>
    );
  };

  // Same width as the board (BOARD_WIDTH, 224px — set in the CSS as w-56).
  const pieceStrip = (pieces) => (
    <div className="ibe-strip">
      {pieces.map(pieceBtn)}
    </div>
  );

  return (
    <div className="ibe">
      {/* LEFT: black pieces (above) → board → white pieces (below) → eraser */}
      <div className="ibe-col ibe-col-board">
        {pieceStrip(BLACK_PIECES)}

        <div className="ibe-card ibe-board">
          <EditableBoard
            chess={chess}
            selectedPiece={selectedPiece}
            onFenChange={handleFenChange}
            orientation={orientation}
            boardWidth={BOARD_WIDTH}
          />
        </div>

        {pieceStrip(WHITE_PIECES)}

        <button type="button" className="ibe-btn ibe-eraser" aria-pressed={isEraser} onClick={() => setSelectedPiece(null)}>
          {tr("🗑 Eraser Mode")}
        </button>
      </div>

      {/* MIDDLE: Setup panel, directly to the right of the board */}
      <div className="ibe-col ibe-col-setup">
        <div className="ibe-tools">
          <button type="button" className="ibe-btn" onClick={flipBoard} title={tr("Flip the board")}>{tr("⇅ Flip")}</button>
          <button type="button" className="ibe-btn" data-tone="danger" onClick={handleClear}>{tr("🗑 Clear")}</button>
          <button type="button" className="ibe-btn" data-tone="success" onClick={handleReset}>{tr("♞ Start Pos")}</button>
        </div>

        <div className="ibe-card">
          <div className="ibe-label">{tr("Setup")}</div>
          <SetupControls chess={chess} onFenChange={handleFenChange} />
        </div>
      </div>

      {/* RIGHT: FEN, validation, then actions below */}
      <div className="ibe-col ibe-col-fen">
        <div className="ibe-card">
          <div className="ibe-label">{"FEN"}</div>
          <input
            className="ibe-fen"
            aria-label="FEN"
            value={chess.fen()}
            onChange={e => handleFenChange(e.target.value)}
            spellCheck={false}
          />
        </div>

        {validationError && (
          <div className="ibe-error" role="alert">⚠ {validationError}</div>
        )}

        <div className="ibe-actions">
          <button
            type="button"
            className="ibe-apply"
            onClick={() => { if (!validationError) onApply(chess.fen()); }}
            disabled={!!validationError}
          >
            {tr("✓ Use this position")}
          </button>
          <button type="button" className="ibe-cancel" onClick={onCancel}>
            {tr("Cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
