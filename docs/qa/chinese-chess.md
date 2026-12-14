# QA Cờ tướng - 2026-12-14

Phạm vi: spec `docs/specs/chinese-chess.md` (approved), mockup `docs/design/chinese-chess.html`, nhánh `claude/project-thread-71rhpv`. Test bằng Playwright + chromium headless (cloud), shell và game chạy bằng `pnpm dev` ở máy cloud, `wrangler dev` cho server. Người test cũng là người viết code (không có agent `qa` riêng), nên nên xem đây là tự kiểm, không phải QA độc lập.

## Gates

| Lệnh                | Kết quả                                           |
| ------------------- | ------------------------------------------------- |
| `pnpm lint`         | pass                                              |
| `pnpm format:check` | pass                                              |
| `pnpm typecheck`    | pass                                              |
| `pnpm test`         | pass (xiangqi, chess-server, game-chinese-chess…) |
| `pnpm build`        | pass                                              |

## Đã kiểm

- **Luật (AC 4-10):** perft thế khởi đầu 44 / 1 920 / 79 666 đạt; test từng quân, tướng đối mặt, chiếu bí, hết nước (thua), hòa lặp, chiếu dai, 120 nửa nước, ký hiệu Việt (Đỏ và Đen, trước/sau, thoái).
- **Server (AC 13, 15, 16):** `/xiangqi/rooms` tạo (201), sai body (400), `GET` (200), phòng cờ tướng mở bằng route `/rooms/...` của Chess trả 404, `Origin` lạ 403, thiếu Upgrade 426. `room-logic.test.ts` và `room-logic.qa.test.ts` của Chess qua, không sửa dòng nào. Chess vẫn tạo phòng bình thường (201).
- **Online trong shell (AC 11, 12, 14 một phần):** hai trình duyệt, tạo phòng bằng Đỏ, người thứ hai vào bằng link, Đỏ đi `P2-5`, Đen đi `P8-5`, hiện đúng ở hai bên; đầu hàng cho bên kia thắng; không lỗi console.
- **Với máy (AC 17-22 một phần):** Dễ/Vừa trả nước sau ~0,7 s, Khó ~1,6 s (ngân sách 1,5 s + 150 ms); cầm Đen thì máy đi trước; Gợi ý tô điểm đi và đến; tải lại giữa ván khôi phục đúng; Đầu hàng và thẻ kết quả không có Đi lại; Worker chạy trong shell không có `SecurityError`; tự đấu 400 nửa nước giữa Dễ và Khó luôn ra nước hợp lệ.
- **Engine (AC 19):** chọn bí 1 nước (Vừa, Khó), tìm bí 2 nước (Khó), không để mất xe bị mã dọa (Vừa), Dễ tất định khi cố định `random`, `deadlineMs` 100 ms trả < 250 ms, tránh nước thành chiếu dai khi còn nước khác.
- **Mobile 360 px (AC 26 một phần):** không cuộn ngang; bàn rộng 300 px (kéo ra sát mép card), khoảng cách giao điểm ~34 px; nút HUD và hàng nút cao 44 px.
- **Bàn phím (AC 27 một phần):** Enter trên bàn đặt điểm trỏ, `aria-label` đọc "Cột 5, hàng 5 phía bạn, ô trống".

## Chưa kiểm (nên thử trên máy thật)

- Hết giờ khi cả hai tab đóng, huỷ ván 60 s, ván mới đổi màu, nối lại khi rớt mạng (logic đã có test ở `xiangqi-logic.test.ts` và dùng lại đúng đường chạy của Chess, nhưng chưa thử bằng trình duyệt).
- `score:submit` khi đăng nhập thật (không có Supabase ở cloud), nút Đăng nhập.
- Mở/thoát game 20 lần và đo rò rỉ Worker/WebSocket; đo long task bằng DevTools Performance.
- Chơi trọn ván chỉ bằng bàn phím và nghe bằng trình đọc màn hình.
- Kích thước bundle: chunk game ~50 KB gzip cộng ~20 KB chunk dùng chung (tailwind-merge/ui), hơi trên mục tiêu 60 KB nếu tính cả chunk đó; chunk Worker máy ~3,5 KB gzip.

## Lưu ý cho Kam

- Icon quân của Kam được nhúng sẵn vào `src/pieceIcons.ts` (sinh từ `assets/icons`, file gốc giữ nguyên). Đỏ = đĩa đỏ, Đen = đĩa đen, glyph trắng.
- `xiangqi-room.ts` dùng lại các hàm không phụ thuộc luật từ `room-logic.ts` (import, không sửa). Nếu sau này sửa `room-logic.ts` (ghế, tin nhắn, hết hạn) thì cờ tướng cũng đổi theo; đây là chủ ý để khỏi nhân bản code.
