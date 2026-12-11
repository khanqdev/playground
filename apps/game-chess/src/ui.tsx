// Các mảnh giao diện thuần trình bày của game cờ (HUD, thanh người chơi, danh sách nước, nhóm toggle...).
import type { Color } from "@playground/chess-protocol";
import { cn } from "@playground/ui/lib/utils";
import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { formatClock } from "./clock";
import type { PieceType } from "./pieces";

const PATHS: Record<string, ReactNode> = {
  exit: <path d="M18 6 6 18M6 6l12 12" />,
  reset: <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />,
  top: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12h16M12 4v16" />
    </>
  ),
  "3d": <path d="M12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V5a1 1 0 0 1 1-1h9" />
    </>
  ),
  share: <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />,
  check: <path d="m5 12 5 5 9-10" />,
  flag: <path d="M5 21V4h11l-2 4 2 4H5" />,
  hand: (
    <path d="M7 12V6a1.5 1.5 0 0 1 3 0v5V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6 6 6 0 0 1-5-3l-2.5-4a1.5 1.5 0 0 1 2.5-1.5z" />
  ),
  warn: <path d="M12 4 2.5 20h19zM12 10v4M12 17v.5" />,
  spin: <path d="M12 3a9 9 0 1 0 9 9" />,
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
      <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </>
  ),
  bulb: (
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  ),
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
};

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-4", name === "spin" && "animate-spin", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export function StatusDot({ state }: { state: "ok" | "wait" | "bad" }) {
  return (
    <span
      className={cn(
        "size-2 rounded-full",
        state === "ok" && "bg-emerald-500",
        state === "wait" && "animate-pulse bg-amber-500",
        state === "bad" && "bg-red-500",
      )}
      aria-hidden="true"
    />
  );
}

export function ColorDot({ color }: { color: Color }) {
  return (
    <span
      className={cn(
        "size-3 shrink-0 rounded-full",
        color === "w" ? "border border-stone-400 bg-stone-50" : "bg-zinc-900",
      )}
      aria-hidden="true"
    />
  );
}

