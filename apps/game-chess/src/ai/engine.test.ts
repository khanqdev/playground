import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { searchBestMove } from "./engine";

const fixed = (v: number) => () => v;

describe("searchBestMove", () => {
  it("trả null khi hết nước đi", () => {
    // Trắng bị chiếu hết (mate của Fool).
    const moves = ["f2f3", "e7e5", "g2g4", "d8h4"];
    expect(searchBestMove(moves, "hard")).toBeNull();
  });

  it("luôn trả nước hợp lệ ở thế ban đầu, cả ba mức", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      const r = searchBestMove([], level)!;
      const g = new Chess();
      expect(() => g.move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4) })).not.toThrow();
    }
  }, 30_000); // tìm kiếm 3 mức mất ~1,6 s, runner chậm dễ quá 5 s

  it("Vừa và Khó chiếu hết khi có chiếu hết 1 nước", () => {
    // Trắng: Qh5 + Bc4 -> Qxf7#
    const moves = ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6"];
    for (const level of ["medium", "hard"] as const)
      expect(searchBestMove(moves, level, { random: fixed(0.5) })!.uci).toBe("h5f7");
  });

  it("Khó tìm được chiếu hết 2 nước", () => {
    // Hai xe: Ra7 (cắt hàng) rồi Rb8#. Trắng Kg1, Ra1 & Rb2; Đen Kh8... dùng thế quen thuộc.
    const fen = "7k/8/8/8/8/8/1R6/R5K1 w - - 0 1";
    const r = searchBestMove([], "hard", { fen, random: fixed(0.5), deadlineMs: 20_000 })!;
    const g = new Chess(fen);
    g.move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4) });
    // Sau nước này, mọi nước đáp của Đen phải dẫn tới chiếu hết 1 nước của Trắng.
    for (const reply of g.moves()) {
      const h = new Chess(g.fen());
      h.move(reply);
      const mate = h.moves({ verbose: true }).some((m) => {
        const k = new Chess(h.fen());
        k.move(m);
        return k.isCheckmate();
      });
      expect(mate).toBe(true);
    }
  });

  it("Vừa không để mất Hậu không được bảo vệ", () => {
    // Hậu Trắng d4 đang bị Mã Đen c6 đe dọa; chỉ giữ Hậu là đúng.
    const fen = "4k3/8/2n5/8/3Q4/8/8/4K3 w - - 0 1";
    const r = searchBestMove([], "medium", { fen, random: fixed(0.5) })!;
    expect(r.uci.startsWith("d4")).toBe(true);
    const g = new Chess(fen);
    g.move({ from: "d4", to: r.uci.slice(2, 4) });
    const attacked = g
      .moves({ verbose: true })
      .some((m) => m.to === r.uci.slice(2, 4) && m.captured === "q");
    expect(attacked).toBe(false);
  });

  it("máy ăn Hậu bỏ không", () => {
    const fen = "4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1";
    expect(searchBestMove([], "medium", { fen, random: fixed(0.5) })!.uci).toBe("d1d5");
  });

  it("Dễ có ngẫu nhiên, và tất định khi random cố định", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) seen.add(searchBestMove([], "easy")!.uci);
    expect(seen.size).toBeGreaterThan(1);
    const a = searchBestMove([], "easy", { random: fixed(0.3) })!.uci;
    const b = searchBestMove([], "easy", { random: fixed(0.3) })!.uci;
    expect(a).toBe(b);
  });

  it("tôn trọng hạn thời gian", () => {
    const t = performance.now();
    const r = searchBestMove([], "hard", { deadlineMs: 100 })!;
    expect(performance.now() - t).toBeLessThan(250);
    expect(r.uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
  });

  it("phong cấp ăn xe: máy chọn phong Hậu", () => {
    const fen = "1r5k/P7/8/8/8/8/8/K7 w - - 0 1";
    expect(searchBestMove([], "medium", { fen, random: fixed(0.5) })!.uci).toBe("a7b8q");
  });

  it("thế hòa (không đủ quân) đánh giá 0 nên không hỏng khi tìm", () => {
    const fen = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
    expect(searchBestMove([], "hard", { fen, deadlineMs: 100 })).not.toBeNull();
  });
});
