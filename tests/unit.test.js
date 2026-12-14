import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, signToken, verifyToken, encryptSecret, decryptSecret,
  maskSecret, generateTotpSecret, totpCode, verifyTotp,
} from '../server/lib/crypto.js';
import { evaluateFormula, toCsv, normalisePhone } from '../server/lib/http.js';
import { ROLE_DEFINITIONS, PERMISSIONS, CONVERSATION_STATUS } from '../server/lib/rbac.js';

test('Mật khẩu: hash scrypt và xác thực đúng/sai', () => {
  const hash = hashPassword('GopChat@2026');
  assert.match(hash, /^scrypt\$/);
  assert.equal(verifyPassword('GopChat@2026', hash), true);
  assert.equal(verifyPassword('sai-mat-khau', hash), false);
  assert.equal(verifyPassword('', hash), false);
  assert.notEqual(hashPassword('abc'), hashPassword('abc'), 'salt phải ngẫu nhiên');
});

test('JWT: ký và xác thực, phát hiện giả mạo', () => {
  const token = signToken({ sub: 7, sid: 'session-1' }, 'secret-key', 60);
  const payload = verifyToken(token, 'secret-key');
  assert.equal(payload.sub, 7);
  assert.equal(payload.sid, 'session-1');
  assert.ok(payload.exp > Math.floor(Date.now() / 1000));

  assert.equal(verifyToken(token, 'secret-khac'), null, 'sai khóa phải trả null');

  const [h, b, s] = token.split('.');
  const tampered = `${h}.${b}.${s.slice(0, -3)}abc`;
  assert.equal(verifyToken(tampered, 'secret-key'), null);
});

test('JWT: token hết hạn bị từ chối', () => {
  const token = signToken({ sub: 1 }, 'k', -10);
  assert.equal(verifyToken(token, 'k'), null);
});

test('Mã hoá bí mật AES-256-GCM: giải mã đúng, sai khóa thì thất bại', () => {
  const secret = 'sk-abcdef1234567890';
  const enc = encryptSecret(secret, 'master-key');
  assert.notEqual(enc, secret);
  assert.match(enc, /^v1\./);
  assert.equal(decryptSecret(enc, 'master-key'), secret);
  assert.equal(decryptSecret(enc, 'master-key-khac'), null);
  assert.equal(decryptSecret(null, 'master-key'), null);
});

test('Che khóa: chỉ giữ 4 ký tự cuối', () => {
  const masked = maskSecret('sk-1234567890abcd');
  assert.match(masked, /abcd$/);
  assert.ok(!masked.includes('1234567890'));
});

test('TOTP: sinh và xác thực mã 6 số', () => {
  const secret = generateTotpSecret();
  const code = totpCode(secret);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotp(secret, code), true);
  assert.equal(verifyTotp(secret, '000000'), code === '000000');
  assert.equal(verifyTotp('', code), false);
});

test('Công thức lương: tính đúng các thành phần', () => {
  assert.deepEqual(evaluateFormula('5000000', {}), { ok: true, value: 5000000 });
  assert.deepEqual(evaluateFormula('30,000 * 26', {}), { ok: true, value: 780000 });
  assert.deepEqual(evaluateFormula('luong_cb * 0.105', { luong_cb: 5000000 }), { ok: true, value: 525000 });
  assert.deepEqual(evaluateFormula('(luong_gio * 1.5) * gio_ot', { luong_gio: 30000, gio_ot: 10 }), { ok: true, value: 450000 });
  assert.equal(evaluateFormula('luong_cb * 2', {}).ok, false, 'biến chưa khai báo phải lỗi');
  assert.equal(evaluateFormula('process.exit(1)', {}).ok, false, 'không cho phép mã độc');
  assert.equal(evaluateFormula('1; console.log(1)', {}).ok, false);
});

test('CSV: escape dấu phẩy, ngoặc kép và BOM UTF-8', () => {
  const csv = toCsv([{ name: 'Nguyễn "A"', note: 'a,b' }], [
    { key: 'name', label: 'Tên' },
    { key: 'note', label: 'Ghi chú' },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"Nguyễn ""A"""'));
  assert.ok(csv.includes('"a,b"'));
});

test('Chuẩn hoá số điện thoại', () => {
  assert.equal(normalisePhone('0912 345 678'), '0912345678');
  assert.equal(normalisePhone('+84 (0) 912-345-678'), '+840912345678');
});

test('RBAC: chủ hệ thống có toàn bộ quyền', () => {
  const owner = ROLE_DEFINITIONS.find((r) => r.code === 'owner');
  const allPerms = PERMISSIONS.map(([code]) => code);
  assert.equal(owner.permissions.length, allPerms.length);
  for (const code of allPerms) assert.ok(owner.permissions.includes(code), `thiếu ${code}`);
});

test('RBAC: quản trị viên KHÔNG mặc định xem toàn bộ hội thoại', () => {
  const admin = ROLE_DEFINITIONS.find((r) => r.code === 'admin');
  assert.equal(admin.permissions.includes('inbox.view_all'), false);
  assert.equal(admin.permissions.includes('inbox.assign'), true);
});

test('RBAC: nhân viên tư vấn không có quyền quản trị', () => {
  const consultant = ROLE_DEFINITIONS.find((r) => r.code === 'consultant');
  assert.equal(consultant.permissions.includes('employee.manage'), false);
  assert.equal(consultant.permissions.includes('settings.manage'), false);
  assert.equal(consultant.permissions.includes('inbox.reply'), true);
  assert.equal(consultant.permissions.includes('inbox.view_team'), false);
});

test('RBAC: CTV không có quyền xem dữ liệu nhạy cảm', () => {
  const ctv = ROLE_DEFINITIONS.find((r) => r.code === 'ctv');
  assert.equal(ctv.permissions.includes('candidate.view_sensitive'), false);
});

test('Trạng thái hội thoại có đủ nhãn tiếng Việt', () => {
  for (const code of ['new', 'consulting', 'waiting', 'scheduled', 'hired', 'closed', 'spam']) {
    assert.ok(CONVERSATION_STATUS[code], `thiếu trạng thái ${code}`);
  }
});
