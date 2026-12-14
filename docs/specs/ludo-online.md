# Cờ cá ngựa online (2-4 người)

Status: approved (Kam duyệt 2026-12-14) Mockup: chưa có (designer vẽ sau khi spec được duyệt: `docs/design/ludo-online.html`)

Phụ thuộc: `docs/specs/ludo.md` (bản 1 chơi chung máy và với máy, đã merge). Spec này chỉ thêm chế độ online, không đổi luật.

## Problem and goal

- **Vì sao:** bản 1 chỉ chơi một máy. Kam muốn chơi cờ cá ngựa với bạn bè qua mạng, giống cách Chess và Cờ tướng đã có.
- **Mục tiêu:**
  - Nút **Chơi online** ở Sảnh: tạo phòng có mã hoặc nhập mã để vào phòng.
  - Phòng tối đa **4 người**. Có bao nhiêu người thì có bấy nhiêu ghế; **không có chọn Người/Máy**, mỗi người vào phòng là một ghế.
  - Server là người **đổ xúc xắc và kiểm tra nước đi** (client không thể gian lận); luật dùng đúng engine của bản 1.
  - Mất kết nối hoặc hết giờ không làm kẹt cả bàn.
- **Ngoài phạm vi (Kam: bỏ qua):** chat, emoji, người xem ván, xếp hạng Elo, ván lại (rematch), tự chọn màu ghế, điểm cho ván online.
- **Giữ nguyên:** chế độ chơi chung máy và với máy của bản 1.

## Quyết định của Kam (14/12/2026)

1. Luật hiện tại là bản cuối (đá khi đi qua hoặc dừng, không ô an toàn, ô xuất phát có quân mình thì không ra thêm quân).
2. Dùng chung Worker `playground-chess-server` (thêm class Durable Object mới, không sửa code Chess/Cờ tướng).
3. Tạo phòng có mã để bạn bè nhập vào (giống Chess).
4. Phòng tối đa 4 người, số ghế = số người, không chọn Người/Máy.
5. Màu ghế tự xếp theo thứ tự vào phòng (chủ phòng là Đỏ); camera mỗi người quay về ghế của mình.
6. Mỗi lần đổ hoặc đi quân có **30 giây**; hết giờ coi như người chơi không đi; **quá 5 lần** (liên tiếp) thì coi như rời bàn.
7. Mất kết nối: giữ chỗ **60 giây** rồi máy thay.
8. Khách (chưa đăng nhập) được chơi online.
9. **Không tính điểm** cho ván online (không emit `score:submit`).
10. Giữ chế độ offline, thêm nút "Chơi online" ở Sảnh.
11. Bỏ qua chat, xem ván, Elo.
12. **Tên hiển thị:** người đã đăng nhập dùng phần email trước `@` (ví dụ `user1@gmail.com` thành `user1`) làm tên ghế, thay cho các chữ như "Bạn", "Xanh lá"; khách tự đặt tên trước khi vào phòng, để trống thì "Khách" kèm 4 chữ số ngẫu nhiên.

## Business flow

1. **Sảnh → Chơi online** → chọn **Tạo phòng** (tên lấy theo quyết định 12) hoặc **Vào phòng** (nhập mã 6 ký tự, hoặc mở link `?room=MÃ`).
2. **Phòng chờ** (`waiting`): hiện mã phòng + nút sao chép link, danh sách người (tên, trạng thái kết nối), thứ tự vào. Chủ phòng (người tạo) có nút **Bắt đầu**, bật khi có **từ 2 người**. Phòng đầy 4 người thì người thứ 5 nhận lỗi "Phòng đầy". Ai cũng có nút **Rời phòng**.
3. **Bắt đầu:** server gán màu theo thứ tự vào (chủ phòng Đỏ): 2 người = Đỏ và Vàng, 3 người = Đỏ, Xanh lá, Vàng, 4 người = đủ 4 màu (cùng quy ước bản 1). Sau khi bắt đầu không ai vào thêm được, chỉ người đã có ghế vào lại được.
4. **Đang chơi:** theo vòng chơi của bản 1. Người đến lượt bấm **Đổ xúc xắc** (popup giữa bàn như bản 1), server đổ và phát kết quả cho mọi người; người đó chọn quân (bấm quân, ô đến hoặc nút "Quân đi được"). Mọi người xem cùng hoạt ảnh. Có đồng hồ đếm ngược 30 giây cho người đến lượt.
5. **Kết thúc:** có người đưa đủ 4 quân về đích thì ván dừng, mọi người thấy màn kết quả (người thắng); nút **Thoát** về Sảnh. Phòng bị xoá sau 30 phút.
6. Tải lại trang hoặc mất mạng giữa ván: client tự nối lại bằng `seatToken` lưu trong `localStorage` và nhận lại trạng thái.

