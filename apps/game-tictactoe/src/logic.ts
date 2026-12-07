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

/** Mỗi bên chỉ giữ tối đa 3 dấu trên bàn. */
export const MAX_MARKS = 3;

/** Ô chứa dấu cũ nhất của `mark` nếu bên đó đã đủ 3 dấu (sẽ biến mất ở nước tiếp theo), ngược lại null. */
export function oldestMark(board: Board, order: number[], mark: "X" | "O"): number | null {
  const mine = order.filter((i) => board[i] === mark);
  return mine.length >= MAX_MARKS ? mine[0] : null;
}

/** Đặt `mark` vào ô `i`; nếu bên đó đã có 3 dấu thì dấu đặt sớm nhất biến mất. `order` là thứ tự các ô đã đặt. */
export function place(
  board: Board,
  order: number[],
  i: number,
  mark: "X" | "O",
): [Board, number[]] {
  const old = oldestMark(board, order, mark);
  const next = board.map((c, j) => (j === i ? mark : j === old ? null : c));
  return [next, [...order.filter((j) => j !== old), i]];
}

/** Máy (O) đi: thắng nếu được, chặn nếu cần, không thì ưu tiên giữa, góc, cạnh. */
export function computerMove(board: Board, order: number[] = []): number {
  const free = board.flatMap((c, i) => (c ? [] : [i]));
  for (const mark of ["O", "X"] as const) {
    const hit = free.find((i) => winner(place(board, order, i, mark)[0]) === mark);
    if (hit !== undefined) return hit;
  }
  return [4, 0, 2, 6, 8, 1, 3, 5, 7].find((i) => free.includes(i))!;
}
