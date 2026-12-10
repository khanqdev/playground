# QA chess - 2026-12-10 Verdict: pass có điều kiện (không có blocker, 1 lỗi major về mobile, 5 lỗi minor)

Phạm vi: spec `docs/specs/chess.md` (29 tiêu chí), mockup `docs/design/chess.html`, bộ quân `docs/design/chess-pieces.html` + ảnh `docs/design/chess-3d/`. Code chưa commit. Không sửa mã app, không đụng `.env`, không commit.

Cách test:

- Hai browser context Playwright (chromium headless, `--use-gl=swiftshader --enable-unsafe-swiftshader`) cho hai người chơi, mở qua shell thật `http://localhost:5173/games/chess`. Server cờ `wrangler dev` đã chạy sẵn ở :8787, game-chess :5177 chạy sẵn nên `pnpm dev` nguyên bộ báo trùng cổng (strictPort); tôi chạy riêng shell. Turbo liệt kê đủ 6 task dev (shell, tictactoe, snake, racing, chess, chess-server).
- Điều khiển bàn cờ bằng bàn phím (đọc ô trỏ từ `aria-label` của canvas), nên cũng là kiểm tra AC22.
- Kịch bản gửi thẳng WebSocket bằng thư viện `ws` (có chỉnh header `Origin`) cho các tiêu chí phía server.
- Chế độ khách: không `.env`. Chế độ đăng nhập: shell chạy với `VITE_SUPABASE_URL=http://localhost:9999 VITE_SUPABASE_ANON_KEY=dummy`, mock mạng bằng Playwright route (không phải Supabase thật).
- Kịch bản nằm ngoài repo (thư mục scratchpad). Ảnh: `/tmp/chess-qa/*.png`.
- Tôi có thêm 2 file test (không đổi mã app): `apps/chess-server/src/room-logic.qa.test.ts` (luật 50 nước, stalemate, alarm) và `apps/game-chess/src/pieces.qa.test.ts` (chiều cao quân, thời gian dựng geometry). Cả hai đang pass.

## Gates

| Lệnh                | Kết quả                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| `pnpm lint`         | pass                                                                                 |
| `pnpm format:check` | pass                                                                                 |
| `pnpm typecheck`    | pass (9/9)                                                                           |
| `pnpm test`         | pass (6/6 package; chess-server 19 test, game-chess 15 test, kể cả test QA thêm vào) |
| `pnpm build`        | pass (5/5)                                                                           |

Lần chạy cuối sau khi thêm test QA đã chạy lại typecheck/test; build lấy một phần từ turbo cache.

## Acceptance criteria

