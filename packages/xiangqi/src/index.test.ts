import { describe, expect, it } from "vitest";
import {
  START_FEN,
  fromFen,
  inCheck,
  isLegal,
  legalMoves,
  legalMovesInt,
  legalTargets,
  make,
  outcome,
  play,
  replay,
  toFen,
  toVietNotation,
  toVietSpeech,
  unmake,
} from "./index";

/** Dựng FEN từ các hàng cần có (hàng 9 ở trên cùng); hàng không nêu là hàng trống. */
function fen(rows: Record<number, string>, turn: "w" | "b" = "w") {
  const board = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((r) => rows[r] ?? "9").join("/");
  return `${board} ${turn} - - 0 1`;
}
const pos = (rows: Record<number, string>, turn: "w" | "b" = "w") => fromFen(fen(rows, turn));

function perft(p: ReturnType<typeof fromFen>, d: number): number {
  const ms = legalMovesInt(p);
  if (d === 1) return ms.length;
  let n = 0;
  for (const m of ms) {
    const cap = make(p, m);
    n += perft(p, d - 1);
    unmake(p, m, cap);
  }
  return n;
}

describe("perft thế khởi đầu", () => {
  it("44 / 1920 / 79666 và FEN khứ hồi", () => {
    const p = fromFen(START_FEN);
    expect(perft(p, 1)).toBe(44);
    expect(perft(p, 2)).toBe(1920);
    expect(perft(p, 3)).toBe(79666);
    expect(toFen(p)).toBe(START_FEN);
  });
});

describe("cách đi từng quân", () => {
  it("tướng và sĩ ở trong cung", () => {
    const k = pos({ 9: "3k5", 1: "4K4" });
    // d1 bị loại vì lộ mặt tướng với tướng đen ở d9.
    expect(legalTargets(k, "e1").sort()).toEqual(["e0", "e2", "f1"]);
    expect(legalTargets(pos({ 9: "3k5", 0: "3AK4" }), "d0")).toEqual(["e1"]);
  });
  it("tượng bị cản mắt và không qua sông", () => {
    expect(legalTargets(pos({ 9: "3k5", 1: "3P5", 0: "2B1K4" }), "c0")).toEqual(["a2"]);
    expect(legalTargets(pos({ 9: "3k5", 4: "2B6", 0: "4K4" }), "c4").sort()).toEqual(["a2", "e2"]);
  });
  it("mã bị chặn chân", () => {
    expect(legalTargets(pos({ 9: "3k5", 0: "1N2K4" }), "b0").sort()).toEqual(["a2", "c2", "d1"]);
    expect(legalTargets(pos({ 9: "3k5", 1: "1P7", 0: "1N2K4" }), "b0")).toEqual(["d1"]);
  });
  it("pháo ăn đúng một ngòi", () => {
    const one = pos({ 9: "3k5", 5: "p8", 2: "P8", 0: "C3K4" });
    expect(legalMoves(one)).toContain("a0a5");
    expect(legalMoves(one)).not.toContain("a0a2");
    expect(legalMoves(one)).not.toContain("a0a3");
    expect(legalMoves(pos({ 9: "3k5", 5: "p8", 3: "P8", 2: "P8", 0: "C3K4" }))).not.toContain(
      "a0a5",
    );
    expect(legalMoves(pos({ 9: "3k5", 5: "p8", 0: "C3K4" }))).not.toContain("a0a5");
  });
  it("tốt qua sông mới đi ngang, không lùi", () => {
    expect(legalTargets(pos({ 9: "3k5", 3: "4P4", 0: "4K4" }), "e3")).toEqual(["e4"]);
    expect(legalTargets(pos({ 9: "3k5", 5: "4P4", 0: "4K4" }), "e5").sort()).toEqual([
      "d5",
      "e6",
      "f5",
    ]);
  });
});

describe("chiếu và tướng đối mặt", () => {
  it("không được lộ mặt tướng", () => {
    const p = pos({ 9: "4k4", 1: "4R4", 0: "4K4" });
    expect(isLegal(p, "e1a1")).toBe(false);
    expect(isLegal(p, "e1e5")).toBe(true);
  });
  it("tướng không tự đưa vào chỗ bị chiếu", () => {
    const p = pos({ 9: "5k3", 1: "3r5", 0: "4K4" });
    expect(inCheck(p)).toBe(false);
    expect(isLegal(p, "e0d0")).toBe(false);
    expect(isLegal(p, "e0e1")).toBe(false);
  });
  it("khi bị chiếu chỉ đi nước giải chiếu", () => {
    const p = pos({ 9: "5k3", 0: "3rK4" });
    expect(inCheck(p)).toBe(true);
    expect(legalMoves(p).sort()).toEqual(["e0d0", "e0e1"]);
  });
});

