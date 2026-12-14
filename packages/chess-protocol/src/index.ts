// Kiểu tin nhắn dùng chung giữa apps/game-chess và apps/chess-server (chỉ kiểu và hằng số).

export const TIME_CONTROLS = ["3+2", "5+0", "10+0", "15+10"] as const;
export type TimeControl = (typeof TIME_CONTROLS)[number];

export type Color = "w" | "b";
export type ColorChoice = Color | "random";

/** Bỏ ký tự dễ nhầm 0/O, 1/I/L. */
export const ROOM_ID_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_ID_LENGTH = 6;

export const MAX_MESSAGE_BYTES = 2048;
export const MAX_MESSAGES_PER_SECOND = 20;
export const FIRST_MOVE_TIMEOUT_MS = 60_000;
export const WAITING_TTL_MS = 30 * 60_000;
export const OVER_TTL_MS = 30 * 60_000;
export const ROOM_MAX_AGE_MS = 24 * 60 * 60_000;

/** "10+0" -> { baseMs: 600000, incrementMs: 0 } */
export function parseTimeControl(tc: TimeControl): { baseMs: number; incrementMs: number } {
  const [m, i] = tc.split("+").map(Number);
  return { baseMs: m * 60_000, incrementMs: i * 1000 };
}

export function isTimeControl(v: unknown): v is TimeControl {
  return typeof v === "string" && (TIME_CONTROLS as readonly string[]).includes(v);
}

export function normalizeRoomId(input: string): string {
  return input.trim().toUpperCase();
}

export function isRoomId(v: string): boolean {
  return v.length === ROOM_ID_LENGTH && [...v].every((c) => ROOM_ID_ALPHABET.includes(c));
}

export type RoomStatus = "waiting" | "playing" | "over";

export type GameReason =
  | "checkmate"
  | "timeout"
  | "resign"
  | "stalemate"
  | "insufficient"
  | "threefold"
  | "fifty"
  // Cờ tướng
  | "perpetual-check"
  | "repetition"
  | "move-limit"
  | "agreement"
  | "aborted";

export interface GameResult {
  winner: Color | null;
  reason: GameReason;
}

export interface CreateRoomBody {
  timeControl: TimeControl;
  color: ColorChoice;
  name: string;
}

export interface CreateRoomResponse {
  roomId: string;
  seatToken: string;
  color: Color;
}

export interface SeatInfo {
  name: string;
  connected: boolean;
}

export interface RoomState {
  roomId: string;
  status: RoomStatus;
  timeControl: TimeControl;
  /** Các nước đã đi, dạng UCI (e2e4, e7e8q). */
  moves: string[];
  fen: string;
  white: SeatInfo | null;
  black: SeatInfo | null;
  clock: { whiteMs: number; blackMs: number; turnStartedAt: number | null };
  drawOfferBy: Color | null;
  rematchOfferBy: Color | null;
  result: GameResult | null;
  serverNow: number;
  /** Số thứ tự ván trong phòng (bắt đầu từ 1), để client biết khi nào là ván mới. */
  game: number;
}

export type ClientMessage =
  | { type: "hello"; seatToken?: string; name: string }
  | { type: "move"; ply: number; uci: string }
  | { type: "resign" }
  | { type: "draw:offer" }
  | { type: "draw:accept" }
  | { type: "draw:decline" }
  | { type: "rematch:offer" }
  | { type: "rematch:accept" }
  | { type: "ping"; t: number };

export type RejectReason = "illegal" | "not-your-turn" | "stale" | "not-playing";
export type ErrorCode = "not-found" | "full" | "bad-token" | "bad-message";

export type ServerMessage =
  | { type: "welcome"; seatToken: string; you: Color }
  | ({ type: "state" } & RoomState)
  | { type: "reject"; reason: RejectReason; ply: number }
  | { type: "error"; code: ErrorCode }
  | { type: "pong"; t: number; serverNow: number };
