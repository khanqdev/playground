import { GAME_EVENTS, type GameContext } from "@playground/sdk";
import { Button } from "@playground/ui";
import { useState } from "react";
import { computerMove, emptyBoard, oldestMark, place, winner, type Board } from "./logic";

export function TicTacToe({ ctx }: { ctx: GameContext }) {
  const [board, setBoard] = useState<Board>(emptyBoard);
  // Thứ tự các ô đã đặt, để biết dấu nào cũ nhất khi một bên đã có 3 dấu.
  const [order, setOrder] = useState<number[]>([]);
  const result = winner(board);
  // Ô sắp biến mất của mỗi bên: X ở nước tiếp theo của bạn, O ở nước tiếp theo của máy.
  const fading = result
    ? []
    : [oldestMark(board, order, "X"), oldestMark(board, order, "O")].filter((i) => i !== null);

  function play(i: number) {
    if (board[i] || result) return;
    let [next, nextOrder] = place(board, order, i, "X");
    if (!winner(next))
      [next, nextOrder] = place(next, nextOrder, computerMove(next, nextOrder), "O");
    setBoard(next);
    setOrder(nextOrder);
    if (winner(next) === "X")
      ctx.bus.emit(GAME_EVENTS.SCORE_SUBMIT, { gameId: ctx.gameId, score: 1 });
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
            aria-label={`Ô ${i + 1}${fading.includes(i) ? ", sắp biến mất" : ""}`}
            onClick={() => play(i)}
            className={`size-20 rounded-xl bg-brand-50 text-4xl font-bold text-brand-700 hover:bg-indigo-100 ${fading.includes(i) ? "animate-pulse opacity-40 outline-2 outline-dashed outline-brand-500" : ""}`}
          >
            {cell}
          </button>
        ))}
      </div>
      {fading.length > 0 && (
        <p className="text-center text-xs text-slate-500">
          Ô mờ nhấp nháy: dấu cũ nhất sẽ biến mất khi bên đó đặt dấu tiếp theo.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          onClick={() => {
            setBoard(emptyBoard());
            setOrder([]);
          }}
        >
          Ván mới
        </Button>
        <Button
          variant="ghost"
          onClick={() => ctx.bus.emit(GAME_EVENTS.GAME_EXIT, { gameId: ctx.gameId })}
        >
          Thoát
        </Button>
      </div>
      {!ctx.user && <p className="text-xs text-slate-500">Đăng nhập để lưu điểm.</p>}
    </div>
  );
}
