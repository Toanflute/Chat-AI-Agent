import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { config } from '../config.js';
import { hashPassword, verifyPassword, signToken, verifyTotp, generateTotpSecret, uuid } from '../lib/crypto.js';
import { authRequired, loadUserFromRequest } from '../lib/auth.js';
import { ok, fail, asyncHandler, clientIp, requireFields } from '../lib/http.js';
import { ROLE_DEFINITIONS, PERMISSIONS } from '../lib/rbac.js';

const router = Router();

/* --------------------------- Chống dò mật khẩu --------------------------- */
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function tooManyAttempts(key) {
  const entry = attempts.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    attempts.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function noteFailure(key) {
  const entry = attempts.get(key) || { count: 0, first: Date.now() };
  entry.count += 1;
  attempts.set(key, entry);
}

function clearFailures(key) {
  attempts.delete(key);
}

const setAuthCookie = (res, token) => {
  res.cookie?.('gopchat_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction && config.publicUrl.startsWith('https'),
    maxAge: config.sessionTtl * 1000,
    path: '/',
  });
};

/* -------------------------------- Đăng nhập ------------------------------- */
router.post('/login', asyncHandler(async (req, res) => {
  const { username, password, mfa_code: mfaCode } = req.body || {};
  if (!username || !password) return fail(res, 400, 'Vui lòng nhập tên đăng nhập và mật khẩu.');

  const ip = clientIp(req);
  const rateKey = `${ip}:${String(username).toLowerCase()}`;
  if (tooManyAttempts(rateKey)) {
    return fail(res, 429, 'Bạn đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.');
  }

  const user = get(
    'SELECT * FROM users WHERE (LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))',
    [username, username],
  );
  if (!user || !verifyPassword(password, user.password_hash)) {
    noteFailure(rateKey);
    audit({ id: user?.id, username }, 'auth.login_failed', 'user', user?.id, ip, { username });
    return fail(res, 401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
  }
  if (user.status !== 'active') return fail(res, 403, 'Tài khoản đã bị khóa. Liên hệ quản trị viên.');

  if (user.mfa_enabled) {
    if (!mfaCode) return res.status(401).json({ ok: false, error: 'Vui lòng nhập mã xác thực 2 lớp (MFA).', mfaRequired: true });
    if (!verifyTotp(user.mfa_secret, mfaCode)) {
      noteFailure(rateKey);
      return res.status(401).json({ ok: false, error: 'Mã xác thực 2 lớp không đúng hoặc đã hết hạn.', mfaRequired: true });
    }
  }

  clearFailures(rateKey);
  const sessionId = uuid();
  const expiresAt = new Date(Date.now() + config.sessionTtl * 1000).toISOString().slice(0, 19).replace('T', ' ');
  run('INSERT INTO sessions (id, user_id, device, ip, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?)', [
    sessionId, user.id, /mobile/i.test(req.headers['user-agent'] || '') ? 'mobile' : 'desktop', ip, req.headers['user-agent'] || '', expiresAt,
  ]);
  run(`UPDATE users SET last_login_at = datetime('now'), failed_attempts = 0 WHERE id = ?`, [user.id]);

  const token = signToken({ sub: user.id, sid: sessionId }, config.jwtSecret, config.sessionTtl);
  setAuthCookie(res, token);
  audit({ id: user.id, username: user.username }, 'auth.login', 'user', user.id, ip, { device: req.headers['user-agent'] });

  req.headers.authorization = `Bearer ${token}`;
  const profile = loadUserFromRequest(req);
  return ok(res, { token, user: profile, expires_at: expiresAt });
}));

/* -------------------------------- Đăng xuất ------------------------------- */
router.post('/logout', asyncHandler(async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const payload = token ? req.user : null;
  if (req.user?.session_id) {
    run(`UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?`, [req.user.session_id]);
    audit(req.user, 'auth.logout', 'session', req.user.session_id, clientIp(req));
  } else if (payload) {
    run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ?`, [payload.id]);
  }
  res.clearCookie?.('gopchat_token', { path: '/' });
  return ok(res, { message: 'Đã đăng xuất.' });
}));

/* ------------------------------ Hồ sơ hiện tại ---------------------------- */
router.get('/me', authRequired, (req, res) => {
  const unread = get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]).n;
  return ok(res, { user: req.user, unread_notifications: unread, server_time: new Date().toISOString() });
});

router.get('/meta', (_req, res) => ok(res, {
  roles: ROLE_DEFINITIONS.map(({ code, name, description, level }) => ({ code, name, description, level })),
  permissions: PERMISSIONS.map(([code, name, group]) => ({ code, name, group })),
  demo_password_hint: 'GopChat@2026',
}));

/* ------------------------------- Đổi mật khẩu ----------------------------- */
router.post('/change-password', authRequired, asyncHandler(async (req, res) => {
  const { current_password: current, new_password: next } = req.body || {};
  const missing = requireFields(req.body || {}, ['current_password', 'new_password']);
  if (missing.length) return fail(res, 400, 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.');
  if (String(next).length < 8) return fail(res, 400, 'Mật khẩu mới phải có ít nhất 8 ký tự.');

  const user = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(current, user.password_hash)) return fail(res, 400, 'Mật khẩu hiện tại không đúng.');

  run(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`, [hashPassword(next), req.user.id]);
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND id <> ?`, [req.user.id, req.user.session_id]);
  audit(req.user, 'auth.password_changed', 'user', req.user.id, clientIp(req));
  return ok(res, { message: 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.' });
}));

/* ---------------------------------- MFA ---------------------------------- */
router.post('/mfa/setup', authRequired, asyncHandler(async (req, res) => {
  const secret = generateTotpSecret();
  run(`UPDATE users SET mfa_secret = ? WHERE id = ?`, [secret, req.user.id]);
  const label = encodeURIComponent(`GopChat:${req.user.username}`);
  return ok(res, {
    secret,
    otpauth_url: `otpauth://totp/${label}?secret=${secret}&issuer=GopChat&digits=6&period=30`,
    message: 'Quét mã QR trong ứng dụng xác thực, sau đó nhập mã 6 số để bật MFA.',
  });
}));