## Rules and logic

- **Luật chơi:** y hệt `docs/specs/ludo.md` (engine dùng chung, xem Tech decisions). Ba lần 6 liên tiếp, đổ thêm, qua lượt khi không có nước đi đều do engine xử lý trên server.
- **Xúc xắc:** server đổ bằng `rollDie()` (`crypto.getRandomValues`). Client chỉ gửi yêu cầu đổ.
- **Đồng hồ lượt:** mỗi bước (đổ, hoặc chọn quân sau khi đã đổ) có hạn chót `deadline = lúc đến bước + 30 giây + 2 giây bù hoạt ảnh`. Hết hạn:
  - Đang chờ đổ: lượt bị bỏ (qua ghế kế, chuỗi đổ thêm mất).
  - Đang chờ chọn quân (đã đổ): coi như không đi, qua ghế kế.
  - Mỗi lần hết giờ tăng bộ đếm `timeouts` của ghế; **bất kỳ hành động nào của người đó** (đổ hoặc đi quân) đặt lại về 0. Khi `timeouts` **vượt 5** (lần hết giờ liên tiếp thứ 6) thì ghế đó **rời bàn**: máy thay (cùng cơ chế mục dưới).
- **Mất kết nối:** ghế hiện "mất kết nối". Nếu không nối lại trong **60 giây** thì **máy (mức Vừa) thay hẳn** ghế đó cho tới hết ván (đặt `seat.kind = "medium"` trong `GameState`); người đó vào lại sau đó chỉ thấy thông báo "Máy đã chơi thay bạn" và không lấy lại ghế. Trong 60 giây đó, đồng hồ lượt vẫn chạy (ghế đến lượt vẫn có thể bị hết giờ).
- **Máy thay chạy trên server:** dùng `chooseMove(state, "medium")`; cách nhau tối thiểu 1,5 giây giữa hai hành động liên tiếp để client kịp chạy hoạt ảnh (0,7 giây trước khi đổ, 0,5 giây trước khi đi như bản 1, cộng thời gian hoạt ảnh).
- **Không còn người thật:** nếu mọi ghế người đã được máy thay thì ván kết thúc (`aborted`), phòng bị xoá sau 30 phút.
- **Phòng chờ:** chủ phòng rời thì quyền chủ phòng chuyển cho người vào sớm nhất còn lại; phòng trống thì bị xoá sau 30 phút (`WAITING_TTL_MS`).
- **Điểm:** không có. Client online **không** emit `score:submit`.
- **Tên hiển thị:** client gửi `name` trong `hello`; server làm sạch (cắt khoảng trắng, bỏ ký tự điều khiển, tối đa 16 ký tự, rỗng thì "Khách"). Tên chỉ để hiển thị, **không** dùng để xác thực. Ghế do máy thay hiện "Máy" kèm tên màu. Trong chế độ offline giữ như bản 1 (ghế Đỏ hiện phần email trước `@` hoặc "Bạn" cho khách).
- **Camera:** mỗi client dùng `focusSeat(màu của mình)` mỗi khi đến lượt mình và lúc vào ván; không tự xoay theo ghế người khác.

## Screens and states

Designer vẽ `docs/design/ludo-online.html` sau khi spec được duyệt. Các màn cần có:

1. **Sảnh** có nút **Chơi online** (cạnh Bắt đầu và Xem luật).
2. **Chơi online:** hai lựa chọn Tạo phòng / Vào phòng (ô nhập mã), trạng thái "Đang kết nối", lỗi "Không tìm thấy phòng", "Phòng đầy", "Ván đã bắt đầu".
3. **Phòng chờ:** mã phòng, nút sao chép link, danh sách người (tên, chấm trạng thái), Bắt đầu (chủ phòng, cần từ 2 người), Rời phòng.
4. **Đang chơi online:** như bản 1 cộng đồng hồ đếm ngược ở ghế đang đến lượt, trạng thái "mất kết nối" và "máy thay" cạnh tên ghế, banner "Đang nối lại…" khi mất mạng.
5. **Kết quả:** người thắng, nút Thoát (không có điểm, không có rematch).

## Data and contract

- **`GameContext`:** dùng `ctx.user.email` (cắt trước `@`) để lấy tên; không gọi Supabase; không đổi `packages/sdk`. Online **không** dùng `score:submit` (chỉ dùng `game:exit`, `auth:login` như bản 1).
- **HTTP** (cùng Worker, tiền tố `/ludo`, theo mẫu `/xiangqi`):
  - `POST /ludo/rooms` body `{ name }` → `201 { roomId, seatToken }`.
  - `GET /ludo/rooms/:id` → `200 { exists: true }` hoặc `404`.
  - `GET /ludo/rooms/:id/ws` (WebSocket) → Durable Object `LudoRoom`.
