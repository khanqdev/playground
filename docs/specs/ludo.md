# Cờ cá ngựa (Ludo) 3D bằng Angular + three.js

Status: approved Mockup: docs/design/ludo.html (prototype 3D chạy được: docs/design/ludo-3d.html)

## Problem and goal

- **Vì sao:** Kam đang học microfrontend. Cờ cá ngựa là game đầu tiên **không dùng React**, để chứng minh hợp đồng remote `{ mount(el, ctx), unmount(el) }` thật sự không phụ thuộc framework (xem `CLAUDE.md`, "Games may use any framework").
- **Cho ai:** 1 đến 4 người chơi, khách hoặc đã đăng nhập, desktop hoặc điện thoại.
- **Mục tiêu (bản 1):**
  - **Bàn cờ và quân là cảnh 3D bằng three.js** (Kam đổi yêu cầu ngày 14/12/2026 từ bản 2D): bàn gỗ nổi, quân tốt tiện, xúc xắc 3D, kéo để xoay, zoom, camera tự xoay về phía ghế đang chơi. Luật và quyết định luật không đổi.
  - Chơi cờ cá ngựa 2 đến 4 ghế; mỗi ghế là **Người** hoặc **Máy** (Dễ / Vừa). Nhiều ghế Người = nhiều người chơi chung một máy, thay phiên bấm.
  - Chạy được trong shell React 19 hiện tại mà **không cài Angular vào `apps/shell`** và không sửa shell.
  - Thắng được 1 điểm qua `score:submit` (`game_id = "ludo"`).
- **Ngoài phạm vi (để sau):** chơi online (xem "Tech decisions", phần "Online"), chat, Elo, âm thanh, đổi giao diện, hiệu ứng hạt/ăn mừng phức tạp, mô hình quân tải từ file (glTF), quân bị chặn khối, luật biến thể (xúc xắc đôi, "ngựa chồng"), chọn luật trong sảnh, xếp hạng 2-3-4 (ván kết thúc khi có người đầu tiên về đích).
- **Thay đổi ngoài game:** chỉ thêm `apps/game-ludo` và một dòng vào hai file manifest. Không sửa `apps/shell`, `packages/sdk`, `packages/ui`, `apps/chess-server`.

## Business flow

1. Shell mở `/games/ludo` → remote `ludo/game` được nạp → `mount(el, ctx)` → game dựng ứng dụng Angular trong `el`. Kiểm tra WebGL trước (tạo thử `WebGLRenderer`): không tạo được → màn **Không hỗ trợ** + nút Thoát (như Chess). Có → hiện "Đang tải 3D" cho tới khung hình đầu tiên.
2. Có ván dở hợp lệ trong `localStorage` → hỏi "Tiếp tục" / "Ván mới". Không có → vào **Sảnh**.
3. Sảnh: chọn số ghế (2/3/4), mỗi ghế Người/Máy và mức máy → **Bắt đầu**.
4. Vòng chơi của một ghế: đổ xúc xắc → nếu có quân đi được: người chọn quân (máy tự chọn) → quân đi, có thể đá quân → nếu đổ 6, đá quân hoặc đưa quân về đích thì được đổ thêm, nếu không thì sang ghế kế (theo chiều kim đồng hồ Đỏ → Xanh lá → Vàng → Xanh dương, bỏ qua ghế không dùng).
5. Không quân nào đi được → thông báo ngắn, tự qua lượt sau 1 giây.
6. Một ghế đưa đủ 4 quân về đích → ván kết thúc, màn kết quả.
7. Thắng: nếu ghế Đỏ (ghế đầu tiên, "bạn") thắng **và** có ít nhất một ghế Máy → emit `score:submit { gameId: "ludo", score: 1 }` đúng một lần cho ván đó. Khách không có tài khoản thấy "Đăng nhập để lưu điểm" (emit `auth:login`) như các game khác. Toàn ghế Người (chung máy) không cộng điểm, để không tự chơi một mình lấy điểm.
8. Thoát → `game:exit`. Unmount mọi lúc phải dọn sạch (xem "Tech decisions").
9. Guest: `ctx.user` và `ctx.supabase` là `null` vẫn chơi bình thường, chỉ không lưu điểm.

