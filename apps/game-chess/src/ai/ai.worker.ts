// Web Worker của máy: nhận lịch sử nước đi, trả nước tốt nhất. Mọi tính toán nặng nằm ở đây, không ở main thread.
import { HINT_BUDGET_MS, searchBestMove } from "./engine";
import type { BotRequest, BotResponse } from "./protocol";

self.onmessage = (e: MessageEvent<BotRequest>) => {
  const { id, moves, level, kind } = e.data;
  const t = performance.now();
  let res: BotResponse;
  try {
    const hint = kind === "hint";
    const r = searchBestMove(
      moves,
      hint ? "medium" : level,
      hint ? { deadlineMs: HINT_BUDGET_MS } : {},
    );
    res = r
      ? { id, uci: r.uci, depth: r.depth, nodes: r.nodes, ms: Math.round(performance.now() - t) }
      : { id, error: "no-moves" };
  } catch (err) {
    res = { id, error: String(err) };
  }
  self.postMessage(res);
};
