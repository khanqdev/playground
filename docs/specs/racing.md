# Đua xe vượt làn (Racing 3D)

Status: approved Mockup: docs/design/racing.html

## Problem and goal

- **Vì sao:** game 3D đầu tiên của playground. Kiểm tra một remote dùng WebGL (three.js) cắm vào shell chỉ bằng manifest, và dọn sạch GPU (renderer, geometry, material, listener) khi unmount, việc mà game 2D (Rắn) chưa phải lo.
- **Cho ai:** người chơi desktop (bàn phím) và điện thoại/tablet (nút bấm trên màn hình), cả khách lẫn người đã đăng nhập.
- **Mục tiêu:** xe người chơi chạy trên đường 3 làn, chuyển làn để vượt xe phía trước. Vượt xe 4 chỗ +1 điểm, xe 8 chỗ +2 điểm. Sau mỗi khoảng 20–50 điểm (ngẫu nhiên), góc nhìn đổi ngẫu nhiên giữa 3 góc. Đâm xe là thua. Điểm gửi về shell qua `score:submit`, thoát bằng `game:exit`, khách có nút Đăng nhập (`auth:login`), giống game Rắn.
- **Ngoài phạm vi:** âm thanh, dark mode riêng, bảng xếp hạng, file model 3D (`.glb`, `.gltf`), texture ảnh, đổ bóng (shadow map), nhiều người chơi, nitro/vật phẩm, xe địch đổi làn, đổi schema/RLS, giữ điểm ván khách sau khi đăng nhập.
- **Thay đổi ngoài game:** không có. Event `auth:login`, xử lý ở `Play.tsx` và `Login.tsx?next=` đã có từ game Rắn. Chỉ thêm game vào hai file manifest.

## Business flow

```mermaid
flowchart TD
  A[Shell mở /games/racing] --> B{Tải remote OK?}
  B -- không --> E[Shell hiện lỗi trong Play.tsx]
  B -- có --> W{Tạo được WebGL?}
  W -- không --> U[Màn Không hỗ trợ: thông báo + nút Thoát]
  W -- có --> R[Màn Sẵn sàng: đường, xe người chơi, góc Từ trên xuống, nút Bắt đầu]
  R -- khách có Supabase --> RL[thêm nút Đăng nhập]
  R -- Enter / Space / nút Bắt đầu --> P[Đang chơi]
  P -- Space / P / Esc / icon Tạm dừng / tab ẩn / mất focus --> Z[Tạm dừng]
  Z -- Space / P / Esc / icon hoặc nút Tiếp tục --> P
  P -- điểm >= mục tiêu đổi góc --> V[Đổi góc nhìn: mờ tối 0,5 s, đổi camera, báo tên góc mới]
  V --> P
  P -- đâm xe --> C[Va chạm: cảnh dừng 0,6 s]
  C --> O[Thua]
  O --> S{score > 0?}
  S -- có --> X[emit score:submit một lần]
  S -- không --> N[không gửi]
  O -- Chơi lại / Enter / Space --> P
  RL & O -- nút Đăng nhập, chỉ khách --> L[emit auth:login, shell sang /login?next=/games/racing]
  R & P & Z -- icon Thoát góc trên phải --> Q[emit game:exit, shell về trang chủ, game unmount]
  O & U -- nút Thoát dưới cùng --> Q
  P -- mất WebGL context --> U
```

