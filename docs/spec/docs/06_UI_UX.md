# 06. Giao diện và trải nghiệm sử dụng

## 1. Nguyên tắc thiết kế
- Tiếng Việt toàn bộ; thuật ngữ kỹ thuật có chú giải.
- Responsive mobile-first.
- Tối ưu màn hình nhỏ, chữ dễ đọc, vùng chạm tối thiểu khoảng 44px.
- Có chế độ sáng/tối, cỡ chữ, thông báo và tùy chọn giảm chuyển động.
- Không yêu cầu thao tác kéo-thả bắt buộc trên điện thoại.
- Tác vụ quan trọng có xác nhận; không để nút gửi/đăng quá sát nút xóa.

## 2. Giao diện điện thoại iOS/Android
Dùng PWA responsive làm nền tảng tương thích rộng:
- Hộp thư dạng danh sách hội thoại → chạm để mở màn hình chat toàn màn hình.
- Header có tên liên hệ, kênh, dự án, trạng thái và người phụ trách.
- Bong bóng tin nhắn, thời gian, trạng thái gửi.
- Khung soạn tin cố định phía dưới; hỗ trợ bàn phím ảo, ảnh/tệp nếu kênh cho phép.
- Nút AI: Tắt / Đề xuất / Tự động (nếu được cấp quyền).
- AI đề xuất hiển thị trong vùng nháp, không gửi cho đến khi nhân viên xác nhận.
- Nút gán hội thoại, nhãn, ghi chú, lịch hẹn.
- Thông báo đẩy qua Web Push khi trình duyệt/OS hỗ trợ; nếu không hỗ trợ, dùng thông báo trong ứng dụng và cơ chế polling nhẹ.
- Không yêu cầu cài app để dùng; có thể “Thêm vào màn hình chính” trên trình duyệt tương thích.

## 3. Giao diện máy tính macOS/Windows
- Sidebar trái: Tổng quan, Hộp thư, Dự án, Ứng viên, Nội dung, AI, Nhân viên, Báo cáo.
- Cột giữa: danh sách hội thoại.
- Vùng phải: nội dung chat và thông tin ứng viên/dự án.
- Có phím tắt, tìm kiếm, bộ lọc, nhiều tab nội bộ nếu cần.
- Dashboard quản trị hiển thị KPI và trạng thái hệ thống.

## 4. Phân quyền giao diện
- Nhân viên chỉ thấy menu và dữ liệu được cấp.
- Nhân viên tư vấn chỉ thấy hội thoại được giao.
- Quản lý thấy hội thoại thuộc nhóm/phạm vi quản lý.
- Nhân viên marketing không tự thấy hộp thư ứng viên nếu không được cấp quyền.
- Admin có trang quản trị quyền; truy cập nội dung hội thoại đặc quyền cần audit.

## 5. Hỗ trợ thiết bị cũ
- Ưu tiên PWA với HTML/CSS/JS tiêu chuẩn và progressive enhancement.
- Tránh animation nặng, video autoplay, bundle lớn và phụ thuộc API trình duyệt mới.
- Có fallback khi WebSocket không hoạt động: polling có thời gian giãn.
- Ảnh tối ưu WebP/JPEG, nhiều kích thước; giới hạn tải trước.
- Kiểm thử Safari iOS, Chrome Android, Samsung Internet và trình duyệt desktop.
- Xác định ma trận phiên bản tối thiểu sau khi kiểm kê thiết bị thực tế; không hứa hỗ trợ mọi điện thoại quá cũ.
- Nếu iOS đời cũ không hỗ trợ PWA push hoặc tính năng mới, vẫn phải dùng được các chức năng chat cốt lõi qua Safari nếu trình duyệt còn tương thích.

## 6. Màn hình chính
1. Đăng nhập.
2. Tổng quan.
3. Hộp thư hợp nhất.
4. Chi tiết hội thoại.
5. Hồ sơ ứng viên.
6. Danh sách dự án.
7. Chi tiết dự án và chế độ lương.
8. Lịch nội dung.
9. Kho nội dung.
10. AI Command Center.
11. Danh sách Agent và cấu hình.
12. Nhân viên và phân quyền.
13. Kết nối kênh/OAuth.
14. Cấu hình AI và API key.
15. Báo cáo và nhật ký.
16. Cài đặt hệ thống.
