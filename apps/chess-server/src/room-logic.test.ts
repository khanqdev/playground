import { describe, expect, it } from "vitest";
import {
  applyMessage,
  applyMove,
  createRoom,
  expiresAt,
  join,
  nextAlarm,
  tick,
  toState,
  cannotMate,
  timeoutResult,
  type Room,
} from "./room-logic";

let n = 0;
const tok = () => `t${++n}`;
const T0 = 1_000_000;

function started(tc: "3+2" | "5+0" | "10+0" | "15+10" = "10+0"): Room {
  const room = createRoom("ABC234", tc, "w", "A", "tokA", T0);
  join(room, undefined, "B", () => "tokB", T0);
  return room;
}
const play = (room: Room, ucis: string[], t = T0 + 1000) =>
  ucis.forEach((u, i) =>
    expect(
      applyMove(room, room.moves.length % 2 ? "b" : "w", room.moves.length, u, t + i * 1000).ok,
    ).toBe(true),
  );

describe("ghế và vé", () => {
  it("cấp ghế còn lại và bắt đầu ván khi đủ hai người", () => {
    const room = createRoom("ABC234", "10+0", "b", "A", "tokA", T0);
    expect(room.status).toBe("waiting");
    const r = join(room, undefined, "B", tok, T0);
    expect(r).toMatchObject({ ok: true, color: "w", isNew: true });
    expect(room.status).toBe("playing");
  });
  it("vé đúng về đúng ghế, người thứ ba bị từ chối, vé sai coi như không có vé", () => {
    const room = started();
    expect(join(room, "tokA", "A2", tok, T0)).toMatchObject({ ok: true, color: "w", isNew: false });
    expect(join(room, "tokB", "B", tok, T0)).toMatchObject({ ok: true, color: "b" });
    expect(join(room, "sai", "C", tok, T0)).toEqual({ ok: false, code: "full" });
    expect(join(room, undefined, "C", tok, T0)).toEqual({ ok: false, code: "full" });
  });
});

