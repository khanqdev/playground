# Chess: chơi với máy

Status: approved Mockup: docs/design/chess-vs-computer.html

## Problem and goal

- **Vì sao:** game Chess hiện chỉ chơi online, cần hai người và cần `apps/chess-server`. Người chơi một mình (hoặc khi server lỗi, mất mạng) không có gì để chơi. Spec gốc `docs/specs/chess.md` để "chơi với máy" ở ngoài phạm vi; spec này bổ sung nó.
- **Cho ai:** một người chơi, khách hoặc đã đăng nhập, desktop hoặc điện thoại.
- **Mục tiêu:** từ Sảnh chọn "Chơi với máy", chọn mức (Dễ, Vừa, Khó) và màu, chơi ngay trên đúng bàn cờ 3D hiện có. Máy tính nước đi **hoàn toàn ở trình duyệt** trong một Web Worker, không gọi `chess-server`, chạy được khi khách và khi mất mạng (sau khi game đã tải). Có Gợi ý, Đi lại, Đầu hàng, Ván mới; ván dở được giữ khi tải lại trang. Thắng máy ở mức Khó (không đi lại, không gợi ý) được 1 điểm qua `score:submit`.
- **Ngoài phạm vi:** engine mạnh kiểu Stockfish, thêm mức thứ 4 trở lên, đồng hồ khi chơi với máy, xin hòa với máy, máy tự đầu hàng, phân tích ván sau khi chơi, sách khai cuộc, xuất PGN, thế cờ tuỳ chọn (FEN), bảng điểm riêng cho chơi với máy, kéo thả quân (vẫn bấm chọn rồi bấm ô đích như online).
- **Thay đổi ngoài game:** không có. Shell, `packages/sdk`, `packages/chess-protocol`, `apps/chess-server`, Supabase và manifest đều giữ nguyên.

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/chess] --> W{Tạo được WebGL?}
  W -- không --> U[Màn Không hỗ trợ, như spec gốc]
  W -- có --> Q{URL}
  Q -- ?room=... --> R[Luồng online, như spec gốc]
  Q -- ?mode=ai và có ván dở hợp lệ --> P
  Q -- không có / ?mode=ai mà không có ván dở --> L[Sảnh]
  L -- tab Chơi với máy: chọn mức + màu, Bắt đầu --> N[Ván mới, URL thành ?mode=ai]
  L -- có ván dở: Tiếp tục --> P
  L -- có ván dở: Bỏ ván --> L
  N --> T{Ai đi trước?}
  T -- người cầm Trắng --> P[Lượt người chơi]
  T -- người cầm Đen --> B[Máy đang nghĩ]
  P -- đi quân hợp lệ --> E{Ván kết thúc?}
  E -- không --> B
  B -- Worker trả nước, đã đủ thời gian tối thiểu --> E2{Ván kết thúc?}
  E2 -- không --> P
  E -- có --> O[Kết thúc ván]
  E2 -- có --> O
  P -- Gợi ý --> H[Máy tìm gợi ý, tô ô từ/đến] --> P
  P & B -- Đi lại --> P
  P & B -- Đầu hàng + xác nhận --> O
  B -- Worker lỗi / quá hạn --> X[Thông báo lỗi máy + Thử lại]
  X -- Thử lại --> B
  O -- thắng, mức Khó, không đi lại/gợi ý --> S[emit score:submit score 1]
  O -- Ván mới --> N
  O -- Đi lại, nếu ván chưa kết thúc bằng đầu hàng --> P
  O -- Về sảnh --> L
  L & P & B & O -- icon Thoát --> XX[emit game:exit, ván dở vẫn được lưu]
