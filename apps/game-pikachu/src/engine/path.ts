/** Ô trống = 0, ô còn thú = số > 0 (loại thú). Vòng viền ngoài không nằm trong ma trận. */
export type Grid = number[][];
export interface Point {
  r: number;
  c: number;
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;
const MAX_TURNS = 2;

/** Ô trống thật sự, hoặc nằm trên vòng viền (ngoài ma trận một ô). */
function isFree(grid: Grid, r: number, c: number): boolean {
  const row = grid[r];
  return row === undefined || row[c] === undefined || row[c] === 0;
}

/**
 * Tìm đường nối a và b: tối đa 2 góc rẽ, chỉ đi qua ô trống hoặc vòng viền ngoài.
 * Trả về các điểm gấp khúc (gồm a và b, có thể có r/c = -1 hoặc rows/cols khi đi qua viền),
 * hoặc null nếu không nối được. Duyệt theo nhóm ít góc rẽ trước nên đường tìm được thường ngắn gọn.
 */
export function findPath(grid: Grid, a: Point, b: Point): Point[] | null {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (a.r === b.r && a.c === b.c) return null;
  const type = grid[a.r]?.[a.c];
  if (!type || grid[b.r]?.[b.c] !== type) return null;

  // Lưới mở rộng một ô mỗi phía (viền): chỉ số = (r + 1) * w + (c + 1).
  const w = cols + 2;
  const stateOf = (r: number, c: number, d: number) => ((r + 1) * w + (c + 1)) * 4 + d;
  const best = new Int8Array((rows + 2) * w * 4).fill(MAX_TURNS + 1);
  const parent = new Int32Array(best.length).fill(-1);
  // Hàng đợi theo số góc rẽ (0-1 BFS): xử lý hết nhóm ít rẽ trước.
  const buckets: number[][] = Array.from({ length: MAX_TURNS + 1 }, () => []);

  const push = (r: number, c: number, d: number, t: number, from: number) => {
    const s = stateOf(r, c, d);
    if (best[s] <= t) return;
    best[s] = t;
    parent[s] = from;
    buckets[t].push(s);
  };

  // Điểm xuất phát chưa có hướng: đi thẳng theo 4 hướng không tính là rẽ.
  for (let d = 0; d < 4; d++) {
    const r = a.r + DIRS[d][0];
    const c = a.c + DIRS[d][1];
    if (r < -1 || r > rows || c < -1 || c > cols) continue;
    if (r === b.r && c === b.c) return [a, b];
    if (isFree(grid, r, c)) push(r, c, d, 0, -1);
  }

  for (let t = 0; t <= MAX_TURNS; t++) {
    const queue = buckets[t];
    for (let i = 0; i < queue.length; i++) {
      const s = queue[i];
      if (best[s] !== t) continue;
      const d = s & 3;
      const cell = s >> 2;
      const r = Math.floor(cell / w) - 1;
      const c = (cell % w) - 1;
      for (let nd = 0; nd < 4; nd++) {
        const nt = nd === d ? t : t + 1;
        if (nt > MAX_TURNS || (nd ^ 1) === d) continue; // không quay đầu 180 độ
        const nr = r + DIRS[nd][0];
        const nc = c + DIRS[nd][1];
        if (nr < -1 || nr > rows || nc < -1 || nc > cols) continue;
        if (nr === b.r && nc === b.c) return buildPath(a, b, s, nd, parent, w);
        if (isFree(grid, nr, nc)) push(nr, nc, nd, nt, s);
      }
    }
  }
  return null;
}

/** Dựng danh sách điểm gấp khúc từ chuỗi trạng thái (chỉ giữ điểm đổi hướng). */
function buildPath(
  a: Point,
  b: Point,
  last: number,
  lastDir: number,
  parent: Int32Array,
  w: number,
): Point[] {
  const cells: { p: Point; d: number }[] = [];
  for (let s = last; s !== -1; s = parent[s]) {
    const cell = s >> 2;
    cells.push({ p: { r: Math.floor(cell / w) - 1, c: (cell % w) - 1 }, d: s & 3 });
  }
  cells.reverse();
  const pts: Point[] = [a];
  let dir = cells[0].d;
  for (let i = 1; i < cells.length; i++) {
    if (cells[i].d !== dir) {
      pts.push(cells[i - 1].p);
      dir = cells[i].d;
    }
  }
  // Ô cuối trước b: nếu hướng bước vào b khác hướng hiện tại thì ô đó là góc.
  if (lastDir !== dir) pts.push(cells[cells.length - 1].p);
  pts.push(b);
  return pts;
}

/** Vị trí các ô còn thú, nhóm theo loại. */
function groupByType(grid: Grid): Map<number, Point[]> {
  const groups = new Map<number, Point[]>();
  grid.forEach((row, r) =>
    row.forEach((t, c) => {
      if (t > 0) groups.set(t, [...(groups.get(t) ?? []), { r, c }]);
    }),
  );
  return groups;
}

/** Cặp đầu tiên nối được (dùng cho gợi ý), hoặc null nếu hết nước. */
export function findHint(grid: Grid): [Point, Point] | null {
  for (const list of groupByType(grid).values())
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++)
        if (findPath(grid, list[i], list[j])) return [list[i], list[j]];
  return null;
}

export function hasMove(grid: Grid): boolean {
  return findHint(grid) !== null;
}
