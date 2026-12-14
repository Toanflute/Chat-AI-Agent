import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { config, ROOT } from '../config.js';
import { authRequired, requirePermission } from '../lib/auth.js';
import { ok, fail, asyncHandler, clientIp } from '../lib/http.js';
import { onlineCount } from '../lib/events.js';

const router = Router();

/* ------------------------------ Health (public) --------------------------- */
router.get('/health', (req, res) => {
  const dbOk = (() => {
    try { return get('SELECT 1 AS ok')?.ok === 1; } catch { return false; }
  })();
  return res.status(dbOk ? 200 : 503).json({
    ok: dbOk,
    service: 'gopchat',
    version: '1.0.0',
    time: new Date().toISOString(),
    uptime_seconds: Math.round(process.uptime()),
    database: dbOk ? 'up' : 'down',
    realtime_clients: onlineCount(),
  });
});

router.use(authRequired);

/* --------------------------------- Info ---------------------------------- */
router.get('/info', (req, res) => {
  const dbSize = (() => { try { return fs.statSync(config.dbPath).size; } catch { return 0; } })();
  const counts = {
    users: get('SELECT COUNT(*) AS n FROM users').n,
    employees: get('SELECT COUNT(*) AS n FROM employees').n,
    conversations: get('SELECT COUNT(*) AS n FROM conversations').n,
    messages: get('SELECT COUNT(*) AS n FROM messages').n,
    candidates: get('SELECT COUNT(*) AS n FROM candidates').n,
    projects: get('SELECT COUNT(*) AS n FROM projects').n,
    content: get('SELECT COUNT(*) AS n FROM content_items').n,
    audit_logs: get('SELECT COUNT(*) AS n FROM audit_logs').n,
  };
  return ok(res, {
    app: { name: 'GopChat', version: '1.0.0', environment: config.env, timezone: 'Asia/Ho_Chi_Minh', public_url: config.publicUrl },
    runtime: { node: process.version, uptime_seconds: Math.round(process.uptime()), memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024) },
    database: { path: 'data/gopchat.db', size_bytes: dbSize, size_mb: Math.round((dbSize / 1024 / 1024) * 10) / 10 },
    counts,
    realtime_clients: onlineCount(),
    integrations: {
      telegram: !!config.telegram.token,
      meta: !!config.meta.appId,
      zalo: !!config.zalo.appId,
      tiktok: !!config.tiktok.clientKey,
      ai_provider: config.ai.defaultProvider,
    },
  });
});

/* ------------------------------- Settings -------------------------------- */
router.get('/settings', requirePermission('settings.manage'), (req, res) => {
  const rows = all('SELECT * FROM settings ORDER BY key');
  const settings = {};
  for (const row of rows) {
    try { settings[row.key] = JSON.parse(row.value); } catch { settings[row.key] = row.value; }
  }
  return ok(res, { settings });
});

