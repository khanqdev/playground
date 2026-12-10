# Chess: cờ vua 3D online

Status: approved Mockup: docs/design/chess.html

## Problem and goal

- **Vì sao:** game đầu tiên của playground có **nhiều người chơi qua mạng** và có **backend riêng**. Kiểm tra: một remote 3D (three.js, như game Đua xe) nói chuyện thời gian thực với một Cloudflare Worker + Durable Object qua WebSocket, server là nguồn sự thật.
- **Cho ai:** hai người chơi ở hai máy khác nhau (desktop hoặc điện thoại/tablet), khách hoặc đã đăng nhập.
- **Mục tiêu (MVP):** người A tạo phòng, gửi link mời cho người B; B mở link là vào ván. Hai người chơi cờ vua đủ luật trên bàn cờ 3D xoay được, có đồng hồ, đầu hàng, xin hòa, ván mới (đổi màu), tự kết nối lại khi rớt mạng. Thắng được 1 điểm gửi về shell qua `score:submit`.
- **Ngoài phạm vi (để sau):** ghép cặp ngẫu nhiên, người xem, chat, xếp hạng/Elo, lịch sử ván và xuất PGN, chơi với máy, premove, kéo thả quân (MVP chỉ bấm chọn rồi bấm ô đích), âm thanh, đổi bộ quân/bàn cờ, file model 3D (`.glb`), dark mode riêng, xác thực danh tính qua Supabase ở server.
- **Thay đổi ngoài game:**
  1. App mới `apps/chess-server` (Worker + Durable Object) và package `packages/chess-protocol` (kiểu tin nhắn dùng chung).
  2. Shell: `auth:login` giữ query string khi quay lại (`/games/chess?room=K7P2QX`), một dòng trong `Play.tsx`. Lý do: khách bấm Đăng nhập từ phòng chờ phải quay lại đúng phòng.
  3. Thêm game vào hai file manifest.

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/chess] --> W{Tạo được WebGL?}
  W -- không --> U[Màn Không hỗ trợ + nút Thoát]
  W -- có --> Q{URL có ?room=?}
  Q -- không --> L[Sảnh: Tạo phòng / Vào bằng mã]
  L -- Tạo phòng: chọn thời gian + màu --> C[POST /rooms -> mã phòng + vé ghế]
  C --> WT[Phòng chờ: link mời, nút Sao chép, đợi đối thủ]
  L -- nhập mã 6 ký tự --> J
  Q -- có --> J[Mở WebSocket tới phòng]
  J -- phòng không tồn tại / hết hạn --> E1[Lỗi: Phòng không tồn tại + về Sảnh]
  J -- phòng đủ 2 người, không có vé --> E2[Lỗi: Phòng đã đủ người + về Sảnh]
  J -- có vé ghế hoặc còn ghế trống --> S{Trạng thái phòng}
  S -- waiting --> WT
  WT -- đối thủ vào --> P[Đang chơi]
  S -- playing --> P
  P -- đi quân hợp lệ --> P
  P -- chiếu hết / hết giờ / đầu hàng / hòa / huỷ --> O[Kết thúc ván]
  P -- rớt mạng --> R[Đang kết nối lại, bàn cờ khoá]
  R -- nối lại OK --> P
  R -- thử quá 2 phút --> E3[Lỗi: Mất kết nối + nút Thử lại]
  O -- thắng và đã đăng nhập --> SS[emit score:submit score 1]
  O -- Ván mới, cả hai đồng ý --> P
  O -- Về sảnh --> L
  WT & L -- khách có Supabase: Đăng nhập --> AL[emit auth:login, quay lại đúng URL]
  L & WT & P & O & U -- icon Thoát --> X[emit game:exit]
