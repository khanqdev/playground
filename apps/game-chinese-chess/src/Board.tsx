// Bàn cờ tướng 2D bằng SVG: lưới, cung, sông, quân (icon của Kam trên đĩa đỏ/đen), các dấu trên bàn.
import type { Color } from "@playground/chess-protocol";
import { cn } from "@playground/ui/lib/utils";
import { useState, type KeyboardEvent } from "react";
import { PIECE_NAMES, type Piece, type Targets } from "./logic";
import { ICON_H, ICON_PATHS, ICON_W } from "./pieceIcons";

const G = 40; // khoảng cách giữa hai giao điểm
const MX = 20;
const MY = 34;
const W = 8 * G + 2 * MX;
const H = 9 * G + 2 * MY;
const R = G * 0.44; // bán kính đĩa quân (~0,88 khoảng cách giao điểm)

const LINE = "#6b4423";
const RED = "#b91c1c";
const BLACK = "#1c1917";

/** Điểm ICCS ("e4") -> toạ độ SVG, theo phía người chơi ở dưới. */
function at(sq: string, you: Color) {
  const c = sq.charCodeAt(0) - 97;
  const r = Number(sq[1]);
  const x = (you === "w" ? c : 8 - c) * G + MX;
  const y = (you === "w" ? 9 - r : r) * G + MY;
  return { x, y };
}

const SQUARES = Array.from({ length: 90 }, (_, i) => `${"abcdefghi"[i % 9]}${Math.floor(i / 9)}`);