- **WebSocket, client → server** (`packages/ludo-protocol`):
  - `{ type: "hello"; seatToken?: string; name: string }`
  - `{ type: "start" }` (chỉ chủ phòng)
  - `{ type: "roll"; seq: number }`
  - `{ type: "move"; seq: number; piece: number }`
  - `{ type: "leave" }`
  - `{ type: "ping"; t: number }`
  - `seq` là số thứ tự cập nhật mới nhất client đã thấy; lệch thì server từ chối `stale`.
- **WebSocket, server → client:**
  - `{ type: "welcome"; seatToken: string; you: number }` (chỉ số người trong phòng)
  - `{ type: "state"; ...RoomState }` (ảnh chụp đầy đủ, gửi khi vào/nối lại và sau mỗi thay đổi)
  - `{ type: "update"; seq: number; events: Event[]; state: RoomState }` (các sự kiện của engine để client chạy hoạt ảnh theo thứ tự, kèm trạng thái cuối)
  - `{ type: "reject"; reason: "illegal" | "not-your-turn" | "stale" | "not-playing"; seq: number }`
  - `{ type: "error"; code: "not-found" | "full" | "started" | "bad-token" | "replaced" | "bad-message" }`
  - `{ type: "pong"; t: number; serverNow: number }`
- **`RoomState`:** `roomId`, `status` (`waiting | playing | over`), `players[]` (`name`, `connected`, `host`, `seat` là chỉ số ghế trong `game` hoặc `null` ở phòng chờ, `replacedByBot`), `game: GameState | null` (engine, không có thông tin ẩn), `deadline` (ms theo giờ server, `null` khi không có đồng hồ), `timeouts[]`, `seq`, `serverNow`.
- **Giới hạn** (theo `chess-protocol`): tin nhắn tối đa 2 KB, 20 tin/giây/kết nối, `seatToken` ngẫu nhiên 128 bit. Mã phòng dùng lại `ROOM_ID_ALPHABET`, `normalizeRoomId`, `isRoomId` của `chess-protocol`.
- **localStorage:** `playground:ludo:online:<roomId>` giữ `seatToken` để nối lại.
- **Biến môi trường:** dùng lại `VITE_CHESS_SERVER_URL` (cùng server); mặc định dev `http://localhost:8787`.

## Tech decisions

- **Một nguồn luật:** chuyển `apps/game-ludo/src/engine/{board,rules,bot,dice}.ts` (và test) sang package mới **`packages/ludo-engine`** (TypeScript thuần, export raw TS giống `packages/xiangqi`). `store.ts` (localStorage) ở lại trong `game-ludo`. Cả `game-ludo` và `chess-server` import từ package này. Việc di chuyển này là PR đầu tiên và không đổi hành vi.
- **`packages/ludo-protocol`:** kiểu tin nhắn và hằng số ở trên (không dùng lại `ClientMessage` của `chess-protocol` vì nó gắn với 2 màu, nước UCI và đồng hồ).
- **Server (`apps/chess-server`):** thêm file mới `ludo-room.ts` (Durable Object `LudoRoom`, WebSocket Hibernation, lưu `Room` trong storage) và `ludo-logic.ts` (hàm thuần, có test: tạo phòng, vào, bắt đầu, đổ, đi, hết giờ, máy thay). Sửa `index.ts` để thêm nhánh `/ludo/...` (không đụng nhánh Chess/Cờ tướng), `wrangler.jsonc` thêm binding `LUDO_ROOMS`, migration `v3` (`new_sqlite_classes: ["LudoRoom"]`) và origin `http://localhost:5179` vào `ALLOWED_ORIGINS`. Code Chess/Cờ tướng (`room*.ts`, `xiangqi-*.ts`) **không đổi**.
- **Đồng hồ và máy thay:** dùng `ctx.storage.setAlarm` một báo thức tại thời điểm gần nhất cần xử lý (hết giờ lượt, hết 60 giây mất kết nối, lượt của máy, hết hạn phòng), theo mẫu `nextAlarm(room)` của Chess.
- **Client (`apps/game-ludo`):** thêm `OnlineService` (WebSocket, nối lại có backoff, theo dõi lệch giờ server giống `createOffsetTracker` của Chess nhưng chép riêng vì game không import nhau) và màn Chơi online / Phòng chờ. `LudoComponent` tách phần "chạy ván" thành hai nguồn: **local** (như bản 1) và **online** (nhận `update`, xếp hàng sự kiện rồi chạy hoạt ảnh tuần tự bằng `LudoScene`, sau đó đồng bộ theo `state`). Bỏ giả định "ghế Đỏ = bạn": dùng `mySeat` cho tên, camera, quyền đổ và chọn quân.
- **Không đổi:** `apps/shell`, `packages/sdk`, `packages/ui`, `turbo.json`, `federation shared`.
- **Triển khai:** deploy `playground-chess-server` **trước** (có migration `v3`), rồi deploy `playground-ludo`. Lỗi deploy Worker chung có thể ảnh hưởng Chess và Cờ tướng, nên chạy đủ test của `chess-server` trước khi deploy.
- **Kế hoạch PR:** (1) tách `ludo-engine` + `ludo-protocol` (không đổi hành vi); (2) server `LudoRoom` + test; (3) giao diện online sau khi designer có mockup; QA ở `docs/qa/ludo-online.md`.

