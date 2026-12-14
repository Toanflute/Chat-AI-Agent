import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Kiểm thử phân quyền dữ liệu (criterion #1 và #2 của hồ sơ nghiệm thu):
 *  - Nhân viên A không xem được hội thoại của nhân viên B
 *  - Quản lý chỉ xem trong phạm vi nhóm mình quản lý
 *  - Chủ hệ thống xem được tất cả
 */
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gopchat-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');
process.env.JWT_SECRET = 'test-secret';
process.env.ENCRYPTION_KEY = 'test-encryption-key';

const { initSchema, run, get } = await import('../server/db.js');
const { conversationScope, canAccessConversation, candidateScope } = await import('../server/lib/auth.js');

initSchema();

const roleIds = {};
for (const [code, level] of [['owner', 100], ['admin', 80], ['manager', 60], ['consultant', 40], ['content', 40], ['ctv', 20]]) {
  const r = run('INSERT INTO roles (code, name, level) VALUES (?, ?, ?)', [code, code, level]);
  roleIds[code] = r.lastInsertRowid;
}

function makeUser(code, role, employeeCode, managerId = null) {
  const u = run(
    'INSERT INTO users (email, username, password_hash, status) VALUES (?, ?, ?, ?)',
    [`${code}@test.vn`, code, 'x', 'active'],
  );
  const e = run(
    'INSERT INTO employees (employee_code, user_id, full_name, manager_id, status) VALUES (?, ?, ?, ?, ?)',
    [employeeCode, u.lastInsertRowid, `Nhân viên ${code}`, managerId, 'active'],
  );
  run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [u.lastInsertRowid, roleIds[role]]);
  return { userId: u.lastInsertRowid, employeeId: e.lastInsertRowid };
}

const owner = makeUser('owner', 'owner', 'NV001');
const manager = makeUser('manager', 'manager', 'NV002');
const consultantA = makeUser('consultantA', 'consultant', 'NV003', manager.employeeId);
const consultantB = makeUser('consultantB', 'consultant', 'NV004', manager.employeeId);
const ctv = makeUser('ctv', 'ctv', 'NV005');
const consultantC = makeUser('consultantC', 'consultant', 'NV006');

const team = run('INSERT INTO teams (name, manager_id) VALUES (?, ?)', ['Nhóm Bắc', manager.employeeId]);
run('INSERT INTO team_members (team_id, employee_id) VALUES (?, ?)', [team.lastInsertRowid, consultantA.employeeId]);

run('INSERT INTO clients (code, name) VALUES (?, ?)', ['KH1', 'Khách 1']);
const project = run('INSERT INTO projects (code, name, client_id) VALUES (?, ?, ?)', ['DA1', 'Dự án 1', 1]);

run('INSERT INTO channels (code, name) VALUES (?, ?)', ['telegram', 'Telegram']);
const account = run(
  `INSERT INTO channel_accounts (channel_id, name, status) VALUES ((SELECT id FROM channels WHERE code = 'telegram' LIMIT 1), 'Bot', 'connected')`,
);
const contact = run('INSERT INTO contacts (display_name) VALUES (?)', ['Ứng viên X']);

const convA = run(
  `INSERT INTO conversations (code, channel_account_id, contact_id, assigned_employee_id, team_id, project_id, status)
   VALUES (?, ?, ?, ?, ?, ?, 'new')`,
  ['GC-1', account.lastInsertRowid, contact.lastInsertRowid, consultantA.employeeId, team.lastInsertRowid, project.lastInsertRowid],
);
const convB = run(
  `INSERT INTO conversations (code, channel_account_id, contact_id, assigned_employee_id, team_id, project_id, status)
   VALUES (?, ?, ?, ?, ?, ?, 'new')`,
  ['GC-2', account.lastInsertRowid, contact.lastInsertRowid, consultantB.employeeId, null, null],
);

const convC = run(
  `INSERT INTO conversations (code, channel_account_id, contact_id, assigned_employee_id, status)
   VALUES (?, ?, ?, ?, 'new')`,
  ['GC-3', account.lastInsertRowid, contact.lastInsertRowid, consultantC.employeeId],
);

const convARow = get('SELECT * FROM conversations WHERE id = ?', [convA.lastInsertRowid]);
const convBRow = get('SELECT * FROM conversations WHERE id = ?', [convB.lastInsertRowid]);
const convCRow = get('SELECT * FROM conversations WHERE id = ?', [convC.lastInsertRowid]);

const userOf = (employeeId) => {
  const row = get(
    `SELECT u.id, u.username, u.email, e.id AS employee_id, e.full_name FROM users u JOIN employees e ON e.user_id = u.id WHERE e.id = ?`,
    [employeeId],
  );
  const permissions = [];
  return { ...row };
};

function withPermissions(userId, roleCode) {
  const permissions = [];
  // Lấy quyền từ ROLE_DEFINITIONS thông qua bảng permissions nếu đã seed
  return { ...userOf(userId), roles: [roleCode], permissions };
}

