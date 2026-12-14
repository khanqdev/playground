import { GOAL } from "@playground/ludo-engine";
import type { GameState, Level, SeatKind } from "@playground/ludo-engine";

const GAME_KEY = "playground:ludo:game";
const PREFS_KEY = "playground:ludo:prefs";
const SCORED_PREFIX = "playground:ludo:scored:";

export interface Prefs {
  seats: 2 | 3 | 4;
  kinds: SeatKind[]; // theo thứ tự ghế (Đỏ trước)
}
export const DEFAULT_PREFS: Prefs = { seats: 4, kinds: ["human", "medium", "medium", "medium"] };

function read<T>(key: string, valid: (v: unknown) => v is T): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (valid(v)) return v;
    localStorage.removeItem(key); // dữ liệu sai coi như không có
  } catch {
    /* localStorage hỏng hoặc bị chặn */
  }
  return null;
}

const isKind = (k: unknown): k is SeatKind => k === "human" || k === "easy" || k === "medium";

function isState(v: unknown): v is GameState {
  const s = v as GameState;
  return (
    !!s &&
    s.version === 1 &&
    typeof s.id === "string" &&
    Array.isArray(s.seats) &&
    s.seats.length >= 2 &&
    s.seats.length <= 4 &&
    s.seats.every((x) => ["red", "green", "yellow", "blue"].includes(x?.color) && isKind(x.kind)) &&
    Array.isArray(s.pieces) &&
    s.pieces.length === s.seats.length &&
    s.pieces.every(
      (row) =>
        Array.isArray(row) &&
        row.length === 4 &&
        row.every((p) => Number.isInteger(p) && p >= -1 && p <= GOAL),
    ) &&
    Number.isInteger(s.turn) &&
    s.turn >= 0 &&
    s.turn < s.seats.length &&
    (s.phase === "roll" || s.phase === "move" || s.phase === "over") &&
    (s.dice === null || (Number.isInteger(s.dice) && s.dice >= 1 && s.dice <= 6)) &&
    (s.phase !== "move" || s.dice !== null) &&
    Number.isInteger(s.sixes) &&
    s.sixes >= 0 &&
    s.sixes <= 2
  );
}

/** Trả về true nếu lưu được; false khi lỗi (hiện cảnh báo "không lưu được ván"). */
export function saveGame(s: GameState): boolean {
  try {
    if (s.phase === "over") localStorage.removeItem(GAME_KEY);
    else localStorage.setItem(GAME_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
export const loadGame = () => read(GAME_KEY, isState);
export const clearGame = () => {
  try {
    localStorage.removeItem(GAME_KEY);
  } catch {
    /* bỏ qua */
  }
};

const isPrefs = (v: unknown): v is Prefs => {
  const p = v as Prefs;
  return (
    !!p &&
    (p.seats === 2 || p.seats === 3 || p.seats === 4) &&
    Array.isArray(p.kinds) &&
    p.kinds.length === 4 &&
    p.kinds.every(isKind)
  );
};
export const loadPrefs = () => read(PREFS_KEY, isPrefs) ?? DEFAULT_PREFS;
export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* bỏ qua */
  }
}

export function wasScored(id: string) {
  try {
    return localStorage.getItem(SCORED_PREFIX + id) !== null;
  } catch {
    return false;
  }
}
export function markScored(id: string) {
  try {
    localStorage.setItem(SCORED_PREFIX + id, "1");
  } catch {
    /* bỏ qua */
  }
}
export type { Level };
