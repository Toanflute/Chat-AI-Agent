# GopChat – Bộ đặc tả hệ thống và tài liệu khởi tạo

**Mục đích:** Đây là gói tài liệu nền để Claude đọc, lập kế hoạch và phát triển GopChat. Gói này là đặc tả + sơ đồ + mẫu cấu trúc dự án, **không phải ứng dụng đã biên dịch hoặc hệ thống đã triển khai**.

## Cách sử dụng
1. Sao lưu thư mục `D:/GopChat/` hiện tại.
2. Giải nén gói ZIP vào thư mục làm việc riêng trước, ví dụ `D:/GopChat/spec/`.
3. Mở Claude Code hoặc Claude trong môi trường dự án và yêu cầu đọc `README.md` cùng toàn bộ `docs/`.
4. Yêu cầu Claude khảo sát source code hiện có trước khi thay đổi. Không ghi đè dự án đang chạy.
5. Triển khai từng giai đoạn, kiểm thử và sao lưu trước mỗi lần nâng cấp.

## Quyết định sản phẩm đã chốt
- Tên: **GopChat**.
- Phạm vi: quản lý toàn bộ nhân viên, tài khoản, AI Agent, kênh xã hội, dự án tuyển dụng và ứng viên.
- Nền tảng: Website máy tính macOS/Windows; giao diện điện thoại iOS/Android; ưu tiên PWA responsive để hỗ trợ nhiều đời máy.
- Hạ tầng: máy tính/NAS tại chỗ hoạt động 24/7, được người dùng gọi là VPS; truy cập từ xa qua tên miền `Gopchat.ap.vn`.
- AI: kiến trúc mở, mặc định dùng khóa AI do công ty cấp; nhân viên có thể tự cấu hình khóa riêng nếu được quản trị viên cho phép.
- Quyền riêng tư: hội thoại ứng viên chỉ quản lý có quyền và nhân viên đang được phân công mới xem được; các nhân viên khác không được xem.
- Ngôn ngữ: tiếng Việt.
- Mạng xã hội: kết nối qua API/OAuth chính thức, tùy quyền mà nền tảng cấp.
- AI có thể hỗ trợ hướng dẫn kết nối và chuẩn bị OAuth; không được tìm cách vượt quyền, lấy token trái phép hoặc giả lập tương tác hàng loạt.

## Nội dung gói
- `docs/01_PRODUCT_REQUIREMENTS.md` – yêu cầu sản phẩm/SRS.
- `docs/02_ARCHITECTURE.md` – kiến trúc tổng thể và triển khai tại chỗ.
- `docs/03_DATA_MODEL.md` – mô hình dữ liệu và phân quyền.
- `docs/04_AI_AGENT_DESIGN.md` – vai trò, giao việc, kiểm soát AI.
- `docs/05_CHANNELS_AND_OAUTH.md` – kết nối Facebook, Zalo, TikTok, Telegram và nền tảng khác.
- `docs/06_UI_UX.md` – giao diện máy tính và điện thoại.
- `docs/07_SECURITY_PRIVACY.md` – bảo mật, quyền riêng tư, lưu trữ khóa.
- `docs/08_DEPLOYMENT_AND_OPERATIONS.md` – triển khai NAS/PC 24/7 và tên miền.
- `docs/09_ROADMAP_AND_ACCEPTANCE.md` – lộ trình và tiêu chí nghiệm thu.
- `prompts/CLAUDE_PROJECT_BRIEF.md` – prompt khởi động dành cho Claude.
- `assets/` – sơ đồ PNG để Claude đọc bằng hình ảnh và người dùng xem trực quan.

## Lưu ý quan trọng về “VPS trên máy tính”
Máy tính/NAS đặt tại công ty/nhà là **máy chủ tại chỗ (self-hosted/on-premises)**, không phải VPS thuê trên cloud. Muốn truy cập an toàn từ Internet cần IP công cộng hoặc giải pháp tunnel/VPN phù hợp, DNS, HTTPS, firewall và cấu hình router. Không mở trực tiếp cổng quản trị hoặc database ra Internet. Nhà cung cấp Internet có thể dùng CGNAT; cần kiểm tra trước khi cấu hình tên miền.
