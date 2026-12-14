// Engine cờ tướng: negamax + alpha-beta + iterative deepening + quiescence, chạy trên luật của packages/xiangqi.
// Hàm thuần, không đụng DOM/Worker nên test được bằng vitest.
import {
  START_FEN,
  fromFen,
  kingAttacked,
  legalMovesInt,
  leftKingInCheck,
  make,
  mvFrom,
  mvTo,
  outcome,
  play,
  pseudoMoves,
  toIccs,
  unmake,
  type Move,
  type Position,
} from "@playground/xiangqi";
import type { Level } from "./protocol";

export interface LevelParams {
  /** Độ sâu tối đa của iterative deepening (trần, máy yếu có thể không tới). */
  depth: number;
  /** Số nửa nước tối đa quiescence đi tiếp. */
  quiesce: number;
  budgetMs: number;
  /** Nhiễu ± (điểm) cộng vào điểm mỗi nước gốc. */
  noise: number;
  /** Chỉ cộng nhiễu trong N nửa nước đầu (Infinity: luôn luôn). */
  noisePlies: number;
  /** Xác suất chọn ngẫu nhiên trong 3 nước tốt nhất. */
  blunder: number;
}

export const PARAMS: Record<Level, LevelParams> = {
  easy: { depth: 1, quiesce: 2, budgetMs: 200, noise: 150, noisePlies: Infinity, blunder: 0.2 },
  medium: { depth: 3, quiesce: 12, budgetMs: 600, noise: 30, noisePlies: Infinity, blunder: 0 },
  hard: { depth: 6, quiesce: 12, budgetMs: 1500, noise: 10, noisePlies: 8, blunder: 0 },
};
export const HINT_BUDGET_MS = 800;

const MATE = 100_000;
const INF = 1_000_000;
// Giá trị theo mã quân K A B R C N P (chỉ số 1..7); tốt qua sông được cộng thêm trong evaluate.
const VALUE = [0, 0, 200, 200, 900, 450, 400, 100];

/** Điểm vị trí cộng thêm; `rel` là số hàng đã tiến từ đáy của bên đó (0..9), `c` là cột. */
// shortcut: bảng vị trí sinh bằng công thức đơn giản (trung tâm, tiến công), chưa tinh chỉnh bằng dữ liệu, nâng cấp khi có tập ván để so.
function positional(type: number, rel: number, c: number): number {
  const mid = 4 - Math.abs(c - 4);
  switch (type) {
    case 4:
      return 3 * mid + (rel >= 5 ? 10 : 0);
    case 5:
      return 4 * mid + (rel >= 2 ? 6 : 0);
    case 6:
      return 5 * mid + 4 * Math.min(rel, 6) + (c === 0 || c === 8 ? -15 : 0);
    case 7:
      return rel >= 5 ? 100 + 8 * mid + 6 * (rel - 5) : 2 * mid + (rel >= 3 ? 5 : 0);
    default:
      return 0;
  }
}

/** Điểm theo góc nhìn bên đến lượt. */
export function evaluate(pos: Position): number {
  let sum = 0;
  for (let s = 0; s < 90; s++) {
    const v = pos.b[s];
    if (!v) continue;
    const side = v > 0 ? 1 : -1;
    const t = v * side;
    const r = (s / 9) | 0;
    sum += side * (VALUE[t] + positional(t, side > 0 ? r : 9 - r, s % 9));
  }
  return sum * pos.turn;
}

class Timeout extends Error {}

interface Ctx {
  nodes: number;
  deadline: number;
  armed: boolean;
  /** Số lần mỗi thế đã xuất hiện trên đường đi hiện tại (cả lịch sử ván). */
  seen: Map<number, number>;
  quiesce: number;
}

function tick(ctx: Ctx) {
  if ((++ctx.nodes & 1023) === 0 && ctx.armed && performance.now() > ctx.deadline)
    throw new Timeout();
}

function order(pos: Position, moves: Move[], first = -1): Move[] {
  const key = (m: Move) =>
    m === first
      ? 1e9
      : pos.b[mvTo(m)]
        ? VALUE[Math.abs(pos.b[mvTo(m)])] * 10 - Math.abs(pos.b[mvFrom(m)])
        : 0;
  return moves
    .map((m) => [key(m), m] as const)
    .sort((a, b) => b[0] - a[0])
    .map((x) => x[1]);
}