1. Shell tải remote `racing` theo manifest và gọi `mount(el, ctx)`. Lỗi tải do shell xử lý, game không làm gì.
2. Game tạo `WebGLRenderer`. Nếu lỗi (trình duyệt/máy không có WebGL), hiện màn **Không hỗ trợ** với nút Thoát, không chạy gì thêm.
3. Màn **Sẵn sàng**: đường 3 làn đứng yên, xe người chơi ở làn giữa, góc nhìn **Từ trên xuống**, chưa có xe địch. Bắt đầu bằng Enter, Space hoặc nút "Bắt đầu".
4. **Đang chơi**: đường cuộn về phía người chơi, xe địch xuất hiện phía trước (tối đa 3 xe cùng lúc). Người chơi chuyển làn để không đâm. Mỗi xe địch bị vượt qua cộng điểm theo loại xe.
5. **Đổi góc nhìn** mỗi khi điểm đạt mục tiêu đổi góc. Mục tiêu đầu tiên là số nguyên ngẫu nhiên trong **20..50**, random khi người chơi bấm bắt đầu. Mỗi lần đổi góc, random khoảng mới trong 20..50 và mục tiêu mới = điểm hiện tại + khoảng mới (ví dụ: mục tiêu 20, đổi góc ở 20, random ra 30 thì lần sau đổi ở 50). Góc mới chọn ngẫu nhiên trong **hai góc còn lại**, không lặp góc đang dùng.
6. **Tạm dừng** thủ công hoặc tự động khi tab ẩn (`visibilitychange`) hoặc cửa sổ mất focus (`blur`). Không tự tiếp tục.
7. **Va chạm** với xe địch: cảnh dừng lại, xe người chơi đổi màu đỏ 0,6 s, rồi sang màn **Thua**. Nếu `score > 0` thì emit `score:submit` đúng một lần cho ván đó. Kỷ lục cá nhân lưu ở `localStorage`.
8. **Khách / Đăng nhập / Thoát** giống hệt game Rắn: nút "Đăng nhập" chỉ khi `!ctx.user && ctx.supabase`, chỉ ở màn Sẵn sàng và Thua; điểm ván khách không được lưu sau khi đăng nhập (chấp nhận như Rắn).

## Rules and logic

**Thế giới (đơn vị mét, trục `z` hướng về phía trước của xe người chơi)**

- Đường 3 làn, mỗi làn rộng 3,5 m. Tâm làn theo `x`: trái `-3,5`, giữa `0`, phải `+3,5` (trái/phải tính theo người lái). Hai bên có lề và cỏ để thấy chuyển động.
- Xe người chơi luôn ở `z = 0`; đường và xe địch di chuyển ngược về phía người chơi (thế giới cuộn, xe người chơi chỉ đổi `x`).
- Kích thước hộp va chạm (rộng x dài x cao): xe người chơi 1,8 x 4,2 x 1,4; xe 4 chỗ 1,8 x 4,4 x 1,45; xe 8 chỗ 2,0 x 5,2 x 2,0. Xe 8 chỗ phải trông to và cao hơn rõ rệt.

**Tốc độ**

- Tốc độ xe người chơi `v = min(24 + 2 * floor(score / 25), 40)` m/s (khoảng 86 đến 144 km/h). Đạt tối đa ở 200 điểm.
- Mọi xe địch chạy cùng một tốc độ `0,5 * v`, cùng chiều. Vì cùng tốc độ nên xe địch không bao giờ đâm nhau hay vượt nhau. Tốc độ tương đối (xe địch lùi về phía người chơi) là `0,5 * v`, từ 12 đến 20 m/s.
- Các con số trên là giá trị khởi đầu, đặt thành hằng số trong `logic.ts` để tinh chỉnh khi chơi thử. Ràng buộc phải giữ: ở đầu ván, trong mọi góc nhìn, một xe địch nhìn thấy được ít nhất 1,5 s trước khi tới ngang xe người chơi.

**Xe địch: xuất hiện, tối đa 3 xe, biến mất**

- Xe địch xuất hiện ở `z = 60` (ngoài tầm nhìn góc trên; ở góc Buồng lái thì nằm sau sương mù) và bị xoá khi `z < -12` (đã ra khỏi khung hình).
- Tại mọi thời điểm có **tối đa 3 xe địch** tồn tại. Vì vùng sống của xe (từ `z = 60` tới `z = -12`) bao trọn khung hình của cả 3 góc, nên đây cũng là "tối đa 3 xe trong khung hình".
- Xe mới chỉ được tạo khi đang có ít hơn 3 xe và xe vừa tạo gần nhất đã đi được một khoảng cách ngẫu nhiên từ 14 đến 24 m kể từ điểm xuất hiện. Khoảng cách tối thiểu 14 m bảo đảm không bao giờ có 3 xe chặn cả 3 làn trong cùng một đoạn 20 m (luôn có đường đi).
- Làn chọn ngẫu nhiên đều trong 3 làn. Loại xe: 70% xe 4 chỗ, 30% xe 8 chỗ.
- Màu thân xe địch chọn ngẫu nhiên trong bảng màu của mockup, không trùng màu xe người chơi.

**Điều khiển (theo màn hình, không đảo)**

