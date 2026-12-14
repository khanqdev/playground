import { DEFAULT_SIZE, SIZE_KEYS, type SizeKey } from "./engine/board";

const BEST_KEY = "playground:pikachu:best";
const SIZE_STORAGE_KEY = "playground:pikachu:size";
const SOUND_KEY = "playground:pikachu:sound";

// Mọi đọc/ghi bọc try/catch: localStorage có thể bị chặn (chế độ riêng tư) mà game vẫn phải chạy.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Không lưu được thì thôi, không chặn game.
  }
}

export function readBest(): number {
  const n = Number(read(BEST_KEY));
  return Number.isInteger(n) && n > 0 ? n : 0;
}
export const writeBest = (score: number) => write(BEST_KEY, String(score));

export function readSize(): SizeKey {
  const v = read(SIZE_STORAGE_KEY);
  return SIZE_KEYS.find((k) => k === v) ?? DEFAULT_SIZE;
}
export const writeSize = (size: SizeKey) => write(SIZE_STORAGE_KEY, size);

/** Mặc định bật; chỉ tắt khi đã lưu "off". */
export const readSound = () => read(SOUND_KEY) !== "off";
export const writeSound = (on: boolean) => write(SOUND_KEY, on ? "on" : "off");
