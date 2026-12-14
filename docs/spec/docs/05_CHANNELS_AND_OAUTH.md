# 05. Kết nối kênh xã hội, OAuth và hướng dẫn lấy thông tin

## Nguyên tắc
GopChat dùng API/OAuth chính thức và quyền do chủ tài khoản cấp. Không đọc cookie trình duyệt, không yêu cầu nhân viên gửi mật khẩu mạng xã hội, không bypass MFA/CAPTCHA, không lấy token từ phiên đăng nhập hoặc thiết bị.

## Trải nghiệm kết nối đề xuất
1. Nhân viên chọn nền tảng.
2. GopChat hiển thị điều kiện, quyền cần xin và mục đích sử dụng.
3. Bấm **Kết nối tài khoản** để mở trang OAuth chính thức của nền tảng.
4. Chủ tài khoản đăng nhập trực tiếp tại nền tảng và chấp thuận quyền.
5. Nền tảng chuyển về callback HTTPS của GopChat.
6. Backend xác minh state/nonce, đổi authorization code phía server và lưu secret mã hóa.
7. GopChat kiểm tra quyền, hiển thị Page/OA/Bot/Business mà tài khoản được phép quản lý.
8. Người dùng chọn tài khoản và gán nhân viên/nhóm được sử dụng.
9. Có trang kiểm tra kết nối, ngày hết hạn (nếu cung cấp), quyền đã cấp, nút ngắt kết nối và kết nối lại.

## Meta / Facebook
- Dùng Meta for Developers, Facebook Login/OAuth và các API phù hợp với Page/Messenger.
- Quyền có thể cần xét duyệt ứng dụng, Business Verification hoặc Advanced Access tùy chức năng.
- Page ID chỉ hiển thị sau khi người dùng cấp quyền và API trả về danh sách Page được quản lý.
- Token phải được lưu server-side, mã hóa, không đưa vào frontend/log.
- AI có thể hướng dẫn người dùng qua từng bước và kiểm tra kết quả OAuth; không thể hợp pháp tự lấy token nếu chủ tài khoản chưa cấp quyền.
- Hạn chế nhắn tin, cửa sổ phản hồi, loại nội dung và quyền gửi phải tuân thủ chính sách Meta hiện hành.

## Zalo
- Dùng Zalo Official Account OpenAPI và quy trình cấp quyền phù hợp.
- Tính năng phụ thuộc loại OA, quyền được duyệt và sản phẩm API.
- GopChat cần có trang hướng dẫn tạo/cấu hình ứng dụng, OA, callback và kiểm tra quyền.
- Không giả định OA nào cũng có quyền bot/chat hoặc mọi endpoint đều khả dụng.

## Telegram
- Hỗ trợ Telegram Bot API.
- Chủ bot tạo bot qua công cụ chính thức của Telegram và nhập token vào form bảo mật hoặc dùng quy trình kết nối được hỗ trợ.
- Có thể hướng dẫn kiểm tra bot và webhook.
- Không yêu cầu mật khẩu tài khoản Telegram cá nhân.

## TikTok
- Dùng TikTok for Developers/Business API khi sản phẩm, khu vực và quyền ứng dụng hỗ trợ.
- Các quyền nhắn tin, đăng video, quản lý tài khoản có thể khác nhau; phải kiểm tra khả năng thực tế.
- Không giả lập app hoặc tự động thao tác trái điều khoản.

## Kênh mở rộng
Thiết kế `ChannelAdapter` chuẩn hóa:
- `connect()`, `disconnect()`
- `verifyWebhook()`
- `fetchEvents()`
- `sendMessage()`
- `publishContent()`
- `getAccountInfo()`
- `getCapabilities()`

Không phải kênh nào cũng hỗ trợ đủ các phương thức. UI phải hiển thị rõ “Được hỗ trợ”, “Cần quyền bổ sung”, “Chưa hỗ trợ”.

## AI hướng dẫn kết nối
Có thể xây dựng “Trợ lý kết nối kênh”:
- Hướng dẫn từng bước bằng tiếng Việt.
- Mở đúng trang Developer/Business chính thức.
- Giải thích từng quyền và lý do cần quyền.
- Kiểm tra callback, webhook, trạng thái API.
- Phát hiện thiếu quyền và chỉ cách xin quyền.
- Không tự vượt bước xác thực, không đọc mật khẩu, không lấy token trái phép.