```

1. Shell tải remote `chess`, gọi `mount(el, ctx)`. Game tạo `WebGLRenderer`; lỗi thì hiện màn **Không hỗ trợ**.
2. Game đọc `?room=` trong `window.location.search` (shell không cần biết). Không có thì hiện **Sảnh**.
3. **Tạo phòng:** người chơi chọn thời gian (3+2, 5+0, **10+0 mặc định**, 15+10) và màu (Trắng, Đen, **Ngẫu nhiên mặc định**), bấm "Tạo phòng". Game gọi `POST /rooms`, nhận `roomId` và `seatToken`, lưu vé vào `localStorage`, đổi URL bằng `history.replaceState` thành `/games/chess?room=<id>` (không làm shell mount lại), rồi mở WebSocket.
4. **Phòng chờ:** hiện mã phòng, link mời đầy đủ, nút "Sao chép link" (và "Chia sẻ" qua `navigator.share` nếu trình duyệt có), thời gian và màu đã chọn. Bàn cờ 3D hiện ở thế khởi đầu, xoay từ phía màu của mình, chưa đi được.
5. **Vào phòng:** người B mở link (hoặc nhập mã ở Sảnh). Server cấp ghế còn lại và trả `seatToken`. Ván bắt đầu ngay khi đủ hai người. Người thứ ba mở link: "Phòng đã đủ người".
6. **Đang chơi:** Trắng đi trước. Người chơi bấm vào quân của mình (đến lượt), các ô đi được hiện chấm; bấm ô đích để đi. Client kiểm tra bằng chess.js, hiển thị ngay (lạc quan), gửi nước lên server. Server kiểm tra lại, lưu, phát cho cả hai. Server từ chối thì client trả quân về và hiện thông báo ngắn.
7. **Kết thúc ván** khi: chiếu hết, hết giờ, đầu hàng, hai bên đồng ý hòa, hòa tự động (hết nước đi, không đủ quân chiếu hết, lặp lại 3 lần, luật 50 nước), hoặc **huỷ** (một bên không đi nước đầu trong 60 s). Người thắng (đã đăng nhập) emit `score:submit` `{ score: 1 }` đúng một lần; hòa, thua, huỷ không emit.
8. **Ván mới:** sau khi kết thúc, một bên bấm "Ván mới", bên kia thấy lời mời và bấm "Đồng ý". Ván mới cùng phòng, cùng thời gian, **đổi màu**.
9. **Rớt mạng:** client tự nối lại (1 s, 2 s, 4 s, ... tối đa 10 s một lần), gửi lại vé ghế, nhận lại toàn bộ trạng thái. Trong lúc đó bàn cờ khoá, hiện "Đang kết nối lại...". Đồng hồ trên server **vẫn chạy**. Đối thủ thấy "Đối thủ mất kết nối". Sau 2 phút không nối lại được: màn lỗi với nút "Thử lại".
10. **Khách / Đăng nhập / Thoát:** khách vẫn chơi online được bình thường (vé ghế không cần tài khoản). Nút "Đăng nhập" chỉ khi `!ctx.user && ctx.supabase`, chỉ ở Sảnh và Phòng chờ (giữa ván thì không, để khỏi rời ván). Icon Thoát luôn ở HUD; đang trong ván thì hỏi xác nhận "Rời ván? Đồng hồ của bạn vẫn chạy." trước khi emit `game:exit`.

## Rules and logic

**Luật cờ:** luật FIDE đầy đủ do **chess.js** xử lý ở cả client (hiển thị nước hợp lệ) và server (quyết định): nhập thành, bắt tốt qua đường, phong cấp, chiếu, chiếu hết, hết nước đi, không đủ quân, lặp lại 3 lần, luật 50 nước. Lặp lại 3 lần và luật 50 nước **tự động** kết thúc hòa (không cần bên nào yêu cầu), cho đơn giản.

**Phong cấp:** tốt tới hàng cuối thì hiện hộp chọn Hậu, Xe, Tượng, Mã (Hậu ở đầu, được focus sẵn). Bấm ra ngoài thì huỷ nước đi.

**Đồng hồ (server là nguồn sự thật):**

- Thời gian dạng `phút + giây cộng thêm mỗi nước` (Fischer): 3+2, 5+0, 10+0, 15+10.
- Server lưu `whiteMs`, `blackMs`, `turnStartedAt`. Khi nhận nước đi: trừ `now - turnStartedAt` vào bên vừa đi, cộng increment, đổi lượt, `turnStartedAt = now`.
- Đồng hồ chỉ bắt đầu chạy **sau nước đầu của Đen** (mỗi bên đi nước đầu không mất giờ). Mỗi bên có 60 s cho nước đầu; quá hạn thì ván **huỷ**, không ai thắng.
- Hết giờ: server đặt `alarm` của Durable Object đúng lúc đồng hồ bên đang đi về 0, không chờ client báo. Hết giờ mà bên kia **không đủ quân chiếu hết** (chess.js `isInsufficientMaterial` cho riêng bên đó) thì **hòa**.
- Client hiển thị đồng hồ bằng `remaining - (serverNow' - turnStartedAt)`, với `serverNow'` = giờ client cộng độ lệch tính từ `serverNow` trong mỗi tin nhắn. Dưới 20 s: đồng hồ đổi màu cảnh báo và hiện phần mười giây.

**Xin hòa / đầu hàng:**

- "Xin hòa": gửi lời mời; bên kia thấy banner "Đối thủ xin hòa" với "Đồng ý" / "Từ chối". Lời mời tự huỷ khi bên mời đi nước tiếp theo hoặc bên kia đi quân. Mỗi bên tối đa 1 lời mời đang chờ.
- "Đầu hàng": hỏi xác nhận, rồi kết thúc ngay.

**Phòng:**

- `roomId`: 6 ký tự từ bảng `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (bỏ ký tự dễ nhầm 0/O, 1/I/L), sinh ngẫu nhiên ở server; Durable Object lấy bằng `idFromName(roomId)`. Nhập mã không phân biệt hoa thường.
- `seatToken`: 32 byte ngẫu nhiên (base64url), một vé cho mỗi ghế. Client lưu `localStorage["playground:chess:seat:<roomId>"]`. Mở lại link trên cùng trình duyệt là về đúng ghế. Mở trên máy khác thì là người lạ (sẽ gặp "Phòng đã đủ người" nếu đã đủ).
- Tên hiển thị: phần trước "@" của email nếu đăng nhập, không thì "Khách". Chỉ để hiển thị, server không tin hay kiểm tra.
- Phòng hết hạn: phòng chờ 30 phút không có đối thủ; 30 phút sau khi ván kết thúc mà không có ván mới; hoặc 24 giờ kể từ khi tạo. Hết hạn thì Durable Object xoá storage (`deleteAll`).

**Trạng thái phòng (server):** `waiting` → `playing` → `over` → (`playing` nếu cả hai đồng ý ván mới). Kết quả: `{ winner: "w" | "b" | null, reason: "checkmate" | "timeout" | "resign" | "stalemate" | "insufficient" | "threefold" | "fifty" | "agreement" | "aborted" }`.

**Trạng thái client:** `lobby` | `creating` | `waiting` | `playing` | `reconnecting` | `over` | `error` (`not-found`, `full`, `offline`, `server-down`) | `unsupported`. Thêm các lớp phủ: `promotion`, `confirm-resign`, `confirm-exit`, `draw-offer`, `rematch-offer`.

**Điểm:** thắng = 1 điểm (`score:submit` `{ gameId: "chess", score: 1 }`), để bảng `scores` hiện có đếm được số ván thắng mà không đổi schema. Client tự báo nên có thể gian lận như các game khác; chấp nhận ở MVP.

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl, `p-4`). Cột duy nhất, rộng tối đa 560 px, căn giữa. Breakpoint: mobile < 640 px. Designer vẽ ở 360 px và khoảng 768 px. Bàn cờ 3D trong mockup minh hoạ bằng CSS/SVG phối cảnh (không cần đúng), đủ thấy bố cục, màu, tương quan kích thước quân.

