# QA: Cờ cá ngựa chơi online

Người kiểm tra: Claude (tự kiểm tra khi code, chưa có QA độc lập). Spec: `docs/specs/ludo-online.md`, mockup: `docs/design/ludo-online.html`.

## Đã kiểm tra (shell thật + `wrangler dev`, Playwright + SwiftShader)

- Khách A tạo phòng (nhập tên "Minh"), khách B vào bằng mã: phòng chờ hiện cả hai, chỉ chủ phòng có nút Bắt đầu, B thấy "Đang chờ Minh bắt đầu ván…".
- Bắt đầu: 2 người nhận màu Đỏ + Vàng; mỗi người thấy camera quay về ghế mình; chỉ ghế đến lượt có nút Đổ xúc xắc.
- Hai trình duyệt 360px tự chơi liên tục khoảng 45 hành động (đổ và đi quân qua nút "Quân N"): hoạt ảnh của đối phương chạy theo sự kiện, không lỗi trên console.
- Tải lại trang giữa ván và ở phòng chờ: tự nối lại bằng vé trong localStorage, vào đúng ghế.
- Link chia sẻ `?room=MÃ`: mở thẳng màn Chơi online với mã đã điền sẵn (khách nhập tên rồi Vào phòng); đã có ghế ở phòng đó thì nối lại luôn; tham số `room` bị xoá khỏi URL sau khi dùng.
- Thoát rồi vào lại game khi đang ở phòng: popup "Chơi tiếp / Ván mới / Thoát"; Chơi tiếp quay lại đúng phòng, Ván mới bỏ ghế cũ và về sảnh (lần vào sau không hỏi nữa).
- Mã phòng sai: "Không tìm thấy phòng". Vào phòng đã bắt đầu: "Ván đã bắt đầu".
- Người chơi đóng tab, sau 60 giây: ghế đó hiện "Máy Vàng · máy thay" và máy tự đổ, người còn lại chơi tiếp.
- Tên khách để trống: "Khách NNNN" (4 số) đã hiện sẵn ở ô nhập.
- Server: 15 test logic (`ludo-logic.test.ts`), client: 3 test (`online/client.test.ts`).

## Chưa kiểm tra

- Người dùng đã đăng nhập (tên lấy từ email): không có Supabase ở môi trường này, chỉ kiểm tra mã.
- 3 và 4 người trong cùng phòng, ván chơi tới khi có người thắng, màn "Ván đã dừng" khi hết người thật, rời bàn do 6 lần hết giờ liên tiếp (có test logic, chưa chạy thật 3 phút).
- Banner "Đang nối lại…" khi mất mạng thật, thiết bị cảm ứng thật, độ trễ mạng thật.
- Server production (cần redeploy `playground-chess-server` với migration v3).
