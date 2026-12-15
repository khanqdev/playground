# Pikachu cổ điển (Pikachu cổ điển)

Status: approved Mockup: docs/design/pikachu.html

## Problem and goal

- **Vì sao:** thêm game thứ 7 kiểu Pikachu/Onet, luật logic theo ô, chơi một người, không cần backend. Kiểm tra thêm một remote React thuần và thuật toán tìm đường chạy trên main thread.
- **Cho ai:** người chơi desktop (chuột) và điện thoại (chạm), cả khách lẫn người đăng nhập.
- **Mục tiêu:** bản **cổ điển**: chọn hai ô cùng hình thú, nếu nối được bằng đường tối đa 2 góc rẽ, không vướng ô khác, thì cả hai biến mất. Xóa hết bàn trước khi hết giờ thì qua bàn mới. Hết giờ thì thua; điểm gửi về shell.
- **Ngoài phạm vi (Kam đã chốt):** chế độ **dồn ô về một phía** (trọng lực: lên, xuống, trái, phải, ra giữa...) sau khi xóa cặp. Bản này các ô còn lại **đứng yên** tại chỗ.
- **Cũng ngoài phạm vi:** chơi nhiều người, vật phẩm/bonus ngẫu nhiên, đổi giao diện, cấp độ khó chọn tay, lưu ván dở.
- **Thay đổi ngoài game:** chỉ thêm hai dòng vào `apps/shell/public/manifest.local.json` và `manifest.json`, và `wrangler.jsonc` cho Worker mới. Không đổi shell, sdk, schema (xem mục Xếp hạng).

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/pikachu] --> R[Màn Sẵn sàng: chọn Cỡ bàn, nút Bắt đầu]
  R -- Bắt đầu --> P[Đang chơi bàn 1]
  P -- chọn 2 ô giống, nối được --> M[Vẽ đường nối 300 ms, xóa cặp, +10 điểm]
  P -- chọn 2 ô không nối được / khác hình --> F[Rung nhẹ, bỏ chọn]
  M --> C{Còn ô?}
  C -- hết --> N[Qua bàn: +thưởng giờ, bàn mới, +1 Lượt đổi và +1 Gợi ý]
  N --> P
  C -- còn --> V{Còn nước nối?}
  V -- còn --> P
  V -- hết --> S[Tự xáo ô còn lại, không trừ lượt, báo 'Hết nước đi, đã xáo bàn']
  S --> P
  P -- Đổi vị trí --> SH[Xáo ô còn lại, trừ 1 Lượt đổi]
  P -- Gợi ý --> H[Sáng 2 ô nối được 1,5 s, trừ 1 lượt gợi ý]
  P -- thanh thời gian về 0 --> O[Thua: overlay điểm, emit score:submit nếu > 0]
  P -- tab ẩn / mất focus / Esc --> Z[Tạm dừng, đồng hồ dừng]
  Z -- Tiếp tục --> P
  O -- Chơi lại --> R
  P -- icon Thoát --> Q[emit game:exit; nếu score > 0 gửi score:submit trước]
