# Rắn săn mồi (Snake)

Status: draft Mockup: docs/design/snake.html

## Problem and goal

- **Vì sao:** game thật đầu tiên của playground, dùng để chứng minh một remote mới (`apps/game-snake`) cắm vào shell chỉ bằng manifest, không sửa code shell. Game có vòng lặp thời gian thực, khác Tic-tac-toe (chỉ theo lượt), nên kiểm tra được cả hiệu năng và dọn dẹp khi unmount.
- **Cho ai:** người chơi trên desktop (bàn phím) và điện thoại (vuốt hoặc nút mũi tên trên màn hình), cả khách lẫn người đã đăng nhập.
- **Mục tiêu:** rắn cổ điển trên lưới, có tạm dừng, thua, chơi lại; điểm gửi về shell qua `ctx.bus` (`score:submit`); nút thoát gửi `game:exit`.
- **Ngoài phạm vi:** bảng xếp hạng, âm thanh, chế độ tường xuyên (wrap), chọn độ khó, chướng ngại vật, nhiều người chơi, dark mode riêng cho game, đọc điểm từ Supabase, thay đổi shell/sdk/schema.

## Business flow

```mermaid
flowchart TD
  A[Shell mở /play/snake] --> B{Tải remote OK?}
  B -- không --> E[Shell hiện lỗi trong Play.tsx]
  B -- có --> R[Màn Sẵn sàng: rắn đứng yên, hướng dẫn]
  R -- phím mũi tên / Space / Enter / vuốt / chạm nút Bắt đầu --> P[Đang chơi]
  P -- Space / P / Esc / nút Tạm dừng / tab ẩn / cửa sổ mất focus --> Z[Tạm dừng]
  Z -- Space / P / Esc / nút Tiếp tục --> P
  P -- đâm tường hoặc thân --> O[Thua]
  P -- rắn lấp kín lưới --> W[Thắng]
  O & W --> S{score > 0?}
  S -- có --> X[emit score:submit một lần]
  S -- không --> N[không gửi]
  X --> G{ctx.user và ctx.supabase?}
  G -- có --> G1[Shell lưu vào bảng scores, hiện 'Đã lưu N điểm.' hoặc lỗi]
  G -- không, khách --> G2[Shell hiện 'Chơi khách: điểm không được lưu.']
  O & W -- Chơi lại / Enter / Space --> R2[Ván mới] --> P
  R & P & Z & O & W -- nút Thoát --> Q[emit game:exit, shell về trang chủ, game unmount]
```

1. Shell tải remote `snake` theo manifest và gọi `mount(el, ctx)`. Lỗi tải/không có trong manifest do shell xử lý (đã có trong `Play.tsx`), game không làm gì.
2. Game hiện màn **Sẵn sàng**. Người chơi bắt đầu bằng phím mũi tên (đồng thời đặt hướng đầu tiên, trừ hướng trái vì rắn đang hướng phải), Space, Enter, vuốt, hoặc nút "Bắt đầu".
3. **Đang chơi**: mỗi tick rắn đi một ô. Ăn mồi thì dài thêm, +1 điểm.
4. **Tạm dừng** thủ công hoặc tự động khi tab bị ẩn (`visibilitychange`) hoặc cửa sổ mất focus (`blur`). Không tự tiếp tục; người chơi phải bấm tiếp tục.
5. **Thua** khi đầu rắn ra ngoài lưới hoặc đâm vào thân. **Thắng** khi rắn chiếm hết lưới (hiếm, nhưng phải xử lý để không lặp vô hạn khi tìm ô trống cho mồi).
6. Khi kết thúc, nếu `score > 0` game emit `score:submit` đúng một lần cho ván đó. Kỷ lục cá nhân lưu ở `localStorage` (cả khách và người đăng nhập).
7. **Khách** (`ctx.user === null` hoặc `ctx.supabase === null`): chơi đầy đủ như thường. Game vẫn emit `score:submit` (shell quyết định không lưu và hiện thông báo). Màn chơi hiện dòng gợi ý "Đăng nhập để lưu điểm." giống Tic-tac-toe.
8. **Thoát** ở bất kỳ trạng thái nào: emit `game:exit`; shell điều hướng về `/` và gọi `unmount`.

## Rules and logic

**Lưới và khởi tạo**

