import { all, get, run } from '../db.js';
import { verifyToken } from './crypto.js';
import { config } from '../config.js';

export function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

export function getToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const cookies = parseCookies(req.headers.cookie);
  return cookies.gopchat_token || null;
}

export function loadUserFromRequest(req) {
  const token = getToken(req);
  if (!token) return null;
  const payload = verifyToken(token, config.jwtSecret);
  if (!payload?.sub) return null;

  const session = get('SELECT * FROM sessions WHERE id = ?', [payload.sid]);
  if (!session || session.revoked_at) return null;
  if (new Date(session.expires_at.replace(' ', 'T') + 'Z').getTime() < Date.now()) return null;

  const user = get(
    `SELECT u.*, e.id AS employee_id, e.full_name, e.employee_code, e.department, e.job_title,
            e.manager_id, e.phone, e.avatar_color
     FROM users u LEFT JOIN employees e ON e.user_id = u.id
     WHERE u.id = ? AND u.status = 'active'`,
    [payload.sub],
  );
  if (!user) return null;

  const roles = all(
    `SELECT r.code, r.name, r.level FROM roles r
     JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ? ORDER BY r.level DESC`,
    [user.id],
  );
  const permissions = all(
    `SELECT DISTINCT p.code FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN user_roles ur ON ur.role_id = rp.role_id
     WHERE ur.user_id = ?`,
    [user.id],
  ).map((r) => r.code);

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    status: user.status,
    mfa_enabled: !!user.mfa_enabled,
    employee_id: user.employee_id,
    full_name: user.full_name || user.username,
    employee_code: user.employee_code,
    department: user.department,
    job_title: user.job_title,
    manager_id: user.manager_id,
    phone: user.phone,
    avatar_color: user.avatar_color || '#6366f1',
    roles: roles.map((r) => r.code),
    role_names: roles.map((r) => r.name),
    role_level: roles[0]?.level || 0,
    permissions,
    session_id: session.id,
  };
}

export function authRequired(req, res, next) {
  const user = loadUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
  req.user = user;
  next();
}

export function requirePermission(...codes) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Chưa đăng nhập.' });
    const ok = codes.some((c) => req.user.permissions.includes(c));
    if (!ok) return res.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác này.' });
    next();
  };
}

export const hasPermission = (user, code) => !!user?.permissions?.includes(code);
export const isOwner = (user) => !!user?.roles?.includes('owner');
export const isAdmin = (user) => isOwner(user) || !!user?.roles?.includes('admin');
export const isManager = (user) => isAdmin(user) || !!user?.roles?.includes('manager');

/** Danh sách team mà nhân viên này quản lý (trực tiếp hoặc là thành viên) */
export function teamIdsOf(employeeId, { managedOnly = false } = {}) {
  if (!employeeId) return [];
  const managed = all('SELECT id FROM teams WHERE manager_id = ?', [employeeId]).map((r) => r.id);
  if (managedOnly) return managed;
  const member = all('SELECT team_id FROM team_members WHERE employee_id = ?', [employeeId]).map((r) => r.team_id);
  return [...new Set([...managed, ...member])];
}

/**
 * Điều kiện SQL để giới hạn hội thoại theo quyền xem của người dùng.
 * Trả về { clause, params }. Không bao giờ trả về clause rỗng cho user thường.
 */
export function conversationScope(user) {
  if (!user) return { clause: '1 = 0', params: [] };
  if (hasPermission(user, 'inbox.view_all')) return { clause: '1 = 1', params: [] };

  const clauses = ['c.assigned_employee_id = ?'];
  const params = [user.employee_id || -1];

  clauses.push(`EXISTS (SELECT 1 FROM conversation_access ca WHERE ca.conversation_id = c.id AND ca.principal_type = 'employee' AND ca.principal_id = ?)`);
  params.push(user.employee_id || -1);

  if (hasPermission(user, 'inbox.view_team')) {
    const managed = teamIdsOf(user.employee_id, { managedOnly: !isAdmin(user) });
    if (managed.length) {
      clauses.push(`(c.team_id IN (${managed.map(() => '?').join(',')}))`);
      params.push(...managed);
      clauses.push(`EXISTS (SELECT 1 FROM employees e2 WHERE e2.id = c.assigned_employee_id AND e2.manager_id = ?)`);
      params.push(user.employee_id || -1);
    }
  }

  return { clause: `(${clauses.join(' OR ')})`, params };
}

export function canAccessConversation(user, conversation) {
  if (!user || !conversation) return false;
  if (hasPermission(user, 'inbox.view_all')) return true;
  if (conversation.assigned_employee_id === user.employee_id) return true;

  const access = get(
    `SELECT 1 FROM conversation_access WHERE conversation_id = ? AND principal_type = 'employee' AND principal_id = ?`,
    [conversation.id, user.employee_id || -1],
  );
  if (access) return true;

  if (hasPermission(user, 'inbox.view_team')) {
    const managed = teamIdsOf(user.employee_id, { managedOnly: !isAdmin(user) });
    if (conversation.team_id && managed.includes(conversation.team_id)) return true;
    if (conversation.assigned_employee_id) {
      const emp = get('SELECT manager_id FROM employees WHERE id = ?', [conversation.assigned_employee_id]);
      if (emp?.manager_id === user.employee_id) return true;
    }
  }
  return false;
}

/** CTV chỉ thấy ứng viên do mình giới thiệu */
export function candidateScope(user) {
  if (!user) return { clause: '1 = 0', params: [] };
  if (hasPermission(user, 'candidate.view_sensitive') || isManager(user)) return { clause: '1 = 1', params: [] };
  if (user.roles.includes('ctv')) {
    return { clause: 'cd.recruiter_id = ?', params: [user.employee_id || -1] };
  }
  return { clause: '1 = 1', params: [] };
}

export function revokeSession(sessionId) {
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?`, [sessionId]);
}

export function revokeAllSessions(userId) {
  run(`UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`, [userId]);
}
