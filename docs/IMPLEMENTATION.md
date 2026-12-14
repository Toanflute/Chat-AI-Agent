# GopChat – Tài liệu triển khai kỹ thuật

> Tài liệu này mô tả **hệ thống đã được xây dựng thực tế** trong gói này: kiến trúc, mô hình dữ liệu, API, phân quyền, luồng nghiệp vụ và đối chiếu tiêu chí nghiệm thu.

---

## 1. Kiến trúc tổng thể

```
┌──────────────────────────────────────────────────────────────────┐
│  Client (PWA / iOS / Android / Desktop browser)                  │
│  Vanilla ES Modules · CSS Design System · Service Worker         │
└───────────────┬──────────────────────────────────────────────────┘
                │ HTTPS (REST JSON + SSE)
┌───────────────▼──────────────────────────────────────────────────┐
│  Express 4 (Node.js 22)                                          │
│  ┌────────────┬────────────┬─────────────┬────────────────────┐  │
│  │ Auth       │ RBAC/Scope │ Business    │ Realtime (SSE)     │  │
│  │ scrypt     │ RBAC + ABAC│ Routes      │ events.js          │  │
│  │ JWT + MFA  │ conversationScope          │                    │  │
│  └────────────┴────────────┴─────────────┴────────────────────┘  │
│  ┌─────────────────────────┬──────────────────────────────────┐  │
│  │ AI Orchestrator          │ Channel Adapters                 │  │
│  │ services/ai.js           │ services/telegram.js             │  │
│  │ openai / anthropic /     │ + webhook handlers (Meta/Zalo)   │  │
│  │ ollama / mock            │                                  │  │
│  └─────────────────────────┴──────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────┐ │
│  │ SQLite (WAL) – node:sqlite, không cần server DB riêng       │ │
│  └──────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

### 1.1. Quyết định kỹ thuật

| Quyết định | Lý do | Đánh đổi |
|---|---|---|
| **SQLite (node:sqlite)** thay PostgreSQL | Cài đặt 1 lệnh, không cần service ngoài, phù hợp NAS/PC | Giới hạn ~50–100 user đồng thời; có thể thay bằng PostgreSQL nhờ lớp `db.js` tập trung |
| **Vanilla ES Modules** thay React | Không cần build step ⇒ `npm start` là chạy; bundle nhỏ, tải nhanh trên mạng yếu | Không có ecosystem component; đã tự xây design system |
| **JWT + bảng sessions** | Thu hồi phiên tức thời, hỗ trợ đa thiết bị | Cần query DB mỗi request (đã index) |
| **SSE** thay WebSocket | Đi qua proxy/nginx dễ, tự reconnect | Chỉ server → client (đủ cho yêu cầu realtime) |
| **scrypt** thay Argon2id | Có sẵn trong `node:crypto`, không cần native module | Thông số N=16384 (~50ms/hash) — có thể tăng |
| **Capacitor** cho iOS/Android | Dùng lại 100% giao diện PWA | Cần build native trong CI |

### 1.2. Luồng dữ liệu tin nhắn

```
Kênh xã hội ──webhook──▶ /api/webhooks/:channel/:accountId
                              │ 1. Xác thực chữ ký (Meta) / token (Telegram)
                              │ 2. Chống trùng: message_events(event_id) UNIQUE
                              │ 3. Chuẩn hoá → contacts / conversations / messages
                              │ 4. Cập nhật last_message_at, unread_count
                              │ 5. broadcast('message_new') → SSE tới nhân viên có quyền
                              ▼
                        AI tự động (nếu bật & qua ngưỡng tin cậy)
                              │ generateReply() → provider adapter
                              │ gửi qua kênh → lưu messages(ai_generated=1)
                              ▼
                        Nhân viên thấy trong hộp thư
