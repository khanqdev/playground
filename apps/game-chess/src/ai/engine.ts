// Engine cờ vua: negamax + alpha-beta + iterative deepening + quiescence, chạy trên chess.js.
// Hàm thuần, không đụng DOM/Worker nên test được bằng vitest.
import { Chess } from "chess.js";
import type { Level } from "./protocol";

export interface LevelParams {
  /** Độ sâu tối đa của iterative deepening (trần, máy yếu có thể không tới). */
  depth: number;
  /** Số nửa nước tối đa quiescence đi tiếp. */
  quiesce: number;
  budgetMs: number;
  /** Nhiễu ± (centipawn) cộng vào điểm mỗi nước gốc. */
  noise: number;
  /** Chỉ cộng nhiễu trong N nửa nước đầu (Infinity: luôn luôn). */
  noisePlies: number;
  /** Xác suất chọn ngẫu nhiên trong 3 nước tốt nhất. */
  blunder: number;
}

export const PARAMS: Record<Level, LevelParams> = {
  easy: { depth: 1, quiesce: 2, budgetMs: 200, noise: 150, noisePlies: Infinity, blunder: 0.2 },
  medium: { depth: 2, quiesce: 12, budgetMs: 600, noise: 30, noisePlies: Infinity, blunder: 0 },
  hard: { depth: 5, quiesce: 12, budgetMs: 1500, noise: 10, noisePlies: 8, blunder: 0 },
};
export const HINT_BUDGET_MS = 800;

const MATE = 100_000;
const INF = 1_000_000;
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 } as const;
type Kind = keyof typeof VALUE;

// Bảng điểm vị trí từ phía Trắng, hàng đầu = hạng 8 (cùng thứ tự với game.board()).
// prettier-ignore
const PST: Record<Kind, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};
// prettier-ignore
const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

/** Điểm theo góc nhìn bên đang đi (centipawn). */
function evaluate(game: Chess): number {
  const board = game.board();
  let score = 0;
  let material = 0;
  for (const row of board)
    for (const sq of row) if (sq && sq.type !== "p" && sq.type !== "k") material += VALUE[sq.type];
  const endgame = material < 2600;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const white = sq.color === "w";
      const i = (white ? r : 7 - r) * 8 + c;
      const table = sq.type === "k" && endgame ? KING_END : PST[sq.type];
      const v = VALUE[sq.type] + table[i];
      score += white ? v : -v;
    }
  return game.turn() === "w" ? score : -score;
}