- Lưới 20 x 20 ô, có tường (ra ngoài là thua, không xuyên tường).
- Rắn dài 3 ô, đầu ở ô (10, 10), thân nằm ngang về bên trái, hướng phải.
- Một mồi duy nhất, đặt ngẫu nhiên vào một ô trống (đều xác suất trên các ô không có rắn).

**Tick và tốc độ**

- Tick ban đầu 150 ms. Cứ mỗi 5 mồi ăn được, tick giảm 10 ms, tối thiểu 70 ms.
- Vòng lặp dùng `requestAnimationFrame` với bộ cộng dồn thời gian (fixed timestep): logic chạy theo tick, vẽ lại chỉ khi state đổi. Nếu một frame bị trễ quá dài (ví dụ > 1 s sau khi tab quay lại), không chạy bù nhiều tick (giới hạn tối đa 1 tick mỗi frame).

**Điều khiển**

- Bàn phím: mũi tên và WASD đổi hướng; Space / P / Esc tạm dừng hoặc tiếp tục; Enter hoặc Space ở màn Sẵn sàng/Thua/Thắng để bắt đầu/chơi lại.
- Không được quay đầu 180 độ (bỏ qua input ngược với hướng hiện tại).
- Hàng đợi input tối đa 2 hướng, mỗi tick lấy 1, để rẽ nhanh hai lần liên tiếp (ví dụ lên rồi trái trong cùng một tick) không bị mất hoặc tự cắn. Input trùng hướng cuối trong hàng đợi bị bỏ qua.
- Vuốt trên vùng canvas: hướng theo trục có độ dịch lớn hơn, ngưỡng tối thiểu 24 px. Canvas đặt `touch-action: none` để vuốt không cuộn trang.
- Nút mũi tên trên màn hình (D-pad) hiện khi `(pointer: coarse)`; mỗi nút là `button` có `aria-label` ("Lên", "Xuống", "Trái", "Phải").
- Phím chỉ bị `preventDefault` (chặn cuộn trang) khi game xử lý phím đó; listener gắn ở `window` khi mount và gỡ khi unmount.

**Di chuyển và va chạm (mỗi tick)**

1. Lấy hướng kế tiếp từ hàng đợi (nếu có).
2. Tính ô đầu mới. Ngoài lưới thì thua.
3. Nếu ô mới là mồi: rắn dài thêm (không bỏ đuôi), +1 điểm, đặt mồi mới. Nếu không còn ô trống thì thắng.
4. Nếu không ăn: bỏ ô đuôi trước, rồi kiểm tra va chạm thân. Đi vào ô mà đuôi vừa rời đi là hợp lệ.
5. Đầu mới trùng thân thì thua.

**Điểm**

- +1 mỗi mồi. Điểm là số nguyên >= 0 (khớp `check (score >= 0)` của bảng `scores`).
- Kỷ lục: `localStorage["playground:snake:best"]`. Đọc/ghi bọc `try/catch` (Safari private mode có thể ném lỗi); lỗi thì coi như kỷ lục = 0 và không chặn game.

**Máy trạng thái**

| Trạng thái     | Sang      | Khi                                                |
| -------------- | --------- | -------------------------------------------------- |
| `ready`        | `playing` | bắt đầu (phím, vuốt, nút)                          |
| `playing`      | `paused`  | Space/P/Esc, nút Tạm dừng, tab ẩn, mất focus       |
| `paused`       | `playing` | Space/P/Esc, nút Tiếp tục                          |
| `playing`      | `over`    | đâm tường/thân (emit `score:submit` nếu score > 0) |
| `playing`      | `won`     | lấp kín lưới (emit `score:submit`)                 |
| `over` / `won` | `playing` | Chơi lại (reset rắn, mồi, điểm, tốc độ)            |
| bất kỳ         | (unmount) | Thoát (`game:exit`)                                |

Ở `ready`, `paused`, `over`, `won` vòng lặp không chạy tick (không tốn CPU ngoài một frame vẽ).

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl, có `p-4`), phía trên có dòng trạng thái của shell (`Play.tsx`). Thiết kế cho desktop và mobile 360 px. Designer cần vẽ:

