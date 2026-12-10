// Chạy game một mình (không cần shell) để phát triển nhanh: `pnpm --filter @playground/game-chess dev`.
// Thêm `?as=ten@example.com` để giả lập người đã đăng nhập (kiểm tra score:submit); cần server cờ chạy ở :8787.
import { createEventBus } from "@playground/sdk";
import game from "./game";

const bus = createEventBus();
bus.on("score:submit", (e) => console.log("score:submit", e));
bus.on("game:exit", (e) => console.log("game:exit", e));
bus.on("auth:login", (e) => console.log("auth:login", e));
const as = new URLSearchParams(window.location.search).get("as");
game.mount(document.getElementById("root")!, {
  gameId: "chess",
  user: as ? { id: "dev", email: as } : null,
  supabase: null,
  bus,
});