## Rules and logic

Luật không phụ thuộc 2D hay 3D. Đây là bộ luật phổ biến của Ludo/cờ cá ngựa; các điểm Kam cần quyết định đánh dấu **[Kam quyết]** ở mục "Câu hỏi mở".

- **Số ghế:** 2, 3 hoặc 4. 2 ghế: Đỏ và Vàng (đối diện). 3 ghế: Đỏ, Xanh lá, Vàng. 4 ghế: đủ 4 màu. Ghế Đỏ luôn là ghế đầu tiên và đi trước.
- **Quân:** mỗi ghế 4 quân đánh số 1-4, bắt đầu trong **chuồng** (4 chỗ ở góc bàn). Số trên quân để người mù màu phân biệt.
- **Bàn:** vòng ngoài 52 ô, mỗi màu có 1 ô xuất phát, 5 ô đường về đích riêng và 1 ô đích ở giữa. Hình học cụ thể xem `docs/design/ludo.html`.
- **Biểu diễn vị trí quân** (một con số `p` cho mỗi quân, để test dễ): `-1` = trong chuồng; `0..50` = ô thứ `p` trên vòng tính từ ô xuất phát của màu mình (ô vòng tuyệt đối = `(start + p) mod 52`, `start` Đỏ 1, Xanh lá 14, Vàng 27, Xanh dương 40); `51..55` = đường về đích; `56` = đã về đích. Cách này bỏ qua ô "trước ô xuất phát" đúng như bàn cờ thật (quân rẽ vào đường về đích).
- **Đổ xúc xắc:** kết quả quyết định bằng logic (`dice.ts`) **trước**, rồi hoạt ảnh 3D lăn 0,6 s dừng đúng mặt đó (không phải mô phỏng vật lý quyết định kết quả). Số nguyên 1..6 đều xác suất, lấy từ `crypto.getRandomValues` (loại bỏ thiên lệch khi chia lấy dư). Không có "gian lận" bằng chọn số.
- **Ra quân [Kam quyết]:** quân trong chuồng chỉ ra khi đổ **6**, đặt lên ô xuất phát (`p = 0`) và không di chuyển thêm. Không bắt buộc ra quân nếu có nước khác đi được.
- **Đi quân:** quân ngoài chuồng đi đúng `n` ô (`n` là số vừa đổ) theo chiều kim đồng hồ, rồi vào đường về đích. Phải đổ **vừa đủ** để vào ô đích (`p + n <= 56`); quá thì quân đó không đi được.
- **Quân có nước đi:** quân trong chuồng khi `n = 6` và ô xuất phát (`p = 0`) không có quân của mình; quân ngoài chuồng khi `p + n <= 56`. Không có quân nào đi được → qua lượt. Có nhiều quân đi được thì **bắt buộc đi một quân** (không được bỏ qua), nhưng người chơi tự chọn quân. Không có luật "bắt buộc đá quân".
- **Không có ô an toàn (Kam đổi ngày 14/12/2026, thay quyết định cũ):** ô xuất phát và ô sao không còn bảo vệ quân, bàn không vẽ sao ở 4 ô sao (chỉ giữ sao trắng đánh dấu 4 ô xuất phát). Đường về đích chỉ có quân của chủ nên không bị đá.
- **Đá quân [Kam quyết, đã đổi]:** quân **đi qua hoặc dừng** trên ô vòng có quân đối thủ thì **tất cả** quân đối thủ trên các ô đó bị đá về chuồng. Quân cùng màu đứng chung một ô không đá nhau và không tạo khối chặn.
- **Ra quân:** đổ 6 thì quân ra ô xuất phát (`p = 0`) và đá mọi quân đối thủ đang đứng ở đó. Nếu ô xuất phát đang có quân của mình thì **không được ra quân** (phải đi quân khác, hoặc qua lượt nếu không còn nước nào).
- **Đổ thêm lượt:** được đổ thêm khi (a) đổ 6, (b) vừa đá quân, (c) vừa đưa quân vào ô đích. Cộng dồn không giới hạn trừ luật 3 lần 6.
- **Ba lần 6 liên tiếp:** lần đổ 6 thứ ba của cùng một chuỗi lượt bị huỷ, không đi quân, mất lượt.
- **Kết thúc:** ghế đầu tiên có đủ 4 quân ở `p = 56` thắng, ván dừng ngay. Không xếp hạng các ghế còn lại.
- **Camera:** mặc định nghiêng khoảng 53° so với phương thẳng đứng, tự xoay 0,6 s về phía ghế Người đến lượt (ghế Máy thì giữ nguyên góc, để không chóng mặt); người chơi kéo xoay/zoom tự do (không chui xuống dưới bàn, không pan) và tự xoay tạm dừng nếu người chơi vừa chạm camera. Nút **Góc nhìn**: Mặc định / Từ trên xuống (thẳng đứng, dễ bấm) / Gần. Màn dọc: camera tự lùi để thấy đủ bàn.
- **Máy:** hàm thuần `chooseMove(state, level)` chọn trong các nước hợp lệ, không cần Worker (mỗi lượt vài chục phép so sánh, < 1 ms):
  - Dễ: chọn ngẫu nhiên giữa các nước đi được.
  - Vừa: chấm điểm theo thứ tự ưu tiên: đưa quân về đích > đá quân (kể cả khi đi qua) > ra quân > vào đường về đích > rời ô đang bị đe doạ (đối thủ đứng cách sau lưng 1-6 ô) > đi quân xa nhất; hoà thì chọn ngẫu nhiên.
  - Máy "nghĩ" giả lập 700 ms trước khi đổ và 500 ms trước khi đi để người chơi theo dõi được; giảm xuống 0 khi `prefers-reduced-motion`.
