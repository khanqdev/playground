// Logic thuần của một phòng cờ (không đụng API Cloudflare) để test được bằng vitest.
import { Chess } from "chess.js";
import {
  FIRST_MOVE_TIMEOUT_MS,
  OVER_TTL_MS,
  ROOM_MAX_AGE_MS,
  WAITING_TTL_MS,
  parseTimeControl,
  type ClientMessage,
  type Color,
  type GameResult,
  type RejectReason,
  type RoomState,
  type TimeControl,
} from "@playground/chess-protocol";

export interface Seat {
  token: string;
  name: string;
}

/** Dữ liệu lưu trong storage của Durable Object. */
export interface Room {
  roomId: string;
  createdAt: number;
  timeControl: TimeControl;
  status: "waiting" | "playing" | "over";
  game: number;
  seats: Record<Color, Seat | null>;
  moves: string[];
  whiteMs: number;
  blackMs: number;
  /** null khi đồng hồ chưa chạy (trước nước đầu của Đen) hoặc ván đã xong. */
  turnStartedAt: number | null;
  /** Hạn đi nước đầu của bên đang phải đi; quá hạn thì huỷ ván. */
  firstMoveDeadline: number | null;
  drawOfferBy: Color | null;
  rematchOfferBy: Color | null;
  result: GameResult | null;
  /** Mốc bắt đầu chờ đối thủ / mốc kết thúc ván, dùng cho hạn hết hạn phòng. */
  idleSince: number;
}

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const other = (c: Color): Color => (c === "w" ? "b" : "w");

export function createRoom(
  roomId: string,
  timeControl: TimeControl,
  color: Color,
  name: string,
  token: string,
  now: number,
): Room {
  const { baseMs } = parseTimeControl(timeControl);
  return {
    roomId,
    createdAt: now,
    timeControl,
    status: "waiting",
    game: 1,
    seats: { w: null, b: null, [color]: { token, name: cleanName(name) } },
    moves: [],
    whiteMs: baseMs,
    blackMs: baseMs,
    turnStartedAt: null,
    firstMoveDeadline: null,
    drawOfferBy: null,
    rematchOfferBy: null,
    result: null,
    idleSince: now,
  };
}

export function cleanName(name: unknown): string {
  return typeof name === "string" && name.trim() ? name.trim().slice(0, 24) : "Khách";
}

