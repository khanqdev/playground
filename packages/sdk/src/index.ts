import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventBus } from "./events";

export * from "./events";
export * from "./supabase";

export interface PlayerInfo {
  id: string;
  email: string | null;
}

/** Shell truyền object này cho game khi mount. Game không tự đăng nhập. */
export interface GameContext {
  gameId: string;
  /** null khi người chơi là khách. */
  user: PlayerInfo | null;
  /** Client đã mang session của người chơi (RLS áp dụng). null khi chưa cấu hình Supabase. */
  supabase: SupabaseClient | null;
  bus: EventBus;
}

/** Mỗi game (remote) expose "./game" với default export có dạng này. */
export interface GameModule {
  mount(el: HTMLElement, ctx: GameContext): void;
  unmount(el: HTMLElement): void;
}

/** Một mục trong manifest.json của shell. */
export interface GameManifestEntry {
  id: string;
  name: string;
  description: string;
  /** Tên remote, trùng với `name` trong cấu hình federation của game. */
  remote: string;
  /** URL tới remoteEntry.js của game. */
  entry: string;
}
