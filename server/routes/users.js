import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { hashPassword, randomToken } from '../lib/crypto.js';
import { authRequired, requirePermission, isOwner } from '../lib/auth.js';
import { ok, fail, asyncHandler, parsePaging, clientIp, requireFields, isEmail } from '../lib/http.js';
import { ROLE_DEFINITIONS } from '../lib/rbac.js';

const router = Router();
router.use(authRequired);

const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#22c55e'];

function userRows(where = '1=1', params = [], { limit = 100, offset = 0 } = {}) {
  return all(
    `SELECT u.id, u.email, u.username, u.status, u.mfa_enabled, u.last_login_at, u.created_at,
            e.id AS employee_id, e.employee_code, e.full_name, e.department, e.job_title, e.phone,
            e.manager_id, e.avatar_color,
            (SELECT GROUP_CONCAT(r.code, ',') FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS role_codes,
            (SELECT GROUP_CONCAT(r.name, ', ') FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS role_names,
            (SELECT COUNT(*) FROM conversations c WHERE c.assigned_employee_id = e.id) AS open_conversations
     FROM users u LEFT JOIN employees e ON e.user_id = u.id
     WHERE ${where}
     ORDER BY u.id ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  ).map((r) => ({ ...r, roles: (r.role_codes || '').split(',').filter(Boolean), mfa_enabled: !!r.mfa_enabled }));
}

/* ------------------------------- Danh sách -------------------------------- */
router.get('/', requirePermission('employee.view'), (req, res) => {
  const { limit, offset, page } = parsePaging(req, 50, 200);
  const search = String(req.query.search || '').trim();
  const role = String(req.query.role || '').trim();
  const status = String(req.query.status || '').trim();

  const where = ['1=1'];
  const params = [];
  if (search) {
    where.push('(e.full_name LIKE ? OR u.email LIKE ? OR u.username LIKE ? OR e.employee_code LIKE ? OR e.phone LIKE ?)');
    params.push(...Array(5).fill(`%${search}%`));
  }
  if (status) { where.push('u.status = ?'); params.push(status); }
  if (role) {
    where.push('EXISTS (SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id WHERE ur2.user_id = u.id AND r2.code = ?)');
    params.push(role);
  }

  const users = userRows(where.join(' AND '), params, { limit, offset });
  const total = get(`SELECT COUNT(*) AS n FROM users u LEFT JOIN employees e ON e.user_id = u.id WHERE ${where.join(' AND ')}`, params).n;
  return ok(res, { users, total, page, pages: Math.ceil(total / limit) });
});

router.get('/summary', requirePermission('employee.view'), (_req, res) => {
  const byDepartment = all(`SELECT COALESCE(department, 'Chưa phân bộ') AS department, COUNT(*) AS total FROM employees WHERE status = 'active' GROUP BY department ORDER BY total DESC`);
  const byRole = all(`SELECT r.code, r.name, COUNT(ur.user_id) AS total FROM roles r LEFT JOIN user_roles ur ON ur.role_id = r.id GROUP BY r.id ORDER BY r.level DESC`);
  const totals = {
    employees: get(`SELECT COUNT(*) AS n FROM employees WHERE status = 'active'`).n,
    active_users: get(`SELECT COUNT(*) AS n FROM users WHERE status = 'active'`).n,
    mfa_enabled: get(`SELECT COUNT(*) AS n FROM users WHERE mfa_enabled = 1`).n,
    locked: get(`SELECT COUNT(*) AS n FROM users WHERE status <> 'active'`).n,
  };
  return ok(res, { totals, by_department: byDepartment, by_role: byRole });
});

router.get('/roles', (req, res) => {
  const roles = all(`SELECT r.*, (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) AS user_count FROM roles r ORDER BY r.level DESC`);
  return ok(res, {
    roles: roles.map((r) => ({
      ...r,
      permissions: all(`SELECT p.code, p.name, p.group_name FROM permissions p JOIN role_permissions rp ON rp.permission_id = p.id WHERE rp.role_id = ?`, [r.id]),
    })),
    catalog: ROLE_DEFINITIONS,
  });
});

/* --------------------------------- Tạo mới -------------------------------- */
router.post('/', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const missing = requireFields(body, ['full_name', 'username', 'email', 'role']);
  if (missing.length) return fail(res, 400, `Thiếu thông tin: ${missing.join(', ')}`);
  if (!isEmail(body.email)) return fail(res, 400, 'Email không hợp lệ.');
  if (String(body.password || '').length < 8) return fail(res, 400, 'Mật khẩu phải có ít nhất 8 ký tự.');
  if (get('SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)', [body.email, body.username])) {
    return fail(res, 409, 'Email hoặc tên đăng nhập đã tồn tại.');
  }
  if (body.role === 'owner' && !isOwner(req.user)) return fail(res, 403, 'Chỉ chủ hệ thống mới tạo được tài khoản chủ hệ thống.');

  const role = get('SELECT * FROM roles WHERE code = ?', [body.role]);
  if (!role) return fail(res, 400, 'Vai trò không hợp lệ.');

  const result = run(
    `INSERT INTO users (email, username, password_hash, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, datetime('now'), datetime('now'))`,
    [body.email, body.username, hashPassword(body.password), req.user.id],
  );
  const userId = result.lastInsertRowid;
  const emp = run(
    `INSERT INTO employees (employee_code, user_id, full_name, department, job_title, manager_id, phone, email, status, avatar_color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, datetime('now'), datetime('now'))`,
    [
      body.employee_code || `NV${String(userId).padStart(3, '0')}`, userId, body.full_name,
      body.department || null, body.job_title || null, body.manager_id || null, body.phone || null, body.email,
      AVATAR_COLORS[userId % AVATAR_COLORS.length],
    ],
  );
  run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, role.id]);
  audit(req.user, 'user.created', 'user', userId, clientIp(req), { role: body.role, email: body.email });
  return ok(res, { message: 'Đã tạo tài khoản nhân viên.', user: userRows('u.id = ?', [userId])[0], employee_id: emp.lastInsertRowid }, 201);
}));

/* -------------------------------- Cập nhật -------------------------------- */
router.patch('/:id', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return fail(res, 404, 'Không tìm thấy tài khoản.');
  if (req.user.roles.includes('admin') && !isOwner(req.user) && user.id === req.user.id && req.body.role) {
    return fail(res, 403, 'Bạn không thể tự đổi vai trò của mình.');
  }

  const b = req.body || {};
  if (b.email && b.email !== user.email) {
    if (!isEmail(b.email)) return fail(res, 400, 'Email không hợp lệ.');
    if (get('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ?', [b.email, user.id])) return fail(res, 409, 'Email đã được sử dụng.');
  }
  if (b.status && !['active', 'locked', 'disabled'].includes(b.status)) return fail(res, 400, 'Trạng thái không hợp lệ.');

  run(
    `UPDATE users SET email = COALESCE(?, email), status = COALESCE(?, status), updated_at = datetime('now'), updated_by = ? WHERE id = ?`,
    [b.email || null, b.status || null, req.user.id, user.id],
  );

  const emp = get('SELECT * FROM employees WHERE user_id = ?', [user.id]);
  if (emp) {
    run(
      `UPDATE employees SET full_name = COALESCE(?, full_name), department = COALESCE(?, department), job_title = COALESCE(?, job_title),
        phone = COALESCE(?, phone), manager_id = ?, employee_code = COALESCE(?, employee_code), status = ?, updated_at = datetime('now')
       WHERE id = ?`,
      [b.full_name || null, b.department || null, b.job_title || null, b.phone || null, b.manager_id ?? emp.manager_id,
        b.employee_code || null, b.status === 'active' ? 'active' : (b.status ? 'inactive' : emp.status), emp.id],
    );
  }

  if (b.role) {
    const role = get('SELECT * FROM roles WHERE code = ?', [b.role]);
    if (!role) return fail(res, 400, 'Vai trò không hợp lệ.');
    if (role.code === 'owner' && !isOwner(req.user)) return fail(res, 403, 'Chỉ chủ hệ thống mới cấp được vai trò chủ hệ thống.');
    run('DELETE FROM user_roles WHERE user_id = ?', [user.id]);
    run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [user.id, role.id]);
  }

  audit(req.user, 'user.updated', 'user', user.id, clientIp(req), { fields: Object.keys(b) });
  return ok(res, { message: 'Đã cập nhật tài khoản.', user: userRows('u.id = ?', [user.id])[0] });
}));

router.post('/:id/lock', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return fail(res, 404, 'Không tìm thấy tài khoản.');
  if (user.id === req.user.id) return fail(res, 400, 'Bạn không thể tự khóa tài khoản của mình.');
  run(`UPDATE users SET status = 'locked', updated_at = datetime('now') WHERE id = ?`, [user.id]);
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`, [user.id]);
  audit(req.user, 'user.locked', 'user', user.id, clientIp(req));
  return ok(res, { message: 'Đã khóa tài khoản và thu hồi phiên đăng nhập.' });
}));

