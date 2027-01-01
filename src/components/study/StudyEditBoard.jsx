// components/study/StudyEditBoard.jsx
// The "Edit position" board of the study puzzle page: the same look as the
// real board (the user's board theme, piece set and inside coordinates), with
// drag & drop and little animations so editing feels obvious.
//
//   useBoardEditor({ fen, onFenChange, orientation }) → editor   (./useBoardEditor.js)
//   <StudyEditBoard editor={editor} boardWidth={…} orientation={…} />
//   palette buttons: onPointerDown={editor.paletteDown(piece)}
//
// Tools: editor.tool — undefined = Move (drag pieces), null = Erase, 'Q' etc. =
// place that piece. Any piece can be dragged in any tool: on the board, from
// the palette onto the board, or off the board to remove it. A chosen piece or
// the eraser basket follows the mouse; a placed piece flies from the pointer
// into its square, an erased one arcs into the basket.
//
// Positions and sizes that follow the pointer and the board size are inline
// styles (they are data, not design); everything else is in
// css/study-edit-board.css.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBoardTheme } from '../../contexts/BoardThemeContext';
import { usePieceTheme } from '../../contexts/PieceThemeContext';
import '../../css/study-edit-board.css';
import { FILES, CURSOR_GAP, parsePlacement, pieceCode } from './useBoardEditor';

// One flying piece: animated once with the Web Animations API, then removed.
function Flyer({ f, src, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const base = f.from.size;
    const at = (p, extra = '') => `translate(${p.x - base / 2}px, ${p.y - base / 2}px) scale(${p.size / base})${extra}`;
    let frames;
    let opts;
    if (f.kind === 'trash') {
      // An arc up and over into the basket, spinning and shrinking.
      const mid = { x: (f.from.x + f.to.x) / 2, y: Math.min(f.from.y, f.to.y) - base * 0.9, size: base * 0.7 };
      frames = [
        { transform: at(f.from, ' rotate(0deg)'), opacity: 1 },
        { transform: at(mid, ' rotate(-160deg)'), opacity: 1, offset: 0.55 },
        { transform: at(f.to, ' rotate(-320deg)'), opacity: 0.2 },
      ];
      opts = { duration: 480, easing: 'cubic-bezier(.45,0,.55,1)' };
    } else if (f.kind === 'place') {
      frames = [
        { transform: at(f.from), opacity: 0.85 },
        { transform: at({ ...f.to, size: f.to.size * 1.08 }), opacity: 1, offset: 0.8 },
        { transform: at(f.to), opacity: 1 },
      ];
      opts = { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' };
    } else {
      frames = [
        { transform: at(f.from, ' rotate(0deg)'), opacity: 1 },
        { transform: at(f.to, ' rotate(90deg)'), opacity: 0 },
      ];
      opts = { duration: 260, easing: 'ease-in' };
    }
    const anim = el.animate(frames, { ...opts, fill: 'forwards' });
    anim.onfinish = onDone;
    return () => { anim.onfinish = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <img ref={ref} src={src} alt="" draggable={false} className="peb-fly" style={{ width: f.from.size, height: f.from.size }} />;
}

export default function StudyEditBoard({ editor, boardWidth, orientation = 'white' }) {
  const { theme } = useBoardTheme();
  const { getPieceSrc } = usePieceTheme();
  const map = parsePlacement(editor.fen ?? '');
  const files = orientation === 'black' ? [...FILES].reverse() : [...FILES];
  const ranks = orientation === 'black' ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const sq = boardWidth / 8;
  const labelSize = Math.round(sq * 0.3 * (boardWidth > 560 ? 0.6 : 1));
  const hidden = editor.drag?.from;
  const toolKind = editor.tool === null ? 'erase' : typeof editor.tool === 'string' ? 'piece' : 'move';
  const cursorSize = editor.cursorSize();

  const cells = [];
  ranks.forEach((rank, row) => {
    files.forEach((file, col) => {
      const id = file + rank;
      const light = (FILES.indexOf(file) + rank) % 2 === 0;
      const piece = map[id];
      cells.push(
        <div key={id} className="peb-sq" style={{ backgroundColor: light ? theme.light : theme.dark }}>
          {piece && hidden !== id && (
            <img src={getPieceSrc(pieceCode(piece))} alt="" draggable={false} className="peb-pc" />
          )}
          {col === 0 && (
            <span className="peb-rank" style={{ color: light ? theme.dark : theme.light, fontSize: labelSize }}>{rank}</span>
          )}
          {row === 7 && (
            <span className="peb-file" style={{ color: light ? theme.dark : theme.light, fontSize: labelSize }}>{file}</span>
          )}
        </div>,
      );
    });
  });

  const layer = (
    <>
      {editor.flyers.map((f) => (
        <Flyer key={f.id} f={f} src={getPieceSrc(pieceCode(f.piece))} onDone={() => editor.landed(f.id)} />
      ))}
      {editor.drag && (
        <img src={getPieceSrc(pieceCode(editor.drag.piece))} alt="" draggable={false} className="peb-drag"
             style={{ width: sq, height: sq, transform: `translate(${editor.drag.x - sq / 2}px, ${editor.drag.y - sq / 2}px)` }} />
      )}
      {!editor.drag && editor.pointer && toolKind !== 'move' && (
        <div className="peb-cursor"
             style={{ width: cursorSize, height: cursorSize, transform: `translate(${editor.pointer.x + CURSOR_GAP}px, ${editor.pointer.y + CURSOR_GAP}px)` }}>
          {toolKind === 'piece'
            ? <img src={getPieceSrc(pieceCode(editor.tool))} alt="" draggable={false} className="peb-cursor-pc" />
            : <span key={editor.bump} className={`peb-basket${editor.bump ? ' is-bump' : ''}`} style={{ fontSize: cursorSize * 0.8 }}>🗑️</span>}
        </div>
      )}
    </>
  );

  return (
    <>
      <div ref={editor.boardRef} className="peb-board" data-tool={toolKind}
           style={{ width: boardWidth, height: boardWidth }}
           onPointerDown={editor.onBoardPointerDown}>
        {cells}
      </div>
      {createPortal(layer, document.body)}
    </>
  );
}
