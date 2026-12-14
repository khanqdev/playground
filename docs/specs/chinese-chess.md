# Cờ tướng (Chinese chess): online và chơi với máy

Status: approved Mockup: docs/design/chinese-chess.html

## Problem and goal

- **Vì sao:** playground đã có cờ vua (online qua Worker + Durable Object, chơi với máy trong Web Worker). Cờ tướng là trò cờ quen thuộc nhất với người Việt. Spec này dùng lại gần như toàn bộ kiến trúc của Chess, chỉ thay luật, bàn cờ (2D thay vì 3D) và engine máy.
- **Cho ai:** một hoặc hai người chơi, khách hoặc đã đăng nhập, desktop hoặc điện thoại.
- **Mục tiêu:**
  - **Chơi online 2 người:** tạo phòng, gửi link mời, vào ván; có đồng hồ, xin hòa, đầu hàng, ván mới (đổi màu), tự nối lại khi rớt mạng. Hành vi y như Chess online (`docs/specs/chess.md`).
  - **Chơi với máy:** 3 mức Dễ / Vừa / Khó, máy tính nước trong Web Worker ngay ở trình duyệt, không cần backend; có Gợi ý, Đi lại, Đầu hàng, Ván mới, giữ ván dở khi tải lại. Hành vi y như `docs/specs/chess-vs-computer.md`.
  - Luật cờ tướng đầy đủ (xem "Rules and logic"), bàn cờ **2D bằng SVG**, quân tròn dùng bộ icon SVG của Kam (`assets/icons/`).
  - Thắng được 1 điểm qua `score:submit` (`game_id = "chinese-chess"`), theo cùng quy tắc như Chess.
- **Ngoài phạm vi (để sau):** luật "đuổi dai" (bắt dai quân không phải tướng), các luật cấm phức tạp của Liên đoàn châu Á, ghép cặp ngẫu nhiên, người xem, chat, Elo, lịch sử ván, xuất/nhập biên bản, thế cờ tuỳ chọn, cờ úp/cờ thế, sách khai cuộc, engine mạnh (Pikafish/Fairy-Stockfish), kéo thả quân (vẫn bấm chọn rồi bấm điểm đích), âm thanh, đổi giao diện bàn/quân, bàn cờ 3D, tách code dùng chung giữa hai game cờ thành package (xem "Tech decisions").
- **Thay đổi ngoài game:**
  1. App mới `apps/game-chinese-chess`.
  2. Package mới `packages/xiangqi`: luật cờ tướng thuần TS, dùng chung cho game (UI + engine) và server.
  3. `apps/chess-server`: thêm Durable Object `XiangqiRoom` và route `/xiangqi/rooms...` bằng **file mới** (`xiangqi-room.ts`, `xiangqi-logic.ts`); **không sửa** `room.ts`, `room-logic.ts` và hai file test của Chess. Chỉ sửa cộng thêm ở `index.ts` (định tuyến `/xiangqi`) và `wrangler.jsonc` (binding, migration `v2`, origin 5178).
  4. `packages/chess-protocol`: chỉ mở rộng union `GameReason` (3 lý do mới).
  5. Thêm game vào hai file manifest. Shell **không đổi** (dòng `auth:login` giữ query string đã có từ Chess).

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/chinese-chess] --> Q{URL}
  Q -- ?room=... --> J[Mở WebSocket tới /xiangqi/rooms/:id/ws]
  Q -- ?mode=ai và có ván dở hợp lệ --> AP
  Q -- không có / ?mode=ai không có ván dở --> L[Sảnh: tab Chơi online / Chơi với máy]

  L -- online: chọn thời gian + màu, Tạo phòng --> C[POST /xiangqi/rooms -> mã phòng + vé ghế]
  C --> WT[Phòng chờ: link mời, Sao chép, đợi đối thủ]
  L -- online: nhập mã 6 ký tự --> J
  J -- phòng không tồn tại / hết hạn --> E1[Lỗi: Phòng không tồn tại + về Sảnh]
  J -- đủ 2 người, không có vé --> E2[Lỗi: Phòng đã đủ người + về Sảnh]
  J -- có vé hoặc còn ghế --> S{Trạng thái phòng}
  S -- waiting --> WT
  WT -- đối thủ vào --> P[Đang chơi online]
  S -- playing --> P
  P -- đi quân hợp lệ --> P
  P -- chiếu bí / hết nước / chiếu dai / hết giờ / đầu hàng / hòa / huỷ --> O[Kết thúc ván]
  P -- rớt mạng --> R[Đang kết nối lại, bàn khoá]
  R -- nối lại OK --> P
  R -- quá 2 phút --> E3[Lỗi: Mất kết nối + Thử lại]
  O -- Ván mới, cả hai đồng ý, đổi màu --> P
  O -- Về sảnh --> L

  L -- máy: chọn mức + màu, Bắt đầu --> N[Ván mới, URL ?mode=ai]
  L -- có ván dở: Tiếp tục / Bỏ ván --> AP
  N --> T{Người chơi cầm Đỏ?}
  T -- có --> AP[Lượt người chơi]
  T -- không --> B[Máy đang nghĩ]
  AP -- đi quân --> B
  B -- Worker trả nước sau >= 600 ms --> AP
  AP & B -- hết ván --> AO[Kết thúc ván với máy]
  AP -- Gợi ý --> AP
  AP & B -- Đi lại --> AP
  B -- Worker lỗi / quá 5 s --> BE[Máy gặp lỗi + Thử lại]
  AO -- Ván mới / Đi lại / Về sảnh --> N & AP & L

  O & AO -- thắng hợp lệ --> SS[emit score:submit score 1]
  L & WT -- khách có Supabase: Đăng nhập --> AL[emit auth:login, quay lại đúng URL]
  L & WT & P & O & AP & B & AO -- icon Thoát --> X[emit game:exit]
