# Trạng thái dự án GopChat

## Phiên bản hiện tại
**1.0.0** — 14/12/2026

## Đã hoàn thành trong bản này
- Backend Express 4 + SQLite (`node:sqlite`), 9 nhóm route, 30+ bảng.
- Xác thực: scrypt, JWT + bảng sessions thu hồi được, MFA TOTP, rate limit đăng nhập.
- Phân quyền RBAC + phạm vi dữ liệu (`conversationScope`, `candidateScope`), audit log.
- Hộp thư đa kênh: danh sách, chat, phân công, nhãn, ghi chú, trạng thái, tìm kiếm, realtime SSE.
- Adapter kênh: Telegram Bot API (chạy thật), Meta webhook (xác minh chữ ký), Zalo/TikTok (khung + hướng dẫn).
- AI: 4 chế độ, kill switch, ngân sách, 8 agent, nhiệm vụ, nhà cung cấp OpenAI/Anthropic/Ollama/Mock, mã hoá khóa AES-256-GCM.
- Tuyển dụng: khách hàng, dự án, vị trí, quy tắc lương có phiên bản + máy tính bảng lương, ứng viên, lịch sử, consent, chống trùng.
- Nội dung: chiến dịch, kho nội dung, biến thể AI, luồng duyệt, lịch đăng.
- Báo cáo: dashboard KPI, hội thoại, tuyển dụng, chi phí AI, audit, xuất CSV.
- Giao diện: design system 1.200 dòng CSS, sáng/tối, responsive 320px→4K, PWA (manifest + service worker + offline).
- Đóng gói: Dockerfile, docker-compose (kèm backup), Caddyfile, script install/backup/restore, GitHub Actions build iOS IPA (unsigned) + Android APK + web.
- Kiểm thử: 28 test (unit + ACL) — **28/28 pass**.

## Đã kiểm chứng
- Cài mới từ file zip trong thư mục trống → `npm install && npm start` → health 200, đăng nhập 200.
- Playwright: đăng nhập, dashboard, hộp thư, mở chat, AI đề xuất, dùng câu trả lời, gửi tin, tạo dự án, các tab AI, kênh kết nối, mobile 390×844 — không có lỗi console.
- `npm test` → 28/28 pass.

## Chưa làm / giới hạn
- Chưa deploy bản demo công khai: máy chủ triển khai báo hết dung lượng (`DEPLOY_UNAVAILABLE`). Gói zip là bản chạy được đầy đủ.
- Facebook/Zalo/TikTok cần ứng dụng được nền tảng duyệt quyền — không thể tự cấp.
- Chưa có Web Push thật trên iOS (PWA push cần iOS ≥ 16.4 + Apple Developer).
- Chưa có chuyển đổi sang PostgreSQL (SQLite phù hợp ≤ ~100 user đồng thời).

## Lần sau muốn nâng cấp
1. Chuyển `server/db.js` sang `pg` (giữ nguyên interface `all/get/run/tx`).
2. Thêm Web Push (VAPID) + Service Worker `push` event.
3. Xuất Excel nhiều sheet (`exceljs`).
4. Đồng bộ 2 chiều Zalo OA khi có quyền API.
