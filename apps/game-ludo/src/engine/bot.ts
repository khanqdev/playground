import { absCell, GOAL, HOME_START, SAFE_CELLS, RING } from "./board";
import { cryptoInt, type Rng } from "./dice";
import { destination, legalMoves, type GameState, type Level } from "./rules";

/** Điểm của một nước đi (càng cao càng tốt). Thứ tự ưu tiên theo spec. */
function score(s: GameState, piece: number, n: number): number {
  const seat = s.turn;
  const color = s.seats[seat].color;
  const from = s.pieces[seat][piece];
  const to = destination(from, n);
  if (to === GOAL) return 1000;
  if (to < HOME_START) {
    const cell = absCell(color, to);
    const hits = s.pieces.some(
      (row, o) =>
        o !== seat &&
        row.some((q) => q >= 0 && q < HOME_START && absCell(s.seats[o].color, q) === cell),
    );
    if (hits && !SAFE_CELLS.includes(cell)) return 800;
  }
  if (from < 0) return 600;
  if (to >= HOME_START || SAFE_CELLS.includes(absCell(color, to))) return 400;
  const threatened = (p: number) => {
    if (p < 0 || p >= HOME_START || SAFE_CELLS.includes(absCell(color, p))) return false;
    const cell = absCell(color, p);
    return s.pieces.some((row, o) =>
      o === seat
        ? false
        : row.some((q) => {
            if (q < 0 || q >= HOME_START) return false;
            const gap = (cell - absCell(s.seats[o].color, q) + RING) % RING;
            return gap >= 1 && gap <= 6;
          }),
    );
  };
  if (threatened(from)) return 200 + to;
  return to; // đi quân xa nhất
}

/** Chọn quân để đi với số n; trả về chỉ số quân. Giả định có ít nhất một nước hợp lệ. */
export function chooseMove(s: GameState, n: number, level: Level, rng: Rng = cryptoInt): number {
  const moves = legalMoves(s, n);
  if (level === "easy") return moves[rng(moves.length)];
  const scores = moves.map((m) => score(s, m, n));
  const best = Math.max(...scores);
  const top = moves.filter((_, i) => scores[i] === best);
  return top[rng(top.length)];
}
