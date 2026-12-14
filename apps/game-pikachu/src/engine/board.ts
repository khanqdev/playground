import { findPath, hasMove, type Grid, type Point } from "./path";

export type SizeKey = "small" | "medium" | "large";
export interface BoardSize {
  label: string;
  cols: number;
  rows: number;
  /** Số loại thú dùng cho cỡ này (mỗi loại xuất hiện số chẵn lần). */
  types: number;
}

export const SIZES: Record<SizeKey, BoardSize> = {
  small: { label: "Nhỏ", cols: 10, rows: 6, types: 15 },
  medium: { label: "Vừa", cols: 14, rows: 8, types: 28 },
  large: { label: "Lớn", cols: 16, rows: 9, types: 36 },
};
export const SIZE_KEYS = Object.keys(SIZES) as SizeKey[];
export const DEFAULT_SIZE: SizeKey = "medium";
/** Tổng số loại thú có sẵn (ảnh pieces1..36). */
export const ANIMAL_COUNT = 36;
export const MAX_SHUFFLE_TRIES = 50;

export type Rng = () => number;

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

/** Danh sách loại thú cho một bàn: chọn `types` trong `animals` loại, chia đều các cặp theo vòng tròn. */
export function pickTiles(size: BoardSize, rng: Rng, animals = ANIMAL_COUNT): number[] {
  const kinds = shuffled(
    Array.from({ length: animals }, (_, i) => i + 1),
    rng,
  ).slice(0, Math.min(size.types, animals));
  const pairs = (size.cols * size.rows) / 2;
  const tiles: number[] = [];
  for (let p = 0; p < pairs; p++) tiles.push(kinds[p % kinds.length], kinds[p % kinds.length]);
  return tiles;
}

function fill(size: BoardSize, tiles: number[]): Grid {
  return Array.from({ length: size.rows }, (_, r) =>
    tiles.slice(r * size.cols, (r + 1) * size.cols),
  );
}

/** Bàn mới ngẫu nhiên, bảo đảm còn ít nhất một nước nối. */
export function createBoard(size: BoardSize, rng: Rng, animals = ANIMAL_COUNT): Grid {
  const tiles = pickTiles(size, rng, animals);
  for (let i = 0; i < MAX_SHUFFLE_TRIES; i++) {
    const grid = fill(size, shuffled(tiles, rng));
    if (hasMove(grid)) return grid;
  }
  // shortcut: hai ô cùng loại đặt kề nhau ở góc, chỉ bảo đảm có 1 nước đầu chứ không bảo đảm giải được hết; nâng cấp nếu cần dựng ngược theo thứ tự xóa.
  const rest = shuffled(tiles, rng);
  const grid = fill(size, rest);
  const first = grid[0][0];
  const j = rest.findIndex((t, i) => i > 0 && t === first);
  const [r, c] = [Math.floor(j / size.cols), j % size.cols];
  [grid[0][1], grid[r][c]] = [grid[r][c], grid[0][1]];
  return grid;
}

/** Xáo các ô còn thú (giữ nguyên số lượng mỗi loại), bàn sau xáo phải còn nước nối. */
export function shuffleRemaining(grid: Grid, rng: Rng): Grid {
  const spots: Point[] = [];
  const kinds: number[] = [];
  grid.forEach((row, r) =>
    row.forEach((t, c) => {
      if (t > 0) {
        spots.push({ r, c });
        kinds.push(t);
      }
    }),
  );
  const place = (order: number[]) => {
    const g = cloneGrid(grid);
    spots.forEach((p, i) => (g[p.r][p.c] = order[i]));
    return g;
  };
  for (let i = 0; i < MAX_SHUFFLE_TRIES; i++) {
    const g = place(shuffled(kinds, rng));
    if (hasMove(g)) return g;
  }
  // Rất hiếm: thử đặt một cặp cùng loại vào từng cặp vị trí cho tới khi nối được.
  const base = shuffled(kinds, rng);
  for (let i = 0; i < spots.length; i++)
    for (let j = i + 1; j < spots.length; j++) {
      const order = base.slice();
      const k = order.findIndex((t, idx) => idx !== i && idx !== j && t === order[i]);
      if (k < 0) continue;
      [order[j], order[k]] = [order[k], order[j]];
      const g = place(order);
      if (findPath(g, spots[i], spots[j])) return g;
    }
  return place(base);
}

export function removePair(grid: Grid, a: Point, b: Point): Grid {
  const g = cloneGrid(grid);
  g[a.r][a.c] = 0;
  g[b.r][b.c] = 0;
  return g;
}

export function countTiles(grid: Grid): number {
  return grid.reduce((n, row) => n + row.filter((t) => t > 0).length, 0);
}

export function isCleared(grid: Grid): boolean {
  return countTiles(grid) === 0;
}

/** Số ô mỗi loại thú còn trên bàn. */
export function countByType(grid: Grid): Map<number, number> {
  const m = new Map<number, number>();
  for (const row of grid) for (const t of row) if (t > 0) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

/** Thời gian (giây) cho bàn thứ `level`: round(cells x 2,5 x f), f = max(0,5; 1 - 0,05 x (bàn - 1)). */
export function levelSeconds(size: BoardSize, level: number): number {
  const f = Math.max(0.5, 1 - 0.05 * (level - 1));
  return Math.round(size.cols * size.rows * 2.5 * f);
}

export const PAIR_SCORE = 10;
export const MAX_POWERUPS = 9;
export const START_POWERUPS = 5;
