# Gộp Chat (Fanpage + Telegram)

- `App.js`: app điện thoại (React Native)
- `.circleci/config.yml`: đóng gói APK và IPA
- `server/`: máy chủ Python

## Đóng gói app
1. Kết nối repo với CircleCI và chạy.
2. Tải `GopChat.apk`, `GopChat.ipa` ở tab Artifacts.
3. IPA chưa ký: cài bằng TrollStore (đến iOS 17.0) hoặc ký bằng ESign.

## Chạy máy chủ
1. `cd server` rồi `pip install -r requirements.txt`
2. Sao chép `env.example` thành `.env` và điền. `APP_TOKEN` là mật khẩu đăng nhập, hãy đặt chuỗi dài.
3. `uvicorn server:app --env-file .env --port 8000` (chỉ 1 worker)
4. App cần địa chỉ HTTPS (VPS có tên miền hoặc Cloudflare Tunnel).

## Kết nối
- Telegram: tạo bot bằng @BotFather, điền `TG_BOT_TOKEN`.
- Fanpage: tạo app tại developers.facebook.com, thêm Messenger. Webhook là `https://ten-mien/webhook` với `FB_VERIFY_TOKEN`, đăng ký `messages` và `message_echoes`. Nhắn với khách thật cần Meta duyệt `pages_messaging`, và thường chỉ trả lời được trong 24 giờ.

## Bảo mật
Không đưa `.env` hoặc `chat.db` lên GitHub.