1. **Sẵn sàng** (`ready`): HUD (Điểm 0, Kỷ lục N), lưới với rắn dài 3 và mồi, overlay mờ trên lưới: tiêu đề "Rắn săn mồi", hướng dẫn ngắn ("Dùng phím mũi tên hoặc WASD. Space để tạm dừng." / trên mobile: "Vuốt hoặc dùng nút mũi tên."), nút "Bắt đầu" (Button default). Nút "Thoát" (Button ghost) dưới lưới.
2. **Đang chơi** (`playing`): HUD Điểm / Kỷ lục, nút "Tạm dừng" (Button ghost size=sm, icon hoặc chữ). Lưới: nền ô xen kẽ nhạt hoặc lưới mảnh, đầu rắn phân biệt được với thân (màu đậm hơn, có mắt hoặc chỉ hướng), mồi nổi bật. Dùng token `brand-*`/`primary` cho rắn, `destructive` hoặc màu nóng cho mồi.
3. **Tạm dừng** (`paused`): overlay "Tạm dừng", nút "Tiếp tục" (Button default), gợi ý "Nhấn Space để tiếp tục".
4. **Thua** (`over`): overlay "Thua rồi!", điểm ván này, kỷ lục; nhãn "Kỷ lục mới!" khi phá kỷ lục; nút "Chơi lại" (default) và "Thoát" (ghost). Vẽ hai biến thể: có kỷ lục mới và không.
5. **Thắng** (`won`): overlay "Bạn thắng!" (lưới đầy rắn), điểm, nút "Chơi lại" / "Thoát".
6. **Khách**: dòng "Đăng nhập để lưu điểm." (text-xs muted) dưới game ở mọi trạng thái; và ví dụ dòng trạng thái của shell sau khi thua: "Chơi khách: điểm không được lưu." Biến thể người đăng nhập: "Đã lưu 12 điểm." (dòng shell, chỉ để minh hoạ vị trí; text do shell sở hữu).
7. **Mobile 360 px**: lưới co theo chiều rộng, D-pad 4 nút dưới lưới (dễ bấm, tối thiểu 44 x 44 px), HUD gọn một hàng.
8. **Trạng thái focus bàn phím** cho các nút (ring theo token `ring`).

Không cần vẽ: loading và lỗi tải game (shell đã hiển thị "Đang tải game..." / thông báo lỗi); trạng thái rỗng (game không có dữ liệu rỗng).

Ghi chú tương tác designer nên để `<!-- note: -->`: rắn di chuyển theo bước (không nội suy mượt), overlay hiện ngay không animation dài (tối đa 150 ms fade).

## Data and contract

- **`GameContext`**: dùng `ctx.gameId` (gửi kèm event), `ctx.user` (chỉ để hiện/ẩn dòng "Đăng nhập để lưu điểm."), `ctx.bus`. Không dùng `ctx.supabase` (game không tự ghi DB; shell ghi).
- **Event có sẵn, không thêm event mới** (`packages/sdk/src/events.ts`):
  - `score:submit` với payload `{ gameId: ctx.gameId, score }`, emit một lần mỗi ván kết thúc khi `score > 0`. Shell (`apps/shell/src/pages/Play.tsx`) insert `{ game_id, score }` vào `scores` nếu có `user` và `supabase`, ngược lại hiện "Chơi khách: điểm không được lưu."
  - `game:exit` với payload `{ gameId: ctx.gameId }`.
- **Supabase**: không đổi bảng hay RLS. Dùng bảng `scores` có sẵn với `game_id = "snake"`.
- **Manifest** (thêm vào cả hai file):
  - `apps/shell/public/manifest.local.json`: `{ "id": "snake", "name": "Rắn săn mồi", "description": "Điều khiển rắn ăn mồi, đừng đâm vào tường hay chính mình.", "remote": "snake", "entry": "http://localhost:5175/remoteEntry.js" }`
  - `apps/shell/public/manifest.json`: như trên, `entry` là `https://playground-snake.pages.dev/remoteEntry.js` (Cloudflare Pages project mới `playground-snake`).
- **localStorage**: key `playground:snake:best` (số nguyên dạng chuỗi). Dữ liệu cục bộ theo trình duyệt, không đồng bộ giữa thiết bị.

## Tech decisions

