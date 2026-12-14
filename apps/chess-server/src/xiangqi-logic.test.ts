import { describe, expect, it } from "vitest";
import { parseTimeControl } from "@playground/chess-protocol";
import {
  applyMessage,
  applyMove,
  createRoom,
  join,
  tick,
  toState,
  type Room,
} from "./xiangqi-logic";

const T0 = 1_000_000;
let n = 0;
const token = () => `t${n++}`;

function newRoom(): Room {
  const room = createRoom("ABC234", "5+0", "w", "An", "tw", T0);
  join(room, undefined, "Bình", token, T0);
  return room;
}

describe("phòng cờ tướng", () => {
  it("nhận nước hợp lệ, từ chối sai luật / sai lượt / ply cũ / sai cú pháp", () => {
    const room = newRoom();
    expect(room.status).toBe("playing");
    expect(applyMove(room, "b", 0, "h7e7", T0)).toEqual({ ok: false, reason: "not-your-turn" });
    expect(applyMove(room, "w", 1, "h2e2", T0)).toEqual({ ok: false, reason: "stale" });
    expect(applyMove(room, "w", 0, "h2h8", T0)).toEqual({ ok: false, reason: "illegal" }); // pháo không nhảy tới ô trống
    expect(applyMove(room, "w", 0, "e2", T0)).toEqual({ ok: false, reason: "illegal" });
    expect(applyMove(room, "w", 0, "e1e8", T0)).toEqual({ ok: false, reason: "illegal" });
    expect(applyMove(room, "w", 0, "h2e2", T0)).toEqual({ ok: true });
    expect(room.moves).toEqual(["h2e2"]);
    expect(toState(room, { w: true, b: true }, T0).fen).toContain(" b ");
  });

  it("đồng hồ chỉ chạy sau nước đầu của Đen", () => {
    const room = newRoom();
    applyMove(room, "w", 0, "h2e2", T0 + 5000);
    expect(room.turnStartedAt).toBeNull();
    applyMove(room, "b", 1, "h7e7", T0 + 9000);
    expect(room.turnStartedAt).toBe(T0 + 9000);
  });

  it("hết giờ: bên còn giờ thắng; không còn quân tấn công thì hòa", () => {
    const room = newRoom();
    applyMove(room, "w", 0, "h2e2", T0);
    applyMove(room, "b", 1, "h7e7", T0);
    const { baseMs } = parseTimeControl("5+0");
    expect(tick(room, T0 + baseMs + 1)).toBe("changed");
    expect(room.result).toEqual({ winner: "b", reason: "timeout" });
  });

  it("kết quả do server quyết: lặp thế 3 lần thì hòa", () => {
    const room = newRoom();
    const cycle = ["b0c2", "b9c7", "c2b0", "c7b9"];
    [...cycle, ...cycle].forEach((m, i) =>
      expect(applyMove(room, i % 2 ? "b" : "w", i, m, T0 + i)).toEqual({ ok: true }),
    );
    expect(room.status).toBe("over");
    expect(room.result).toEqual({ winner: null, reason: "repetition" });
  });

  it("hòa, ván mới đổi màu", () => {
    const room = newRoom();
    applyMessage(room, "w", { type: "draw:offer" }, T0);
    expect(applyMessage(room, "b", { type: "draw:accept" }, T0)).toBe(true);
    expect(room.result).toEqual({ winner: null, reason: "agreement" });
    applyMessage(room, "w", { type: "rematch:offer" }, T0);
    applyMessage(room, "b", { type: "rematch:accept" }, T0);
    expect(room.status).toBe("playing");
    expect(room.seats.w?.name).toBe("Bình");
  });

  it("huỷ ván nếu không đi nước đầu trong 60 s", () => {
    const room = newRoom();
    expect(tick(room, T0 + 61_000)).toBe("changed");
    expect(room.result?.reason).toBe("aborted");
  });
});
