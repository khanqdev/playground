# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A microfrontend learning project: a React **shell** hosts independently built and deployed games, loaded at runtime via Module Federation. README, code comments, UI strings and commit messages are written in **Vietnamese** — keep that convention. Always reply to Kam, and write README and PR descriptions, in Vietnamese; code and identifiers stay in English.

## Commands

pnpm workspaces + Turborepo (Node 22+, `corepack enable`). Run from the repo root:

```bash
pnpm install
pnpm dev          # shell on :5173, tictactoe :5174, snake :5175, racing :5176, chess :5177, chinese-chess :5178, ludo :5179, pikachu :5180, chess-server (wrangler dev) :8787 (strictPort)
pnpm build
pnpm typecheck    # tsc -p . in every package
pnpm test         # vitest run (only packages/sdk, apps/game-tictactoe, apps/game-snake, apps/game-racing, apps/game-chess, apps/game-chinese-chess, apps/game-ludo, apps/game-pikachu, packages/ludo-engine, packages/xiangqi and apps/chess-server have tests)
pnpm lint         # ESLint (flat config: eslint.config.mjs)
pnpm format       # Prettier write; `pnpm format:check` to verify
```

Scope to one package with turbo or pnpm filters:

```bash
pnpm turbo run build --filter=@playground/shell
pnpm --filter @playground/game-tictactoe dev          # game standalone (src/standalone.tsx), no shell
pnpm --filter @playground/sdk exec vitest run src/events.test.ts   # single test file
pnpm --filter @playground/sdk exec vitest run -t "name"            # single test by name
```

CI (`.github/workflows/ci.yml`) runs `lint`, `format:check`, then `turbo run typecheck test build` (with `--affected` on PRs). Line endings are LF (`.gitattributes`).

## Architecture

