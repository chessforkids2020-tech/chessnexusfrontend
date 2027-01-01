// FILE: src/pages/arcade/BingoChoose.jsx
// Route: /arcade/bingo — Chess Bingo: pick a card size, then find an opponent
// or open a private room. The page itself is the shared ArcadeChoose (same
// screens as Chess Tic-Tac-Toe).
import ArcadeChoose from './ArcadeChoose';

export default function BingoChoose() {
  return <ArcadeChoose game="bingo" />;
}
