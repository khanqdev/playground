import { beforeEach, describe, expect, it } from "vitest";
import { loadPrefs, savePrefs } from "../net";
import {
  clearAiGame,
  loadAiGame,
  markAiScored,
  saveAiGame,
  wasAiScored,
  type AiGame,
} from "./store";

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  globalThis.localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  } as Storage;
});

const game: AiGame = {
  v: 1,
  id: "abc",
  level: "hard",
  you: "w",
  moves: ["h2e2", "h9g7"],
  result: null,
  assisted: false,
};

describe("ván với máy", () => {
  it("ghi rồi đọc lại đúng", () => {
    saveAiGame(game);
    expect(loadAiGame()).toEqual(game);
    clearAiGame();
    expect(loadAiGame()).toBeNull();
  });

  it.each([
    ["JSON sai", "{oops"],
    ["v khác", JSON.stringify({ ...game, v: 2 })],
    ["mức lạ", JSON.stringify({ ...game, level: "god" })],
    ["nước không hợp lệ", JSON.stringify({ ...game, moves: ["e2e5"] })],
    ["moves không phải mảng chuỗi", JSON.stringify({ ...game, moves: [1] })],
  ])("dữ liệu hỏng (%s) thì coi như không có và xoá khoá", (_, raw) => {
    data.set("playground:chinese-chess:ai", raw);
    expect(loadAiGame()).toBeNull();
    expect(data.has("playground:chinese-chess:ai")).toBe(false);
  });

  it("không có localStorage vẫn không ném lỗi", () => {
    // @ts-expect-error giả lập bị chặn
    globalThis.localStorage = undefined;
    expect(loadAiGame()).toBeNull();
    expect(() => saveAiGame(game)).not.toThrow();
  });

  it("cờ đã tính điểm", () => {
    expect(wasAiScored("abc")).toBe(false);
    markAiScored("abc");
    expect(wasAiScored("abc")).toBe(true);
    expect(wasAiScored("xyz")).toBe(false);
  });

  it("prefs mới có mặc định và kiểm từng trường", () => {
    expect(loadPrefs()).toMatchObject({ mode: "online", aiLevel: "medium", aiColor: "random" });
    data.set(
      "playground:chinese-chess:prefs",
      JSON.stringify({ mode: "ai", aiLevel: "hard", aiColor: "x" }),
    );
    expect(loadPrefs()).toMatchObject({ mode: "ai", aiLevel: "hard", aiColor: "random" });
    savePrefs({ ...loadPrefs(), aiColor: "b" });
    expect(loadPrefs().aiColor).toBe("b");
  });
});
