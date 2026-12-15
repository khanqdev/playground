# Module Federation: tổng quan từ lý thuyết đến repo này

Tài liệu cho Kam đọc để nắm toàn cảnh. Phần 1–3 là khái niệm chung, phần 4–8 là cách repo `playground` dùng nó (trích `file:dòng` từ nhánh hiện tại), phần 9–10 là bẫy thường gặp và checklist. Trang minh hoạ có sơ đồ nằm ở `docs/learn/microfrontend.html` (nếu đã merge) hoặc trong project files.

## 1. Module Federation là gì

Module Federation (MF) cho phép một ứng dụng **nạp code của ứng dụng khác lúc chạy** (runtime) thay vì gộp tất cả lúc build. Mỗi ứng dụng build và deploy độc lập, nhưng vẫn import lẫn nhau như module thường: `import("tictactoe/game")`.

Lợi ích: deploy một game không cần build lại shell, mỗi team/ứng dụng chọn framework riêng, bundle nhỏ vì chỉ nạp thứ đang cần. Cái giá: phải quản lý hợp đồng giữa các phía (tên, phiên bản thư viện dùng chung, CORS, cache).

## 2. Từ vựng

| Thuật ngữ            | Ý nghĩa                                                                                            | Trong repo                         |
| -------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **Host** (container) | Ứng dụng nạp module của người khác                                                                 | `apps/shell`                       |
| **Remote**           | Ứng dụng cung cấp module cho người khác nạp                                                        | `apps/game-*`                      |
| **name**             | Tên định danh của một ứng dụng federation, phải là identifier JS hợp lệ                            | `"tictactoe"`, `"chinese_chess"`   |
| **exposes**          | Danh sách module remote cho phép bên ngoài dùng, dạng `"./tên": "đường dẫn"`                       | `{ "./game": "./src/game.tsx" }`   |
| **remotes**          | Danh sách remote host biết để nạp (`tên` → URL `remoteEntry`)                                      | Repo này để `{}`, đăng ký lúc chạy |
| **remoteEntry.js**   | File "danh mục" nhỏ của remote: biết expose những gì, cần shared nào, chunk nào ứng với module nào | `filename: "remoteEntry.js"`       |
| **shared**           | Thư viện dùng chung giữa host và remote để chỉ nạp **một bản**                                     | `react`, `react-dom` singleton     |
| **share scope**      | Kho chung lúc chạy nơi host và remote đăng ký/lấy bản thư viện                                     | Do runtime quản lý                 |
| **singleton**        | Ép chỉ có đúng một bản của thư viện trong trang                                                    | Bắt buộc với React                 |

## 3. Cơ chế hoạt động (các bước ngầm)

1. Build remote: plugin sinh `remoteEntry.js` + các chunk cho từng module expose.
2. Host biết `{name, entry}` của remote (lúc build hoặc lúc chạy).
3. Host gọi `loadRemote("tictactoe/game")`. Runtime tách thành `remote = tictactoe`, `module = ./game`.
4. Runtime `import(entry)` để tải `remoteEntry.js`, gọi `init(shareScope)` để hai bên thoả thuận bản thư viện dùng chung.
5. Runtime gọi `get("./game")` của remote, nhận factory, nạp chunk cần thiết (bỏ qua chunk shared nếu đã có bản ở host), rồi trả về module.
6. Code của host dùng module đó như thường (ở đây là `default` export).

Hai kiểu khai báo remote:

- **Tĩnh** (lúc build): `remotes: { tictactoe: "tictactoe@https://.../remoteEntry.js" }` trong config host. Đơn giản nhưng đổi URL phải build lại host.
- **Động** (lúc chạy): `registerRemotes([...])` từ `@module-federation/runtime`. Repo này dùng kiểu này.

## 4. Shell của repo dùng MF thế nào

### 4.1 Shell không có remote nào lúc build

`apps/shell/vite.config.ts:11-21`: `federation({ name: "shell", remotes: {}, dts: false, shared: { react, "react-dom": singleton } })`. Dòng comment ở đó nói rõ: shell không khai báo remote cố định, đọc manifest lúc chạy.

### 4.2 Manifest là nguồn sự thật về danh sách game

- Dev: `apps/shell/public/manifest.local.json` (entry `http://localhost:5174/remoteEntry.js`, ...).
- Prod: `apps/shell/public/manifest.json` (entry `https://playground-<game>.khanq-dev.workers.dev/remoteEntry.js`).
- Kiểu: `GameManifestEntry { id, name, description, remote, entry }` ở `packages/sdk/src/index.ts:29-37`. `remote` phải trùng `name` federation của game; `id` là thứ xuất hiện trên URL `/games/:id` (`apps/shell/src/main.tsx:19`). Cờ tướng là ví dụ id và remote khác nhau: `id: chinese-chess`, `remote: chinese_chess` (tên federation phải là identifier hợp lệ, không có dấu gạch ngang).
- Có thể đặt manifest ở chỗ khác bằng biến `VITE_MANIFEST_URL` (`apps/shell/src/lib/games.ts:4-6`, khai báo trong `turbo.json`) để thêm game mà không deploy lại shell.

