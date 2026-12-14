# 03. Mô hình dữ liệu đề xuất

Dùng PostgreSQL. Mọi bảng nghiệp vụ có `id`, `created_at`, `updated_at`; bảng cần audit có `created_by`, `updated_by`.

## Nhóm tài khoản và phân quyền
- `users`: tài khoản đăng nhập, email/username, password_hash, status, mfa_enabled.
- `employees`: employee_code, user_id, full_name, department_id, job_title, manager_id, phone, status.
- `roles`: tên vai trò.
- `permissions`: mã quyền.
- `user_roles`, `role_permissions`: liên kết nhiều-nhiều.
- `teams`, `team_members`: nhóm và thành viên.
- `sessions`: phiên đăng nhập, thiết bị, thời điểm hết hạn.
- `audit_logs`: actor, action, resource_type, resource_id, timestamp, IP, metadata.

## Nhóm hội thoại
- `channels`: loại kênh, tên kết nối, trạng thái.
- `channel_accounts`: tài khoản Page/OA/Bot/Business được kết nối; token chỉ lưu dạng mã hóa/secret reference.
- `contacts`: định danh liên hệ theo kênh; tránh gộp danh tính khác kênh nếu chưa xác minh.
- `conversations`: channel_account_id, contact_id, assigned_employee_id, team_id, project_id, status, visibility_scope, last_message_at.
- `conversation_access`: conversation_id, principal_type, principal_id, access_level, granted_by.
- `messages`: conversation_id, external_message_id, direction, sender_type, sender_id, content, attachment_refs, sent_at, delivery_status.
- `message_events`: webhook/event ID, payload hash, processing status.
- `conversation_notes`: ghi chú nội bộ, không gửi ra ngoài.
- `conversation_tags`, `tags`: nhãn.
- `conversation_assignments`: lịch sử phân công.

## Nhóm tuyển dụng
- `clients`: khách hàng/nhà máy.
- `projects`: mã, tên, client_id, địa điểm, chỉ tiêu, trạng thái, owner_employee_id.
- `project_positions`: vị trí, số lượng, yêu cầu.
- `project_work_rules`: ca, giờ, ngày làm, điều kiện.
- `pay_rule_versions`: dự án, version, effective_from/to, status, approved_by.
- `pay_components`: loại thành phần, công thức cấu hình, đơn vị, điều kiện.
- `candidates`: hồ sơ ứng viên, dữ liệu liên hệ được bảo vệ.
- `candidate_project_applications`: candidate, project, status, source, recruiter_id.
- `candidate_consents`: mục đích, nội dung thông báo, timestamp, version.
- `candidate_activities`: lịch sử tư vấn/hẹn/nhận việc.
- `referrers`: CTV/người giới thiệu.
- `referral_commissions`: quy tắc và kết quả hoa hồng.

## Nhóm nội dung và chiến dịch
- `campaigns`: mục tiêu, dự án, thời gian, trạng thái.
- `content_items`: nội dung, media, project_id, created_by, approval_status.
- `content_variants`: phiên bản theo nền tảng.
- `publishing_jobs`: channel_account_id, scheduled_at, status, external_post_id, result.
- `engagement_events`: chỉ số được API cung cấp.
- `approval_requests`: loại hành động, người duyệt, kết quả.

## Nhóm AI
- `ai_providers`: provider, adapter, trạng thái.
- `ai_model_configs`: model, provider, cấu hình không bí mật.
- `ai_secret_refs`: tham chiếu đến secret vault; không chứa khóa rõ.
- `ai_agent_definitions`: tên, vai trò, prompt version, tool allowlist.
- `ai_agent_runs`: agent, trạng thái, token/cost, start/end, result summary.
- `ai_tasks`: nhiệm vụ, priority, assignee, due_at, acceptance criteria.
- `ai_task_events`: log tiến trình.
- `ai_policies`: phạm vi dữ liệu, hành động cần duyệt, budget, rate limit.
- `ai_knowledge_sources`: tài liệu dự án/FAQ được phép truy xuất.

## Quy tắc phân quyền dữ liệu hội thoại
- Bắt buộc kiểm tra quyền ở backend trên mọi API đọc, tìm kiếm, export, websocket và file attachment.
- Không dựa vào ẩn nút ở frontend.
- Nhân viên chỉ được đọc hội thoại nếu là assignee hoặc được cấp quyền qua `conversation_access`.
- Quản lý chỉ được đọc hội thoại thuộc nhóm/phạm vi được giao.
- Chỉ Owner/Admin được cấp quyền khẩn cấp theo quy trình; mọi lần truy cập phải audit.
- AI Agent chạy theo quyền của nhiệm vụ và hội thoại; không có quyền đọc toàn bộ inbox theo mặc định.
- Search index phải áp dụng ACL trước khi trả kết quả; không để kết quả tìm kiếm rò rỉ tên/số điện thoại/tin nhắn.