```

1. **Vào Sảnh:** Sảnh có thêm một hàng chọn chế độ ở trên cùng (dùng lại `RadioGroup` hiện có): **"Chơi online"** (mặc định, nội dung như hiện tại) và **"Chơi với máy"**. Lựa chọn lần trước được nhớ trong `playground:chess:prefs`.
2. **Tab Chơi với máy:** chọn **mức** (Dễ, **Vừa mặc định**, Khó, mỗi ô có dòng phụ mô tả ngắn) và **màu** (Trắng, **Ngẫu nhiên mặc định**, Đen; cùng 3 ô như Tạo phòng), nút **"Bắt đầu"** (default). Dưới nút có dòng nhỏ "Chỉ thắng ở mức Khó, không đi lại và không dùng gợi ý mới được tính điểm." Khách có Supabase thấy thêm `LoginHint` "Đăng nhập để lưu số ván thắng." như tab online. Tab này **không gọi mạng**, không cần server.
3. **Có ván dở** (đọc từ `localStorage`): trong tab Chơi với máy, phía trên form hiện thẻ "Ván đang dở: Vừa · Bạn cầm Trắng · 12 nước" với nút **"Tiếp tục"** (default) và **"Bỏ ván"** (ghost, không hỏi xác nhận vì không mất điểm gì). Bấm "Bắt đầu" khi đang có ván dở thì ván dở bị thay bằng ván mới.
4. **Bắt đầu:** game tạo ván mới (id ngẫu nhiên `crypto.randomUUID()`), lưu vào `localStorage`, đổi URL bằng `history.replaceState` thành `/games/chess?mode=ai` (giống cách `?room=` đang làm, shell không mount lại), camera về phía màu của người chơi. Nếu người chơi cầm Đen, máy đi trước.
5. **Lượt người chơi:** đi quân, phong cấp, đánh dấu ô y như chơi online (bấm hoặc bàn phím). Không có trạng thái "chờ server": nước đi áp dụng ngay vào ván cục bộ, quân trượt 200 ms.
6. **Lượt máy:** thanh của máy hiện "Đang nghĩ..." (spinner nhỏ), quân của người chơi không chọn được, dòng dưới bàn cờ "Máy đang nghĩ...". Main thread gửi `{ id, fen, level }` cho Worker; nước trả về được hiện **không sớm hơn 600 ms** kể từ lúc người chơi đi (cho cảm giác máy "nghĩ", và để người chơi kịp nhìn nước của mình trượt xong). Nước của máy trượt 200 ms, vùng `aria-live` đọc "Máy: Mã f6".
7. **Gợi ý:** chỉ khi đến lượt người chơi và ván đang diễn ra. Bấm "Gợi ý" thì nút chuyển loading, Worker tìm nước (thuật toán mức Vừa, tối đa 800 ms), bàn cờ tô ô đi và ô đến bằng màu gợi ý, `aria-live` đọc "Gợi ý: Mã g1 f3". Gợi ý mất khi người chơi đi quân bất kỳ hoặc bấm Gợi ý lần nữa. Ván bị đánh dấu "đã dùng gợi ý" ngay lần đầu bấm.
8. **Đi lại:** xem "Rules and logic". Đánh dấu ván "đã đi lại".
9. **Đầu hàng:** hỏi xác nhận "Đầu hàng ván này?" (dùng lại hộp xác nhận hiện có), xác nhận thì ván kết thúc, máy thắng.
10. **Kết thúc ván:** chiếu hết, hết nước đi, không đủ quân, lặp lại 3 lần, luật 50 nước (tự động, như online) hoặc đầu hàng. Thẻ kết quả hiện như online với dòng điểm theo quy tắc ở "Rules and logic". Nút: "Ván mới" (cùng mức và lựa chọn màu), "Đi lại" (chỉ khi được phép), "Về sảnh". Ván đã kết thúc bị xoá khỏi `localStorage`.
11. **Về sảnh:** URL bỏ `?mode=ai`, Sảnh mở ở tab Chơi với máy.
12. **Thoát:** icon Thoát emit `game:exit` **ngay, không hỏi xác nhận** (khác online: không có đồng hồ chạy, ván đã được lưu và tiếp tục được).
13. **Khách / không `.env` / mất mạng:** chơi với máy y hệt, không lỗi console. Không có Supabase thì không có nút Đăng nhập; thắng ở mức Khó vẫn emit `score:submit` và shell tự hiện "Chơi khách: điểm không được lưu." (hành vi có sẵn trong `Play.tsx`). Không dùng được `localStorage` thì vẫn chơi được, chỉ không giữ được ván khi tải lại.
14. **Lỗi máy:** Worker không tạo được, ném lỗi, hoặc không trả lời sau 5 s (ngân sách cộng biên) thì hiện thẻ "Máy gặp lỗi khi tính nước đi." với nút "Thử lại" (tạo Worker mới và gửi lại) và "Về sảnh". Ván không bị mất.

## Rules and logic

**Luật cờ:** chess.js như online, cùng một nguồn luật cho cả người và máy. Lặp lại 3 lần và luật 50 nước tự động hòa. Không có xin hòa.

**Ván cục bộ (thay cho `RoomState` của server):**

```ts
interface AiGame {
  v: 1; // phiên bản dữ liệu lưu
  id: string; // crypto.randomUUID()
  level: "easy" | "medium" | "hard";
  you: Color; // màu người chơi sau khi bốc "Ngẫu nhiên"
  moves: string[]; // UCI, như RoomState.moves
  result: GameResult | null; // dùng lại kiểu của chess-protocol; chỉ các reason: checkmate, resign, stalemate, insufficient, threefold, fifty
  assisted: boolean; // đã dùng Đi lại hoặc Gợi ý ít nhất một lần
}
```

Thế cờ luôn dựng lại từ `moves` bằng `analyze()` có sẵn trong `logic.ts`. Kết quả tính bằng chess.js sau mỗi nước (`isCheckmate`, `isStalemate`, `isInsufficientMaterial`, `isThreefoldRepetition`, `isDrawByFiftyMoves`), không do Worker quyết định.

**Trạng thái client (thêm vào `Phase` hiện có):** `ai`. Bên trong `ai`: `you-to-move` | `bot-thinking` | `over` | `bot-error`. Lớp phủ: `promotion`, `confirm-resign`, `hint-loading` (chỉ nút). Không dùng `reconnecting`, `waiting`, `draw-offer`, `rematch-offer`, đồng hồ.

**Mức độ (một engine, ba bộ tham số):**

| Mức | Dòng phụ trong Sảnh   | Tìm kiếm                                                    | Ngân sách thời gian | Ngẫu nhiên                                                                                |
| --- | --------------------- | ----------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------- |
| Dễ  | "Mới học, hay sơ hở"  | độ sâu 1 + tìm tiếp nước ăn quân (quiescence) tối đa 2 nước | 200 ms              | cộng nhiễu ±150 centipawn mỗi nước gốc; 20% số nước chọn ngẫu nhiên trong 3 nước tốt nhất |
| Vừa | "Chơi chắc, ít sơ hở" | độ sâu 2, quiescence đầy đủ                                 | 600 ms              | nhiễu ±30 cp                                                                              |
| Khó | "Tính sâu, khó thắng" | iterative deepening tới độ sâu 5, quiescence đầy đủ         | 1500 ms             | nhiễu ±10 cp chỉ trong 8 nửa nước đầu (để khai cuộc không lặp lại); sau đó 0              |

- Engine: negamax + alpha-beta, iterative deepening, sắp xếp nước (nước tốt nhất của vòng trước, ăn quân theo MVV-LVA, phong cấp), quiescence chỉ xét ăn quân và phong cấp. Đánh giá = vật chất (P 100, N 320, B 330, R 500, Q 900) + bảng điểm vị trí (piece-square tables) cho từng loại quân, vua có bảng trung cuộc và tàn cuộc. Chiếu hết = ±100000 trừ độ sâu (thích chiếu hết sớm). Thế hòa (lặp, 50 nước, không đủ quân, hết nước đi) = 0.
- **Ngân sách thời gian là cứng:** engine kiểm tra hạn mỗi 1024 nút, hết hạn thì dừng và trả nước tốt nhất của vòng đã xong (luôn có ít nhất kết quả độ sâu 1). Độ sâu ghi trong bảng là trần, không bắt buộc đạt được trên máy yếu.
- Mức Dễ phải thắng được bởi người mới (nó hay bỏ quân); mức Khó ước chừng 1300–1600 Elo. Đây là mục tiêu cảm nhận, không phải tiêu chí test.

**Thời gian tối thiểu:** nước của máy hiện sau `max(thời gian tính, 600 ms)` tính từ lúc người chơi đi (hoặc từ lúc bắt đầu ván nếu máy đi trước). Gợi ý không có thời gian tối thiểu.

**Đi lại (takeback):**

- Được ở mọi mức, không giới hạn số lần.
- Đến lượt người chơi: bỏ 2 nửa nước (nước của máy và nước trước đó của người chơi).
- Máy đang nghĩ: huỷ yêu cầu đang chạy (terminate Worker, tạo Worker mới), bỏ 1 nửa nước (nước vừa đi của người chơi).
- Sau khi ván kết thúc bằng chiếu hết/hòa: được, bỏ về nước gần nhất của người chơi (bỏ 1 hoặc 2 nửa nước sao cho tới lượt người chơi), `result` trở về `null`. Ván kết thúc bằng **đầu hàng**: không được đi lại.
- `disabled` khi chưa có nước nào của người chơi (ví dụ người chơi cầm Đen và mới chỉ có nước đầu của máy).
- Bàn cờ đặt lại thế cờ không tween (như khi nối lại online), gợi ý và ô đang chọn bị xoá.

**Ván mới:** cùng mức; màu theo lựa chọn ban đầu ("Ngẫu nhiên" thì bốc lại). `assisted = false`, id mới. Nếu màu đổi thì camera xoay sang phía mới (dùng `resetView`).

**Điểm:**

- Emit `score:submit` `{ gameId: ctx.gameId, score: 1 }` **đúng một lần** khi: người chơi thắng bằng chiếu hết, mức `hard`, `assisted === false`. Đánh dấu bằng `localStorage["playground:chess:ai-scored:<id>"]` trước khi emit để tải lại hoặc đi lại rồi thắng lại không emit lần nữa. (Đi lại sau khi thắng đặt `assisted = true` nên cũng không được điểm lần hai.)
- Thắng ở mức Dễ/Vừa, hoặc có đi lại/gợi ý: không emit. Thua, hòa: không emit.
- Lý do: bảng `scores` (`game_id = "chess"`) hiện đếm số ván thắng online. Nếu mọi ván thắng máy đều tính thì người chơi spam mức Dễ để lấy điểm. Chỉ tính mức Khó không trợ giúp giữ ý nghĩa "ván thắng thật". Điểm chung `game_id` với online, không thêm schema.
- Dòng điểm trong thẻ kết quả:
  - được tính, đã đăng nhập: "+1 ván thắng đã lưu"
  - được tính, khách: "Chơi khách: không lưu"
  - thắng mức Dễ/Vừa: "Thắng mức Khó để được tính điểm"
  - thắng có trợ giúp: "Có đi lại hoặc gợi ý: không tính điểm"
  - thua/hòa: không có dòng.

**Tên hiển thị:** thanh của máy: "Máy · Dễ" / "Máy · Vừa" / "Máy · Khó" với icon máy thay chấm màu tên (vẫn có chấm màu quân). Thanh của mình: tên như online ("Khách" hoặc phần trước "@").

**Văn bản kết quả** (mở rộng `resultText`): "Bạn thắng!" / "Bạn thua" / "Hòa"; lý do "Chiếu hết", "Bạn đã đầu hàng", các lý do hòa có sẵn. Không có "Đối thủ hết giờ", "Ván bị huỷ".

## Screens and states

Bố cục, khung, breakpoint và phong cách giữ đúng `docs/design/chess.html` (cột 560 px, vẽ ở 360 px và ~768 px). Designer chỉ vẽ phần **khác** online; phần dùng lại thì ghi chú "như chess.html".

1. **Sảnh, tab Chơi online:** như hiện tại, chỉ thêm hàng chọn chế độ "Chơi online / Chơi với máy" ở trên cùng (cùng kiểu `RadioGroup` ô toggle, rộng hết cột).
2. **Sảnh, tab Chơi với máy:** khối "Chơi với máy": nhóm "Mức độ" (3 ô Dễ, Vừa, Khó, mỗi ô có dòng phụ, như ô thời gian có chữ "Chớp/Nhanh"), nhóm "Bạn cầm quân" (3 ô như Tạo phòng), nút "Bắt đầu", dòng chú thích điểm. Biến thể khách có `LoginHint`. Bàn cờ 3D xoay chậm phía trên như Sảnh hiện tại.
3. **Sảnh, có ván dở:** thẻ "Ván đang dở" (mức, màu, số nước, có thể thêm thumbnail nhỏ không bắt buộc) với "Tiếp tục" và "Bỏ ván", nằm trên form.
4. **Đang chơi, lượt người chơi** (`you-to-move`): như màn Đang chơi online nhưng: thanh máy (icon máy, "Máy · Vừa", quân đã ăn, **không có đồng hồ**), thanh mình (không đồng hồ), **hàng nút: "Gợi ý" (icon bóng đèn), "Đi lại" (icon hoàn tác), "Đầu hàng"** (outline/destructive như online). HUD: Badge "Với máy · Vừa" thay cho Badge mã phòng, **không có chấm kết nối**. Danh sách nước đi như online.
5. **Máy đang nghĩ** (`bot-thinking`): thanh máy nổi bật (nền `primary` như đồng hồ đang chạy ở online) với spinner + "Đang nghĩ..."; dòng dưới bàn "Máy đang nghĩ..."; nút Gợi ý `disabled`, Đi lại vẫn bấm được.
6. **Gợi ý:** nút Gợi ý loading (spinner, `disabled`); sau đó trên bàn tô **ô đi và ô đến bằng màu gợi ý riêng** (phân biệt rõ với "nước vừa đi", "ô đang chọn" và chấm nước đi; designer chọn màu, ví dụ tông `brand`/xanh dương, và một hiệu ứng nhẹ như viền nhấp nháy chậm). Vẽ ở cả góc 3D và Nhìn từ trên.
7. **Đi lại `disabled`:** trạng thái đầu ván khi người chơi cầm Đen.
8. **Phong cấp, xác nhận đầu hàng:** như chess.html.
9. **Kết thúc ván** (`over`): thẻ nổi như online, vẽ đủ biến thể: (a) thắng mức Khó được điểm, đã đăng nhập; (b) thắng mức Vừa "Thắng mức Khó để được tính điểm"; (c) thắng có trợ giúp; (d) thua chiếu hết; (e) hòa; (f) thua do đầu hàng (không có nút Đi lại). Nút: "Ván mới" default, "Đi lại" outline (trừ đầu hàng), "Về sảnh" ghost/outline.
10. **Lỗi máy** (`bot-error`): thẻ nổi trên bàn cờ (bàn vẫn thấy thế cờ): "Máy gặp lỗi khi tính nước đi." + "Thử lại" (default) + "Về sảnh".
11. **Mobile 360 px:** hàng ba nút Gợi ý / Đi lại / Đầu hàng gọn một hàng (icon + chữ ngắn, mỗi nút >= 44 px cao); thanh máy khi đang nghĩ; thẻ kết quả.
12. **Focus bàn phím:** ring cho các nút mới và ô bàn cờ như chess.html.

Ghi chú tương tác cho designer (`<!-- note: -->`): nước của máy hiện sau tối thiểu 600 ms; gợi ý mất khi đi quân; đi lại đặt thế cờ ngay không tween; không có đồng hồ ở bất kỳ đâu trong chế độ này.

Không cần vẽ: màn online (đã có), loading/lỗi tải game (shell lo), Không hỗ trợ WebGL (như chess.html).

## Data and contract

- **`GameContext`:** `ctx.gameId`, `ctx.bus` (`score:submit`, `game:exit`, `auth:login`); `ctx.user` cho tên hiển thị và dòng điểm; `ctx.supabase` chỉ để quyết định nút Đăng nhập. Không gọi Supabase.
- **Event:** không thêm event mới, không đổi `packages/sdk/src/events.ts`.
- **Supabase:** không đổi bảng hay RLS.
- **`apps/chess-server`, `packages/chess-protocol`:** không đổi. Game chỉ import thêm kiểu có sẵn (`Color`, `ColorChoice`, `GameResult`).
- **URL:** `?mode=ai` (đặt bằng `history.replaceState`). `?room=` được ưu tiên nếu có cả hai. `?mode=ai` không có ván dở hợp lệ thì mở Sảnh tab Chơi với máy và xoá `?mode` khỏi URL. Giá trị `mode` khác thì bỏ qua.
- **localStorage** (mọi chỗ đọc đều bọc try/catch, dữ liệu sai thì coi như không có, giống `storage()` trong `net.ts`):
  - `playground:chess:ai` = `AiGame` JSON, ghi sau **mỗi** thay đổi (nước đi, đi lại, gợi ý, ván mới), xoá khi ván kết thúc. Khi đọc: kiểm `v === 1`, `level`/`you` hợp lệ, `moves` là mảng chuỗi và dựng lại được bằng chess.js; sai thì xoá.
  - `playground:chess:ai-scored:<id>` = `"1"` khi đã emit điểm.
  - `playground:chess:prefs` thêm trường `mode: "online" | "ai"`, `aiLevel`, `aiColor` (mặc định `"online"`, `"medium"`, `"random"`), `loadPrefs` kiểm từng trường như hiện tại.
- **Worker message** (kiểu nằm trong `src/ai/protocol.ts`, chỉ game dùng):
  - main → worker: `{ id: number, moves: string[], level: "easy" | "medium" | "hard", kind: "move" | "hint" }`. Gửi `moves` (UCI) thay vì FEN vì FEN không đủ lịch sử để engine nhận ra lặp 3 lần; Worker tự dựng lại bằng chess.js (ván 200 nửa nước < 20 ms, nằm trong Worker). `kind: "hint"` dùng tham số mức Vừa, ngân sách 800 ms, bất kể `level`.
  - worker → main: `{ id, uci: string, depth: number, nodes: number, ms: number }` hoặc `{ id, error: string }`. Main bỏ qua kết quả có `id` cũ.

## Tech decisions

- **Engine: tự viết alpha-beta trên chess.js, chạy trong Web Worker.** Không thêm dependency. So sánh các lựa chọn (tra cứu 12/2026):
  - **Stockfish.js (npm `stockfish`)**: mạnh nhất; bản lite single-thread khoảng 1,7 MB (dưới giới hạn 25 MiB/file của Cloudflare), bản full khoảng 94 MB (vượt giới hạn), bản multi-thread cần COOP/COEP (cross-origin isolation) mà shell không có. **Giấy phép GPL-3.0**: phân phối kèm bundle thì phải công bố mã nguồn tương ứng theo GPL, repo hiện không có LICENSE. Quá mạnh so với nhu cầu, phải tự hạ sức bằng `Skill Level`. Không chọn.
  - **js-chess-engine** (MIT, TypeScript, 5 mức có sẵn): gọn, nhưng có bộ sinh nước riêng (hai nguồn luật cạnh tranh với chess.js), mức cao dùng bảng băm tới 20 MB trong trình duyệt, gọi đồng bộ nên vẫn phải bọc Worker. Không chọn ở bước này; là **phương án dự phòng** nếu engine tự viết quá yếu ở mức Khó (đổi được vì engine nằm sau một hàm `searchBestMove`).
  - **Tự viết trên chess.js** (đã có trong bundle): khoảng 200–300 dòng, một nguồn luật, test được bằng vitest, không vướng giấy phép, kích thước thêm vài KB. chess.js sinh nước chậm (ước vài chục nghìn nút/giây) nên sức mạnh giới hạn khoảng 1300–1600 Elo ở 1,5 s: đủ cho "chơi với máy" của playground. **Chọn.**
- **Nơi đặt code** (trong `apps/game-chess/src`):
  - `ai/engine.ts`: hàm thuần `searchBestMove(moves: string[], level, opts?: { deadlineMs?: number, random?: () => number }): { uci, depth, nodes }`, cùng bảng điểm và tham số mức. Không đụng DOM/Worker. Có `engine.test.ts`.
  - `ai/ai.worker.ts`: nhận message, gọi `searchBestMove`, trả kết quả.
  - `ai/bot.ts`: tạo/huỷ Worker, `request(kind, moves, level): Promise<string>` với id, timeout 5 s, `cancel()` (terminate + tạo lại khi cần), `dispose()`.
  - `ai/store.ts`: đọc/ghi/kiểm tra `AiGame` và cờ đã tính điểm; có `store.test.ts`.
  - `Lobby.tsx`: hàng chọn chế độ, form chơi với máy, thẻ ván dở.
  - `Chess.tsx`: thêm `phase: "ai"`. **Dùng lại** scene, `PlayerBar` (thêm prop ẩn đồng hồ và trạng thái "Đang nghĩ"), `MoveList`, `PromotionMenu`, `FloatCard`, `Overlay`, hộp xác nhận, `analyze`, `legalTargets`, `isPromotion`, `resultText` (mở rộng), bàn phím và `aria-live`. Không nhân bản cảnh 3D hay logic chọn quân. Nếu `Chess.tsx` (đang ~1050 dòng) phình quá, frontend được tách phần dùng chung đi quân thành một hook `useBoardInput`, nhưng không bắt buộc.
  - `scene.ts`: thêm `hint: { from, to } | null` vào `Marks` (thêm một màu trong `PALETTE`).
  - `ui.tsx`: thêm icon `cpu`, `bulb`, `undo`.
- **Tạo Worker từ remote (rủi ro chính):** game chạy trong trang của shell (origin `:5173` / shell prod) nhưng file Worker nằm ở origin của remote (`:5177` / `playground-chess` Worker). `new Worker(urlKhácOrigin)` bị trình duyệt chặn. Cách làm: lấy URL đã bundle bằng `import workerUrl from "./ai/ai.worker?worker&url"` rồi tạo Worker module từ Blob cùng origin chỉ chứa `import "<workerUrl tuyệt đối>";` (`new Worker(URL.createObjectURL(blob), { type: "module" })`). Module import khác origin cần CORS: dev đã có `cors: true`, prod đã có `Access-Control-Allow-Origin: *` trong `public/_headers`. `revokeObjectURL` khi dispose. Frontend phải kiểm cả dev qua shell, `pnpm --filter @playground/game-chess dev` (standalone) và bản build/preview; nếu `?worker&url` không cho URL tuyệt đối ở bản build thì dùng `new URL(workerUrl, import.meta.url).href`. Không đổi federation `shared`, không đổi vite config ngoài những gì cần cho worker (`worker: { format: "es" }` nếu cần).
- **Hiệu năng:**
  - Mọi tìm kiếm chạy trong Worker. Main thread không có long task > 50 ms khi máy nghĩ, khi gợi ý, khi đi lại hay khi khôi phục ván (`analyze` một ván 200 nửa nước trên main thread phải < 30 ms; vượt thì chỉ dựng lại một lần khi khôi phục rồi cập nhật dần).
  - Ngân sách thời gian Worker: Dễ 200 ms, Vừa 600 ms, Khó 1500 ms, Gợi ý 800 ms; kết quả về không trễ quá ngân sách + 150 ms trên laptop phổ thông. Timeout cứng 5 s thì coi là lỗi.
  - Bộ nhớ Worker < 50 MB (không dùng bảng băm lớn; nếu thêm transposition table thì giới hạn 2^18 mục).
  - Kích thước: chunk Worker < 40 KB gzip (chủ yếu là chess.js nhân bản trong Worker, chấp nhận vì Worker không dùng chung module với main).
  - Cảnh 3D: giữ nguyên ngân sách spec gốc (60 fps khi xoay, render theo nhu cầu, < 80 draw call). Máy nghĩ không làm rAF chạy liên tục; spinner là CSS.
- **Dọn dẹp khi unmount:** `bot.dispose()` (terminate Worker, revoke Blob URL, huỷ timer timeout và timer 600 ms), không emit event hay setState sau unmount. Đổi sang online/về sảnh/ván mới cũng huỷ yêu cầu đang chạy.
- **Accessibility:** `aria-live` đọc nước của máy ("Máy: Mã f6"), "Máy đang nghĩ" (một lần mỗi lượt), gợi ý ("Gợi ý: Mã g1 f3"), "Đã đi lại", kết quả ván. Nút Gợi ý/Đi lại có `aria-label` rõ và `aria-busy` khi loading. Bàn phím chơi hết ván được như online.
- **Tài liệu:** frontend cập nhật mô tả game trong README (game có chế độ chơi với máy). Manifest giữ nguyên; frontend có thể sửa `description` thành "Cờ vua 3D: chơi online với bạn bè hoặc với máy." ở cả hai file manifest (thay đổi dữ liệu, không phải code shell).

## Acceptance criteria

1. Sảnh có hàng chọn "Chơi online / Chơi với máy"; mặc định "Chơi online" lần đầu, sau đó nhớ lựa chọn lần trước (tải lại trang vẫn giữ). Luồng online không đổi hành vi (tiêu chí của `chess.md` vẫn đạt).
2. Tab Chơi với máy: mặc định Vừa + Ngẫu nhiên (hoặc lựa chọn lần trước); bấm "Bắt đầu" vào ván ngay < 500 ms, URL thành `/games/chess?mode=ai`, không có request mạng nào tới `chess-server` (DevTools Network) trong suốt ván.
3. Cầm Trắng: người chơi đi trước, bàn cờ phía Trắng gần mình. Cầm Đen: camera phía Đen, máy đi nước đầu sau khoảng 600 ms. "Ngẫu nhiên" ra cả hai màu qua nhiều lần bắt đầu.
4. Sau mỗi nước của người chơi, máy trả lời bằng một nước hợp lệ; nước máy hiện không sớm hơn 600 ms sau nước người chơi và không muộn hơn ngân sách mức + 150 ms (laptop phổ thông, trừ trường hợp 600 ms lớn hơn).
5. Khi máy nghĩ: thanh máy hiện "Đang nghĩ...", quân người chơi không chọn được, Gợi ý `disabled`; DevTools Performance không có long task > 50 ms trên main thread ở cả ba mức.
6. Nhập thành, bắt tốt qua đường, phong cấp (4 loại) của người chơi chạy đúng; máy cũng thực hiện được các nước này (test engine trên thế cờ dựng sẵn) và máy phong cấp được hiển thị đúng quân.
7. Chiếu hết, hết nước đi, không đủ quân, lặp lại 3 lần, luật 50 nước kết thúc ván đúng kết quả và lý do, cho cả nước của người chơi và của máy.
8. Mức Vừa và Khó luôn chọn nước chiếu hết khi có chiếu hết 1 nước; mức Khó tìm được chiếu hết 2 nước trong các thế test; mức Vừa không để mất Hậu không được bảo vệ trong thế test đơn giản (`engine.test.ts`).
9. Mức Dễ chọn nước khác nhau qua nhiều lần chạy trên cùng thế cờ (có ngẫu nhiên); với `random` cố định thì kết quả tất định (test).
10. `searchBestMove` tôn trọng hạn: với `deadlineMs` 100 ms trả kết quả trong < 250 ms, luôn trả một nước hợp lệ khi còn nước đi (test).
11. Gợi ý: chỉ bấm được ở lượt người chơi; tô đúng ô đi và ô đến của một nước hợp lệ bằng màu khác các dấu khác; mất khi người chơi đi quân; ván bị đánh dấu có trợ giúp.
12. Đi lại: ở lượt người chơi bỏ 2 nửa nước; khi máy đang nghĩ thì huỷ máy và bỏ 1 nửa nước, máy không tự đi nước cũ sau đó; sau chiếu hết/hòa thì quay về lượt người chơi và ván tiếp tục; sau đầu hàng thì không có nút Đi lại; đầu ván khi cầm Đen thì `disabled`.
13. Đầu hàng có hỏi xác nhận; xác nhận thì hiện "Bạn thua · Bạn đã đầu hàng".
14. Điểm: đã đăng nhập, thắng mức Khó bằng chiếu hết không đi lại/gợi ý thì `ctx.bus` nhận đúng một `score:submit` `{ gameId: "chess", score: 1 }` và bảng `scores` có dòng mới; tải lại trang sau đó không emit lại. Thắng mức Dễ/Vừa, thắng có đi lại hoặc gợi ý, thua, hòa: không emit; thẻ kết quả hiện đúng dòng điểm tương ứng.
15. Tải lại trang giữa ván (`?mode=ai`): về đúng thế cờ, đúng mức, màu, danh sách nước, trạng thái có trợ giúp; nếu đang tới lượt máy thì máy đi tiếp. Mở `/games/chess` (không query) khi có ván dở: tab Chơi với máy hiện thẻ "Ván đang dở" với Tiếp tục/Bỏ ván hoạt động.
16. `localStorage["playground:chess:ai"]` bị sửa thành dữ liệu hỏng (JSON sai, nước đi không hợp lệ, `v` khác): game không lỗi, coi như không có ván dở và xoá khoá đó. `localStorage` bị chặn: vẫn chơi được, không lỗi chưa bắt.
17. Ván kết thúc thì ván dở bị xoá (tải lại không khôi phục ván đã xong); "Ván mới" giữ mức, màu theo lựa chọn ban đầu; "Về sảnh" bỏ `?mode=ai` và mở tab Chơi với máy.
18. `?room=X&mode=ai` vào luồng online; `?mode=ai` không có ván dở mở Sảnh và xoá `?mode`.
19. Khách không có `.env` và khi tắt mạng (DevTools Offline sau khi game đã tải): bắt đầu, chơi, gợi ý, đi lại, kết thúc ván đều được, không lỗi console. Khách có Supabase thấy nút Đăng nhập ở tab Chơi với máy; đăng nhập xong quay lại `/games/chess` (có `?mode=ai` nếu đang ở đó).
20. Thoát giữa ván emit `game:exit` ngay không hỏi; mở lại game thấy ván dở.
21. Worker hoạt động khi game chạy trong shell (dev :5173 và bản build/prod) và khi chạy standalone :5177: không có lỗi `SecurityError` tạo Worker khác origin.
22. Giả lập lỗi Worker (ví dụ ném lỗi trong worker hoặc chặn file worker): hiện "Máy gặp lỗi khi tính nước đi." với Thử lại (máy đi tiếp được khi hết lỗi) và Về sảnh; ván không mất.
23. Mở game, bắt đầu ván với máy, thoát giữa lúc máy đang nghĩ, lặp lại 20 lần: không còn Worker nào sống (DevTools Sources/Threads hoặc Memory), không cảnh báo WebGL context, heap không tăng dần, không `setState` sau unmount.
24. Mobile 360 px: không cuộn ngang; ba nút Gợi ý/Đi lại/Đầu hàng vừa một hàng, cao >= 44 px; Sảnh tab Chơi với máy vừa khung.
25. Chơi hết một ván với máy chỉ bằng bàn phím được; trình đọc màn hình đọc nước của máy, gợi ý và kết quả.
26. Test: `ai/engine.test.ts` (tiêu chí 6, 8, 9, 10, trả `null`/không gọi khi hết nước, thế hòa đánh giá 0) và `ai/store.test.ts` (đọc/ghi, dữ liệu hỏng, cờ đã tính điểm, prefs mới). `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Câu hỏi mở / quyết định chờ Kam xác nhận