1. **HUD** (một hàng trên cùng): trái là tên game "Chess" và Badge mã phòng (khi đã có phòng) kèm chấm trạng thái kết nối (xanh: đã kết nối, vàng: đang nối lại, đỏ: mất kết nối). Phải là icon "Đặt lại góc nhìn", icon "Nhìn từ trên / 3D" và icon Thoát (`Button variant="ghost" size="icon"`, `aria-label`, `title`, >= 44 x 44 px trên mobile).
2. **Sảnh** (`lobby`): khối "Tạo phòng" (chọn thời gian bằng 4 ô dạng toggle: 3+2, 5+0, 10+0, 15+10; chọn màu bằng 3 ô: Trắng, Ngẫu nhiên, Đen; nút "Tạo phòng" default) và khối "Vào phòng" (ô nhập mã 6 ký tự, chữ in hoa, nút "Vào" outline, `disabled` khi chưa đủ 6 ký tự). Phía trên có bàn cờ 3D nhỏ xoay chậm làm nền trang trí (tuỳ designer). Biến thể khách có Supabase: thêm dòng "Đăng nhập để lưu số ván thắng" + nút "Đăng nhập" outline.
3. **Đang tạo phòng** (`creating`): nút "Tạo phòng" ở trạng thái loading (spinner, `disabled`).
4. **Phòng chờ** (`waiting`): bàn cờ 3D thế khởi đầu (mờ nhẹ, không bấm được); thẻ nổi giữa: "Đang chờ đối thủ...", mã phòng chữ lớn cách chữ, ô link chỉ đọc + nút "Sao chép link" (đổi thành "Đã sao chép" 2 s), nút "Chia sẻ" (chỉ khi có `navigator.share`), dòng "10+0 · Bạn cầm Trắng", nút "Huỷ phòng" ghost (về Sảnh). Biến thể khách có nút Đăng nhập.
5. **Đang chơi** (`playing`), bố cục từ trên xuống: **thanh đối thủ** (chấm màu quân, tên, quân đã ăn được dạng icon nhỏ + chênh lệch "+2", đồng hồ bên phải), **bàn cờ 3D** vuông 1:1, **thanh của mình** (giống thanh đối thủ), **hàng nút** ("Xin hòa" outline, "Đầu hàng" outline/destructive), **danh sách nước đi** (SAN, hai cột Trắng/Đen, đánh số, cuộn, nước mới nhất được tô). Đồng hồ bên đang đến lượt nổi bật (nền `primary`, chữ trắng), bên kia nhạt.
   Trên bàn cờ cần vẽ rõ: quân đang chọn (nâng lên + viền sáng), ô đi được (chấm tròn), ô ăn được (vòng tròn rỗng quanh ô), nước vừa đi (tô hai ô từ/đến), vua bị chiếu (ô đỏ phát sáng), chữ toạ độ a–h / 1–8 ở mép bàn.