```

1. Shell tải remote `chinese_chess`, gọi `mount(el, ctx)`. Không cần WebGL nên không có màn "Không hỗ trợ".
2. Game đọc `window.location.search`: `?room=` ưu tiên; `?mode=ai` có ván dở hợp lệ thì vào ván với máy; còn lại mở **Sảnh**. `?mode=ai` không có ván dở thì mở tab Chơi với máy và xoá `?mode` khỏi URL. Giá trị khác bỏ qua.
3. **Sảnh** có hàng chọn chế độ "Chơi online" / "Chơi với máy" (nhớ lựa chọn lần trước), giống Chess.
4. **Online, tạo phòng:** chọn thời gian (3+2, 5+0, 10+0, **15+10 mặc định**) và màu (Đỏ, **Ngẫu nhiên mặc định**, Đen), bấm "Tạo phòng". Game gọi `POST /xiangqi/rooms`, lưu vé ghế, `history.replaceState` thành `/games/chinese-chess?room=<id>`, mở WebSocket. Các bước Phòng chờ, vào phòng, người thứ ba, đang chơi (lạc quan, server kiểm lại), kết thúc, ván mới (đổi màu), rớt mạng (1, 2, 4, 8, 10 s..., quá 2 phút thì lỗi), xin hòa, đầu hàng: **y như `chess.md` bước 4–9**, thay "Trắng/Đen" bằng "Đỏ/Đen". **Đỏ đi trước.**
5. **Chơi với máy:** chọn mức (Dễ, **Vừa mặc định**, Khó) và màu (Đỏ, **Ngẫu nhiên mặc định**, Đen), "Bắt đầu". URL thành `?mode=ai`. Người chơi cầm Đen thì máy đi trước. Lượt máy, Gợi ý, Đi lại, Đầu hàng, Ván mới, thẻ "Ván đang dở", lỗi máy, thoát không hỏi: **y như `chess-vs-computer.md` bước 1–14**. Chế độ này không gọi mạng.
6. **Kết thúc ván:** xem "Rules and logic". Người thắng (đủ điều kiện điểm) emit `score:submit` đúng một lần.
7. **Khách:**
   - Khách vẫn chơi online (vé ghế ở `localStorage`, không cần tài khoản) và chơi với máy bình thường.
   - Nút "Đăng nhập" chỉ khi `!ctx.user && ctx.supabase`, chỉ ở Sảnh và Phòng chờ; đăng nhập xong quay lại đúng URL (`?room=` hoặc `?mode=ai`).
   - Không có `.env` (`ctx.supabase` null): không có nút Đăng nhập; thắng vẫn emit `score:submit`, shell tự hiện "Chơi khách: điểm không được lưu."
   - Không dùng được `localStorage`: vẫn chơi được, chỉ mất nối lại sau tải trang và mất ván dở.
8. **Thoát:** icon Thoát luôn ở HUD. Online giữa ván hỏi "Rời ván? Đồng hồ của bạn vẫn chạy."; mọi chỗ khác (kể cả đang chơi với máy) emit `game:exit` ngay.

## Rules and logic

**Bàn cờ:** 9 cột x 10 hàng giao điểm. Toạ độ nội bộ theo ICCS: cột `a`–`i` từ trái sang phải nhìn từ phía Đỏ, hàng `0`–`9` từ phía Đỏ lên. Nước đi viết `h2e2` (từ, đến; 4 ký tự, không có phong cấp). Sông nằm giữa hàng 4 và 5. Cung là cột d–f, hàng 0–2 (Đỏ) và 7–9 (Đen).

**Thế khởi đầu (FEN cờ tướng):** `rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1`. Ký hiệu: K tướng, A sĩ, B tượng, R xe, C pháo, N mã, P tốt; chữ hoa là Đỏ, `w` = Đỏ đi. Màu trong protocol dùng lại `Color` (`"w"` = Đỏ, `"b"` = Đen) như quy ước FEN cờ tướng.

**Cách đi (đều là luật bắt buộc, có test):**

| Quân          | Cách đi                               | Giới hạn                                                                |
| ------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| Tướng (帥/將) | 1 bước ngang hoặc dọc                 | Chỉ trong cung                                                          |
| Sĩ (仕/士)    | 1 bước chéo                           | Chỉ trong cung                                                          |
| Tượng (相/象) | Đúng 2 bước chéo                      | Không qua sông; **cản tượng**: điểm giữa có quân thì không đi được      |
| Xe (俥/車)    | Ngang/dọc bao xa cũng được            | Không nhảy qua quân                                                     |
| Pháo (炮/砲)  | Đi như Xe khi không ăn                | **Ăn quân**: phải nhảy qua đúng 1 quân (ngòi) bất kỳ màu                |
| Mã (傌/馬)    | 1 bước thẳng rồi 1 bước chéo ra ngoài | **Chân mã**: điểm kề theo hướng thẳng có quân thì không đi hướng đó     |
| Tốt (兵/卒)   | 1 bước tiến                           | Qua sông thì được thêm 1 bước ngang; không bao giờ lùi, không phong cấp |

- **Tướng đối mặt (lộ mặt tướng):** hai tướng không được đứng cùng cột mà giữa không có quân nào. Nước đi tạo ra thế đó là không hợp lệ (tương đương tự đưa tướng vào chỗ bị ăn).
- **Không được để tướng mình bị chiếu** sau nước đi của mình (gồm cả chiếu bằng tướng đối mặt).
- **Chiếu:** tướng bị quân đối phương tấn công. Bên bị chiếu phải giải chiếu.

**Kết thúc ván (thứ tự kiểm tra sau mỗi nước):**

1. **Bên đến lượt không có nước hợp lệ:** đang bị chiếu là **chiếu bí** (`checkmate`), không bị chiếu là **hết nước đi** (`stalemate`). Cả hai trường hợp **bên hết nước thua** (khác cờ vua).
2. **Không bên nào còn quân tấn công** (không còn Xe, Pháo, Mã, Tốt ở cả hai bên): **hòa** (`insufficient`).
3. **Lặp thế cờ 3 lần** (cùng vị trí quân và cùng bên đến lượt, lần thứ ba): xét các nước trong chu kỳ từ lần xuất hiện đầu đến nay:
   - Đúng một bên **chiếu ở mọi nước của mình** trong chu kỳ, bên kia không: bên chiếu **thua** (`perpetual-check`, "chiếu dai").
   - Cả hai bên đều chiếu liên tục, hoặc không bên nào chiếu liên tục: **hòa** (`repetition`).
   - Shortcut có chủ đích: không xét "đuổi dai" (liên tục doạ ăn quân không phải tướng), coi là hòa lặp. Nâng cấp khi có người chơi phàn nàn.
4. **60 nước (120 nửa nước) liên tiếp không có quân nào bị ăn:** **hòa** (`move-limit`).

Ngoài ra (như Chess): **hết giờ** (`timeout`; bên còn giờ thắng, trừ khi bên đó không còn quân tấn công thì hòa), **đầu hàng** (`resign`), **hai bên đồng ý hòa** (`agreement`), **huỷ** (`aborted`, một bên không đi nước đầu trong 60 s, chỉ online).

Hòa lặp, chiếu dai và 60 nước **tự động** kết thúc ván, không cần bên nào yêu cầu (giống Chess tự động lặp 3 lần/50 nước).

**Ký hiệu nước đi hiển thị (kiểu Việt Nam):** `<quân><cột đi><dấu><số>`; quân: Tg (tướng), S, T (tượng), X, P, M, B (binh/tốt); cột đánh số 1–9 **từ phải sang trái của người cầm quân đó**; dấu: `.` tiến, `/` thoái, `-` bình (ngang). Đi ngang/dọc thì số là cột đến (bình) hoặc số bước (tiến/thoái thẳng); quân đi chéo (S, T, M) thì số là cột đến. Ví dụ: `P2-5`, `M8.7`, `X1/1`. Hai quân cùng loại cùng cột: thay số cột bằng `t` (trước) / `s` (sau), ví dụ `Xt.3`. Ba tốt trở lên cùng cột: `Bt`, `Bg` (giữa), `Bs`; 4–5 tốt cùng cột (gần như không gặp): hiện toạ độ ICCS. Đọc cho trình đọc màn hình bằng chữ đầy đủ: "Đỏ: Pháo 2 bình 5", "Đen: Mã 8 tiến 7".

**Online (server là nguồn sự thật):** giữ nguyên mọi quy tắc của `chess.md` về phòng (mã 6 ký tự, vé ghế 32 byte, tên hiển thị, hết hạn 30 phút/30 phút/24 giờ), đồng hồ Fischer (chỉ chạy sau nước đầu của Đen, 60 s cho nước đầu mỗi bên, `alarm` khi hết giờ, đồng bộ giờ theo `serverNow`, dưới 20 s hiện phần mười), xin hòa (tự huỷ khi có nước mới), đầu hàng, ván mới (cần cả hai đồng ý, đổi màu), giới hạn 2 KB/tin và 20 tin/giây. Server dựng lại thế cờ từ `moves` bằng `packages/xiangqi` và tự quyết kết quả; client không bao giờ tự quyết kết quả online.

**Trạng thái phòng (server):** `waiting` → `playing` → `over` → (`playing` khi ván mới). Kết quả `{ winner: "w" | "b" | null, reason }` với `reason` thuộc: `checkmate`, `stalemate`, `perpetual-check`, `repetition`, `move-limit`, `insufficient`, `timeout`, `resign`, `agreement`, `aborted`.

**Trạng thái client:** `lobby` | `creating` | `waiting` | `playing` | `reconnecting` | `over` | `error` (`not-found`, `full`, `offline`, `server-down`) | `ai` (bên trong: `you-to-move` | `bot-thinking` | `over` | `bot-error`). Lớp phủ: `confirm-resign`, `confirm-exit`, `draw-offer`, `rematch-offer`, `hint-loading`. Không có `promotion`, không có `unsupported`.

**Chơi với máy (ván cục bộ):** như `chess-vs-computer.md`:

```ts
interface AiGame {
  v: 1;
  id: string; // crypto.randomUUID()
  level: "easy" | "medium" | "hard";
  you: Color; // "w" = Đỏ
  moves: string[]; // ICCS, ví dụ "h2e2"
  result: GameResult | null; // không có timeout, agreement, aborted
  assisted: boolean; // đã Đi lại hoặc Gợi ý
}
```

- Thế cờ và kết quả luôn tính bằng `packages/xiangqi` từ `moves`, không do Worker quyết định.
- Nước máy hiện sau `max(thời gian tính, 600 ms)` kể từ nước của người chơi (hoặc từ lúc bắt đầu ván nếu máy đi trước).
- **Đi lại:** mọi mức, không giới hạn; ở lượt mình bỏ 2 nửa nước; khi máy đang nghĩ thì huỷ Worker và bỏ 1 nửa nước; sau khi ván kết thúc (trừ đầu hàng) quay về lượt người chơi; `disabled` khi chưa có nước nào của người chơi. Dùng thì `assisted = true`.
- **Gợi ý:** chỉ ở lượt người chơi; tham số mức Vừa, ngân sách 800 ms; tô điểm đi và điểm đến; mất khi đi quân; `assisted = true`.
- **Ván mới:** cùng mức, màu theo lựa chọn ban đầu ("Ngẫu nhiên" bốc lại).

**Mức độ máy (một engine, ba bộ tham số):**

| Mức | Dòng phụ ở Sảnh       | Tìm kiếm                            | Ngân sách | Ngẫu nhiên                                                              |
| --- | --------------------- | ----------------------------------- | --------- | ----------------------------------------------------------------------- |
| Dễ  | "Mới học, hay sơ hở"  | độ sâu 1 + quiescence tối đa 2 nước | 200 ms    | nhiễu ±150 điểm mỗi nước gốc; 20% chọn ngẫu nhiên trong 3 nước tốt nhất |
| Vừa | "Chơi chắc, ít sơ hở" | độ sâu 3, quiescence đầy đủ         | 600 ms    | nhiễu ±30                                                               |
| Khó | "Tính sâu, khó thắng" | iterative deepening tới độ sâu 6    | 1500 ms   | nhiễu ±10 chỉ trong 8 nửa nước đầu                                      |

- Engine: negamax + alpha-beta, iterative deepening, sắp xếp nước (nước tốt nhất vòng trước, ăn quân theo MVV-LVA), quiescence chỉ xét ăn quân. Có thể thêm bảng băm Zobrist tối đa 2^18 mục.
- Đánh giá = vật chất + bảng điểm vị trí. Giá trị (Tốt chưa qua sông = 100): Xe 900, Pháo 450, Mã 400, Sĩ 200, Tượng 200, Tốt 100 (đã qua sông 200). Bảng vị trí cho Xe, Pháo, Mã, Tốt (đối xứng cho Đen). Thắng (chiếu bí hoặc đối phương hết nước) = ±100000 trừ độ sâu.
- Thế lặp trong cây tìm kiếm = 0. Ở **nước gốc**, engine loại các nước làm ván kết thúc với mình thua (ví dụ thành chiếu dai) nếu còn nước khác.
- Ngân sách thời gian là cứng: kiểm hạn mỗi 1024 nút, hết hạn trả nước tốt nhất của vòng đã xong (luôn có ít nhất độ sâu 1).
- Mục tiêu cảm nhận (không phải tiêu chí test): Dễ thua được trước người mới; Khó đủ khó với người chơi phong trào.

**Điểm (giống Chess):**

- Online: người thắng emit `score:submit` `{ gameId: "chinese-chess", score: 1 }` đúng một lần (đánh dấu theo `roomId` + số ván trước khi emit, tải lại không emit lại); hòa, thua, huỷ không emit.
- Với máy: chỉ khi thắng ở mức **Khó**, `assisted === false`, lý do `checkmate`, `stalemate` (máy hết nước) hoặc `perpetual-check` (máy chiếu dai). Đánh dấu `playground:chinese-chess:ai-scored:<id>` trước khi emit.
- Dòng điểm trên thẻ kết quả giống Chess: "+1 ván thắng đã lưu" / "Chơi khách: không lưu" / "Thắng mức Khó để được tính điểm" / "Có đi lại hoặc gợi ý: không tính điểm".

**Văn bản kết quả:** "Bạn thắng!" / "Bạn thua" / "Hòa" / "Ván bị huỷ"; lý do: "Chiếu bí", "Hết nước đi", "Chiếu dai", "Hòa do lặp thế cờ", "60 nước không ăn quân", "Không bên nào còn quân tấn công", "Hết giờ", "Đầu hàng", "Hai bên đồng ý hòa", "Không đi nước đầu".

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl, `p-4`), một cột rộng tối đa 560 px, căn giữa. Vẽ ở **360 px** và **~768 px**. Bố cục, HUD, Sảnh, thanh người chơi, hàng nút, danh sách nước, thẻ nổi, hộp xác nhận theo **`docs/design/chess.html` và `docs/design/chess-vs-computer.html`**; designer chỉ vẽ kỹ phần **khác** (bàn cờ 2D, quân, dấu trên bàn, văn bản), phần giống thì ghi chú "như chess.html". Mockup **2D thuần HTML/SVG, không three.js**.

1. **Bàn cờ 2D (SVG, phần chính cần vẽ):**
   - Tỉ lệ 9:10 (giao điểm), lề đủ cho quân ở mép; nền gỗ sáng, đường kẻ nâu đậm; hai cung có đường chéo; **sông** giữa với chữ "楚河 漢界" (hoặc "Sở hà · Hán giới"); dấu chữ thập nhỏ ở vị trí Pháo và Tốt ban đầu.
   - Số cột 1–9 ở **cả hai mép**: mép dưới theo phía người chơi (1 ở bên phải), mép trên theo phía đối thủ.
   - Người chơi luôn ở **phía dưới** (cầm Đen thì bàn lật).
   - Quân: đĩa tròn có viền kép, **dùng bộ icon SVG có sẵn `assets/icons/*.svg`** (Kam tạo: `king`, `advisor`, `elephant`, `horse`, `chariot`, `canon`, `soldier`; viewBox 40x44, nét trắng trên nền trong suốt, **mỗi loại quân một hình dùng cho cả hai bên**). Hai bên phân biệt bằng màu đĩa: **Đỏ = đĩa đỏ, Đen = đĩa đen**, glyph trắng (tương phản cao, không phụ thuộc font). Đường kính đĩa ~0,88 khoảng cách giữa hai giao điểm; glyph chiếm ~70% đường kính. Không còn biến thể "Chữ Việt".
   - Dấu trên bàn, phân biệt rõ cả với người mù màu đỏ-xanh: quân đang chọn (nâng nhẹ + viền sáng), điểm đi được (chấm), điểm ăn được (vòng quanh quân), nước vừa đi (góc vuông nhỏ ở điểm từ và điểm đến), **tướng bị chiếu** (vòng đỏ phát sáng), **gợi ý** (màu riêng, viền nhấp nháy chậm), điểm đang trỏ bằng bàn phím (ring).
2. **HUD:** tên "Cờ tướng"; Badge mã phòng + chấm kết nối (online) hoặc Badge "Với máy · Vừa" (với máy); icon Thoát (`Button variant="ghost" size="icon"`, `aria-label`, >= 44 x 44 px trên mobile). Không có icon góc nhìn.
3. **Sảnh:** hàng chọn chế độ; tab online (4 ô thời gian, 15+10 mặc định; 3 ô màu Đỏ/Ngẫu nhiên/Đen; "Tạo phòng"; khối "Vào phòng" nhập mã); tab với máy (3 ô mức có dòng phụ, 3 ô màu, "Bắt đầu", dòng chú thích điểm, thẻ "Ván đang dở" nếu có). Biến thể khách có Supabase: `LoginHint`. Trang trí phía trên: bàn cờ 2D thu nhỏ thế khởi đầu (tuỳ designer).
4. **Đang tạo phòng / Phòng chờ / Lỗi phòng / Đang kết nối lại / Mất kết nối:** như chess.html, thay bàn 3D bằng bàn 2D.
5. **Đang chơi online:** thanh đối thủ (chấm màu Đỏ/Đen, tên, **quân đã ăn** dạng đĩa nhỏ, không có chênh lệch điểm, đồng hồ), bàn cờ, thanh của mình, hàng nút ("Xin hòa", "Đầu hàng"), danh sách nước (hai cột **Đỏ/Đen**, ký hiệu kiểu Việt). Đồng hồ bên đến lượt nổi bật; dưới 20 s màu `destructive` và phần mười.
6. **Đang chơi với máy:** thanh máy (icon máy, "Máy · Vừa", không đồng hồ), hàng nút "Gợi ý" / "Đi lại" / "Đầu hàng"; trạng thái **Máy đang nghĩ** (thanh máy nền `primary` + spinner, dòng "Máy đang nghĩ..." dưới bàn); Đi lại `disabled` khi cầm Đen đầu ván.
7. **"Chiếu tướng!":** nhãn ngắn trên bàn (hoặc dưới bàn) khi bên đến lượt đang bị chiếu, kèm vòng đỏ ở tướng. Vẽ một ví dụ.
8. **Không đến lượt:** dòng "Lượt của đối thủ" dưới bàn.
9. **Xin hòa / ván mới / xác nhận đầu hàng / rời ván:** như chess.html.
10. **Kết thúc ván** (thẻ nổi trên bàn, vẫn thấy thế cuối): vẽ các biến thể: thắng chiếu bí (online, đã đăng nhập); thua "Hết nước đi"; thua "Chiếu dai"; hòa "Hòa do lặp thế cờ"; với máy thắng mức Vừa ("Thắng mức Khó để được tính điểm"); với máy thua do đầu hàng (không có nút Đi lại).
11. **Lỗi máy** (`bot-error`): "Máy gặp lỗi khi tính nước đi." + "Thử lại" + "Về sảnh".
12. **Thông báo ngắn:** "Nước đi không hợp lệ", "Đã sao chép link", "Đã đi lại".
13. **Mobile 360 px:** bàn rộng hết khung (khoảng cách giao điểm ~34 px, quân ~30 px); thanh người chơi một hàng; ba nút vừa một hàng; danh sách nước cuộn ngang một hàng.
14. **Focus bàn phím:** ring cho mọi nút và điểm đang trỏ trên bàn.

Ghi chú tương tác (`<!-- note: -->`): quân trượt 200 ms (CSS transform), quân bị ăn mờ 150 ms; ván mới đổi màu thì bàn lật (xoay 180 độ, 300 ms) hoặc đổi ngay; nước máy hiện sau tối thiểu 600 ms; gợi ý mất khi đi quân; đi lại và nối lại đặt thế cờ ngay không tween.

Không cần vẽ: loading/lỗi tải game (shell lo), trang đăng nhập.

## Data and contract

- **`GameContext`:** `ctx.gameId`, `ctx.bus`; `ctx.user` cho tên hiển thị và dòng điểm; `ctx.supabase` chỉ để quyết định nút Đăng nhập. Game không gọi Supabase.
- **Event:** chỉ dùng event có sẵn `score:submit`, `game:exit`, `auth:login`. Không đổi `packages/sdk/src/events.ts`.
- **Supabase:** không đổi bảng hay RLS; bảng `scores`, `game_id = "chinese-chess"`.
- **Manifest** (cả hai file): `{ "id": "chinese-chess", "name": "Cờ tướng", "description": "Cờ tướng: chơi online với bạn bè hoặc với máy.", "remote": "chinese_chess", "entry": "http://localhost:5178/remoteEntry.js" }`; prod `entry` là `https://playground-chinese-chess.khanq-dev.workers.dev/remoteEntry.js`. `remote` dùng gạch dưới vì là tên federation (định danh an toàn), `id` dùng gạch ngang cho URL.
- **Biến môi trường:** dùng lại `VITE_CHESS_SERVER_URL` (cùng server). Không thêm biến mới.
- **URL:** `?room=<mã>` (online), `?mode=ai` (với máy), đặt bằng `history.replaceState`; `?room=` ưu tiên.
- **localStorage** (mọi chỗ đọc bọc try/catch, dữ liệu sai coi như không có và xoá):
  - `playground:chinese-chess:seat:<roomId>`: vé ghế.
  - `playground:chinese-chess:prefs`: `{ mode, timeControl, color, aiLevel, aiColor }`.
  - `playground:chinese-chess:ai`: `AiGame` (ghi sau mỗi thay đổi, xoá khi ván kết thúc).
  - `playground:chinese-chess:ai-scored:<id>`, `playground:chinese-chess:scored:<roomId>:<game>`: cờ đã emit điểm.
- **API server** (trong `apps/chess-server`, Worker `playground-chess-server`), giống hệt API Chess nhưng tiền tố `/xiangqi`:
  - `POST /xiangqi/rooms` body `CreateRoomBody` (`timeControl` trong `TIME_CONTROLS`, `color: "w" | "b" | "random"`, `name`) → `201 CreateRoomResponse`; sai → `400`.
  - `GET /xiangqi/rooms/:roomId` → `200 { exists: true }` / `404`.
  - `GET /xiangqi/rooms/:roomId/ws` (Upgrade) → `426` nếu không phải WebSocket, `404` nếu không có phòng.
  - Kiểm `Origin` theo `ALLOWED_ORIGINS` (thêm `http://localhost:5178`; shell prod đã có).
  - Route `/rooms...` của Chess giữ nguyên.
- **Tin nhắn WebSocket:** dùng lại nguyên `ClientMessage` / `ServerMessage` / `RoomState` của `packages/chess-protocol`. Khác biệt duy nhất về dữ liệu: `move.uci` là nước ICCS 4 ký tự (`/^[a-i][0-9][a-i][0-9]$/`), `state.moves` là ICCS, `state.fen` là FEN cờ tướng.
- **`packages/chess-protocol`:** thêm `"perpetual-check" | "repetition" | "move-limit"` vào `GameReason`. Không đổi gì khác.
- **`packages/xiangqi` (API công khai, tối thiểu):** `START_FEN`; `replay(moves: string[]): Position` (ném lỗi nếu có nước sai); `legalMoves(pos): string[]`; `legalTargets(pos, from): string[]`; `isLegal(pos, uci): boolean`; `play(pos, uci): Position`; `inCheck(pos): boolean`; `outcome(moves: string[]): GameResult | null` (áp dụng thứ tự kiểm tra ở "Rules and logic"); `hasAttackers(pos, color): boolean`; `toFen(pos)`; `toVietNotation(pos, uci): string` và `toVietSpeech(pos, uci): string`; `isIccs(s): boolean`. Kiểu `Position` để frontend tự chọn biểu diễn (mảng 90 ô hoặc có viền), miễn đạt ngân sách hiệu năng.
- **Worker message** (`apps/game-chinese-chess/src/ai/protocol.ts`): main → worker `{ id, moves: string[], level, kind: "move" | "hint" }`; worker → main `{ id, uci, depth, nodes, ms }` hoặc `{ id, error }`. Gửi `moves` (không phải FEN) để engine biết lịch sử lặp.

## Tech decisions

- **Server: thêm vào cùng Worker `apps/chess-server` nhưng bằng file mới, không động vào code Chess** (Kam yêu cầu không được ảnh hưởng Chess). Cách làm:
  - Giữ nguyên `room.ts`, `room-logic.ts`, `room-logic.test.ts`, `room-logic.qa.test.ts`. Không tách `Rules`, không refactor.
  - File mới `xiangqi-logic.ts` (hàm thuần, dùng `packages/xiangqi`) và `xiangqi-room.ts` (class `XiangqiRoom`): copy từ Chess rồi sửa phần luật (nước đi, kết quả, hết giờ khi không còn quân tấn công). Có test riêng `xiangqi-logic.test.ts`.
  - Sửa cộng thêm: `index.ts` (route `/xiangqi/rooms...` giao cho `XIANGQI_ROOMS`, đường Chess không đổi), `wrangler.jsonc` (binding `XIANGQI_ROOMS`, migration mới `{ "tag": "v2", "new_sqlite_classes": ["XiangqiRoom"] }` không sửa tag v1, thêm `http://localhost:5178` và origin prod vào `ALLOWED_ORIGINS`).
  - Đánh đổi: nhân bản ~400 dòng (ghế, đồng hồ, alarm, xin hòa, ván mới, rate limit); sửa lỗi ở phòng Chess sau này không tự áp sang cờ tướng. Tách code chung chỉ làm khi có game cờ thứ ba (khớp quyết định 15).
  - Rủi ro còn lại duy nhất cho Chess: sửa `index.ts`/`wrangler.jsonc` cùng Worker, nên deploy chung. Chốt chặn: test Chess qua không sửa, và qa chạy lại tiêu chí online của `chess.md` (AC 16).
  - Phương án khác: Worker riêng `apps/chinese-chess-server` thì cô lập hoàn toàn (kể cả deploy) nhưng thêm một Worker, một URL, một biến môi trường. Chưa chọn vì cùng mức nhân bản code mà tốn thêm vận hành; đổi sang nếu Kam muốn tách hẳn.
  - Tên Worker giữ `playground-chess-server`.
- **Protocol: dùng lại `packages/chess-protocol`, không tạo protocol mới.** Tin nhắn, `RoomState`, thời gian, giới hạn đều dùng được nguyên vẹn; chỉ thêm 3 lý do kết thúc. Tạo protocol thứ hai sẽ chép y nguyên các kiểu này. Tên package có chữ "chess" nhưng hiểu là "các game cờ"; không đổi tên.
- **Luật: tự viết `packages/xiangqi` (raw TS như `packages/sdk`, có vitest), không thêm dependency.** Tra cứu 12/2026:
  - `elephantops` (0.1.x): đủ luật cơ bản nhưng **GPL-3.0-or-later** và còn rất mới; không thấy hỗ trợ luật lặp/chiếu dai.
  - `ffish`/Fairy-Stockfish (WASM): mạnh, có cờ tướng, nhưng GPL-3.0 và nặng; quá mức cần.
  - Các gói nhỏ khác (`@mrlhumphreys/jxiangqi` 0.1.0, `xiangqi.js` cũ): ít người dùng, không rõ bảo trì.
  - Tự viết: luật cờ tướng đơn giản hơn cờ vua (không nhập thành, bắt tốt qua đường, phong cấp), khoảng 400–500 dòng gồm ký hiệu Việt và luật lặp; một nguồn luật cho UI, engine và server; kiểm chứng bằng **perft** thế khởi đầu (độ sâu 1 = 44, 2 = 1 920, 3 = 79 666) và các thế test cho từng luật.
  - Package riêng (không đặt trong `chess-protocol`) vì `chess-protocol` chỉ chứa kiểu và hằng số; game và server cùng import, không import lẫn nhau.
- **Game: `apps/game-chinese-chess`** (`@playground/game-chinese-chess`), cổng dev **5178**, federation `name: "chinese_chess"`, `shared` react/react-dom singleton như các remote khác (không đổi `shared`). Worker static `playground-chinese-chess` (`wrangler.jsonc`), `public/_headers` có `Access-Control-Allow-Origin: *`.
  - Copy rồi sửa từ `apps/game-chess`: `game.tsx`, `standalone.tsx`, `Lobby.tsx`, `ui.tsx`, `net.ts` (đổi tiền tố `/xiangqi`, key `localStorage`), `clock.ts` + test, `ai/bot.ts` (Blob Worker), `ai/store.ts` + test, `ai/protocol.ts`, `ai/ai.worker.ts`.
  - Mới: `Board.tsx` (SVG bàn và quân, đánh dấu, bàn phím), `XiangqiGame.tsx` (state, giống vai trò `Chess.tsx` nhưng không có three.js), `ai/engine.ts` + `engine.test.ts`.
  - **Không** tách code chung của hai game cờ (net, clock, bot, Lobby) thành package lúc này: hai bản copy là nợ kỹ thuật chấp nhận được; tách khi có game cờ thứ ba.
  - **Không dùng three.js, canvas hay thư viện bàn cờ.** SVG thuần trong React: 90 giao điểm + tối đa 32 quân, cập nhật theo trạng thái, animation bằng CSS transition. Không có rAF chạy liên tục.
- **Icon quân:** import 7 file trong `assets/icons/` làm React component SVG (inline, `fill="currentColor"` hoặc giữ `white`); đặt trong đĩa SVG vẽ bằng code. Không dùng font, không tải thêm gì, nên không còn rủi ro thiếu font CJK. Nếu cần chuyển file vào `apps/game-chinese-chess/src/` thì giữ nguyên bản gốc ở `assets/icons/`.
- **Máy:** engine trong Web Worker tạo từ Blob cùng origin `import` chunk worker của remote, y như `apps/game-chess/src/ai/bot.ts` (lý do: `new Worker(urlKhácOrigin)` bị chặn khi remote chạy trong shell). Timeout cứng 5 s, `cancel()` bằng terminate, `dispose()` khi unmount.
- **Hiệu năng:**
  - Main thread: không long task > 50 ms (khi máy nghĩ, gợi ý, đi lại, khôi phục ván, nhận `state`). `replay` + `outcome` một ván 300 nửa nước < 20 ms trên main thread; `legalTargets` < 2 ms.
  - Worker: ngân sách Dễ 200 ms, Vừa 600 ms, Khó 1500 ms, Gợi ý 800 ms; kết quả không trễ quá ngân sách + 150 ms trên laptop phổ thông. Bộ sinh nước đạt >= 300 000 nút/giây trong Worker (perft) trên laptop phổ thông. Bộ nhớ Worker < 50 MB.
  - Server: `apply` + `outcome` mỗi tin `move` < 10 ms CPU (ván 300 nửa nước).
  - 60 fps khi quân trượt trên điện thoại tầm trung; bundle game (không tính react) < 60 KB gzip, chunk Worker < 25 KB gzip.
- **Dọn dẹp khi unmount:** đóng WebSocket (1000, không nối lại), huỷ mọi timer (nối lại, ping, đồng hồ, toast, 600 ms, timeout máy), `bot.dispose()` (terminate, revoke Blob URL), gỡ listener (`keydown`, `online`, `visibilitychange`, `ResizeObserver`), không emit event hay `setState` sau unmount.
- **Accessibility:** điều khiển hết ván bằng bàn phím (mũi tên di chuyển điểm trỏ theo hướng màn hình, Enter/Space chọn và đi, Esc bỏ chọn). SVG bàn `role="application"`, `aria-label` nói điểm đang trỏ và quân ("Cột 5, hàng 3 phía bạn, Pháo đỏ"). `aria-live="polite"` đọc nước đối thủ/máy bằng chữ đầy đủ, "Chiếu tướng", gợi ý, kết quả. Danh sách nước là `<ol>`. Dấu trên bàn không chỉ dựa vào màu (chấm, vòng, góc vuông khác hình).
- **Tài liệu:** frontend cập nhật README (game mới, cổng 5178, route `/xiangqi` của server, Worker `playground-chinese-chess`) và CLAUDE.md (danh sách cổng; `packages/xiangqi` và `apps/game-chinese-chess` trong danh sách có test; `chess-server` phục vụ cả cờ tướng).

## Acceptance criteria

**Chung**

1. `pnpm dev` chạy thêm game :5178; trang chủ có "Cờ tướng", mở được `/games/chinese-chess`. Không đổi code shell, không đổi `packages/sdk`.
2. Bàn cờ 2D đúng 9 x 10, có cung, sông, số cột hai mép; thế khởi đầu đúng FEN ở "Rules and logic"; người chơi luôn ở phía dưới (cầm Đen thì bàn lật). Quân dùng đúng 7 icon trong `assets/icons/`; Đỏ = đĩa đỏ, Đen = đĩa đen.
3. Bấm quân mình đến lượt hiện đúng điểm đi được (chấm) và ăn được (vòng); bấm điểm đích thì quân trượt tới; nước vừa đi được đánh dấu; tướng bị chiếu có vòng đỏ và nhãn "Chiếu tướng!".

**Luật (test trong `packages/xiangqi`, và thử tay trên UI)**

4. Perft thế khởi đầu: độ sâu 1 = 44, 2 = 1 920, 3 = 79 666.
5. Mỗi quân đi đúng bảng luật: tướng/sĩ không ra khỏi cung; tượng không qua sông và bị cản khi có quân ở mắt tượng; mã bị chặn khi có quân ở chân mã; pháo ăn chỉ khi có đúng một ngòi, không ăn khi không có hoặc có hai ngòi; tốt chưa qua sông không đi ngang, đã qua sông đi ngang được, không bao giờ lùi.
6. Nước làm hai tướng đối mặt không có quân ở giữa bị từ chối; nước để tướng mình bị chiếu bị từ chối; khi bị chiếu chỉ các nước giải chiếu là hợp lệ.
7. Chiếu bí: bên bị bí thua (`checkmate`). Hết nước đi khi không bị chiếu: bên hết nước **thua** (`stalemate`).
8. Lặp thế 3 lần: một bên chiếu ở mọi nước trong chu kỳ thì bên đó thua (`perpetual-check`); cả hai hoặc không bên nào chiếu liên tục thì hòa (`repetition`).
9. 120 nửa nước liên tiếp không ăn quân thì hòa (`move-limit`); cả hai bên không còn Xe/Pháo/Mã/Tốt thì hòa (`insufficient`). Chiếu bí ở đúng nước thứ 120 vẫn là chiếu bí.
10. Ký hiệu Việt đúng cho các ví dụ `P2-5`, `M8.7`, `X1/1`, tượng/sĩ (số là cột đến), hai quân cùng cột (`Xt`/`Xs`), cho cả Đỏ và Đen (cột đánh số từ phải sang của bên đi).

**Online**

11. Tạo phòng trong < 2 s ra Phòng chờ, mã 6 ký tự đúng bảng chữ, URL `/games/chinese-chess?room=<mã>`; mặc định 15+10 và Ngẫu nhiên (hoặc lựa chọn lần trước).
12. Mở link ở trình duyệt thứ hai: vào ván ngay, mỗi bên thấy màu mình ở dưới, **Đỏ đi trước**; nước đi hiện bên kia < 500 ms. Mã sai: "Phòng không tồn tại hoặc đã hết hạn."; người thứ ba: "Phòng đã đủ 2 người."
13. Gửi nước sai luật, sai lượt hoặc sai cú pháp (sửa tin nhắn bằng DevTools) thì server từ chối, bàn hai bên không đổi. Mọi kết quả ở tiêu chí 7–9 do server quyết và hiện giống nhau ở hai máy.
14. Đồng hồ, hết giờ (cả khi hai tab đều đóng), hết giờ khi bên còn giờ không còn quân tấn công thì hòa, huỷ ván 60 s, xin hòa, đầu hàng, ván mới đổi màu, nối lại khi rớt mạng và sau tải lại, lỗi mất kết nối quá 2 phút: hành vi như tiêu chí 10–18 của `chess.md`.
15. Server: `Origin` lạ bị `403`; tin > 2 KB hoặc > 20 tin/giây thì đóng socket; phòng cờ tướng và phòng cờ vua tách biệt (mã phòng cờ tướng mở bằng route `/rooms/...` của Chess trả `404` và ngược lại).
16. **Chess không đổi hành vi:** `room-logic.test.ts` và `room-logic.qa.test.ts` của Chess qua mà không sửa nội dung kiểm tra; qa chạy lại tiêu chí online 3–15 của `chess.md` đạt.

**Chơi với máy**

17. Tab Chơi với máy: mặc định Vừa + Ngẫu nhiên; "Bắt đầu" vào ván < 500 ms, URL `?mode=ai`, không có request mạng nào trong suốt ván. Cầm Đen thì máy đi nước đầu sau khoảng 600 ms.
18. Máy luôn trả nước hợp lệ; nước máy hiện không sớm hơn 600 ms và không muộn hơn ngân sách mức + 150 ms; khi máy nghĩ không có long task > 50 ms trên main thread ở cả ba mức (DevTools Performance).
19. Engine (`engine.test.ts`): Vừa và Khó luôn chọn nước chiếu bí khi có bí 1 nước; Khó tìm được bí 2 nước trong các thế test; Vừa không để mất Xe không được bảo vệ trong thế test đơn giản; Dễ có ngẫu nhiên nhưng tất định khi cố định `random`; với `deadlineMs` 100 ms trả kết quả < 250 ms và luôn là nước hợp lệ; engine không chọn nước dẫn tới chính mình thua vì chiếu dai khi còn nước khác.
20. Gợi ý, Đi lại (cả khi máy đang nghĩ, sau khi ván kết thúc, `disabled` đầu ván khi cầm Đen, không có sau đầu hàng), Đầu hàng có xác nhận, Ván mới, Về sảnh: như tiêu chí 11–13, 17 của `chess-vs-computer.md`.
21. Tải lại giữa ván khôi phục đúng thế, mức, màu, danh sách nước, trạng thái có trợ giúp; tới lượt máy thì máy đi tiếp. Dữ liệu `localStorage` hỏng hoặc bị chặn: không lỗi, coi như không có ván dở.
22. Worker chạy được khi game nằm trong shell (dev :5173 và bản build) và standalone :5178, không có `SecurityError`. Giả lập lỗi Worker: hiện "Máy gặp lỗi khi tính nước đi." với Thử lại/Về sảnh, ván không mất.

**Điểm, khách, thoát**

23. Đã đăng nhập: thắng online thì `ctx.bus` nhận đúng một `score:submit` `{ gameId: "chinese-chess", score: 1 }` và bảng `scores` có dòng mới; tải lại không emit lại. Với máy chỉ emit khi thắng mức Khó không trợ giúp (chiếu bí, máy hết nước, máy chiếu dai). Thua, hòa, huỷ, thắng mức Dễ/Vừa, thắng có trợ giúp: không emit, thẻ kết quả hiện đúng dòng điểm.
24. Khách có Supabase thấy "Đăng nhập" ở Sảnh/Phòng chờ, đăng nhập xong quay lại đúng URL (giữ ghế hoặc ván dở). Khách không có `.env` chơi được cả online và với máy, không lỗi console.
25. Thoát giữa ván online hỏi xác nhận; mọi chỗ khác emit `game:exit` ngay. Mở rồi thoát game 20 lần (kể cả khi máy đang nghĩ và khi đang ở phòng online): không còn WebSocket hay Worker nào sống, heap không tăng dần, không `setState` sau unmount.

**Giao diện, a11y, chất lượng**

26. Mobile 360 px: không cuộn ngang, bàn rộng hết khung, mỗi điểm trên bàn bấm trúng dễ (vùng bấm >= 32 px), nút HUD và hàng nút >= 44 px cao. Icon quân hiển thị giống nhau trên Windows, macOS, iOS, Android (Chrome).
27. Chơi hết một ván (online và với máy) chỉ bằng bàn phím được; trình đọc màn hình đọc nước đối thủ/máy kiểu "Đen: Mã 8 tiến 7", "Chiếu tướng" và kết quả.
28. Khi đứng yên không có rAF chạy liên tục; quân trượt mượt (60 fps) trên điện thoại tầm trung.
29. Test có: `packages/xiangqi` (tiêu chí 4–10), `room-logic` cho phòng cờ tướng (nước hợp lệ/không, sai lượt, `ply` cũ, kết quả theo luật cờ tướng, hết giờ khi không còn quân tấn công), `engine.test.ts`, `store.test.ts`, `clock.test.ts`. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Câu hỏi mở / quyết định chờ Kam xác nhận

1. **Server:** ✅ Kam hỏi có kế thừa `chess-server` mà không ảnh hưởng Chess được không. Trả lời: **được, không sửa file logic Chess nào** (xem "Tech decisions"): file mới `xiangqi-room.ts`/`xiangqi-logic.ts`, `ChessRoom`, `room-logic.ts` và test của Chess giữ nguyên; chỉ cộng thêm route và binding. Đổi lại nhân bản ~400 dòng, sửa lỗi ở phòng Chess sau này không tự áp sang cờ tướng.
2. **Protocol:** dùng lại `packages/chess-protocol`, chỉ thêm 3 lý do kết thúc. Đề xuất: đồng ý.
3. **Luật:** tự viết `packages/xiangqi`, không dùng thư viện (các gói có sẵn GPL-3.0 hoặc còn non). ✅ Kam đồng ý (14/12).
4. **Thời gian online:** dùng lại 3+2, 5+0, 10+0, 15+10; mặc định **15+10** (ván cờ tướng thường dài hơn cờ vua). Đề xuất: đồng ý.
5. **Hòa lặp / chiếu dai:** lặp 3 lần thì xét chiếu dai (bên chiếu liên tục thua), còn lại hòa; **không** xét "đuổi dai". ✅ Kam đồng ý (14/12).
6. **Giới hạn nước:** 60 nước (120 nửa nước) không ăn quân thì hòa; không còn quân tấn công ở cả hai bên thì hòa. ✅ Kam đồng ý (14/12).
7. **Hết nước đi:** bên hết nước **thua** (luật cờ tướng), cùng xử lý như chiếu bí về điểm. ✅ Kam đồng ý (14/12).
8. **Khách chơi online:** được, như Chess. Đề xuất: đồng ý.
9. **Quân:** ✅ Kam tự làm bộ 7 icon SVG (`assets/icons/`), thay cho font hệ thống. Hệ quả: bỏ tuỳ chọn "Chữ Việt" (chỉ là đường lui khi thiếu font CJK), Đỏ/Đen phân biệt bằng màu đĩa. Kam đã duyệt bỏ "Chữ Việt" (14/12).
10. **Màu:** Đỏ / Đen, Đỏ đi trước; người chơi chọn Đỏ / Ngẫu nhiên (mặc định) / Đen; ván mới online đổi màu. Đề xuất: đồng ý.
11. **Ký hiệu nước đi:** kiểu Việt (`P2-5`, `M8.7`, `X1/1`) trong danh sách nước; ICCS chỉ dùng nội bộ. Đề xuất: đồng ý.
12. **Chơi với máy:** 3 mức Dễ/Vừa/Khó, Gợi ý và Đi lại không giới hạn, không đồng hồ, không xin hòa, giữ ván dở, giống hệt Chess. ✅ Kam đồng ý (14/12).
13. **Điểm:** thắng online = 1; với máy chỉ thắng mức Khó không trợ giúp = 1; `game_id = "chinese-chess"`. ✅ Kam đồng ý (14/12).
14. **Tên và cổng:** tên hiển thị "Cờ tướng", id `chinese-chess`, federation `chinese_chess`, cổng dev **5178**, Worker game `playground-chinese-chess`, Worker server giữ `playground-chess-server`. Đề xuất: đồng ý.
15. **Code chung hai game cờ:** copy rồi sửa (net, clock, bot, Lobby), chưa tách package. Đề xuất: đồng ý; tách khi có game cờ thứ ba.