```

Nhân viên trả lời: `POST /api/conversations/:id/messages` → kiểm tra ACL → ghi `messages` (idempotency) → gửi ra kênh (nếu Telegram) → broadcast.

---

## 2. Mô hình dữ liệu

### 2.1. Nhóm bảng

| Nhóm | Bảng |
|---|---|
| **Tài khoản & phân quyền** | `users`, `employees`, `roles`, `permissions`, `user_roles`, `role_permissions`, `teams`, `team_members`, `sessions`, `audit_logs` |
| **Kênh & hội thoại** | `channels`, `channel_accounts`, `contacts`, `conversations`, `conversation_access`, `messages`, `message_events`, `conversation_notes`, `tags`, `conversation_tags`, `conversation_assignments` |
| **Tuyển dụng** | `clients`, `projects`, `project_positions`, `project_work_rules`, `pay_rule_versions`, `pay_components`, `candidates`, `candidate_project_applications`, `candidate_consents`, `candidate_activities`, `referrers`, `referral_commissions` |
| **Nội dung** | `campaigns`, `content_items`, `content_variants`, `publishing_jobs`, `approval_requests` |
| **AI** | `ai_providers`, `ai_model_configs`, `ai_secret_refs`, `ai_settings`, `ai_agent_definitions`, `ai_tasks`, `ai_task_events`, `ai_agent_runs`, `ai_policies`, `ai_knowledge_sources`, `ai_usage_log` |
| **Hệ thống** | `notifications`, `settings` |

### 2.2. Quan hệ chính

```
users 1─1 employees 1─* conversations (assigned_employee_id)
roles *─* users           │
teams 1─* employees       ├─1 contacts
                          ├─1 channel_accounts → channels
                          ├─1 projects → clients
                          └─* messages

pay_rule_versions 1─* pay_components     (công thức lương có phiên bản)
candidates *─* projects  (qua candidate_project_applications)
content_items 1─* content_variants
content_items 1─* publishing_jobs
ai_agent_definitions 1─* ai_tasks 1─* ai_task_events
```

### 2.3. Quy ước

- Mọi bảng nghiệp vụ có `id`, `created_at`, `updated_at`.
- Bảng cần audit có `created_by`, `updated_by`.
- Thời gian lưu **UTC** trong DB, hiển thị **Asia/Ho_Chi_Minh** ở client.
- Xoá mềm: `status = 'inactive' | 'locked' | 'disabled'` (không xoá cứng dữ liệu ứng viên).

---

## 3. Phân quyền

### 3.1. Ma trận vai trò (mặc định)

| Quyền | Owner | Admin | Manager | Consultant | Content | CTV |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Xem tổng quan | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xem hộp thư | ✅ | ✅ | ✅ | ✅ | — | — |
| Trả lời hội thoại | ✅ | ✅ | ✅ | ✅ | — | — |
| Phân công hội thoại | ✅ | ✅ | ✅ | — | — | — |
| **Xem toàn bộ hội thoại** | ✅ | — | — | — | — | — |
| Xem hội thoại trong nhóm | ✅ | ✅ | ✅ | — | — | — |
| Quản lý dự án | ✅ | ✅ | ✅ | — | — | — |
| Quản lý ứng viên | ✅ | ✅ | ✅ | ✅ | — | Xem (của mình) |
| Xem dữ liệu nhạy cảm | ✅ | ✅ | ✅ | — | — | — |
| Quản lý nội dung | ✅ | ✅ | Tạo | — | ✅ | — |
| Duyệt nội dung | ✅ | ✅ | — | — | ✅ | — |
| Cấu hình AI | ✅ | ✅ | — | — | — | — |
| Kill switch AI | ✅ | ✅ | — | — | — | — |
| Quản lý nhân viên | ✅ | ✅ | Xem | — | — | — |
| Quản lý kênh | ✅ | ✅ | Xem | — | — | — |
| Xem báo cáo | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Xuất báo cáo | ✅ | ✅ | ✅ | — | — | — |
| Nhật ký hệ thống | ✅ | ✅ | — | — | — | — |
| Cài đặt hệ thống | ✅ | ✅ | — | — | — | — |

> Admin **không** có `inbox.view_all` — đúng yêu cầu #1, #2: quản trị kỹ thuật không mặc nhiên đọc nội dung hội thoại. Nếu cần, Owner cấp quyền truy cập từng hội thoại (`conversation_access`) và **mọi lần truy cập đều ghi audit**.

### 3.2. Cài đặt phạm vi (ABAC)

`server/lib/auth.js`:

```js
conversationScope(user) → { clause, params }
```

Trả về điều kiện SQL để **mọi** truy vấn (list, search, export, SSE) đều bị giới hạn:

```sql
-- Consultant
(c.assigned_employee_id = ?
 OR EXISTS (SELECT 1 FROM conversation_access ca
            WHERE ca.conversation_id = c.id
              AND ca.principal_type = 'employee' AND ca.principal_id = ?))