6. **Không đến lượt:** quân mình không chọn được, có dòng nhỏ "Lượt của đối thủ" dưới bàn cờ.
7. **Phong cấp** (`promotion`): hộp nhỏ 4 quân (Hậu, Xe, Tượng, Mã) màu của mình, nằm trên cột của ô phong cấp.
8. **Đồng hồ sắp hết** (< 20 s): đồng hồ đổi màu `destructive`, hiện "0:14.3".
9. **Đối thủ xin hòa** (`draw-offer`): banner trên bàn cờ "Đối thủ xin hòa" + "Đồng ý" / "Từ chối". Bên mời thấy nút "Xin hòa" đổi thành "Đã xin hòa..." `disabled`.
10. **Xác nhận đầu hàng / rời ván:** hộp xác nhận nhỏ (`ui: new AlertDialog (shadcn)`): "Đầu hàng ván này?" / "Rời ván? Đồng hồ của bạn vẫn chạy và bạn có thể thua vì hết giờ."
11. **Đang kết nối lại** (`reconnecting`): bàn cờ mờ, nhãn giữa "Đang kết nối lại..." + spinner; đồng hồ vẫn chạy. Và trạng thái phía đối thủ: thanh đối thủ hiện "Mất kết nối" màu cảnh báo.
12. **Kết thúc ván** (`over`): thẻ nổi trên bàn cờ (bàn vẫn thấy thế cờ cuối): tiêu đề theo kết quả ("Bạn thắng!", "Bạn thua", "Hòa", "Ván bị huỷ"), lý do ("Chiếu hết", "Đối thủ hết giờ", "Đối thủ đầu hàng", "Lặp lại 3 lần"...), dòng nhỏ "+1 ván thắng đã lưu" (đã đăng nhập) hoặc "Chơi khách: không lưu" ; nút "Ván mới" default, "Về sảnh" outline. Vẽ các biến thể: thắng, thua, hòa; và **lời mời ván mới** ("Đối thủ muốn chơi ván mới (đổi màu)" + "Đồng ý"), và trạng thái đã mời ("Đang chờ đối thủ đồng ý...").
13. **Lỗi** (`error`): thay vùng bàn cờ bằng thẻ thông báo + nút: "Phòng không tồn tại hoặc đã hết hạn." (Về sảnh), "Phòng đã đủ 2 người." (Về sảnh), "Mất kết nối tới máy chủ." (Thử lại / Về sảnh).
14. **Thông báo ngắn** (toast trong khung game): "Nước đi không hợp lệ", "Đã sao chép link".
15. **Không hỗ trợ** (`unsupported`): "Trình duyệt hoặc thiết bị này không hỗ trợ WebGL nên không chơi được game 3D." + "Thoát".
16. **Góc nhìn:** bàn cờ ở chế độ 3D mặc định (nghiêng ~50 độ từ phía mình) và chế độ "Nhìn từ trên" (gần như phẳng). Vẽ cả hai để thấy quân vẫn phân biệt được khi nhìn từ trên.
17. **Mobile 360 px:** bàn cờ rộng hết khung, thanh người chơi gọn một hàng, danh sách nước đi thu thành một hàng cuộn ngang dưới hàng nút.
18. **Focus bàn phím:** ô đang trỏ trên bàn cờ (viền `ring`) và ring cho mọi nút.

**Bộ quân 3D (Kam chọn: chỉ hình học, dựng tỉ mỉ):** nguồn chuẩn là `docs/design/chess-pieces.html` (prototype three.js chạy được, ảnh trong `docs/design/chess-3d/`). Frontend chép phần "BỘ QUÂN" của file đó sang `pieces.ts` và giữ đúng các chi tiết:

- Đế Staunton chung: chân rộng 0,70 ô, hai gờ tròn, eo lõm, lớp nỉ xanh đậm (`green-900`) mỏng dưới đáy.
- Thân mỗi quân là `LatheGeometry` 32 đoạn quay từ profile nội suy mượt (`SplineCurve`), có cổ áo hai tầng dưới đầu quân.
- Tốt: đầu cầu. Xe: tháp có 6 răng thành hình quạt (`ExtrudeGeometry`, bo cạnh), lòng tháp lõm. Tượng: mũ hình trứng có đường khắc chéo (ống mảnh màu tối nằm sát mặt mũ) và hạt tròn trên đỉnh. Hậu: vương miện loe với 8 viên bi trên vành và núm tròn. Vua: vương miện loe, mái vòm và chữ thập đùn có bo cạnh.
- Mã: đế quay + đầu ngựa nhìn nghiêng đùn từ hình 2D (tai, trán, sống mũi, mõm, khe miệng, hàm, cổ), bo cạnh 5 bậc; bờm răng cưa dọc gáy mỏng hơn đầu; hai mắt và hai lỗ mũi màu tối.
- Chiều cao (ô = 1): Tốt 0,79, Xe 0,99, Mã 1,27, Tượng 1,26, Hậu 1,55, Vua 1,81.
- Vật liệu `MeshPhysicalMaterial` có lớp sơn bóng (`clearcoat` 0,6): trắng `stone-100` roughness 0,38, đen `zinc-800` roughness 0,3; chi tiết tối (mắt, khe) `stone-600` cho quân trắng. Ánh sáng môi trường dùng `RoomEnvironment` có sẵn của three (không tải file HDR).
- Quân đen quay 180 độ để mặt trước (khe Tượng, mặt Mã) hướng về người cầm Đen.