```

1. Shell tải remote `pikachu` theo manifest và gọi `mount(el, ctx)`.
2. **Sẵn sàng:** chọn Cỡ bàn (Nhỏ / Vừa / Lớn, nhớ lựa chọn), bấm Bắt đầu. Khách có Supabase thấy thêm nút "Đăng nhập" (giống Snake, `auth:login`).
3. **Đang chơi:** đồng hồ chạy từ lúc bàn hiện ra. Người chơi chọn hai ô.
4. **Khách** (`ctx.user === null`): chơi đủ chức năng, game vẫn emit `score:submit` (shell báo không lưu). Ô Xếp hạng hiện "-".
5. **Thoát:** icon Thoát ở HUD luôn có. Thoát giữa ván: nếu `score > 0` emit `score:submit` một lần rồi `game:exit`.

## Rules and logic

**Bàn và cỡ bàn**

Bàn gồm lưới ô chơi `cols x rows`, bao quanh bởi **một vòng viền trống** (Kam chọn: **đường nối được đi qua viền ngoài**, như Onet gốc). Vòng viền chỉ có trong logic tìm đường; trên màn hình để lề đủ chỗ vẽ đường nối.

| Cỡ bàn | Lưới (cột x hàng) | Ô   | Số loại thú | Mỗi loại |
| ------ | ----------------- | --- | ----------- | -------- |
| Nhỏ    | 10 x 6            | 60  | 15          | 4 ô      |
| Vừa    | 14 x 8            | 112 | 28          | 4 ô      |
| Lớn    | 16 x 9            | 144 | 36          | 4 ô      |

- Mặc định **Vừa**. Đổi Cỡ bàn giữa ván: hỏi xác nhận, rồi bắt đầu lại từ Bàn 1, điểm về 0 (như Chơi lại).
- **Mobile (< 640 px)** hiển thị bàn **xoay dọc** (`rows x cols`, cột và hàng đổi chỗ) để ô đủ lớn; logic nối đường dùng đúng cùng ma trận, chỉ khác cách vẽ. Ô tối thiểu 32 px; cuộn dọc trang được.
- Nếu bộ icon của Kam ít loại hơn cột "Số loại thú", dùng K loại có sẵn, chia số cặp đều vòng tròn (mỗi loại luôn xuất hiện **số chẵn** lần). Có 36 loại.
- Mỗi bàn mới tạo ngẫu nhiên các ô và **bảo đảm giải được**: bàn tạo xong phải còn ít nhất một cặp nối được; nếu không thì xáo lại (tối đa 50 lần, quá thì dựng bằng cách đặt cặp theo thứ tự xóa ngược).

**Luật nối (cốt lõi)**

Hai ô A, B cùng loại nối được khi tồn tại đường đi theo các đoạn thẳng ngang/dọc từ A tới B thỏa:

1. Tối đa **2 góc rẽ** (tối đa 3 đoạn thẳng).
2. Mọi ô trung gian trên đường là **ô trống** (đã xóa hoặc vòng viền); không đi xuyên qua ô còn thú, trừ hai đầu A và B.
3. Đường được phép đi trong vòng viền bao quanh bàn (một ô viền rộng).

Thuật toán: BFS theo (ô, hướng, số góc rẽ) trên lưới có viền, dừng khi tới B với rẽ <= 2; trả về danh sách điểm gấp khúc để vẽ. Hàm thuần `findPath(grid, a, b)` trong `src/engine/path.ts`, có unit test.

**Chọn ô**

- Bấm ô còn thú: chọn (viền sáng). Bấm lại chính ô đó: bỏ chọn.
- Chọn ô thứ hai: nếu cùng loại và `findPath` thấy đường thì vẽ đường nối 300 ms rồi xóa cả hai; ngược lại ô thứ hai thành ô đang chọn nếu **khác loại**, còn **cùng loại nhưng không nối được** thì rung cả hai 200 ms và bỏ chọn.
- Trong 300 ms vẽ đường, bỏ qua input mới (tránh chọn lỗi).

**Điểm, thời gian, lượt**

- **+10 điểm mỗi cặp** nối đúng.
- **Thưởng giờ:** khi xóa hết bàn, cộng thêm số **giây còn lại** (làm tròn xuống) vào điểm.
- **Thời gian mỗi bàn** = `round(cells x 2.5 giây x f)` với `f = max(0.5, 1 - 0.05 x (bàn - 1))`. Vừa bàn 1: 280 s; giảm dần tới nửa mức ở bàn 11. Hết giờ thì **thua**.
- **Lượt đổi** (Đổi vị trí): ban đầu **5**, mỗi bàn qua được +1, tối đa 9. Bấm Đổi vị trí xáo vị trí các ô còn lại (giữ nguyên số lượng mỗi loại) và trừ 1 lượt; bàn sau xáo phải còn nước nối (xáo lại tới khi có, tối đa 50 lần). Hết lượt thì nút `disabled`.
- **Gợi ý:** ban đầu **5**, mỗi bàn qua được +1, tối đa 9. Sáng một cặp nối được 1,5 s, trừ 1 lượt; không trừ điểm. Hết lượt thì `disabled`. Đồng hồ vẫn chạy khi xem gợi ý.
- **Hết nước nối** (Kam chọn): game **tự xáo**, **không trừ Lượt đổi**, hiện toast "Hết nước đi, đã xáo bàn". Không bao giờ thua vì kẹt.
- **Kỷ lục:** điểm tổng cao nhất, `localStorage["playground:pikachu:best"]` (bọc `try/catch` như Snake). Hiện cho cả khách.
- **Xếp hạng:** Kam đã chốt: hạng của ván này so với các ván trước của chính người chơi, đọc từ `scores` (RLS cho phép đọc điểm của mình); khách hiện "-".
- Điểm là số nguyên >= 0; `score = 0` không gửi.

**Máy trạng thái**

| Trạng thái | Sang      | Khi                                                      |
| ---------- | --------- | -------------------------------------------------------- |
| `ready`    | `playing` | Bắt đầu                                                  |
| `playing`  | `paused`  | Esc/P, tab ẩn, mất focus                                 |
| `paused`   | `playing` | Tiếp tục (nút, Esc/P)                                    |
| `playing`  | `playing` | xóa hết bàn: bàn + 1, tạo bàn mới, đặt lại đồng hồ       |
| `playing`  | `over`    | thanh thời gian về 0 (emit `score:submit` nếu score > 0) |
| `over`     | `ready`   | Chơi lại (quay về màn chọn Cỡ bàn)                       |
| bất kỳ     | (unmount) | Thoát (`game:exit`)                                      |

Đồng hồ chỉ đi ở `playing` và dùng mốc `performance.now()` (không cộng dồn theo setInterval) để không lệch khi tab bị trì hoãn. Trong lúc `paused`/`over` không có vòng lặp tốn CPU.

**Chơi lại giữa ván:** có hộp xác nhận (`AlertDialog` sẵn trong `packages/ui`) "Bỏ ván hiện tại?"; xác nhận thì ván hiện tại **không** gửi điểm (khác Thoát). Hết giờ thì Chơi lại không cần hỏi.

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl). Breakpoint: **mobile** < 640 px, **tablet trở lên** từ 640 px. Designer cần vẽ:

1. **HUD** (một hàng, xuống dòng gọn trên mobile): `Bàn N`, `Lượt đổi N`, `Điểm N`, `Kỷ lục N`, `Xếp hạng N` (khách: "-"), kèm icon Thoát (ghost, >= 44 px trên mobile). Dưới HUD là **thanh thời gian** (đầy -> cạn, đổi màu `primary` -> vàng -> `destructive` khi còn 20% và 10%, kèm số giây).
2. **Lưới thú:** ô vuông bo góc, nền sáng, hình thú ở giữa; ô trống thật sự rỗng (thấy nền bàn); vòng viền ngoài chừa lề cho đường nối. Ô đang chọn: viền `primary` dày + nền nhạt. Ô gợi ý: viền nhấp nháy 1,5 s. Ô sai: rung 200 ms.
3. **Đường nối:** đường gấp khúc SVG dày 4 px, màu `primary`, nối tâm hai ô, hiện 300 ms.
4. **Thanh nút dưới bàn:** `Âm thanh` (bật/tắt, đổi icon loa), `Đổi vị trí (N)`, `Gợi ý (N)` (đếm lượt trong ngoặc/badge), `Cỡ bàn` (menu Nhỏ/Vừa/Lớn, hiện cỡ hiện tại), `Chơi lại`. Nút hết lượt `disabled`. Mobile: lưới 2-3 nút mỗi hàng, mỗi nút >= 44 px cao.
5. **Sẵn sàng:** overlay với tiêu đề "Pikachu cổ điển", hướng dẫn 1 dòng ("Chọn hai thú giống nhau, nối được bằng tối đa 2 góc rẽ."), chọn Cỡ bàn (3 lựa chọn), nút "Bắt đầu"; khách có Supabase thêm "Đăng nhập" (outline; mobile xếp dưới, từ tablet cùng hàng bên phải).
6. **Tạm dừng:** overlay che bàn (để không nhìn lén khi dừng giờ), nút "Tiếp tục".
7. **Qua bàn:** toast/dải ngắn giữa bàn "Qua bàn N! +X giây thưởng", 1 s, rồi bàn mới (không chặn input quá 1 s).
8. **Toast xáo bàn:** "Hết nước đi, đã xáo bàn" 1,5 s.
9. **Thua (hết giờ):** overlay "Hết giờ!", điểm, kỷ lục (nhãn "Kỷ lục mới!"), bàn đã tới; nút "Chơi lại", "Đăng nhập" (chỉ khách có Supabase), "Thoát" dưới cùng.
10. **Hộp xác nhận** Chơi lại / Đổi Cỡ bàn giữa ván.
11. **Mobile 360 px:** bàn xoay dọc, ô >= 32 px; HUD 2 hàng; nút điều khiển dưới bàn.
12. **Focus bàn phím:** ô là `button`, có ring; Tab đi qua ô theo thứ tự đọc; Enter/Space chọn ô. Mỗi ô có `aria-label` "<tên thú>, hàng X cột Y".
13. Dòng trạng thái do shell sở hữu ("Đã lưu N điểm." / "Chơi khách: điểm không được lưu."): chỉ minh họa vị trí.

Không cần vẽ loading/lỗi tải (shell đã có). Ghi chú tương tác cho designer qua `<!-- note: -->`: ô biến mất có hiệu ứng mờ ≤ 150 ms, đường nối 300 ms, không animation dài khác.

## Data and contract

- **`GameContext`:** dùng `ctx.gameId` (`"pikachu"`), `ctx.bus`, `ctx.user` và `ctx.supabase` chỉ để quyết định nút Đăng nhập (`!ctx.user && ctx.supabase`) và đọc xếp hạng (chỉ khi cả hai khác null).
- **Event có sẵn:** `score:submit` `{ gameId, score }` (một lần mỗi ván, khi thua hoặc Thoát với `score > 0`), `game:exit` `{ gameId }`, `auth:login` `{ gameId }`. **Không thêm event mới.**
- **Supabase:** dùng bảng `scores` sẵn có, `game_id = "pikachu"`. Game chỉ **đọc** điểm của chính mình để tính hạng (RLS `select` cho phép); không ghi trực tiếp (shell ghi). Không đổi schema/RLS trong bản này.
- **Manifest:** thêm `{ id: "pikachu", name: "Pikachu cổ điển", description: "...", remote: "pikachu", entry: "http://localhost:5180/remoteEntry.js" }` vào `manifest.local.json` và entry production vào `manifest.json`.

## Tech decisions

- **Vị trí:** `apps/game-pikachu`, port **5180**, federation `name` = `pikachu`, expose `./game`, `react`/`react-dom` shared singleton như các game React khác; copy từ `apps/game-tictactoe`. Worker deploy `playground-pikachu` (`apps/game-pikachu/wrangler.jsonc`), `public/_headers` có CORS.
- **Render:** React + CSS grid (mỗi ô là `button`), đường nối là một lớp SVG phủ trên lưới. Không dùng canvas (cần a11y, 144 ô là nhỏ). Không thêm dependency.
- **Logic thuần, có test (vitest):** `src/engine/board.ts` (tạo bàn giải được, xáo, đếm), `src/engine/path.ts` (`findPath`, `hasMove`, `findHint`). Hàm `hasMove` duyệt các cặp cùng loại, dừng ở cặp đầu tiên nối được.
- **Hiệu năng:** cỡ Lớn 144 ô: `hasMove` tối đa vài nghìn cặp, mỗi cặp một BFS nhỏ trên lưới 18 x 11. Ngân sách: mỗi lần xóa cặp (gồm kiểm tra còn nước) < 16 ms, không long task > 50 ms; chạy trên main thread, không cần Web Worker. Nếu đo thấy vượt thì chuyển `hasMove` sang kiểm tra theo hàng/cột trước (nhanh hơn BFS) chứ không thêm worker. Vòng lặp: chỉ một `requestAnimationFrame` cho thanh giờ, vẽ lại thanh bằng CSS `transform`, không re-render lưới theo từng frame.
- **Icon thú:** Kam đã cung cấp **36 ảnh PNG** `assets/images/pikachu/pieces1.png` ... `pieces36.png` (pixel art, mỗi ảnh **40 x 50 px, nền ô be đã vẽ sẵn**, không trong suốt). Đủ 36 loại cho mọi cỡ bàn. Ảnh gốc giữ nguyên ở `assets/images/`; frontend copy vào `apps/game-pikachu/src/assets/` và import qua `src/animals.ts` (`ANIMALS: { id, name, src }[]`, id `pieces1`...). Hệ quả: ô có **tỉ lệ 4:5** (rộng:cao), vẽ bằng `<img>` với `image-rendering: pixelated`, kích thước nguyên số lần 40x50 khi có thể để không nhòe. Ảnh đã có nền ô nên ô còn thú dùng đúng ảnh, ô trống để lộ nền bàn. Lưu ý: 3 ảnh (`pieces19`, `pieces31`, `pieces35`) có viền đen mảnh khác các ảnh còn lại; giữ nguyên, báo Kam nếu muốn sửa. Số loại thú dùng theo bảng cỡ bàn (15 / 28 / 36), chọn ngẫu nhiên mỗi ván.
- **Âm thanh:** WebAudio tạo tiếng bíp ngắn bằng code (chọn, xóa cặp, sai, qua bàn, thua), không tải file. Mặc định bật; trạng thái lưu `localStorage["playground:pikachu:sound"]`; chỉ phát sau tương tác đầu tiên của người chơi (chính sách autoplay).
- **Lưu local:** `playground:pikachu:best`, `:size` (cỡ bàn), `:sound`; mọi đọc/ghi bọc `try/catch`.
- **Dọn dẹp:** listener `visibilitychange`, `blur`, bàn phím và rAF gỡ hết ở `unmount`; không rò rỉ khi mount lại (shell tạo container mới mỗi lần).
- **Component UI mới** (thêm bằng `pnpm dlx shadcn@latest add` trong `packages/ui`): `ToggleGroup` (chọn Cỡ bàn ở màn Sẵn sàng), `DropdownMenu` (menu Cỡ bàn dưới bàn). Màu vàng của thanh giờ dùng `amber-400` của Tailwind, chưa thêm token `warning`.
- **CSS:** chỉ `tailwindcss/theme` và `tailwindcss/utilities`, không preflight; dùng token `brand-*`/`primary` và shadcn Button/AlertDialog từ `@playground/ui`.

## Acceptance criteria

1. Game xuất hiện ở trang chủ shell chỉ nhờ manifest; mount/unmount sạch, mount lại nhiều lần không lỗi console.
2. Bàn Vừa đúng 14 x 8 ô, Nhỏ 10 x 6, Lớn 16 x 9; mỗi loại thú xuất hiện số chẵn lần; bàn mới luôn có ít nhất một nước nối.
3. `findPath` đúng: nối thẳng, 1 góc, 2 góc; **từ chối** đường cần 3 góc; từ chối khi bị ô thú chặn; **chấp nhận đường đi qua vòng viền ngoài**; hai ô khác loại không nối; kề nhau luôn nối được nếu cùng loại.
4. Chọn hai ô nối được thì vẽ đường 300 ms, rồi cả hai biến mất, **các ô còn lại đứng yên** (không dồn về phía nào), điểm +10.
5. Chọn hai ô cùng loại nhưng không nối được thì rung và bỏ chọn; chọn ô khác loại thì ô thứ hai thành ô đang chọn.
6. Bấm lại ô đã chọn thì bỏ chọn; input bị bỏ qua trong 300 ms vẽ đường.
7. Xóa hết bàn: cộng giây còn lại, bàn +1, bàn mới giải được, thời gian theo công thức, Lượt đổi và Gợi ý +1 (tối đa 9).
8. Hết giờ: trạng thái thua, emit `score:submit` đúng một lần nếu `score > 0`, hiện điểm và kỷ lục; điểm 0 không gửi.
9. Hết nước nối: tự xáo, **không trừ Lượt đổi**, có toast; sau xáo luôn còn nước nối.
10. Đổi vị trí: trừ 1 lượt, giữ nguyên số ô mỗi loại, sau xáo còn nước nối; hết lượt thì nút `disabled`. Gợi ý: sáng đúng một cặp nối được, trừ 1 lượt, hết lượt thì `disabled`, đếm lượt hiện trên nút.
11. Tab ẩn hoặc mất focus thì tự tạm dừng, đồng hồ dừng thật (quay lại không mất thêm giờ); Tiếp tục chạy tiếp đúng giây còn lại.
12. Chơi lại / đổi Cỡ bàn giữa ván có hộp xác nhận (mở hộp thì đồng hồ tạm dừng, đóng lại thì chạy tiếp); xác nhận thì không gửi điểm ván dở. Thoát giữa ván gửi `score:submit` (nếu > 0) rồi `game:exit`.
13. Kỷ lục lưu `localStorage`, "Kỷ lục mới!" hiện khi phá; `localStorage` ném lỗi thì game vẫn chạy.
14. Khách (`user` null): chơi bình thường; có Supabase thì có nút Đăng nhập (`auth:login`) ở Sẵn sàng và Thua, người đăng nhập không thấy; không Supabase thì không có nút; Xếp hạng hiện "-".
15. Âm thanh bật/tắt đúng, nhớ lựa chọn, không phát trước khi người chơi tương tác.
16. Mobile 360 px: không cuộn ngang, bàn xoay dọc, ô >= 32 px, nút điều khiển >= 44 px cao; desktop dùng chuột, không cần bàn phím nhưng Tab/Enter chọn được ô.
17. Hiệu năng: bàn Lớn, xóa một cặp (gồm kiểm tra nước) < 16 ms, không long task > 50 ms, thanh thời gian mượt (~60 fps).
18. `pnpm lint`, `format:check`, `typecheck`, `test`, `build` đều qua; unit test phủ `path.ts` và `board.ts`.

## Decisions

Đã chốt với Kam (14/12):

1. **Viền ngoài:** có, đường nối được đi qua vòng viền ngoài (Onet gốc).
2. **Hết nước nối:** tự xáo, không trừ Lượt đổi.
3. **Hết giờ:** thua; +10 điểm mỗi cặp, thưởng thêm giây còn lại khi xóa hết bàn.
4. **Hình thú:** Kam đã cung cấp 36 ảnh PNG pixel art 40 x 50 (`assets/images/pikachu/`).
5. **Phạm vi:** bản cổ điển, các ô đứng yên, không dồn về một phía.
6. **Xếp hạng:** hạng của ván này so với các ván trước của chính người chơi (không đổi schema); khách hiện "-".

Kam đã đồng ý (14/12, 21:36):

7. **Số liệu mặc định:** 5 Lượt đổi + 5 Gợi ý ban đầu, +1 mỗi bàn (tối đa 9); 2,5 s mỗi ô, giảm 5% mỗi bàn tới 50%; ba cỡ bàn 10x6 / 14x8 / 16x9.
8. **Thoát giữa ván:** vẫn gửi điểm hiện có; Chơi lại giữa ván thì bỏ điểm (có hộp xác nhận).