function replay(moves: string[]): Chess {
  const chess = new Chess();
  for (const uci of moves) {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  return chess;
}

const turnOf = (room: Room): Color => (room.moves.length % 2 === 0 ? "w" : "b");

function startGame(room: Room, now: number) {
  const { baseMs } = parseTimeControl(room.timeControl);
  Object.assign(room, {
    status: "playing",
    moves: [],
    whiteMs: baseMs,
    blackMs: baseMs,
    turnStartedAt: null,
    firstMoveDeadline: now + FIRST_MOVE_TIMEOUT_MS,
    drawOfferBy: null,
    rematchOfferBy: null,
    result: null,
  } satisfies Partial<Room>);
}

function finish(room: Room, result: GameResult, now: number) {
  room.status = "over";
  room.result = result;
  room.turnStartedAt = null;
  room.firstMoveDeadline = null;
  room.drawOfferBy = null;
  room.idleSince = now;
}

export type JoinResult =
  { ok: true; color: Color; token: string; isNew: boolean } | { ok: false; code: "full" };

/** Cấp ghế: có vé khớp thì về đúng ghế; không thì lấy ghế trống (vé sai coi như không có vé). */
export function join(
  room: Room,
  seatToken: string | undefined,
  name: unknown,
  newToken: () => string,
  now: number,
): JoinResult {
  for (const c of ["w", "b"] as const) {
    const seat = room.seats[c];
    if (seat && seatToken && seat.token === seatToken) {
      seat.name = cleanName(name);
      return { ok: true, color: c, token: seat.token, isNew: false };
    }
  }
  const free = (["w", "b"] as const).find((c) => !room.seats[c]);
  if (!free) return { ok: false, code: "full" };
  const token = newToken();
  room.seats[free] = { token, name: cleanName(name) };
  if (room.status === "waiting") startGame(room, now);
  return { ok: true, color: free, token, isNew: true };
}

/** Số quân của một bên không thể chiếu hết dù đối phương đi sai hết: chỉ Vua, hoặc Vua + 1 Tượng/Mã. */
// shortcut: không xét trường hợp Vua+Mã+Mã hay Tượng cùng màu ô của cả hai bên, nâng cấp khi cần chặt chẽ hơn.
export function cannotMate(fen: string, side: Color): boolean {
  const board = fen.split(" ")[0];
  const pieces = [...board].filter(
    (ch) => /[a-z]/i.test(ch) && (ch === ch.toLowerCase()) === (side === "b"),
  );
  const rest = pieces.filter((ch) => ch.toLowerCase() !== "k").map((ch) => ch.toLowerCase());
  return rest.length === 0 || (rest.length === 1 && (rest[0] === "b" || rest[0] === "n"));
}

/** Bên `loser` hết giờ: đối thủ thắng, trừ khi đối thủ không đủ quân chiếu hết thì hòa. */
export function timeoutResult(fen: string, loser: Color): GameResult {
  const winner = other(loser);
  return cannotMate(fen, winner)
    ? { winner: null, reason: "insufficient" }
    : { winner, reason: "timeout" };
}

function clockLeft(room: Room, c: Color) {
  return c === "w" ? room.whiteMs : room.blackMs;
}

export type MoveOutcome = { ok: true } | { ok: false; reason: RejectReason };

export function applyMove(
  room: Room,
  color: Color,
  ply: number,
  uci: string,
  now: number,
): MoveOutcome {
  if (room.status !== "playing") return { ok: false, reason: "not-playing" };
  if (ply !== room.moves.length) return { ok: false, reason: "stale" };
  if (turnOf(room) !== color) return { ok: false, reason: "not-your-turn" };
  if (!UCI.test(uci)) return { ok: false, reason: "illegal" };

  // Hết giờ trước khi nước đi tới thì tính thua giờ, không nhận nước đi.
  if (room.turnStartedAt !== null && now - room.turnStartedAt >= clockLeft(room, color)) {
    tick(room, now);
    return { ok: false, reason: "not-playing" };
  }

  const chess = replay(room.moves);
  try {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return { ok: false, reason: "illegal" };
  }

  const clockRunning = room.turnStartedAt !== null;
  if (clockRunning) {
    const left =
      clockLeft(room, color) -
      (now - room.turnStartedAt!) +
      parseTimeControl(room.timeControl).incrementMs;
    if (color === "w") room.whiteMs = left;
    else room.blackMs = left;
  }
  room.moves.push(uci);
  room.drawOfferBy = null;

  if (room.moves.length === 2) {
    // Đen đã đi nước đầu: đồng hồ của Trắng bắt đầu chạy.
    room.turnStartedAt = now;
    room.firstMoveDeadline = null;
  } else if (room.moves.length === 1) {
    room.firstMoveDeadline = now + FIRST_MOVE_TIMEOUT_MS;
  } else {
    room.turnStartedAt = now;
  }

  const reason = (
    [
      [chess.isCheckmate(), "checkmate"],
      [chess.isStalemate(), "stalemate"],
      [chess.isInsufficientMaterial(), "insufficient"],
      [chess.isThreefoldRepetition(), "threefold"],
      [chess.isDrawByFiftyMoves(), "fifty"],
    ] as const
  ).find(([hit]) => hit)?.[1];
  if (reason) finish(room, { winner: reason === "checkmate" ? color : null, reason }, now);
  return { ok: true };
}

/** Xử lý các mốc thời gian đã tới hạn (hết giờ, huỷ ván, hết hạn phòng). Trả "expired" khi phải xoá phòng. */
export function tick(room: Room, now: number): "expired" | "changed" | "none" {
  if (now >= expiresAt(room)) return "expired";
  if (room.status !== "playing") return "none";
  if (room.firstMoveDeadline !== null && now >= room.firstMoveDeadline) {
    finish(room, { winner: null, reason: "aborted" }, now);
    return "changed";
  }
  if (room.turnStartedAt !== null) {
    const mover = turnOf(room);
    if (now - room.turnStartedAt >= clockLeft(room, mover)) {
      if (mover === "w") room.whiteMs = 0;
      else room.blackMs = 0;
      finish(room, timeoutResult(replay(room.moves).fen(), mover), now);
      return "changed";
    }
  }
  return "none";
}

export function expiresAt(room: Room): number {
  const idle =
    room.status === "waiting" ? WAITING_TTL_MS : room.status === "over" ? OVER_TTL_MS : Infinity;
  return Math.min(room.createdAt + ROOM_MAX_AGE_MS, room.idleSince + idle);
}

/** Mốc sớm nhất cần đánh thức Durable Object (alarm). */
export function nextAlarm(room: Room): number {
  const times = [expiresAt(room)];
  if (room.status === "playing") {
    if (room.firstMoveDeadline !== null) times.push(room.firstMoveDeadline);
    if (room.turnStartedAt !== null) times.push(room.turnStartedAt + clockLeft(room, turnOf(room)));
  }
  return Math.min(...times);
}

/** Áp tin nhắn không phải `move`/`hello`. Trả true nếu trạng thái đổi. */
export function applyMessage(room: Room, color: Color, msg: ClientMessage, now: number): boolean {
  const opp = other(color);
  switch (msg.type) {
    case "resign":
      if (room.status !== "playing") return false;
      finish(room, { winner: opp, reason: "resign" }, now);
      return true;
    case "draw:offer":
      if (room.status !== "playing" || room.drawOfferBy) return false;
      room.drawOfferBy = color;
      return true;
    case "draw:accept":
      if (room.status !== "playing" || room.drawOfferBy !== opp) return false;
      finish(room, { winner: null, reason: "agreement" }, now);
      return true;
    case "draw:decline":
      if (room.status !== "playing" || room.drawOfferBy !== opp) return false;
      room.drawOfferBy = null;
      return true;
    case "rematch:offer":
    case "rematch:accept":
      if (room.status !== "over") return false;
      if (room.rematchOfferBy === opp) {
        // Hai bên cùng muốn: ván mới, đổi màu.
        [room.seats.w, room.seats.b] = [room.seats.b, room.seats.w];
        room.game += 1;
        startGame(room, now);
        return true;
      }
      if (msg.type === "rematch:accept" || room.rematchOfferBy === color) return false;
      room.rematchOfferBy = color;
      return true;
    default:
      return false;
  }
}

/** Màu của người chơi sau khi đổi ghế: ghế được hoán đổi nên cần tra lại theo vé. */
export function colorOfToken(room: Room, token: string): Color | null {
  return (["w", "b"] as const).find((c) => room.seats[c]?.token === token) ?? null;
}

export function toState(room: Room, connected: Record<Color, boolean>, now: number): RoomState {
  const seat = (c: Color) =>
    room.seats[c] ? { name: room.seats[c]!.name, connected: connected[c] } : null;
  return {
    roomId: room.roomId,
    status: room.status,
    timeControl: room.timeControl,
    moves: room.moves,
    fen: replay(room.moves).fen(),
    white: seat("w"),
    black: seat("b"),
    clock: { whiteMs: room.whiteMs, blackMs: room.blackMs, turnStartedAt: room.turnStartedAt },
    drawOfferBy: room.drawOfferBy,
    rematchOfferBy: room.rematchOfferBy,
    result: room.result,
    serverNow: now,
    game: room.game,
  };
}