- **Ván dở:** lưu `GameState` vào `localStorage` sau mỗi thay đổi; xoá khi ván kết thúc.

## Screens and states

Designer đã vẽ ở `docs/design/ludo.html` (đánh số khớp mục dưới). Cảnh 3D là ảnh chụp từ prototype three.js chạy được `docs/design/ludo-3d.html` (ảnh trong `docs/design/ludo-3d/`); nguồn chuẩn của bàn, quân, xúc xắc, màu, ánh sáng và camera là file đó, frontend chép sang `scene.ts`:

1. **Sảnh / cài ván** (số ghế, Người/Máy, mức máy, Bắt đầu, Xem luật, Tiếp tục ván dở), bên cạnh là ảnh xem trước bàn 3D.
2. **Đang chơi desktop:** canvas 3D, danh sách ghế (lượt hiện tại, số quân về đích), xúc xắc, nhật ký 3 dòng (`aria-live`), nút Ván mới/Thoát.
3. **Đang chơi điện thoại 360 px** và **cảnh 3D (3b)**: ba góc nhìn, nút Góc nhìn; **3c**: đang tải 3D và không hỗ trợ WebGL.
4. **Trạng thái:** đang đổ, đổ 6, đá quân, không có nước đi, ba lần 6, cần đổ vừa đủ, có ván dở, thắng (khách và đã đăng nhập), thua, lỗi lưu ván.
5. **Bàn phím và truy cập.**

Chưa vẽ vì ít quan trọng và dựa trên mẫu của các game khác: hộp thoại "Xem luật" (bảng chữ tĩnh, `AlertDialog` hoặc panel; trong game Angular dùng phần tử `<dialog>` gốc).

## Data and contract

- **`GameContext`:** dùng `ctx.gameId`, `ctx.bus`, `ctx.user` (tên hiển thị ghế Đỏ), `ctx.supabase` chỉ để quyết định có hiện nút Đăng nhập. Game không gọi Supabase.
- **Event:** chỉ dùng `score:submit`, `game:exit`, `auth:login`. Không đổi `packages/sdk/src/events.ts`.
- **Supabase:** không đổi bảng/RLS; `scores.game_id = "ludo"`.
- **Manifest** (cả hai file): `{ "id": "ludo", "name": "Cờ cá ngựa", "description": "Cờ cá ngựa (Ludo) 2-4 người: chơi với máy hoặc chung máy.", "remote": "ludo", "entry": "http://localhost:5179/remoteEntry.js" }`; prod `https://playground-ludo.khanq-dev.workers.dev/remoteEntry.js`. `remote` phải bằng `name` federation.
- **localStorage** (mọi chỗ đọc bọc try/catch, dữ liệu sai coi như không có và xoá): `playground:ludo:game` (ván dở, có trường `version`), `playground:ludo:prefs` (cài đặt sảnh), `playground:ludo:scored:<gameInstanceId>` (cờ đã emit điểm, chống emit hai lần khi tải lại).
- **Cổng dev:** 5179 (kế tiếp sau 5178).

