import { describe, expect, it } from "vitest";
import { analyze, legalTargets, pointLabel, resultText } from "./logic";

describe("analyze", () => {
  it("thế khởi đầu có 32 quân, không ai bị chiếu", () => {
    const an = analyze([]);
    expect(an.pieces).toHaveLength(32);
    expect(an.check).toBeNull();
    expect(an.last).toBeNull();
  });
  it("giữ id quân khi đi, ghi ký hiệu Việt và quân bị ăn", () => {
    const start = analyze([]);
    const an = analyze(["h2e2", "h9g7", "e2e6"]);
    expect(an.notation).toEqual(["P2-5", "M8.7", "P5.4"]);
    expect(an.pieces).toHaveLength(31);
    expect(an.captured.b).toEqual([7]);
    const cannon = start.bySq.get("h2")!;
    expect(an.pieces.find((p) => p.id === cannon.id)?.sq).toBe("e6");
    expect(an.speech[2]).toBe("Đỏ: Pháo 5 tiến 4");
  });
  it("sai nước đi thì rơi về thế khởi đầu", () => {
    expect(analyze(["a0a9"]).pieces).toHaveLength(32);
  });
  it("điểm đi được của pháo ở thế khởi đầu", () => {
    const t = legalTargets(analyze([]), "h2");
    expect(t.captures).toContain("h9");
    expect(t.moves).toContain("e2");
  });
});

describe("văn bản", () => {
  it("nhãn điểm tính từ phía người chơi", () => {
    expect(pointLabel("e0", "w")).toBe("Cột 5, hàng 1 phía bạn");
    expect(pointLabel("a9", "b")).toBe("Cột 1, hàng 1 phía bạn");
  });
  it("kết quả", () => {
    expect(resultText({ winner: "w", reason: "perpetual-check" }, "w", 40)).toMatchObject({
      title: "Bạn thắng!",
      reason: "Chiếu dai · 20 nước",
    });
    expect(resultText({ winner: null, reason: "repetition" }, "w", 8).reason).toContain("lặp");
  });
});
