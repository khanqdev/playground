import { describe, expect, it } from "vitest";
import { computerMove, emptyBoard, oldestMark, place, winner, type Board } from "./logic";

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

describe("place", () => {
  it("giữ tối đa 3 dấu mỗi bên, dấu cũ nhất biến mất", () => {
    let board = emptyBoard();
    let order: number[] = [];
    for (const [i, m] of [
      [0, "X"],
      [4, "O"],
      [1, "X"],
      [5, "O"],
      [3, "X"],
      [8, "O"],
    ] as const)
      [board, order] = place(board, order, i, m);
    [board, order] = place(board, order, 6, "X");
    expect(board[0]).toBeNull();
    expect(board.filter((c) => c === "X")).toHaveLength(3);
    expect(board[4]).toBe("O");
    [board, order] = place(board, order, 2, "O");
    expect(board[4]).toBeNull();
    expect(order).toEqual([1, 5, 3, 8, 6, 2]);
  });
});

describe("computerMove với giới hạn 3 dấu", () => {
  it("không tính nước thắng dựa vào dấu O sắp biến mất", () => {
    // O cũ nhất ở ô 0; đặt O vào ô 2 sẽ xoá ô 0 nên hàng 0-1-2 không thắng.
    const board: Board = ["O", "O", null, "X", null, "X", "O", null, "X"];
    const order = [0, 3, 1, 5, 6, 8];
    expect(winner(place(board, order, 2, "O")[0])).toBeNull();
    // X đặt ô 4 sẽ mất ô 3 nên không thắng; mối đe doạ thật là cột 2-5-8.
    expect(computerMove(board, order)).toBe(2);
  });
});

describe("oldestMark", () => {
  it("báo trước dấu cũ nhất của cả người và máy khi đã đủ 3 dấu", () => {
    const board: Board = ["X", "O", null, "X", "O", null, "X", "O", null];
    const order = [0, 4, 3, 1, 6, 7];
    expect(oldestMark(board, order, "X")).toBe(0);
    expect(oldestMark(board, order, "O")).toBe(4);
    // Máy mới có 2 dấu thì chưa có ô nào sắp biến mất.
    expect(
      oldestMark(["X", "O", null, "X", "O", null, "X", null, null], [0, 4, 3, 1, 6], "O"),
    ).toBeNull();
  });
});