## Tech decisions

### Cách tích hợp Angular vào shell React (đã xác minh)

**Kết luận: dùng Vite + `@analogjs/vite-plugin-angular` + `@module-federation/vite` (đúng plugin federation mà repo đang dùng).** Giữ nguyên hợp đồng remote, không đổi shell.

Đã thử ở thư mục tạm (không nằm trong repo), ngày 14/12/2026:

- Một app Angular 22.3 zoneless tối thiểu (1 component dùng signal) trong `src/game.ts` export `default { mount(el, ctx), unmount(el) }`. `mount` gọi `createApplication()` (từ `@angular/platform-browser`) rồi `createComponent(Component, { environmentInjector, hostElement: el })` và `attachView`; `unmount` gọi `ApplicationRef.destroy()`.
- `vite build` với plugin `angular()` + `federation({ name, filename: "remoteEntry.js", exposes: { "./game": "./src/game.ts" } })`, **không khai báo `shared`** (Angular đóng gói luôn trong remote; không cần react).
- Kết quả build: `remoteEntry.js` + chunk game; chunk game ~99 KB (32,6 KB gzip) và chunk runtime Angular ~67 KB (19,8 KB gzip): khoảng **52 KB gzip** cho "hello world" Angular.
- Nạp thử bằng **cùng thư viện `@module-federation/runtime`** mà shell dùng (`registerRemotes` rồi `loadRemote("ludo/game")`) từ một trang host khác origin: `mount` chạy, bấm nút component Angular đổi số đếm (signal cập nhật, không cần zone.js), `unmount` dọn sạch DOM. Không có lỗi console.
- **Chưa thử trực tiếp với `apps/shell` thật** (container không cài sẵn pnpm workspace). Việc này là tiêu chí nghiệm thu AC 1 đầu tiên của frontend; rủi ro thấp vì đường nạp giống hệt.

Các điều kiện phát hiện khi thử, frontend phải theo:

1. **TypeScript:** Angular 22 yêu cầu `typescript >=6.0 <6.1`; repo root đang `~5.9.3` và TS 7 làm plugin lỗi ("Cannot read properties of undefined (reading 'Error')"). Khai báo `typescript@~6.0` trong `devDependencies` của **riêng `apps/game-ludo`**; pnpm cho mỗi package một bản riêng nên không ảnh hưởng game khác. `pnpm typecheck` của app này dùng `ngc -p tsconfig.json --noEmit` (kiểm cả template) thay vì `tsc -p .`.
2. **Mỗi app tự có dependency:** `@angular/core`, `common`, `compiler`, `platform-browser`, `rxjs`, `tslib` (dependencies) và `@angular/build`, `@angular/compiler-cli`, `@analogjs/vite-plugin-angular`, `@module-federation/vite`, `vite` (devDependencies) chỉ nằm trong `apps/game-ludo/package.json`. `apps/shell` và các game khác không đổi.
3. **Cần `index.html`** ở gốc app (Vite lib/remote build cần entry; các game hiện tại đã có file này), dùng làm trang chạy độc lập (`src/standalone.ts`) y như `game-tictactoe`.
4. **Zoneless, không zone.js:** tránh monkey-patch API trình duyệt dùng chung với shell React. Component dùng signal + `ChangeDetectionStrategy.OnPush`.
5. **`createApplication()` cho từng `mount`**, `destroy()` trong `unmount`: mỗi lần mở game là một ứng dụng Angular mới, không rò rỉ sang lần sau.
6. **CSS:** theo quy ước repo, import `tailwindcss/theme` và `tailwindcss/utilities` (không preflight) vào `src/styles.css`; dùng `ViewEncapsulation.None` hoặc class Tailwind trực tiếp trong template. Tailwind quét được `.html`/`.ts`; việc Tailwind v4 + plugin Angular chạy chung **chưa thử**, frontend xác nhận ở bước dựng khung.