router.patch('/settings', requirePermission('settings.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b || typeof b !== 'object') return fail(res, 400, 'Dữ liệu không hợp lệ.');
  const allowed = ['company_name', 'company_domain', 'timezone', 'locale', 'brand_color', 'working_hours',
    'data_retention_days', 'mfa_required_for_admin', 'session_timeout_minutes', 'backup_schedule'];
  const updated = [];
  for (const [key, value] of Object.entries(b)) {
    if (!allowed.includes(key)) continue;
    run(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`, [key, JSON.stringify(value)]);
    updated.push(key);
  }
  audit(req.user, 'settings.updated', 'settings', null, clientIp(req), { updated });
  return ok(res, { message: 'Đã lưu cài đặt hệ thống.', updated });
}));

/* ----------------------------- Notifications ----------------------------- */
router.get('/notifications', (req, res) => {
  const rows = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user.id]);
  return ok(res, { notifications: rows, unread: rows.filter((n) => !n.read_at).length });
});

router.post('/notifications/:id/read', asyncHandler(async (req, res) => {
  run(`UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
  return ok(res, { message: 'Đã đánh dấu đã đọc.' });
}));

router.post('/notifications/read-all', asyncHandler(async (req, res) => {
  run(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`, [req.user.id]);
  return ok(res, { message: 'Đã đánh dấu tất cả đã đọc.' });
}));

/* ------------------------------- Tìm kiếm -------------------------------- */
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q || q.length < 2) return ok(res, { query: q, results: [] });
  const like = `%${q}%`;

  const results = [
    ...all(
      `SELECT c.id, c.code AS ref, ct.display_name AS title, c.last_message_preview AS subtitle, 'conversation' AS type
       FROM conversations c JOIN contacts ct ON ct.id = c.contact_id
       WHERE (ct.display_name LIKE ? OR ct.phone LIKE ? OR c.code LIKE ?) LIMIT 6`,
      [like, like, like],
    ).map((r) => ({ ...r, link: `/inbox/${r.id}` })),
    ...all(`SELECT id, code AS ref, full_name AS title, phone AS subtitle, 'candidate' AS type FROM candidates
            WHERE full_name LIKE ? OR phone LIKE ? OR code LIKE ? LIMIT 6`, [like, like, like])
      .map((r) => ({ ...r, link: `/candidates?open=${r.id}` })),
    ...all(`SELECT id, code AS ref, name AS title, location AS subtitle, 'project' AS type FROM projects
            WHERE name LIKE ? OR code LIKE ? OR location LIKE ? LIMIT 5`, [like, like, like])
      .map((r) => ({ ...r, link: `/projects?open=${r.id}` })),
    ...all(`SELECT id, code AS ref, title, platform AS subtitle, 'content' AS type FROM content_items
            WHERE title LIKE ? OR body LIKE ? LIMIT 5`, [like, like]),
  ];

  return ok(res, { query: q, results: results.slice(0, 20) });
});

/* -------------------------------- Backup --------------------------------- */
const backupDir = path.join(ROOT, 'backups');

router.get('/backup', requirePermission('settings.manage'), (req, res) => {
  fs.mkdirSync(backupDir, { recursive: true });
  const files = fs.readdirSync(backupDir)
    .filter((f) => f.endsWith('.db') || f.endsWith('.sqlite') || f.endsWith('.gz'))
    .map((f) => {
      const stat = fs.statSync(path.join(backupDir, f));
      return { file: f, size_mb: Math.round((stat.size / 1024 / 1024) * 10) / 10, created_at: stat.mtime.toISOString() };
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return ok(res, {
    directory: 'backups/',
    files,
    schedule: get(`SELECT value FROM settings WHERE key = 'backup_schedule'`)?.value || '"02:00"',
    instructions: [
      'Sao lưu tự động: chạy "npm run backup" hoặc cron 02:00 mỗi ngày.',
      'Bản sao phải để ở ổ đĩa/thiết bị KHÁC với NAS đang chạy.',
      'Diễn tập phục hồi định kỳ: copy file .db vào data/ rồi khởi động lại.',
    ],
  });
});

router.post('/backup', requirePermission('settings.manage'), asyncHandler(async (req, res) => {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const target = path.join(backupDir, `gopchat-${stamp}.db`);
  run('VACUUM INTO ?', [target]);
  audit(req.user, 'system.backup_created', 'backup', target, clientIp(req));
  const stat = fs.statSync(target);
  return ok(res, { message: 'Đã tạo bản sao lưu.', file: path.basename(target), size_mb: Math.round((stat.size / 1024 / 1024) * 10) / 10 }, 201);
}));

router.get('/backup/download', requirePermission('settings.manage'), (req, res) => {
  const file = String(req.query.file || '');
  if (!file || file.includes('/') || file.includes('..')) return res.status(400).json({ ok: false, error: 'Tên file không hợp lệ.' });
  const full = path.join(backupDir, file);
  if (!fs.existsSync(full)) return res.status(404).json({ ok: false, error: 'Không tìm thấy bản sao lưu.' });
  audit(req.user, 'system.backup_downloaded', 'backup', file, clientIp(req));
  return res.download(full, file);
});

/* ------------------------------ Kiểm tra kết nối ------------------------- */
router.get('/diagnostics', requirePermission('settings.manage'), (req, res) => {
  const checks = [
    { name: 'Cơ sở dữ liệu', status: (() => { try { get('SELECT 1'); return 'ok'; } catch { return 'error'; } })(), detail: 'SQLite (WAL)' },
    { name: 'Thư mục dữ liệu', status: fs.existsSync(path.dirname(config.dbPath)) ? 'ok' : 'error', detail: 'data/' },
    { name: 'Thư mục sao lưu', status: fs.existsSync(backupDir) ? 'ok' : 'warning', detail: 'backups/' },
    { name: 'JWT_SECRET', status: config.jwtSecret.includes('change-me') ? 'warning' : 'ok', detail: config.jwtSecret.includes('change-me') ? 'Đang dùng khóa mặc định – hãy đổi trong .env' : 'Đã cấu hình' },
    { name: 'ENCRYPTION_KEY', status: config.encryptionKey.includes('change-me') ? 'warning' : 'ok', detail: config.encryptionKey.includes('change-me') ? 'Đang dùng khóa mặc định – hãy đổi trong .env' : 'Đã cấu hình' },
    { name: 'HTTPS công khai', status: config.publicUrl.startsWith('https://') ? 'ok' : 'warning', detail: config.publicUrl },
    { name: 'Telegram Bot', status: config.telegram.token ? 'ok' : 'warning', detail: config.telegram.token ? 'Đã cấu hình token' : 'Chưa cấu hình (nhập trong màn hình Kênh)' },
    { name: 'Meta App', status: config.meta.appId ? 'ok' : 'warning', detail: config.meta.appId ? 'Đã cấu hình' : 'Chưa cấu hình (không bắt buộc)' },
    { name: 'Dung lượng trống', status: 'ok', detail: `${Math.round(fs.statfsSync ? fs.statfsSync(ROOT).bavail * fs.statfsSync(ROOT).bsize / 1024 / 1024 / 1024 : 0)} GB` },
  ];
  return ok(res, { checks });
});

export default router;
