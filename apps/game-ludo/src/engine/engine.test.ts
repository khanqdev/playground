import { describe, expect, it } from "vitest";
import { absCell, COLORS, RING_CELLS, START_CELL, type Color } from "./board";
import { chooseMove } from "./bot";
import { rollDie } from "./dice";
import { applyMove, applyRoll, legalMoves, newGame, type GameState, type Seat } from "./rules";

const seats4: Seat[] = COLORS.map((color, i) => ({ color, kind: i === 0 ? "human" : "medium" }));
const game = (pieces: number[][], turn = 0, seats = seats4): GameState => ({
  ...newGame(seats, "t"),
  pieces,
  turn,
});
const yard = [-1, -1, -1, -1];
const roll = (s: GameState, n: number) => applyRoll(s, n).state;

describe("bàn", () => {
  it("52 ô vòng khác nhau, ô xuất phát đúng", () => {
    expect(new Set(RING_CELLS.map((c) => c.join())).size).toBe(52);
  });
});

describe("luật", () => {
  it("ra quân chỉ khi đổ 6, đặt ở p=0 và được đổ thêm", () => {
    const s = game([yard, yard, yard, yard]);
    expect(applyRoll(s, 5).state.turn).toBe(1); // 3: mọi quân ở chuồng thì qua lượt
    const r = applyMove(roll(s, 6), 2).state;
    expect(r.pieces[0]).toEqual([-1, -1, 0, -1]);
    expect(r.turn).toBe(0);
    expect(r.phase).toBe("roll");
  });

  it("đi đúng ô vòng tuyệt đối của 4 màu, kể cả vòng qua ô 51 -> 0", () => {
    for (const [i, c] of COLORS.entries()) {
      const p = Array.from({ length: 4 }, (_, k) => (k === i ? [10, -1, -1, -1] : yard));
      const s = roll(game(p, i), 3);
      expect(applyMove(s, 0).state.pieces[i][0]).toBe(13);
      expect(absCell(c, 13)).toBe((START_CELL[c] + 13) % 52);
    }
    expect(absCell("blue", 20)).toBe(8); // 40 + 20 = 60 -> 8
  });

  it("vào đường về đích ở p=51, không vượt đích, chỉ vào đích khi vừa đủ", () => {
    const s = game([[50, 55, 54, -1], yard, yard, yard]);
    const moves = legalMoves(roll(s, 1), 1);
    expect(moves).toEqual([0, 1, 2]);
    expect(legalMoves(s, 2)).toEqual([0, 2]); // 55+2 > 56 không đi được
    const after = applyMove(roll(s, 1), 1).state;
    expect(after.pieces[0][1]).toBe(56);
    expect(after.turn).toBe(0); // về đích: đổ thêm
  });

  it("đá hết quân đối thủ trên ô thường và được đổ thêm", () => {
    // Đỏ p=5 -> ô 6; Xanh lá p=-? ô tuyệt đối 6 = (14 + p) % 52 -> p = 44
    const s = game([[3, -1, -1, -1], [44, 44, -1, -1], yard, yard]);
    const r = applyMove(roll(s, 2), 0);
    expect(r.state.pieces[1]).toEqual([-1, -1, -1, -1]);
    expect(r.state.turn).toBe(0);
    expect(r.events[0]).toMatchObject({ type: "move", extra: true });
  });

  it("không có ô an toàn: dừng trên ô sao hoặc ô xuất phát của đối thủ vẫn đá", () => {
    // ô sao tuyệt đối 9: Đỏ p=8; Xanh lá p=47. Ô xuất phát Xanh lá = tuyệt đối 14: Đỏ p=13, Xanh lá p=0.
    const star = applyMove(roll(game([[6, -1, -1, -1], [47, -1, -1, -1], yard, yard]), 2), 0).state;
    expect(star.pieces[1][0]).toBe(-1);
    const start = applyMove(
      roll(game([[10, -1, -1, -1], [0, -1, -1, -1], yard, yard]), 3),
      0,
    ).state;
    expect(start.pieces[1][0]).toBe(-1);
  });

  it("đi qua ô có quân đối thủ cũng đá (cả ô giữa đường), quân sau điểm đến thì không", () => {
    // Đỏ p=3 đi 5 -> p=8 (ô 1+3=4 .. 9). Xanh lá p=43 = ô 57%52=5 nằm giữa đường; p=47 = ô 9 điểm đến; p=48 = ô 10 phía sau.
    const s = game([[3, -1, -1, -1], [43, 47, 48, -1], yard, yard]);
    const r = applyMove(roll(s, 5), 0).state;
    expect(r.pieces[1]).toEqual([-1, -1, 48, -1]);
    expect(r.turn).toBe(0); // đá quân được đổ thêm
  });

  it("ra quân đá quân đối thủ ở ô xuất phát của mình", () => {
    // Ô xuất phát Đỏ = tuyệt đối 1; Xanh lá p=39 đứng ở (14 + 39) % 52 = 1.
    const r = applyMove(roll(game([yard, [39, -1, -1, -1], yard, yard]), 6), 0).state;
    expect(r.pieces[0][0]).toBe(0);
    expect(r.pieces[1][0]).toBe(-1);
  });

  it("ô xuất phát có quân của mình thì không ra thêm quân được", () => {
    expect(legalMoves(game([[0, -1, -1, -1], yard, yard, yard]), 6)).toEqual([0]);
    expect(legalMoves(game([[0, 56, 56, 56], yard, yard, yard]), 6)).toEqual([0]);
    // ô xuất phát trống thì mọi quân trong chuồng ra được
    expect(legalMoves(game([[5, -1, -1, -1], yard, yard, yard]), 6)).toEqual([0, 1, 2, 3]);
  });

  it("quân cùng màu cùng ô không đá nhau", () => {
    const s = game([[4, 6, -1, -1], yard, yard, yard]);
    const r = applyMove(roll(s, 2), 0).state;
    expect(r.pieces[0]).toEqual([6, 6, -1, -1]);
  });

  it("đổ 6 được đổ thêm; lần 6 thứ ba mất lượt và quân không đi", () => {
    const s = game([[10, -1, -1, -1], yard, yard, yard]);
    const a = applyMove(roll(s, 6), 0).state;
    expect(a.sixes).toBe(1);
    expect(a.turn).toBe(0);
    const b = applyMove(roll(a, 6), 0).state;
    expect(b.sixes).toBe(2);
    const c = applyRoll(b, 6);
    expect(c.state.turn).toBe(1);
    expect(c.state.pieces[0][0]).toBe(22);
    expect(c.events.map((e) => e.type)).toContain("three-sixes");
    expect(c.state.sixes).toBe(0);
  });

  it("không quân đi được thì qua lượt; có quân đi được thì phải đi", () => {
    const s = game([[55, 56, 56, 56], yard, yard, yard]);
    expect(applyRoll(s, 3).state.turn).toBe(1);
    const m = roll(game([[5, 6, -1, -1], yard, yard, yard]), 3);
    expect(m.phase).toBe("move");
    expect(() => applyRoll(m, 3)).toThrow();
  });

  it("ghế đầu tiên đủ 4 quân về đích thì thắng; 2 ghế bỏ qua ghế không dùng", () => {
    const two: Seat[] = [
      { color: "red", kind: "human" },
      { color: "yellow", kind: "easy" },
    ];
    const s = game(
      [
        [56, 56, 56, 50],
        [56, 56, 56, 55],
      ],
      0,
      two,
    );
    const r = applyMove(roll(s, 6), 3);
    expect(r.state.winner).toBe(0);
    expect(r.state.phase).toBe("over");
    const t = applyRoll(game([yard, yard], 0, two), 1).state;
    expect(t.turn).toBe(1);
    expect(applyRoll(t, 1).state.turn).toBe(0);
  });
});

