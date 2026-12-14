# GopChat 1.0

**Nền tảng điều hành tuyển dụng & hộp thư đa kênh — tự host trên PC/NAS 24/7.**

Giao diện tiếng Việt, chạy được trên điện thoại (PWA/app), máy tính (macOS/Windows) và máy chủ nội bộ. Dữ liệu ứng viên nằm trên máy của bạn, không gửi lên cloud.

> Ứng dụng chạy ngay sau **2 lệnh**. Không cần Docker, không cần database server, không cần cấu hình phức tạp.

---

## 1. Chạy thử trong 2 phút

### Yêu cầu
- **Node.js >= 22.5** (tải tại [nodejs.org](https://nodejs.org) — chọn bản LTS mới nhất)
- Windows 10/11, macOS 13+, Ubuntu/Debian, hoặc NAS chạy được Docker

### Cách A — Windows (dễ nhất)

1. Giải nén thư mục `gopchat/` (ví dụ `D:\GopChat`).
2. Nhấp đúp **`start-windows.bat`**.
3. Trình duyệt tự mở `http://localhost:8080`.

### Cách B — macOS / Linux

```bash
cd gopchat
chmod +x start.sh
./start.sh
```

### Cách C — Dòng lệnh (mọi hệ điều hành)

```bash
cd gopchat
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm start
```

Mở **http://localhost:8080**

### Tài khoản demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Chủ hệ thống | `owner@gopchat.vn` | `GopChat@2026` |
| Quản trị viên | `admin@gopchat.vn` | `GopChat@2026` |
| Quản lý | `manager@gopchat.vn` | `GopChat@2026` |
| Tư vấn viên | `thuylinh@gopchat.vn` | `GopChat@2026` |
| Nội dung | `maianh@gopchat.vn` | `GopChat@2026` |
| Cộng tác viên | `ctvlan@gopchat.vn` | `GopChat@2026` |

> 🔴 **Đổi mật khẩu ngay** (Cài đặt → Tài khoản) trước khi đưa lên mạng.

---

## 2. Tính năng

### Hộp thư hợp nhất (Omnichannel Inbox)
- Facebook Messenger, Zalo OA, Telegram Bot, TikTok Business trong **một màn hình**.
- Phân công hội thoại, chuyển giao có ghi lịch sử, gắn nhãn, ghi chú nội bộ, mức ưu tiên.
- 7 trạng thái: Mới → Đang tư vấn → Chờ phản hồi → Đã hẹn → Đã nhận việc → Đóng → Spam.
- **Phân quyền theo hội thoại**: nhân viên chỉ thấy hội thoại được phân công; quản lý thấy trong phạm vi nhóm; truy cập đặc quyền đều ghi audit log.
- Chống trùng tin nhắn bằng `idempotency_key`, realtime qua SSE.

### AI 3 chế độ + Kill switch
| Chế độ | Hành vi |
|---|---|
| **Tắt AI** | Nhân viên tự trả lời |
| **AI đề xuất** (mặc định) | AI soạn nháp trong khung soạn tin, **không tự gửi** |
| **AI tự động có giới hạn** | Tự gửi trong kịch bản đã duyệt, có ngưỡng tin cậy + giờ hoạt động |
| **AI phân loại** | Chỉ gắn nhãn/tóm tắt/trích xuất, không gửi |

- **Kill switch** dừng toàn bộ AI bằng 1 nút.
- **Ngân sách ngày/tháng**, tự chặn khi vượt hạn mức.
- **AI Master + 8 Agent chuyên môn** (Inbox Triage, Recruitment Consultant, Content Writer, Content QA, Candidate Extractor, Analytics, Security Monitor…).
- Nhà cung cấp mở: **OpenAI, Anthropic, Ollama** (nội bộ) hoặc **Mock** (chạy thử không cần internet).
- Khóa API mã hoá **AES-256-GCM**, giao diện chỉ hiện 4 ký tự cuối.
- **Khóa công ty + khóa cá nhân** tách riêng, không ảnh hưởng nhau.

### Tuyển dụng
- Khách hàng/nhà máy → Dự án → Vị trí → Ứng viên.
- Chỉ tiêu: đăng ký / xác nhận / nhận việc / đang làm, thanh tiến độ.
- **Quy tắc lương có phiên bản** (`v1.0`, `v2.0`…), ngày hiệu lực, người duyệt, **bảng giải thích từng thành phần** — không hard-code công thức.
- Hồ sơ ứng viên: lịch sử tư vấn, đồng ý xử lý dữ liệu, chống trùng số điện thoại, ẩn dữ liệu nhạy cảm theo quyền.
- Cộng tác viên chỉ thấy ứng viên do mình giới thiệu.

### Nội dung & Marketing
- Kho nội dung, biến thể theo nền tảng (**AI viết lại** cho FB/Zalo/TikTok/Telegram).
- Luồng duyệt: Nháp → Chờ duyệt → Đã duyệt → Đã lên lịch → Đã đăng.
- Chiến dịch, lịch đăng, lịch sử xuất bản.

### Báo cáo & Nhật ký
- KPI hội thoại theo kênh/nhân viên/dự án/ngày, thời gian phản hồi đầu tiên, tỷ lệ chuyển đổi.
- Phễu tuyển dụng, tỷ lệ lấp đầy chỉ tiêu, nguồn ứng viên.
- Chi phí AI theo ngày/nhân viên/nhà cung cấp.
- **Audit log** đầy đủ (ai làm gì, IP nào), xuất CSV.

### Khác
- **PWA**: cài lên màn hình chính iOS/Android, chạy offline shell.
- **Sáng/Tối**, cỡ chữ, giảm chuyển động, responsive từ 320px tới 4K.
- **MFA (TOTP)** cho tài khoản quản trị, quản lý phiên đăng nhập, thu hồi từng thiết bị.
- **Sao lưu/phục hồi** có script, lịch cron hằng ngày.

---

## 3. Cấu hình `.env`

Sau khi chạy lần đầu, mở file `.env` và sửa:

```env
PORT=8080                                    # Cổng chạy
DB_PATH=./data/gopchat.db                    # Nơi lưu dữ liệu (ổ cứng bền vững)
JWT_SECRET=<chuỗi-ngẫu-nhiên-48-ký-tự>      # BẮT BUỘC đổi
ENCRYPTION_KEY=<chuỗi-ngẫu-nhiên-32-ký-tự>  # BẮT BUỘC đổi
PUBLIC_URL=https://gopchat.ap.vn             # Địa chỉ truy cập thật (dùng cho webhook)
```

Tạo khóa ngẫu nhiên:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

> Đổi `ENCRYPTION_KEY` sau khi đã lưu khóa AI ⇒ phải **nhập lại khóa AI** trong giao diện (dữ liệu cũ không giải mã được nữa).

---

## 4. Chạy 24/7 trên PC / NAS

### 4.1. Windows (tự khởi động cùng máy)

1. Mở **Task Scheduler** → *Create Task*.
2. Trigger: **At startup**.
3. Action: *Start a program* → `C:\Program Files\nodejs\node.exe`
   Arguments: `D:\GopChat\server\index.js`
   Start in: `D:\GopChat`
4. Tab **Settings**: bỏ tick *Stop the task if it runs longer than…*.
5. Cấp quyền *Run whether user is logged on or not*.

### 4.2. Linux / NAS (systemd)

```bash
sudo bash scripts/install.sh
```

Script tự động: tạo `.env` + khóa ngẫu nhiên → cài dependency → tạo dữ liệu mẫu → tạo service systemd → bật tự khởi động → đặt cron sao lưu 02:00.

Kiểm tra:

```bash
systemctl status gopchat
journalctl -u gopchat -f
```

### 4.3. Docker Compose (khuyến nghị cho NAS Synology/QNAP/unRAID)

```bash
cp .env.example .env
nano .env                  # sửa khóa + PUBLIC_URL
docker compose up -d
docker compose logs -f app
```

- Dữ liệu: `./data/gopchat.db`
- Sao lưu: `./backups/` (tự động mỗi 24h, giữ 30 ngày)
- Bật HTTPS: bỏ comment service `caddy` trong `docker-compose.yml`, trỏ DNS `gopchat.ap.vn` về IP máy.

---

## 5. Đưa lên tên miền `gopchat.ap.vn`

### 5.1. Điều kiện mạng

| Tình huống | Cách làm |
|---|---|
| **Có IP công khai** | Mở port 80/443 trên router → trỏ A record về IP |
| **ISP dùng CGNAT** | Dùng **Cloudflare Tunnel** hoặc **Tailscale Funnel** (miễn phí, không cần mở port) |
| **Chỉ dùng nội bộ** | Truy cập `http://192.168.x.x:8080` trong LAN |

### 5.2. Cloudflare Tunnel (khuyên dùng khi bị CGNAT)

```bash
# Trên máy chủ GopChat
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o cloudflared
chmod +x cloudflared
./cloudflared tunnel login
./cloudflared tunnel create gopchat
./cloudflared tunnel route dns gopchat gopchat.ap.vn
./cloudflared tunnel run --url http://localhost:8080 gopchat
```

### 5.3. Nginx (nếu tự quản lý HTTPS)

```nginx
server {
    listen 443 ssl http2;
    server_name gopchat.ap.vn;

    ssl_certificate     /etc/letsencrypt/live/gopchat.ap.vn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/gopchat.ap.vn/privkey.pem;

    client_max_body_size 15m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Bắt buộc cho realtime (SSE)
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }
}
```

> ⚠️ **Không** mở trực tiếp cổng database/SSH ra Internet. Chỉ publish 80/443.

### 5.4. Checklist trước khi mở cho nhân viên dùng

- [ ] Đã đổi `JWT_SECRET` và `ENCRYPTION_KEY`
- [ ] Đã đổi mật khẩu tất cả tài khoản demo (hoặc xóa bớt)
- [ ] `PUBLIC_URL` đúng `https://…`
- [ ] HTTPS hoạt động (biểu tượng ổ khoá)
- [ ] Bật MFA cho tài khoản owner/admin
- [ ] Đã chạy thử `npm run backup` và biết cách phục hồi
- [ ] UPS / tự khởi động lại sau mất điện (nếu dùng NAS)

---

## 6. Kết nối kênh

Vào **Cài đặt → Kênh kết nối**.

### 6.1. Telegram (chạy được ngay)

1. Mở Telegram → chat **@BotFather** → `/newbot` → đặt tên.
2. Sao chép **token** (`123456789:AAH...`).
3. Trong GopChat: *Kênh kết nối → Telegram → Kết nối bot Telegram* → dán token.
4. Nhắn thử cho bot → tin nhắn xuất hiện trong Hộp thư.

> Webhook được đặt tự động nếu `PUBLIC_URL` là `https://`. Nếu chưa có HTTPS, dùng nút *Kiểm tra* và nhập tay URL webhook.

### 6.2. Facebook Page / Messenger

1. [developers.facebook.com](https://developers.facebook.com) → *Create App* → loại **Business**.
2. Thêm sản phẩm **Messenger**.
3. Điền `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN` vào `.env`.
4. Redirect URI: `https://gopchat.ap.vn/api/channels/oauth/meta/callback`
5. Webhook URL: `https://gopchat.ap.vn/api/webhooks/meta`
6. Xin quyền `pages_messaging`, `pages_manage_metadata` → **App Review + Business Verification** (thường 3–10 ngày làm việc).

### 6.3. Zalo OA

1. Tạo OA tại [oa.zalo.me](https://oa.zalo.me), xác thực doanh nghiệp.
2. [developers.zalo.me](https://developers.zalo.me) → tạo ứng dụng → điền `ZALO_APP_ID`, `ZALO_APP_SECRET`, `ZALO_OA_ID`.
3. Cấp quyền gửi tin tư vấn (tuỳ gói dịch vụ Zalo).
4. Webhook: `https://gopchat.ap.vn/api/webhooks/zalo`

### 6.4. TikTok

1. [developers.tiktok.com](https://developers.tiktok.com) → tạo ứng dụng **Business**.
2. Điền `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`.
3. ⚠️ Quyền **messaging** của TikTok rất hạn chế theo khu vực — chủ yếu dùng để **đăng nội dung**.

> 🔒 GopChat **chỉ dùng API/OAuth chính thức**. Không đọc cookie trình duyệt, không yêu cầu mật khẩu mạng xã hội, không vượt MFA/CAPTCHA.

---

## 7. Cấu hình AI

**AI Command Center → Nhà cung cấp & Khóa**

| Nhà cung cấp | Ghi chú |
|---|---|
| **Mock** (mặc định) | Sinh câu trả lời mẫu, không gọi internet — dùng để chạy thử |
| **OpenAI** | Nhập `sk-...`, chọn model `gpt-4o-mini` |
| **Anthropic** | Nhập `sk-ant-...`, model `claude-sonnet-4-5` |
| **Ollama** | Chạy local: `ollama serve`, base URL `http://127.0.0.1:11434/v1` |

Sau khi nhập khóa: bấm **Kiểm tra kết nối** → chọn model → đặt **ngưỡng tin cậy** (mặc định 0.7) → lưu.

Ở hội thoại, bấm **✨ AI đề xuất** để AI soạn câu trả lời dựa trên FAQ dự án + lịch sử chat. Câu trả lời **không tự gửi** — nhân viên kiểm tra rồi bấm *Dùng câu này* → *Gửi*.

---

## 8. Cài app lên điện thoại (PWA)

### iPhone / iPad
1. Mở **Safari** → truy cập `https://gopchat.ap.vn`
2. Bấm nút **Chia sẻ** (ô vuông có mũi tên) → **Thêm vào MH chính**
3. Mở app từ màn hình chính

### Android
1. Mở **Chrome** → truy cập địa chỉ
2. Menu **⋮** → **Cài đặt ứng dụng** / **Thêm vào MH chính**

---

## 9. Đóng gói App iOS / Android (Capacitor)

Xem chi tiết: [`mobile/README.md`](mobile/README.md)

```bash
npm install
npx cap add ios && npx cap sync ios        # cần macOS + Xcode
npx cap add android && npx cap sync android
```

**Không có Mac?** Đẩy lên GitHub → tab **Actions** → workflow **Build GopChat** → tải về:
- `gopchat-ios-ipa` — file `.ipa` (unsigned, cài bằng AltStore/Sideloadly)
- `gopchat-android-apk` — file `.apk` cài trực tiếp
- `gopchat-web` — bản web tĩnh

> Lần đầu mở app trên điện thoại, bấm **“Cấu hình máy chủ”** ở màn hình đăng nhập và nhập `https://gopchat.ap.vn`.

---

## 10. Sao lưu & phục hồi

### Sao lưu thủ công

```bash
npm run backup
# → backups/gopchat-20261214-020000.db
```

### Tự động (cron 02:00)

```bash
crontab -e
# thêm dòng:
0 2 * * * cd /duong/dan/gopchat && bash scripts/backup.sh >> logs/backup.log 2>&1
```

### Đồng bộ sang ổ khác (khuyên dùng)

```bash
RSYNC_TARGET=user@nas:/volume1/backup/gopchat bash scripts/backup.sh
```

### Phục hồi

```bash
# 1. Dừng ứng dụng (systemctl stop gopchat / Ctrl+C)
bash scripts/restore.sh backups/gopchat-20261214-020000.db
# Gõ YES để xác nhận
npm start
```

Script tự động giữ bản hiện tại trước khi ghi đè.

> ⚠️ **Không** để bản sao lưu duy nhất trên cùng ổ/NAS đang chạy. Dùng thêm ổ ngoài hoặc cloud.

---

## 11. Cấu trúc thư mục

```
gopchat/
├── server/                  # Backend Node.js + Express
│   ├── index.js             # Khởi động, mount route, serve SPA
│   ├── config.js            # Đọc .env
│   ├── db.js                # SQLite schema + helper
│   ├── seed.js              # Dữ liệu mẫu
│   ├── lib/                 # crypto, auth, rbac, http, events
│   ├── routes/              # auth, users, conversations, channels,
│   │                        # recruitment, content, ai, reports, system
│   └── services/            # ai.js (provider adapter), telegram.js
├── public/                  # Frontend SPA (vanilla ES modules)
│   ├── index.html
│   ├── manifest.webmanifest # PWA
│   ├── sw.js                # Service worker
│   ├── css/app.css          # Design system
│   └── js/                  # api, ui, icons, app, views/*
├── tests/                   # node:test (unit + ACL)
├── scripts/                 # install, backup, restore
├── mobile/README.md         # Hướng dẫn đóng gói iOS/Android
├── docs/IMPLEMENTATION.md   # Kiến trúc, API, mô hình dữ liệu chi tiết
├── .github/workflows/       # CI build iOS/Android/Web
├── Dockerfile
├── docker-compose.yml
├── Caddyfile
├── .env.example
└── start.sh / start-windows.bat
```

---

## 12. Kiểm thử

```bash
npm test
```

28 test bao gồm:
- Mã hoá mật khẩu (scrypt), JWT, AES-256-GCM, TOTP
- Công thức lương (chặn mã độc, biến chưa khai báo)
- Phân quyền dữ liệu: nhân viên A không xem được hội thoại B, quản lý giới hạn theo nhóm, owner xem tất cả
- Chống trùng tin nhắn (`idempotency_key` UNIQUE)
- Phạm vi dữ liệu CTV

---

## 13. Bảo mật — đã làm gì

| Hạng mục | Cách xử lý |
|---|---|
| Mật khẩu | scrypt (N=16384) + salt ngẫu nhiên 16 byte |
| Phiên đăng nhập | JWT HS256 + bảng `sessions` thu hồi được, httpOnly cookie |
| Chống dò mật khẩu | Rate limit 8 lần/15 phút theo IP + username |
| MFA | TOTP RFC 6238 (Google Authenticator/Authy) |
| Khóa API | AES-256-GCM, chỉ trả 4 ký tự cuối |
| Phân quyền | RBAC + phạm vi dữ liệu, **kiểm tra ở backend mọi endpoint** |
| Truy cập đặc quyền | Ghi `audit_logs` mỗi lần admin xem hội thoại không được phân công |
| Header | HSTS, nosniff, X-Frame-Options, Referrer-Policy |
| Dữ liệu | SQLite WAL, backup có script, không commit `.env`/`data/` |

> Hồ sơ nghiệm thu 12 tiêu chí: xem [`docs/IMPLEMENTATION.md`](docs/IMPLEMENTATION.md#14-đối-chiếu-tiêu-chí-nghiệm-thu).

---

## 14. Xử lý sự cố

| Hiện tượng | Nguyên nhân & cách xử lý |
|---|---|
| `node: not found` | Chưa cài Node.js. Tải bản LTS tại nodejs.org |
| `SQLite is an experimental feature` | Cảnh báo bình thường của Node 22, không ảnh hưởng |
| Trang trắng | Mở DevTools (F12) → Console. Thường do chưa `npm install` |
| Đăng nhập mãi không vào | Xoá localStorage (`gopchat_token`) hoặc chạy `npm run reset` (⚠️ xoá dữ liệu) |
| Không nhận tin Telegram | Kiểm tra `PUBLIC_URL` là `https://`, bấm *Kiểm tra* trong Kênh kết nối |
| Cổng 8080 bận | Sửa `PORT=8081` trong `.env` |
| Quên mật khẩu owner | `node -e "const {DatabaseSync}=require('node:sqlite');..."` hoặc dùng tài khoản admin khác đặt lại |
| Ứng dụng chạy chậm | Kiểm tra RAM/CPU NAS; SQLite phù hợp tới ~50–100 user đồng thời |

### Đặt lại toàn bộ dữ liệu (⚠️ xoá sạch)

```bash
npm run reset
```

---

## 15. Giới hạn đã biết

- **Facebook/Zalo/TikTok** cần ứng dụng được nền tảng xét duyệt quyền. GopChat không thể tự cấp quyền — chỉ hướng dẫn và kết nối khi bạn đã có.
- **TikTok messaging** gần như không mở cho bên thứ ba; chủ yếu dùng đăng nội dung.
- **SQLite** phù hợp tới ~50–100 người dùng đồng thời. Trên mức đó nên chuyển PostgreSQL (kiến trúc đã tách lớp, xem `docs/IMPLEMENTATION.md`).
- **Push notification** trên iOS cần Apple Developer Program (PWA push giới hạn trên iOS < 16.4).
- **Video call / voice call** chưa có (ngoài phạm vi bản 1.0).

---

## 16. Lộ trình

- [x] Giai đoạn 1 – Nền móng: đăng nhập, nhân viên, vai trò, audit log
- [x] Giai đoạn 2 – Hộp thư đa kênh, phân quyền theo hội thoại, AI 3 chế độ
- [x] Giai đoạn 3 – Dự án, ứng viên, quy tắc lương có phiên bản, báo cáo
- [x] Giai đoạn 4 – AI Master, Agent, task queue, ngân sách, kill switch
- [x] Giai đoạn 5 – Kho nội dung, duyệt bài, lịch đăng
- [x] Giai đoạn 6 – PWA, đóng gói iOS/Android, CI
- [ ] Giai đoạn 7 – Chuyển sang PostgreSQL, Web Push, xuất Excel nhiều sheet

---

**GopChat 1.0** · Node.js 22 · SQLite · Không telemetry · Không gọi mạng ngoài trừ khi bạn cấu hình

> Giấy phép: MIT (xem `LICENSE`).