-- Manager (thêm)
OR c.team_id IN (danh sách nhóm quản lý)
OR EXISTS (SELECT 1 FROM employees e2
           WHERE e2.id = c.assigned_employee_id AND e2.manager_id = ?)

-- Owner
1 = 1
```

Kiểm tra từng bản ghi: `canAccessConversation(user, conv)` dùng cho chi tiết/gửi tin.

`candidateScope(user)`: CTV chỉ thấy `recruiter_id = employee_id`.

### 3.3. Audit

`audit(actor, action, resourceType, resourceId, ip, metadata)` ghi:
- `auth.login`, `auth.login_failed`, `auth.logout`, `auth.password_changed`
- `conversation.privileged_view` (khi admin xem hội thoại không được phân công)
- `message.send_failed`, `conversation.updated`, `conversation.exported`
- `ai.settings_updated`, `ai.kill_switch_on/off`, `ai.secret_saved`, `ai.task_run`
- `payroll.*`, `content.*`, `user.*`, `channel.*`, `system.backup_*`

---

## 4. API Reference

Base: `/api` · Auth: `Authorization: Bearer <token>` (hoặc cookie `gopchat_token`)

### 4.1. Auth
| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/auth/login` | `{username, password, mfa_code?}` → `{token, user}` |
| POST | `/auth/logout` | Thu hồi phiên hiện tại |
| GET | `/auth/me` | Hồ sơ + permissions + unread |
| POST | `/auth/change-password` | Đổi mật khẩu, thu hồi phiên khác |
| POST | `/auth/mfa/setup` | Tạo secret + otpauth URL |
| POST | `/auth/mfa/enable` | `{code}` |
| POST | `/auth/mfa/disable` | `{password, code}` |
| GET | `/auth/sessions` | Danh sách thiết bị |
| DELETE | `/auth/sessions/:id` | Thu hồi 1 thiết bị |
| POST | `/auth/sessions/revoke-others` | Thu hồi tất cả thiết bị khác |

### 4.2. Hội thoại
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/conversations?status&search&channel&assignee&project&tag&unread&page&limit` | Danh sách (đã áp ACL) |
| GET | `/conversations/filters` | Metadata bộ lọc |
| GET | `/conversations/:id` | Chi tiết + messages + notes + tags + assignments |
| POST | `/conversations` | Tạo hội thoại thủ công |
| PATCH | `/conversations/:id` | Đổi trạng thái/ưu tiên/dự án/phân công |
| POST | `/conversations/:id/messages` | Gửi tin (`idempotency_key`) |
| POST | `/conversations/:id/read` | Đánh dấu đã đọc |
| POST | `/conversations/:id/notes` | Ghi chú nội bộ |
| POST | `/conversations/:id/tags` | Thêm/xoá nhãn |
| POST | `/conversations/:id/ai/suggest` | **AI soạn nháp** (không gửi) |
| GET | `/conversations/export/csv` | Xuất CSV (audit) |

### 4.3. Kênh
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/channels` | Danh sách kênh + tài khoản + capability |
| POST | `/channels/telegram/connect` | `{token}` → getMe + setWebhook |
| POST | `/channels/accounts/:id/check` | Kiểm tra kết nối |
| POST | `/channels/accounts/:id/test-send` | Gửi thử Telegram |
| POST | `/channels/accounts/:id/disconnect` | Xoá token |
| POST | `/api/webhooks/telegram/:accountId` | **Public** – nhận update |
| GET/POST | `/api/webhooks/meta` | Verify token + nhận event |