Phương án đã cân nhắc và **loại**:

- `@angular-architects/native-federation` (1.x): dùng cơ chế federation khác (import map + runtime riêng, manifest `federation.manifest.json`), không tương thích với `@module-federation/runtime` của shell. Muốn dùng phải sửa shell để nạp hai loại remote. Chưa chạy thử vì đã loại vì lý do kiến trúc này.
- Angular CLI (`@angular/build:application`, esbuild) đóng gói thành ES module tự chứa: đóng gói được nhưng CLI luôn sinh `index.html` + hash chunk và không sinh `remoteEntry.js`; để shell nạp phải thêm loader `import()` riêng và sửa `games.ts`, tức đi ngược nguyên tắc "thêm game chỉ sửa manifest". Chưa chạy thử vì lý do này.
- Angular Elements (Web Component): lớp vỏ dư thừa vì hợp đồng đã là `mount/unmount`.

### Phần còn lại

- **Cấu trúc code `apps/game-ludo`** (`@playground/game-ludo`, federation `name: "ludo"`, cổng 5179, Worker static `playground-ludo` với `wrangler.jsonc` và `public/_headers` có CORS `*`, copy từ `game-tictactoe`):
  - `src/engine/` là TypeScript thuần, **không import Angular**: `board.ts` (bảng ô, quy đổi `p` ↔ tọa độ), `rules.ts` (`legalMoves`, `applyMove`, đá quân, đổ thêm, thắng), `bot.ts`, `dice.ts` (RNG tiêm được để test), `store.ts` (lưu/đọc ván). Đây là phần được test bằng vitest, không cần môi trường Angular.
  - `src/scene/` là TypeScript + three.js **không import Angular**: `scene.ts` (lớp `LudoScene`: dựng bàn, quân, xúc xắc, camera, raycast, `render()`, `dispose()`), `pieces.ts` (hình học con tốt tiện và màu, chép từ prototype), `tween.ts` (di chuyển quân, xúc xắc, camera). Angular chỉ tạo `LudoScene` trong `ngAfterViewInit` của `BoardComponent` và gọi `dispose()` khi huỷ; trạng thái ván truyền sang scene bằng một hàm `sync(state)`.
  - `src/app/`: component standalone (`LudoComponent`, `BoardComponent` giữ `<canvas>` và nút Góc nhìn, `LobbyComponent`, `SeatListComponent`, `ResultComponent`); trạng thái ván là một `signal<GameState>`. `src/game.ts` chỉ chứa `mount/unmount`.
  - `ctx` truyền cho component bằng một `InjectionToken` cấp qua `createApplication({ providers })`.
- **Không dùng `packages/ui` (shadcn là React).** Nút, thẻ, hộp thoại tự viết bằng Tailwind theo token trong `packages/ui/src/theme.css`; mockup dùng cùng bảng màu.
- **Lint/format:** ESLint hiện có cho `.ts` chạy được; **không** thêm `angular-eslint` (shortcut: template Angular chưa được lint, thêm khi cần). Dùng template trong file `.html` riêng để Prettier định dạng được.
- **Test:** vitest cho `src/engine/*` (bắt buộc, xem AC 3 đến 12). `pnpm test` ở root tự nhận thêm package vì có script `test`. Không viết test component Angular ở bản 1; qa kiểm bằng trình duyệt.
- **three.js trong cùng remote (đã đo kích thước):** `three@^0.187.0` (cùng bản với Đua xe và Chess) chỉ trong `apps/game-ludo`, **không** share qua federation (mỗi remote tự mang; chỉ tải khi mở game), import tên từng lớp (không `import * as`) và `OrbitControls`, `RoomEnvironment` từ `three/addons`. Không dùng Angular wrapper cho three (ngx-three...) và không dùng R3F: cảnh gần như tĩnh, viết tay ít code và không phụ thuộc phiên bản Angular.
  - Đã build thử trong thư mục tạm cùng cấu hình Vite + analog + federation, import đúng các lớp three mà prototype dùng (30 lớp + OrbitControls + RoomEnvironment): chunk game **~174 KB gzip** (gồm Angular ~33 KB và three ~140 KB) + chunk runtime Angular ~20 KB, tức khoảng **195 KB gzip** trước khi có code game. Cảnh báo: chưa nén brotli, chưa tính code game và CSS.
  - **Ngân sách:** tổng JS của remote <= 260 KB gzip (nặng hơn game React vì mang cả Angular lẫn three; chỉ tải khi mở game, nên chấp nhận). Vượt thì cắt `RoomEnvironment`/`MeshPhysicalMaterial` (đổi sang `MeshStandardMaterial` + `HemisphereLight`) trước khi cắt tính năng.
