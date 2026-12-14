# 01. Đặc tả yêu cầu sản phẩm (SRS) – GopChat

## 1. Tầm nhìn
GopChat là nền tảng điều hành tuyển dụng và chăm sóc ứng viên đa kênh. Nhân viên sử dụng một hộp thư hợp nhất để tiếp nhận, đọc, phân loại và tư vấn người tìm việc. AI Agent hỗ trợ soạn thảo, trả lời theo chế độ được cấu hình, quản lý nội dung, phân tích dữ liệu và giao việc. Quản trị viên quản lý nhân sự, dự án, tài khoản kênh, AI, quyền hạn và báo cáo.

## 2. Mục tiêu
- Quản lý nhân viên, vai trò, nhóm, tài khoản và nhật ký.
- Quản lý hội thoại ứng viên từ các kênh được kết nối.
- Bảo đảm mỗi hội thoại chỉ hiển thị cho quản lý có quyền và nhân viên được phân công.
- Cho phép nhân viên chọn AI trả lời tự động, AI đề xuất để nhân viên duyệt, hoặc tắt AI.
- Quản lý dự án tuyển dụng với điều kiện, lịch làm, chế độ lương/thưởng riêng.
- Quản lý chiến dịch, nội dung và lịch đăng đa kênh theo quyền API.
- Có AI Master điều phối các AI Agent chuyên môn.
- Hoạt động trên điện thoại và máy tính; tiếng Việt là ngôn ngữ mặc định.

## 3. Người dùng và vai trò
1. **Chủ hệ thống (Owner):** toàn quyền, cấu hình hạ tầng, khóa công ty, phân quyền cấp cao.
2. **Quản trị viên (Admin):** quản lý nhân viên, dự án, kênh, AI, báo cáo; không mặc định xem bí mật hệ thống ngoài quyền được cấp.
3. **Quản lý (Manager):** xem các hội thoại/dự án thuộc phạm vi quản lý; phân công nhân viên.
4. **Nhân viên tư vấn (Consultant):** chỉ xem hội thoại được phân công hoặc do mình phụ trách; cập nhật trạng thái và trao đổi.
5. **Nhân viên nội dung/Marketing:** tạo và quản lý nội dung, không tự động được xem dữ liệu ứng viên nếu không có quyền.
6. **CTV:** chỉ xem ứng viên do mình giới thiệu và thông tin được chia sẻ.
7. **AI Agent:** tài khoản dịch vụ có quyền tối thiểu, chỉ truy cập dữ liệu theo nhiệm vụ và quyền của người giao.
8. **Người lao động/ứng viên:** không nhất thiết cần tài khoản GopChat; có thể nhắn qua kênh xã hội.

## 4. Phân hệ chức năng

### 4.1. Đăng nhập và hồ sơ nhân viên
- Đăng nhập bằng email/tên đăng nhập và mật khẩu; hỗ trợ MFA.
- Quản trị viên tạo, khóa, mở khóa, đặt lại tài khoản.
- Hồ sơ: mã nhân viên, họ tên, bộ phận, chức vụ, số liên hệ, trạng thái, quản lý trực tiếp.
- Mỗi nhân viên có trang làm việc riêng, hộp thư riêng, nhiệm vụ, cấu hình AI và thống kê được phép xem.
- Có đăng xuất khỏi tất cả thiết bị và xem phiên đăng nhập.

### 4.2. Hộp thư hợp nhất (Omnichannel Inbox)
- Kết nối các trang/kênh đã được cấp quyền: Facebook Messenger/Page, Zalo OA, Telegram Bot, TikTok Business/Messaging nếu API và quyền khu vực hỗ trợ, cùng kênh khác về sau.
- Danh sách hội thoại, tìm kiếm theo quyền, bộ lọc, nhãn, mức ưu tiên, trạng thái.
- Gán hội thoại cho nhân viên/nhóm; chuyển giao có ghi lịch sử.
- Gửi/nhận tin nhắn, tệp, ảnh và nội dung được kênh hỗ trợ.
- Hiển thị kênh, tài khoản, thời gian, trạng thái gửi/nhận, lỗi đồng bộ.
- Chống trùng tin nhắn bằng mã sự kiện/message ID.
- Có trạng thái: Mới, Đang tư vấn, Chờ phản hồi, Đã hẹn, Đã nhận việc, Đóng, Spam/Không phù hợp.
- Quy tắc riêng tư bắt buộc: mặc định chỉ người được phân công và quản lý có quyền xem. Admin kỹ thuật không mặc nhiên đọc nội dung nếu không có quyền nghiệp vụ; mọi lần truy cập đặc quyền phải ghi audit log.

### 4.3. Chế độ AI trả lời
Mỗi nhân viên hoặc từng hộp thư có thể chọn:
- **Tắt AI:** nhân viên tự trả lời.
- **AI đề xuất:** AI soạn câu trả lời trong khung nháp; nhân viên xem và bấm gửi.
- **AI tự động có giới hạn:** AI gửi tự động trong kịch bản, dự án và thời gian được duyệt; các tình huống nhạy cảm chuyển người thật.
- **AI hỗ trợ phân loại:** chỉ gắn nhãn, tóm tắt, trích xuất dữ liệu; không gửi tin.

Cấu hình cần có: bật/tắt, mô hình, prompt, kiến thức dự án, ngôn ngữ, độ dài, giờ hoạt động, ngưỡng tin cậy, danh sách chủ đề phải chuyển nhân viên, nhật ký phản hồi. Mặc định ban đầu là **AI đề xuất**, không tự gửi cho đến khi quản trị viên bật và kiểm thử.