Màu bàn cờ và các dấu trên ô theo bảng màu trong mockup; frontend đặt thành hằng số trong `scene.ts`.

Ghi chú tương tác (`<!-- note: -->`): quân trượt từ ô này sang ô kia 200 ms theo đường cong nhẹ (Mã nhảy cung cao hơn); quân bị ăn mờ dần 150 ms; quân chọn nâng lên 0,15 ô; camera xoay bằng kéo chuột/một ngón, zoom bằng lăn/chụm hai ngón; đổi chế độ nhìn trượt camera 400 ms; khi ván mới đổi màu, camera xoay 180 độ sang phía màu mới.

Không cần vẽ: loading/lỗi tải game (shell lo), trang đăng nhập.

## Data and contract

- **`GameContext`**: dùng `ctx.gameId`, `ctx.bus`; `ctx.user` để lấy tên hiển thị và quyết định nút Đăng nhập; `ctx.supabase` chỉ để quyết định nút Đăng nhập. Game không gọi Supabase.
- **Event có sẵn**, không thêm event mới: `score:submit` (thắng, score 1, một lần mỗi ván), `game:exit`, `auth:login`.
- **Supabase**: không đổi bảng hay RLS. Bảng `scores`, `game_id = "chess"`.
- **localStorage**: `playground:chess:seat:<roomId>` (vé ghế), `playground:chess:prefs` (thời gian và màu chọn lần trước, chế độ nhìn). Không dùng được `localStorage` thì vẫn chơi được; chỉ mất khả năng nối lại sau khi tải lại trang.
- **Manifest** (cả hai file): `{ "id": "chess", "name": "Chess", "description": "Mời bạn bè chơi cờ vua online trên bàn cờ 3D.", "remote": "chess", "entry": "http://localhost:5177/remoteEntry.js" }`; bản prod `entry` là `https://playground-chess.khanq-dev.workers.dev/remoteEntry.js`.
- **Biến môi trường** của game: `VITE_CHESS_SERVER_URL` (thêm vào `turbo.json` `globalEnv`). Dev mặc định `http://localhost:8787`; prod `https://playground-chess-server.khanq-dev.workers.dev`. WebSocket dùng cùng host với `ws(s)://`.

**API của `apps/chess-server`** (kiểu nằm trong `packages/chess-protocol`):

- `POST /rooms` body `{ timeControl: "3+2" | "5+0" | "10+0" | "15+10", color: "w" | "b" | "random", name: string }` → `201 { roomId, seatToken, color }`. Sai body → `400`.
- `GET /rooms/:roomId/ws` (Upgrade: websocket) → `426` nếu không phải WebSocket, `404` nếu phòng không tồn tại.
- Kiểm tra header `Origin` theo biến `ALLOWED_ORIGINS` (shell dev và prod); sai → `403`. CORS cho `POST /rooms` cùng danh sách đó.

**Tin nhắn WebSocket (JSON):**

Client → server:

| `type`                                        | Dữ liệu                                | Ghi chú                                                                                                    |
| --------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `hello`                                       | `{ seatToken?: string, name: string }` | Tin đầu tiên. Không có vé thì xin ghế trống.                                                               |
| `move`                                        | `{ ply: number, uci: string }`         | `ply` = số nước đã đi trước nước này; sai thì bỏ (chống gửi lại khi nối lại). `uci` ví dụ `e2e4`, `e7e8q`. |
| `resign`                                      | `{}`                                   |                                                                                                            |
| `draw:offer` / `draw:accept` / `draw:decline` | `{}`                                   |                                                                                                            |
| `rematch:offer` / `rematch:accept`            | `{}`                                   | Chỉ khi `over`.                                                                                            |
| `ping`                                        | `{ t: number }`                        | Mỗi 25 s, để đo trễ và giữ kết nối.                                                                        |

Server → client:

| `type`    | Dữ liệu                                                                                                                                                                                                                                                                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `welcome` | `{ seatToken, you: "w" \| "b" }` (chỉ khi vừa cấp ghế mới)                                                                                                                                                                                                                                                     |
| `state`   | `{ roomId, status, timeControl, moves: string[] (uci), fen, white: { name, connected }, black: { name, connected }, clock: { whiteMs, blackMs, turnStartedAt \| null }, drawOfferBy, rematchOfferBy, result, serverNow, game: number }` (gửi khi vào phòng và sau **mọi** thay đổi; client luôn vẽ lại từ đây) |
| `reject`  | `{ reason: "illegal" \| "not-your-turn" \| "stale" \| "not-playing", ply }`                                                                                                                                                                                                                                    |
| `error`   | `{ code: "not-found" \| "full" \| "bad-token" \| "bad-message" }` rồi đóng socket                                                                                                                                                                                                                              |
| `pong`    | `{ t, serverNow }`                                                                                                                                                                                                                                                                                             |