- **Hiệu năng:** vòng `requestAnimationFrame` chạy khi tab hiển thị (cần vì vòng nhấp nháy và tween), **tạm dừng khi `document.hidden`** và khi game unmount; không rAF thứ hai. `setPixelRatio(min(devicePixelRatio, 2))`, 1,5 trên điện thoại. Bóng đổ: một `DirectionalLight`, shadow map 2048 (1024 trên điện thoại). Bàn là các `Mesh` tĩnh (~100 ô, gộp được bằng `InstancedMesh` nếu draw call > 150), 16 quân (mỗi quân 3 mesh), 1 xúc xắc: mục tiêu <= 150 draw call, 60 fps trên điện thoại tầm trung, không long task > 50 ms khi đi quân hoặc khôi phục ván. Texture (số trên quân, mặt xúc xắc, sao, vân gỗ) tạo bằng `CanvasTexture` một lần, không tải file ảnh.
- **Dọn dẹp khi unmount (bắt buộc):** `LudoScene.dispose()` (gọi `dispose()` mọi `BufferGeometry`, `Material`, `Texture`, `PMREMGenerator` và environment map, `OrbitControls.dispose()`, `renderer.dispose()` rồi `renderer.forceContextLoss()`, gỡ canvas), huỷ rAF, `ApplicationRef.destroy()`, huỷ mọi `setTimeout` (máy nghĩ, tự qua lượt, thông báo, hoạt ảnh xúc xắc), gỡ listener (`pointer*`, `keydown`, `resize`/`ResizeObserver`, `visibilitychange`, `webglcontextlost`/`restored`), không emit event hay đổi state sau unmount. Mọi timer lưu một nơi và xoá bằng `DestroyRef.onDestroy`. Mất context WebGL giữa ván: hiện màn Không hỗ trợ, ván dở vẫn được lưu.
- **Accessibility (canvas 3D không có cây DOM):** ngoài cảnh 3D, có một thanh "Quân đi được" là các `<button>` thật (thứ tự quân 1-4, `aria-label` kiểu "Đỏ quân 2, ô 14, đi 4 ô"), luôn hiện khi đến lượt người chơi (ẩn bằng class `sr-only` trên desktop nhưng vẫn focus được, hiện thành hàng nút nhỏ phía dưới bàn trên điện thoại). Khi button được focus, scene làm nổi quân đó. Bấm trực tiếp vào quân hoặc ô đến trên canvas (raycast, bán kính chọn 24 px) là đường chính cho chuột và cảm ứng. Phần còn lại theo mục 5 của mockup. `prefers-reduced-motion`: tắt nhấp nháy, tween coi như tức thời, camera không tự xoay, xúc xắc hiện luôn kết quả.
- **Dependency mới và lý do:** Angular 22 + analog plugin + TypeScript 6.0 + `three` và `@types/three` ^0.187.0, tất cả chỉ trong `apps/game-ludo` (xem trên). Không đổi `federation shared`, không đổi `turbo.json`; nếu cần biến môi trường thì không có.
- **Online (để sau, ghi lại để Kam quyết định có làm không):** tái dùng `apps/chess-server` được theo đúng cách đã làm cho cờ tướng: **thêm file mới, không sửa file Chess**. Cụ thể: `ludo-room.ts` + `ludo-logic.ts` (Durable Object `LudoRoom`, 2-4 ghế, server đổ xúc xắc để chống gian lận), `index.ts` thêm route `/ludo/...`, `wrangler.jsonc` thêm binding `LUDO_ROOMS` + migration `v3`, thêm origin 5179. Code Chess (`room.ts`, `room-logic.ts`, hai file test) **không đổi**; rủi ro duy nhất giống cờ tướng là cùng Worker nên deploy chung. **Khác với cờ vua/cờ tướng ở chỗ không dùng lại được `ClientMessage`/`ServerMessage` của `chess-protocol`** (chúng gắn với 2 màu, nước đi UCI và đồng hồ), nên cần thêm `packages/ludo-protocol`, và `engine/` đã viết ở dạng TS thuần sẽ được server import lại (một nguồn luật). Chỉ tái dùng được các hằng/hàm mã phòng của `chess-protocol` (`ROOM_ID_ALPHABET`, `normalizeRoomId`...). Vì thế online là một spec riêng sau bản 1, không nhét vào PR này.

