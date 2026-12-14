# QA: Cờ cá ngựa 3D (Angular)

Ngày: 14/12/2026. Môi trường: container cloud, Chromium + Playwright (WebGL bằng SwiftShader), `pnpm dev` (shell :5173 + remote :5179). Người kiểm: frontend tự chạy kịch bản; chưa có QA độc lập và chưa thử trên thiết bị thật.

## Kết quả theo tiêu chí nghiệm thu

| AC   | Kết quả  | Cách kiểm                                                                                                                                                                                                                                |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Đạt      | Mở `/games/ludo` trong shell thật: sảnh + bàn 3D hiện, chơi được nhiều lượt với máy, console không lỗi. `apps/shell/package.json` không thêm Angular.                                                                                    |
| 2    | Đạt      | Mở/thoát 20 lần bằng điều hướng trong shell (không tải lại trang): 0 cảnh báo/lỗi console (không có "Too many active WebGL contexts"), 0 canvas thừa, 0 rAF chạy sau unmount. `lint`, `format:check`, `typecheck`, `test`, `build` xanh. |
| 3-12 | Đạt      | `src/engine/engine.test.ts` (14 test: ra quân, 4 màu và vòng qua ô 51→0, đường về đích, đá quân, ô an toàn, cùng màu, đổ thêm, ba lần 6, qua lượt, thắng, 2 ghế, bot, xúc xắc 6000 lần).                                                 |
| 13   | Đạt      | Sảnh: mặc định 4 ghế, Đỏ = Người, còn lại Máy (Vừa); 2 ghế Đỏ + Vàng, 3 ghế Đỏ + Xanh lá + Vàng.                                                                                                                                         |
| 14   | Đạt      | Chỉ quân đi được có vòng nhấp nháy + ô đến; bấm quân hoặc ô đến đi quân.                                                                                                                                                                 |
| 15   | Đạt      | Máy tự đổ/đi với độ trễ 700/500 ms; bấm bàn lúc máy chạy không gây lỗi (nước đi bị bỏ qua khi `busy`).                                                                                                                                   |
| 16   | Đạt      | Ép ván dở vào `localStorage`, tải lại: hiện "Ván đang chơi dở" → "Tiếp tục" khôi phục. Ván đã kết thúc không hỏi lại. Dữ liệu hỏng quay về sảnh.                                                                                         |
| 17   | Đạt      | Ép thế sắp thắng: Đỏ thắng với ghế Máy emit đúng 1 `score:submit`, tải lại không emit lần hai. Toàn ghế Người hoặc Đỏ thua không emit (theo code `finish`).                                                                              |
| 18   | Đạt      | Khách thấy "Đăng nhập để lưu điểm" ở màn kết quả (emit `auth:login`).                                                                                                                                                                    |
| 19   | Đạt      | 360 px: không tràn ngang, thấy đủ bàn (camera lùi khi khung vuông/dọc); chạm (`touchscreen.tap`) vào quân/ô đến chọn được; hàng nút "Quân 1-4" hiện dưới bàn.                                                                            |
| 20   | Một phần | Đổ xúc xắc và chọn quân bằng Tab/Enter qua nút "Quân đi được" (kiểm bằng `focus` + Enter); `aria-live` có ở nhật ký. Chưa kiểm bằng trình đọc màn hình và chưa tự động kiểm `prefers-reduced-motion`.                                    |
| 21   | Một phần | Tổng JS remote 258 KB gzip (<= 260, sát ngưỡng). Draw call thiết kế < 100 (gộp ô/sao/chuồng bằng `InstancedMesh`). Chưa đo FPS/long task trên điện thoại thật.                                                                           |
| 22   | Đạt      | Ép `getContext("webgl")` trả `null`: hiện "Không hỗ trợ" + Thoát, không có lỗi chưa bắt. Mất context giữa ván gọi cùng đường `failed` (chưa kiểm tự động).                                                                               |
| 23   | Đạt      | Xem AC 2; `dispose()` giải phóng geometry/material/texture/PMREM/renderer và `forceContextLoss()`. Chưa đo heap.                                                                                                                         |
| 24   | Đạt      | `src/scene/dice.test.ts`: mọi giá trị 1..6 (kèm góc xoay tuỳ ý) đưa đúng mặt lên +y; hoạt ảnh luôn đặt góc cuối đúng.                                                                                                                    |

## Lỗi tìm thấy và đã sửa khi làm

- Dev server không biên dịch component (file rỗng) vì `tsconfig.json` kế thừa `noEmit: true`: đã đặt `noEmit: false` trong tsconfig của app (script `typecheck` vẫn dùng `--noEmit`).
- Canvas vuông 360 px bị cắt hai bên: camera lùi theo `max(1, 1.3 / aspect)`.
- Sảnh và màn "ván dở" chưa có nút Thoát: đã thêm.
- `PCFSoftShadowMap` đã bị three 0.187 bỏ: đổi sang `PCFShadowMap`.

## Chưa kiểm / rủi ro còn lại

- Chưa thử trên điện thoại thật và chưa đo hiệu năng (SwiftShader chậm hơn GPU thật nên không dùng để đo FPS).
- Kích thước JS 258 KB gzip sát ngưỡng 260 KB; thêm tính năng sẽ vượt, cắt `RoomEnvironment` trước (xem spec).
- Mặt chuồng: quân cùng ô được xếp vòng nhỏ; ba quân chồng nhau vẫn chọn được bằng ô đến hoặc nút "Quân N".
- Deploy: cần tạo Worker `playground-ludo` (xem README) trước khi manifest production trỏ tới.