- Bàn phím: Mũi tên trái / A sang trái, Mũi tên phải / D sang phải. Space / P / Esc tạm dừng hoặc tiếp tục. Enter hoặc Space ở màn Sẵn sàng/Thua để bắt đầu/chơi lại (khi focus đang ở một `button` thì để nút đó xử lý).
- Cảm ứng (`(pointer: coarse)`): hai nút lớn "Sang trái" / "Sang phải" dưới khung game, mỗi nút một nửa chiều rộng, cao tối thiểu 56 px, hiệu ứng nhấn chìm giống D-pad của Rắn.
- **"Trái" luôn là bên trái màn hình.** Ở góc Từ trên xuống và Buồng lái, trái màn hình là trái người lái. Ở góc Lật ngược, trái màn hình là **phải** người lái, nên game đảo chiều đổi làn: `laneDelta = view === "reversed" ? -input : input`.
- Mỗi lần bấm đổi đích sang làn kế bên (đang ở làn ngoài cùng thì bỏ qua). Xe trượt ngang tới làn đích trong 150 ms (nội suy mượt, xe nghiêng nhẹ theo hướng rẽ). Bấm thêm khi đang trượt thì đổi đích tiếp, tối đa tới làn ngoài cùng.
- Phím chỉ bị `preventDefault` khi game xử lý; listener gắn ở `window` khi mount và gỡ khi unmount.

**Vượt xe và điểm**

- Một xe địch được tính là **đã vượt** khi đầu xe địch lùi qua đuôi xe người chơi (`enemy.z + enemy.length / 2 < -playerLength / 2`). Mỗi xe chỉ cộng điểm một lần: xe 4 chỗ +1, xe 8 chỗ +2. Xe ở làn khác vượt qua cũng tính (xe địch luôn chậm hơn nên mọi xe sống sót đều bị vượt).
- Điểm là số nguyên >= 0, chỉ tăng. Điểm 0 không gửi.
- Kỷ lục: `localStorage["playground:racing:best"]`, bọc `try/catch` như Rắn.

**Va chạm**

- Va chạm khi hộp xe người chơi (theo `x` hiện tại, kể cả đang trượt giữa hai làn) giao với hộp một xe địch trên cả trục `x` và `z`. Mỗi hộp thu nhỏ 0,2 m mỗi cạnh cho dễ chịu (sượt nhẹ không tính).
- Va chạm thì sang `crashed`: dừng logic, xe người chơi đổi màu đỏ (`destructive`), sau 0,6 s sang `over` và emit `score:submit` nếu `score > 0`.

**Góc nhìn**

| Mã         | Tên hiển thị  | Camera                                                                                                                                                | Xe người chơi          |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `top`      | Từ trên xuống | Phía trên đường, nhìn xuống, nghiêng về trước 25 độ để thấy xa hơn (Kam đã chốt). Đường chạy từ dưới lên, xe người chơi ở khoảng 1/4 dưới khung.      | hiện                   |
| `reversed` | Lật ngược     | Như `top` nhưng xoay 180 độ: đường chạy từ trên xuống, xe người chơi ở khoảng 1/4 trên khung, xe địch đến từ dưới lên.                                | hiện                   |
| `cockpit`  | Buồng lái     | Góc thứ nhất: mắt người lái (cao 1,1 m, trong xe), nhìn thẳng về trước, theo `x` của xe. Sương mù (`Fog`) từ 35 m tới 60 m che chỗ xe địch xuất hiện. | ẩn (camera ở trong xe) |

- Mỗi ván mới bắt đầu ở `top`.
- State giữ `nextSwitch`. Ván mới: `nextSwitch = randomInt(20, 50)`. Đổi góc khi `score >= nextSwitch` (bắt cả trường hợp nhảy qua mục tiêu nhờ xe 8 chỗ, ví dụ 19 lên 21), rồi `nextSwitch = score + randomInt(20, 50)`. Khoảng tối thiểu 20 nên mỗi lần cộng điểm chỉ đổi góc tối đa một lần.
- Góc mới = ngẫu nhiên đều trong 2 góc khác góc hiện tại (`rng` truyền vào để test được).
- **Chuyển cảnh**: khung game mờ tối dần 250 ms, đổi camera ở lúc tối nhất, sáng lại 250 ms. Trong 0,5 s đó logic **đứng yên** (xe không chạy, không va chạm, input bỏ qua) để người chơi không bị đâm lúc không nhìn thấy. Sau đó hiện thông báo "Góc nhìn: <tên>" giữa khung 1,5 s (không chặn chơi). Với `prefers-reduced-motion`, bỏ hiệu ứng mờ, vẫn đứng yên 0,5 s.
- Ánh xạ điều khiển theo góc mới có hiệu lực ngay khi đổi camera.

