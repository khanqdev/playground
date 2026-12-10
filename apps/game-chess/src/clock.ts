import type { Color, RoomState } from "@playground/chess-protocol";

/** Dưới ngưỡng này đồng hồ đổi màu cảnh báo và hiện phần mười giây. */
export const LOW_MS = 20_000;
const SAMPLES = 5;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Độ lệch giờ server - client: trung vị của 5 mẫu gần nhất (một mẫu trễ mạng bất thường không làm lệch đồng hồ). */
export function createOffsetTracker() {
  const samples: number[] = [];
  return {
    /** `serverNow` lấy từ tin nhắn, `clientNow` là Date.now() lúc nhận. */
    add(serverNow: number, clientNow: number) {
      samples.push(serverNow - clientNow);
      if (samples.length > SAMPLES) samples.shift();
    },
    get: () => median(samples),
  };
}

/** Bên đang đến lượt: số nước đã đi chẵn thì Trắng. */
export function turnOf(plies: number): Color {
  return plies % 2 === 0 ? "w" : "b";
}

/** Thời gian còn lại (ms) của một bên tại giờ server `serverNow`. */
export function remainingMs(
  s: Pick<RoomState, "clock" | "moves" | "status">,
  color: Color,
  serverNow: number,
): number {
  const stored = color === "w" ? s.clock.whiteMs : s.clock.blackMs;
  const running = s.status === "playing" && s.clock.turnStartedAt !== null;
  if (!running || turnOf(s.moves.length) !== color) return stored;
  return Math.max(0, stored - (serverNow - s.clock.turnStartedAt!));
}

/** "10:00", "0:59"; dưới 20 s thì "0:14.3". */
export function formatClock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 100));
  const secs = Math.floor(t / 10);
  const base = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return ms < LOW_MS ? `${base}.${t % 10}` : base;
}
