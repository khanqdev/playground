// Hàm thuần cho UI: dựng lại ván từ danh sách nước UCI, nước hợp lệ, quân đã ăn, văn bản kết quả.
import type { Color, GameResult } from "@playground/chess-protocol";
import { Chess, type Move } from "chess.js";
import { PIECE_NAMES_VI, type PieceType } from "./pieces";

export interface Uci {
  from: string;
  to: string;
  promotion?: PieceType;
}

export function parseUci(uci: string): Uci {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: (uci[4] as PieceType | undefined) || undefined,
  };
}

export function opposite(c: Color): Color {
  return c === "w" ? "b" : "w";
}

const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export interface Analysis {
  game: Chess;
  /** Nước đi dạng SAN, cùng thứ tự với `moves`. Rỗng nếu không dựng lại được. */
  san: string[];
  last: { from: string; to: string } | null;
  /** Quân đã bị ăn, theo màu của quân bị ăn. */
  captured: Record<Color, PieceType[]>;
  /** Ô của vua đang bị chiếu. */
  check: string | null;
  /** square -> ký tự quân (hoa = Trắng), cho scene. */
  pieces: Map<string, string>;
}

export const boardPart = (fen: string) => fen.split(" ")[0];

/** `fen` (nếu có) là thế cờ của server để đối chiếu; nước đi lạc quan chưa có FEN thì bỏ trống. */
export function analyze(moves: string[], fen?: string): Analysis {
  let game = new Chess();
  let history: Move[];
  try {
    for (const u of moves) game.move(parseUci(u));
    history = game.history({ verbose: true });
  } catch {
    history = [];
  }
  // Server là nguồn sự thật: nếu dựng lại lệch thế cờ thì tin FEN.
  if (fen && (history.length !== moves.length || boardPart(game.fen()) !== boardPart(fen))) {
    game = new Chess(fen);
    history = [];
  }
  const captured: Record<Color, PieceType[]> = { w: [], b: [] };
  for (const m of history)
    if (m.captured) captured[opposite(m.color)].push(m.captured as PieceType);
  const pieces = new Map<string, string>();
  let check: string | null = null;
  for (const row of game.board())
    for (const sq of row) {
      if (!sq) continue;
      pieces.set(sq.square, sq.color === "w" ? sq.type.toUpperCase() : sq.type);
      if (sq.type === "k" && sq.color === game.turn() && game.inCheck()) check = sq.square;
    }
  const lastMove = history.at(-1) ?? (moves.length ? parseUci(moves.at(-1)!) : null);
  return {
    game,
    san: history.map((m) => m.san),
    last: lastMove ? { from: lastMove.from, to: lastMove.to } : null,
    captured,
    check,
    pieces,
  };
}

/** Kết quả ván tính bằng chess.js sau nước của `mover` (đầu hàng do người gọi đặt). */
export function outcome(game: Chess, mover: Color): GameResult | null {
  if (game.isCheckmate()) return { winner: mover, reason: "checkmate" };
  if (game.isStalemate()) return { winner: null, reason: "stalemate" };
  if (game.isInsufficientMaterial()) return { winner: null, reason: "insufficient" };
  if (game.isThreefoldRepetition()) return { winner: null, reason: "threefold" };
  if (game.isDrawByFiftyMoves()) return { winner: null, reason: "fifty" };
  return null;
}

/** Chênh lệch vật chất của `color` (dương = đang hơn quân). */
export function materialDiff(captured: Record<Color, PieceType[]>, color: Color): number {
  const sum = (l: PieceType[]) => l.reduce((n, t) => n + VALUE[t], 0);
  return sum(captured[opposite(color)]) - sum(captured[color]);
}

export interface Targets {
  /** Ô đi được không ăn quân (chấm). */
  moves: string[];
  /** Ô ăn được (vòng). */
  captures: string[];
}

export function legalTargets(game: Chess, from: string): Targets {
  const moves = new Set<string>();
  const captures = new Set<string>();
  for (const m of game.moves({ square: from as never, verbose: true })) {
    (m.flags.includes("c") || m.flags.includes("e") ? captures : moves).add(m.to);
  }
  return { moves: [...moves], captures: [...captures] };
}

/** Nước tốt đi tới hàng cuối (cần chọn quân phong cấp). */
export function isPromotion(game: Chess, from: string, to: string): boolean {
  return game
    .moves({ square: from as never, verbose: true })
    .some((m) => m.to === to && m.promotion);
}

export function pieceLabel(ch: string): string {
  const color = ch === ch.toUpperCase() ? "trắng" : "đen";
  return `${PIECE_NAMES_VI[ch.toLowerCase() as PieceType]} ${color}`;
}

const REASON_DRAW: Partial<Record<GameResult["reason"], string>> = {
  stalemate: "Hết nước đi (stalemate)",
  insufficient: "Không đủ quân chiếu hết",
  threefold: "Lặp lại 3 lần",
  fifty: "Luật 50 nước",
  agreement: "Hai bên đồng ý hòa",
  timeout: "Hết giờ nhưng đối thủ không đủ quân",
};

export function resultText(
  result: GameResult,
  you: Color | null,
  plies: number,
): { title: string; reason: string; outcome: "win" | "loss" | "draw" | "aborted" } {
  const full = Math.ceil(plies / 2);
  const tail = full > 0 ? ` · ${full} nước` : "";
  if (result.reason === "aborted")
    return {
      title: "Ván bị huỷ",
      reason: "Một bên không đi nước đầu trong 60 giây",
      outcome: "aborted",
    };
  if (!result.winner)
    return { title: "Hòa", reason: (REASON_DRAW[result.reason] ?? "Hòa") + tail, outcome: "draw" };
  const win = result.winner === you;
  const reason =
    result.reason === "checkmate"
      ? "Chiếu hết"
      : result.reason === "timeout"
        ? win
          ? "Đối thủ hết giờ"
          : "Bạn hết giờ"
        : win
          ? "Đối thủ đầu hàng"
          : "Bạn đã đầu hàng";
  return {
    title: win ? "Bạn thắng!" : "Bạn thua",
    reason: reason + tail,
    outcome: win ? "win" : "loss",
  };
}