## Acceptance criteria

Tích hợp:

1. Chạy `pnpm dev` rồi mở `/games/ludo` trong shell thật: game Angular hiện ra và chơi được; không có lỗi console; `apps/shell/package.json` và lockfile của shell không thêm Angular.
2. Mở game rồi thoát rồi mở lại 5 lần: không còn timer, listener hay DOM thừa (kiểm bằng DevTools); `pnpm build`, `typecheck`, `test`, `lint`, `format:check` đều xanh.

Luật (mỗi mục có test vitest ở `src/engine`):

3. Ra quân: chỉ khi đổ 6; ra xong đặt ở `p = 0`, không đi thêm; đổ khác 6 mà mọi quân ở chuồng thì qua lượt.
4. Đi quân đúng `n` ô theo chiều kim đồng hồ, đúng ô vòng tuyệt đối của từng màu (test 4 màu, gồm khi vòng qua ô 51 → 0).
5. Quân đi vào đường về đích đúng ở `p = 51` và không đi tiếp qua vòng; quân không thể vượt ô đích; chỉ vào ô đích khi đổ vừa đủ.
6. Đá quân: đi qua hoặc dừng trên ô có quân đối thủ thì tất cả quân đối thủ trên các ô đó về chuồng và được đổ thêm; không có ô an toàn, ra quân đá quân đối thủ ở ô xuất phát; ô xuất phát có quân của mình thì không ra quân được.
7. Quân cùng màu cùng ô không đá nhau.
8. Đổ 6, đá quân, đưa quân về đích đều được đổ thêm; lần đổ 6 thứ ba liên tiếp mất lượt và quân không đi.
9. Không quân nào đi được thì tự qua lượt; có nhiều quân đi được thì không qua lượt được.
10. Ghế đầu tiên đủ 4 quân ở `p = 56` thì ván kết thúc và `winner` đúng; ván 2 và 3 ghế bỏ qua ghế không dùng.
11. Bot: mức Dễ luôn chọn nước hợp lệ; mức Vừa ưu tiên đúng thứ tự (có test trên 5 thế cố định); `chooseMove` chạy < 5 ms trên thế bất kỳ.
12. Xúc xắc: 6000 lần đổ với RNG thật cho mỗi mặt trong khoảng 12-21 %; không có giá trị ngoài 1..6.

Màn hình và hành vi:

13. Sảnh đúng mockup mục 1; mặc định 4 ghế, Đỏ = Người, còn lại Máy Vừa; 2 ghế dùng Đỏ và Vàng; 3 ghế dùng Đỏ, Xanh lá, Vàng.
14. Khi đến lượt người chơi, chỉ quân đi được có vòng nhấp nháy và ô đến; bấm quân hoặc ô đến đều đi; bấm quân không đi được không làm gì.
15. Máy tự đổ và tự đi với độ trễ 700/500 ms; bấm vào bàn trong lúc máy chạy không gây lỗi.
16. Tải lại trang giữa ván: hiện "Tiếp tục ván dở" và khôi phục đúng thế cờ, lượt, và số lần 6 liên tiếp; ván đã kết thúc không hiện hỏi lại.
17. Thắng: Đỏ thắng khi có ít nhất một ghế Máy thì emit đúng một `score:submit` (kể cả tải lại màn kết quả); toàn ghế Người hoặc Đỏ thua thì không emit.
18. Khách (không `ctx.user`) chơi được và thấy dòng "Đăng nhập để lưu điểm"; bấm nút emit `auth:login`.
19. Điện thoại 360 px: canvas không tràn ngang, thấy đủ cả bàn; chọn quân bằng chạm trong bán kính 24 px và bằng ô đến; nút Góc nhìn "Từ trên" hoạt động; ba quân Đỏ chồng nhau vẫn chọn được bằng ô đến.
20. Bàn phím: đổ xúc xắc và chọn quân hoàn toàn bằng Tab/Enter/Space qua thanh "Quân đi được"; focus nút làm nổi đúng quân trên cảnh; `aria-live` đọc nhật ký; có `prefers-reduced-motion` thì không nhấp nháy, không camera tự xoay, không trễ giả.
21. Hiệu năng: không long task > 50 ms khi đi quân hoặc khôi phục ván (Performance panel); 60 fps khi quân trượt và camera xoay trên điện thoại tầm trung (hoặc CPU 4x chậm trong DevTools >= 30 fps); <= 150 draw call (`renderer.info`); tổng JS remote <= 260 KB gzip.
22. WebGL: tắt WebGL (hoặc ép `getContext` lỗi) hiện màn Không hỗ trợ và nút Thoát, không có lỗi chưa bắt; mất context giữa ván hiện cùng màn và ván dở vẫn tiếp tục được khi mở lại.
23. Mở game rồi thoát 20 lần: không có cảnh báo "Too many active WebGL contexts", `renderer.info.memory` (geometries, textures) về 0 sau `dispose()`, heap không tăng dần, không còn rAF chạy khi tab ẩn hoặc sau unmount.
24. Xúc xắc 3D luôn dừng đúng mặt bằng kết quả logic (test: mọi giá trị 1..6 ánh xạ đúng góc quay cuối), kể cả khi tab ẩn giữa lúc lăn.

## Câu hỏi mở / quyết định chờ Kam xác nhận

Mục 1-3 Kam đã chọn đúng đề xuất (14/12/2026, thẻ quyết định). Mục 4-6 giữ mặc định của tech lead; Kam xác nhận "ổn" ngày 14/12/2026 nên spec đã approved.

1. **Phạm vi bản 1 (Kam đã chọn).** Đề xuất: chơi với máy + chung một máy, **chưa làm online**. Lý do: online là một spec riêng (server mới 2-4 ghế, giao thức mới), mà mục tiêu chính của game này là chứng minh Angular chạy được trong shell. Phương án khác: làm online ngay trong bản 1 (tăng nhiều công việc và rủi ro lên Worker chung).
2. **Ra quân bằng mấy (Kam đã chọn).** Đề xuất: **chỉ 6**. Phương án khác: 1 hoặc 6 (nhanh hơn, hợp luật một số vùng).
3. **Đá quân (Kam đã chọn).** Đề xuất: đá hết quân đối thủ trên ô, không có khối chặn. (Cập nhật 14/12/2026: Kam bỏ ô an toàn, đá cả khi đi qua; xem mục Rules.) Phương án khác: có khối chặn khi 2 quân cùng màu đứng chung.
4. **Về đích.** Đề xuất: phải đổ vừa đủ; ván kết thúc ngay khi có người đầu tiên đưa đủ 4 quân về đích. Phương án khác: xếp hạng đến hết (phức tạp thêm màn hình).
5. **Điểm.** Đề xuất: Đỏ thắng và có ít nhất một ghế Máy thì +1 điểm (giống Chess); toàn ghế Người thì không có điểm.
6. **Mức máy.** Đề xuất: 2 mức Dễ / Vừa (không có Khó).