### 4.3 registerRemotes và loadRemote

`apps/shell/src/lib/games.ts`:

- Dòng 11-23, `getGames()`: `fetch(MANIFEST_URL)` đúng một lần (promise được cache ở biến `manifest`, lỗi thì reset ở dòng 21 để thử lại), rồi dòng 18 `registerRemotes(games.map(g => ({ name: g.remote, entry: g.entry, type: "module" })))`. `type: "module"` nghĩa là `remoteEntry.js` là ES module, nạp bằng `import()`.
- Dòng 25-29, `loadGame()`: `loadRemote<{ default: GameModule }>(`${game.remote}/game`)`. Chuỗi `"<remote>/game"` = `name` + `exposes["./game"]`. Nếu trả về rỗng thì ném lỗi, nếu có thì trả `mod.default`.

Thêm game mới = thêm một dòng vào manifest, không sửa code shell.

### 4.4 Vòng đời mount / unmount

`apps/shell/src/pages/Play.tsx` (route `games/:id`):

1. Dòng 16-18: mỗi lần mount tạo một `div` mới và một event bus mới, để game cũ và mới không dùng chung container.
2. Dòng 22-30: nối bus, `game:exit` về trang chủ, `auth:login` sang trang đăng nhập, `score:submit` insert vào bảng `scores` của Supabase (khách thì bỏ qua).
3. Dòng 32-38: `getGames()` → tìm theo `id` → `loadGame(game)` → `mod.mount(el, { gameId, user, supabase, bus })`.
4. Dòng 42-49 (cleanup): đặt `cancelled = true`, rồi **`setTimeout`** mới gọi `unmount(el)` và `el.remove()`. Hoãn vì React không cho unmount một root khác ngay lúc đang render. Biến `cancelled` chặn trường hợp người dùng rời trang trước khi remote nạp xong.

Hợp đồng nằm ở `packages/sdk/src/index.ts:13-26`: `GameContext { gameId, user, supabase, bus }` và `GameModule { mount(el, ctx), unmount(el) }`. Game chỉ nói ngược lại shell qua bus (`packages/sdk/src/events.ts:3-16`: `score:submit`, `game:exit`, `auth:login`). Game không import nhau, không tự xử lý đăng nhập.

### 4.5 Sơ đồ luồng

```text
Play.tsx ── getGames() ──► fetch manifest.json ──► registerRemotes([{name, entry}])
   │
   └─ loadGame(game) ──► loadRemote("tictactoe/game")
                             │ import(entry)  → remoteEntry.js
                             │ init(shareScope) (react dùng chung với shell)
                             │ get("./game") → chunk game
                             ▼
                        { default: GameModule } ──► mount(el, ctx)
                                                    ... chơi ...
                        cleanup ──► setTimeout → unmount(el), el.remove()
```

## 5. Cấu hình phía remote (`@module-federation/vite`)

Ví dụ `apps/game-tictactoe/vite.config.ts`:

