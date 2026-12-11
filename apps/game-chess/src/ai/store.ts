// Ván với máy lưu trong localStorage: ván dở khôi phục được sau khi tải lại, cờ "đã tính điểm".
import type { Color, GameResult } from "@playground/chess-protocol";
import { Chess } from "chess.js";
import { parseUci } from "../logic";
import { storage, store } from "../net";
import { LEVELS, type Level } from "./protocol";

export interface AiGame {
  v: 1;
  id: string;
  level: Level;
  you: Color;
  /** UCI, như RoomState.moves. */
  moves: string[];
  result: GameResult | null;
  /** Đã dùng Đi lại hoặc Gợi ý ít nhất một lần. */
  assisted: boolean;
}

const KEY = "playground:chess:ai";
const scoredKey = (id: string) => `playground:chess:ai-scored:${id}`;

/** Dựng lại ván bằng chess.js; false nếu có nước không hợp lệ. */
function replays(moves: string[]): boolean {
  const g = new Chess();
  try {
    for (const u of moves) g.move(parseUci(u));
    return true;
  } catch {
    return false;
  }
}

export function parseAiGame(raw: string): AiGame | null {
  const g = JSON.parse(raw) as Partial<AiGame> | null;
  if (
    !g ||
    g.v !== 1 ||
    typeof g.id !== "string" ||
    !LEVELS.includes(g.level as Level) ||
    (g.you !== "w" && g.you !== "b") ||
    !Array.isArray(g.moves) ||
    !g.moves.every((m) => typeof m === "string") ||
    typeof g.assisted !== "boolean" ||
    !replays(g.moves)
  )
    return null;
  return { ...(g as AiGame), result: null };
}

/** Ván dở hợp lệ, hoặc null (dữ liệu hỏng thì xoá khoá). */
export function loadAiGame(): AiGame | null {
  const g = storage(KEY, parseAiGame);
  if (!g && storage(KEY, () => true)) store(KEY, null);
  return g;
}

export const saveAiGame = (g: AiGame) => store(KEY, JSON.stringify(g));
export const clearAiGame = () => store(KEY, null);

export const wasAiScored = (id: string) => storage(scoredKey(id), () => true) === true;
export const markAiScored = (id: string) => store(scoredKey(id), "1");
