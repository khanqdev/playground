# Rắn săn mồi (Snake)

Status: approved Mockup: docs/design/snake.html

## Problem and goal

- **Vì sao:** game thật đầu tiên của playground, dùng để chứng minh một remote mới (`apps/game-snake`) cắm vào shell chỉ bằng manifest. Game có vòng lặp thời gian thực, khác Tic-tac-toe (chỉ theo lượt), nên kiểm tra được cả hiệu năng và dọn dẹp khi unmount.
- **Cho ai:** người chơi trên desktop (bàn phím) và điện thoại (vuốt hoặc nút mũi tên trên màn hình), cả khách lẫn người đã đăng nhập.
- **Mục tiêu:** rắn cổ điển trên lưới, có tạm dừng, thua, chơi lại; điểm gửi về shell qua `ctx.bus` (`score:submit`); nút thoát gửi `game:exit`; khách có nút "Đăng nhập" nhờ shell mở trang đăng nhập (`auth:login`) rồi quay lại game.
- **Ngoài phạm vi (để giai đoạn sau, Kam đã đồng ý):** bảng xếp hạng, âm thanh, dark mode riêng cho game. Cũng ngoài phạm vi: chế độ tường xuyên (wrap), chọn độ khó, chướng ngại vật, nhiều người chơi, đọc điểm từ Supabase, đổi schema/RLS, giữ lại điểm của ván khách sau khi đăng nhập.
- **Thay đổi ngoài game (nhỏ, có lý do ở Tech decisions):** thêm event `auth:login` vào `packages/sdk/src/events.ts`; shell xử lý event đó trong `Play.tsx` và `Login.tsx` hỗ trợ tham số `next`.

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/snake] --> B{Tải remote OK?}
  B -- không --> E[Shell hiện lỗi trong Play.tsx]
  B -- có --> R[Màn Sẵn sàng: rắn đứng yên, hướng dẫn, nút Bắt đầu]
  R -- khách có Supabase --> RL[thêm nút Đăng nhập cạnh/dưới Bắt đầu]
  R -- phím mũi tên / Space / Enter / vuốt / nút Bắt đầu --> P[Đang chơi]
  P -- Space / P / Esc / icon Tạm dừng / tab ẩn / mất focus --> Z[Tạm dừng]
  Z -- Space / P / Esc / icon hoặc nút Tiếp tục --> P
  P -- đâm tường hoặc thân --> O[Thua]
  P -- rắn lấp kín lưới --> W[Thắng]
  O & W --> S{score > 0?}
  S -- có --> X[emit score:submit một lần]
  S -- không --> N[không gửi]
  X --> G{ctx.user và ctx.supabase?}
  G -- có --> G1[Shell lưu vào bảng scores, hiện 'Đã lưu N điểm.' hoặc lỗi]
  G -- không, khách --> G2[Shell hiện 'Chơi khách: điểm không được lưu.']
  O & W -- Chơi lại / Enter / Space --> P
  RL & O & W -- nút Đăng nhập, chỉ khách --> L[emit auth:login, shell sang /login?next=/games/snake]
  L -- đăng nhập thành công --> A
  L -- huỷ / rời trang --> H[game đã unmount, điểm ván khách không lưu]
  R & P & Z -- icon Thoát góc trên phải --> Q[emit game:exit, shell về trang chủ, game unmount]
  O & W -- nút Thoát dưới cùng --> Q
