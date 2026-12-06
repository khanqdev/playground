import type { GameContext } from "@playground/sdk";
import { Button } from "@playground/ui";
import { useState } from "react";
import { computerMove, emptyBoard, winner, type Board } from "./logic";

export function TicTacToe({ ctx }: { ctx: GameContext }) {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const result = winner(board);

  function play(i: number) {
    if (board[i] || result) return;
    let next = board.map((c, j) => (j === i ? "X" : c));
    if (!winner(next)) {
      const m = computerMove(next);
      next = next.map((c, j) => (j === m ? "O" : c));
    }
    setBoard(next);
    if (winner(next) === "X") ctx.bus.emit("score:submit", { gameId: ctx.gameId, score: 1 });
  }

  const status =
    result === "X"
      ? "Bạn thắng! 🎉"
      : result === "O"
        ? "Máy thắng 🤖"
        : result === "draw"
          ? "Hoà"
          : "Lượt của bạn (X)";

  return (
    <div className="mx-auto flex max-w-xs flex-col items-center gap-4 p-4 font-sans">
      <p className="text-lg font-semibold text-slate-800">{status}</p>
      <div className="grid grid-cols-3 gap-2">
        {board.map((cell, i) => (
          <button
            key={i}
            aria-label={`Ô ${i + 1}`}
            onClick={() => play(i)}
            className="size-20 rounded-xl bg-brand-50 text-4xl font-bold text-brand-700 hover:bg-indigo-100"
          >
            {cell}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => setBoard(emptyBoard())}>Ván mới</Button>
        <Button variant="ghost" onClick={() => ctx.bus.emit("game:exit", { gameId: ctx.gameId })}>
          Thoát
        </Button>
      </div>
      {!ctx.user && <p className="text-xs text-slate-500">Đăng nhập để lưu điểm.</p>}
    </div>
  );
}