const SAN_DEST = /([a-h][1-8])(?:=[QRBN])?[+#]?$/;

/** Điểm sắp xếp từ SAN: `moves({ verbose: true })` chậm gấp ~10 lần nên trong cây chỉ dùng chuỗi SAN. */
function orderScore(game: Chess, san: string): number {
  const dest = SAN_DEST.exec(san)?.[1];
  let s = 0;
  if (san.includes("x") && dest)
    s +=
      10 * VALUE[(game.get(dest as never)?.type ?? "p") as Kind] -
      VALUE[(/^[NBRQK]/.test(san) ? san[0].toLowerCase() : "p") as Kind] / 10;
  const promo = /=([QRBN])/.exec(san);
  if (promo) s += VALUE[promo[1].toLowerCase() as Kind];
  return s;
}

const isNoisy = (san: string) => san.includes("x") || san.includes("=");

class Timeout extends Error {}

export interface SearchOptions {
  /** Ghi đè ngân sách thời gian của mức. */
  deadlineMs?: number;
  /** Nguồn ngẫu nhiên [0,1), mặc định Math.random (truyền vào để test tất định). */
  random?: () => number;
  /** Thế cờ xuất phát (mặc định thế ban đầu); `moves` đi tiếp từ đó. */
  fen?: string;
}

export interface SearchResult {
  uci: string;
  depth: number;
  nodes: number;
}

export function searchBestMove(
  moves: string[],
  level: Level,
  opts: SearchOptions = {},
): SearchResult | null {
  const p = PARAMS[level];
  const random = opts.random ?? Math.random;
  const game = opts.fen ? new Chess(opts.fen) : new Chess();
  for (const u of moves) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const plies = moves.length;

  const verbose = game.moves({ verbose: true });
  if (verbose.length === 0) return null;
  const uciOf = new Map(verbose.map((m) => [m.san, m.from + m.to + (m.promotion ?? "")]));

  const deadline = performance.now() + (opts.deadlineMs ?? p.budgetMs);
  let nodes = 0;
  const tick = () => {
    if ((++nodes & 63) === 0 && performance.now() > deadline) throw new Timeout();
  };

  // Lặp 3 lần chỉ kiểm ở nước gốc: chess.js dựng lại cả lịch sử mỗi lần hỏi nên quá chậm trong cây tìm kiếm.
  const isDraw = () => game.isDrawByFiftyMoves() || game.isInsufficientMaterial();

  const ordered = (list: string[]) =>
    list
      .map((m) => [orderScore(game, m), m] as const)
      .sort((a, b) => b[0] - a[0])
      .map((x) => x[1]);

  function quiesce(alpha: number, beta: number, left: number): number {
    tick();
    const stand = evaluate(game);
    if (left <= 0 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const list = ordered(game.moves().filter(isNoisy));
    for (const m of list) {
      game.move(m);
      const v = -quiesce(-beta, -alpha, left - 1);
      game.undo();
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function negamax(depth: number, alpha: number, beta: number, ply: number): number {
    tick();
    const list = game.moves();
    if (list.length === 0) return game.inCheck() ? -(MATE - ply) : 0;
    if (isDraw()) return 0;
    if (depth <= 0) return quiesce(alpha, beta, p.quiesce);
    for (const m of ordered(list)) {
      game.move(m);
      const v = -negamax(depth - 1, -beta, -alpha, ply + 1);
      game.undo();
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  // Vòng đã xong gần nhất: điểm thật của các nước nằm trong cửa sổ (nước ngoài cửa sổ bị bỏ).
  let order = ordered([...uciOf.keys()]);
  let scored: { m: string; score: number }[] = [{ m: order[0], score: 0 }];
  let done = 0;
  const noise = plies < p.noisePlies ? p.noise : 0;

  try {
    for (let depth = 1; depth <= p.depth; depth++) {
      const round: { m: string; score: number }[] = [];
      let best = -INF;
      for (const m of order) {
        // Cửa sổ rộng đủ để điểm của các nước gần tốt nhất còn chính xác (nhiễu cần so sánh chúng).
        const alpha = best === -INF ? -INF : best - 2 * noise - 1;
        game.move(m);
        const v = game.isThreefoldRepetition() ? 0 : -negamax(depth - 1, -INF, -alpha, 1);
        game.undo();
        if (v <= alpha && best !== -INF) continue;
        round.push({ m, score: v });
        if (v > best) best = v;
      }
      round.sort((a, b) => b.score - a.score);
      scored = round;
      done = depth;
      order = [...round.map((r) => r.m), ...order.filter((m) => !round.some((r) => r.m === m))];
      if (Math.abs(best) > MATE - 100) break; // đã thấy chiếu hết
    }
  } catch (e) {
    if (!(e instanceof Timeout)) throw e;
  }

  let pick = scored[0];
  if (noise > 0) {
    const noisy = scored.map((r) => ({ r, s: r.score + (random() * 2 - 1) * noise }));
    pick = noisy.reduce((a, b) => (b.s > a.s ? b : a)).r;
  }
  if (p.blunder > 0 && random() < p.blunder) {
    const top = scored.slice(0, 3);
    pick = top[Math.floor(random() * top.length)];
  }
  return { uci: uciOf.get(pick.m)!, depth: done, nodes };
}
