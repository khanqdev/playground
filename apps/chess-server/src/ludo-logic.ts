// Logic phòng Cờ cá ngựa online: hàm thuần trên `Room` (không đụng Durable Object), có test.
// Luật chơi nằm ở @playground/ludo-engine; file này lo ghế, đồng hồ lượt, mất kết nối và máy thay.
import {
  applyMove,
  applyRoll,
  chooseMove,
  COLORS,
  cryptoInt,
  newGame,
  rollDie,
  type Color,
  type Event,
  type GameState,
  type Rng,
} from "@playground/ludo-engine";
import {
  BOT_DELAY_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_TIMEOUTS,
  MIN_PLAYERS_TO_START,
  OVER_TTL_MS,
  ROOM_MAX_AGE_MS,
  sanitizeName,
  TURN_GRACE_MS,
  TURN_MS,
  WAITING_TTL_MS,
  type ErrorCode,
  type RejectReason,
  type RoomState,
  type RoomStatus,
} from "@playground/ludo-protocol";

export interface Member {
  token: string;
  name: string;
  connected: boolean;
  /** Lúc mất kết nối, null khi đang kết nối. */
  disconnectedAt: number | null;
  /** Chỉ số ghế trong `game.seats`, null ở phòng chờ. */
  seat: number | null;
  /** Máy đã thay ghế này (không lấy lại được). */
  replaced: boolean;
}

export interface Room {
  id: string;
  status: RoomStatus;
  /** Theo thứ tự vào phòng. */
  members: Member[];
  hostToken: string;
  game: GameState | null;
  seq: number;
  /** Hạn chót của bước hiện tại (chỉ khi đến lượt người thật). */
  deadline: number | null;
  /** Lúc máy được phép hành động (chỉ khi đến lượt máy). */
  botAt: number | null;
  timeouts: number[];
  aborted: boolean;
  createdAt: number;
  idleSince: number;
}

/** Màu theo số người: Đỏ rồi các ghế đối diện trước, theo thứ tự vào phòng. */
const SEAT_COLORS: Record<number, Color[]> = {
  2: ["red", "yellow"],
  3: ["red", "green", "yellow"],
  4: COLORS,
};

export function createRoom(id: string, name: string, token: string, now: number): Room {
  return {
    id,
    status: "waiting",
    members: [
      {
        token,
        name: sanitizeName(name),
        connected: false,
        disconnectedAt: now,
        seat: null,
        replaced: false,
      },
    ],
    hostToken: token,
    game: null,
    seq: 0,
    deadline: null,
    botAt: null,
    timeouts: [],
    aborted: false,
    createdAt: now,
    idleSince: now,
  };
}

export function expiresAt(room: Room): number {
  if (room.status === "waiting") return room.idleSince + WAITING_TTL_MS;
  if (room.status === "over") return room.idleSince + OVER_TTL_MS;
  return room.createdAt + ROOM_MAX_AGE_MS;
}

const memberOf = (room: Room, token: string) => room.members.find((m) => m.token === token);
const memberAtSeat = (room: Room, seat: number) => room.members.find((m) => m.seat === seat);

export function indexOfToken(room: Room, token: string): number {
  return room.members.findIndex((m) => m.token === token);
}

export type JoinResult =
  { ok: true; token: string; index: number; isNew: boolean } | { ok: false; code: ErrorCode };

export function join(
  room: Room,
  seatToken: string | undefined,
  name: string,
  newToken: () => string,
  now: number,
): JoinResult {
  if (seatToken !== undefined) {
    const m = memberOf(room, seatToken);
    if (!m) return { ok: false, code: "bad-token" };
    if (m.replaced) return { ok: false, code: "replaced" };
    m.connected = true;
    m.disconnectedAt = null;
    return { ok: true, token: m.token, index: room.members.indexOf(m), isNew: false };
  }
  if (room.status !== "waiting") return { ok: false, code: "started" };
  if (room.members.length >= MAX_PLAYERS) return { ok: false, code: "full" };
  const token = newToken();
  room.members.push({
    token,
    name: sanitizeName(name),
    connected: true,
    disconnectedAt: null,
    seat: null,
    replaced: false,
  });
  room.idleSince = now;
  return { ok: true, token, index: room.members.length - 1, isNew: true };
}

export function setConnected(room: Room, token: string, connected: boolean, now: number) {
  const m = memberOf(room, token);
  if (!m) return;
  m.connected = connected;
  m.disconnectedAt = connected ? null : now;
}

function removeWaiting(room: Room, token: string) {
  room.members = room.members.filter((m) => m.token !== token);
  if (room.hostToken === token) room.hostToken = room.members[0]?.token ?? "";
}

/** Đặt lại đồng hồ/máy theo ghế đang đến lượt (gọi sau mỗi lần đổi lượt). */
function afterChange(room: Room, now: number) {
  const g = room.game;
  room.botAt = null;
  room.deadline = null;
  if (room.status !== "playing" || !g) return;
  if (g.seats[g.turn].kind === "human") room.deadline = now + TURN_MS + TURN_GRACE_MS;
  else room.botAt = now + BOT_DELAY_MS;
}

/** Máy thay hẳn ghế của `m` tới hết ván; hết người thật thì dừng ván. */
function replace(room: Room, m: Member, now: number) {
  const g = room.game;
  if (!g || m.seat === null || m.replaced) return;
  m.replaced = true;
  room.game = { ...g, seats: g.seats.map((s, i) => (i === m.seat ? { ...s, kind: "medium" } : s)) };
  room.seq++;
  const humans = room.members.filter((x) => x.seat !== null && !x.replaced);
  if (humans.length === 0) {
    room.status = "over";
    room.aborted = true;
    room.idleSince = now;
  }
  if (m.seat === room.game.turn || room.status !== "playing") afterChange(room, now);
}

