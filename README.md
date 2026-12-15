# Playground

Ứng dụng học microfrontend: một **shell** (React) chứa nhiều game độc lập, dùng chung một tài khoản.
Mỗi game là một remote **Module Federation**, build và deploy riêng, shell nạp game lúc chạy dựa vào `manifest.json`.

```
apps/
  shell/            # App chính: layout, danh sách game, đăng nhập (React + React Router)
  game-tictactoe/   # Game mẫu, expose "./game" với mount/unmount
  game-snake/       # Rắn săn mồi (Canvas 2D, cổng 5175)
  game-racing/      # Đua xe vượt làn (3D bằng three.js, cổng 5176)
  game-chess/       # Chess: cờ vua 3D, online 2 người hoặc chơi với máy (three.js, cổng 5177)
  game-chinese-chess/ # Cờ tướng 2D (SVG), online 2 người hoặc chơi với máy (cổng 5178)
  game-ludo/        # Cờ cá ngựa 3D bằng Angular + three.js, chơi chung máy hoặc với máy (cổng 5179)
  game-pikachu/     # Pikachu cổ điển (Pikachu cổ điển) bằng React + CSS grid, chơi một người không cần server (cổng 5180)
  chess-server/     # Backend của Chess và Cờ tướng: Cloudflare Worker + Durable Object, WebSocket (cổng 8787)
packages/
  chess-protocol/   # Kiểu tin nhắn WebSocket dùng chung giữa các game cờ và chess-server
  xiangqi/          # Luật cờ tướng thuần TS (dùng chung cho UI, máy và server)
  sdk/              # Type GameContext/GameModule, event bus, tạo client Supabase
  ui/               # Token Tailwind + component shadcn/ui dùng chung
supabase/schema.sql # Bảng scores có Row Level Security
```

Công nghệ: TypeScript, shadcn/ui, pnpm workspaces + Turborepo, Vite + `@module-federation/vite`, React, Tailwind CSS v4, Supabase, Vitest, GitHub Actions, Cloudflare Workers (static assets).

## Chạy ở máy

Cần Node 22+ và pnpm (`corepack enable`).

```bash
pnpm install
cp .env.example .env   # tuỳ chọn, xem phần Supabase
pnpm dev
```

- Shell: http://localhost:5173
- Tic-tac-toe chạy riêng: http://localhost:5174
- Rắn săn mồi chạy riêng: http://localhost:5175
- Đua xe vượt làn chạy riêng: http://localhost:5176
- Cờ tướng chạy riêng: http://localhost:5178 (online dùng route `/xiangqi/...` của cùng server cờ; chơi với máy cũng không cần server).
- Cờ cá ngựa chạy riêng: http://localhost:5179 (Angular 22 không dùng zone.js, đóng gói cả Angular và three trong remote, không cần server).
- Pikachu cổ điển chạy riêng: http://localhost:5180 (không cần server).
- Chess chạy riêng: http://localhost:5177, server cờ (Worker, `wrangler dev`): http://localhost:8787. Chế độ chơi với máy (3 mức, engine alpha-beta trong Web Worker, ván dở lưu ở `localStorage`) không cần server cờ.

Ở chế độ dev, shell đọc `apps/shell/public/manifest.local.json` (trỏ tới `localhost:5174` đến `localhost:5180`).
Không có `.env` thì vẫn chơi được ở chế độ khách, chỉ là không đăng nhập và không lưu điểm.

Các lệnh khác: `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format` (Prettier).

## Cấu hình Supabase (miễn phí)

1. Tạo project ở https://supabase.com.
2. Mở **SQL Editor**, chạy nội dung `supabase/schema.sql`.
3. Vào **Project Settings > API**, chép `Project URL` và `anon public key` vào `.env`.
4. (Tuỳ chọn) Tắt **Confirm email** trong **Authentication > Sign In / Providers** để tạo tài khoản là đăng nhập được ngay.

