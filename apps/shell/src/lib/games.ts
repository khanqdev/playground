import { loadRemote, registerRemotes } from "@module-federation/runtime";
import type { GameManifestEntry, GameModule } from "@playground/sdk";

const MANIFEST_URL =
  import.meta.env.VITE_MANIFEST_URL ??
  (import.meta.env.DEV ? "/manifest.local.json" : "/manifest.json");

let manifest: Promise<GameManifestEntry[]> | undefined;

/** Đọc manifest một lần và đăng ký mọi game làm remote. Thêm game mới chỉ cần sửa manifest. */
export function getGames(): Promise<GameManifestEntry[]> {
  manifest ??= fetch(MANIFEST_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`Không tải được ${MANIFEST_URL} (${r.status})`);
      return r.json() as Promise<GameManifestEntry[]>;
    })
    .then((games) => {
      registerRemotes(games.map((g) => ({ name: g.remote, entry: g.entry, type: "module" })));
      return games;
    });
  manifest.catch(() => (manifest = undefined)); // cho phép thử lại
  return manifest;
}

export async function loadGame(game: GameManifestEntry): Promise<GameModule> {
  const mod = await loadRemote<{ default: GameModule }>(`${game.remote}/game`);
  if (!mod) throw new Error(`Game ${game.id} không expose "./game"`);
  return mod.default;
}
