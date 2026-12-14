import { describe, expect, it } from "vitest";
import {
  BOT_DELAY_MS,
  DISCONNECT_GRACE_MS,
  MAX_TIMEOUTS,
  sanitizeName,
  TURN_GRACE_MS,
  TURN_MS,
} from "@playground/ludo-protocol";
import {
  createRoom,
  join,
  leave,
  move,
  nextAlarm,
  roll,
  setConnected,
  start,
  tick,
  toState,
} from "./ludo-logic";

let n = 0;
const newToken = () => `t${++n}`;
const rng6 = () => 5; // rollDie -> 6
const rng3 = () => 2; // rollDie -> 3
const STEP = TURN_MS + TURN_GRACE_MS;

/** Phòng `count` người đã bắt đầu, mọi người đang kết nối; trả về phòng và vé theo ghế. */
function playing(count: number, now = 0) {
  const room = createRoom("ABCDEF", "Host", "h", now);
  join(room, "h", "", newToken, now);
  for (let i = 1; i < count; i++) join(room, undefined, `P${i}`, newToken, now);
  expect(start(room, "h", now)).toBe(true);
  return { room, tokens: room.members.map((m) => m.token) };
}

describe("phòng chờ", () => {
  it("tối đa 4 người, ván đã bắt đầu thì không vào mới", () => {
    const room = createRoom("ABCDEF", "Host", "h", 0);
    for (let i = 0; i < 3; i++) expect(join(room, undefined, "x", newToken, 0).ok).toBe(true);
    expect(join(room, undefined, "x", newToken, 0)).toEqual({ ok: false, code: "full" });
    start(room, "h", 0);
    expect(join(room, undefined, "x", newToken, 0)).toEqual({ ok: false, code: "started" });
    expect(join(room, "lạ", "x", newToken, 0)).toEqual({ ok: false, code: "bad-token" });
  });

  it("chỉ chủ phòng bắt đầu và cần từ 2 người", () => {
    const room = createRoom("ABCDEF", "Host", "h", 0);
    expect(start(room, "h", 0)).toBe(false);
    const j = join(room, undefined, "Lan", newToken, 0);
    if (!j.ok) throw new Error();
    expect(start(room, j.token, 0)).toBe(false);
    expect(start(room, "h", 0)).toBe(true);
  });

  it.each([
    [2, ["red", "yellow"]],
    [3, ["red", "green", "yellow"]],
    [4, ["red", "green", "yellow", "blue"]],
  ])("%i người: màu theo thứ tự vào phòng", (count, colors) => {
    const { room } = playing(count);
    expect(room.game!.seats.map((s) => s.color)).toEqual(colors);
    expect(room.members.map((m) => m.seat)).toEqual(colors.map((_, i) => i));
  });

  it("chủ phòng rời thì chuyển cho người vào sớm nhất", () => {
    const room = createRoom("ABCDEF", "Host", "h", 0);
    join(room, undefined, "Lan", newToken, 0);
    leave(room, "h", 0);
    expect(toState(room, 0).players).toMatchObject([{ name: "Lan", host: true }]);
  });

  it("mất kết nối quá 60 giây ở phòng chờ thì bị gỡ", () => {
    const room = createRoom("ABCDEF", "Host", "h", 0);
    join(room, "h", "", newToken, 0);
    join(room, undefined, "Lan", newToken, 0);
    setConnected(room, "h", false, 1000);
    tick(room, 1000 + DISCONNECT_GRACE_MS - 1);
    expect(room.members).toHaveLength(2);
    tick(room, 1000 + DISCONNECT_GRACE_MS);
    expect(room.members.map((m) => m.name)).toEqual(["Lan"]);
    expect(room.hostToken).not.toBe("h");
  });
});

describe("đổ và đi quân", () => {
  it("chỉ đúng người, đúng seq, đúng pha", () => {
    const { room, tokens } = playing(2);
    expect(roll(room, tokens[1], room.seq, 0)).toEqual({ ok: false, reason: "not-your-turn" });
    expect(roll(room, tokens[0], room.seq - 1, 0)).toEqual({ ok: false, reason: "stale" });
    expect(move(room, tokens[0], room.seq, 0, 0)).toEqual({ ok: false, reason: "not-your-turn" });
    const r = roll(room, tokens[0], room.seq, 0, rng6);
    expect(r.ok && r.events[0]).toMatchObject({ type: "roll", seat: 0, dice: 6 });
    expect(room.game!.phase).toBe("move");
    expect(move(room, tokens[0], room.seq, 1, 0).ok).toBe(true); // quân 1 ra quân
  });

  it("quân không đi được thì illegal; không có nước đi thì qua lượt và tăng seq", () => {
    const { room, tokens } = playing(2);
    const seq = room.seq;
    roll(room, tokens[0], seq, 0, rng3);
    expect(room.game!.turn).toBe(1);
    expect(room.seq).toBe(seq + 1);
    expect(room.deadline).toBe(STEP);
    roll(room, tokens[1], room.seq, 0, rng6);
    expect(move(room, tokens[1], room.seq, 9, 0)).toEqual({ ok: false, reason: "illegal" });
  });
});