1. **Lối vào:** hàng chọn "Chơi online / Chơi với máy" ở đầu Sảnh (nhớ lựa chọn). Đề xuất: đồng ý.
2. **Mức độ:** 3 mức Dễ / Vừa (mặc định) / Khó. Đề xuất: đồng ý.
3. **Engine:** tự viết alpha-beta trên chess.js trong Web Worker, không thêm dependency; không dùng Stockfish (GPL-3.0, bản full ~94 MB vượt 25 MiB, quá mạnh). Dự phòng: js-chess-engine (MIT) nếu mức Khó quá yếu. Đề xuất: đồng ý.
4. **Màu:** người chơi chọn Trắng / Ngẫu nhiên (mặc định) / Đen. Đề xuất: đồng ý.
5. **Đồng hồ:** không có khi chơi với máy. Đề xuất: đồng ý.
6. **Đi lại:** có, không giới hạn, mọi mức; dùng thì ván không tính điểm. Đề xuất: đồng ý.
7. **Gợi ý:** có, không giới hạn, tô ô đi/đến; dùng thì ván không tính điểm. Đề xuất: đồng ý.
8. **Đầu hàng / Ván mới:** có cả hai; không có xin hòa với máy. Đề xuất: đồng ý.
9. **Điểm:** chỉ thắng mức Khó bằng chiếu hết, không đi lại/gợi ý, mới emit `score:submit` 1 điểm, chung `game_id = "chess"` với online. Đề xuất: đồng ý (phương án khác: mỗi ván thắng mọi mức 1 điểm, nhưng dễ spam mức Dễ).
10. **Lưu ván dở:** `localStorage`, khôi phục khi tải lại và từ thẻ "Ván đang dở" ở Sảnh; thoát không hỏi xác nhận. Đề xuất: đồng ý.
11. **URL:** `?mode=ai` bằng `replaceState`; `?room=` ưu tiên. Đề xuất: đồng ý.
12. **"Máy đang nghĩ":** hiện ở thanh máy + dòng dưới bàn; nước máy hiện tối thiểu 600 ms sau nước người chơi. Đề xuất: đồng ý.
13. **Dùng lại:** bàn cờ 3D, cách đi quân, hộp phong cấp, thẻ kết quả, danh sách nước, hộp xác nhận đều dùng lại; chỉ thêm màu dấu "gợi ý" và 3 icon. Đề xuất: đồng ý.