**Máy trạng thái**

| Trạng thái       | Sang                         | Khi                                                |
| ---------------- | ---------------------------- | -------------------------------------------------- |
| `ready`          | `playing`                    | Enter / Space / nút Bắt đầu                        |
| `playing`        | `paused`                     | Space/P/Esc, icon Tạm dừng, tab ẩn, mất focus      |
| `paused`         | `playing`                    | Space/P/Esc, icon hoặc nút Tiếp tục                |
| `playing`        | `switching`                  | điểm >= mục tiêu đổi góc (chuyển cảnh 0,5 s)       |
| `switching`      | `playing`                    | hết 0,5 s                                          |
| `switching`      | `paused`                     | tab ẩn / mất focus / tạm dừng (góc mới giữ nguyên) |
| `playing`        | `crashed`                    | va chạm                                            |
| `crashed`        | `over`                       | sau 0,6 s (emit `score:submit` nếu score > 0)      |
| `over`           | `playing`                    | Chơi lại (reset xe, điểm, tốc độ, góc về `top`)    |
| `ready` / `over` | (shell sang /login, unmount) | Đăng nhập, chỉ khách có Supabase                   |
| bất kỳ           | `unsupported`                | không tạo được WebGL / mất WebGL context           |
| bất kỳ           | (unmount)                    | Thoát (`game:exit`)                                |

Ngoài `playing`, `switching`, `crashed` thì vòng lặp `requestAnimationFrame` dừng; chỉ vẽ lại một frame khi đổi kích thước khung.

**Hiển thị nút theo trạng thái** (giống Rắn)

| Nút                                                        | `ready`          | `playing` / `switching` | `paused`      | `crashed`  | `over` | `unsupported` |
| ---------------------------------------------------------- | ---------------- | ----------------------- | ------------- | ---------- | ------ | ------------- |
| Icon Tạm dừng/Tiếp tục (HUD, góc trên phải)                | hiện, `disabled` | icon Tạm dừng           | icon Tiếp tục | `disabled` | ẩn     | ẩn            |
| Icon Thoát (HUD, bên phải icon Tạm dừng)                   | hiện             | hiện                    | hiện          | hiện       | ẩn     | ẩn            |
| "Bắt đầu" (overlay)                                        | hiện             | -                       | -             | -          | -      | -             |
| "Tiếp tục" (overlay)                                       | -                | -                       | hiện          | -          | -      | -             |
| "Chơi lại" (overlay)                                       | -                | -                       | -             | -          | hiện   | -             |
| "Đăng nhập" (overlay, chỉ khi `!ctx.user && ctx.supabase`) | hiện             | -                       | -             | -          | hiện   | -             |
| "Thoát" (overlay, dưới cùng)                               | -                | -                       | -             | -          | hiện   | hiện          |
| Nút "Sang trái"/"Sang phải" (chỉ cảm ứng)                  | `disabled`       | hiện                    | `disabled`    | `disabled` | ẩn     | ẩn            |

## Screens and states

Game nằm trong card nội dung của shell (max-w-3xl, `p-4`). Khung game dọc tỉ lệ **3:4**, rộng bằng container nhưng tối đa 480 px, căn giữa. Breakpoint: mobile < 640 px, tablet trở lên >= 640 px. Designer vẽ ở 360 px và khoảng 768 px. Cảnh 3D trong mockup minh hoạ bằng CSS/SVG (không cần đúng phối cảnh), đủ để thấy bố cục, màu và kích thước tương đối.