| #   | Kết quả         | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | pass            | `pnpm dev` có đủ 6 task (xem ghi chú trên). Manifest có "Chess", `/games/chess` mở được. Diff shell ngoài manifest chỉ là dòng `auth:login` trong `Play.tsx`.                                                                                                                                                                                                                                                                           |
| 2   | pass            | Sảnh mặc định 10+0 + Ngẫu nhiên. Chọn 5+0 + Đen rồi tải lại: giữ lựa chọn. "Vào" disabled khi chưa đủ 6 ký tự; ô nhập tự lọc ký tự ngoài bảng chữ (gõ `ab12` ra `AB2`, vì `1` không nằm trong bảng).                                                                                                                                                                                                                                    |
| 3   | pass            | Tạo phòng mất 1090 ms. Mã đúng bảng chữ, URL `?room=<mã>`, "Sao chép link" chép đúng `http://localhost:5173/games/chess?room=<mã>`, nút đổi "Đã sao chép" rồi trở lại sau ~2 s.                                                                                                                                                                                                                                                         |
| 4   | pass            | Mở link ở context thứ hai: vào ván ngay, mỗi bên có màu mình ở phía gần (ảnh `03-playing-*`, `82-m-*`), Trắng đi trước. 30 lần tạo "random" qua API: 18 trắng, 12 đen, 30 mã khác nhau, đúng định dạng.                                                                                                                                                                                                                                 |
| 5   | pass            | Nhập mã chữ thường vào đúng phòng. Mã sai `ZZZZZZ`: "Phòng không tồn tại hoặc đã hết hạn." (ảnh `100-notfound`). Context thứ ba mở link phòng đủ người: "Phòng đã đủ 2 người." (ảnh `101-full`); "Về sảnh" về `/games/chess`.                                                                                                                                                                                                           |
| 6   | pass            | Chọn quân hiện chấm và vòng ăn quân (ảnh `10-*`, `20-*`). Độ trễ UI-tới-UI giữa hai máy: 12 ms (localhost, nên chưa đại diện cho mạng thật).                                                                                                                                                                                                                                                                                            |
| 7   | pass            | Qua UI, thấy đúng ở cả hai máy (danh sách nước đi và ảnh): bắt tốt qua đường `exd6`, nhập thành Trắng `O-O-O` và Đen `O-O`, phong cấp ra Hậu, Xe, Tượng, Mã (`bxa8=Q/R/B/N`). Qua WebSocket thêm: nhập thành `O-O` Trắng và `O-O-O` hai bên. Hộp phong cấp: Hậu được focus sẵn, Esc đóng hộp (nước chưa đi).                                                                                                                            |
| 8   | pass            | Gửi thẳng WS: Đen đi trước, `reject not-your-turn`; `e2e5` `illegal`; `ply` sai `stale`; `uci` rác/object `illegal`; chưa `hello` thì `error bad-message` + đóng. `moves` hai bên giữ `[]`.                                                                                                                                                                                                                                             |
| 9   | pass (một phần) | Qua UI + server: chiếu hết ("Bạn thắng!/Bạn thua", "Chiếu hết · 2 nước"), stalemate ("Hết nước đi (stalemate)"), lặp 3 lần (WS). Luật 50 nước: test mới ở `room-logic.qa.test.ts`, kết thúc đúng ở nước thứ 100, không hòa sớm. Không đủ quân tự động: chỉ đọc code (`isInsufficientMaterial`), chưa có ca chạy.                                                                                                                        |
| 10  | pass (có lưu ý) | Đồng hồ không chạy trước nước đầu của Đen (clock `turnStartedAt: null`). 15+10: cộng đúng 10 s (đo 907878 ms = 900000 + 10000 − 2122). Hai máy hiển thị giống hệt ở 6 mốc lấy mẫu liên tiếp, 3 lần đo. Dưới 20 s hiện `0:04.1` và nền đỏ (ảnh `31-timeout-A`). Độ lệch 0,3 s chỉ đo ở mức giây trên localhost (xem Not tested).                                                                                                         |
| 11  | pass            | Phòng 3+2, đóng cả hai socket sau 2 nước: lúc 150 s còn `playing`, lúc 183 s `over`, `timeout`, `whiteMs: 0`, tức alarm server chạy khi không có client. "Chỉ còn Vua thì hòa": có test logic (`room-logic.test.ts`), chưa chạy qua server thật.                                                                                                                                                                                        |
| 12  | pass            | Đóng hết socket: sau 62 s ván `over/aborted` cả khi Trắng chưa đi lẫn khi Trắng đã đi mà Đen không đi. UI hiện "Ván bị huỷ / Một bên không đi nước đầu trong 60 giây" (từ bg1: `Ván bị huỷ`). Không ai có điểm.                                                                                                                                                                                                                         |
| 13  | pass            | Xin hòa: bên kia thấy banner "Đối thủ xin hòa" + Từ chối/Đồng ý (ảnh `53-drawoffer-A`), bên mời thấy "Đã xin hòa..." disabled. Từ chối: banner mất. Có nước đi mới: banner mất. Đồng ý: "Hòa / Hai bên đồng ý hòa" ở cả hai máy.                                                                                                                                                                                                        |
| 14  | pass            | "Đầu hàng" hiện hộp "Đầu hàng ván này?" (Huỷ không làm gì); xác nhận xong cả hai máy hiện "Bạn thua / Bạn đã đầu hàng" và "Bạn thắng! / Đối thủ đầu hàng".                                                                                                                                                                                                                                                                              |
| 15  | pass (mock)     | Đăng nhập mock: thắng ván 1: đúng 1 POST `/rest/v1/scores` `{"game_id":"chess","score":1}`, thẻ hiện "+1 ván thắng đã lưu". Tải lại trang sau khi thắng: không POST thêm. Thua và hòa: không POST. Thắng ván 4: POST thứ 2. Chưa thử với Supabase thật.                                                                                                                                                                                 |
| 16  | pass            | Ván mới: bên A mời ("Đang chờ đối thủ đồng ý..."), bên B thấy lời mời + "Đồng ý"; ván 2 đổi màu, đồng hồ về 10:00, camera quay sang phía màu mới (ảnh `52-g2-A`). Sau đó đổi qua lại nhiều ván đúng.                                                                                                                                                                                                                                    |
| 17  | pass            | Cắt mạng thật (đóng socket + offline 10 s): bên rớt hiện "Đang kết nối lại...", bên kia hiện "Mất kết nối" ở thanh đối thủ; bật mạng: cả hai về bình thường, thế cờ và đồng hồ đúng, đi tiếp được. Tải lại trang giữa ván: về đúng ghế, đúng thế cờ, đồng hồ đúng.                                                                                                                                                                      |
| 18  | pass            | Offline liên tục: màn lỗi "Mất kết nối tới máy chủ." + "Thử lại"/"Về sảnh" xuất hiện sau 130 s (>2 phút). Bấm "Thử lại" khi đã có mạng: vào lại ván đúng ghế.                                                                                                                                                                                                                                                                           |
| 19  | pass (mock)     | Khách + Supabase: Sảnh có dòng "Đăng nhập để lưu số ván thắng" + nút, phòng chờ có nút; trong ván không có nút. Bấm từ phòng chờ: `/login?next=%2Fgames%2Fchess%3Froom%3D<mã>`; đăng nhập (mock) xong về đúng `/games/chess?room=<mã>`, vé ghế vẫn còn, vào lại phòng chờ đúng, tên hiện "qa.tester". Không `.env`: tạo và chơi bình thường, console không lỗi.                                                                         |
| 20  | pass            | Thoát giữa ván hỏi "Rời ván? Đồng hồ của bạn vẫn chạy..." (Ở lại / Rời ván). Thoát ở Sảnh, Phòng chờ, Kết thúc: về trang chủ ngay, không hỏi. Màn "Không hỗ trợ" và lỗi cũng có icon Thoát.                                                                                                                                                                                                                                             |
| 21  | pass (một phần) | Chuột: kéo xoay (không chọn ô: `aria-label` không có "Đang chọn" sau kéo), lăn zoom vào/ra có giới hạn, kéo dọc bị chặn ở 15° (ảnh `113-tilt-up`) và gần top ở 80°, chuột phải không pan (`114`). Nút "Đặt lại góc nhìn" và "Nhìn từ trên"/"Nhìn 3D" chạy (`70-topview`, `86-m-top-A`). Cảm ứng (một ngón, chụm hai ngón) chưa kiểm.                                                                                                    |
| 22  | pass            | Chơi cả ván chỉ bằng bàn phím: các kịch bản ở trên đều dùng phím mũi tên/Enter/Esc. Vùng `aria-live` đọc "Trắng: Tốt e4. Đến lượt bạn." và kết quả. `aria-label` canvas báo "d5, Tốt đen. Vua đang bị chiếu." Danh sách nước đi là `<ol>`. Ring focus thấy rõ ở nút Thoát/Tạo phòng/canvas (ảnh `116-focus-lobby`). Không đo bằng trình đọc màn hình thật.                                                                              |
| 23  | pass            | Chromium `--disable-3d-apis --disable-gpu`: màn "Trình duyệt hoặc thiết bị này không hỗ trợ WebGL..." + Thoát, nút Thoát chạy. Không `pageerror`; chỉ có 3 `console.error` do chính three.js in ("A WebGL context could not be created", xem Bug 6).                                                                                                                                                                                    |
| 24  | pass            | 20 lần vào/thoát qua shell (10 lần có tạo phòng): 20 context WebGL đã tạo, 20 đã lost (`forceContextLoss`); 10 WebSocket tới :8787 đều ở trạng thái CLOSED; không có cảnh báo "Too many active WebGL contexts", console sạch. Heap: 10.6 MB lên 12.7 MB sau 20 vòng (tăng chậm lại ở cuối). Số node DOM và listener tăng đều, giống Bug 4 của snake (xem Bug 4).                                                                        |
| 25  | **fail**        | 360 px: không cuộn ngang (`scrollWidth` 360), icon HUD đúng 44x44 px, nút lớn 44 px, danh sách nước đi thành một hàng cuộn ngang. Nhưng canvas chỉ 276 px và bàn cờ chiếm khoảng 80% bề rộng canvas nên ô cờ chỉ khoảng 23-30 px (3D) hay khoảng 28 px (nhìn từ trên), dưới 40 px. Xem Bug 1.                                                                                                                                           |
| 26  | pass (một phần) | Đứng yên 4 s: 0 lần gọi `requestAnimationFrame` (render theo nhu cầu đúng). Một lần render khi xoay: 60 draw call (<80) và 387.198 tam giác (<400.000, sát ngưỡng). FPS thật không đo được vì headless dùng SwiftShader (~100 ms/khung), xem Performance.                                                                                                                                                                               |
| 27  | pass (một phần) | `Origin` lạ: `POST /rooms` và WS đều 403; không có Origin vẫn cho qua. OPTIONS trả CORS đúng. Tin 3 KB: server đóng 1009. 40 tin trong 1 s: đóng 1008 "rate limit" sau 19-20 tin. Nhị phân: đóng 1009. JSON hỏng: `error bad-message` + đóng. Hết hạn 30 phút/24 giờ trả 404: chỉ có test logic (`expiresAt`), không chờ được.                                                                                                          |
| 28  | pass            | `room-logic.test.ts` có đủ mục spec liệt kê (ghế/vé, nước hợp lệ/không, sai lượt, ply cũ, đồng hồ + increment, hết giờ, hết giờ khi không đủ quân, huỷ 60 s, hòa + tự huỷ, đầu hàng, ván mới đổi màu, hết hạn). `clock.test.ts` có độ lệch giờ và định dạng. Thiếu (đã thêm bằng test QA): luật 50 nước, stalemate, `nextAlarm`. Vẫn thiếu: bắt tốt qua đường, từ chối xin hòa, không đủ quân tự động, test cho `cannotMate` với Mã+Mã. |
| 29  | pass            | Xem Gates.                                                                                                                                                                                                                                                                                                                                                                                                                              |

