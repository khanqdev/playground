// Logic phòng cờ tướng. Dùng lại phần không phụ thuộc luật của room-logic (ghế, tin nhắn, hết hạn)
// và chỉ viết lại các hàm đụng tới luật: applyMove, tick, toState. Không sửa code Chess.
import {
  FIRST_MOVE_TIMEOUT_MS,
  parseTimeControl,
  type Color,
  type GameResult,
  type RoomState,
} from "@playground/chess-protocol";
import { hasAttackers, isIccs, outcome, replay, toFen } from "@playground/xiangqi";
import { expiresAt, type MoveOutcome, type Room } from "./room-logic";

export {
  applyMessage,
  colorOfToken,
  createRoom,
  expiresAt,
  join,
  nextAlarm,
  type Room,
} from "./room-logic";

const turnOf = (room: Room): Color => (room.moves.length % 2 === 0 ? "w" : "b");
const clockLeft = (room: Room, c: Color) => (c === "w" ? room.whiteMs : room.blackMs);

function finish(room: Room, result: GameResult, now: number) {
  room.status = "over";
  room.result = result;
  room.turnStartedAt = null;
  room.firstMoveDeadline = null;
  room.drawOfferBy = null;
  room.idleSince = now;
}

/** Bên `loser` hết giờ: đối thủ thắng, trừ khi đối thủ không còn quân tấn công thì hòa. */
export function timeoutResult(moves: string[], loser: Color): GameResult {
  const winner = loser === "w" ? "b" : "w";
  return hasAttackers(replay(moves), winner)
    ? { winner, reason: "timeout" }
    : { winner: null, reason: "insufficient" };
}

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
  if (!isIccs(uci)) return { ok: false, reason: "illegal" };

  // Hết giờ trước khi nước đi tới thì tính thua giờ, không nhận nước đi.
  if (room.turnStartedAt !== null && now - room.turnStartedAt >= clockLeft(room, color)) {
    tick(room, now);
    return { ok: false, reason: "not-playing" };
  }

  const next = [...room.moves, uci];
  try {
    replay(next);
  } catch {
    return { ok: false, reason: "illegal" };
  }

  if (room.turnStartedAt !== null) {
    const left =
      clockLeft(room, color) -
      (now - room.turnStartedAt) +
      parseTimeControl(room.timeControl).incrementMs;
    if (color === "w") room.whiteMs = left;
    else room.blackMs = left;
  }
  room.moves = next;
  room.drawOfferBy = null;

  if (next.length === 2) {
    // Đen đã đi nước đầu: đồng hồ của Đỏ bắt đầu chạy.
    room.turnStartedAt = now;
    room.firstMoveDeadline = null;
  } else if (next.length === 1) {
    room.firstMoveDeadline = now + FIRST_MOVE_TIMEOUT_MS;
  } else {
    room.turnStartedAt = now;
  }

  const result = outcome(next);
  if (result) finish(room, result, now);
  return { ok: true };
}

/** Xử lý các mốc đã tới hạn (hết giờ, huỷ ván, hết hạn phòng). */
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
      finish(room, timeoutResult(room.moves, mover), now);
      return "changed";
    }
  }
  return "none";
}

export function toState(room: Room, connected: Record<Color, boolean>, now: number): RoomState {
  const seat = (c: Color) =>
    room.seats[c] ? { name: room.seats[c]!.name, connected: connected[c] } : null;
  return {
    roomId: room.roomId,
    status: room.status,
    timeControl: room.timeControl,
    moves: room.moves,
    fen: toFen(replay(room.moves)),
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