function quiesce(ctx: Ctx, pos: Position, alpha: number, beta: number, qd: number): number {
  tick(ctx);
  const stand = evaluate(pos);
  if (qd <= 0 || stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of order(pos, pseudoMoves(pos, true))) {
    const cap = make(pos, m);
    if (leftKingInCheck(pos)) {
      unmake(pos, m, cap);
      continue;
    }
    const score = -quiesce(ctx, pos, -beta, -alpha, qd - 1);
    unmake(pos, m, cap);
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(
  ctx: Ctx,
  pos: Position,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
): number {
  tick(ctx);
  // Thế lặp trong cây tìm kiếm tính hòa.
  if ((ctx.seen.get(pos.hash) ?? 0) > 0) return 0;
  if (kingAttacked(pos.b, pos.turn) && ply < 40) depth++;
  if (depth <= 0) return quiesce(ctx, pos, alpha, beta, ctx.quiesce);
  ctx.seen.set(pos.hash, 1);
  let best = -INF;
  let legal = 0;
  for (const m of order(pos, pseudoMoves(pos))) {
    const cap = make(pos, m);
    if (leftKingInCheck(pos)) {
      unmake(pos, m, cap);
      continue;
    }
    legal++;
    const score = -negamax(ctx, pos, depth - 1, -beta, -alpha, ply + 1);
    unmake(pos, m, cap);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  ctx.seen.delete(pos.hash);
  // Hết nước đi (bí hay không bị chiếu) đều là thua.
  return legal === 0 ? -(MATE - ply) : best;
}

export interface SearchOpts {
  /** Ghi đè ngân sách thời gian của mức (gợi ý, test). */
  deadlineMs?: number;
  /** Nguồn ngẫu nhiên [0,1); mặc định Math.random. Cố định để test tất định. */
  random?: () => number;
  /** Thế bắt đầu (mặc định thế chuẩn). */
  fen?: string;
}

export interface SearchResult {
  uci: string;
  depth: number;
  nodes: number;
}

interface Cand {
  m: Move;
  raw: number;
}

/** Nước tốt nhất sau chuỗi `moves`, hoặc null nếu hết nước. */
export function searchBestMove(
  moves: string[],
  level: Level,
  opts: SearchOpts = {},
): SearchResult | null {
  const p = PARAMS[level];
  const random = opts.random ?? Math.random;
  const fen = opts.fen ?? START_FEN;
  let pos = fromFen(fen);
  const seen = new Map<number, number>();
  for (const u of moves) {
    seen.set(pos.hash, (seen.get(pos.hash) ?? 0) + 1);
    pos = play(pos, u);
  }
  let root = legalMovesInt(pos);
  if (root.length === 0) return null;
  // Bỏ các nước làm ván kết thúc với mình thua (ví dụ chiếu dai) nếu còn nước khác.
  const mover = pos.turn > 0 ? "w" : "b";
  const safe = root.filter((m) => {
    const r = outcome([...moves, toIccs(m)], fen);
    return !(r?.winner && r.winner !== mover);
  });
  if (safe.length) root = safe;
  if (root.length === 1) return { uci: toIccs(root[0]), depth: 0, nodes: 0 };

  const noise = moves.length < p.noisePlies ? p.noise : 0;
  const ctx: Ctx = {
    nodes: 0,
    deadline: performance.now() + (opts.deadlineMs ?? p.budgetMs),
    armed: false,
    seen,
    quiesce: p.quiesce,
  };
  let cands: Cand[] = [];
  let done = 0;
  let rootMoves = order(pos, root);
  for (let d = 1; d <= p.depth; d++) {
    ctx.armed = d > 1; // luôn hoàn thành độ sâu 1
    try {
      const found: Cand[] = [];
      let bestRaw = -INF;
      for (const m of rootMoves) {
        const alpha = bestRaw === -INF ? -INF : bestRaw - 2 * noise - 1;
        const cap = make(pos, m);
        const score = -negamax(ctx, pos, d - 1, -INF, -alpha, 1);
        unmake(pos, m, cap);
        if (score <= alpha) continue; // thua xa nước tốt nhất: không cần điểm chính xác
        found.push({ m, raw: score });
        if (score > bestRaw) bestRaw = score;
      }
      cands = found.sort((a, b) => b.raw - a.raw);
      done = d;
      rootMoves = [
        ...cands.map((c) => c.m),
        ...rootMoves.filter((m) => !cands.some((c) => c.m === m)),
      ];
      if (cands[0].raw > MATE - 100) break; // đã thấy nước thắng
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      break;
    }
  }
  // Vòng đang dở bị bỏ; `cands` là của vòng đã xong gần nhất.
  const bestRaw = cands[0].raw;
  let pick: Cand;
  if (p.blunder && random() < p.blunder) {
    const top = cands.slice(0, 3);
    pick = top[Math.floor(random() * top.length)];
  } else {
    pick = cands
      .filter((c) => c.raw >= bestRaw - 2 * noise)
      .map((c) => ({ c, s: c.raw + (noise ? (random() * 2 - 1) * noise : 0) }))
      .sort((a, b) => b.s - a.s)[0].c;
  }
  return { uci: toIccs(pick.m), depth: done, nodes: ctx.nodes };
}