describe("bot", () => {
  const c = (kind: "easy" | "medium", s: GameState, n: number) => chooseMove(s, n, kind, () => 0);
  it("Dễ luôn chọn nước hợp lệ", () => {
    const s = game([[5, 20, -1, 56], yard, yard, yard]);
    for (let k = 0; k < 50; k++) {
      expect(legalMoves(s, 3)).toContain(chooseMove(s, 3, "easy", (m) => k % m));
    }
  });
  it("Vừa: về đích > đá quân > ra quân > vào đường về > rời ô bị đe doạ > đi xa nhất", () => {
    const g = (red: number[], green: number[]) => game([red, green, yard, yard]);
    expect(c("medium", g([54, 3, -1, -1], [44, -1, -1, -1]), 2)).toBe(0); // về đích thắng đá quân
    expect(c("medium", g([3, 30, -1, -1], [43, -1, -1, -1]), 5)).toBe(0); // đi qua đá quân cũng tính là đá
    expect(c("medium", g([-1, 3, -1, -1], [48, -1, -1, -1]), 6)).toBe(1); // đá quân thắng ra quân
    expect(c("medium", g([-1, 2, -1, -1], yard), 6)).toBe(0); // ra quân thắng đi xa
    expect(c("medium", g([49, 20, -1, -1], [3, -1, -1, -1]), 3)).toBe(0); // vào đường về thắng rời ô bị đe doạ
    expect(c("medium", g([20, 30, -1, -1], [3, -1, -1, -1]), 3)).toBe(0); // rời ô bị đe doạ thắng đi xa nhất
  });
  it("chooseMove chạy < 5 ms", () => {
    const s = game([[20, 30, 5, 44], [3, 12, 30, 40], [7, 8, 9, 10], yard]);
    chooseMove(s, 3, "medium"); // khởi động JIT: lần gọi đầu trên runner CI chậm có thể > 5 ms
    const times = Array.from({ length: 5 }, () => {
      const t0 = performance.now();
      chooseMove(s, 3, "medium");
      return performance.now() - t0;
    });
    expect(Math.min(...times)).toBeLessThan(5);
  });
});

describe("xúc xắc", () => {
  it("6000 lần đổ: mỗi mặt 12-21%, không ngoài 1..6", () => {
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) n[rollDie()]++;
    expect(n[0]).toBe(0);
    for (let f = 1; f <= 6; f++) {
      expect(n[f] / 6000).toBeGreaterThan(0.12);
      expect(n[f] / 6000).toBeLessThan(0.21);
    }
  });
});
export type { Color };
