// Test bổ sung của QA: luật 50 nước, hết nước đi, không đủ quân (tự động), mốc alarm.
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { applyMove, createRoom, join, nextAlarm, type Room } from "./room-logic";

const T0 = 1_000_000;
function started(): Room {
  const room = createRoom("ABC234", "10+0", "w", "A", "tokA", T0);
  join(room, undefined, "B", () => "tokB", T0);
  return room;
}
const feed = (room: Room, ucis: string[]) => {
  for (const [i, u] of ucis.entries()) {
    const out = applyMove(
      room,
      room.moves.length % 2 ? "b" : "w",
      room.moves.length,
      u,
      T0 + 1000 + i,
    );
    if (!out.ok) throw new Error(`nước ${i} ${u} bị từ chối: ${out.reason}`);
  }
};

describe("QA: luật 50 nước", () => {
  it("hòa đúng ở nước thứ 100 không tốt/không ăn quân", () => {
    // Sinh chuỗi nước chỉ Mã/Tượng/Xe, không ăn, không lặp 3 lần.
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const g = new Chess();
    const ucis: string[] = [];
    while (ucis.length < 100) {
      const moves = g
        .moves({ verbose: true })
        .filter((m) => m.piece !== "p" && !m.captured && !m.san.includes("O"));
      if (!moves.length) {
        g.undo();
        ucis.pop();
        continue;
      }
      const m = moves[Math.floor(rnd() * moves.length)];
      g.move(m);
      if (g.isThreefoldRepetition()) {
        g.undo();
        continue;
      }
      ucis.push(m.from + m.to);
      if (g.isGameOver() && ucis.length < 100) throw new Error("chuỗi kết thúc sớm");
    }
    const room = started();
    feed(room, ucis.slice(0, 99));
    expect(room.status).toBe("playing");
    feed(room, ucis.slice(99));
    expect(room.result).toEqual({ winner: null, reason: "fifty" });
  }, 30_000); // sinh 100 nước bằng chess.js, runner chậm dễ quá 5 s
});

describe("QA: hết nước đi", () => {
  it("stalemate (Sam Loyd 19 nước)", () => {
    const room = started();
    feed(
      room,
      "e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6".split(
        " ",
      ),
    );
    expect(room.result).toEqual({ winner: null, reason: "stalemate" });
  });
});

describe("QA: alarm", () => {
  it("nextAlarm là mốc hết giờ của bên đang đi khi đồng hồ chạy", () => {
    const room = started();
    feed(room, ["e2e4", "e7e5"]);
    expect(nextAlarm(room)).toBe(room.turnStartedAt! + room.whiteMs);
  });
  it("nextAlarm là hạn 60 s khi chưa ai đi", () => {
    expect(nextAlarm(started())).toBe(T0 + 60_000);
  });
});
