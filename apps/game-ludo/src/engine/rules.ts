import { absCell, COLORS, GOAL, HOME_START, type Color } from "./board";

export type Level = "easy" | "medium";
export type SeatKind = "human" | Level;
export interface Seat {
  color: Color;
  kind: SeatKind;
}

export interface GameState {
  version: 1;
  /** Mã ván, dùng làm khoá chống emit điểm hai lần. */
  id: string;
  seats: Seat[];
  /** pieces[seat][i]: -1 chuồng, 0..50 vòng, 51..55 đường về, 56 đích. */
  pieces: number[][];
  turn: number;
  phase: "roll" | "move" | "over";
  dice: number | null;
  /** Số lần đổ 6 liên tiếp trong chuỗi lượt hiện tại. */
  sixes: number;
  winner: number | null;
}

export type Event =
  | { type: "roll"; seat: number; dice: number }
  | { type: "three-sixes"; seat: number }
  | { type: "no-move"; seat: number; dice: number }
  | {
      type: "move";
      seat: number;
      piece: number;
      from: number;
      to: number;
      captured: [number, number][];
      extra: boolean;
    }
  | { type: "win"; seat: number };

export interface Result {
  state: GameState;
  events: Event[];
}

export function newGame(seats: Seat[], id: string): GameState {
  const order = (s: Seat) => COLORS.indexOf(s.color);
  const sorted = [...seats].sort((a, b) => order(a) - order(b));
  return {
    version: 1,
    id,
    seats: sorted,
    pieces: sorted.map(() => [-1, -1, -1, -1]),
    turn: 0,
    phase: "roll",
    dice: null,
    sixes: 0,
    winner: null,
  };
}

/** Các quân (chỉ số 0..3) của ghế đang đi có thể đi với số n. */
export function legalMoves(s: GameState, n: number): number[] {
  const out: number[] = [];
  s.pieces[s.turn].forEach((p, i) => {
    // Ra quân cần đổ 6 và ô xuất phát không có quân của mình (quân đối thủ ở đó thì bị đá).
    if (p < 0 ? n === 6 && !s.pieces[s.turn].includes(0) : p + n <= GOAL) out.push(i);
  });
  return out;
}

/** Quân đối thủ nằm trên các ô vòng mà quân đi qua hoặc dừng lại khi đi từ `from` đến `to` (không có ô an toàn). */
export function hits(s: GameState, seat: number, from: number, to: number): [number, number][] {
  const color = s.seats[seat].color;
  const cells = new Set<number>();
  for (let p = Math.max(from + 1, 0); p <= Math.min(to, HOME_START - 1); p++) {
    cells.add(absCell(color, p));
  }
  const out: [number, number][] = [];
  s.pieces.forEach((row, other) => {
    if (other === seat) return;
    row.forEach((q, j) => {
      if (q >= 0 && q < HOME_START && cells.has(absCell(s.seats[other].color, q)))
        out.push([other, j]);
    });
  });
  return out;
}

/** Vị trí đến của quân i khi đi n. */
export const destination = (p: number, n: number) => (p < 0 ? 0 : p + n);

const nextSeat = (s: GameState, from: number) => (from + 1) % s.seats.length;
const pass = (s: GameState): GameState => ({
  ...s,
  turn: nextSeat(s, s.turn),
  phase: "roll",
  dice: null,
  sixes: 0,
});

/** Áp kết quả đổ xúc xắc (đã quyết định bằng logic) cho ghế đang đi. */
export function applyRoll(s: GameState, n: number): Result {
  if (s.phase !== "roll") throw new Error("Không ở pha đổ xúc xắc");
  const seat = s.turn;
  const events: Event[] = [{ type: "roll", seat, dice: n }];
  const sixes = n === 6 ? s.sixes + 1 : 0;
  if (sixes === 3) {
    events.push({ type: "three-sixes", seat });
    return { state: pass(s), events };
  }
  const rolled: GameState = { ...s, dice: n, sixes };
  if (legalMoves(rolled, n).length === 0) {
    events.push({ type: "no-move", seat, dice: n });
    return { state: pass(rolled), events };
  }
  return { state: { ...rolled, phase: "move" }, events };
}

/** Đi quân i với số xúc xắc hiện tại. */
export function applyMove(s: GameState, piece: number): Result {
  if (s.phase !== "move" || s.dice === null || !legalMoves(s, s.dice).includes(piece)) {
    throw new Error("Nước đi không hợp lệ");
  }
  const seat = s.turn;
  const from = s.pieces[seat][piece];
  const to = destination(from, s.dice);
  const pieces = s.pieces.map((row) => [...row]);
  pieces[seat][piece] = to;

  const captured = hits(s, seat, from, to);
  captured.forEach(([o, j]) => (pieces[o][j] = -1));
  const events: Event[] = [];
  const extra = s.dice === 6 || captured.length > 0 || to === GOAL;
  events.push({ type: "move", seat, piece, from, to, captured, extra });
  const next: GameState = { ...s, pieces };
  if (pieces[seat].every((p) => p === GOAL)) {
    events.push({ type: "win", seat });
    return { state: { ...next, phase: "over", dice: null, winner: seat }, events };
  }
  return {
    state: extra ? { ...next, phase: "roll", dice: null } : pass(next),
    events,
  };
}