1. **HUD** (một hàng phía trên khung game): trái là "Điểm N", "Kỷ lục N" và nhãn nhỏ tên góc nhìn hiện tại (Badge). Phải là icon Tạm dừng/Tiếp tục rồi Thoát (`Button variant="ghost" size="icon"`, có `aria-label` và `title`), vùng bấm >= 44 x 44 px trên mobile. Đúng thứ tự và vị trí như Rắn.
2. **Sẵn sàng** (`ready`), góc `top`: đường 3 làn, xe người chơi ở làn giữa, không có xe địch. Overlay mờ: tiêu đề "Đua xe vượt làn", hướng dẫn ("Mũi tên trái/phải hoặc A/D để đổi làn. Space để tạm dừng." / cảm ứng: "Bấm nút Sang trái/Sang phải để đổi làn."), luật điểm ngắn (xe 4 chỗ +1, xe 8 chỗ +2, đổi góc nhìn sau mỗi 20–50 điểm ngẫu nhiên), nút "Bắt đầu". Hai biến thể nút như Rắn: có/không có "Đăng nhập" (outline, dưới "Bắt đầu" ở mobile, cùng hàng bên phải ở tablet trở lên).
3. **Đang chơi, góc Từ trên xuống**: xe người chơi (màu `primary`/`brand`) ở 1/4 dưới, 2 đến 3 xe địch phía trên, có cả xe 4 chỗ và xe 8 chỗ phân biệt rõ (to hơn, dài hơn, nóc cao hơn). Vạch chia làn đứt khúc, lề, cỏ.
4. **Đang chơi, góc Lật ngược**: cùng cảnh xoay 180 độ, xe người chơi ở 1/4 trên, xe địch đến từ dưới lên.
5. **Đang chơi, góc Buồng lái**: phối cảnh từ trong xe, đường hội tụ về điểm xa, sương mù ở cuối, xe địch phía trước to dần. Thêm **chỉ báo làn** nhỏ (3 ô, ô hiện tại tô đậm) ở cạnh dưới khung, vì không thấy xe mình. Có thể vẽ mép nắp capo ở đáy khung nếu designer thấy dễ nhận biết hơn.
6. **Chuyển góc nhìn** (`switching`): khung tối dần (vẽ một khung tối 60%) và khung sau đó với thông báo "Góc nhìn: Lật ngược" ở giữa.
7. **Tạm dừng**: overlay "Tạm dừng", nút "Tiếp tục", gợi ý "Nhấn Space để tiếp tục". HUD đổi sang icon Tiếp tục.
8. **Va chạm** (`crashed`): xe người chơi màu `destructive` dính vào xe địch, hiệu ứng nhẹ (viền đỏ khung hoặc dấu va chạm). Không có overlay.
9. **Thua** (`over`): overlay "Đâm xe rồi!", điểm ván này, kỷ lục, nhãn "Kỷ lục mới!" khi phá kỷ lục, số xe đã vượt (ví dụ "Vượt 34 xe"). Nút: "Chơi lại" (default), "Đăng nhập" (outline, chỉ khách có Supabase, bố cục như Rắn), "Thoát" (ghost) dưới cùng. Vẽ biến thể kỷ lục mới/không và khách/đăng nhập.
10. **Không hỗ trợ** (`unsupported`): thay khung game bằng thông báo "Trình duyệt hoặc thiết bị này không hỗ trợ WebGL nên không chơi được game 3D." và nút "Thoát".
11. **Mobile 360 px**: khung 3:4 co theo chiều rộng, HUD gọn một hàng, hai nút Sang trái/Sang phải dưới khung (trạng thái thường và đang nhấn).
12. **Dòng trạng thái của shell** (chỉ minh hoạ vị trí): "Chơi khách: điểm không được lưu." / "Đã lưu 57 điểm."
13. **Focus bàn phím** cho mọi nút (ring theo token `ring`).

Không cần vẽ: loading và lỗi tải game (shell lo), trang đăng nhập.

Ghi chú tương tác designer nên để `<!-- note: -->`: xe trượt sang làn 150 ms và nghiêng nhẹ; chuyển góc mờ tối 250 + 250 ms; thông báo góc nhìn 1,5 s; va chạm dừng 0,6 s rồi mới hiện màn Thua.

**Bảng màu cảnh 3D**: màu trong cảnh 3D (đường, cỏ, vạch kẻ, thân xe địch, kính) do designer chọn trong mockup và ghi rõ, frontend chuyển thành hằng số hex trong `scene.ts` (three.js không đọc được màu `oklch`). Xe người chơi dùng `brand-600`, xe va chạm dùng màu `destructive` (đổi sang hex tương đương).