router.post('/:id/unlock', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return fail(res, 404, 'Không tìm thấy tài khoản.');
  run(`UPDATE users SET status = 'active', failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?`, [user.id]);
  audit(req.user, 'user.unlocked', 'user', user.id, clientIp(req));
  return ok(res, { message: 'Đã mở khóa tài khoản.' });
}));

router.post('/:id/reset-password', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return fail(res, 404, 'Không tìm thấy tài khoản.');
  const newPassword = req.body?.password || `GopChat@${randomToken(4)}`;
  run(`UPDATE users SET password_hash = ?, failed_attempts = 0, updated_at = datetime('now') WHERE id = ?`, [hashPassword(newPassword), user.id]);
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`, [user.id]);
  audit(req.user, 'user.password_reset', 'user', user.id, clientIp(req));
  return ok(res, {
    message: 'Đã đặt lại mật khẩu. Hãy gửi mật khẩu mới cho nhân viên qua kênh bảo mật.',
    temporary_password: newPassword,
  });
}));

router.get('/:id/activity', requirePermission('employee.view'), (req, res) => {
  const logs = all(
    `SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY id DESC LIMIT 50`,
    [req.params.id],
  );
  return ok(res, { activity: logs });
});

/* ---------------------------------- Teams --------------------------------- */
router.get('/teams/list', (req, res) => {
  const teams = all(
    `SELECT t.*, e.full_name AS manager_name,
            (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
            (SELECT COUNT(*) FROM conversations c WHERE c.team_id = t.id) AS conversation_count
     FROM teams t LEFT JOIN employees e ON e.id = t.manager_id ORDER BY t.id`,
  );
  return ok(res, { teams });
});

router.post('/teams/create', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const { name, description, manager_id: managerId } = req.body || {};
  if (!name) return fail(res, 400, 'Vui lòng nhập tên nhóm.');
  const r = run('INSERT INTO teams (name, description, manager_id) VALUES (?, ?, ?)', [name, description || null, managerId || null]);
  audit(req.user, 'team.created', 'team', r.lastInsertRowid, clientIp(req), { name });
  return ok(res, { message: 'Đã tạo nhóm.', id: r.lastInsertRowid }, 201);
}));

router.post('/teams/:id/members', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const { employee_id: employeeId, action = 'add' } = req.body || {};
  const team = get('SELECT * FROM teams WHERE id = ?', [req.params.id]);
  if (!team) return fail(res, 404, 'Không tìm thấy nhóm.');
  if (!employeeId) return fail(res, 400, 'Thiếu nhân viên.');
  if (action === 'remove') {
    run('DELETE FROM team_members WHERE team_id = ? AND employee_id = ?', [team.id, employeeId]);
  } else {
    run('INSERT OR IGNORE INTO team_members (team_id, employee_id) VALUES (?, ?)', [team.id, employeeId]);
  }
  audit(req.user, `team.member_${action}`, 'team', team.id, clientIp(req), { employeeId });
  return ok(res, { message: 'Đã cập nhật thành viên nhóm.' });
}));

router.delete('/teams/:id', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  run('DELETE FROM teams WHERE id = ?', [req.params.id]);
  audit(req.user, 'team.deleted', 'team', req.params.id, clientIp(req));
  return ok(res, { message: 'Đã xoá nhóm.' });
}));

export default router;
