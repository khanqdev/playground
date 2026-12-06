// Chạy game một mình (không cần shell) để phát triển nhanh: `pnpm --filter @playground/game-racing dev`.
import { createEventBus } from "@playground/sdk";
import game from "./game";

const bus = createEventBus();
bus.on("score:submit", (e) => console.log("score:submit", e));
bus.on("game:exit", (e) => console.log("game:exit", e));
bus.on("auth:login", (e) => console.log("auth:login", e));
game.mount(document.getElementById("root")!, {
  gameId: "racing",
  user: null,
  supabase: null,
  bus,
});