router.post('/mfa/enable', authRequired, asyncHandler(async (req, res) => {
  const { code } = req.body || {};
  const user = get('SELECT mfa_secret FROM users WHERE id = ?', [req.user.id]);
  if (!user?.mfa_secret) return fail(res, 400, 'Chưa tạo mã bí mật MFA. Hãy bấm "Thiết lập MFA" trước.');
  if (!verifyTotp(user.mfa_secret, code)) return fail(res, 400, 'Mã xác thực không đúng.');
  run(`UPDATE users SET mfa_enabled = 1, updated_at = datetime('now') WHERE id = ?`, [req.user.id]);
  audit(req.user, 'auth.mfa_enabled', 'user', req.user.id, clientIp(req));
  return ok(res, { message: 'Đã bật xác thực 2 lớp.' });
}));

router.post('/mfa/disable', authRequired, asyncHandler(async (req, res) => {
  const { password, code } = req.body || {};
  const user = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(password, user.password_hash)) return fail(res, 400, 'Mật khẩu không đúng.');
  if (user.mfa_enabled && !verifyTotp(user.mfa_secret, code)) return fail(res, 400, 'Mã xác thực không đúng.');
  run(`UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, updated_at = datetime('now') WHERE id = ?`, [req.user.id]);
  audit(req.user, 'auth.mfa_disabled', 'user', req.user.id, clientIp(req));
  return ok(res, { message: 'Đã tắt xác thực 2 lớp.' });
}));

/* -------------------------------- Phiên đăng nhập ------------------------- */
router.get('/sessions', authRequired, (req, res) => {
  const rows = all(
    `SELECT id, device, ip, user_agent, created_at, expires_at, revoked_at FROM sessions
     WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
    [req.user.id],
  );
  return ok(res, {
    sessions: rows.map((s) => ({ ...s, current: s.id === req.user.session_id })),
    devices: rows.filter((s) => !s.revoked_at).length,
  });
});

router.delete('/sessions/:id', authRequired, asyncHandler(async (req, res) => {
  const session = get('SELECT * FROM sessions WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!session) return fail(res, 404, 'Không tìm thấy phiên đăng nhập.');
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?`, [session.id]);
  audit(req.user, 'auth.session_revoked', 'session', session.id, clientIp(req));
  return ok(res, { message: 'Đã đăng xuất thiết bị đó.' });
}));

router.post('/sessions/revoke-others', authRequired, asyncHandler(async (req, res) => {
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND id <> ?`, [req.user.id, req.user.session_id]);
  audit(req.user, 'auth.sessions_revoked_all', 'user', req.user.id, clientIp(req));
  return ok(res, { message: 'Đã đăng xuất khỏi tất cả thiết bị khác.' });
}));

export default router;