```ts
const port = 5174;
export default defineConfig(({ command }) => ({
  base: command === "serve" ? `http://localhost:${port}/` : "./", // dòng 10
  plugins: [
    react(),
    tailwindcss(),
    federation({
      name: "tictactoe", // phải trùng "remote" trong manifest
      filename: "remoteEntry.js",
      dts: false, // type nằm trong @playground/sdk
      exposes: { "./game": "./src/game.tsx" },
      shared: { react: { singleton: true }, "react-dom": { singleton: true } },
    }),
  ],
  server: { port, strictPort: true, origin: `http://localhost:${port}`, cors: true },
  preview: { port, strictPort: true, cors: true },
  build: { target: "esnext" },
}));
```

Giải thích từng thứ:

- **`name`**: khoá để host tìm remote. Sai một ký tự là `loadRemote` không thấy.
- **`exposes`**: `./game` là cái shell gọi. Mọi game đều expose cùng một tên, nên shell không cần biết gì khác.
- **`base`**: remote được nạp từ trang của shell (origin khác), nên asset phải có URL tuyệt đối ở dev; ở build dùng `./` để chunk được tính tương đối so với vị trí `remoteEntry.js` (khi deploy ở subdomain nào cũng chạy).
- **`server.origin` + `cors: true`**: dev server trả asset với URL đúng cổng và cho phép trang shell (cổng 5173) tải.
- **`build.target: "esnext"`**: cần top-level await và `import()` động mà MF sinh ra.
- **`dts: false`**: tắt việc tự sinh type federation; type dùng chung nằm ở `@playground/sdk` (CLAUDE.md nhắc tắt ở mọi package).
- **`strictPort: true`**: cổng bị chiếm thì lỗi ngay, không tự đổi sang cổng khác (nếu đổi, manifest sẽ trỏ sai).

Cổng dev: shell 5173, tictactoe 5174, snake 5175, racing 5176, chess 5177, chinese-chess 5178, ludo 5179, pikachu 5180.

## 6. `shared`: dùng chung React

Cả `apps/shell/vite.config.ts:16-19` và mọi game React khai báo `react` và `react-dom` là `singleton`. Hệ quả:

- Trang chỉ nạp một bản React; hook của game chạy trên đúng React của shell.
- Với game React, `mount` dùng `createRoot(el)` từ `react-dom/client` (`apps/game-tictactoe/src/game.tsx:10-12`). Một root mới cho mỗi lần mount, lưu trong `WeakMap` để `unmount` tìm lại.
- Nếu phiên bản không khớp, hoặc một phía quên khai báo, MF vẫn chạy nhưng có thể có hai React → lỗi `Invalid hook call`. Xem phần 9.

Quy tắc của repo: thêm remote React mới thì phải khai báo `shared` y hệt shell.

## 7. Game không phải React: Angular + three.js

`apps/game-ludo` là minh chứng rằng MF chỉ cần hợp đồng `{ mount, unmount }`:

- `apps/game-ludo/vite.config.ts:17-23`: dùng `@analogjs/vite-plugin-angular` + `federation({ name: "ludo", exposes: { "./game": "./src/game.ts" } })` và **không có `shared`**. Angular và three nằm hẳn trong bundle của remote (comment dòng 22: shell là React nên không có Angular để chia sẻ).
- `apps/game-ludo/src/game.ts:16-28`: `mount` tạo một `createApplication()` mới mỗi lần, `createComponent(LudoComponent, { hostElement: el })`, `app.attachView(...)`; ctx truyền qua token `GAME_CTX`.
- `game.ts:30-37`: `unmount` gọi `app.destroy()`. Nếu unmount tới trước khi `createApplication` kết thúc (promise bất đồng bộ), cờ `dead` làm app bị huỷ ngay khi tạo xong.
- `game.ts:14`: không dùng zone.js, vì zone.js vá các API trình duyệt dùng chung với shell React.

Đánh đổi: bundle lớn hơn (JS remote ~258 KB gzip theo ghi chú memory của dự án) vì không chia sẻ Angular, nhưng cách ly hoàn toàn khỏi phần còn lại. Muốn nhiều remote Angular dùng chung Angular thì mới cần `shared` cho Angular, và khi đó phiên bản phải tương thích.

## 8. Triển khai (deploy)

- Mỗi app là một Cloudflare Worker static assets riêng (`apps/<app>/wrangler.jsonc`, ví dụ `apps/game-tictactoe/wrangler.jsonc`: `assets.directory = ./dist`). Shell thêm `not_found_handling: "single-page-application"` để `/games/snake` tải lại không 404 (`apps/shell/wrangler.jsonc`).
- CORS ở production: `apps/game-tictactoe/public/_headers` có `Access-Control-Allow-Origin: *` cho `/*`. Thiếu thì trình duyệt chặn `import()` chéo origin của `remoteEntry.js` và chunk.
- Danh sách Worker và lệnh build/deploy: bảng trong `README.md` (mục Deploy, dòng ~97-105).
- Khi chạy CI: `pnpm turbo run typecheck test build --affected` trên PR (`.github/workflows/ci.yml:24`).

**Thứ tự deploy khi thêm game mới**: (1) deploy Worker của game, (2) kiểm tra `https://<worker>/remoteEntry.js` mở được, (3) sau đó mới sửa `manifest.json` rồi deploy shell (hoặc cập nhật manifest chỗ khác nếu dùng `VITE_MANIFEST_URL`). Làm ngược lại thì shell hiện game mà bấm vào báo lỗi tải. Gỡ game: xoá khỏi manifest trước, rồi mới xoá Worker.

Vì game và shell độc lập, **bản game đổi được mà shell không biết**: nên giữ hợp đồng `GameModule` và `GameContext` ổn định, chỉ thêm (thêm sự kiện mới vào `GameEvents`, thêm trường tuỳ chọn vào ctx), tránh đổi nghĩa trường cũ.

## 9. Bẫy thường gặp

| Bẫy                                  | Triệu chứng                                                                          | Cách tránh trong repo                                                                                                                                                                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hai bản React** (shared lệch)      | `Invalid hook call`, state không cập nhật                                            | Cả shell và remote khai báo `shared` react/react-dom `singleton`; giữ cùng major (React 19)                                                                                                                                                                                                                       |
| **Lệch phiên bản shared**            | Cảnh báo `shared version` trong console; runtime chọn bản cao nhất hoặc bản của host | Giữ semver tương thích giữa `package.json` của shell và game (hiện `^19.3.1`)                                                                                                                                                                                                                                     |
| **Thiếu CORS**                       | `Access to script ... has been blocked by CORS policy`                               | Dev: `cors: true`. Prod: `public/_headers` của từng game                                                                                                                                                                                                                                                          |
| **`name` ≠ `remote` trong manifest** | `loadRemote` báo không tìm thấy remote                                               | Copy đúng tên; dùng `_` thay `-`                                                                                                                                                                                                                                                                                  |
| **`base` sai**                       | `remoteEntry.js` tải được nhưng chunk 404 / tải từ origin của shell                  | Dev `http://localhost:<port>/`, build `./`                                                                                                                                                                                                                                                                        |
| **Cache `remoteEntry.js`**           | Người dùng thấy bản game cũ sau khi deploy                                           | `remoteEntry.js` có tên cố định nên không hash; các chunk thì có hash. Đảm bảo `remoteEntry.js` luôn revalidate (Cloudflare static assets mặc định kiểm tra lại, đừng thêm `Cache-Control: immutable` cho file này). Nếu cần chắc ăn: thêm query phiên bản vào `entry` trong manifest (`remoteEntry.js?v=<hash>`) |
| **Cache `manifest.json`**            | Game mới thêm vẫn không hiện                                                         | Manifest nên cache ngắn; dùng `fetch` thường như `games.ts:12`, lỗi thì reset để thử lại                                                                                                                                                                                                                          |
| **Unmount trong lúc render**         | Cảnh báo React về unmount root khác                                                  | `setTimeout` trong cleanup (`Play.tsx:44-49`)                                                                                                                                                                                                                                                                     |
| **Unmount trước khi mount xong**     | Game ma còn chạy sau khi rời trang                                                   | Cờ `cancelled` ở `Play.tsx`, cờ `dead` ở game Angular                                                                                                                                                                                                                                                             |
| **CSS đè lẫn nhau**                  | Style của shell bị game reset hoặc ngược lại                                         | Game chỉ import `tailwindcss/theme` và `tailwindcss/utilities`, không import preflight; style gốc `border-border` chỉ ở CSS của shell                                                                                                                                                                             |
| **Worker/Web API cross-origin**      | `new Worker(url)` bị chặn khi remote chạy trong shell                                | Cờ vua tạo Worker từ Blob cùng origin rồi `import` chunk của remote (xem CLAUDE.md)                                                                                                                                                                                                                               |
| **Port xung đột**                    | Manifest local trỏ sai game                                                          | Mỗi remote có cổng riêng + `strictPort: true`                                                                                                                                                                                                                                                                     |
| **Dev server tắt một remote**        | Chỉ game đó báo lỗi, shell vẫn chạy                                                  | Đây là hành vi mong muốn; lỗi hiện ở `status` của `Play.tsx`                                                                                                                                                                                                                                                      |

## 10. Checklist thêm một remote mới

1. Copy `apps/game-tictactoe`, đổi tên package.
2. Trong `vite.config.ts`: đổi `name` (identifier hợp lệ), cổng mới, giữ `exposes: { "./game": ... }`, giữ `shared` react/react-dom nếu là React.
3. `src/game.tsx` (hoặc `.ts`) default export `GameModule { mount, unmount }`; `unmount` phải dọn sạch (root, listener, timer, WebGL).
4. Thêm mục vào `manifest.local.json` và `manifest.json`: `remote` = `name` federation.
5. Thêm `apps/<app>/wrangler.jsonc` và `public/_headers` (CORS), deploy Worker trước, shell sau.
6. Chạy `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build`.

## 11. Tài liệu tham khảo

- Module Federation: https://module-federation.io
- Plugin Vite: https://module-federation.io/guide/basic/vite.html và repo `module-federation/vite`
- Runtime API (`registerRemotes`, `loadRemote`): https://module-federation.io/guide/basic/runtime.html
- Trong repo: `README.md` (mục "Thêm một game mới"), `CLAUDE.md` (mục Architecture), `docs/learn/microfrontend.html`.

> Số dòng trong tài liệu này khớp với nhánh `claude/project-thread-q6puoa` ngày 15/12/2026; khi các file nguồn đổi, hãy cập nhật lại các mốc dòng.