Gửi cả `state` mỗi lần (vài KB) thay vì delta: đơn giản, nối lại không cần xử lý riêng.

## Tech decisions

- **Nơi đặt code:**
  - `apps/game-chess` (`@playground/game-chess`), cổng dev **5177**, copy cấu trúc `apps/game-racing`: `src/game.tsx`, `src/standalone.tsx`, `src/Chess.tsx` (React: HUD, thanh người chơi, nút, danh sách nước, lớp phủ), `src/net.ts` (WebSocket, nối lại, đồng bộ giờ), `src/scene.ts` (mọi thứ three.js), `src/pieces.ts` (profile hình quân), `src/clock.ts` + test, `public/_headers`, `wrangler.jsonc` (Worker `playground-chess`).
  - `apps/chess-server` (`@playground/chess-server`): `src/index.ts` (router fetch), `src/room.ts` (class `ChessRoom extends DurableObject`), `src/room-logic.ts` (logic thuần: áp nước, đồng hồ, kết quả, ván mới; không đụng API Cloudflare) + `room-logic.test.ts`, `wrangler.jsonc` (Worker `playground-chess-server`, binding `ROOMS`, migration `new_sqlite_classes: ["ChessRoom"]`). `pnpm dev` chạy `wrangler dev --port 8787`.
  - `packages/chess-protocol`: chỉ kiểu tin nhắn, danh sách thời gian, hằng số; raw TS như `packages/sdk`. Game và server cùng import, không import lẫn nhau.
- **Dependency mới:**
  - `chess.js@^1.4.0` ở cả game và server: luật cờ đầy đủ và đã được kiểm chứng; tự viết là rủi ro lớn nhất của dự án. Khoảng 15 KB gzip.
  - `three@^0.187.0` (giống Đua xe), chỉ trong `apps/game-chess`, không share qua federation (mỗi remote tự mang; chỉ tải khi mở game). Dùng `OrbitControls` từ `three/addons`.
  - `wrangler` (devDependency của `apps/chess-server`), `@cloudflare/workers-types`. Test server bằng vitest trên `room-logic.ts` thuần, chưa cần `@cloudflare/vitest-pool-workers`.
- **Không dùng React Three Fiber/drei:** giữ cùng cách với Đua xe (three thuần trong `useEffect`, state trong `useRef`), bớt một reconciler. Cảnh cờ tĩnh, chỉ cần raycast để chọn ô và vài tween; viết tay ít code.
- **Durable Object mỗi phòng một instance**, dùng **WebSocket Hibernation API** (`ctx.acceptWebSocket`, `webSocketMessage`, `webSocketClose`, gắn màu ghế bằng `serializeAttachment`) để phòng không tốn tiền khi không ai đi quân. Trạng thái ván lưu trong storage của DO (key-value trên SQLite) sau mỗi nước, nên DO bị đánh thức lại vẫn đủ dữ liệu. `alarm()` dùng cho cả hết giờ, huỷ ván 60 s và hết hạn phòng (đặt alarm sớm nhất trong các mốc). Free plan của Workers có Durable Objects loại SQLite; frontend kiểm lại giới hạn free plan lúc deploy.
- **Server là nguồn sự thật:** mọi nước đi được chess.js ở server kiểm tra lại từ FEN đã lưu; client không bao giờ tự quyết kết quả ván. Giới hạn tin nhắn 2 KB, tối đa 20 tin/giây mỗi socket (quá thì đóng).
- **Cảnh 3D:**
  - Bàn 8x8 là 64 ô (`InstancedMesh` một `BoxGeometry` mỏng, màu theo instance) + khung gỗ; chữ toạ độ vẽ lên `CanvasTexture` một lần.
  - Geometry các phần quân (thân, răng Xe, đầu và bờm Mã, mắt, khe Tượng, bi Hậu, chữ thập Vua, nỉ) tạo một lần theo prototype; mỗi phần x mỗi màu là một `InstancedMesh` (khoảng 30 draw call cho cả bộ quân thay vì 230 như prototype). Không file model, không giấy phép cần lo.
  - Đánh dấu ô (chọn, nước đi, vừa đi, chiếu) là một `InstancedMesh` mặt phẳng mỏng phía trên ô.
  - Ánh sáng: `HemisphereLight` + một `DirectionalLight` có **shadow map 2048** (cảnh tĩnh, render theo nhu cầu nên chịu được; tắt bóng trên thiết bị `(pointer: coarse)` nếu fps < 50).
  - **Render theo nhu cầu**: chỉ gọi `render()` khi camera di chuyển, đang có tween, hoặc trạng thái đổi; không chạy rAF liên tục khi đứng yên (pin điện thoại).
  - Chọn ô bằng `Raycaster` trên mặt bàn (tính ô từ toạ độ giao), không raycast từng quân. Phân biệt bấm và kéo xoay: di chuyển > 6 px là xoay.
  - `OrbitControls`: giới hạn góc nghiêng 15°–80°, khoảng cách 8–18 ô, tắt pan; tâm luôn là giữa bàn. Chế độ "Nhìn từ trên" là góc 5°.
