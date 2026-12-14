# 09. Lộ trình và tiêu chí nghiệm thu

## Giai đoạn 0 – Khảo sát hiện trạng
- Kiểm tra toàn bộ source code hiện tại trong `D:/GopChat/`.
- Ghi nhận framework, database, cách chạy, port, biến môi trường và dữ liệu.
- Tạo bản sao lưu trước thay đổi.
- Không thay thế hoặc xóa file hiện có nếu chưa được xác nhận.

## Giai đoạn 1 – Nền móng
- Đăng nhập, nhân viên, vai trò, quyền.
- Database migration.
- Responsive shell cho desktop/mobile.
- Audit log.
- Cài đặt và backup.

## Giai đoạn 2 – Hộp thư
- Channel adapter đầu tiên.
- Danh sách hội thoại, chat realtime, phân công.
- Quyền riêng tư theo hội thoại.
- AI tắt/đề xuất/tự động có kiểm soát.
- Kiểm thử rò rỉ dữ liệu giữa hai nhân viên.

## Giai đoạn 3 – Tuyển dụng
- Dự án, khách hàng, ứng viên, trạng thái.
- FAQ và tri thức dự án.
- Cấu hình chế độ lương nhiều phiên bản.
- Báo cáo và xuất dữ liệu.

## Giai đoạn 4 – AI Agent
- Model adapter mở.
- AI Master và Agent chuyên môn.
- Task queue, budget, approval, kill switch.
- Khóa công ty và khóa cá nhân.

## Giai đoạn 5 – Kênh xã hội và marketing
- OAuth/API theo khả năng thực tế.
- Kho nội dung, duyệt, lịch đăng.
- Webhook, retry, kiểm tra trạng thái.
- Chỉ bật hành động tự động khi có quyền và đã nghiệm thu.

## Giai đoạn 6 – Hoàn thiện đa thiết bị
- PWA cài màn hình chính.
- Kiểm thử iPhone/iPad, Android, macOS, Windows.
- Kiểm tra mạng yếu, màn hình nhỏ, trình duyệt cũ.
- Có thể đóng gói native nếu có nhu cầu và ngân sách.

## Tiêu chí nghiệm thu bắt buộc
1. Nhân viên A không thể xem hội thoại của nhân viên B nếu chưa được cấp quyền.
2. Quản lý chỉ xem đúng phạm vi quản lý.
3. AI Agent không vượt quyền người giao nhiệm vụ.
4. AI ở chế độ đề xuất không tự gửi tin.
5. AI tự động có thể tắt ngay bằng kill switch.
6. Khóa API không xuất hiện trong frontend, log hoặc file source.
7. Thay khóa cá nhân không ảnh hưởng khóa của nhân viên khác.
8. Mất kết nối rồi kết nối lại không tạo tin nhắn trùng.
9. Giao diện dùng được ở chiều rộng điện thoại nhỏ và desktop.
10. Backup có thể phục hồi trong môi trường thử nghiệm.
11. Không có endpoint database/Redis/NAS admin công khai.
12. Các kênh chỉ hiển thị tính năng thật sự được API/quyền kết nối hỗ trợ.