describe("hết giờ lượt", () => {
  it("hết hạn thì bỏ lượt và tăng bộ đếm; hành động đặt lại về 0", () => {
    const { room, tokens } = playing(2);
    tick(room, STEP - 1);
    expect(room.game!.turn).toBe(0);
    tick(room, STEP);
    expect(room.game!.turn).toBe(1);
    expect(room.timeouts).toEqual([1, 0]);
    roll(room, tokens[1], room.seq, STEP + 1, rng3);
    expect(room.timeouts).toEqual([1, 0]);
    roll(room, tokens[0], room.seq, STEP + 2, rng3);
    expect(room.timeouts).toEqual([0, 0]);
  });

  it("lần hết giờ liên tiếp thứ 6 thì rời bàn, máy thay", () => {
    const { room, tokens } = playing(2);
    let t = 0;
    // Ghế 0 hết giờ, ghế 1 đổ để vòng sau lại đến ghế 0.
    for (let i = 0; i <= MAX_TIMEOUTS; i++) {
      t += STEP;
      tick(room, t);
      expect(room.members[0].replaced).toBe(i === MAX_TIMEOUTS);
      if (i < MAX_TIMEOUTS) roll(room, tokens[1], room.seq, t, rng3);
    }
    expect(room.game!.seats[0].kind).toBe("medium");
    expect(room.status).toBe("playing");
  });
});

describe("mất kết nối và máy thay", () => {
  it("đủ 60 giây thì máy thay và tự chơi cách nhau BOT_DELAY_MS", () => {
    const { room, tokens } = playing(2);
    setConnected(room, "h", false, 1000);
    tick(room, 1000 + DISCONNECT_GRACE_MS - 1);
    expect(room.members[0].replaced).toBe(false);
    // Trong lúc chờ, ghế 0 đã hết giờ một lần; ghế 1 đổ để lượt quay lại ghế 0.
    roll(room, tokens[1], room.seq, 1000 + DISCONNECT_GRACE_MS - 1, rng3);
    const at = 1000 + DISCONNECT_GRACE_MS;
    tick(room, at);
    expect(room.members[0].replaced).toBe(true);
    expect(room.game!.seats[0].kind).toBe("medium");
    expect(room.botAt).toBe(at + BOT_DELAY_MS);
    const r = tick(room, at + BOT_DELAY_MS, rng6);
    expect(r.events[0]).toMatchObject({ type: "roll", seat: 0, dice: 6 });
    expect(room.botAt).toBe(at + 2 * BOT_DELAY_MS);
    expect(nextAlarm(room)).toBe(at + 2 * BOT_DELAY_MS);
  });

  it("nối lại trong hạn thì giữ ghế; sau khi máy thay thì báo replaced", () => {
    const { room, tokens } = playing(2);
    setConnected(room, "h", false, 0);
    expect(join(room, tokens[0], "", newToken, 1000).ok).toBe(true);
    tick(room, DISCONNECT_GRACE_MS + 1);
    expect(room.members[0].replaced).toBe(false);
    setConnected(room, "h", false, 2000);
    tick(room, 2000 + DISCONNECT_GRACE_MS);
    expect(join(room, tokens[0], "", newToken, 99999)).toEqual({ ok: false, code: "replaced" });
  });

  it("hết người thật thì ván dừng (aborted)", () => {
    const { room, tokens } = playing(2);
    leave(room, tokens[0], 0);
    leave(room, tokens[1], 0);
    expect(room.status).toBe("over");
    expect(room.aborted).toBe(true);
    expect(room.deadline).toBeNull();
    expect(toState(room, 0).aborted).toBe(true);
  });
});

describe("sanitizeName", () => {
  it("cắt, bỏ ký tự điều khiển, rỗng thì Khách", () => {
    expect(sanitizeName("  Lan\n ")).toBe("Lan");
    expect(sanitizeName("a".repeat(40))).toHaveLength(16);
    expect(sanitizeName("   ")).toBe("Khách");
    expect(sanitizeName(5)).toBe("Khách");
  });
});