/** Nhóm lựa chọn một trong nhiều (role="radiogroup"), mũi tên trái/phải đổi lựa chọn. */
export function RadioGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; sub?: string }[];
  onChange(v: T): void;
  disabled?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const n = (i + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex gap-1.5 sm:gap-2", className)}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i + 1);
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i - 1);
              else return;
              e.preventDefault();
            }}
            className={cn(
              "flex h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-md border text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:h-10",
              on
                ? "border-2 border-primary bg-brand-50 font-semibold text-brand-700"
                : "bg-background font-medium hover:bg-accent",
            )}
          >
            {o.label}
            {o.sub && (
              <span className={cn("text-[10px] font-normal", !on && "text-muted-foreground")}>
                {o.sub}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const GLYPH: Record<PieceType, string> = { p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚" };

export function Captured({
  pieces,
  color,
  diff,
}: {
  pieces: PieceType[];
  color: Color;
  diff: number;
}) {
  if (pieces.length === 0)
    return <span className="text-xs text-muted-foreground">Chưa ăn quân nào</span>;
  return (
    <span className="flex items-center text-xs text-muted-foreground">
      <span
        className={cn(
          "flex text-base leading-none tracking-tighter",
          // Quân bị ăn có màu của bên kia: bên Trắng ăn quân đen và ngược lại.
          color === "w" ? "text-zinc-800" : "text-stone-400",
        )}
        aria-label={`Đã ăn ${pieces.length} quân`}
      >
        {pieces.map((p, i) => (
          <span key={i} aria-hidden="true">
            {GLYPH[p]}&#xFE0E;
          </span>
        ))}
      </span>
      {diff > 0 && <span className="ml-1 font-medium">+{diff}</span>}
    </span>
  );
}

export function PlayerBar({
  color,
  name,
  you,
  captured,
  diff,
  offline,
  active,
  low,
  clockRef,
  clockLabel,
  dim,
  bot,
  thinking,
}: {
  color: Color;
  name: string;
  you?: boolean;
  captured: PieceType[];
  diff: number;
  offline?: boolean;
  active: boolean;
  low: boolean;
  /** Không có thì không vẽ đồng hồ (chơi với máy). */
  clockRef?: Ref<HTMLSpanElement>;
  clockLabel?: string;
  dim?: boolean;
  /** Thanh của máy: có icon máy; `thinking` thì nổi bật với "Đang nghĩ...". */
  bot?: boolean;
  thinking?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg border px-2.5 py-1.5",
        you && active && "border-primary/40",
        low && "border-destructive/40",
        offline && "border-amber-300 bg-amber-50",
        dim && "opacity-60",
      )}
    >
      <ColorDot color={color} />
      {bot && <Icon name="cpu" className="text-muted-foreground" />}
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm font-medium",
            dim && "font-normal text-muted-foreground italic",
          )}
        >
          {name}
          {you && " (bạn)"}
        </p>
        {!dim && (
          <p className="flex h-4 items-center">
            {offline ? (
              <span className="flex items-center gap-1 text-xs font-medium text-amber-700">
                <Icon name="warn" className="size-3.5" />
                Đối thủ mất kết nối
              </span>
            ) : (
              <Captured pieces={captured} color={color} diff={diff} />
            )}
          </p>
        )}
      </div>
      {clockRef ? (
        <span
          ref={clockRef}
          aria-label={clockLabel}
          className={cn(
            "rounded-md px-2.5 py-1 font-mono text-lg font-semibold tabular-nums",
            low
              ? "bg-destructive text-white shadow-sm"
              : active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-muted text-muted-foreground",
          )}
        >
          {formatClock(0)}
        </span>
      ) : (
        thinking && (
          <span className="flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground shadow-sm">
            <Icon name="spin" />
            Đang nghĩ...
          </span>
        )
      )}
    </div>
  );
}

/** Danh sách nước đi: <ol> thật, mỗi li là một cặp Trắng/Đen. Desktop dạng lưới 3 cột, mobile một hàng cuộn ngang. */
export function MoveList({ san }: { san: string[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
      el.scrollTop = el.scrollHeight;
    }
  }, [san.length]);
  const rows = Math.ceil(san.length / 2);
  const cur = san.length - 1;
  const cell = (i: number) =>
    i < san.length && (
      <span
        className={cn(
          "px-1 py-0.5 sm:px-2",
          i === cur && "rounded bg-brand-50 font-semibold text-brand-700",
        )}
        aria-current={i === cur ? "true" : undefined}
      >
        {san[i]}
      </span>
    );
  return (
    <div className="rounded-lg border">
      <p className="hidden border-b px-3 py-1.5 text-xs font-medium text-muted-foreground sm:block">
        Nước đi
      </p>
      <ol
        ref={ref}
        aria-label="Danh sách nước đi"
        className="flex gap-1 overflow-x-auto px-2 py-1.5 font-mono text-xs whitespace-nowrap sm:grid sm:max-h-28 sm:grid-cols-[2.25rem_1fr_1fr] sm:gap-0 sm:overflow-x-visible sm:overflow-y-auto sm:px-1 sm:py-1 sm:text-sm"
      >
        {san.length === 0 && (
          <li className="px-2 py-0.5 font-sans text-muted-foreground sm:col-span-3">
            Chưa có nước đi
          </li>
        )}
        {Array.from({ length: rows }, (_, r) => (
          <li key={r} className="contents">
            <span className="px-1 py-0.5 text-muted-foreground sm:px-2">{r + 1}.</span>
            {cell(2 * r)}
            {cell(2 * r + 1)}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function FloatCard({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "absolute top-1/2 left-1/2 z-10 flex w-[86%] max-w-80 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 rounded-xl border bg-background/95 p-4 text-center shadow-lg backdrop-blur",
        className,
      )}
    >
      {children}
    </div>
  );
}