- **Nơi đặt code**: app mới `apps/game-snake` (package `@playground/game-snake`), copy cấu trúc `apps/game-tictactoe`: `src/game.tsx` (mount/unmount qua `createRoot` + `WeakMap`), `src/standalone.tsx` (gameId `"snake"`, user/supabase null), `src/Snake.tsx` (UI React), `src/logic.ts` (logic thuần), `src/logic.test.ts` (vitest), `src/styles.css` (không preflight, import `@playground/ui/theme.css`), `public/_headers` (CORS như tictactoe).
- **Federation**: `name: "snake"`, `exposes: { "./game": "./src/game.tsx" }`, `shared` giữ nguyên `react`/`react-dom` singleton như tictactoe. Không đổi `shared`.
- **Cổng dev**: 5175, `strictPort`, `cors: true`, `base` tuyệt đối khi dev và `./` khi build (giống tictactoe).
- **Không thêm dependency.** Dùng React (đã share), `Button` từ `@playground/ui`, Canvas 2D và Pointer/Touch event có sẵn của trình duyệt.
- **Canvas 2D thay vì CSS grid**: React chỉ render HUD, overlay và nút (đổi khi điểm/trạng thái đổi); rắn và mồi vẽ lên một `<canvas>` từ state giữ trong `useRef`, nên mỗi tick không gây re-render React 400 ô. Canvas vẽ theo `devicePixelRatio` để nét trên màn hình retina; kích thước = chiều rộng container, tối đa 480 px, làm tròn xuống bội số của 20 để ô là số nguyên pixel. Màu đọc từ CSS variable (`getComputedStyle`) một lần khi mount để giữ đúng token.
- **Logic thuần trong `logic.ts`**: các hàm như `createGame(rng)`, `enqueueDirection(state, dir)`, `step(state, rng)` trả state mới, không đụng DOM. `rng` truyền vào để test xác định được. Đây là chỗ cần test.
- **Hiệu năng**: chạy trên main thread, không cần Web Worker. Mỗi tick O(n) với n <= 400 ô, mục tiêu < 1 ms cho logic và < 2 ms cho vẽ lại toàn bộ canvas. Ngân sách: 60 fps, không long task > 50 ms trong lúc chơi; khi không ở `playing` thì không chạy vòng lặp.
- **Dọn dẹp khi unmount**: huỷ `requestAnimationFrame`, gỡ listener `keydown`, `visibilitychange`, `blur`, `matchMedia`; không còn emit event sau khi unmount.
- **Accessibility**: canvas có `role="img"` và `aria-label` mô tả ngắn; điểm hiển thị trong vùng `aria-live="polite"` chỉ cập nhật khi kết thúc ván (tránh đọc liên tục mỗi mồi). Mọi chức năng chuỗi trạng thái dùng được bằng bàn phím.
- **Tài liệu**: frontend cập nhật README (cổng 5175, game mới) và dòng `pnpm test` trong CLAUDE.md nếu Kam đồng ý (CLAUDE.md liệt kê package có test).

## Acceptance criteria

