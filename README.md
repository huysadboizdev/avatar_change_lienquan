# Avatar Liên Quân HuyDev

Trên Ubuntu, cài Git, Node.js 22+, Rust stable và bộ công cụ biên dịch build-essential. Sau đó chạy các lệnh sau.

```sh
git clone https://github.com/huysadboizdev/avatar_change_lienquan.git
cd avatar_change_lienquan
cargo build --release --locked --bin avatar-web-worker
node web/server.mjs
```

Mở <http://127.0.0.1:8787>. Trên máy phát triển đã build worker ở chế độ debug, chỉ cần chạy lệnh Node. Server ưu tiên worker trong `target/release`, sau đó tìm trong `target/debug`.

## Dùng từ PC và điện thoại

Triển khai thư mục `web/` và worker đã build cho đúng hệ điều hành máy chủ vào cùng cấu trúc thư mục như trên. Chạy một tiến trình Node và đặt reverse proxy HTTPS phía trước cổng 8787. Trên nền tảng yêu cầu lắng nghe trên mọi giao diện, đặt `HOST=0.0.0.0` và dùng biến `PORT` của nền tảng. Người dùng mở cùng một địa chỉ HTTPS bằng trình duyệt.

Máy chủ cần kết nối TCP ra ngoài tới dịch vụ Garena. Đặt giới hạn request của proxy tối thiểu 33 MiB để nhận ảnh tối đa 32 MiB và thời gian chờ phản hồi ít nhất 95 giây. Tắt thu thập request body trong proxy và công cụ giám sát vì yêu cầu chứa mật khẩu. Ở bản này, tối đa bốn lượt xử lý chạy đồng thời trên mỗi tiến trình Node. Nếu dùng nhiều bản sao của server, cần định tuyến các bước CAPTCHA về đúng bản sao đã nhận lượt đăng nhập.

## Luồng xử lý

Ảnh xem trước nằm trong trình duyệt. Khi người dùng gửi form, worker gọi `prepare_web_avatar` để xử lý hướng ảnh và cắt vuông tối đa 2048 × 2048 px trong giới hạn dung lượng của bản web, rồi gọi `change_avatar`. Nếu Garena yêu cầu CAPTCHA, trình duyệt nhận ảnh và một mã phiên ngẫu nhiên. Worker giữ phiên trong bộ nhớ và gọi `continue_captcha` khi nhận câu trả lời. Hủy hoặc để quá ba phút ở bước nhập mã sẽ đóng worker.

Backend nhận trực tiếp mật khẩu. Lõi gốc dùng mô-đun nhị phân `vendor/sign_cos.wasm` và HTTP cho phần tải ảnh, CAPTCHA. HTTPS của website bảo vệ chặng trình duyệt đến backend. Trước khi mở cho người khác nhập tài khoản, cần xác minh mô-đun này và quyền sử dụng nêu trong [NOTICE](NOTICE).