describe("kết thúc ván", () => {
  it("chiếu bí: bên bị bí thua", () => {
    expect(outcome([], fen({ 9: "R3k4", 8: "R8", 0: "3K5" }, "b"))).toEqual({
      winner: "w",
      reason: "checkmate",
    });
  });
  it("hết nước đi (không bị chiếu): bên hết nước thua", () => {
    const f = fen({ 9: "4k4", 8: "R8", 1: "3R1R3", 0: "3K5" }, "b");
    expect(inCheck(fromFen(f))).toBe(false);
    expect(outcome([], f)).toEqual({ winner: "w", reason: "stalemate" });
  });
  it("không còn quân tấn công thì hòa", () => {
    expect(outcome([], fen({ 9: "3k5", 0: "3AK4" }))).toEqual({
      winner: null,
      reason: "insufficient",
    });
  });
  it("lặp 3 lần, không bên nào chiếu: hòa", () => {
    const f = fen({ 9: "3k5", 0: "R3K4" });
    const cycle = ["a0a1", "d9d8", "a1a0", "d8d9"];
    expect(outcome(cycle, f)).toBeNull();
    expect(outcome([...cycle, ...cycle], f)).toEqual({ winner: null, reason: "repetition" });
  });
  it("lặp 3 lần, một bên chiếu liên tục: bên chiếu thua", () => {
    const f = fen({ 9: "R3k4", 0: "3K5" }, "b");
    const cycle = ["e9e8", "a9a8", "e8e9", "a8a9"];
    expect(outcome(cycle, f)).toBeNull();
    expect(outcome([...cycle, ...cycle], f)).toEqual({ winner: "b", reason: "perpetual-check" });
  });
  it("120 nửa nước không ăn quân thì hòa", () => {
    const f = fen({ 9: "3k5", 5: "R8", 4: "r8", 0: "4K4" });
    // Đi nước giả ngẫu nhiên tất định, tránh ăn quân và tránh kết thúc sớm.
    let seed = 7;
    const moves: string[] = [];
    while (moves.length < 120) {
      const p = replay(moves, f);
      const cands = legalMoves(p).filter((m) => {
        const t = p.b[(m.charCodeAt(3) - 48) * 9 + m.charCodeAt(2) - 97];
        if (t) return false;
        const r = outcome([...moves, m], f);
        return moves.length === 119 ? r?.reason === "move-limit" : r === null;
      });
      if (!cands.length) {
        moves.length = Math.max(0, moves.length - 2);
        continue;
      }
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      moves.push(cands[seed % cands.length]);
    }
    expect(outcome(moves, f)).toEqual({ winner: null, reason: "move-limit" });
  }, 30_000); // mỗi nước replay + tính outcome lại cả lịch sử (O(n²)), runner chậm dễ quá 5 s
});

describe("ký hiệu Việt", () => {
  const start = fromFen(START_FEN);
  it("pháo, mã, xe, của cả hai bên", () => {
    expect(toVietNotation(start, "h2e2")).toBe("P2-5");
    expect(toVietNotation(start, "h0g2")).toBe("M2.3");
    expect(toVietNotation(start, "i0i1")).toBe("X1.1");
    const after = play(start, "h2e2");
    expect(toVietNotation(after, "h7e7")).toBe("P8-5");
    expect(toVietSpeech(start, "h2e2")).toBe("Đỏ: Pháo 2 bình 5");
    expect(toVietSpeech(after, "b9c7")).toBe("Đen: Mã 2 tiến 3");
  });
  it("thoái", () => {
    expect(toVietNotation(pos({ 9: "3k5", 6: "R8", 0: "4K4" }), "a6a3")).toBe("X9/3");
  });
  it("hai quân cùng cột: trước/sau", () => {
    const p = pos({ 9: "3k5", 2: "R8", 1: "R8", 0: "4K4" });
    expect(toVietNotation(p, "a2a3")).toBe("Xt.1");
    expect(toVietNotation(p, "a1b1")).toBe("Xs-8");
  });
  it("replay ném lỗi khi nước sai", () => {
    expect(() => replay(["a0a5"])).toThrow();
  });
});