/* ----------------------------------- Tests -------------------------------- */
test('Nhân viên A xem được hội thoại của mình', () => {
  const user = { ...userOf(consultantA.employeeId), roles: ['consultant'], permissions: ['inbox.view'] };
  assert.equal(canAccessConversation(user, convARow), true);
});

test('Nhân viên A KHÔNG xem được hội thoại của nhân viên B', () => {
  const user = { ...userOf(consultantA.employeeId), roles: ['consultant'], permissions: ['inbox.view'] };
  assert.equal(canAccessConversation(user, convBRow), false);
});

test('Nhân viên B KHÔNG xem được hội thoại của A', () => {
  const user = { ...userOf(consultantB.employeeId), roles: ['consultant'], permissions: ['inbox.view'] };
  assert.equal(canAccessConversation(user, convARow), false);
});

test('Quản lý xem được hội thoại thuộc nhóm mình quản lý', () => {
  const user = { ...userOf(manager.employeeId), roles: ['manager'], permissions: ['inbox.view', 'inbox.view_team'] };
  assert.equal(canAccessConversation(user, convARow), true, 'cùng team');
});

test('Quản lý xem được hội thoại của nhân viên mình quản lý trực tiếp', () => {
  const user = { ...userOf(manager.employeeId), roles: ['manager'], permissions: ['inbox.view', 'inbox.view_team'] };
  assert.equal(canAccessConversation(user, convBRow), true, 'nhân viên B do quản lý trực tiếp');
});

test('Quản lý KHÔNG xem được hội thoại ngoài phạm vi quản lý', () => {
  const user = { ...userOf(manager.employeeId), roles: ['manager'], permissions: ['inbox.view', 'inbox.view_team'] };
  assert.equal(canAccessConversation(user, convCRow), false, 'nhân viên C không thuộc nhóm của quản lý');
});

test('Chủ hệ thống xem được tất cả', () => {
  const user = { ...userOf(owner.employeeId), roles: ['owner'], permissions: ['inbox.view', 'inbox.view_all'] };
  assert.equal(canAccessConversation(user, convARow), true);
  assert.equal(canAccessConversation(user, convBRow), true);
});

test('Cấp quyền truy cập tạm thời (conversation_access) cho phép xem', () => {
  run('INSERT INTO conversation_access (conversation_id, principal_type, principal_id) VALUES (?, ?, ?)', [
    convBRow.id, 'employee', consultantA.employeeId,
  ]);
  const user = { ...userOf(consultantA.employeeId), roles: ['consultant'], permissions: ['inbox.view'] };
  assert.equal(canAccessConversation(user, convBRow), true);
});

test('conversationScope: nhân viên chỉ nhận điều kiện giới hạn (không rỗng)', () => {
  const user = { ...userOf(consultantA.employeeId), roles: ['consultant'], permissions: ['inbox.view'] };
  const scope = conversationScope(user);
  assert.match(scope.clause, /assigned_employee_id/);
  assert.ok(scope.params.length >= 1);
});

test('conversationScope: chủ hệ thống nhận 1=1', () => {
  const user = { ...userOf(owner.employeeId), roles: ['owner'], permissions: ['inbox.view', 'inbox.view_all'] };
  assert.equal(conversationScope(user).clause, '1 = 1');
});

test('candidateScope: CTV chỉ thấy ứng viên do mình giới thiệu', () => {
  const user = { ...userOf(ctv.employeeId), roles: ['ctv'], permissions: ['candidate.view'] };
  const scope = candidateScope(user);
  assert.match(scope.clause, /recruiter_id/);
  assert.equal(scope.params[0], ctv.employeeId);
});

test('candidateScope: quản lý thấy toàn bộ', () => {
  const user = { ...userOf(manager.employeeId), roles: ['manager'], permissions: ['candidate.view'] };
  assert.equal(candidateScope(user).clause, '1 = 1');
});

test('Chống trùng tin nhắn: idempotency_key là UNIQUE', () => {
  const conversationId = convARow.id;
  run(
    `INSERT INTO messages (conversation_id, direction, content, idempotency_key) VALUES (?, 'outbound', 'Xin chào', 'key-1')`,
    [conversationId],
  );
  assert.throws(() => {
    run(
      `INSERT INTO messages (conversation_id, direction, content, idempotency_key) VALUES (?, 'outbound', 'Xin chào', 'key-1')`,
      [conversationId],
    );
  }, /UNIQUE/);
  const count = get('SELECT COUNT(*) AS n FROM messages WHERE idempotency_key = ?', ['key-1']).n;
  assert.equal(count, 1);
});

test('Đăng nhập sai mật khẩu: hash không khớp', async () => {
  const { hashPassword, verifyPassword } = await import('../server/lib/crypto.js');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword('DungMatKhau@123'), owner.userId]);
  const row = get('SELECT password_hash FROM users WHERE id = ?', [owner.userId]);
  assert.equal(verifyPassword('DungMatKhau@123', row.password_hash), true);
  assert.equal(verifyPassword('sai', row.password_hash), false);
});

test.after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});
