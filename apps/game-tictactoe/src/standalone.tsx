// Chạy game một mình (không cần shell) để phát triển nhanh: `pnpm --filter @playground/game-tictactoe dev`.
import { createEventBus, GAME_EVENTS } from "@playground/sdk";
import game from "./game";

const bus = createEventBus();
bus.on(GAME_EVENTS.SCORE_SUBMIT, (e) => console.log(GAME_EVENTS.SCORE_SUBMIT, e));
bus.on(GAME_EVENTS.GAME_EXIT, () => console.log(GAME_EVENTS.GAME_EXIT));
game.mount(document.getElementById("root")!, {
  gameId: "tictactoe",
  user: null,
  supabase: null,
  bus,
});
