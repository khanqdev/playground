import { useEffect, useRef, useState, type RefObject } from "react";

/** Đồng hồ dùng mốc performance.now(), không cộng dồn theo timer nên không lệch khi tab bị trì hoãn. */
export interface Clock {
  /** Số ms còn lại tại thời điểm `startedAt` (hoặc hiện tại nếu đang dừng). */
  remaining: number;
  startedAt: number | null;
}
export function remainingMs(c: Clock): number {
  return c.startedAt === null ? c.remaining : c.remaining - (performance.now() - c.startedAt);
}

interface Props {
  clockRef: RefObject<Clock>;
  /** Tổng thời gian của bàn (ms). */
  total: number;
  running: boolean;
  /** Đổi giá trị khi có bàn mới để vẽ lại thanh. */
  resetKey: number;
  onExpire: () => void;
}

const tone = (ratio: number) =>
  ratio <= 0.1 ? "bg-destructive" : ratio <= 0.2 ? "bg-amber-400" : "bg-primary";

export function TimeBar({ clockRef, total, running, resetKey, onExpire }: Props) {
  const fillRef = useRef<HTMLDivElement>(null);
  const [secs, setSecs] = useState(() => Math.ceil(total / 1000));
  const [ratio, setRatio] = useState(1);
  const expireRef = useRef(onExpire);
  useEffect(() => {
    expireRef.current = onExpire;
  });

  useEffect(() => {
    const clock = clockRef.current;
    let raf = 0;
    let lastSecs = -1;
    let lastTone = "";
    const paint = () => {
      const rem = Math.max(0, remainingMs(clock));
      const r = total > 0 ? rem / total : 0;
      // Thanh co bằng transform, không re-render lưới; React chỉ cập nhật khi đổi giây hoặc đổi màu.
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${r})`;
      const s = Math.ceil(rem / 1000);
      const t = tone(r);
      if (s !== lastSecs || t !== lastTone) {
        lastSecs = s;
        lastTone = t;
        setSecs(s);
        setRatio(r);
      }
      return rem;
    };
    const frame = () => {
      if (paint() <= 0) return expireRef.current();
      raf = requestAnimationFrame(frame);
    };
    if (running) raf = requestAnimationFrame(frame);
    else paint();
    return () => cancelAnimationFrame(raf);
  }, [clockRef, total, running, resetKey]);

  const danger = ratio <= 0.1;
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label="Thời gian còn lại"
        aria-valuemin={0}
        aria-valuemax={Math.round(total / 1000)}
        aria-valuenow={secs}
        className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          ref={fillRef}
          className={`h-full origin-left rounded-full ${tone(ratio)}`}
          style={{ transform: "scaleX(1)" }}
        />
      </div>
      <span
        className={`w-12 text-right text-sm font-semibold tabular-nums ${danger ? "text-destructive" : ""}`}
      >
        {secs} s
      </span>
    </div>
  );
}