## Data and contract

- **`GameContext`**: dùng `ctx.gameId`, `ctx.bus`; `ctx.user` và `ctx.supabase` chỉ để quyết định hiện nút Đăng nhập. Game không gọi `ctx.supabase`.
- **Event có sẵn**, không thêm event mới: `score:submit` `{ gameId, score }` (một lần mỗi ván khi `score > 0`), `game:exit` `{ gameId }`, `auth:login` `{ gameId }`.
- **Supabase**: không đổi bảng hay RLS. Dùng bảng `scores` với `game_id = "racing"`.
- **Manifest** (thêm vào cả hai file):
  - `manifest.local.json`: `{ "id": "racing", "name": "Đua xe vượt làn", "description": "Đổi làn vượt xe trên đường 3 làn, đổi góc nhìn ngẫu nhiên sau mỗi 20–50 điểm.", "remote": "racing", "entry": "http://localhost:5176/remoteEntry.js" }`
  - `manifest.json`: như trên, `entry` là `https://playground-racing.khanq-dev.workers.dev/remoteEntry.js` (Worker `playground-racing`).
- **localStorage**: `playground:racing:best`.

## Tech decisions

- **Nơi đặt code**: app mới `apps/game-racing` (package `@playground/game-racing`), cổng dev **5176**, copy cấu trúc `apps/game-snake`: `src/game.tsx` (mount/unmount), `src/standalone.tsx`, `src/Racing.tsx` (React: HUD, overlay, nút), `src/logic.ts` (logic thuần, không import three), `src/logic.test.ts`, `src/scene.ts` (mọi thứ three.js), `src/styles.css`, `public/_headers`, `wrangler.jsonc`.
- **three.js** `three@^0.187.0` (bản mới nhất lúc viết spec), `@types/three` ở devDependencies, **chỉ** trong `apps/game-racing`. Lý do: Kam chọn; WebGL thuần quá nhiều code tay cho camera, phối cảnh, sương mù. Import theo tên (`import { WebGLRenderer, ... } from "three"`) để tree-shake; ước lượng thêm khoảng 150 KB gzip, chỉ tải khi mở game này.
- **Không share three qua federation** (không đổi `shared`): chỉ một remote dùng; `react`/`react-dom` vẫn singleton như các game khác.
- **Không dùng `@react-three/fiber`/`drei`**: cảnh chỉ có vài khối hộp, thêm một React reconciler và hai dependency là không đáng. React chỉ render HUD/overlay (đổi khi điểm/trạng thái đổi); three.js render vào một `<canvas>` quản lý bằng `useEffect`, state game giữ trong `useRef`, mỗi frame không re-render React.
- **Low-poly, không file model**: mỗi xe là vài `BoxGeometry` (thân, cabin/kính) và 4 `CylinderGeometry` (bánh), gộp trong một `Group`. Geometry và material tạo **một lần** khi mount và dùng chung. Xe địch dùng **pool 3 group** tạo sẵn, xuất hiện/biến mất bằng cách đặt lại vị trí, `visible`, màu (đổi màu bằng cách chọn trong vài material tạo sẵn). Không cấp phát object mới trong vòng lặp frame (dùng lại `Vector3`).
- **Đường cuộn**: mặt đường, lề và cỏ là các `PlaneGeometry` dài đứng yên; vạch kẻ làn là một `InstancedMesh` các đoạn ngắn, dịch `z` theo `(distance mod khoảng cách vạch)` để tạo cảm giác chạy. Không dùng texture ảnh.
- **Ánh sáng và vật liệu**: `HemisphereLight` + một `DirectionalLight`, `MeshLambertMaterial`, không shadow map. `Fog` chỉ bật ở góc Buồng lái.
- **Camera**: một `PerspectiveCamera` duy nhất, 3 preset (vị trí, hướng nhìn, `up`) trong `scene.ts`; đổi góc là đổi preset trong lúc màn tối. Góc `cockpit` ẩn group xe người chơi.
- **Renderer**: `new WebGLRenderer({ antialias: true })`, `setPixelRatio(Math.min(devicePixelRatio, 2))`, kích thước theo `ResizeObserver` trên container (3:4, tối đa 480 px rộng). Tạo renderer trong `try/catch`; lỗi thì sang `unsupported`. Nghe `webglcontextlost` trên canvas để sang `unsupported`.
- **Vòng lặp**: `requestAnimationFrame`, `dt` theo `performance.now()`, chặn tối đa 50 ms mỗi frame (tab quay lại không làm xe nhảy xa). `logic.step(state, dt, rng)` thuần, trả về sự kiện (điểm, va chạm, đổi góc) để React cập nhật HUD.
- **Logic thuần** (`logic.ts`): `createGame()`, `steer(state, input, view)`, `step(state, dt, rng)`, `pickNextView(current, rng)`. Không đụng DOM hay three. Test bằng vitest với `rng` giả.
- **Hiệu năng**: main thread, không cần Web Worker. Ngân sách: 60 fps trên laptop phổ thông và điện thoại tầm trung, không long task > 50 ms, < 60 draw call, < 20.000 tam giác.
- **Dọn dẹp khi unmount (bắt buộc)**: huỷ rAF; gỡ listener `keydown`, `visibilitychange`, `blur`, `webglcontextlost`, `matchMedia`; `ResizeObserver.disconnect()`; duyệt scene gọi `dispose()` cho mọi geometry và material (kể cả `InstancedMesh`); `renderer.dispose()` rồi `renderer.forceContextLoss()` để trả WebGL context; xoá canvas khỏi DOM; huỷ mọi `setTimeout` (va chạm 0,6 s, chuyển cảnh, thông báo). Không emit event sau khi unmount.
- **Accessibility**: canvas `role="img"` với `aria-label` mô tả góc nhìn hiện tại; vùng `aria-live="polite"` báo đổi góc nhìn và kết quả cuối ván. Icon button có `aria-label`. Chơi được hoàn toàn bằng bàn phím. Tôn trọng `prefers-reduced-motion` cho hiệu ứng chuyển cảnh.
- **Tài liệu**: frontend cập nhật README (cổng 5176, game mới, Worker `playground-racing`) và dòng `pnpm test` trong CLAUDE.md (thêm `apps/game-racing`).

