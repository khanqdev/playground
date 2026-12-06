// Chạy game một mình (không cần shell) để phát triển nhanh: `pnpm --filter @playground/game-tictactoe dev`.
import { createEventBus } from "@playground/sdk";
import game from "./game";

const bus = createEventBus();
bus.on("score:submit", (e) => console.log("score:submit", e));
bus.on("game:exit", () => console.log("game:exit"));
game.mount(document.getElementById("root")!, {
  gameId: "tictactoe",
  user: null,
  supabase: null,
  bus,
});
