# Avatar Liên Quân HuyDev

Trên Ubuntu, cài Git, Node.js 22.13 trở lên (có SQLite tích hợp), Rust stable và bộ công cụ biên dịch build-essential. Sau đó chạy các lệnh sau.

```sh
git clone https://github.com/huysadboizdev/avatar_change_lienquan.git
cd avatar_change_lienquan
cargo build --release --locked --bin avatar-web-worker
node web/server.mjs
```

Mở <http://127.0.0.1:8787>. Trên máy phát triển đã build worker ở chế độ debug, chỉ cần chạy lệnh Node. Server ưu tiên worker trong `target/release`, sau đó tìm trong `target/debug`.

## Xem tổng quan qua Telegram

Website tự đếm từ khi chạy phiên bản này. Để nhận báo cáo, tạo bot riêng bằng lệnh `/newbot` với **@BotFather**. Tạo tệp cấu hình trên VPS trong thư mục gốc của repo:

```sh
cp -n .env.example .env
chmod 600 .env
nano .env
```

Điền token do BotFather cấp vào `TELEGRAM_BOT_TOKEN`. Điền ID số của tài khoản Telegram quản trị vào `TELEGRAM_ADMIN_ID`. Nếu chưa biết ID, gửi một tin nhắn riêng cho bot mới, rồi chạy lệnh sau trong thư mục repo trước khi bật bot. Lệnh đọc token từ tệp và chỉ in ID của cuộc trò chuyện riêng gần nhất. Thực hiện khi chỉ mình bạn đã nhắn bot.

```sh
node --env-file=.env --input-type=module -e "const r=await fetch('https://api.telegram.org/bot'+process.env.TELEGRAM_BOT_TOKEN+'/getUpdates'); const j=await r.json(); console.log(j.result?.map(u=>u.message).filter(m=>m?.chat.type==='private').at(-1)?.from.id ?? 'Chưa tìm thấy tin nhắn');"
```

Khởi động lại tiến trình Node. Mở chat riêng với bot và gửi `/stats`. Bot chỉ trả lời tài khoản quản trị. Dùng một tiến trình polling cho mỗi token và một bot riêng chưa cấu hình webhook.

Báo cáo gồm lượt tải trang chính và trang giới thiệu, số yêu cầu hợp lệ đã chuyển sang worker và số lần Garena xác nhận đổi thành công. Tải lại trang tính thêm một lượt. Trả lời CAPTCHA nhiều lần trong cùng yêu cầu chỉ tính một lượt bắt đầu. Các số liệu là tổng lượt kể từ khi bật bộ đếm, không đếm người dùng duy nhất.

Sao lưu thư mục `data/` trên VPS để giữ số liệu khi triển khai lại, hoặc đặt `STATS_DB_PATH` tới tệp trên ổ lưu trữ bền vững có quyền ghi. SQLite chỉ lưu tên bộ đếm và tổng số. Telegram chỉ nhận báo cáo tổng hợp khi quản trị viên yêu cầu. Để trống hai biến Telegram nếu chỉ muốn đếm.

Sau mỗi lần Garena xác nhận thành công, cùng tên đăng nhập phải chờ 60 giây trước lần đổi tiếp theo. Đổi thời gian bằng `AVATAR_COOLDOWN_SECONDS` trong `.env` (1–86400 giây) và khởi động lại dịch vụ. Bộ đếm chờ nằm trong bộ nhớ của từng tiến trình Node và được đặt lại khi tiến trình khởi động lại.

## Dùng từ PC và điện thoại

Triển khai thư mục `web/` và worker đã build cho đúng hệ điều hành máy chủ vào cùng cấu trúc thư mục như trên. Chạy một tiến trình Node và đặt reverse proxy HTTPS phía trước cổng 8787. Trên nền tảng yêu cầu lắng nghe trên mọi giao diện, đặt `HOST=0.0.0.0` và dùng biến `PORT` của nền tảng. Người dùng mở cùng một địa chỉ HTTPS bằng trình duyệt.

Máy chủ cần kết nối TCP ra ngoài tới dịch vụ Garena. Đặt giới hạn request của proxy tối thiểu 33 MiB để nhận ảnh tối đa 32 MiB và thời gian chờ phản hồi ít nhất 95 giây. Tắt thu thập request body trong proxy và công cụ giám sát vì yêu cầu chứa mật khẩu. Ở bản này, tối đa bốn lượt xử lý chạy đồng thời trên mỗi tiến trình Node. Nếu dùng nhiều bản sao của server, cần định tuyến các bước CAPTCHA về đúng bản sao đã nhận lượt đăng nhập.

## Luồng xử lý

Ảnh xem trước nằm trong trình duyệt. Khi người dùng gửi form, worker gọi `prepare_avatar` để xử lý hướng ảnh và cắt vuông rồi đưa về 512 × 512 px như APK gốc, rồi gọi `change_avatar`. Nếu Garena yêu cầu CAPTCHA, trình duyệt nhận ảnh và một mã phiên ngẫu nhiên. Worker giữ phiên trong bộ nhớ và gọi `continue_captcha` khi nhận câu trả lời. Hủy hoặc để quá ba phút ở bước nhập mã sẽ đóng worker.

Backend nhận trực tiếp mật khẩu. Lõi gốc dùng mô-đun nhị phân `vendor/sign_cos.wasm` và HTTP cho phần tải ảnh, CAPTCHA. HTTPS của website bảo vệ chặng trình duyệt đến backend. Trước khi mở cho người khác nhập tài khoản, cần xác minh mô-đun này và quyền sử dụng nêu trong [NOTICE](NOTICE).