### 4.4. Quản lý dự án tuyển dụng
- Tạo nhiều dự án, nhiều khách hàng/nhà máy, địa điểm và vị trí.
- Lưu chỉ tiêu, số đã đăng ký, đã xác nhận, đã nhận việc, đang làm, đã nghỉ.
- Lưu điều kiện tuyển, mô tả việc, ca, ngày nghỉ, quy định hồ sơ.
- Lưu nhiều phiên bản chế độ lương có ngày hiệu lực.
- Mỗi dự án có nội dung tuyển dụng, câu hỏi thường gặp, tài liệu và nhân viên phụ trách.
- Dự án có trạng thái: Nháp, Đang tuyển, Tạm dừng, Đủ chỉ tiêu, Kết thúc.

### 4.5. Lương, thưởng và hoa hồng
- Hỗ trợ lương giờ/ngày/tháng/sản phẩm; ca ngày/đêm; OT; chuyên cần; ăn ca; phụ cấp; thưởng; khấu trừ theo quy định.
- Mỗi dự án có bộ quy tắc tính riêng, không hard-code công thức.
- Có ngày hiệu lực, phiên bản, người phê duyệt và lịch sử sửa.
- Hoa hồng CTV/nhân viên tuyển dụng theo quy tắc riêng.
- Kết quả tính lương phải có bảng giải thích từng thành phần; người có thẩm quyền duyệt trước khi chốt.
- Không để AI tự sửa quy tắc lương hoặc tự chốt thanh toán.

### 4.6. Ứng viên và chăm sóc
- Hồ sơ ứng viên có mã, tên, số liên hệ, khu vực, dự án quan tâm, nguồn, người phụ trách, trạng thái.
- Hạn chế thu thập dữ liệu nhạy cảm; CCCD/hồ sơ định danh chỉ thu khi thật sự cần và có quy trình bảo vệ riêng.
- Ghi nhận đồng ý/ thông báo xử lý dữ liệu phù hợp.
- Lịch sử liên hệ, lịch hẹn, kết quả tư vấn, ghi chú nội bộ.
- Trùng số điện thoại cần cảnh báo và quy trình hợp nhất có kiểm soát.
- Ứng viên không bị hiển thị cho nhân viên ngoài phạm vi phân công.

### 4.7. Marketing và quản lý nội dung
- Kho bài viết, ảnh, video, mẫu nội dung theo dự án.
- AI tạo biến thể nội dung; người có quyền duyệt trước khi đăng.
- Lịch nội dung theo kênh/tài khoản/chiến dịch.
- Theo dõi trạng thái: Nháp, Chờ duyệt, Đã duyệt, Đã lên lịch, Đã đăng, Lỗi.
- Lưu người tạo, người duyệt, tài khoản đăng, URL bài đăng và kết quả.
- Chỉ thực hiện đăng/tương tác khi API chính thức hỗ trợ và trong giới hạn chính sách nền tảng.

### 4.8. AI Command Center và công việc
- AI Master nhận mục tiêu, phân rã thành nhiệm vụ, chọn Agent theo năng lực.
- Mỗi nhiệm vụ có người/Agent phụ trách, quyền dữ liệu, hạn hoàn thành, tiêu chí nghiệm thu, chi phí dự kiến.
- Agent báo tiến độ, kết quả, nguồn dữ liệu và lỗi.
- AI Master kiểm tra đầu ra; việc gửi tin, đăng bài, thay đổi lương, cấp quyền, xóa dữ liệu hoặc chi tiền cần phê duyệt theo chính sách.
- Có nút dừng Agent, giới hạn chi phí, giới hạn số lần thử và lịch sử.

### 4.9. Báo cáo
- Số hội thoại theo kênh, nhân viên, dự án và ngày.
- Thời gian phản hồi đầu tiên, thời gian xử lý, tỷ lệ chuyển đổi.
- Số ứng viên đăng ký, xác nhận, nhận việc, duy trì.
- Hiệu quả chiến dịch và nội dung.
- KPI nhân viên/CTV theo quyền.
- Chi phí AI theo mô hình, nhân viên, Agent và thời gian.
- Xuất CSV/XLSX/PDF theo quyền.

## 5. Yêu cầu phi chức năng
- Tiếng Việt, ngày giờ Việt Nam, múi giờ Asia/Ho_Chi_Minh.
- Responsive từ màn hình điện thoại nhỏ đến desktop.
- Ưu tiên hỗ trợ iOS Safari và Android Chrome đời cũ còn được nhà sản xuất hỗ trợ; dùng progressive enhancement, không phụ thuộc tính năng trình duyệt quá mới.
- PWA cài lên màn hình chính; có thể phát triển app native/wrapper sau.
- Không lưu khóa API/token dạng rõ trong frontend hoặc log.
- Mã hóa HTTPS khi truyền; mã hóa dữ liệu nhạy cảm khi lưu.
- Sao lưu tự động, kiểm tra phục hồi định kỳ.
- Có giám sát dịch vụ, cảnh báo dung lượng, CPU, RAM, nhiệt độ và mất kết nối.
- Hệ thống phải có health check và quy trình khôi phục sau sự cố.
- Tách môi trường development, staging, production.

## 6. Ngoài phạm vi bản đầu
- Không tự động like/comment/share hàng loạt hoặc spam.
- Không vượt CAPTCHA, MFA, giới hạn nền tảng hay lấy token bằng cách đọc cookie/chiếm phiên.
- Không cam kết mọi chức năng của mọi mạng xã hội đều có API; phải kiểm tra quyền thực tế.
- Không tự động ra quyết định tuyển dụng mang tính phân biệt đối xử.