Anon key là key công khai, dữ liệu được bảo vệ bằng RLS: mỗi người chỉ đọc và ghi được điểm của chính mình.

## Cách các phần nói chuyện với nhau

- Shell đăng nhập, rồi gọi `game.mount(el, ctx)`. `ctx` (type `GameContext` trong `packages/sdk`) gồm `user`, `supabase` (client đã có session) và `bus`.
- Game báo về shell qua event bus: `score:submit` (shell lưu điểm vào bảng `scores`) `game:exit` (shell quay về trang chủ) và `auth:login` (khách muốn đăng nhập, shell sang `/login?next=/games/<id>` rồi quay lại game). Thêm sự kiện mới trong `packages/sdk/src/events.ts`.
- Game không import lẫn nhau và không tự xử lý đăng nhập.
- `react` và `react-dom` được share dạng singleton, nên game React không tải React lần hai.

## Thêm một game mới

1. Copy `apps/game-tictactoe` thành `apps/game-<ten>`, đổi `name` trong `package.json`.
2. Trong `vite.config.ts` của game: đổi `name` của federation (ví dụ `"snake"`) và chọn một cổng mới (ví dụ `5175`).
3. Viết game trong `src/`. File `src/game.tsx` phải `export default` một object `{ mount(el, ctx), unmount(el) }`.
   Game không dùng React (Phaser, PixiJS, JS thuần...) cũng được, miễn là có hai hàm này.
4. Thêm một mục vào `apps/shell/public/manifest.local.json` (dev) và `manifest.json` (production):

   ```json
   {
     "id": "snake",
     "name": "Rắn săn mồi",
     "description": "...",
     "remote": "snake",
     "entry": "http://localhost:5175/remoteEntry.js"
   }
   ```

   `remote` phải trùng với `name` trong cấu hình federation của game.

5. `pnpm install` rồi `pnpm dev`. Shell không cần sửa code.

Lưu ý CSS: game import `tailwindcss/theme` và `tailwindcss/utilities` (không có preflight) để không reset CSS của shell.

## Deploy lên Cloudflare Workers (miễn phí)

Mỗi app là một Worker riêng chỉ phục vụ file tĩnh (Workers static assets), cấu hình trong `apps/<app>/wrangler.jsonc`. Tạo bằng **Workers & Pages > Create application > From Git repository > Continue with GitHub**, chọn repo này, rồi điền:

| Project name (= `name` trong wrangler.jsonc) | Build command                                                  | Deploy command                                                  |
| -------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------- |
| `hunting-snake`                              | `pnpm turbo run build --filter=@playground/game-snake`         | `npx wrangler deploy -c apps/game-snake/wrangler.jsonc`         |
| `playground-racing`                          | `pnpm turbo run build --filter=@playground/game-racing`        | `npx wrangler deploy -c apps/game-racing/wrangler.jsonc`        |
| `playground-chess`                           | `pnpm turbo run build --filter=@playground/game-chess`         | `npx wrangler deploy -c apps/game-chess/wrangler.jsonc`         |
| `playground-chinese-chess`                   | `pnpm turbo run build --filter=@playground/game-chinese-chess` | `npx wrangler deploy -c apps/game-chinese-chess/wrangler.jsonc` |
| `playground-ludo`                            | `pnpm turbo run build --filter=@playground/game-ludo`          | `npx wrangler deploy -c apps/game-ludo/wrangler.jsonc`          |
| `playground-pikachu`                         | `pnpm turbo run build --filter=@playground/game-pikachu`       | `npx wrangler deploy -c apps/game-pikachu/wrangler.jsonc`       |
| `playground-chess-server`                    | (để trống, wrangler tự đóng gói)                               | `npx wrangler deploy -c apps/chess-server/wrangler.jsonc`       |
| `playground-tictactoe`                       | `pnpm turbo run build --filter=@playground/game-tictactoe`     | `npx wrangler deploy -c apps/game-tictactoe/wrangler.jsonc`     |
| `playground-shell`                           | `pnpm turbo run build --filter=@playground/shell`              | `npx wrangler deploy -c apps/shell/wrangler.jsonc`              |