/** Đĩa quân + icon, tâm ở (0,0). */
export function Disc({ code, r = R }: { code: number; r?: number }) {
  const side = code > 0 ? RED : BLACK;
  const k = ((r * 2 * 0.7) / ICON_H) * 1; // glyph chiếm ~70% đường kính
  return (
    <g>
      <circle r={r} fill="#f3e7cb" stroke={side} strokeWidth={r * 0.1} />
      <circle r={r * 0.9} fill={side} stroke="#f3e7cb" strokeWidth={r * 0.06} />
      <g transform={`scale(${k}) translate(${-ICON_W / 2} ${-ICON_H / 2})`} fill="white">
        {ICON_PATHS[Math.abs(code)].map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </g>
  );
}

/** Đĩa nhỏ cho thanh người chơi (quân đã ăn). */
export function MiniDisc({ code }: { code: number }) {
  return (
    <svg viewBox="-10 -10 20 20" className="size-5" aria-hidden="true">
      <Disc code={code} r={9} />
    </svg>
  );
}

function Corners({ x, y, color }: { x: number; y: number; color: string }) {
  const a = R + 3;
  const l = 7;
  return (
    <path
      d={[-1, 1]
        .flatMap((sx) =>
          [-1, 1].map(
            (sy) => `M${x + sx * a} ${y + sy * (a - l)}V${y + sy * a}H${x + sx * (a - l)}`,
          ),
        )
        .join("")}
      fill="none"
      stroke={color}
      strokeWidth={2.5}
    />
  );
}

export interface BoardProps {
  pieces: Piece[];
  you: Color;
  selected: string | null;
  targets: Targets;
  last: { from: string; to: string } | null;
  check: string | null;
  hint: { from: string; to: string } | null;
  cursor: string | null;
  /** Số nước đã đi: tăng đúng 1 thì quân trượt, còn lại (đi lại, nối lại, ván mới) đặt thế ngay. */
  plies: number;
  game: number;
  dim?: boolean;
  label: string;
  onPick(sq: string): void;
  onKeyDown(e: KeyboardEvent): void;
}

export function Board(p: BoardProps) {
  const { you } = p;
  // Chỉ trượt quân khi thế cờ tiến đúng 1 nước trong cùng ván; mọi thay đổi khác đặt thế ngay.
  const [seen, setSeen] = useState({ plies: p.plies, game: p.game, animate: false });
  if (seen.plies !== p.plies || seen.game !== p.game)
    setSeen({
      plies: p.plies,
      game: p.game,
      animate: p.plies === seen.plies + 1 && p.game === seen.game,
    });
  const animate = seen.animate;

  const x = (c: number) => c * G + MX;
  const y = (r: number) => r * G + MY;
  const lines: string[] = [];
  for (let r = 0; r < 10; r++) lines.push(`M${x(0)} ${y(r)}H${x(8)}`);
  lines.push(`M${x(0)} ${y(0)}V${y(9)}M${x(8)} ${y(0)}V${y(9)}`);
  for (let c = 1; c < 8; c++) lines.push(`M${x(c)} ${y(0)}V${y(4)}M${x(c)} ${y(5)}V${y(9)}`);
  for (const r0 of [0, 7])
    lines.push(`M${x(3)} ${y(r0)}L${x(5)} ${y(r0 + 2)}M${x(5)} ${y(r0)}L${x(3)} ${y(r0 + 2)}`);
  // Dấu chữ thập ở vị trí Pháo và Tốt ban đầu (bỏ nhánh ra ngoài bàn ở mép).
  const ticks: string[] = [];
  for (const [c, r] of [
    [1, 2],
    [7, 2],
    [1, 7],
    [7, 7],
    ...[0, 2, 4, 6, 8].flatMap((c) => [
      [c, 3],
      [c, 6],
    ]),
  ])
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        if ((c === 0 && sx < 0) || (c === 8 && sx > 0)) continue;
        const px = x(c) + sx * 4;
        const py = y(r) + sy * 4;
        ticks.push(`M${px + sx * 7} ${py}H${px}V${py + sy * 7}`);
      }

  const pt = (sq: string) => at(sq, you);
  const bottom = [9, 8, 7, 6, 5, 4, 3, 2, 1];
  const mark = (sq: string, node: (c: { x: number; y: number }) => React.ReactNode) => node(pt(sq));
  const king = p.check ? pt(p.check) : null;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="application"
      aria-label={p.label}
      tabIndex={0}
      onKeyDown={p.onKeyDown}
      className="block w-full rounded-lg outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring"
      style={{ background: "#e6c58a", touchAction: "manipulation" }}
    >
      <rect
        x={x(0) - 8}
        y={y(0) - 8}
        width={8 * G + 16}
        height={9 * G + 16}
        fill="none"
        stroke={LINE}
        strokeWidth={1}
      />
      <path d={lines.join("")} stroke={LINE} strokeWidth={1.6} fill="none" />
      <path d={ticks.join("")} stroke={LINE} strokeWidth={1.2} fill="none" />
      <text
        x={W / 2}
        y={(y(4) + y(5)) / 2 + 5}
        textAnchor="middle"
        fontSize={15}
        letterSpacing={3}
        fill={LINE}
        fontStyle="italic"
      >
        Sở hà · Hán giới
      </text>
      {bottom.map((n, i) => (
        <g key={n} fontSize={13} fill={LINE} textAnchor="middle">
          <text x={x(i)} y={H - 8}>
            {n}
          </text>
          <text x={x(i)} y={16}>
            {10 - n}
          </text>
        </g>
      ))}

      <g className={cn(p.dim && "opacity-50")}>
        {p.last && (
          <>
            {mark(p.last.from, (c) => (
              <Corners x={c.x} y={c.y} color="#92400e" />
            ))}
            {mark(p.last.to, (c) => (
              <Corners x={c.x} y={c.y} color="#92400e" />
            ))}
          </>
        )}
        {king && (
          <circle
            cx={king.x}
            cy={king.y}
            r={R + 4}
            fill="rgba(220,38,38,.18)"
            stroke="#dc2626"
            strokeWidth={3}
            style={{ filter: "drop-shadow(0 0 6px #dc2626)" }}
          />
        )}
        {p.hint &&
          [p.hint.from, p.hint.to].map((sq) =>
            mark(sq, (c) => (
              <rect
                key={sq}
                x={c.x - R - 3}
                y={c.y - R - 3}
                width={2 * R + 6}
                height={2 * R + 6}
                rx={6}
                fill="rgba(37,99,235,.12)"
                stroke="#2563eb"
                strokeWidth={3}
                strokeDasharray="6 4"
                className="animate-pulse"
              />
            )),
          )}

        {[...p.pieces]
          .sort((a, b) => a.id - b.id)
          .map((pc) => {
            const { x: px, y: py } = pt(pc.sq);
            const sel = pc.sq === p.selected;
            return (
              <g
                key={pc.id}
                style={{
                  transform: `translate(${px}px, ${py - (sel ? 3 : 0)}px)`,
                  transition: animate ? "transform 200ms ease-out" : "none",
                }}
              >
                <title>{`${PIECE_NAMES[Math.abs(pc.code)]} ${pc.code > 0 ? "đỏ" : "đen"}`}</title>
                {sel && <circle r={R + 4} fill="none" stroke="#f59e0b" strokeWidth={3.5} />}
                <Disc code={pc.code} />
              </g>
            );
          })}

        {p.targets.moves.map((sq) =>
          mark(sq, (c) => (
            <circle
              key={sq}
              cx={c.x}
              cy={c.y}
              r={6}
              fill="#15803d"
              stroke="#fff"
              strokeWidth={1.5}
            />
          )),
        )}
        {p.targets.captures.map((sq) =>
          mark(sq, (c) => (
            <circle
              key={sq}
              cx={c.x}
              cy={c.y}
              r={R + 5}
              fill="none"
              stroke="#15803d"
              strokeWidth={3.5}
              strokeDasharray="2 0"
            />
          )),
        )}
        {p.cursor &&
          mark(p.cursor, (c) => (
            <rect
              x={c.x - G / 2 + 1}
              y={c.y - G / 2 + 1}
              width={G - 2}
              height={G - 2}
              rx={4}
              fill="none"
              stroke="#1d4ed8"
              strokeWidth={2.5}
              strokeDasharray="5 3"
            />
          ))}
      </g>

      {/* Vùng bấm: mỗi giao điểm một ô vuông G x G (>= 32 px khi bàn rộng 328 px) */}
      {SQUARES.map((sq) => {
        const c = pt(sq);
        return (
          <rect
            key={sq}
            x={c.x - G / 2}
            y={c.y - G / 2}
            width={G}
            height={G}
            fill="transparent"
            onClick={() => p.onPick(sq)}
          />
        );
      })}
    </svg>
  );
}