describe("nước đi", () => {
  it("nhận nước hợp lệ, từ chối sai lượt, ply cũ, nước phi pháp", () => {
    const room = started();
    expect(applyMove(room, "b", 0, "e7e5", T0)).toEqual({ ok: false, reason: "not-your-turn" });
    expect(applyMove(room, "w", 0, "e2e5", T0)).toEqual({ ok: false, reason: "illegal" });
    expect(applyMove(room, "w", 0, "xx", T0)).toEqual({ ok: false, reason: "illegal" });
    expect(applyMove(room, "w", 0, "e2e4", T0).ok).toBe(true);
    expect(applyMove(room, "w", 0, "d2d4", T0)).toEqual({ ok: false, reason: "stale" });
    expect(room.moves).toEqual(["e2e4"]);
  });
  it("chiếu hết: Scholar's mate", () => {
    const room = started();
    play(room, ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"]);
    expect(room.status).toBe("over");
    expect(room.result).toEqual({ winner: "w", reason: "checkmate" });
  });
  it("nhập thành và phong cấp", () => {
    const room = started();
    play(room, ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1g1"]);
    expect(toState(room, { w: true, b: true }, T0).fen.split(" ")[0]).toContain("RK1");
    expect(room.moves.at(-1)).toBe("e1g1");
  });
  it("hòa vì lặp lại 3 lần", () => {
    const room = started();
    play(room, ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]);
    expect(room.result).toEqual({ winner: null, reason: "threefold" });
  });
});

describe("đồng hồ", () => {
  it("không chạy trước nước đầu của Đen, rồi trừ giờ và cộng increment", () => {
    const room = started("15+10");
    applyMove(room, "w", 0, "e2e4", T0 + 5000);
    expect(room.turnStartedAt).toBeNull();
    applyMove(room, "b", 1, "e7e5", T0 + 9000);
    expect(room.turnStartedAt).toBe(T0 + 9000);
    expect(room.whiteMs).toBe(15 * 60_000);
    applyMove(room, "w", 2, "g1f3", T0 + 12_000);
    expect(room.whiteMs).toBe(15 * 60_000 - 3000 + 10_000);
  });
  it("hết giờ: bên đang đi thua", () => {
    const room = started("5+0");
    play(room, ["e2e4", "e7e5"]);
    const start = room.turnStartedAt!;
    expect(tick(room, start + 299_999)).toBe("none");
    expect(nextAlarm(room)).toBe(start + 300_000);
    expect(tick(room, start + 300_000)).toBe("changed");
    expect(room.result).toEqual({ winner: "b", reason: "timeout" });
  });
  it("hết giờ mà đối thủ không đủ quân chiếu hết thì hòa", () => {
    const fen = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1";
    expect(timeoutResult(fen, "w")).toEqual({ winner: null, reason: "insufficient" });
    expect(timeoutResult(fen, "b")).toEqual({ winner: "w", reason: "timeout" });
    expect(cannotMate("4k3/8/8/8/8/8/8/B3K3 w - - 0 1", "w")).toBe(true);
  });
  it("huỷ ván nếu không đi nước đầu trong 60 s, kể cả nước đầu của Đen", () => {
    const room = started();
    expect(tick(room, T0 + 59_999)).toBe("none");
    expect(tick(room, T0 + 60_000)).toBe("changed");
    expect(room.result).toEqual({ winner: null, reason: "aborted" });
    const r2 = started();
    applyMove(r2, "w", 0, "e2e4", T0 + 10_000);
    expect(tick(r2, T0 + 69_999)).toBe("none");
    expect(tick(r2, T0 + 70_000)).toBe("changed");
    expect(r2.result?.reason).toBe("aborted");
  });
  it("nước đi tới sau khi hết giờ không được nhận", () => {
    const room = started("5+0");
    play(room, ["e2e4", "e7e5"]);
    const out = applyMove(room, "w", 2, "g1f3", room.turnStartedAt! + 400_000);
    expect(out.ok).toBe(false);
    expect(room.result?.reason).toBe("timeout");
  });
});

describe("xin hòa, đầu hàng, ván mới", () => {
  it("xin hòa rồi đồng ý; nước đi huỷ lời mời", () => {
    const room = started();
    expect(applyMessage(room, "w", { type: "draw:offer" }, T0)).toBe(true);
    expect(applyMessage(room, "w", { type: "draw:accept" }, T0)).toBe(false);
    applyMove(room, "w", 0, "e2e4", T0);
    expect(room.drawOfferBy).toBeNull();
    applyMessage(room, "b", { type: "draw:offer" }, T0);
    expect(applyMessage(room, "w", { type: "draw:decline" }, T0)).toBe(true);
    applyMessage(room, "b", { type: "draw:offer" }, T0);
    applyMessage(room, "w", { type: "draw:accept" }, T0);
    expect(room.result).toEqual({ winner: null, reason: "agreement" });
  });
  it("đầu hàng", () => {
    const room = started();
    applyMessage(room, "b", { type: "resign" }, T0);
    expect(room.result).toEqual({ winner: "w", reason: "resign" });
  });
  it("ván mới cần cả hai đồng ý và đổi màu", () => {
    const room = started();
    applyMessage(room, "b", { type: "resign" }, T0);
    expect(applyMessage(room, "w", { type: "rematch:offer" }, T0)).toBe(true);
    expect(room.status).toBe("over");
    expect(applyMessage(room, "b", { type: "rematch:accept" }, T0 + 5)).toBe(true);
    expect(room.status).toBe("playing");
    expect(room.seats.w?.token).toBe("tokB");
    expect(room.game).toBe(2);
    expect(room.moves).toEqual([]);
    expect(room.result).toBeNull();
  });
});

describe("hết hạn phòng", () => {
  it("phòng chờ hết hạn sau 30 phút, phòng xong sau 30 phút, tối đa 24 giờ", () => {
    const room = createRoom("ABC234", "10+0", "w", "A", "tokA", T0);
    expect(expiresAt(room)).toBe(T0 + 30 * 60_000);
    expect(tick(room, T0 + 30 * 60_000)).toBe("expired");
    const r2 = started();
    expect(expiresAt(r2)).toBe(T0 + 24 * 3600_000);
  });
});
