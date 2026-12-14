import { memo, type ReactNode } from "react";
import { ANIMALS } from "./animals";
import type { Grid, Point } from "./engine/path";

export interface Ghost extends Point {
  type: number;
}

interface Props {
  grid: Grid;
  /** Mobile: vẽ xoay dọc (hàng và cột đổi chỗ), logic nối đường vẫn dùng đúng ma trận gốc. */
  rotated: boolean;
  /** Chiều rộng một ô (px); chiều cao = 5/4 chiều rộng (ảnh 40 x 50). */
  cw: number;
  selected: Point | null;
  hint: Point[];
  wrong: Point[];
  ghosts: Ghost[];
  /** Đường nối (các điểm gấp khúc, có thể nằm trên viền ngoài). */
  link: Point[] | null;
  /** Ô không bấm được (đang ở màn Sẵn sàng/Tạm dừng...). */
  inert: boolean;
  onCell: (p: Point) => void;
  children?: ReactNode;
}

const same = (a: Point | null, b: Point) => !!a && a.r === b.r && a.c === b.c;
const has = (list: Point[], p: Point) => list.some((q) => same(q, p));

function BoardView({
  grid,
  rotated,
  cw,
  selected,
  hint,
  wrong,
  ghosts,
  link,
  inert,
  onCell,
  children,
}: Props) {
  const rows = grid.length;
  const cols = grid[0].length;
  const ch = Math.round(cw * 1.25);
  const dRows = rotated ? cols : rows;
  const dCols = rotated ? rows : cols;
  // Vị trí hiển thị (hàng, cột bắt đầu từ 0) của ô logic (r, c).
  const at = (r: number, c: number) => (rotated ? { row: c, col: r } : { row: r, col: c });
  const width = (dCols + 1) * cw;
  const height = (dRows + 1) * ch;
  const center = (p: Point) => {
    const { row, col } = at(p.r, p.c);
    return `${cw / 2 + (col + 0.5) * cw},${ch / 2 + (row + 0.5) * ch}`;
  };

  // Duyệt theo thứ tự đọc của hình hiển thị để Tab đi trái sang phải, trên xuống.
  const buttons: ReactNode[] = [];
  for (let row = 0; row < dRows; row++)
    for (let col = 0; col < dCols; col++) {
      const r = rotated ? col : row;
      const c = rotated ? row : col;
      const type = grid[r][c];
      if (type === 0) continue;
      const p = { r, c };
      const animal = ANIMALS[type - 1];
      const sel = same(selected, p);
      const state = sel
        ? "ring-[3px] ring-primary after:absolute after:inset-0 after:bg-primary/20"
        : has(wrong, p)
          ? "pk-shake ring-[3px] ring-destructive"
          : has(hint, p)
            ? "animate-pulse ring-4 ring-ring/60"
            : "";
      buttons.push(
        <button
          key={`${r}-${c}`}
          type="button"
          aria-label={`${animal.name}, hàng ${row + 1} cột ${col + 1}`}
          aria-pressed={sel}
          onClick={() => onCell(p)}
          style={{ gridRow: row + 1, gridColumn: col + 1 }}
          className={`relative block cursor-pointer overflow-hidden rounded-md p-0 outline-none hover:brightness-95 focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-ring ${state}`}
        >
          <img
            src={animal.src}
            alt=""
            draggable={false}
            className="block size-full [image-rendering:pixelated]"
          />
        </button>,
      );
    }

  return (
    <div
      className="relative mx-auto max-w-full rounded-lg border bg-muted select-none"
      style={{ width: width + 2, height: height + 2 }}
    >
      <div
        // inert: các ô không nhận chuột/phím và không vào thứ tự Tab khi overlay đang phủ bàn.
        inert={inert}
        className="absolute grid"
        style={{
          left: cw / 2,
          top: ch / 2,
          gridTemplateColumns: `repeat(${dCols}, ${cw}px)`,
          gridTemplateRows: `repeat(${dRows}, ${ch}px)`,
        }}
      >
        {buttons}
        {ghosts.map((g) => {
          const { row, col } = at(g.r, g.c);
          return (
            <div
              key={`g-${g.r}-${g.c}`}
              aria-hidden="true"
              className="pk-fade pointer-events-none overflow-hidden rounded-md"
              style={{ gridRow: row + 1, gridColumn: col + 1 }}
            >
              <img
                src={ANIMALS[g.type - 1].src}
                alt=""
                className="block size-full [image-rendering:pixelated]"
              />
            </div>
          );
        })}
      </div>
      {link && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="pointer-events-none absolute top-0 left-0 z-10"
          style={{ width, height }}
          aria-hidden="true"
        >
          <polyline
            points={link.map(center).join(" ")}
            className="fill-none stroke-primary"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {children}
    </div>
  );
}

export const Board = memo(BoardView);
