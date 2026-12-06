# QA snake - 2026-12-06 Verdict: pass (có 1 lỗi major, 3 lỗi minor, không có blocker)

Phạm vi: spec `docs/specs/snake.md` (28 tiêu chí), mockup `docs/design/snake.html`, nhánh `claude/project-thread-x6ltd5` (PR #3). Test bằng Playwright + chromium headless (không có GPU), kịch bản nằm ngoài repo. Không sửa mã app, không commit, không tạo `.env`.

Cách test:

- Shell không `.env` (chế độ khách, `supabase = null`).
- Shell chạy với `VITE_SUPABASE_URL=http://localhost:9999 VITE_SUPABASE_ANON_KEY=dummy` đặt trên dòng lệnh, mock mạng bằng Playwright route. Dùng để thấy nút Đăng nhập và luồng đã đăng nhập.
- Trang standalone `http://localhost:5175/` (log event ra console) để đếm event.
- Hook vào `CanvasRenderingContext2D` để đọc trạng thái rắn/mồi từng frame.
- Bot đi theo chu trình Hamilton 20x20 cùng `Math.random` được điều khiển, để ăn đủ mồi, đạt tốc độ tối đa và ép màn Thắng.

## Gates

| Lệnh                | Kết quả                     |
| ------------------- | --------------------------- |
| `pnpm lint`         | pass                        |
| `pnpm format:check` | pass                        |
| `pnpm typecheck`    | pass (5/5, turbo cache hit) |
| `pnpm test`         | pass (3/3, turbo cache hit) |
| `pnpm build`        | pass (3/3, turbo cache hit) |

Kết quả typecheck/test/build lấy từ turbo cache (cùng input), không chạy lại từ đầu.

## Acceptance criteria

| #   | Kết quả             | Bằng chứng                                                                                                                                                                                                                                                                               |
| --- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | pass                | `pnpm dev` mở 5173/5174/5175. Trang chủ liệt kê "Rắn săn mồi", `/games/snake` mở được. Diff shell chỉ có `Play.tsx`, `Login.tsx`, manifest.                                                                                                                                              |
| 2   | pass (một phần)     | `http://localhost:5175/` chạy standalone, log `score:submit`, `game:exit`, `auth:login` ra console. Chạy qua `pnpm dev`, không chạy riêng `pnpm --filter ... dev` (cùng vite config).                                                                                                    |
| 3   | pass                | Đầu (10,10), thân (9,10), (8,10), hướng phải, 1 mồi, Điểm 0. Kỷ lục đọc từ localStorage (đặt 5 thì hiện 5, không có thì 0).                                                                                                                                                              |
| 4   | pass                | Enter, Space, ArrowUp, nút "Bắt đầu" đều bắt đầu. ArrowLeft ở màn Sẵn sàng không bắt đầu. Khoảng cách tick đo được 150 ms (149-150).                                                                                                                                                     |
| 5   | pass                | Mũi tên và WASD đổi hướng. Up rồi Down bị bỏ qua. Left+Down+Right trong cùng một tick: áp dụng Left rồi Down ở hai tick liền, Right thứ 3 bị bỏ (hàng đợi tối đa 2).                                                                                                                     |
| 6   | pass                | Dài +1, điểm +1. Qua 397 lần ăn (đến màn Thắng): mồi không bao giờ nằm trên rắn (0 vi phạm / mọi frame).                                                                                                                                                                                 |
| 7   | pass                | Đo theo từng mốc điểm: 150, 140, 130, 120, 110, 100, 90, 80 ms mỗi 5 mồi, rồi giữ 70 ms (358 tick tại 70 ms, trung bình 69.9 ms).                                                                                                                                                        |
| 8   | pass                | Đâm tường ra "Thua rồi!". Đi vào ô đuôi vừa rời: rắn dài 4 đi vòng ô 2x2 ba vòng (12 bước) không chết. Chết tường ở ngay sau đó. Đâm thân do unit test (`logic.test.ts`).                                                                                                                |
| 9   | pass                | Space/P/Esc/icon đều chuyển Đang chơi <-> Tạm dừng, rắn đứng yên (0 frame mới), icon đổi Tiếp tục. Focus ở icon rồi Space hoặc Enter chỉ toggle đúng 1 lần. Nút "Tiếp tục" trong overlay cũng chạy.                                                                                      |
| 10  | pass (mô phỏng)     | Phát `blur` và `visibilitychange` (hidden) thì tự Tạm dừng. Quay lại (focus / visible) vẫn Tạm dừng. Headless không đổi tab thật được (`document.hidden` luôn false), nên là sự kiện mô phỏng.                                                                                           |
| 11  | pass                | `defaultPrevented` = true cho ArrowDown, ArrowRight, Space khi game xử lý. Tab và "x" = false. Trang cuộn được nhưng `scrollY` giữ 0.                                                                                                                                                    |
| 12  | pass                | Màn Thua có Điểm/Kỷ lục. "Kỷ lục mới!" chỉ khi điểm > kỷ lục cũ (bằng hoặc thấp hơn thì không có). Ghi `localStorage["playground:snake:best"]` đúng ("3").                                                                                                                               |
| 13  | pass                | Điểm 3: đúng 1 `score:submit {gameId:"snake", score:3}`. Điểm 0: không emit. Chơi lại và chết điểm 0: không emit thêm. Win cũng emit (shell hiện thông báo).                                                                                                                             |
| 14  | pass (mock)         | Đăng nhập (Supabase mock): sau Thua có đúng 1 POST `/rest/v1/scores` body `{"game_id":"snake","score":3}`, shell hiện "Đã lưu 3 điểm.", không có nút Đăng nhập ở màn nào. **Chưa test Supabase thật** (xem "Không test được").                                                           |
| 15  | pass                | Khách có Supabase, điểm 4: shell hiện "Chơi khách: điểm không được lưu.", không có POST. Console không có error/warning.                                                                                                                                                                 |
| 16  | pass                | Nút "Đăng nhập" (outline) hiện ở Sẵn sàng và Thua, ẩn khi Đang chơi và Tạm dừng. Đã kiểm tra ở 1024, 640, 639, 360 px.                                                                                                                                                                   |
| 17  | pass                | 639 và 360 px: dưới "Bắt đầu"/"Chơi lại", full width. 640 và 1024 px: cùng hàng, bên phải, cùng chiều cao 36 px. "Thoát" luôn dưới cùng ở màn Thua.                                                                                                                                      |
| 18  | pass                | Bấm Đăng nhập: URL `/login?next=%2Fgames%2Fsnake`. Game unmount (rAF = 0, listener keydown = 0). Đăng nhập (mock) xong về `/games/snake`, màn Sẵn sàng, không còn nút Đăng nhập, kỷ lục vẫn còn.                                                                                         |
| 19  | pass (có lưu ý)     | `https://evil.example`, `//evil.example`, `javascript:alert(1)` về `/`. Không có request nào tới evil.example. `/\evil.example` không rời site nhưng gây lỗi (xem Bug 2). `next=/games/snake` về đúng game.                                                                              |
| 20  | pass                | Không `.env`: chơi đầy đủ (kể cả thắng), không có nút Đăng nhập trong game, console sạch.                                                                                                                                                                                                |
| 21  | pass                | Chơi lại: rắn dài 3, điểm 0, nhãn "Kỷ lục mới!" xoá, tick về 150 ms, không emit lại. (Reset tốc độ theo điểm = 0 nên tick 150 ms.)                                                                                                                                                       |
| 22  | pass                | Icon Tạm dừng rồi icon Thoát (`aria-label="Thoát"`) ở góc phải, hiện ở Sẵn sàng/Đang chơi/Tạm dừng, ẩn ở Thua/Thắng. Nút "Thoát" dưới cùng ở Thua/Thắng. Click icon: shell về `/`. Standalone: Enter và Space trên nút Thoát mỗi lần emit đúng 1 `game:exit` và không khởi động lại ván. |
| 23  | pass                | 10 lần vào/thoát game: sau thoát `window:keydown`, `blur`, `visibilitychange` = 0 listener, rAF đang chạy = 0, bấm phím ở trang chủ không vẽ thêm frame nào. Mỗi lần mount lại: đúng 1 listener mỗi loại. Console không lỗi. Xem Bug 4 về DOM tăng.                                      |
| 24  | pass                | 360 px: `scrollWidth` = 360. D-pad hiện (`pointer: coarse`) 4 nút 48x48. Icon HUD 44x44. Vuốt thật bằng CDP touch: vuốt lên bắt đầu và đi lên, vuốt trái rẽ trái, vuốt dưới 24 px bị bỏ, `scrollY` giữ 0. Chạm D-pad hoạt động.                                                          |
| 25  | pass                | Phiên 39.4 s đến màn Thắng, có 358 tick ở 70 ms: 0 long task (> 50 ms), 60.0 fps trung bình, frame dài nhất 16.8 ms, 0 frame > 18 ms. Xem mục Performance.                                                                                                                               |
| 26  | pass                | `window.localStorage` ném `SecurityError`: game chạy, kỷ lục 0, kết thúc ván và emit đúng. `setItem` ném `QuotaExceededError`: không lỗi, màn Thua và emit vẫn đúng.                                                                                                                     |
| 27  | pass (có thiếu sót) | `logic.test.ts` có đủ các mục liệt kê. Thiếu: test cho `writeBest`, tick-rate theo `step`, `step` dùng hàng đợi 2 hướng liên tiếp (có test enqueue), và không có test component (pause, auto-pause, nút).                                                                                |
| 28  | pass                | Xem Gates.                                                                                                                                                                                                                                                                               |

Tổng: 28 tiêu chí, 28 pass (4 ghi chú: #2, #10, #14, #19 chỉ test một phần hoặc mô phỏng), 0 fail, 0 không test được.

## Bugs

### Bug 1 (major) - Không có vòng focus (ring) trên mọi nút trong game

- **Steps:** mở `/games/snake` (hoặc standalone), bấm Tab liên tục tới icon Thoát, "Bắt đầu", "Đăng nhập".
- **Expected:** có ring theo token `ring` (spec mục "Trạng thái focus bàn phím", mockup section 9; `Button` có `focus-visible:ring-[3px] focus-visible:ring-ring/50`).
- **Actual:** không thấy ring. `:focus-visible` đúng nhưng `box-shadow` tính ra toàn giá trị 0, `outline-style: none`. Người dùng bàn phím không biết đang ở nút nào. Tic-tac-toe vẫn có outline mặc định của trình duyệt (`outline: auto`).
- **Nguyên nhân (suy đoán, chưa xác minh sửa):** `apps/game-snake/src/styles.css` chỉ import `tailwindcss/theme` và `tailwindcss/utilities` (không preflight/properties), nên các biến mặc định `--tw-ring-offset-width` v.v. không có giá trị và `box-shadow` của ring bị vô hiệu, trong khi `outline-none` của Button lại xoá outline mặc định.
- Ảnh: `focus-3.png` trong scratchpad.

### Bug 2 (minor, hardening) - `next=/\evil.example` lọt qua bộ lọc open redirect

- **Steps:** mở `/login?next=%2F%5Cevil.example`, đăng nhập (mock) thành công.
- **Expected:** `next` bị coi là không hợp lệ, về `/`.
- **Actual:** `Login.tsx` chỉ chặn `//` đầu, không chặn `/\`. React Router ném `Error: External navigation is not allowed` (lỗi không được bắt, `pageerror`), người dùng ở lại `/login` dù đã đăng nhập, không có thông báo. Không rời được site (không có request tới evil.example) nên AC19 theo đúng các mẫu trong spec vẫn pass. Cũng xảy ra với `/\/evil.example`.
- **File:** `apps/shell/src/pages/Login.tsx` (dòng `const target = ...`). Gợi ý: chỉ nhận khi ký tự thứ 2 không phải `/` hoặc `\`.

### Bug 3 (minor) - Canvas bị co 2 px so với kích thước vẽ, ô không phải số nguyên pixel

- **Steps:** mở `/games/snake` ở 1024 px (hoặc 360 px), đọc `canvas.width` và `getBoundingClientRect().width`.
- **Expected:** spec "kích thước = bội số của 20 để ô là số nguyên pixel".
- **Actual:** wrapper có `border` (box-sizing border-box) nên khung nội dung nhỏ hơn 2 px: 1024 px thì attr 480 / hiển thị 478; 360 px thì attr 260 / hiển thị 258. Canvas bị co khoảng 0.4 đến 0.8%, hình hơi mờ/răng cưa. Với DPR lẻ (1.25, 1.5, 2.625) ô vẽ còn là số lẻ (16.25, 19.5, 34.1 px). Mức ảnh hưởng nhỏ, nhìn thường không rõ.
- **File:** `apps/game-snake/src/Snake.tsx` (div có `style={{ width: size }}` + `border`).

### Bug 4 (minor, có thể không thuộc game) - DOM node và listener tăng dần sau mỗi lần mount/unmount trong dev

- **Steps:** từ trang chủ, lặp 30 lần: bấm vào game, quay về trang chủ; đo `Nodes`, `JSEventListeners` qua CDP sau GC.
- **Kết quả (dev server):** snake tăng khoảng +39 node và +6 listener mỗi vòng (105 lên 1275 node sau 30 vòng). Tic-tac-toe tăng khoảng +22 node và +11 listener mỗi vòng (88 lên 748). Heap tăng khoảng +30 KB mỗi vòng ở cả hai.
- **Nhận định:** lượng tăng tương tự ở cả hai game nên nhiều khả năng do shell (`Play.tsx`) hoặc cơ chế dev của React/federation giữ tham chiếu, không riêng snake. Chưa kiểm tra bản build production. Listener của chính game (keydown/blur/visibilitychange) và rAF thì sạch (xem AC23).

## Performance

Đo trong shell, một ván 39.4 s đến màn Thắng (bot Hamilton), chromium headless không GPU:

| Chỉ số                             | Ngân sách (spec) | Đo được                       |
| ---------------------------------- | ---------------- | ----------------------------- |
| Long task (`PerformanceObserver`)  | không có > 50 ms | 0                             |
| FPS (rAF) trung bình               | ~60              | 60.0                          |
| Frame dài nhất / p99               | không > 100 ms   | 16.8 ms / 16.8 ms             |
| Frame > 18 ms (sustained < 55 fps) | không có         | 0 trên 2360 frame             |
| Tick tại 70 ms                     | 70 ms            | trung bình 69.9 ms (358 tick) |
| `step` snake đầy 399 ô             | < 1 ms           | 0.0009 ms                     |
| `placeFood` snake 399 ô            | < 1 ms           | 0.025 ms                      |
| rAF còn chạy sau Thắng/Thoát       | 0                | 0                             |
| Heap/DOM sau 10 lần mount          | không tăng       | tăng nhẹ (xem Bug 4)          |

Không đo riêng thời gian vẽ lại canvas (< 2 ms trong spec). Với 60 fps ổn định và không long task thì thời gian vẽ đủ trong ngân sách.

## UI differences

Mockup cần Tailwind CDN (bị chặn), nên mockup được biên dịch cục bộ bằng `@tailwindcss/node` ra file tạm trong scratchpad để chụp so sánh.

| State                      | Mockup                                                                            | App                                                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile 360 px (mọi state)  | Lưới rộng khoảng 320 px (card sát mép khung 360)                                  | Lưới 258 px (card của shell có padding ngoài + `p-4`, kích thước làm tròn xuống bội 20). Hợp lý nhưng nhỏ hơn mockup, do bố cục shell. |
| Sẵn sàng, 1024 px          | Tiêu đề, hướng dẫn, nút ở giữa; rắn/mồi nhạt phía sau                             | Giống. Rắn đè nhẹ lên dòng hướng dẫn ở overlay mờ 80% (mockup cũng vậy).                                                               |
| Thua (khách có Supabase)   | "Thua rồi!" đỏ, nhãn "Kỷ lục mới!", Điểm/Kỷ lục, Chơi lại + Đăng nhập, Thoát dưới | Giống về bố cục, chữ, màu. Mobile: xếp dọc, Thoát cuối. Từ 640 px: cùng hàng.                                                          |
| Thắng                      | "Bạn thắng!", lưới đầy rắn                                                        | Giống (đã chụp `won-1024.png`).                                                                                                        |
| Sau Thua, khách (điểm > 0) | Dòng trạng thái shell nằm trên game                                               | Giống, nhưng dòng xuất hiện làm cả game bị đẩy xuống khoảng 30 px (layout shift). Thuộc shell, không phải game.                        |
| Focus bàn phím             | Có ring (section 9)                                                               | Không có ring (Bug 1).                                                                                                                 |
| HUD Thua/Thắng             | Ẩn hai icon                                                                       | Ẩn hai icon, đúng.                                                                                                                     |
| Thứ tự Tab ở Sẵn sàng      | Tạm dừng, Thoát, Bắt đầu, Đăng nhập, D-pad                                        | Thoát, Bắt đầu, Đăng nhập (icon Tạm dừng disabled nên bị bỏ qua, đúng spec), D-pad ẩn trên thiết bị không cảm ứng.                     |

## Not tested

- **Supabase thật** (AC14 nói bảng `scores` có dòng mới, RLS): chỉ test với mock `http://localhost:9999`. Cần Kam kiểm tra với project thật.
- **Đổi tab thật / mất focus thật** (AC10): headless chromium luôn báo `visible` và có focus. Chỉ phát event `blur`, `visibilitychange` mô phỏng.
- **Thiết bị cảm ứng thật** (iOS/Android): chỉ giả lập bằng CDP touch trong chromium. Không test Safari private mode thật (mô phỏng bằng cách làm `localStorage` ném lỗi).
- **Bản production build** (CORS qua `public/_headers`, Cloudflare Pages `hunting-snake`): không deploy được, URL production bị chặn mạng. Rò rỉ DOM (Bug 4) chưa kiểm tra ở bản build.
- **Chạy riêng `pnpm --filter @playground/game-snake dev`**: dùng standalone từ `pnpm dev` (cùng cấu hình).
- Gates typecheck/test/build lấy từ turbo cache, không buộc chạy lại.
- **Đâm thân** (AC8) chỉ có bằng chứng từ unit test, không ép được trong trình duyệt.
- **Tốc độ đồng hồ thật** của các tốc độ giữa (80 đến 140 ms) đo bằng bot với mồi đặt ngay trước đầu rắn, mỗi mốc 5 tick.