- `apps/shell` — host. Has **no static remotes**: `src/lib/games.ts` fetches a manifest at runtime (`VITE_MANIFEST_URL`, else `/manifest.local.json` in dev, `/manifest.json` in prod) and calls `registerRemotes()` from `@module-federation/runtime`, then `loadRemote("<remote>/game")`. Adding a game means editing the manifest, not shell code.
- `apps/game-*` — each is a federation remote exposing `./game` (`src/game.tsx`), whose default export is a `GameModule` `{ mount(el, ctx), unmount(el) }`. Games may use any framework (not necessarily React) as long as they implement this contract. Games never import each other and never handle auth.
- `apps/chess-server` + `packages/chess-protocol` — the only backend: Cloudflare Worker + Durable Object (one per room, WebSocket Hibernation) for the Chess game; `room-logic.ts` is pure and tested, `chess-protocol` holds the shared message types (raw TS). The `game-chess` remote talks to it directly over WebSocket (`VITE_CHESS_SERVER_URL`), not through the shell bus. `chess-server` also serves Xiangqi (Cờ tướng) under `/xiangqi/rooms...` with a second Durable Object `XiangqiRoom` (`xiangqi-room.ts`, `xiangqi-logic.ts`, which reuse the rule-independent parts of `room-logic.ts` and use `packages/xiangqi` for rules); the Chess room code is untouched. It also serves Cờ cá ngựa online under `/ludo/rooms...` with a third Durable Object `LudoRoom` (`ludo-room.ts` + pure `ludo-logic.ts`: seats by join order, 30 s turn clock, 60 s disconnect grace then a server-side bot takes over, rules from `packages/ludo-engine`, messages in `packages/ludo-protocol`; Worker needs binding `LUDO_ROOMS` + migration v3). `apps/game-chinese-chess` is a 2D SVG game (pieces from Kam's icons in `assets/icons`, inlined in `src/pieceIcons.ts`) that follows the same structure as `game-chess`, with its own engine in `src/ai/`. The Chess vs-computer mode (`apps/game-chess/src/ai/`) needs no backend: an alpha-beta engine on chess.js runs in a Web Worker, created from a same-origin Blob that `import`s the remote's worker chunk (a cross-origin `new Worker(url)` is blocked when the remote runs inside the shell).
- `apps/game-ludo` — the only non-React game (Angular 22 zoneless + three.js): `vite` + `@analogjs/vite-plugin-angular` + `@module-federation/vite`, no `shared` (Angular and three are bundled in the remote), its own `typescript ~6.0` and `typecheck` via `ngc`. `src/engine/store.ts` (localStorage; the pure rules, bot and dice live in `packages/ludo-engine`, tested, also reused by the planned online server with `packages/ludo-protocol`), `src/scene` (three.js, no Angular), `src/app` (Angular components). `mount` creates a fresh `createApplication()` per mount and `unmount` destroys it. Online play (`src/online/client.ts`, `online-menu`/`online-room` components, online branch in `LudoComponent`) talks to `chess-server` `/ludo/...` over WebSocket (`VITE_CHESS_SERVER_URL`); the server rolls the dice and the client only animates the `events` it receives.
- `apps/game-pikachu` — Pikachu cổ điển (Pikachu/Onet cổ điển), a plain React remote with no backend: `src/engine/path.ts` (`findPath` BFS ≤2 turns through the outer border, `hasMove`, `findHint`) and `src/engine/board.ts` (solvable board, shuffle, timing) are pure and tested; the 36 animal PNGs (40x50) live in `src/assets` and are indexed by `src/animals.ts`; the board is CSS grid of `button`s plus an SVG overlay for the link line, rotated to portrait below 640 px. Reads the player's own past scores from `scores` (RLS) only to compute the rank.
- `packages/sdk` — the shared contract: `GameContext`, `GameModule`, `GameManifestEntry` types, the typed event bus (`events.ts`), and Supabase client creation. Exported as raw TS source (`exports: ./src/index.ts`), no build step. Federation `dts` is disabled everywhere because types come from here.
- `packages/ui` — shared Tailwind v4 theme tokens (`theme.css`, shadcn/ui variables + `brand-*`) and shadcn/ui components (new-york), also raw TS. Import `@playground/ui/components/<name>`; add new ones with `pnpm dlx shadcn@latest add <name>` run inside `packages/ui` (`components.json` lives there). Base styles (`border-border`) are only in the shell's CSS so games don't override it.

Shell ↔ game flow (`apps/shell/src/pages/Play.tsx`): shell creates a fresh container div and event bus per mount, calls `mount(el, { gameId, user, supabase, bus })`. Games talk back only through the bus: `score:submit` (shell inserts into Supabase `scores` table) and `game:exit` (navigate home). New events are added to `GameEvents` in `packages/sdk/src/events.ts`. Unmount is deferred with `setTimeout` because React forbids unmounting another root during render.

Key constraints when touching federation config:

- `react` / `react-dom` are shared as singletons in both host and remotes — keep these in sync when adding a remote.
- The manifest `remote` field must equal the federation `name` in the game's `vite.config.ts`.
- Remote `base` is an absolute `http://localhost:<port>/` in dev and `./` in build, because assets are loaded from the shell's origin. Each remote needs its own port and `cors: true`; production CORS comes from `public/_headers` (served by Cloudflare Workers static assets).
- Game CSS imports `tailwindcss/theme` and `tailwindcss/utilities` only (no preflight) so it doesn't reset the shell's styles.

## Environment / Supabase

`.env` lives at the repo root (shell uses `envDir: "../.."`); variables are listed in `turbo.json` `globalEnv`. Without `.env` the app runs in guest mode (`supabase`/`user` are `null`, scores not saved) — code must handle both. Data is protected by RLS defined in `supabase/schema.sql` (users read/write only their own scores).

## Adding a game

Follow the README's "Thêm một game mới" section: copy `apps/game-tictactoe`, rename package and federation `name`, pick a new port, add entries to both `apps/shell/public/manifest.local.json` and `manifest.json`. Each app deploys as a separate Cloudflare Worker with static assets: add an `apps/<app>/wrangler.jsonc` whose `name` is the Worker name (see README).

## Agent workflow

Role agents live in `.claude/agents/` and hand off through files:

1. `tech-lead` writes `docs/specs/<feature>.md` and agrees it with Kam (`Status: approved`).
2. `designer` draws `docs/design/<feature>.html`; Kam reviews it.
3. `frontend` implements from the approved spec + mockup and passes lint, format, typecheck, test, build.
4. `qa` tests end to end and writes `docs/qa/<feature>.md`.