- **Đồng bộ giờ:** client tính độ lệch `serverNow - Date.now()` từ mỗi `state`/`pong` (lấy trung vị 5 lần gần nhất). Đồng hồ hiển thị cập nhật 10 lần/giây bằng `setInterval` chỉ cập nhật text (không re-render cả cây).
- **Nối lại:** khi socket đóng không chủ động: thử lại 1, 2, 4, 8, 10, 10... giây; sau 2 phút thì `error: offline`. `online`/`visibilitychange` trở lại thì thử ngay. Mỗi lần nối gửi `hello` với vé, nhận `state` đầy đủ, vẽ lại bàn cờ không tween.
- **Shell:** `Play.tsx` sửa `auth:login` thành `navigate("/login?next=" + encodeURIComponent("/games/" + gameId + location.search))`. `Login.tsx` đã kiểm tra `next` là đường dẫn nội bộ; regex hiện tại cho phép `?`, `=`.
- **Hiệu năng:** main thread. Ngân sách: 60 fps khi xoay bàn trên laptop phổ thông, >= 45 fps trên điện thoại tầm trung; không long task > 50 ms; < 80 draw call; < 400.000 tam giác mỗi khung hình kể cả lượt vẽ bóng (prototype đủ 32 quân: khoảng 390.000). Nếu điện thoại dưới 45 fps: giảm Lathe xuống 20 đoạn và shadow map 1024. Tạo geometry quân khi mount < 30 ms.
- **Dọn dẹp khi unmount (bắt buộc):** đóng WebSocket (mã 1000, không nối lại), huỷ mọi timer (nối lại, ping, đồng hồ, toast, alarm UI), gỡ listener (`keydown`, `pointer*`, `resize`/`ResizeObserver`, `online`, `visibilitychange`, `webglcontextlost`), `controls.dispose()`, dispose mọi geometry/material/texture, `renderer.dispose()` + `forceContextLoss()`. Không emit event sau unmount. (Giống tiêu chí của Đua xe.)
- **Accessibility:** điều khiển hoàn toàn bằng bàn phím: mũi tên di chuyển ô trỏ trên bàn (theo hướng màn hình ở góc nhìn hiện tại), Enter/Space chọn quân và đi, Esc bỏ chọn. Canvas `role="application"` với `aria-label` nói ô đang trỏ và quân trên đó ("e2, Tốt trắng"). Vùng `aria-live="polite"` đọc nước đi của đối thủ bằng chữ ("Đen: Mã f6") và kết quả ván. Danh sách nước đi là `<ol>` thật.
- **Tài liệu:** frontend cập nhật README (cổng 5177 và 8787, hai Worker mới, biến `VITE_CHESS_SERVER_URL`, cách chạy server dev) và CLAUDE.md (danh sách cổng, các package có test).

## Acceptance criteria

