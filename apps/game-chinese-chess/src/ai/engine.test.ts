import { describe, expect, it } from "vitest";
import { legalMoves, legalMovesInt, outcome, play, fromFen, START_FEN } from "@playground/xiangqi";
import { PARAMS, evaluate, searchBestMove } from "./engine";

function fen(rows: Record<number, string>, turn: "w" | "b" = "w") {
  const board = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((r) => rows[r] ?? "9").join("/");
  return `${board} ${turn} - - 0 1`;
}
const seeded =
  (seed = 1) =>
  () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

const MATE1 = fen({ 9: "4k4", 8: "R8", 0: "3K3R1" });
// Đỏ: xe a7 + xe h0; Đen chỉ có tướng e9 -> chiếu bí sau 2 nước đi của Đỏ.
const MATE2 = fen({ 9: "4k4", 7: "R8", 0: "3K3R1" });

describe("engine", () => {
  it("Vừa và Khó chọn nước chiếu bí khi có bí 1 nước", () => {
    for (const level of ["medium", "hard"] as const) {
      const r = searchBestMove([], level, { fen: MATE1 })!;
      expect(outcome([r.uci], MATE1)).toEqual({ winner: "w", reason: "checkmate" });
    }
  });

  it("Khó tìm được bí 2 nước: mọi nước đáp của Đen đều bị bí ngay sau đó", () => {
    const r = searchBestMove([], "hard", { fen: MATE2 })!;
    const after = play(fromFen(MATE2), r.uci);
    for (const reply of legalMoves(after)) {
      const moves = [r.uci, reply];
      const mates = legalMoves(play(after, reply)).some(
        (m) => outcome([...moves, m], MATE2)?.reason === "checkmate",
      );
      expect(mates, `đáp ${reply}`).toBe(true);
    }
  });

  it("Vừa không để mất xe không được bảo vệ", () => {
    // Mã đen g7 đang dọa xe đỏ e6 (chân mã f7 trống).
    const f = fen({ 9: "5k3", 7: "6n2", 6: "4R4", 0: "3K5" });
    const r = searchBestMove([], "medium", { fen: f })!;
    const after = play(fromFen(f), r.uci);
    const loses = legalMoves(after).some((m) => {
      const to = m.slice(2, 4);
      return after.b[Number(to[1]) * 9 + to.charCodeAt(0) - 97] === 4;
    });
    expect(loses).toBe(false);
  });

  it("Dễ có ngẫu nhiên nhưng tất định khi cố định random; luôn đi nước hợp lệ", () => {
    const a = searchBestMove([], "easy", { random: seeded(3) })!;
    const b = searchBestMove([], "easy", { random: seeded(3) })!;
    expect(a.uci).toBe(b.uci);
    expect(legalMoves(fromFen(START_FEN))).toContain(a.uci);
    const picks = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) => searchBestMove([], "easy", { random: seeded(s) })!.uci),
    );
    expect(picks.size).toBeGreaterThan(1);
  });

  it("deadlineMs 100 ms: trả kết quả < 250 ms và là nước hợp lệ", () => {
    const t = performance.now();
    const r = searchBestMove([], "hard", { deadlineMs: 100 })!;
    expect(performance.now() - t).toBeLessThan(250);
    expect(legalMoves(fromFen(START_FEN))).toContain(r.uci);
    expect(r.depth).toBeGreaterThanOrEqual(1);
  });

  it("không chọn nước dẫn tới chính mình thua vì chiếu dai khi còn nước khác", () => {
    const f = fen({ 9: "R3k4", 0: "3K5" }, "b");
    const cycle = ["e9e8", "a9a8", "e8e9", "a8a9"];
    const moves = [...cycle, ...cycle.slice(0, 3)]; // Đỏ sắp lặp lần thứ 3 bằng a8a9
    expect(outcome([...moves, "a8a9"], f)?.reason).toBe("perpetual-check");
    const r = searchBestMove(moves, "medium", { fen: f })!;
    expect(r.uci).not.toBe("a8a9");
    expect(outcome([...moves, r.uci], f)?.reason).not.toBe("perpetual-check");
  });

  it("hết nước thì trả null; chỉ còn một nước thì trả luôn", () => {
    expect(
      searchBestMove([], "medium", { fen: fen({ 9: "R3k4", 8: "R8", 0: "3K5" }, "b") }),
    ).toBeNull();
    const f = fen({ 9: "R3k4", 0: "3K5" }, "b");
    expect(legalMovesInt(fromFen(f))).toHaveLength(1);
    expect(searchBestMove([], "hard", { fen: f })?.uci).toBe("e9e8");
  });

  it("đánh giá đối xứng và tham số ba mức đúng spec", () => {
    const p = fromFen(START_FEN);
    expect(evaluate(p)).toBe(evaluate({ ...p, turn: p.turn === 1 ? -1 : 1 }) * -1);
    expect(PARAMS.easy.budgetMs).toBe(200);
    expect(PARAMS.medium.depth).toBe(3);
    expect(PARAMS.hard.depth).toBe(6);
  });
});
