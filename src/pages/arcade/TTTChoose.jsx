// FILE: src/pages/arcade/TTTChoose.jsx
// Route: /arcade/ttt — Chess Tic-Tac-Toe: pick a board size, then find an
// opponent or open a private room. The page itself is the shared
// ArcadeChoose (same screens as Chess Bingo).
import ArcadeChoose from './ArcadeChoose';

export default function TTTChoose() {
  return <ArcadeChoose game="ttt" />;
}
