// Kiểu tin nhắn dùng chung giữa apps/game-ludo và apps/chess-server (chỉ kiểu và hằng số).
// Mã phòng dùng lại ROOM_ID_ALPHABET, normalizeRoomId, isRoomId của @playground/chess-protocol.
import type { Event, GameState } from "@playground/ludo-engine";

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS_TO_START = 2;
export const MAX_NAME_LENGTH = 16;

export const MAX_MESSAGE_BYTES = 2048;
export const MAX_MESSAGES_PER_SECOND = 20;

/** Thời gian một bước (đổ hoặc chọn quân) + bù hoạt ảnh phía client. */
export const TURN_MS = 30_000;
export const TURN_GRACE_MS = 2_000;
/** Mất kết nối quá thời gian này thì máy thay ghế. */
export const DISCONNECT_GRACE_MS = 60_000;
/** Hết giờ liên tiếp vượt số này (lần thứ 6) thì rời bàn. */
export const MAX_TIMEOUTS = 5;
/** Khoảng cách tối thiểu giữa hai hành động của máy để client kịp chạy hoạt ảnh. */
export const BOT_DELAY_MS = 1_500;
export const WAITING_TTL_MS = 30 * 60_000;
export const OVER_TTL_MS = 30 * 60_000;
export const ROOM_MAX_AGE_MS = 24 * 60 * 60_000;

export type RoomStatus = "waiting" | "playing" | "over";

export interface PlayerInfo {
  name: string;
  connected: boolean;
  host: boolean;
  /** Chỉ số ghế trong `game.seats`, hoặc null ở phòng chờ. */
  seat: number | null;
  /** Ghế đã được máy thay (mất kết nối quá hạn hoặc rời bàn). */
  replacedByBot: boolean;
}

export interface RoomState {
  roomId: string;
  status: RoomStatus;
  /** Theo thứ tự vào phòng. */
  players: PlayerInfo[];
  game: GameState | null;
  /** Hạn chót của bước hiện tại, ms theo giờ server; null khi không có đồng hồ. */
  deadline: number | null;
  /** Số lần hết giờ liên tiếp theo ghế. */
  timeouts: number[];
  /** Ván bị dừng vì không còn người thật. */
  aborted: boolean;
  seq: number;
  serverNow: number;
}

export type ClientMessage =
  | { type: "hello"; seatToken?: string; name: string }
  | { type: "start" }
  | { type: "roll"; seq: number }
  | { type: "move"; seq: number; piece: number }
  | { type: "leave" }
  | { type: "ping"; t: number };

export type RejectReason = "illegal" | "not-your-turn" | "stale" | "not-playing";
export type ErrorCode = "not-found" | "full" | "started" | "bad-token" | "replaced" | "bad-message";

export type ServerMessage =
  | { type: "welcome"; seatToken: string; you: number }
  | ({ type: "state" } & RoomState)
  | { type: "update"; seq: number; events: Event[]; state: RoomState }
  | { type: "reject"; reason: RejectReason; seq: number }
  | { type: "error"; code: ErrorCode }
  | { type: "pong"; t: number; serverNow: number };

export interface CreateRoomRequest {
  name: string;
}
export interface CreateRoomResponse {
  roomId: string;
  seatToken: string;
}

/** Cắt khoảng trắng, bỏ ký tự điều khiển, tối đa 16 ký tự; rỗng thì "Khách". */
export function sanitizeName(input: unknown): string {
  const s = typeof input === "string" ? input : "";
  // eslint-disable-next-line no-control-regex
  const clean = s.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return [...clean].slice(0, MAX_NAME_LENGTH).join("").trim() || "Khách";
}