## Acceptance criteria

Server (test vitest trên `ludo-logic.ts`):

1. Tạo phòng có chủ phòng; vào tối đa 4 người, người thứ 5 nhận `full`; `start` chỉ chủ phòng được và cần từ 2 người; gán màu 2/3/4 người đúng quy ước.
2. Server đổ xúc xắc (client không gửi được giá trị); `roll`/`move` sai lượt, sai pha hoặc `seq` cũ bị `reject`.
3. Hết 30 giây (cộng 2 giây bù): lượt bị bỏ đúng như mô tả ở cả hai pha; bộ đếm `timeouts` tăng và đặt lại khi người đó hành động; lần thứ 6 liên tiếp thì máy thay.
4. Mất kết nối: vào lại trong 60 giây lấy lại ghế bằng `seatToken`; quá 60 giây thì máy thay và người đó nhận `replaced`.
5. Máy thay chọn nước hợp lệ qua `chooseMove`, cách nhau tối thiểu 1,5 giây; mọi ghế người đã được máy thay thì ván `aborted`.
6. Tên được làm sạch (độ dài, ký tự điều khiển); `seatToken` sai nhận `bad-token`; không có thông tin riêng tư nào bị lộ (mọi dữ liệu ván đều công khai).
7. Ván kết thúc khi có người đủ 4 quân; không phát `score:submit`.

Client và tích hợp:

8. Hai trình duyệt (một đã đăng nhập, một khách) tạo phòng, vào, bắt đầu và chơi hết ván trong shell thật qua `wrangler dev` (cổng 8787) + `pnpm dev`; tên ghế là phần email trước `@`, tên khách tự đặt, và "Khách 1234" khi khách để trống.
9. Mỗi client thấy cùng kết quả xúc xắc, cùng hoạt ảnh đi quân và đá quân; camera luôn nhìn từ ghế của mình.
10. Tải lại trang giữa ván: tự nối lại và thấy đúng thế cờ, lượt và đồng hồ; rút mạng 10 giây rồi nối lại không mất ghế.
11. Đồng hồ đếm ngược hiển thị khớp với server (lệch dưới 1 giây).
12. Chế độ offline của bản 1 không đổi (test engine cũ vẫn xanh sau khi chuyển package; `pnpm lint`, `format:check`, `typecheck`, `test`, `build` xanh toàn repo, `chess-server` không đổi hành vi Chess và Cờ tướng).
13. Mở/thoát nhiều lần: đóng WebSocket, huỷ timer, không rò listener (như AC 2 và 23 của bản 1).

## Giả định đã được Kam xác nhận (2026-12-14)

Mục 1 đến 4 đồng ý nguyên văn; mục 5 được sửa như bên dưới:

1. **"Quá 5 lần" hết giờ:** hiểu là lần hết giờ **liên tiếp thứ 6** mới rời bàn (5 lần đầu chỉ bị bỏ lượt). Phương án khác: rời bàn ngay ở lần thứ 5.
2. **Rời bàn và mất kết nối** cùng kết quả: máy (Vừa) thay hẳn tới hết ván, người đó **không** lấy lại ghế sau khi máy đã thay.
3. **Bắt đầu ván:** chủ phòng bấm **Bắt đầu** (cần từ 2 người), không tự bắt đầu khi đủ người.
4. **Không có ván lại:** sau khi ván kết thúc, mọi người thoát về Sảnh và tạo phòng mới nếu muốn chơi tiếp.
5. **Tên khách:** trước khi tạo hoặc vào phòng, khách **tự đặt tên** (ô nhập tên giống các game khác, tối đa 16 ký tự). Để trống thì dùng "Khách" kèm 4 chữ số ngẫu nhiên. Người đã đăng nhập không phải nhập, dùng phần email trước `@`. Trùng tên vẫn được (phân biệt bằng màu ghế).