export function start(room: Room, token: string, now: number): boolean {
  if (room.status !== "waiting" || token !== room.hostToken) return false;
  if (room.members.length < MIN_PLAYERS_TO_START) return false;
  const colors = SEAT_COLORS[room.members.length];
  room.members.forEach((m, i) => (m.seat = i));
  room.game = newGame(
    colors.map((color) => ({ color, kind: "human" })),
    room.id,
  );
  room.timeouts = colors.map(() => 0);
  room.status = "playing";
  room.seq++;
  afterChange(room, now);
  return true;
}

export function leave(room: Room, token: string, now: number) {
  const m = memberOf(room, token);
  if (!m) return;
  if (room.status === "waiting") {
    removeWaiting(room, token);
    room.idleSince = now;
  } else if (room.status === "playing") {
    m.connected = false;
    m.disconnectedAt = now;
    replace(room, m, now);
  }
}

export type ActionResult = { ok: true; events: Event[] } | { ok: false; reason: RejectReason };

function commit(
  room: Room,
  res: { state: GameState; events: Event[] },
  seat: number | null,
  now: number,
) {
  room.game = res.state;
  room.seq++;
  if (seat !== null) room.timeouts[seat] = 0;
  if (res.state.phase === "over") {
    room.status = "over";
    room.idleSince = now;
    room.deadline = null;
    room.botAt = null;
  } else afterChange(room, now);
  return res.events;
}

/** Kiểm tra chung: đúng seq, đang chơi, đúng người và đúng pha. */
function guard(
  room: Room,
  token: string,
  seq: number,
  phase: "roll" | "move",
): ActionResult | number {
  const g = room.game;
  const m = memberOf(room, token);
  if (room.status !== "playing" || !g || !m || m.seat === null)
    return { ok: false, reason: "not-playing" };
  if (seq !== room.seq) return { ok: false, reason: "stale" };
  if (m.replaced || g.turn !== m.seat || g.phase !== phase)
    return { ok: false, reason: "not-your-turn" };
  return m.seat;
}

export function roll(
  room: Room,
  token: string,
  seq: number,
  now: number,
  rng: Rng = cryptoInt,
): ActionResult {
  const seat = guard(room, token, seq, "roll");
  if (typeof seat !== "number") return seat;
  return { ok: true, events: commit(room, applyRoll(room.game!, rollDie(rng)), seat, now) };
}

export function move(
  room: Room,
  token: string,
  seq: number,
  piece: number,
  now: number,
): ActionResult {
  const seat = guard(room, token, seq, "move");
  if (typeof seat !== "number") return seat;
  try {
    return { ok: true, events: commit(room, applyMove(room.game!, piece), seat, now) };
  } catch {
    return { ok: false, reason: "illegal" };
  }
}

export interface TickResult {
  events: Event[];
  expired: boolean;
}

/** Xử lý mọi việc đến hạn: hết hạn phòng, mất kết nối, hết giờ lượt, lượt của máy. */
export function tick(room: Room, now: number, rng: Rng = cryptoInt): TickResult {
  const events: Event[] = [];
  if (now >= expiresAt(room)) return { events, expired: true };

  for (const m of [...room.members]) {
    if (m.connected || m.disconnectedAt === null || now - m.disconnectedAt < DISCONNECT_GRACE_MS)
      continue;
    if (room.status === "waiting") removeWaiting(room, m.token);
    else if (room.status === "playing") replace(room, m, now);
  }

  for (let i = 0; i < 64 && room.status === "playing" && room.game; i++) {
    const g = room.game;
    if (room.botAt !== null && now >= room.botAt) {
      const res =
        g.phase === "roll"
          ? applyRoll(g, rollDie(rng))
          : applyMove(g, chooseMove(g, g.dice as number, "medium", rng));
      events.push(...commit(room, res, null, now));
    } else if (room.deadline !== null && now >= room.deadline) {
      const seat = g.turn;
      room.game = { ...g, turn: (seat + 1) % g.seats.length, phase: "roll", dice: null, sixes: 0 };
      room.seq++;
      room.timeouts[seat]++;
      if (room.timeouts[seat] > MAX_TIMEOUTS) {
        const m = memberAtSeat(room, seat);
        if (m) replace(room, m, now);
      }
      afterChange(room, now);
    } else break;
  }
  return { events, expired: false };
}

/** Thời điểm gần nhất cần xử lý (cho `setAlarm`). */
export function nextAlarm(room: Room): number {
  const times = [expiresAt(room)];
  if (room.deadline !== null) times.push(room.deadline);
  if (room.botAt !== null) times.push(room.botAt);
  for (const m of room.members) {
    if (!m.connected && m.disconnectedAt !== null && !m.replaced)
      times.push(m.disconnectedAt + DISCONNECT_GRACE_MS);
  }
  return Math.min(...times);
}

export function toState(room: Room, now: number): RoomState {
  return {
    roomId: room.id,
    status: room.status,
    players: room.members.map((m) => ({
      name: m.name,
      connected: m.connected,
      host: m.token === room.hostToken,
      seat: m.seat,
      replacedByBot: m.replaced,
    })),
    game: room.game,
    deadline: room.deadline,
    timeouts: room.timeouts,
    aborted: room.aborted,
    seq: room.seq,
    serverNow: now,
  };
}
