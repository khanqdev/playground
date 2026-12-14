import { describe, expect, it } from "vitest";
import { findHint, findPath, hasMove, type Grid } from "./path";

/** Dựng ma trận từ chuỗi: "." là ô trống, chữ số là loại thú. */
const g = (...rows: string[]): Grid => rows.map((r) => [...r].map((ch) => (ch === "." ? 0 : +ch)));
const turns = (p: { r: number; c: number }[]) => p.length - 2;

describe("findPath", () => {
  it("nối thẳng cùng hàng, cùng cột", () => {
    expect(findPath(g("1..1"), { r: 0, c: 0 }, { r: 0, c: 3 })).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 3 },
    ]);
    const col = g("1", ".", ".", "1");
    expect(findPath(col, { r: 0, c: 0 }, { r: 3, c: 0 })).not.toBeNull();
  });

  it("hai ô kề nhau cùng loại luôn nối được (kể cả khi kín xung quanh)", () => {
    const grid = g("212", "311", "232");
    expect(findPath(grid, { r: 1, c: 1 }, { r: 1, c: 2 })).toEqual([
      { r: 1, c: 1 },
      { r: 1, c: 2 },
    ]);
  });

  it("nối 1 góc rẽ", () => {
    const grid = g("1..", "...", "..1");
    const p = findPath(grid, { r: 0, c: 0 }, { r: 2, c: 2 })!;
    expect(turns(p)).toBe(1);
    expect(p[0]).toEqual({ r: 0, c: 0 });
    expect(p.at(-1)).toEqual({ r: 2, c: 2 });
  });

  it("nối 2 góc rẽ khi một ô chắn đường ngắn hơn", () => {
    const grid = g("1.2", "2..", "..1");
    // 1 ở (0,0) và (2,2): hai đường 1 góc đều qua (0,2)/(2,0) hoặc bị chắn; vẫn nối được trong 2 góc.
    const p = findPath(grid, { r: 0, c: 0 }, { r: 2, c: 2 })!;
    expect(p).not.toBeNull();
    expect(turns(p)).toBeLessThanOrEqual(2);
  });

  it("từ chối đường cần 3 góc rẽ", () => {
    // Hai ô 1 nằm trong "hốc" kín nên mọi đường ra ngoài đều cần > 2 góc.
    const grid = g("33333", "3...3", "3.1.3", "33333", "3.1.3", "3...3", "33333");
    // (2,2) và (4,2) bị vây bởi tường 3, không có đường ra viền.
    expect(findPath(grid, { r: 2, c: 2 }, { r: 4, c: 2 })).toBeNull();
  });

  it("từ chối khi bị ô thú chặn", () => {
    // Hai ô 1 nằm trong tường 3 kín (không có đường ra viền), ô 3 ở giữa chắn đường thẳng.
    const grid = g("33333", "31313", "33333");
    expect(findPath(grid, { r: 1, c: 1 }, { r: 1, c: 3 })).toBeNull();
  });

  it("chấp nhận đường đi qua vòng viền ngoài (2 góc rẽ, bị ô giữa chắn)", () => {
    const grid = g("121");
    const p = findPath(grid, { r: 0, c: 0 }, { r: 0, c: 2 })!;
    expect(p).toEqual([
      { r: 0, c: 0 },
      { r: -1, c: 0 },
      { r: -1, c: 2 },
      { r: 0, c: 2 },
    ]);
  });

  it("hai ô khác loại không nối; một ô, ô trống, cùng một ô đều không nối", () => {
    const grid = g("12", "..");
    expect(findPath(grid, { r: 0, c: 0 }, { r: 0, c: 1 })).toBeNull();
    expect(findPath(grid, { r: 0, c: 0 }, { r: 1, c: 0 })).toBeNull();
    expect(findPath(grid, { r: 0, c: 0 }, { r: 0, c: 0 })).toBeNull();
  });

  it("đường trả về chỉ gồm đoạn ngang/dọc", () => {
    const grid = g("1...", "....", "...1");
    const p = findPath(grid, { r: 0, c: 0 }, { r: 2, c: 3 })!;
    for (let i = 1; i < p.length; i++)
      expect(p[i].r === p[i - 1].r || p[i].c === p[i - 1].c).toBe(true);
  });
});

describe("hasMove / findHint", () => {
  it("tìm được cặp nối được và trả đúng hai ô cùng loại", () => {
    const grid = g("1221", "....");
    const h = findHint(grid)!;
    expect(h).not.toBeNull();
    expect(grid[h[0].r][h[0].c]).toBe(grid[h[1].r][h[1].c]);
    expect(findPath(grid, h[0], h[1])).not.toBeNull();
  });

  it("hết nước khi không có hai ô cùng loại", () => {
    expect(hasMove(g("123", "456", "789"))).toBe(false);
    expect(hasMove(g("11"))).toBe(true);
  });

  it("bàn rỗng thì không có nước", () => {
    expect(hasMove(g("..", ".."))).toBe(false);
    expect(findHint(g("..", ".."))).toBeNull();
  });
});
