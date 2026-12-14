# 02. Kiến trúc tổng thể

## 1. Kiến trúc logic
- **Client:** PWA responsive cho iOS/Android/desktop; có thể đóng gói native ở giai đoạn sau.
- **API Gateway/Backend:** xác thực, phân quyền, nghiệp vụ, webhook, rate limit.
- **Realtime:** WebSocket/SSE cho tin nhắn mới, trạng thái Agent và thông báo.
- **Message Service:** chuẩn hóa sự kiện từ từng kênh; lưu inbox/outbox; retry có kiểm soát.
- **AI Orchestrator:** điều phối AI Master và Agent chuyên môn; quản lý model adapter.
- **Integration adapters:** adapter riêng cho Meta, Zalo, Telegram, TikTok và kênh mở rộng.
- **Database:** PostgreSQL cho dữ liệu nghiệp vụ.
- **Queue/cache:** Redis + queue worker.
- **Object storage:** ảnh, file đính kèm, tài liệu dự án.
- **Observability:** log tập trung, metrics, tracing, cảnh báo.

## 2. Sơ đồ
Xem `../assets/gopchat_architecture.png` và `../assets/gopchat_message_flow.png`.

## 3. Kiến trúc mở AI
Tạo giao diện chuẩn `LLMProvider` để hỗ trợ Claude, OpenAI và nhà cung cấp tương lai:
- `generateResponse()`
- `streamResponse()`
- `estimateCost()`
- `validateKey()`
- `listModels()` nếu provider hỗ trợ.

Cấu hình theo phạm vi:
1. Khóa công ty mặc định.
2. Khóa cá nhân của nhân viên (opt-in).
3. Chính sách Admin có thể cho phép/cấm provider cụ thể.
4. Không chia sẻ khóa cá nhân giữa nhân viên.
5. Nếu khóa cá nhân lỗi/hết hạn, hỏi người dùng có muốn chuyển về khóa công ty; không tự ý dùng khóa khác nếu chính sách không cho phép.

## 4. Hạ tầng tại chỗ
Người dùng mô tả “VPS trên máy tính” và NAS 24/7. Về kỹ thuật, đây là self-hosted server:
- Máy chủ/NAS chạy Docker Compose hoặc hệ thống container tương đương.
- Reverse proxy (Caddy/Nginx/Traefik) kết thúc HTTPS.
- Domain `Gopchat.ap.vn` trỏ đến IP public hoặc tunnel đã cấu hình.
- Nếu ISP dùng CGNAT, port forwarding có thể không hoạt động; cần public IP hoặc tunnel/VPN tin cậy.
- Không công khai PostgreSQL, Redis, SSH hoặc NAS admin panel ra Internet.
- Dùng VPN/Zero Trust cho quản trị từ xa.
- UPS, tự khởi động sau mất điện, giám sát nhiệt độ/ổ đĩa và backup ngoài máy.
- Không đặt toàn bộ bản sao lưu duy nhất trên cùng NAS.

## 5. Khuyến nghị mạng
Luồng truy cập: điện thoại/máy tính → HTTPS domain → reverse proxy → frontend/backend nội bộ.
Webhook từ nền tảng xã hội → endpoint HTTPS công khai → xác minh chữ ký → queue → xử lý.
Nếu dùng tunnel, chỉ publish các hostname cần thiết và khóa truy cập trang quản trị.

## 6. Đồng bộ và thời gian thực
- WebSocket/SSE chỉ gửi sự kiện đến người có quyền.
- Khi reconnect, client đồng bộ theo cursor/last_event_id.
- Message ID và idempotency key ngăn lưu trùng.
- Trạng thái gửi: queued, sent, delivered (nếu kênh cung cấp), failed.