Tổng: 29 tiêu chí, 1 fail (#25), 8 pass một phần hoặc qua mock/ước lượng (#9, #10, #15, #19, #21, #26, #27 và #22 vì không có trình đọc màn hình thật), còn lại pass.

## Bugs

### Bug 1 (major) - Mobile 360 px: ô cờ nhỏ hơn 40 px, bàn cờ không "rộng hết khung" (AC25)

- **Steps:** mở `/games/chess` ở viewport 360x740 (có `isMobile`), tạo phòng và vào ván.
- **Expected:** bàn cờ rộng hết khung (mockup mục 17 và spec "Mobile 360 px"), ô bấm trúng dễ, >= 40 px.
- **Actual:** canvas 276x276 px (card của shell có padding ngoài + `p-4`), bàn cờ chỉ chiếm khoảng 80% bề rộng canvas ở góc 3D mặc định. Ô cờ khoảng 30 px ở hàng gần, khoảng 23 px ở hàng xa; ở chế độ "Nhìn từ trên" khoảng 28 px. Ngay cả nếu bàn lấp đầy canvas thì chỉ 34,5 px/ô, nên tiêu chí 40 px không đạt được với bề rộng 276 px. Xem `82-m-playing-A.png`, `86-m-top-A.png`. Bấm bằng ngón tay trên ô khoảng 25 px dễ chọn nhầm.
- **File:** `apps/game-chess/src/scene.ts` (khoảng cách camera, mặc định `DIST`), `apps/game-chess/src/Chess.tsx` (khung `max-w-[560px]`). Cần quyết định: kéo camera sát hơn trên màn hẹp, giảm padding, hoặc sửa tiêu chí (ví dụ >= 28 px, hoặc tính theo bàn cờ ở chế độ nhìn từ trên với camera sát).

### Bug 2 (minor) - Dựng geometry quân lâu hơn ngân sách 30 ms (spec mục Hiệu năng)

- **Steps:** test `apps/game-chess/src/pieces.qa.test.ts` (đo `createPieceGeometries(32)` trong vitest/node, 4 lần chạy).
- **Expected:** < 30 ms.
- **Actual:** lần đầu 47-62 ms, lần hai 23-30 ms. Là một long task khoảng 50-60 ms lúc mount (máy QA, node, chưa có JIT nóng; trên điện thoại sẽ chậm hơn). Chiều cao quân đúng spec (Tốt 0,79, Xe 1,00, Mã 1,28, Tượng 1,26, Hậu 1,55, Vua 1,78; chênh tối đa 0,03).
- **File:** `apps/game-chess/src/pieces.ts` (`createPieceGeometries`). Có thể tạo lười hoặc chia nhỏ qua nhiều frame, hoặc nới ngân sách.

### Bug 3 (minor) - Số tam giác mỗi khung sát ngưỡng 400.000 (AC26)

- **Steps:** đo qua hook WebGL (đếm `drawElements*`) trong lúc xoay: 387.198 tam giác, 60 draw call mỗi lần `render()` (gồm lượt vẽ bóng).
- **Expected:** < 400.000.
- **Actual:** đạt nhưng chỉ còn 3% dư địa; nếu thêm chi tiết hoặc đổi số đoạn Lathe là vượt. Không đo được fps thật (xem Performance). Spec đã có phương án dự phòng (Lathe 20 đoạn, shadow 1024).

### Bug 4 (minor, nhiều khả năng thuộc shell) - DOM node và listener tăng dần theo mỗi lần vào/thoát game

- **Steps:** lặp 20 lần: từ trang chủ vào Chess, (một nửa số lần tạo phòng), bấm Thoát. Đo `Memory.getDOMCounters` sau GC.
- **Kết quả (dev server):** node 68 lên 969, `jsEventListeners` 190 lên 250 sau 20 vòng (khoảng +45 node, +3 listener mỗi vòng). Giống số liệu của Bug 4 trong `docs/qa/snake.md` (+39 node mỗi vòng), nên khả năng cao do shell/federation ở chế độ dev, không riêng chess. Phần thuộc game thì sạch: WebGL context 20/20 đã giải phóng, WebSocket 10/10 đã đóng, không có `webglcontextlost` hay cảnh báo, heap tăng chậm lại.
- Chưa kiểm tra bản production build.

### Bug 5 (minor) - Lệch chữ so với mockup/spec

- "Chia sẻ" (phòng chờ) có class `sm:hidden`: ẩn từ 640 px dù trình duyệt có `navigator.share`. Spec mục 4 chỉ nói "chỉ khi có `navigator.share`". Không kiểm được trên máy có `navigator.share` thật (Chromium headless không có). `Chess.tsx` khoảng dòng 738.
- Thanh đối thủ rớt mạng hiện "Mất kết nối"; luồng spec mục 9 và mockup ghi "Đối thủ mất kết nối".
- Thẻ kết quả: app "Chơi khách: không lưu." (đúng spec mục 12), mockup "Chơi khách: kết quả không được lưu."; app "+1 ván thắng đã lưu" (đúng spec), mockup "+1 ván thắng". Mockup lệch spec, không cần sửa app.
- Spec mục API nói `GET /rooms/:roomId/ws` trả 404 nếu phòng không tồn tại và 426 nếu không phải WebSocket; server kiểm 426 trước khi kiểm phòng (không-WS tới phòng không tồn tại ra 426, WS tới phòng không tồn tại ra 404 như mong đợi). Mã lỗi `bad-token` của spec không bao giờ được gửi: vé sai bị coi như không có vé, ra `full` khi phòng đủ người (có test `room-logic.test.ts` chốt hành vi này).

### Bug 6 (minor, thông tin) - Esc khi hộp phong cấp mở chỉ đóng hộp, quân vẫn đang chọn; three.js in `console.error` khi không có WebGL

- Esc trên hộp phong cấp đóng hộp nhưng quân vẫn được chọn (canvas `aria-label` còn "Đang chọn b7"); bấm Esc lần hai mới bỏ chọn. Hợp lý nhưng spec mục Phong cấp chỉ nói "bấm ra ngoài thì huỷ nước đi".
- Khi WebGL tắt, console có 3 dòng `console.error` do chính three.js in trước khi game bắt lỗi và hiện màn "Không hỗ trợ". Không có lỗi chưa bắt, nên AC23 pass; chỉ là log ồn.

## Performance

Chromium headless dùng SwiftShader (render bằng CPU) nên không phản ánh GPU thật: mỗi khung khi xoay mất ~100 ms. Các con số sau là chắc chắn, còn fps thì không.

| Chỉ số                                        | Ngân sách (spec)        | Đo được                                                                                          |
| --------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------ |
| rAF khi đứng yên (4 s)                        | 0 (render theo nhu cầu) | 0 lần gọi                                                                                        |
| Draw call mỗi `render()` (gồm lượt vẽ bóng)   | < 80                    | 60                                                                                               |
| Tam giác mỗi `render()` (gồm lượt vẽ bóng)    | < 400.000               | 387.198 (sát ngưỡng)                                                                             |
| Dựng geometry quân                            | < 30 ms                 | 47-62 ms lần đầu, 23-30 ms lần sau (Bug 2)                                                       |
| FPS khi xoay (>= 60 laptop, >= 45 điện thoại) | 60 / 45                 | Không đo được: 23 fps, p95 117 ms, trung bình 100 ms/khung dưới SwiftShader. Không kết luận được |
| Long task khi xoay (> 50 ms)                  | 0                       | Nhiều (mỗi `render()` ~80-160 ms), do SwiftShader, không kết luận được                           |
| Long task lúc mở game                         | không có > 50 ms        | Có 1 task 1653 ms ở lần tải đầu (compile shader SwiftShader + tải remote), không kết luận được   |
| WebGL context sau 20 lần mở-thoát             | 0 còn sống              | 20/20 lost                                                                                       |
| WebSocket sau 20 lần mở-thoát                 | 0 còn mở                | 10/10 CLOSED                                                                                     |
| Heap sau 20 lần mở-thoát                      | không tăng dần          | 10,6 lên 12,7 MB (tăng chậm lại)                                                                 |
| DOM node sau 20 lần                           | không tăng dần          | 68 lên 969 (cùng mức với snake, xem Bug 4)                                                       |
| Độ trễ nước đi A tới B                        | < 500 ms                | 12 ms (localhost)                                                                                |
| Tạo phòng                                     | < 2 s                   | 1,09 s                                                                                           |

## UI differences

Mockup cần Tailwind CDN (bị chặn) nên tôi không dựng lại mockup để chụp cạnh nhau; so sánh bằng cách đọc chữ trong `chess.html` và đối chiếu với từng trạng thái chụp ở app, cộng với ảnh bộ quân `docs/design/chess-3d/*.png`.

| State          | Mockup                                                          | App                                                                                                                                                                                                                |
| -------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sảnh           | 4 ô thời gian, 3 ô màu, ô nhập mã, bàn cờ xoay nền              | Giống (ảnh `01-lobby`), ô thời gian có thêm nhãn "Chớp"/"Nhanh". Bàn cờ nền hiện nhỏ ở giữa (cần xem có xoay chậm không: chưa kiểm)                                                                                |
| Phòng chờ      | Thẻ nổi giữa bàn, mã chữ lớn, link + "Sao chép link", Huỷ phòng | Giống (ảnh `02-waiting`). Hộp link cắt chữ (`http://localhos...`), hợp lý                                                                                                                                          |
| Đang chơi      | Thanh đối thủ, bàn, thanh mình, nút, danh sách nước đi          | Giống (ảnh `03-playing-*`). Đồng hồ bên đang đi nền `primary`                                                                                                                                                      |
| Bộ quân 3D     | `chess-pieces.html` (Staunton, Mã có bờm, Tượng khe chéo, v.v.) | Khớp: Xe có răng quạt, Mã đầu ngựa nghiêng có bờm răng cưa + mắt, Tượng có đường khắc chéo + hạt, Hậu 8 bi trên vành, Vua có chữ thập (ảnh `60-zoom-A/B`). Quân đen đối mặt với người cầm Đen. Chiều cao đúng spec |
| Phong cấp      | Hộp 4 quân trên cột ô phong cấp                                 | Hộp dọc 4 mục (Hậu, Xe, Tượng, Mã) dùng ký tự Unicode `♛♜♝♞`, không phải hình 3D hay hình quân màu (ảnh `20-promo-box`)                                                                                            |
| Vua bị chiếu   | Ô đỏ phát sáng tròn                                             | Có quầng đỏ dưới Vua nhưng nhỏ và nhạt (ảnh `121-check-B`)                                                                                                                                                         |
| Đồng hồ < 20 s | `0:14.3`, màu destructive                                       | `0:04.1`, nền đỏ (ảnh `31-timeout-A`), đúng                                                                                                                                                                        |
| Xin hòa        | Banner trên bàn + Từ chối/Đồng ý                                | Giống (ảnh `53-drawoffer-A`)                                                                                                                                                                                       |
| Hộp xác nhận   | "Đầu hàng ván này?", "Rời ván?"                                 | Có thêm câu "Mở lại link phòng để quay lại." ở hộp rời ván                                                                                                                                                         |
| Kết thúc       | "Bạn thắng!"/thua/hòa, lý do, nút Ván mới + Về sảnh             | Giống (ảnh `50-mate-B`); thẻ nằm sát đáy bàn, che hàng quân gần. Lời mời ván mới hiện "Đối thủ muốn chơi ván mới (đổi màu)." + Đồng ý                                                                              |
| Lỗi            | Thẻ giữa vùng bàn + nút                                         | Giống (ảnh `101-full`)                                                                                                                                                                                             |
| Không hỗ trợ   | Thông báo + Thoát                                               | Giống (ảnh `120-unsupported`)                                                                                                                                                                                      |
| Mobile 360     | Bàn rộng hết khung, một hàng nước đi cuộn ngang                 | Nước đi một hàng cuộn ngang đúng; bàn chỉ 276 px, nhỏ hơn mockup (Bug 1)                                                                                                                                           |
| Focus bàn phím | Ring `ring` ở nút và ô trỏ                                      | Có ring ở nút/canvas và viền ô trỏ. Không có lỗi ring như snake                                                                                                                                                    |

## Not tested

- **GPU/fps thật:** không có GPU trong môi trường QA; fps, long task khi xoay, độ trễ khung trên điện thoại tầm trung đều chưa đo được. Cần Kam đo trên máy thật.
- **Cảm ứng thật** (xoay một ngón, chụm hai ngón, bấm ô bằng ngón tay) và thiết bị iOS/Android: chỉ có giả lập viewport mobile, không chạy cử chỉ cảm ứng.
- **Supabase thật:** đăng nhập, `score:submit` và bảng `scores` chỉ test với mock `localhost:9999` (đúng một POST khi thắng).
- **Hết hạn phòng** (30 phút chờ/xong, 24 giờ) và alarm xoá storage (`deleteAll`): chỉ có test logic `expiresAt`, không chờ được; không kiểm "phòng hết hạn trả 404" bằng server thật.
- **Hết giờ khi đối thủ chỉ còn Vua → hòa, và "không đủ quân" tự động:** chỉ test logic (có test `timeoutResult`/`cannotMate`), chưa chạy qua server.
- **Độ lệch giờ giữa hai máy <= 0,3 s:** chỉ so hiển thị theo giây trên localhost (độ lệch giờ thật 0 ms), chưa thử với trễ mạng hoặc đồng hồ máy lệch. Đọc code: `createOffsetTracker` lấy trung vị 5 mẫu, `pong` bù nửa RTT.
- **Hộp phong cấp "bấm ra ngoài thì huỷ":** chỉ thử Esc và bấm ngoài khung game (không huỷ); chưa bấm lên vùng phủ "Huỷ nước đi" bên trong bàn.
- **Trình đọc màn hình thật** (NVDA/VoiceOver) cho vùng `aria-live`; chỉ kiểm nội dung `aria-live` và `aria-label`.
- **Trình duyệt khác** (Firefox, Safari), cửa sổ ẩn danh thật (dùng context riêng biệt thay thế, tương đương), tab nền/tắt màn hình.
- **Bản production** (CORS qua `public/_headers`, hai Worker Cloudflare, free plan Durable Objects): không deploy được.
- **Nút "Chia sẻ"** khi `navigator.share` có sẵn.
- **Đối thủ rớt mạng ngay lúc đang mời ván mới/xin hòa** và các tổ hợp hiếm khác.
- Một số lần chạy đầu của kịch bản tự động bị sai do chạy hai trình duyệt cùng lúc quá tải CPU (Enter bấm trước khi React cập nhật `keyRef`); tôi đã chạy lại tuần tự. Người dùng thật khó gặp, nhưng nếu bấm phím cực nhanh liền sau phím mũi tên thì Enter có thể dùng ô trỏ cũ (`keyRef` cập nhật trong `useEffect`, `Chess.tsx` khoảng dòng 520).