```

1. Shell tải remote `snake` theo manifest và gọi `mount(el, ctx)`. Lỗi tải/không có trong manifest do shell xử lý (đã có trong `Play.tsx`), game không làm gì.
2. Game hiện màn **Sẵn sàng**. Người chơi bắt đầu bằng phím mũi tên (đồng thời đặt hướng đầu tiên, trừ hướng trái vì rắn đang hướng phải), Space, Enter, vuốt, hoặc nút "Bắt đầu".
3. **Đang chơi**: mỗi tick rắn đi một ô. Ăn mồi thì dài thêm, +1 điểm.
4. **Tạm dừng** thủ công hoặc tự động khi tab bị ẩn (`visibilitychange`) hoặc cửa sổ mất focus (`blur`). Không tự tiếp tục; người chơi phải bấm tiếp tục.
5. **Thua** khi đầu rắn ra ngoài lưới (đâm tường) hoặc đâm vào thân. **Thắng** khi rắn chiếm hết lưới (hiếm, nhưng phải xử lý để không lặp vô hạn khi tìm ô trống cho mồi).
6. Khi kết thúc, nếu `score > 0` game emit `score:submit` đúng một lần cho ván đó; điểm 0 không gửi. Kỷ lục cá nhân lưu ở `localStorage` (cả khách và người đăng nhập).
7. **Khách** (`ctx.user === null`): chơi đầy đủ như thường. Game vẫn emit `score:submit` (shell quyết định không lưu và hiện thông báo).
   - Nếu `ctx.supabase !== null` (có cấu hình, chỉ chưa đăng nhập): game hiện nút **"Đăng nhập"** chỉ ở màn Sẵn sàng và màn Thua/Thắng, không hiện khi Đang chơi/Tạm dừng.
   - Nếu `ctx.supabase === null` (không có `.env`): không hiện nút Đăng nhập (trang đăng nhập không dùng được); banner vàng của shell đã giải thích.
   - Người đã đăng nhập không bao giờ thấy nút này.
8. **Đăng nhập từ game:** bấm "Đăng nhập" thì game emit `auth:login` `{ gameId }`. Shell điều hướng sang `/login?next=/games/snake`. Đăng nhập thành công thì shell quay về `next`; `Play.tsx` mount lại game với `ctx.user` mới, game bắt đầu lại ở màn Sẵn sàng (không còn nút Đăng nhập). Điểm của ván khách vừa chơi **không** được lưu lên Supabase (chấp nhận ở v1); kỷ lục trong `localStorage` vẫn còn.
9. **Thoát**: icon Thoát ở góc trên phải (Sẵn sàng/Đang chơi/Tạm dừng) hoặc nút "Thoát" dưới cùng ở màn Thua/Thắng: emit `game:exit`; shell điều hướng về `/` và gọi `unmount`.

## Rules and logic

**Lưới và khởi tạo**

- Lưới 20 x 20 ô, có tường: đầu rắn ra ngoài lưới là thua, không xuyên tường.
- Rắn dài 3 ô, đầu ở ô (10, 10), thân nằm ngang về bên trái, hướng phải.
- Một mồi duy nhất, đặt ngẫu nhiên vào một ô trống (đều xác suất trên các ô không có rắn).

**Tick và tốc độ**

- Tick ban đầu 150 ms. Cứ mỗi 5 mồi ăn được, tick giảm 10 ms, tối thiểu 70 ms.
- Vòng lặp dùng `requestAnimationFrame` với bộ cộng dồn thời gian (fixed timestep): logic chạy theo tick, vẽ lại chỉ khi state đổi. Nếu một frame bị trễ quá dài (ví dụ > 1 s sau khi tab quay lại), không chạy bù nhiều tick (giới hạn tối đa 1 tick mỗi frame).

**Điều khiển**

- Bàn phím: mũi tên và WASD đổi hướng; Space / P / Esc tạm dừng hoặc tiếp tục; Enter hoặc Space ở màn Sẵn sàng/Thua/Thắng để bắt đầu/chơi lại (không kích hoạt Đăng nhập hay Thoát; hai nút này chỉ chạy khi bấm/Tab tới rồi Enter).
- Không được quay đầu 180 độ (bỏ qua input ngược với hướng hiện tại).
- Hàng đợi input tối đa 2 hướng, mỗi tick lấy 1, để rẽ nhanh hai lần liên tiếp (ví dụ lên rồi trái trong cùng một tick) không bị mất hoặc tự cắn. Input trùng hướng cuối trong hàng đợi bị bỏ qua.
- Vuốt trên vùng canvas: hướng theo trục có độ dịch lớn hơn, ngưỡng tối thiểu 24 px. Canvas đặt `touch-action: none` để vuốt không cuộn trang.
- Nút mũi tên trên màn hình (D-pad) hiện khi `(pointer: coarse)`; mỗi nút là `button` có `aria-label` ("Lên", "Xuống", "Trái", "Phải").
- Phím chỉ bị `preventDefault` (chặn cuộn trang) khi game xử lý phím đó; listener gắn ở `window` khi mount và gỡ khi unmount. Khi focus đang ở một `button` (ví dụ Đăng nhập/Thoát), Enter/Space để cho nút đó xử lý, game không bắt.

**Di chuyển và va chạm (mỗi tick)**

1. Lấy hướng kế tiếp từ hàng đợi (nếu có).
2. Tính ô đầu mới. Ngoài lưới thì thua.
3. Nếu ô mới là mồi: rắn dài thêm (không bỏ đuôi), +1 điểm, đặt mồi mới. Nếu không còn ô trống thì thắng.
4. Nếu không ăn: bỏ ô đuôi trước, rồi kiểm tra va chạm thân. Đi vào ô mà đuôi vừa rời đi là hợp lệ.
5. Đầu mới trùng thân thì thua.

**Điểm**

- +1 mỗi mồi. Điểm là số nguyên >= 0 (khớp `check (score >= 0)` của bảng `scores`). Điểm 0 không gửi.
- Kỷ lục: `localStorage["playground:snake:best"]`. Đọc/ghi bọc `try/catch` (Safari private mode có thể ném lỗi); lỗi thì coi như kỷ lục = 0 và không chặn game.

**Máy trạng thái**

| Trạng thái               | Sang                         | Khi                                                |
| ------------------------ | ---------------------------- | -------------------------------------------------- |
| `ready`                  | `playing`                    | bắt đầu (phím, vuốt, nút)                          |
| `playing`                | `paused`                     | Space/P/Esc, icon Tạm dừng, tab ẩn, mất focus      |
| `paused`                 | `playing`                    | Space/P/Esc, icon hoặc nút Tiếp tục                |
| `playing`                | `over`                       | đâm tường/thân (emit `score:submit` nếu score > 0) |
| `playing`                | `won`                        | lấp kín lưới (emit `score:submit`)                 |
| `over` / `won`           | `playing`                    | Chơi lại (reset rắn, mồi, điểm, tốc độ)            |
| `ready` / `over` / `won` | (shell sang /login, unmount) | Đăng nhập, chỉ khách có Supabase (`auth:login`)    |
| bất kỳ                   | (unmount)                    | Thoát (`game:exit`)                                |

Ở `ready`, `paused`, `over`, `won` vòng lặp không chạy tick (không tốn CPU ngoài một frame vẽ).

**Hiển thị nút theo trạng thái**

| Nút                                                        | `ready`                                       | `playing`           | `paused`            | `over` / `won`                    |
| ---------------------------------------------------------- | --------------------------------------------- | ------------------- | ------------------- | --------------------------------- |
| Icon Tạm dừng/Tiếp tục (HUD, góc trên phải)                | hiện, `disabled` (giữ chỗ, không nhảy layout) | hiện, icon Tạm dừng | hiện, icon Tiếp tục | ẩn                                |
| Icon Thoát (HUD, bên phải icon Tạm dừng)                   | hiện                                          | hiện                | hiện                | ẩn (dùng nút Thoát trong overlay) |
| "Bắt đầu" (overlay)                                        | hiện                                          | -                   | -                   | -                                 |
| "Chơi lại" (overlay)                                       | -                                             | -                   | -                   | hiện                              |
| "Đăng nhập" (overlay, chỉ khi `!ctx.user && ctx.supabase`) | hiện                                          | ẩn                  | ẩn                  | hiện                              |
| "Thoát" (overlay, dưới cùng)                               | -                                             | -                   | -                   | hiện                              |

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl, có `p-4`), phía trên có dòng trạng thái của shell (`Play.tsx`). Breakpoint theo Tailwind: **mobile** < 640 px, **tablet trở lên** từ `sm` (>= 640 px). Vẽ ở 360 px (mobile) và khoảng 768 px hoặc desktop. Designer cần vẽ:

1. **HUD** (mọi trạng thái trừ khi bị overlay che không cần): bên trái "Điểm N" và "Kỷ lục N"; góc trên bên phải hai icon button cạnh nhau, theo thứ tự trái sang phải: Tạm dừng/Tiếp tục, rồi **Thoát** (`Button variant="ghost" size="icon"`, có `aria-label` "Tạm dừng"/"Tiếp tục"/"Thoát", có tooltip `title` cùng chữ). Icon Thoát là dấu X hoặc mũi tên ra cửa. Trên mobile mỗi icon button vùng bấm tối thiểu 44 x 44 px.
2. **Sẵn sàng** (`ready`): lưới với rắn dài 3 và mồi, overlay mờ trên lưới: tiêu đề "Rắn săn mồi", hướng dẫn ngắn ("Dùng phím mũi tên hoặc WASD. Space để tạm dừng." / trên mobile: "Vuốt hoặc dùng nút mũi tên."), nút "Bắt đầu" (Button default). Icon Tạm dừng ở trạng thái disabled. Vẽ hai biến thể:
   - **Người đăng nhập** (hoặc khách không có Supabase): chỉ nút "Bắt đầu".
   - **Khách có Supabase**: thêm nút "Đăng nhập" (Button `variant="outline"`, nút phụ). Mobile: nằm **dưới** "Bắt đầu", cả hai full width trong overlay. Tablet trở lên: nằm **cùng hàng, bên phải** "Bắt đầu", hai nút cùng chiều cao.
3. **Đang chơi** (`playing`): HUD với icon Tạm dừng và Thoát. Lưới: nền ô xen kẽ nhạt hoặc lưới mảnh, đầu rắn phân biệt được với thân (màu đậm hơn, có mắt hoặc chỉ hướng), mồi nổi bật. Dùng token `brand-*`/`primary` cho rắn, `destructive` hoặc màu nóng cho mồi. Không có nút Đăng nhập.
4. **Tạm dừng** (`paused`): HUD đổi icon sang Tiếp tục; overlay "Tạm dừng", nút "Tiếp tục" (Button default), gợi ý "Nhấn Space để tiếp tục". Không có nút Đăng nhập.
5. **Thua** (`over`): overlay "Thua rồi!", điểm ván này, kỷ lục; nhãn "Kỷ lục mới!" khi phá kỷ lục. Nút:
   - "Chơi lại" (default) và, nếu khách có Supabase, "Đăng nhập" (outline). Mobile: "Đăng nhập" **dưới** "Chơi lại"; tablet trở lên: "Đăng nhập" **bên phải** "Chơi lại", cùng hàng.
   - "Thoát" (Button ghost) ở **dưới cùng**, dưới cả hai nút trên, ở mọi kích thước.
   - HUD ẩn hai icon.
   - Vẽ các biến thể: kỷ lục mới / không; khách có nút Đăng nhập / người đăng nhập không có.
6. **Thắng** (`won`): overlay "Bạn thắng!" (lưới đầy rắn), điểm; bố cục nút giống màn Thua.
7. **Dòng trạng thái của shell** (chỉ minh hoạ vị trí, text do shell sở hữu): khách sau khi thua "Chơi khách: điểm không được lưu."; người đăng nhập "Đã lưu 12 điểm."
8. **Mobile 360 px**: lưới co theo chiều rộng, D-pad 4 nút dưới lưới (tối thiểu 44 x 44 px), HUD gọn một hàng (điểm bên trái, icon bên phải).
9. **Trạng thái focus bàn phím** cho mọi nút, kể cả icon button (ring theo token `ring`).

Dòng gợi ý cũ "Đăng nhập để lưu điểm." **bỏ**: nút Đăng nhập đã đủ rõ, và sau khi thua shell đã báo "Chơi khách: điểm không được lưu."

Không cần vẽ: loading và lỗi tải game (shell đã hiển thị "Đang tải game..." / thông báo lỗi); trạng thái rỗng (game không có dữ liệu rỗng); trang đăng nhập của shell (đã có).

Ghi chú tương tác designer nên để `<!-- note: -->`: rắn di chuyển theo bước (không nội suy mượt), overlay hiện ngay không animation dài (tối đa 150 ms fade); nút Đăng nhập chỉ render khi `!ctx.user && ctx.supabase`.

## Data and contract

- **`GameContext`**: dùng `ctx.gameId` (gửi kèm event), `ctx.user` và `ctx.supabase` chỉ để quyết định hiện nút Đăng nhập (`!ctx.user && ctx.supabase`), `ctx.bus`. Game không gọi `ctx.supabase` (không tự ghi DB, không tự xử lý auth).
- **Event có sẵn** (`packages/sdk/src/events.ts`):
  - `score:submit` với payload `{ gameId: ctx.gameId, score }`, emit một lần mỗi ván kết thúc khi `score > 0`. Shell insert `{ game_id, score }` vào `scores` nếu có `user` và `supabase`, ngược lại hiện "Chơi khách: điểm không được lưu."
  - `game:exit` với payload `{ gameId: ctx.gameId }`.
- **Event mới** `auth:login`:
  ```ts
  /** Game (người chơi khách) muốn đăng nhập. Shell mở trang đăng nhập rồi quay lại game. */
  "auth:login": { gameId: string };
  ```
  Shell (`apps/shell/src/pages/Play.tsx`) xử lý: `navigate("/login?next=" + encodeURIComponent("/games/" + gameId))`.
- **Shell `Login.tsx`**: đọc `next` từ query (`useSearchParams`). Khi đăng nhập có session thì `navigate(next)` thay vì `"/"`. Chỉ chấp nhận `next` bắt đầu bằng `/` và không bắt đầu bằng `//` (chống open redirect); sai thì về `"/"`. Luồng "Tạo tài khoản" cần xác nhận email giữ nguyên như hiện tại.
- **Supabase**: không đổi bảng hay RLS. Dùng bảng `scores` có sẵn với `game_id = "snake"`.
- **Manifest** (thêm vào cả hai file):
  - `apps/shell/public/manifest.local.json`: `{ "id": "snake", "name": "Rắn săn mồi", "description": "Điều khiển rắn ăn mồi, đừng đâm vào tường hay chính mình.", "remote": "snake", "entry": "http://localhost:5175/remoteEntry.js" }`
  - `apps/shell/public/manifest.json`: như trên, `entry` là `https://hunting-snake.khanq-dev.workers.dev/remoteEntry.js` (Cloudflare Worker `hunting-snake`).
