# 08. Triển khai trên máy tính/NAS 24/7

## 1. Làm rõ mô hình
GopChat chạy trên máy tính/NAS của người dùng được xem là máy chủ tự quản lý (self-hosted), không phải VPS cloud truyền thống. Máy chủ tại chỗ có thể vận hành 24/7 nhưng phụ thuộc điện, mạng, phần cứng và ISP.

## 2. Thành phần triển khai
- Frontend PWA.
- Backend API.
- Worker xử lý webhook và tác vụ nền.
- PostgreSQL.
- Redis.
- Object storage hoặc thư mục lưu trữ có backup.
- Reverse proxy HTTPS.
- Monitoring và log.
- Backup job.

## 3. Domain
- Domain dự kiến: `Gopchat.ap.vn` (kiểm tra chính xác chữ hoa/thường không quan trọng với DNS; xác minh quyền sở hữu và cấu hình DNS).
- DNS A/AAAA hoặc CNAME theo phương thức kết nối.
- HTTPS bắt buộc.
- Nếu dùng tunnel, cấu hình tunnel trên máy chủ và chỉ publish web/API cần thiết.
- Webhook cần URL công khai HTTPS ổn định.

## 4. Docker Compose
Claude cần tạo `docker-compose.yml` theo cấu hình thực tế sau khi khảo sát máy:
- `web`
- `api`
- `worker`
- `postgres`
- `redis`
- `proxy`
- `backup` (job định kỳ)
- `monitoring` (tùy tài nguyên)

Không được tự đặt mật khẩu mặc định trong source. Dùng `.env` không commit và cung cấp `.env.example` chỉ chứa placeholder.

## 5. Windows và ổ D:
- Đường dẫn dự kiến: `D:/GopChat/`.
- Dùng đường dẫn tương thích Windows; trong container mount volume theo cú pháp Docker.
- Không giả định Docker Desktop, WSL2, Hyper-V hoặc NAS đã cài; phải kiểm tra trước.
- Dữ liệu bền vững đặt trong thư mục/volume riêng; không xóa khi cập nhật container.
- Cấu trúc gợi ý: `app/`, `data/`, `backups/`, `config/`, `logs/`, `docs/`.
- Không lưu backup duy nhất trong cùng ổ đĩa vật lý.

## 6. Kiểm tra trước khi triển khai
- CPU/RAM/ổ đĩa/loại NAS.
- Windows/macOS/Linux/NAS OS và phiên bản.
- Docker/Container runtime.
- IP LAN, IP public, CGNAT.
- Router/firewall.
- DNS và chứng chỉ TLS.
- UPS và tự khởi động.
- Dung lượng backup.
- Khả năng truy cập từ mạng di động.

## 7. Vận hành
- Health check mỗi dịch vụ.
- Cảnh báo khi mất mạng, hết dung lượng, lỗi database, token hết hạn, queue tồn đọng.
- Backup database hàng ngày và backup media; bản sao ngoài thiết bị.
- Diễn tập restore.
- Cập nhật theo phiên bản; có rollback.
- Không chạy migration phá hủy dữ liệu khi chưa backup.
