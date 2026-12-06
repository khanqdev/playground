import { describe, expect, it } from "vitest";
import { computerMove, emptyBoard, winner, type Board } from "./logic";

describe("winner", () => {
  it("nhận ra hàng thắng, hoà và chưa xong", () => {
    expect(winner(["X", "X", "X", null, null, null, null, null, null])).toBe("X");
    expect(winner(["X", "O", "X", "X", "O", "O", "O", "X", "X"])).toBe("draw");
    expect(winner(emptyBoard())).toBeNull();
  });
});

describe("computerMove", () => {
  it("ưu tiên thắng, rồi chặn", () => {
    const canWin: Board = ["O", "O", null, "X", "X", null, null, null, null];
    expect(computerMove(canWin)).toBe(2);
    const mustBlock: Board = ["X", "X", null, null, "O", null, null, null, null];
    expect(computerMove(mustBlock)).toBe(2);
  });
});
