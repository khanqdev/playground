// Hàm thuần cho UI: dựng lại ván từ danh sách nước ICCS, nước hợp lệ, quân đã ăn, văn bản kết quả.
import type { Color, GameResult } from "@playground/chess-protocol";
import {
  K,
  START_FEN,
  fromFen,
  inCheck,
  legalTargets as xqTargets,
  parseSq,
  play,
  sqName,
  toVietNotation,
  toVietSpeech,
  type Position,
} from "@playground/xiangqi";

export { START_FEN };

export const opposite = (c: Color): Color => (c === "w" ? "b" : "w");

/** Một quân trên bàn. `id` giữ nguyên khi quân đi nên bàn cờ trượt được quân thay vì vẽ lại. */
export interface Piece {
  id: number;
  sq: string;
  /** 1..7 (K A B R C N P), dương = Đỏ, âm = Đen. */
  code: number;
}

export interface Analysis {
  pos: Position;
  /** Ký hiệu kiểu Việt và bản đọc cho trình đọc màn hình, cùng thứ tự với `moves`. */
  notation: string[];
  speech: string[];
  last: { from: string; to: string } | null;
  /** Loại quân đã bị ăn, theo màu của quân bị ăn. */
  captured: Record<Color, number[]>;
  /** Ô của tướng đang bị chiếu (bên đến lượt). */
  check: string | null;
  pieces: Piece[];
  bySq: Map<string, Piece>;
}

function piecesOf(pos: Position): Piece[] {
  const out: Piece[] = [];
  pos.b.forEach((code, i) => code && out.push({ id: out.length, sq: sqName(i), code }));
  return out;
}

/** Dựng lại thế cờ từ `moves`; sai thì rơi về `fen` (server là nguồn sự thật) hoặc thế khởi đầu. */
export function analyze(moves: string[], fen?: string): Analysis {
  let pos = fromFen(START_FEN);
  let pieces = piecesOf(pos);
  const notation: string[] = [];
  const speech: string[] = [];
  const captured: Record<Color, number[]> = { w: [], b: [] };
  try {
    for (const m of moves) {
      notation.push(toVietNotation(pos, m));
      speech.push(toVietSpeech(pos, m));
      const to = m.slice(2, 4);
      const hit = pieces.find((p) => p.sq === to);
      if (hit) {
        captured[hit.code > 0 ? "w" : "b"].push(Math.abs(hit.code));
        pieces = pieces.filter((p) => p !== hit);
      }
      const mover = pieces.find((p) => p.sq === m.slice(0, 2))!;
      pieces = pieces.map((p) => (p === mover ? { ...p, sq: to } : p));
      pos = play(pos, m);
    }
  } catch {
    pos = fromFen(fen ?? START_FEN);
    pieces = piecesOf(pos);
    notation.length = speech.length = 0;
    captured.w = [];
    captured.b = [];
  }
  let check: string | null = null;
  if (inCheck(pos)) {
    const k = pieces.find((p) => Math.abs(p.code) === K && p.code * pos.turn > 0);
    check = k?.sq ?? null;
  }
  const lm = moves.at(-1);
  return {
    pos,
    notation,
    speech,
    last: lm ? { from: lm.slice(0, 2), to: lm.slice(2, 4) } : null,
    captured,
    check,
    pieces,
    bySq: new Map(pieces.map((p) => [p.sq, p])),
  };
}

export interface Targets {
  /** Ô đi được không ăn quân (chấm). */
  moves: string[];
  /** Ô ăn được (vòng). */
  captures: string[];
}

export function legalTargets(an: Analysis, from: string): Targets {
  const moves: string[] = [];
  const captures: string[] = [];
  for (const t of xqTargets(an.pos, from)) (an.bySq.has(t) ? captures : moves).push(t);
  return { moves, captures };
}

export const NO_TARGETS: Targets = { moves: [], captures: [] };

export const PIECE_NAMES = ["", "Tướng", "Sĩ", "Tượng", "Xe", "Pháo", "Mã", "Tốt"];

export function pieceLabel(p: Piece): string {
  return `${PIECE_NAMES[Math.abs(p.code)]} ${p.code > 0 ? "đỏ" : "đen"}`;
}

/** Điểm trên bàn theo cách người chơi nói: "Cột 5, hàng 3 phía bạn". */
export function pointLabel(sq: string, you: Color): string {
  const c = parseSq(sq) % 9;
  const r = Math.floor(parseSq(sq) / 9);
  const col = you === "w" ? 9 - c : c + 1;
  const row = you === "w" ? r + 1 : 10 - r;
  return `Cột ${col}, hàng ${row} phía bạn`;
}

const REASON_DRAW: Partial<Record<GameResult["reason"], string>> = {
  insufficient: "Không bên nào còn quân tấn công",
  repetition: "Hòa do lặp thế cờ",
  "move-limit": "60 nước không ăn quân",
  agreement: "Hai bên đồng ý hòa",
  timeout: "Hết giờ nhưng đối thủ không còn quân tấn công",
};

const REASON_WIN: Partial<Record<GameResult["reason"], string>> = {
  checkmate: "Chiếu bí",
  stalemate: "Hết nước đi",
  "perpetual-check": "Chiếu dai",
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
    REASON_WIN[result.reason] ??
    (result.reason === "timeout"
      ? win
        ? "Đối thủ hết giờ"
        : "Bạn hết giờ"
      : win
        ? "Đối thủ đầu hàng"
        : "Bạn đã đầu hàng");
  return {
    title: win ? "Bạn thắng!" : "Bạn thua",
    reason: reason + tail,
    outcome: win ? "win" : "loss",
  };
}
