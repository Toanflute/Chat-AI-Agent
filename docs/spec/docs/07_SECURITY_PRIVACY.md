# 07. Bảo mật và quyền riêng tư

## 1. Xác thực
- Mật khẩu băm bằng Argon2id hoặc thuật toán phù hợp.
- MFA cho Owner/Admin; khuyến nghị toàn bộ nhân viên.
- Session có thời hạn, refresh rotation, thu hồi phiên.
- Rate limit đăng nhập, cảnh báo đăng nhập bất thường.

## 2. Phân quyền
- RBAC kết hợp kiểm soát theo thuộc tính (ABAC) và phạm vi dữ liệu.
- Kiểm tra quyền ở backend trên mọi endpoint, tìm kiếm, export, file và realtime.
- Mặc định deny.
- Nhân viên chỉ xem hội thoại được giao; quản lý chỉ xem phạm vi quản lý.
- Không để AI Agent dùng tài khoản Owner hoặc quyền database rộng.

## 3. API key và token
- Khóa công ty lưu trong secret manager hoặc mã hóa bằng khóa master nằm ngoài database.
- Khóa cá nhân được mã hóa riêng theo user; không cho nhân viên khác đọc.
- Không hiển thị lại toàn bộ key sau khi lưu; chỉ hiện vài ký tự cuối.
- Không ghi token/key vào log, error trace, analytics hoặc prompt.
- Có nút thay key, kiểm tra key, thu hồi và xóa.
- Có thể ưu tiên secret manager; tối thiểu phải dùng encryption at rest, key rotation và backup an toàn.

## 4. Dữ liệu ứng viên
- Thu thập tối thiểu, đúng mục đích.
- Phân quyền trường dữ liệu nhạy cảm.
- Quy định thời hạn lưu, xóa/ẩn danh theo yêu cầu và nghĩa vụ pháp lý.
- Tệp đính kèm dùng URL ký có thời hạn; không dùng link công khai.
- Không đưa CCCD hoặc dữ liệu nhạy cảm vào prompt nếu không cần.

## 5. Audit và ứng phó
- Ghi nhận xem, sửa, tải xuống, chuyển giao và xóa dữ liệu quan trọng.
- Có cảnh báo tải dữ liệu hàng loạt hoặc truy cập bất thường.
- Có quy trình khóa tài khoản, thu hồi token và điều tra sự cố.
- Có backup mã hóa và kiểm tra khôi phục.