1. `pnpm dev` chạy thêm game chess :5177 và server :8787; trang chủ có "Chess", mở được `/games/chess`. Code shell chỉ đổi dòng `auth:login` trong `Play.tsx`.
2. Mở `/games/chess` không có `?room=`: hiện Sảnh, mặc định 10+0 và Ngẫu nhiên (hoặc lựa chọn lần trước).
3. Tạo phòng: trong < 2 s hiện Phòng chờ với mã 6 ký tự đúng bảng chữ, URL thành `/games/chess?room=<mã>`, "Sao chép link" chép đúng URL đầy đủ.
4. Mở link ở trình duyệt thứ hai (cửa sổ ẩn danh): vào ván ngay, mỗi bên thấy đúng màu của mình ở phía gần mình, Trắng đi trước. Màu "Ngẫu nhiên" ra cả hai màu qua nhiều lần tạo.
5. Nhập mã ở Sảnh (chữ thường cũng được) vào đúng phòng. Mã sai: "Phòng không tồn tại hoặc đã hết hạn." Trình duyệt thứ ba mở link phòng đủ người: "Phòng đã đủ 2 người."
6. Bấm quân mình đến lượt hiện đúng các ô đi được (chấm, vòng cho ô ăn quân); bấm ô đích thì quân trượt tới, bên kia thấy nước đó trong < 500 ms (cùng khu vực mạng).
7. Nhập thành hai phía, bắt tốt qua đường và phong cấp (cả bốn loại quân) chạy đúng ở cả hai máy.
8. Gửi nước đi không hợp lệ hoặc sai lượt bằng cách sửa tin nhắn (DevTools) thì server từ chối, bàn cờ hai bên không đổi.
9. Chiếu hết, hết nước đi, không đủ quân, lặp lại 3 lần, luật 50 nước kết thúc ván đúng kết quả và lý do ở cả hai máy.
10. Đồng hồ: không chạy trước nước đầu của Đen; mỗi nước cộng increment đúng (15+10 cộng 10 s); hai máy lệch nhau không quá 0,3 s; dưới 20 s hiện phần mười và màu cảnh báo.
11. Hết giờ được xử lý kể cả khi cả hai client đều đóng tab (server alarm); hết giờ khi đối thủ chỉ còn Vua thì hòa.
12. Một bên không đi nước đầu trong 60 s thì ván bị huỷ, không ai được điểm.
13. Xin hòa: bên kia thấy banner, Đồng ý thì hòa, Từ chối thì banner biến mất; lời mời tự huỷ khi có nước đi mới.
14. Đầu hàng có hỏi xác nhận; xác nhận xong thì cả hai máy hiện kết quả.
15. Người thắng đã đăng nhập: `ctx.bus` nhận đúng một `score:submit` `{ gameId: "chess", score: 1 }`, bảng `scores` có dòng mới; thua, hòa, huỷ không emit; tải lại trang sau khi thắng không emit lại.
16. Ván mới: cần cả hai đồng ý, đổi màu, camera xoay sang phía màu mới, đồng hồ reset.
17. Tắt mạng một máy 10 s rồi bật lại: hiện "Đang kết nối lại...", tự nối lại, thế cờ và đồng hồ đúng; máy kia thấy "Mất kết nối" rồi trở lại bình thường. Tải lại trang giữa ván trên cùng trình duyệt: về đúng ghế và đúng thế cờ.
18. Mất kết nối quá 2 phút: màn lỗi "Mất kết nối tới máy chủ." với nút Thử lại hoạt động.
19. Khách có Supabase ở Sảnh/Phòng chờ bấm Đăng nhập, đăng nhập xong quay lại đúng `/games/chess?room=<mã>` và vẫn giữ ghế. Khách không có `.env` vẫn tạo và chơi phòng bình thường, không lỗi console.
20. Thoát giữa ván hỏi xác nhận; thoát ở Sảnh/Phòng chờ/Kết thúc thì emit `game:exit` ngay.
21. Xoay/zoom camera bằng chuột và cảm ứng trong giới hạn; "Đặt lại góc nhìn" và "Nhìn từ trên" hoạt động; bấm-kéo để xoay không bị hiểu nhầm là chọn ô.
22. Chơi hết một ván chỉ bằng bàn phím được; trình đọc màn hình đọc nước đi của đối thủ.
23. WebGL tắt: màn Không hỗ trợ, không lỗi chưa bắt.
24. Mở game rồi thoát 20 lần: không có cảnh báo "Too many active WebGL contexts", không còn WebSocket mở (DevTools Network), heap không tăng dần.
25. Mobile 360 px: không cuộn ngang, bàn cờ rộng hết khung, ô bàn cờ bấm trúng dễ (>= 40 px), icon HUD >= 44 x 44 px.
26. Khi đứng yên không có rAF chạy liên tục (DevTools Performance); khi xoay đạt ngân sách fps; `renderer.info.render.calls` < 80.
27. Server: `Origin` lạ bị `403`; tin nhắn > 2 KB hoặc spam > 20 tin/giây thì đóng socket; phòng hết hạn sau mốc ghi trong spec thì trả `404`.
28. Test: `room-logic.test.ts` (áp nước hợp lệ/không hợp lệ, sai lượt, `ply` cũ, đồng hồ và increment, hết giờ, hết giờ khi đối thủ không đủ quân, huỷ 60 s, xin hòa và tự huỷ lời mời, đầu hàng, ván mới đổi màu, cấp ghế và vé sai) và `clock.test.ts` phía game (độ lệch giờ, định dạng hiển thị).
29. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Quyết định đã chốt với Kam

1. **Điểm:** thắng 1 ván = 1 điểm vào bảng `scores` hiện có; hòa, thua, huỷ không có điểm.
2. **Khách chơi online:** được, không cần đăng nhập (vé ghế lưu ở `localStorage`).
3. **Thời gian:** 3+2, 5+0, 10+0, 15+10; không có "không giới hạn".
4. **Lặp lại 3 lần và luật 50 nước** tự động hòa.
5. **Đi quân:** bấm chọn rồi bấm ô đích; kéo thả để sau.
6. **Tên:** tên hiển thị "Chess", mã `chess` (URL `/games/chess`, `game_id`), Worker game `playground-chess`, Worker server `playground-chess-server`, cổng 5177 và 8787.
7. **Bộ quân:** chỉ dùng hình học, không file model; dựng tỉ mỉ theo `docs/design/chess-pieces.html`.