1. `pnpm dev` chạy shell :5173, tictactoe :5174, snake :5175; trang chủ shell liệt kê "Rắn săn mồi" và mở được `/play/snake` mà không sửa code shell (chỉ manifest).
2. `pnpm --filter @playground/game-snake dev` chạy game độc lập (standalone), event in ra console.
3. Khi mở game, hiện màn Sẵn sàng: rắn dài 3 ở giữa hướng phải, có một mồi, Điểm 0, Kỷ lục từ `localStorage` (0 nếu chưa có).
4. Bấm "Bắt đầu", Space, Enter hoặc một phím mũi tên (trừ Trái) sẽ bắt đầu chơi; rắn đi 1 ô mỗi 150 ms.
5. Phím mũi tên và WASD đổi hướng; input ngược 180 độ bị bỏ qua; hai lần rẽ nhanh trong cùng một tick đều được áp dụng ở hai tick liên tiếp.
6. Ăn mồi: rắn dài thêm 1 ô, điểm +1, mồi mới xuất hiện ở ô không có rắn.
7. Sau mỗi 5 mồi, tick giảm 10 ms, không dưới 70 ms.
8. Đầu rắn ra ngoài lưới hoặc chạm thân thì chuyển sang Thua; đi vào ô đuôi vừa rời đi không bị tính là chạm thân.
9. Space / P / Esc hoặc nút Tạm dừng chuyển Đang chơi <-> Tạm dừng; khi tạm dừng rắn đứng yên.
10. Chuyển sang tab khác hoặc cửa sổ mất focus khi đang chơi thì game tự tạm dừng, quay lại vẫn đang Tạm dừng.
11. Phím mũi tên và Space không cuộn trang khi game xử lý chúng; phím không liên quan (ví dụ Tab) vẫn hoạt động bình thường.
12. Màn Thua hiện điểm, kỷ lục, nhãn "Kỷ lục mới!" khi điểm > kỷ lục cũ; kỷ lục mới được ghi vào `localStorage["playground:snake:best"]`.
13. Khi ván kết thúc với điểm > 0, `ctx.bus` nhận đúng một `score:submit` với `{ gameId: "snake", score }`; điểm 0 thì không emit; bấm Chơi lại không emit lại.
14. Đã đăng nhập: sau khi thua, bảng `scores` có thêm một dòng `game_id = "snake"` với đúng điểm, shell hiện "Đã lưu N điểm."
15. Khách (không `.env` hoặc chưa đăng nhập): game chơi đầy đủ, hiện "Đăng nhập để lưu điểm.", sau khi thua shell hiện "Chơi khách: điểm không được lưu.", không có lỗi trong console.
16. "Chơi lại" reset rắn, mồi, điểm và tốc độ về ban đầu và bắt đầu ván mới.
17. Nút "Thoát" ở mọi trạng thái emit `game:exit` và shell về trang chủ.
18. Sau khi thoát (unmount), không còn rAF, listener phím hay event nào chạy (bấm phím mũi tên ở trang chủ không có lỗi, không emit; DevTools Performance không thấy frame của game).
19. Mobile 360 px: lưới vừa chiều rộng, không cuộn ngang; vuốt trên lưới đổi hướng và không cuộn trang; D-pad 4 nút hiện trên thiết bị cảm ứng, mỗi nút >= 44 x 44 px.
20. Khi chơi ở tốc độ tối đa, DevTools Performance không có long task > 50 ms và giữ khoảng 60 fps trên laptop phổ thông.
21. `localStorage` không dùng được (ví dụ private mode ném lỗi) thì game vẫn chạy, kỷ lục hiển thị 0.
22. `logic.test.ts` có test cho: không quay đầu 180 độ, ăn mồi dài thêm và +1 điểm, đâm tường, đâm thân, đi vào ô đuôi hợp lệ, mồi không rơi trên rắn, tăng tốc mỗi 5 mồi, thắng khi lấp kín lưới.
23. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Câu hỏi mở

Mỗi câu đã có đề xuất; spec trên viết theo đề xuất. Kam xác nhận hoặc đổi trước khi chuyển `Status: approved`.

1. **Tường: đâm là thua hay xuyên sang cạnh đối diện?** Đề xuất: đâm là thua (cổ điển, dễ hiểu). Chế độ xuyên tường để sau.
2. **Kích thước lưới và tốc độ?** Đề xuất: 20 x 20, 150 ms, nhanh dần 10 ms mỗi 5 mồi, tối thiểu 70 ms. Không có chọn độ khó.
3. **Canvas hay CSS grid?** Đề xuất: Canvas 2D (không re-render React mỗi tick, vẽ nhanh); UI xung quanh vẫn là React + Tailwind + `Button`.
4. **Điều khiển mobile: vuốt, D-pad, hay cả hai?** Đề xuất: cả hai; vuốt luôn bật, D-pad chỉ hiện trên thiết bị cảm ứng (`pointer: coarse`).
5. **Có gửi điểm 0 không?** Đề xuất: không gửi khi điểm 0 để bảng `scores` không đầy dòng vô nghĩa.
6. **Kỷ lục lấy từ đâu?** Đề xuất: `localStorage` cho cả khách và người đăng nhập; không đọc Supabase (không cần thêm quyền, không đổi contract). Kỷ lục theo tài khoản để làm cùng bảng xếp hạng sau.
7. **Tự tạm dừng khi rời tab/mất focus?** Đề xuất: có, và không tự tiếp tục.
8. **Thêm event mới cho bus (ví dụ `game:pause`)?** Đề xuất: không; `score:submit` và `game:exit` là đủ.
9. **Tên/URL deploy production?** Đề xuất: Cloudflare Pages project `playground-snake`, entry `https://playground-snake.pages.dev/remoteEntry.js` (Kam xác nhận tên project thực tế).
10. **Âm thanh, dark mode, bảng xếp hạng?** Đề xuất: ngoài phạm vi bản đầu.