- `playground-chess-server` là Worker có code thật (Durable Object, SQLite) chứ không chỉ file tĩnh. Deploy lần đầu tạo luôn class `ChessRoom` qua migration `v1` trong `wrangler.jsonc`; lần deploy có Cờ tướng thêm migration `v2` tạo class `XiangqiRoom` (route `/xiangqi/rooms...`, binding `XIANGQI_ROOMS`). Hai game cờ dùng chung Worker này nên deploy chung, nhưng code phòng của Chess (`room.ts`, `room-logic.ts`) không bị sửa. Biến `ALLOWED_ORIGINS` trong `wrangler.jsonc` là các origin của shell được gọi API và mở WebSocket; đổi subdomain shell thì sửa ở đó.
- Game Chess và Cờ tướng đọc địa chỉ server từ `VITE_CHESS_SERVER_URL` lúc build (mặc định dev `http://localhost:8787`, prod `https://playground-chess-server.khanq-dev.workers.dev`). Chạy server ở máy: `pnpm --filter @playground/chess-server dev` (đã nằm trong `pnpm dev`).
- Để **Root directory** trống (gốc repo) để pnpm cài cả workspace. Thêm build variable `NODE_VERSION=22`.
- Worker shell cần thêm build variables `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (Vite nhúng lúc build, nên đặt ở **Build variables**, không phải runtime).
- Tên project trên dashboard phải trùng `name` trong `wrangler.jsonc`.
- Dùng **Build watch paths** (ví dụ `apps/game-tictactoe/*`, `packages/*`) để chỉ build lại app có thay đổi.
- URL có dạng `https://<name>.<subdomain>.workers.dev`. `apps/shell/public/manifest.json` trỏ tới `https://hunting-snake.khanq-dev.workers.dev/remoteEntry.js`, `https://playground-racing.khanq-dev.workers.dev/remoteEntry.js` và `https://playground-tictactoe.khanq-dev.workers.dev/remoteEntry.js`; đổi subdomain thì sửa `entry` cho khớp.
  Muốn thêm game mà không deploy lại shell thì đặt manifest ở nơi khác và trỏ `VITE_MANIFEST_URL` tới đó.
- Game rắn deploy ở Worker `hunting-snake`; tên Worker chỉ quyết định URL, code/manifest/`game_id` vẫn là `snake`.
- File `apps/game-tictactoe/public/_headers` (mỗi game có một file tương tự) bật CORS để shell (khác domain) tải được `remoteEntry.js`.
- Shell dùng `not_found_handling: "single-page-application"` để tải lại `/login`, `/games/snake` không bị 404.
- Kiểm tra ở máy: `pnpm build` rồi `pnpm exec wrangler deploy --dry-run -c apps/shell/wrangler.jsonc`.
- Trong Supabase, thêm URL của shell (`https://playground-shell.khanq-dev.workers.dev`) vào **Authentication > URL Configuration**.

## CI

`.github/workflows/ci.yml` chạy `lint`, `format:check`, `typecheck`, `test`, `build`. Trên pull request chỉ chạy cho phần bị ảnh hưởng (`turbo --affected`).

## Thêm component shadcn/ui

```bash
cd packages/ui
pnpm dlx shadcn@latest add dialog
```

Dùng trong app hoặc game: `import { Dialog } from "@playground/ui/components/dialog"`.

## Agents

Các agent theo vai trò nằm trong `.claude/agents/`: `tech-lead` (spec ở `docs/specs/`), `designer` (mockup HTML ở `docs/design/`), `frontend` (code), `qa` (báo cáo ở `docs/qa/`). Xem thêm `CLAUDE.md`.