- **localStorage**: key `playground:snake:best` (số nguyên dạng chuỗi). Dữ liệu cục bộ theo trình duyệt, không đồng bộ giữa thiết bị.

## Tech decisions

- **Nơi đặt code**: app mới `apps/game-snake` (package `@playground/game-snake`), copy cấu trúc `apps/game-tictactoe`: `src/game.tsx` (mount/unmount qua `createRoot` + `WeakMap`), `src/standalone.tsx` (gameId `"snake"`, user/supabase null, log mọi event kể cả `auth:login`), `src/Snake.tsx` (UI React), `src/logic.ts` (logic thuần), `src/logic.test.ts` (vitest), `src/styles.css` (không preflight, import `@playground/ui/theme.css`), `public/_headers` (CORS như tictactoe).
- **Tên**: Cloudflare Worker là `hunting-snake` (chỉ là tên deploy, quyết định URL production). Package, thư mục, federation `name`, manifest `id`/`remote` và `game_id` giữ là `snake`: `game_id` lưu trong bảng `scores` và URL `/games/snake` nên ổn định, độc lập với tên hosting. README phần deploy ghi rõ project `hunting-snake`.
- **Federation**: `name: "snake"`, `exposes: { "./game": "./src/game.tsx" }`, `shared` giữ nguyên `react`/`react-dom` singleton như tictactoe. Không đổi `shared`.
- **Cổng dev**: 5175, `strictPort`, `cors: true`, `base` tuyệt đối khi dev và `./` khi build (giống tictactoe).
- **Event mới `auth:login` (sdk) + xử lý ở shell**: CLAUDE.md quy định game không xử lý auth, nên game chỉ báo ý định, shell lo điều hướng. Payload `{ gameId }` để shell biết quay lại game nào, đồng dạng với `game:exit`. Event chung, game khác (tictactoe) dùng lại được sau này.
- **Shell `Login.tsx` hỗ trợ `?next=`**: hiện đăng nhập xong luôn về `/`, người chơi phải tự mở lại game. Thêm `next` (vài dòng) để quay thẳng về `/games/snake`. Kiểm tra `next` là đường dẫn nội bộ để tránh open redirect. Link "Đăng nhập" ở header shell không đổi.
- **Mất điểm ván khách khi đăng nhập**: rời trang làm game unmount; sau khi đăng nhập `Play.tsx` mount lại game (effect phụ thuộc `user`). Chấp nhận mất điểm ván đó ở v1 (shell đã báo "điểm không được lưu"); kỷ lục `localStorage` vẫn giữ. Không thêm cơ chế lưu tạm/gửi bù, vì sẽ cần tin điểm từ client và thêm logic ở shell.
- **Không thêm dependency.** Dùng React (đã share), `Button` từ `@playground/ui` (`variant` default/outline/ghost, `size="icon"`), Canvas 2D và Pointer/Touch event của trình duyệt. Icon (tạm dừng, tiếp tục, thoát) là SVG inline trong game, không thêm thư viện icon (repo chưa có `lucide-react`).
- **Canvas 2D thay vì CSS grid**: React chỉ render HUD, overlay và nút (đổi khi điểm/trạng thái đổi); rắn và mồi vẽ lên một `<canvas>` từ state giữ trong `useRef`, nên mỗi tick không gây re-render React 400 ô. Canvas vẽ theo `devicePixelRatio`; kích thước = chiều rộng container, tối đa 480 px, làm tròn xuống bội số của 20 để ô là số nguyên pixel. Màu đọc từ CSS variable (`getComputedStyle`) một lần khi mount.
- **Logic thuần trong `logic.ts`**: các hàm như `createGame(rng)`, `enqueueDirection(state, dir)`, `step(state, rng)` trả state mới, không đụng DOM. `rng` truyền vào để test xác định được.
- **Hiệu năng**: chạy trên main thread, không cần Web Worker. Mỗi tick O(n) với n <= 400 ô, mục tiêu < 1 ms cho logic và < 2 ms cho vẽ lại toàn bộ canvas. Ngân sách: 60 fps, không long task > 50 ms trong lúc chơi; khi không ở `playing` thì không chạy vòng lặp.
- **Dọn dẹp khi unmount**: huỷ `requestAnimationFrame`, gỡ listener `keydown`, `visibilitychange`, `blur`, `matchMedia`; không còn emit event sau khi unmount.
- **Accessibility**: canvas có `role="img"` và `aria-label` mô tả ngắn; điểm hiển thị trong vùng `aria-live="polite"` chỉ cập nhật khi kết thúc ván. Icon button có `aria-label`. Mọi chức năng dùng được bằng bàn phím.
- **Tài liệu**: frontend cập nhật README (cổng 5175, game mới, project deploy `hunting-snake`, event `auth:login`) và dòng `pnpm test` trong CLAUDE.md (thêm `apps/game-snake` vào danh sách package có test).

