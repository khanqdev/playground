export type Cell = "X" | "O" | null;
export type Board = Cell[];

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export const emptyBoard = (): Board => Array(9).fill(null);

export function winner(board: Board): "X" | "O" | "draw" | null {
  for (const [a, b, c] of LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? "draw" : null;
}

/** Máy (O) đi: thắng nếu được, chặn nếu cần, không thì ưu tiên giữa, góc, cạnh. */
export function computerMove(board: Board): number {
  const free = board.flatMap((c, i) => (c ? [] : [i]));
  for (const mark of ["O", "X"] as const) {
    const hit = free.find((i) => winner(board.map((c, j) => (j === i ? mark : c))) === mark);
    if (hit !== undefined) return hit;
  }
  return [4, 0, 2, 6, 8, 1, 3, 5, 7].find((i) => free.includes(i))!;
}
