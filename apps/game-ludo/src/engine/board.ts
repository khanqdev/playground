// Hình học bàn: hệ ô 15x15, ô (hàng, cột). Nguồn chuẩn: docs/design/ludo-3d.html.
export type Color = "red" | "green" | "yellow" | "blue";
/** Thứ tự theo chiều kim đồng hồ. */
export const COLORS: Color[] = ["red", "green", "yellow", "blue"];
export const COLOR_LABEL: Record<Color, string> = {
  red: "Đỏ",
  green: "Xanh lá",
  yellow: "Vàng",
  blue: "Xanh dương",
};

export const HOME_START = 51; // p đầu tiên của đường về đích
export const GOAL = 56;
export const YARD = -1;
export const RING = 52;

/** Ô vòng ngoài 52 ô, theo chiều kim đồng hồ, bắt đầu ở ô xuất phát của Đỏ. */
export const RING_CELLS: [number, number][] = (() => {
  const r: [number, number][] = [];
  for (let c = 0; c <= 5; c++) r.push([6, c]);
  for (let row = 5; row >= 0; row--) r.push([row, 6]);
  r.push([0, 7], [0, 8]);
  for (let row = 1; row <= 5; row++) r.push([row, 8]);
  for (let c = 9; c <= 14; c++) r.push([6, c]);
  r.push([7, 14], [8, 14]);
  for (let c = 13; c >= 9; c--) r.push([8, c]);
  for (let row = 9; row <= 14; row++) r.push([row, 8]);
  r.push([14, 7], [14, 6]);
  for (let row = 13; row >= 9; row--) r.push([row, 6]);
  for (let c = 5; c >= 0; c--) r.push([8, c]);
  r.push([7, 0]);
  return r;
})();

export const START_CELL: Record<Color, number> = { red: 1, green: 14, yellow: 27, blue: 40 };
const STAR_CELLS = [9, 22, 35, 48];
export const SAFE_CELLS: number[] = [...Object.values(START_CELL), ...STAR_CELLS];

export const HOME_CELLS: Record<Color, [number, number][]> = {
  red: [1, 2, 3, 4, 5].map((c) => [7, c]),
  green: [1, 2, 3, 4, 5].map((r) => [r, 7]),
  yellow: [13, 12, 11, 10, 9].map((c) => [7, c]),
  blue: [13, 12, 11, 10, 9].map((r) => [r, 7]),
};
const YARD_ORIGIN: Record<Color, [number, number]> = {
  red: [0, 0],
  green: [0, 9],
  yellow: [9, 9],
  blue: [9, 0],
};
/** Tâm ô đích dạng [cột, hàng]. */
const GOAL_POS: Record<Color, [number, number]> = {
  red: [6.3, 7.5],
  green: [7.5, 6.3],
  yellow: [8.7, 7.5],
  blue: [7.5, 8.7],
};

/** Ô vòng tuyệt đối của quân ở vị trí p (0..50). */
export const absCell = (color: Color, p: number) => (START_CELL[color] + p) % RING;

/** Toạ độ [cột, hàng] (số thực, tâm ô) của quân thứ i ở vị trí p. */
export function cellPos(color: Color, i: number, p: number): [number, number] {
  if (p < 0) {
    const [r0, c0] = YARD_ORIGIN[color];
    return [c0 + (i % 2 === 0 ? 1.5 : 3.5), r0 + (i < 2 ? 1.5 : 3.5)];
  }
  if (p <= 50) {
    const [r, c] = RING_CELLS[absCell(color, p)];
    return [c + 0.5, r + 0.5];
  }
  if (p < GOAL) {
    const [r, c] = HOME_CELLS[color][p - HOME_START];
    return [c + 0.5, r + 0.5];
  }
  return GOAL_POS[color];
}