## Acceptance criteria

1. `pnpm dev` chạy shell :5173, tictactoe :5174, snake :5175; trang chủ shell liệt kê "Rắn săn mồi" và mở được `/games/snake`; việc thêm game chỉ cần sửa manifest (thay đổi shell duy nhất là xử lý `auth:login` và `next`).
2. `pnpm --filter @playground/game-snake dev` chạy game độc lập (standalone), event in ra console.
3. Khi mở game, hiện màn Sẵn sàng: rắn dài 3 ở giữa hướng phải, có một mồi, Điểm 0, Kỷ lục từ `localStorage` (0 nếu chưa có).
4. Bấm "Bắt đầu", Space, Enter hoặc một phím mũi tên (trừ Trái) sẽ bắt đầu chơi; rắn đi 1 ô mỗi 150 ms.
5. Phím mũi tên và WASD đổi hướng; input ngược 180 độ bị bỏ qua; hai lần rẽ nhanh trong cùng một tick đều được áp dụng ở hai tick liên tiếp.
6. Ăn mồi: rắn dài thêm 1 ô, điểm +1, mồi mới xuất hiện ở ô không có rắn.
7. Sau mỗi 5 mồi, tick giảm 10 ms, không dưới 70 ms.
8. Đầu rắn ra ngoài lưới (đâm tường) hoặc chạm thân thì chuyển sang Thua; đi vào ô đuôi vừa rời đi không bị tính là chạm thân.
9. Space / P / Esc hoặc icon Tạm dừng chuyển Đang chơi <-> Tạm dừng; khi tạm dừng rắn đứng yên và icon đổi sang Tiếp tục.
10. Chuyển sang tab khác hoặc cửa sổ mất focus khi đang chơi thì game tự tạm dừng, quay lại vẫn đang Tạm dừng.
11. Phím mũi tên và Space không cuộn trang khi game xử lý chúng; phím không liên quan (ví dụ Tab) vẫn hoạt động bình thường.
12. Màn Thua hiện điểm, kỷ lục, nhãn "Kỷ lục mới!" khi điểm > kỷ lục cũ; kỷ lục mới được ghi vào `localStorage["playground:snake:best"]`.
13. Khi ván kết thúc với điểm > 0, `ctx.bus` nhận đúng một `score:submit` với `{ gameId: "snake", score }`; điểm 0 thì không emit; bấm Chơi lại không emit lại.
14. Đã đăng nhập: sau khi thua, bảng `scores` có thêm một dòng `game_id = "snake"` với đúng điểm, shell hiện "Đã lưu N điểm."; không có nút "Đăng nhập" ở bất kỳ màn nào.
15. Khách (chưa đăng nhập, có `.env`): game chơi đầy đủ; sau khi thua shell hiện "Chơi khách: điểm không được lưu."; không có lỗi trong console.
16. Khách có Supabase: nút "Đăng nhập" (outline) hiện ở màn Sẵn sàng và màn Thua/Thắng, không hiện khi Đang chơi hoặc Tạm dừng.
17. Bố cục nút Đăng nhập: ở < 640 px nằm dưới "Bắt đầu"/"Chơi lại"; ở >= 640 px nằm cùng hàng, bên phải "Bắt đầu"/"Chơi lại". Ở màn Thua/Thắng, "Thoát" luôn là nút dưới cùng.
18. Bấm "Đăng nhập" emit đúng một `auth:login` `{ gameId: "snake" }`; shell chuyển sang `/login?next=%2Fgames%2Fsnake`; đăng nhập thành công thì quay về `/games/snake`, game ở màn Sẵn sàng và không còn nút Đăng nhập.
19. `/login?next=https://evil.example` hoặc `next=//evil.example` sau khi đăng nhập về `/`, không rời khỏi site.
20. Không có `.env` (khách không Supabase): game chơi đầy đủ, không hiện nút Đăng nhập, không có lỗi trong console.
21. "Chơi lại" reset rắn, mồi, điểm và tốc độ về ban đầu và bắt đầu ván mới.
22. Icon Thoát nằm góc trên bên phải, bên phải icon Tạm dừng, có `aria-label="Thoát"`, hiện ở Sẵn sàng/Đang chơi/Tạm dừng; nút "Thoát" dưới cùng ở Thua/Thắng. Cả hai emit `game:exit` và shell về trang chủ.
23. Sau khi thoát hoặc chuyển sang trang đăng nhập (unmount), không còn rAF, listener phím hay event nào chạy (bấm phím mũi tên ở trang khác không có lỗi, không emit; DevTools Performance không thấy frame của game).
24. Mobile 360 px: lưới vừa chiều rộng, không cuộn ngang; vuốt trên lưới đổi hướng và không cuộn trang; D-pad 4 nút hiện trên thiết bị cảm ứng; D-pad và icon button HUD mỗi nút >= 44 x 44 px.
25. Khi chơi ở tốc độ tối đa, DevTools Performance không có long task > 50 ms và giữ khoảng 60 fps trên laptop phổ thông.
26. `localStorage` không dùng được (ví dụ private mode ném lỗi) thì game vẫn chạy, kỷ lục hiển thị 0.
27. `logic.test.ts` có test cho: không quay đầu 180 độ, ăn mồi dài thêm và +1 điểm, đâm tường, đâm thân, đi vào ô đuôi hợp lệ, mồi không rơi trên rắn, tăng tốc mỗi 5 mồi, thắng khi lấp kín lưới.
28. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Quyết định đã chốt với Kam

