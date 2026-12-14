import { describe, expect, it } from "vitest";
import {
  ANIMAL_COUNT,
  SIZES,
  countByType,
  countTiles,
  createBoard,
  isCleared,
  levelSeconds,
  pickTiles,
  removePair,
  shuffleRemaining,
  shuffled,
  type Rng,
} from "./board";
import { hasMove } from "./path";

/** Bộ sinh số ngẫu nhiên có hạt giống (mulberry32) để test lặp lại được. */
function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("createBoard", () => {
  it.each(Object.entries(SIZES))(
    "cỡ %s: đúng kích thước, loại thú chẵn, có nước nối",
    (_k, size) => {
      for (let seed = 1; seed <= 20; seed++) {
        const grid = createBoard(size, seeded(seed));
        expect(grid).toHaveLength(size.rows);
        grid.forEach((row) => expect(row).toHaveLength(size.cols));
        expect(countTiles(grid)).toBe(size.cols * size.rows);
        const counts = countByType(grid);
        expect(counts.size).toBe(size.types);
        for (const [type, n] of counts) {
          expect(n % 2).toBe(0);
          expect(type).toBeGreaterThanOrEqual(1);
          expect(type).toBeLessThanOrEqual(ANIMAL_COUNT);
        }
        expect(hasMove(grid)).toBe(true);
      }
    },
  );

  it("kích thước theo bảng: 10x6, 14x8, 16x9", () => {
    expect([SIZES.small.cols, SIZES.small.rows]).toEqual([10, 6]);
    expect([SIZES.medium.cols, SIZES.medium.rows]).toEqual([14, 8]);
    expect([SIZES.large.cols, SIZES.large.rows]).toEqual([16, 9]);
  });

  it("ít loại thú hơn yêu cầu thì chia đều vòng tròn, vẫn chẵn", () => {
    const tiles = pickTiles(SIZES.medium, seeded(3), 10); // chỉ có 10 loại cho 56 cặp
    const counts = new Map<number, number>();
    tiles.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    expect(counts.size).toBe(10);
    for (const n of counts.values()) expect(n % 2).toBe(0);
    expect(tiles).toHaveLength(112);
  });
});

describe("shuffleRemaining", () => {
  it("giữ nguyên số lượng mỗi loại, ô trống đứng yên và còn nước nối", () => {
    const rng = seeded(7);
    let grid = createBoard(SIZES.small, rng);
    const a = { r: 0, c: 0 };
    const b = { r: 0, c: 1 };
    // Xóa vài cặp bất kỳ cùng loại để tạo ô trống.
    for (const [r, c] of [
      [0, 0],
      [3, 3],
    ]) {
      const t = grid[r][c];
      const other = grid
        .flatMap((row, rr) => row.map((v, cc) => ({ v, rr, cc })))
        .find((x) => x.v === t && !(x.rr === r && x.cc === c))!;
      grid = removePair(grid, { r, c }, { r: other.rr, c: other.cc });
    }
    void a;
    void b;
    const before = countByType(grid);
    const empties = grid.map((row) => row.map((t) => t === 0));
    for (let i = 0; i < 20; i++) {
      const next = shuffleRemaining(grid, rng);
      expect(countByType(next)).toEqual(before);
      expect(next.map((row) => row.map((t) => t === 0))).toEqual(empties);
      expect(hasMove(next)).toBe(true);
    }
  });

  it("không đổi bàn gốc (bất biến)", () => {
    const grid = createBoard(SIZES.small, seeded(11));
    const copy = grid.map((r) => r.slice());
    shuffleRemaining(grid, seeded(12));
    expect(grid).toEqual(copy);
  });
});

describe("removePair / isCleared", () => {
  it("xóa đúng hai ô, các ô khác đứng yên", () => {
    const grid = [
      [1, 2],
      [2, 1],
    ];
    const next = removePair(grid, { r: 0, c: 0 }, { r: 1, c: 1 });
    expect(next).toEqual([
      [0, 2],
      [2, 0],
    ]);
    expect(grid[0][0]).toBe(1);
    expect(isCleared(next)).toBe(false);
    expect(isCleared([[0, 0]])).toBe(true);
  });
});

describe("levelSeconds", () => {
  it("bàn Vừa bàn 1 là 280 s, giảm dần tới nửa mức ở bàn 11 rồi giữ nguyên", () => {
    expect(levelSeconds(SIZES.medium, 1)).toBe(280);
    expect(levelSeconds(SIZES.medium, 2)).toBe(266);
    expect(levelSeconds(SIZES.medium, 11)).toBe(140);
    expect(levelSeconds(SIZES.medium, 30)).toBe(140);
    expect(levelSeconds(SIZES.small, 1)).toBe(150);
    expect(levelSeconds(SIZES.large, 1)).toBe(360);
  });
});

describe("shuffled", () => {
  it("là hoán vị, không đổi mảng gốc", () => {
    const src = [1, 2, 3, 4, 5];
    const out = shuffled(src, seeded(5));
    expect(out.slice().sort()).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5]);
  });
});