### 4.4. Tuyển dụng
| Method | Endpoint |
|---|---|
| GET/POST/PATCH | `/recruitment/clients` |
| GET/POST/PATCH | `/recruitment/projects` |
| POST | `/recruitment/projects/:id/positions` |
| POST | `/recruitment/projects/:id/pay-rules` |
| POST | `/recruitment/pay-rules/:id/components` |
| POST | `/recruitment/pay-rules/:id/calculate` |
| GET/POST/PATCH | `/recruitment/candidates` |
| GET | `/recruitment/candidates/:id` (activities, consents, applications) |
| POST | `/recruitment/candidates/:id/consent` |
| POST | `/recruitment/candidates/:id/apply` |
| GET | `/recruitment/candidates/duplicates` |
| GET | `/recruitment/candidates/export/csv` |
| GET/POST | `/recruitment/referrers` |

### 4.5. AI
| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/ai/overview` | Settings, providers (masked), agents, tasks, usage, policies |
| PATCH | `/ai/settings` | Chế độ, ngân sách, ngưỡng, giọng điệu |
| POST | `/ai/kill-switch` | `{enabled}` – dừng khẩn cấp |
| POST | `/ai/providers/:id/secret` | Lưu khóa (mã hoá) |
| DELETE | `/ai/providers/:id/secret?scope=company\|personal` | Thu hồi |
| POST | `/ai/providers/:id/test` | Kiểm tra kết nối |
| GET/PATCH | `/ai/agents` | Cấu hình prompt, level, tool allowlist |
| GET/POST/PATCH | `/ai/tasks` | Nhiệm vụ |
| POST | `/ai/tasks/:id/run` | Chạy agent → trạng thái `review` (không gửi ra ngoài) |
| GET | `/ai/usage` | Chi phí theo người/nhà cung cấp |
| GET/POST | `/ai/knowledge` | Tài liệu/FAQ cho RAG |

### 4.6. Báo cáo
| Method | Endpoint |
|---|---|
| GET | `/reports/dashboard` |
| GET | `/reports/conversations?group=channel\|employee\|day\|status\|project` |
| GET | `/reports/recruitment` |
| GET | `/reports/ai` |
| GET | `/reports/audit` |
| GET | `/reports/export/:type` |

### 4.7. Hệ thống
`/system/health` (public), `/system/info`, `/system/settings`, `/system/notifications`, `/system/search`, `/system/backup`, `/system/diagnostics`.

---

## 5. AI Orchestrator

### 5.1. Interface provider

```js
// services/ai.js
generateReply({ conversation, messages, user, mode }) → {
  ok, text, confidence, provider, model, cost, latencyMs, needsHumanReview
}
testProvider(providerId, apiKey) → { ok, message | error }
```

Adapter: `mock` | `openai` (chat/completions) | `anthropic` (messages) | `ollama` (OpenAI-compatible).

### 5.2. System prompt (gộp from settings)

```
Bạn là trợ lý tư vấn tuyển dụng của GopChat, trả lời bằng tiếng Việt.
Giọng điệu: {tone}. Độ dài tối đa: {max_length} từ.
QUY TẮC BẮT BUỘC:
- Chỉ sử dụng thông tin trong DỮ LIỆU DỰ ÁN và lịch sử hội thoại.
- Không bịa mức lương, phúc lợi, địa chỉ.
- Nếu thiếu thông tin → hỏi lại một câu ngắn.
- Không thu thập CCCD/tài khoản ngân hàng trong chat.
- Không quyết định tuyển/loại dựa trên thuộc tính nhạy cảm.
- Gặp chủ đề: {transfer_topics} → đề xuất chuyển nhân viên.
```

### 5.3. Kiểm soát

| Cơ chế | Cài đặt |
|---|---|
| Mặc định an toàn | `ai_settings.mode = 'suggest'` — không tự gửi |
| Kill switch | `ai_settings.kill_switch = 1` → mọi call trả `KILL_SWITCH`, task `in_progress` → `paused` |
| Ngưỡng tin cậy | `confidence < threshold` → `needs_human_review = true` |
| Ngân sách | `todaySpend() >= daily_budget` → từ chối, thông báo |
| Hành động rủi ro | `ai_policies`: gửi tin, đăng bài, sửa lương, cấp quyền, xoá dữ liệu, chi tiền → **luôn cần người duyệt** |
| Quyền dữ liệu | Agent chạy với quyền người giao việc; không có quyền đọc toàn bộ inbox |
| Log | `ai_usage_log` (token, cost, latency, status) + `ai_task_events` |

---

## 6. Bảo mật

### 6.1. Xác thực
- `scrypt` (N=16384, r=8, p=1), salt 16 byte, so sánh `timingSafeEqual`.
- JWT HS256, TTL 7 ngày, lưu `sessions` để thu hồi.
- Cookie `httpOnly; SameSite=Lax; Secure` (khi HTTPS).
- Rate limit: 8 lần/15 phút theo `IP + username`.

### 6.2. Mã hoá
- Khóa AI/kênh: AES-256-GCM, IV 12 byte ngẫu nhiên, tag 16 byte, prefix `v1.`.
- Khóa dẫn xuất từ `ENCRYPTION_KEY` bằng SHA-256.
- Không log khóa; API chỉ trả `last4`.

### 6.3. Kiểm tra phân quyền
- Mọi route đều có `authRequired` + `requirePermission(...)`.
- Mọi truy vấn hội thoại/ứng viên đều đi qua `conversationScope` / `candidateScope`.
- Kiểm tra lại từng bản ghi (`canAccessConversation`) trước khi trả nội dung.
- File export cũng áp scope.

### 6.4. Header & vận hành
```
X-Content-Type-Options: nosniff
X-Frame-Options: SAMEORIGIN
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Strict-Transport-Security: max-age=31536000; includeSubDomains   (khi HTTPS)
```

---

## 7. Triển khai

### 7.1. Biến môi trường

Xem `.env.example`. Bắt buộc đổi: `JWT_SECRET`, `ENCRYPTION_KEY`, `PUBLIC_URL`.

### 7.2. Mô hình chạy

| Mô hình | Lệnh | Ghi chú |
|---|---|---|
| Trực tiếp | `npm start` | Đơn giản nhất |
| systemd | `bash scripts/install.sh` | Tự khởi động, log journal |
| Docker | `docker compose up -d` | Có backup container |
| Windows service | Task Scheduler | Xem README mục 4.1 |

### 7.3. Yêu cầu tài nguyên tối thiểu

| Người dùng đồng thời | CPU | RAM | Ổ cứng |
|---|---|---|---|
| 1–10 | 2 core | 1 GB | 2 GB |
| 10–50 | 4 core | 2 GB | 20 GB (kèm media) |
| 50–100 | 4 core | 4 GB | 50 GB |

### 7.4. Sao lưu
- `scripts/backup.sh` — `sqlite3 .backup` (nhất quán WAL), giữ 30 ngày, hỗ trợ `RSYNC_TARGET`.
- `scripts/restore.sh` — giữ bản hiện tại trước khi ghi đè.
- Khuyến nghị: cron 02:00 + đồng bộ ổ ngoài/cloud.

---

## 8. Kiểm thử

```bash
npm test
```

| File | Nội dung |
|---|---|
| `tests/unit.test.js` | scrypt, JWT (kể cả tamper/expired), AES-GCM, TOTP, công thức lương (chặn `process.exit`, biến chưa khai báo), CSV escape, RBAC matrix |
| `tests/acl.test.js` | Cô lập dữ liệu giữa nhân viên, phạm vi quản lý, owner xem tất cả, `conversation_access`, scope CTV, UNIQUE idempotency |

**Kết quả hiện tại: 28/28 pass.**

---

## 9. Đối chiếu tiêu chí nghiệm thu

| # | Tiêu chí (từ hồ sơ) | Cách đáp ứng | Kiểm chứng |
|---|---|---|---|
| 1 | Nhân viên A không xem được hội thoại của B | `conversationScope` + `canAccessConversation` kiểm tra ở backend | `tests/acl.test.js` |
| 2 | Quản lý chỉ xem đúng phạm vi | Nhánh `inbox.view_team` + `teamIdsOf` + quan hệ `manager_id` | `tests/acl.test.js` |
| 3 | AI Agent không vượt quyền người giao | `generateReply` nhận `user`, dữ liệu lọc theo `conversation.project_id` + `ai_knowledge_sources`; không có quyền đọc toàn bộ | `services/ai.js` |
| 4 | AI đề xuất không tự gửi | `/ai/suggest` chỉ trả text; không insert `messages` | `routes/conversations.js` |
| 5 | Kill switch tức thời | `POST /ai/kill-switch` → chặn mọi call, dừng task | `routes/ai.js` |
| 6 | Khóa API không lộ frontend/log | Lưu AES-GCM, API trả `last4`, không log | `routes/ai.js`, `tests/unit.test.js` |
| 7 | Đổi khóa cá nhân không ảnh hưởng người khác | `ai_secret_refs` scope `personal` theo `owner_user_id` | `routes/ai.js` |
| 8 | Mất kết nối không tạo tin trùng | `messages.idempotency_key` UNIQUE + `message_events(event_id)` UNIQUE | `tests/acl.test.js` |
| 9 | Dùng được trên điện thoại nhỏ & desktop | CSS responsive 320px→4K, mobile nav, chat toàn màn hình | Ảnh kiểm thử 390×844 |
| 10 | Backup phục hồi được | `scripts/backup.sh` + `restore.sh` + `POST /system/backup` | Thử nghiệm thủ công |
| 11 | Không công khai DB/Redis/NAS admin | Chỉ expose 1 cổng HTTP; Caddy chặn `/.env`, `/data/*` | `Caddyfile` |
| 12 | Kênh chỉ hiện tính năng thật | `channels.capabilities` + `status` (connected/limited) + `requirement` | `routes/channels.js` |

---

## 10. Mở rộng

### 10.1. Thêm kênh mới

```js
// services/mychannel.js
export async function sendMessage(accountId, to, text) { /* ... */ }
export async function verifyWebhook(req) { /* ... */ }