1. Đâm tường là thua, không xuyên tường.
2. Không gửi điểm 0.
3. Cloudflare Worker `hunting-snake`, entry `https://hunting-snake.khanq-dev.workers.dev/remoteEntry.js`; tên code/federation/`game_id` giữ `snake`.
4. Âm thanh, dark mode, bảng xếp hạng để giai đoạn sau.
5. Thoát là icon ở góc trên bên phải, bên phải icon Tạm dừng; ở màn kết thúc, nút Thoát nằm dưới cùng.
6. Nút Đăng nhập (nút phụ) chỉ ở màn mở đầu và màn kết thúc; mobile nằm dưới nút chính, tablet đến desktop nằm cùng hàng bên phải nút chính.
7. Các đề xuất còn lại của bản trước (lưới 20 x 20 và tốc độ, Canvas 2D, vuốt + D-pad, kỷ lục ở `localStorage`, tự tạm dừng khi rời tab) giữ nguyên vì Kam không phản đối.

## Câu hỏi mở

1. **Nút Đăng nhập khi không có Supabase (không `.env`)?** Đề xuất: ẩn, vì trang đăng nhập khi đó chỉ báo "Cần cấu hình Supabase". Spec trên viết theo đề xuất.
2. **Mất điểm ván khách khi bấm Đăng nhập ở màn kết thúc**: Đề xuất: chấp nhận ở v1 (đã ghi ở Tech decisions), kỷ lục `localStorage` vẫn giữ. Kam chỉ cần phản đối nếu muốn giữ lại điểm đó.
