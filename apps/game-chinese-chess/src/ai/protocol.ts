// Kiểu tin nhắn giữa main thread và Web Worker của máy (chỉ game này dùng).

export type Level = "easy" | "medium" | "hard";
export const LEVELS: Level[] = ["easy", "medium", "hard"];
export const LEVEL_LABEL: Record<Level, string> = { easy: "Dễ", medium: "Vừa", hard: "Khó" };

export interface BotRequest {
  id: number;
  /** Nước đã đi (ICCS, ví dụ h2e2): gửi cả lịch sử để engine nhận ra lặp 3 lần, FEN không đủ. */
  moves: string[];
  level: Level;
  /** `hint` dùng tham số mức Vừa với ngân sách 800 ms, bất kể `level`. */
  kind: "move" | "hint";
}

export type BotResponse =
  | { id: number; uci: string; depth: number; nodes: number; ms: number }
  | { id: number; error: string };
