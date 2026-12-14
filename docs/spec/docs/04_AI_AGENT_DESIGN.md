# 04. Thiết kế AI Agent

## 1. Cấp bậc
- **AI Master:** nhận mục tiêu, lập kế hoạch, phân rã và giao nhiệm vụ.
- **AI Department Leads:** Marketing Lead, Recruitment Lead, Inbox Lead, Data Lead.
- **AI Specialists:** Content, Image Brief, Recruitment Consultant, Conversation Summarizer, Classification, Reporting, QA.
- **Human approver:** người thật phê duyệt các hành động có tác động bên ngoài hoặc rủi ro cao.

## 2. Agent đề xuất
| Agent | Nhiệm vụ | Quyền mặc định |
|---|---|---|
| Master Orchestrator | Lập kế hoạch, phân công | Chỉ metadata nhiệm vụ |
| Inbox Triage | Phân loại hội thoại | Chỉ hội thoại được phân công |
| Recruitment Consultant | Soạn câu trả lời tuyển dụng | Chỉ FAQ/dự án/hội thoại được phép |
| Content Writer | Viết bài tuyển dụng | Dữ liệu dự án đã công bố |
| Content QA | Kiểm tra nội dung | Nội dung nháp |
| Publisher | Đăng bài qua API | Chỉ tài khoản được cấp và bài đã duyệt |
| Candidate Extractor | Trích xuất trường ứng viên | Chỉ hội thoại được phân công |
| Follow-up Planner | Đề xuất lịch chăm sóc | Không tự gửi nếu chưa bật chính sách |
| Analytics Agent | Báo cáo số liệu | Dữ liệu tổng hợp được cấp |
| Payroll Explainer | Giải thích bảng tính | Chỉ dữ liệu lương được phép; không tự chốt |
| Security Monitor | Cảnh báo bất thường | Metadata/log được phép, không đọc nội dung không cần thiết |

## 3. Vòng đời nhiệm vụ
1. Nhận mục tiêu và người yêu cầu.
2. Kiểm tra quyền, phạm vi dữ liệu và ngân sách.
3. Phân rã thành nhiệm vụ nhỏ.
4. Chọn Agent và cấp context tối thiểu.
5. Agent thực thi qua tool allowlist.
6. Kiểm tra đầu ra theo tiêu chí nghiệm thu.
7. Nếu cần, yêu cầu sửa tối đa số lần cấu hình.
8. Yêu cầu người thật duyệt hành động bên ngoài.
9. Lưu kết quả, chi phí và audit log.

## 4. Mức tự động hóa
- Level 0: không dùng AI.
- Level 1: AI phân loại/tóm tắt.
- Level 2: AI soạn nháp, nhân viên duyệt.
- Level 3: AI tự gửi trong kịch bản đã duyệt và có giới hạn.
- Level 4: tự động hóa quy trình nội bộ ít rủi ro; vẫn có kill switch.

Mặc định: Level 2. Chỉ bật Level 3 cho từng kênh/dự án/nhân viên sau khi kiểm thử và được quản lý phê duyệt.

## 5. Quy tắc bắt buộc
- Không tự ý hứa mức lương/điều kiện chưa có trong dữ liệu dự án.
- Nếu thiếu thông tin hoặc dữ liệu xung đột, hỏi nhân viên.
- Không tự quyết định loại ứng viên dựa trên thuộc tính nhạy cảm.
- Không gửi tin hàng loạt không có căn cứ/đồng ý.
- Không đăng bài, thay đổi lương, cấp quyền, xóa dữ liệu hoặc chi tiền nếu thiếu phê duyệt.
- Không tiết lộ thông tin ứng viên giữa nhân viên.
- Có nút Pause/Stop toàn hệ thống và từng Agent.
- Có ngân sách theo ngày/tháng, giới hạn lượt gọi và cảnh báo chi phí.