// routes/channels.js
webhookRouter.post('/mychannel/:accountId', handler);

// DB
INSERT INTO channels (code, name, status, capabilities) VALUES ('mychannel', 'My Channel', 'available', 'send,receive');
```

### 10.2. Chuyển sang PostgreSQL

1. Thay `server/db.js` bằng `pg` Pool (giữ nguyên API `all/get/run/tx`).
2. Chuyển `AUTOINCREMENT` → `SERIAL`, `datetime('now')` → `now()`.
3. Chạy migration, bật `pg_trgm` cho tìm kiếm.

### 10.3. Thêm loại Agent

```sql
INSERT INTO ai_agent_definitions (code, name, role, department, prompt, tools, level)
VALUES ('payroll_explainer', 'Payroll Explainer', 'Giải thích bảng lương', 'Kế toán',
        'Chỉ giải thích các thành phần lương, không tự chốt số tiền.', 'payroll.read', 2);
```

---

## 11. Cấu trúc mã nguồn

```
server/
├── index.js             # Express app, mount, SPA fallback, graceful shutdown
├── config.js            # .env loader
├── db.js                # Schema + all/get/run/tx + audit + settings
├── seed.js              # Dữ liệu mẫu 8 nhân viên / 20 hội thoại / 24 ứng viên
├── lib/
│   ├── crypto.js        # scrypt, JWT, AES-GCM, TOTP, base32
│   ├── auth.js          # middleware, scope, canAccess
│   ├── rbac.js          # PERMISSIONS, ROLE_DEFINITIONS, labels
│   ├── http.js          # ok/fail, paging, CSV, evaluateFormula
│   └── events.js        # SSE hub
├── routes/              # 9 router modules
└── services/            # ai.js, telegram.js

public/
├── index.html
├── manifest.webmanifest
├── sw.js
├── css/app.css          # Design system (~1.200 dòng)
└── js/
    ├── app.js           # Shell, router, realtime, notifications
    ├── api.js           # fetch wrapper, token, SSE, download
    ├── ui.js            # esc, format, toast, modal, badge
    ├── icons.js         # 55 SVG icon
    └── views/           # 10 view modules
```
