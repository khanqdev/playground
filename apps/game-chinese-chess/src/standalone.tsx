// Chạy game một mình (không cần shell) để phát triển nhanh: `pnpm --filter @playground/game-chinese-chess dev`.
// Thêm `?as=ten@example.com` để giả lập người đã đăng nhập (kiểm tra score:submit); cần server cờ (chess-server) ở :8787.
import { createEventBus, GAME_EVENTS } from "@playground/sdk";
import game from "./game";

const bus = createEventBus();
bus.on(GAME_EVENTS.SCORE_SUBMIT, (e) => console.log(GAME_EVENTS.SCORE_SUBMIT, e));
bus.on(GAME_EVENTS.GAME_EXIT, (e) => console.log(GAME_EVENTS.GAME_EXIT, e));
bus.on(GAME_EVENTS.AUTH_LOGIN, (e) => console.log(GAME_EVENTS.AUTH_LOGIN, e));
const as = new URLSearchParams(window.location.search).get("as");
game.mount(document.getElementById("root")!, {
  gameId: "chinese-chess",
  user: as ? { id: "dev", email: as } : null,
  supabase: null,
  bus,
});