## Acceptance criteria

1. `pnpm dev` chạy shell :5173, tictactoe :5174, snake :5175, racing :5176; trang chủ liệt kê "Đua xe vượt làn" và mở được `/games/racing`; không sửa code shell, chỉ sửa manifest.
2. `pnpm --filter @playground/game-racing dev` chạy game độc lập, event in ra console.
3. Mở game: màn Sẵn sàng, góc Từ trên xuống, xe người chơi ở làn giữa, không có xe địch, Điểm 0, Kỷ lục từ `localStorage` (0 nếu chưa có).
4. Enter, Space hoặc nút "Bắt đầu" bắt đầu ván; đường bắt đầu cuộn và xe địch xuất hiện phía trước.
5. Mũi tên trái/A và phải/D đổi làn sang làn kế bên trong khoảng 150 ms; ở làn ngoài cùng bấm ra ngoài thì không có gì xảy ra.
6. Ở góc Lật ngược, bấm trái thì xe đi về bên trái **màn hình** (tức sang phải người lái); ở hai góc còn lại, trái là trái màn hình và trái người lái.
7. Không bao giờ có quá 3 xe địch cùng lúc (kiểm tra bằng test và quan sát).
8. Vượt xe 4 chỗ +1, xe 8 chỗ +2, mỗi xe chỉ tính một lần; xe 8 chỗ nhìn to và cao hơn xe 4 chỗ rõ ràng ở mọi góc.
9. Khi điểm đạt mục tiêu đổi góc (kể cả nhảy từ mục tiêu - 1 lên mục tiêu + 1), góc nhìn đổi đúng một lần sang một trong hai góc khác góc hiện tại; khung mờ tối rồi sáng lại, xe không chạy và không va chạm trong 0,5 s đó, sau đó hiện "Góc nhìn: <tên>" khoảng 1,5 s.
10. Ở góc Buồng lái không thấy xe người chơi, có chỉ báo làn đúng làn hiện tại, xe địch hiện ra từ sương mù.
11. Ở đầu ván, mọi góc nhìn, một xe địch nhìn thấy được ít nhất 1,5 s trước khi tới ngang xe người chơi.
12. Không bao giờ có 3 xe chặn cả 3 làn trong cùng một đoạn 20 m.
13. Va chạm (kể cả lúc đang trượt giữa hai làn) làm cảnh dừng, xe đỏ, sau khoảng 0,6 s hiện màn Thua với điểm, kỷ lục, số xe đã vượt và "Kỷ lục mới!" khi phá kỷ lục; kỷ lục mới ghi vào `localStorage["playground:racing:best"]`.
14. Ván kết thúc với điểm > 0 thì `ctx.bus` nhận đúng một `score:submit` `{ gameId: "racing", score }`; điểm 0 không emit; Chơi lại không emit lại.
15. Tốc độ tăng 2 m/s mỗi 25 điểm, tối đa 40 m/s; Chơi lại reset điểm, tốc độ, xe địch và góc nhìn về Từ trên xuống.
16. Space/P/Esc hoặc icon Tạm dừng chuyển Đang chơi <-> Tạm dừng; tab ẩn hoặc mất focus thì tự tạm dừng và không tự tiếp tục.
17. Đã đăng nhập: thua với điểm > 0 thì bảng `scores` có dòng `game_id = "racing"`, shell hiện "Đã lưu N điểm."; không có nút Đăng nhập.
18. Khách có Supabase: nút Đăng nhập ở màn Sẵn sàng và Thua (bố cục như Rắn), emit `auth:login` `{ gameId: "racing" }`, đăng nhập xong quay lại `/games/racing`. Khách không có `.env`: không có nút Đăng nhập, không lỗi console.
19. Icon Thoát (góc trên phải, bên phải icon Tạm dừng) và nút Thoát dưới cùng ở màn Thua/Không hỗ trợ đều emit `game:exit`, shell về trang chủ.
20. Trình duyệt tắt WebGL (ví dụ Chrome `--disable-webgl`) thì hiện màn Không hỗ trợ với nút Thoát, không lỗi chưa bắt trong console.
21. Mở game rồi thoát (hoặc sang trang đăng nhập) 20 lần liên tiếp: không có cảnh báo "Too many active WebGL contexts", bộ nhớ GPU/JS heap không tăng dần (DevTools Memory), không còn rAF hay listener chạy sau unmount (bấm phím mũi tên ở trang chủ không lỗi, không emit).
22. Mobile 360 px: khung 3:4 vừa chiều rộng, không cuộn ngang; hai nút Sang trái/Sang phải hiện trên thiết bị cảm ứng, cao >= 56 px, có hiệu ứng nhấn; icon HUD >= 44 x 44 px.
23. Ở tốc độ tối đa: DevTools Performance không có long task > 50 ms, khoảng 60 fps trên laptop phổ thông; `renderer.info.render.calls` < 60 và `triangles` < 20.000.
24. `localStorage` không dùng được thì game vẫn chạy, kỷ lục hiển thị 0.
25. `logic.test.ts` có test cho: đổi làn và chặn ở làn ngoài cùng, đảo chiều ở góc Lật ngược, tối đa 3 xe, khoảng cách tối thiểu khi tạo xe, cộng +1/+2 đúng một lần mỗi xe, va chạm (cả khi đang trượt), sượt nhẹ không tính, mục tiêu đổi góc là số nguyên trong 20..50, đổi góc khi điểm >= mục tiêu kể cả nhảy qua mục tiêu, mục tiêu mới = điểm + khoảng mới, góc mới khác góc cũ, tăng tốc và giới hạn tốc độ, logic đứng yên khi chuyển cảnh.
26. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` đều qua.

## Quyết định đã chốt với Kam

1. Góc Từ trên xuống nghiêng về trước 25 độ (không nhìn thẳng đứng), để thấy khoảng 30 m phía trước.
2. Tên hiển thị "Đua xe vượt làn", mã `racing` (URL `/games/racing`, `game_id`), Worker `playground-racing`.
3. Tốc độ tăng dần tới 200 điểm rồi giữ nguyên; sau đó độ khó chỉ đến từ việc đổi góc nhìn.
4. Chuyển góc nhìn: mờ tối 0,5 s, game đứng yên trong lúc đó.
5. Các đề xuất còn lại trong spec (khung 3:4, điều khiển theo màn hình, nút Sang trái/Sang phải trên cảm ứng, tối đa 3 xe, three.js không share) giữ nguyên.
