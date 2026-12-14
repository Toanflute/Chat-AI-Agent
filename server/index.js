import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { config, ROOT } from './config.js';
import { initSchema, get } from './db.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import conversationRoutes from './routes/conversations.js';
import channelRoutes, { webhookRouter } from './routes/channels.js';
import recruitmentRoutes from './routes/recruitment.js';
import contentRoutes from './routes/content.js';
import aiRoutes from './routes/ai.js';
import reportRoutes from './routes/reports.js';
import systemRoutes from './routes/system.js';
import { subscribe } from './lib/events.js';
import { loadUserFromRequest } from './lib/auth.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

/* --------------------------- Tiêu đề bảo mật ---------------------------- */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProduction && config.publicUrl.startsWith('https://')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

/* ----------------------------- Kiểm tra khởi động ----------------------- */
initSchema();
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'backups'), { recursive: true });
const userCount = get('SELECT COUNT(*) AS n FROM users').n;
if (userCount === 0) {
  console.log('· Cơ sở dữ liệu trống, đang tạo dữ liệu mẫu...');
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'server/seed.js')], { stdio: 'inherit' });
  } catch (err) {
    console.error('! Không tạo được dữ liệu mẫu:', err.message);
  }
}

/* -------------------------------- API ----------------------------------- */
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/channels', channelRoutes);
app.use('/api/webhooks', webhookRouter);
app.use('/api/recruitment', recruitmentRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/system', systemRoutes);

/* --------------------------- Realtime (SSE) ------------------------------ */
app.get('/api/events', (req, res) => {
  const user = loadUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Chưa đăng nhập.' });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ user_id: user.id, time: new Date().toISOString() })}\n\n`);
  const unsubscribe = subscribe(user.id, res);
  req.on('close', () => {
    unsubscribe();
    res.end();
  });
});

/* ------------------------------- Tệp tĩnh -------------------------------- */
const publicDir = path.join(ROOT, 'public');
app.use(express.static(publicDir, {
  index: false,
  maxAge: config.isProduction ? '1h' : 0,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('sw.js') || filePath.endsWith('index.html') || filePath.endsWith('manifest.webmanifest')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    if (filePath.endsWith('sw.js')) res.setHeader('Service-Worker-Allowed', '/');
  },
}));

/* --------------------------- SPA fallback ------------------------------- */
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const indexFile = path.join(publicDir, 'index.html');
  if (!fs.existsSync(indexFile)) return res.status(500).send('Thiếu public/index.html');
  return res.sendFile(indexFile);
});

/* ------------------------------ Xử lý lỗi ------------------------------- */
app.use((req, res) => res.status(404).json({ ok: false, error: 'Không tìm thấy đường dẫn.' }));
app.use((err, req, res, _next) => {
  console.error('[API ERROR]', err?.message);
  if (err?.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Dữ liệu gửi lên quá lớn.' });
  if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ ok: false, error: 'Dữ liệu đã tồn tại.' });
  return res.status(500).json({ ok: false, error: 'Có lỗi xảy ra phía máy chủ. Vui lòng thử lại.' });
});

const server = app.listen(config.port, config.host, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════╗');
  console.log('  ║              GopChat  v1.0.0                     ║');
  console.log('  ╚══════════════════════════════════════════════════╝');
  console.log(`  ▸ Máy chủ:   http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`);
  console.log(`  ▸ Công khai: ${config.publicUrl}`);
  console.log(`  ▸ Dữ liệu:   ${config.dbPath}`);
  console.log(`  ▸ Môi trường: ${config.env}`);
  console.log('');
  console.log('  Đăng nhập demo: owner@gopchat.vn / GopChat@2026');
  console.log('');
});

const shutdown = (signal) => {
  console.log(`\n· Nhận ${signal}, đang dừng máy chủ...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
