import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  analyze,
  isPromotion,
  legalTargets,
  materialDiff,
  outcome,
  parseUci,
  resultText,
} from "./logic";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("parseUci", () => {
  it("tách ô đi, ô đến và quân phong cấp", () => {
    expect(parseUci("e2e4")).toEqual({ from: "e2", to: "e4", promotion: undefined });
    expect(parseUci("e7e8q").promotion).toBe("q");
  });
});

describe("analyze", () => {
  it("dựng SAN, nước cuối và quân đã ăn", () => {
    const moves = ["e2e4", "d7d5", "e4d5"];
    const a = analyze(moves, "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2");
    expect(a.san).toEqual(["e4", "d5", "exd5"]);
    expect(a.last).toEqual({ from: "e4", to: "d5" });
    expect(a.captured.b).toEqual(["p"]);
    expect(materialDiff(a.captured, "w")).toBe(1);
    expect(materialDiff(a.captured, "b")).toBe(-1);
  });
  it("tin FEN của server nếu dựng lại bị lệch", () => {
    const fen = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
    const a = analyze(["e2e4"], fen);
    expect(a.san).toEqual([]);
    expect(a.pieces.size).toBe(2);
  });
  it("nhận ra vua bị chiếu", () => {
    const moves = ["f2f3", "e7e5", "g2g4", "d8h4"];
    const a = analyze(moves, "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3");
    expect(a.check).toBe("e1");
  });
});

describe("legalTargets / isPromotion", () => {
  it("tách ô đi và ô ăn", () => {
    const a = analyze(
      ["e2e4", "d7d5"],
      "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    );
    const t = legalTargets(a.game, "e4");
    expect(t.captures).toEqual(["d5"]);
    expect(t.moves).toEqual(["e5"]);
    expect(analyze([], START).game.moves({ square: "e2" }).length).toBe(2);
  });
  it("phát hiện nước phong cấp", () => {
    const a = analyze([], "8/4P1k1/8/8/8/5K2/8/8 w - - 0 1");
    expect(isPromotion(a.game, "e7", "e8")).toBe(true);
    expect(isPromotion(a.game, "f3", "f4")).toBe(false);
  });
});

describe("resultText", () => {
  it("chọn tiêu đề và lý do theo người xem", () => {
    expect(resultText({ winner: "w", reason: "checkmate" }, "w", 7)).toMatchObject({
      title: "Bạn thắng!",
      reason: "Chiếu hết · 4 nước",
      outcome: "win",
    });
    expect(resultText({ winner: "w", reason: "timeout" }, "b", 20).reason).toContain("Bạn hết giờ");
    expect(resultText({ winner: null, reason: "threefold" }, "w", 30).title).toBe("Hòa");
    expect(resultText({ winner: null, reason: "aborted" }, "w", 0).outcome).toBe("aborted");
  });
});

describe("outcome", () => {
  it("nhận ra chiếu hết, hết nước đi, không đủ quân, lặp 3 lần, luật 50 nước", () => {
    const mate = new Chess();
    for (const m of ["f2f3", "e7e5", "g2g4", "d8h4"])
      mate.move({ from: m.slice(0, 2), to: m.slice(2, 4) });
    expect(outcome(mate, "b")).toEqual({ winner: "b", reason: "checkmate" });
    expect(outcome(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"), "w")).toEqual({
      winner: null,
      reason: "stalemate",
    });
    expect(outcome(new Chess("8/8/8/4k3/8/8/8/4K3 w - - 0 1"), "b")?.reason).toBe("insufficient");
    expect(outcome(new Chess("4k3/8/8/8/8/8/4R3/4K3 w - - 100 80"), "b")?.reason).toBe("fifty");
    const rep = new Chess();
    for (const m of ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"])
      rep.move({ from: m.slice(0, 2), to: m.slice(2, 4) });
    expect(outcome(rep, "b")?.reason).toBe("threefold");
    expect(outcome(new Chess(), "b")).toBeNull();
  });
});
