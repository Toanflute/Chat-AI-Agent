import fs from 'node:fs';
import { config } from './config.js';
import { db, initSchema, run, get, all, tx } from './db.js';
import { PERMISSIONS, ROLE_DEFINITIONS } from './lib/rbac.js';
import { hashPassword, encryptSecret } from './lib/crypto.js';

const RESET = process.argv.includes('--reset');
const DEMO_PASSWORD = 'GopChat@2026';

if (RESET) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const f = config.dbPath + suffix;
    if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  }
  console.log('· Đã xoá cơ sở dữ liệu cũ.');
}

initSchema();

const hasUsers = get('SELECT COUNT(*) AS n FROM users').n > 0;
if (hasUsers && !RESET) {
  console.log('· Cơ sở dữ liệu đã có dữ liệu, bỏ qua seed. Dùng "npm run reset" để tạo lại từ đầu.');
  process.exit(0);
}

const nowIso = (offsetMinutes = 0) => {
  const d = new Date(Date.now() - offsetMinutes * 60000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
};

const dayIso = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
};

const COLORS = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#22c55e'];

tx(() => {
  /* ------------------------- Phân quyền ------------------------- */
  for (const [code, name, group] of PERMISSIONS) {
    run('INSERT OR IGNORE INTO permissions (code, name, group_name) VALUES (?, ?, ?)', [code, name, group]);
  }

  const roleId = {};
  for (const role of ROLE_DEFINITIONS) {
    run(
      'INSERT OR IGNORE INTO roles (code, name, description, level) VALUES (?, ?, ?, ?)',
      [role.code, role.name, role.description, role.level],
    );
    roleId[role.code] = get('SELECT id FROM roles WHERE code = ?', [role.code]).id;
    for (const perm of role.permissions) {
      const p = get('SELECT id FROM permissions WHERE code = ?', [perm]);
      if (p) run('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [roleId[role.code], p.id]);
    }
  }

  /* --------------------------- Nhân sự -------------------------- */
  const people = [
    { code: 'NV001', username: 'owner', email: 'owner@gopchat.vn', name: 'Nguyễn Minh Khôi', dept: 'Ban điều hành', title: 'Giám đốc', role: 'owner', phone: '0901 234 567', manager: null, color: '#6366f1' },
    { code: 'NV002', username: 'admin', email: 'admin@gopchat.vn', name: 'Trần Thu Hà', dept: 'Vận hành', title: 'Quản trị hệ thống', role: 'admin', phone: '0902 345 678', manager: 1, color: '#0ea5e9' },
    { code: 'NV003', username: 'manager', email: 'manager@gopchat.vn', name: 'Lê Quang Dũng', dept: 'Trung tâm tư vấn', title: 'Trưởng nhóm tư vấn', role: 'manager', phone: '0903 456 789', manager: 1, color: '#14b8a6' },
    { code: 'NV004', username: 'thuylinh', email: 'thuylinh@gopchat.vn', name: 'Phạm Thùy Linh', dept: 'Trung tâm tư vấn', title: 'Nhân viên tư vấn', role: 'consultant', phone: '0904 567 890', manager: 3, color: '#f59e0b' },
    { code: 'NV005', username: 'hoangnam', email: 'hoangnam@gopchat.vn', name: 'Đỗ Hoàng Nam', dept: 'Trung tâm tư vấn', title: 'Nhân viên tư vấn', role: 'consultant', phone: '0905 678 901', manager: 3, color: '#ef4444' },
    { code: 'NV006', username: 'maianh', email: 'maianh@gopchat.vn', name: 'Vũ Mai Anh', dept: 'Marketing', title: 'Chuyên viên nội dung', role: 'content', phone: '0906 789 012', manager: 2, color: '#8b5cf6' },
    { code: 'NV007', username: 'ctvlan', email: 'ctvlan@gopchat.vn', name: 'Ngô Thị Lan', dept: 'Cộng tác viên', title: 'CTV tuyển dụng', role: 'ctv', phone: '0907 890 123', manager: 3, color: '#ec4899' },
    { code: 'NV008', username: 'quocbao', email: 'quocbao@gopchat.vn', name: 'Bùi Quốc Bảo', dept: 'Trung tâm tư vấn', title: 'Nhân viên tư vấn', role: 'consultant', phone: '0908 901 234', manager: 3, color: '#22c55e' },
  ];

  const userIds = [];
  people.forEach((p, idx) => {
    run(
      `INSERT INTO users (email, username, password_hash, status, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?)`,
      [p.email, p.username, hashPassword(DEMO_PASSWORD), nowIso(60 * 24 * 120), nowIso(1)],
    );
    const uid = get('SELECT id FROM users WHERE username = ?', [p.username]).id;
    userIds.push(uid);
    run(
      `INSERT INTO employees (employee_code, user_id, full_name, department, job_title, manager_id, phone, email, status, avatar_color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [p.code, uid, p.name, p.dept, p.title, p.manager, p.phone, p.email, p.color, nowIso(60 * 24 * 120), nowIso(1)],
    );
    run('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [uid, roleId[p.role]]);
  });

  const empId = Object.fromEntries(people.map((p) => [p.username, get('SELECT id FROM employees WHERE employee_code = ?', [p.code]).id]));

  run('INSERT INTO teams (name, description, manager_id) VALUES (?, ?, ?)', ['Tư vấn Miền Bắc', 'Phụ trách địa bàn Hà Nội, Bắc Ninh, Hải Phòng', empId.manager]);
  run('INSERT INTO teams (name, description, manager_id) VALUES (?, ?, ?)', ['Tư vấn Miền Nam', 'Phụ trách TP.HCM, Bình Dương, Đồng Nai', empId.manager]);
  run('INSERT INTO teams (name, description, manager_id) VALUES (?, ?, ?)', ['Marketing & Nội dung', 'Sản xuất nội dung tuyển dụng đa kênh', empId.admin]);

  const teamNorth = get('SELECT id FROM teams WHERE name = ?', ['Tư vấn Miền Bắc']).id;
  const teamSouth = get('SELECT id FROM teams WHERE name = ?', ['Tư vấn Miền Nam']).id;
  const teamMarketing = get('SELECT id FROM teams WHERE name = ?', ['Marketing & Nội dung']).id;

  [empId.manager, empId.thuylinh, empId.hoangnam, empId.quocbao, empId.ctvlan].forEach((e) => {
    run('INSERT OR IGNORE INTO team_members (team_id, employee_id) VALUES (?, ?)', [teamNorth, e]);
  });
  [empId.manager, empId.thuylinh].forEach((e) => {
    run('INSERT OR IGNORE INTO team_members (team_id, employee_id) VALUES (?, ?)', [teamSouth, e]);
  });
  [empId.admin, empId.maianh].forEach((e) => {
    run('INSERT OR IGNORE INTO team_members (team_id, employee_id) VALUES (?, ?)', [teamMarketing, e]);
  });

  /* ---------------------------- Kênh ---------------------------- */
  const channels = [
    ['facebook', 'Facebook Messenger', 'Facebook Page / Messenger qua Meta Graph API chính thức', 'connected', 'send,receive,attachments,delivery'],
    ['zalo', 'Zalo OA', 'Zalo Official Account OpenAPI', 'connected', 'send,receive'],
    ['telegram', 'Telegram Bot', 'Telegram Bot API – chạy được ngay khi nhập token bot', 'connected', 'send,receive,attachments'],
    ['tiktok', 'TikTok Business', 'TikTok for Developers – cần quyền kinh doanh & khu vực hỗ trợ', 'limited', 'publish'],
  ];
  channels.forEach(([code, name, desc, status, caps], i) => {
    run(
      'INSERT INTO channels (code, name, description, status, capabilities, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
      [code, name, desc, status, caps, i],
    );
  });

  const accountSpec = [
    ['facebook', 'GopChat Tuyển dụng', 'page_1029384756', 'connected', 'send,receive,attachments'],
    ['facebook', 'GopChat Factory (Bắc Ninh)', 'page_987654321', 'connected', 'send,receive'],
    ['zalo', 'GopChat Zalo OA', 'oa_445566778', 'connected', 'send,receive'],
    ['telegram', 'GopChat Bot', 'bot_7788990011', 'connected', 'send,receive,attachments'],
    ['tiktok', 'GopChat TikTok', 'tt_5566778899', 'limited', 'publish'],
  ];
  accountSpec.forEach(([code, name, external, status, caps]) => {
    const ch = get('SELECT id FROM channels WHERE code = ?', [code]).id;
    run(
      `INSERT INTO channel_accounts (channel_id, name, external_id, status, connected_by, capabilities, last_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [ch, name, external, status, userIds[0], caps, nowIso(12)],
    );
  });

  /* --------------------------- Nhãn ----------------------------- */
  const tagSpec = [
    ['Ưu tiên cao', '#ef4444'],
    ['Cần gọi lại', '#f59e0b'],
    ['Đã gửi hồ sơ', '#0ea5e9'],
    ['Khách dự án', '#8b5cf6'],
    ['Chờ xác nhận', '#14b8a6'],
  ];
  tagSpec.forEach(([name, color]) => run('INSERT INTO tags (name, color) VALUES (?, ?)', [name, color]));

  /* ------------------------ Khách hàng / Dự án ------------------- */
  const clients = [
    ['KH001', 'Công ty TNHH Điện tử Hồng Hải', 'Sản xuất điện tử', 'Nguyễn Văn Hùng', '0243 888 111', 'hung.nguyen@honghai.vn', 'KCN Quế Võ, Bắc Ninh'],
    ['KH002', 'Nhà máy May Xuất khẩu Tân Tiến', 'May mặc', 'Trần Thị Hoa', '0274 777 222', 'hoa.tran@tantien.vn', 'KCN Sóng Thần, Bình Dương'],
    ['KH003', 'Chuỗi F&B An Nhiên', 'Bán lẻ / F&B', 'Lê Minh Tuấn', '0283 666 333', 'tuan.le@annhien.vn', 'Quận 1, TP.HCM'],
  ];
  clients.forEach(([code, name, industry, contact, phone, email, address]) => {
    run(
      'INSERT INTO clients (code, name, industry, contact_name, phone, email, address, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [code, name, industry, contact, phone, email, address, 'active', nowIso(60 * 24 * 90)],
    );
  });
  const clientId = Object.fromEntries(clients.map(([code]) => [code, get('SELECT id FROM clients WHERE code = ?', [code]).id]));

  const projects = [
    ['DA001', 'Công nhân lắp ráp điện tử', 'KH001', 'KCN Quế Võ, Bắc Ninh', 120, 86, 54, 41, 38, 'recruiting', 'Lắp ráp linh kiện điện tử trên dây chuyền', '18–40 tuổi, sức khỏe tốt, không yêu cầu kinh nghiệm', '8–12 triệu', 'Ca ngày 08:00–17:00', 'T2–T6, T7 luân phiên', 12],
    ['DA002', 'Công nhân may công nghiệp', 'KH002', 'KCN Sóng Thần, Bình Dương', 200, 152, 121, 103, 96, 'recruiting', 'May áo khoác xuất khẩu', 'Có tay nghề may là lợi thế, đào tạo 3 ngày', '9–14 triệu', 'Ca ngày / ca đêm', 'T2–T7', 8],
    ['DA003', 'Nhân viên pha chế', 'KH003', 'Quận 1, TP.HCM', 30, 24, 18, 15, 14, 'recruiting', 'Pha chế đồ uống theo công thức', 'Ưu tiên có kinh nghiệm F&B, giao tiếp tốt', '7–9 triệu + thưởng', 'Xoay ca 6h/ngày', 'Linh hoạt theo ca', 20],
    ['DA004', 'Nhân viên kho vận', 'KH001', 'KCN Quế Võ, Bắc Ninh', 45, 31, 20, 16, 15, 'recruiting', 'Kiểm kê, đóng gói, xuất nhập kho', 'Nam/nữ, thành thạo máy quét mã vạch', '8–11 triệu', 'Ca hành chính', 'T2–T6', 18],
    ['DA005', 'Nhân viên CSKH đa kênh', 'KH003', 'Quận 1, TP.HCM', 12, 9, 7, 5, 5, 'recruiting', 'Trả lời tin nhắn khách hàng qua Messenger/Zalo', 'Giọng nói dễ nghe, gõ 10 ngón', '10–13 triệu', 'Ca 8h', 'T2–T6', 25],
    ['DA006', 'Kỹ thuật bảo trì máy', 'KH002', 'KCN Sóng Thần, Bình Dương', 8, 6, 5, 4, 4, 'filled', 'Bảo trì máy may công nghiệp', 'Có chứng chỉ điện/điện lạnh', '13–18 triệu', 'Ca hành chính', 'T2–T6', 45],
    ['DA007', 'Nhân viên bán hàng tại cửa hàng', 'KH003', 'Thủ Đức, TP.HCM', 15, 7, 4, 3, 3, 'paused', 'Tư vấn bán hàng tại cửa hàng', 'Ngoại hình sáng, giao tiếp tốt', '7–10 triệu', 'Ca xoay', 'Linh hoạt', 30],
    ['DA008', 'Tuyển gấp 50 lao động thời vụ Tết', 'KH001', 'KCN Quế Võ, Bắc Ninh', 50, 33, 22, 20, 19, 'draft', 'Lao động thời vụ 3 tháng', 'Không yêu cầu kinh nghiệm', 'Theo ngày', 'Ca linh hoạt', 'Theo lịch', 10],
  ];
  projects.forEach(([code, name, client, location, target, reg, conf, hired, working, status, desc, req, salary, shift, days, deadline]) => {
    run(
      `INSERT INTO projects (code, name, client_id, location, headcount_target, headcount_registered, headcount_confirmed,
        headcount_hired, headcount_working, status, owner_employee_id, description, requirements, salary_range, shift, work_days, start_date, deadline, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, name, clientId[client], location, target, reg, conf, hired, working, status, empId.manager, desc, req, salary, shift, days, dayIso(-30), dayIso(deadline), nowIso(60 * 24 * 60), userIds[0]],
    );
  });
  const projectId = Object.fromEntries(projects.map(([code]) => [code, get('SELECT id FROM projects WHERE code = ?', [code]).id]));

  run('INSERT INTO project_positions (project_id, title, quantity, salary_min, salary_max, requirements) VALUES (?, ?, ?, ?, ?, ?)', [projectId.DA001, 'Công nhân lắp ráp', 90, 8000000, 12000000, 'Sức khỏe tốt']);
  run('INSERT INTO project_positions (project_id, title, quantity, salary_min, salary_max, requirements) VALUES (?, ?, ?, ?, ?, ?)', [projectId.DA001, 'Tổ trưởng dây chuyền', 6, 12000000, 15000000, 'Có 2 năm kinh nghiệm']);
  run('INSERT INTO project_positions (project_id, title, quantity, salary_min, salary_max, requirements) VALUES (?, ?, ?, ?, ?, ?)', [projectId.DA002, 'Công nhân may', 150, 9000000, 14000000, 'Biết may cơ bản']);
  run('INSERT INTO project_work_rules (project_id, shift, hours_per_day, work_days, overtime_rule, notes) VALUES (?, ?, ?, ?, ?, ?)', [projectId.DA001, 'Ca ngày', 8, 'T2–T6, T7 luân phiên', '150% ngày thường, 200% Chủ nhật', 'Có xe đưa đón từ Hà Nội']);

  /* ----------------------- Quy tắc lương ------------------------ */
  run(
    'INSERT INTO pay_rule_versions (project_id, version, effective_from, effective_to, status, approved_by, approved_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [projectId.DA001, 'v1.0', dayIso(-60), dayIso(-1), 'archived', empId.owner, nowIso(60 * 24 * 60), 'Bản cũ, mức lương cơ bản 4.7tr', nowIso(60 * 24 * 60)],
  );
  run(
    'INSERT INTO pay_rule_versions (project_id, version, effective_from, effective_to, status, approved_by, approved_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [projectId.DA001, 'v2.0', dayIso(0), null, 'active', empId.owner, nowIso(60 * 24 * 5), 'Áp dụng từ tháng này: tăng lương cơ bản + phụ cấp chuyên cần', nowIso(60 * 24 * 5)],
  );
  const payV2 = get('SELECT id FROM pay_rule_versions WHERE project_id = ? AND version = ?', [projectId.DA001, 'v2.0']).id;
  const payComponents = [
    ['LUONG_CB', 'Lương cơ bản', 'earning', '5,000,000', 'VND', '', 'Mức lương tối thiểu vùng'],
    ['CHUYEN_CAN', 'Phụ cấp chuyên cần', 'earning', '300,000', 'VND', 'nếu đi làm đủ 26 ngày', 'Không nghỉ quá 1 ngày/tháng'],
    ['AN_CA', 'Phụ cấp ăn ca', 'earning', '30,000 * ngay_cong', 'VND', '', 'Theo số ngày công thực tế'],
    ['OT', 'Tiền tăng ca', 'earning', '(luong_gio * 1.5) * gio_ot', 'VND', '', '150% lương giờ ngày thường'],
    ['BHXH', 'Khấu trừ BHXH', 'deduction', 'luong_cb * 0.105', 'VND', '', '10.5% theo quy định'],
    ['THUE', 'Thuế TNCN', 'deduction', '0', 'VND', 'nếu thu nhập > 11,000,000', 'Tính theo biểu thuế lũy tiến'],
  ];
  payComponents.forEach(([code, name, type, formula, unit, cond, desc], i) => {
    run(
      'INSERT INTO pay_components (pay_rule_version_id, code, name, type, formula, unit, condition_expr, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [payV2, code, name, type, formula, unit, cond, desc, i],
    );
  });

  /* -------------------------- Ứng viên -------------------------- */
  const candidates = [
    ['UV0001', 'Nguyễn Thị Hồng', '0912 345 678', 'hong.nt@gmail.com', 'Bắc Ninh', 'Facebook', 'DA001', 'thuylinh', 'working', 'Đã nhận việc 01/12'],
    ['UV0002', 'Trần Văn Thắng', '0913 456 789', 'thang.tv@gmail.com', 'Bắc Giang', 'Zalo OA', 'DA001', 'hoangnam', 'hired', 'Hẹn ký hợp đồng 16/12'],
    ['UV0003', 'Phạm Thu Trang', '0914 567 890', 'trang.pt@gmail.com', 'Hà Nội', 'Facebook', 'DA002', 'thuylinh', 'interviewing', 'Phỏng vấn 15/12 9h sáng'],
    ['UV0004', 'Lê Văn Đức', '0915 678 901', '', 'Bình Dương', 'Giới thiệu', 'DA002', 'ctvlan', 'confirmed', 'Đã xác nhận đi làm'],
    ['UV0005', 'Hoàng Thị Mai', '0916 789 012', 'mai.ht@gmail.com', 'TP.HCM', 'TikTok', 'DA003', 'hoangnam', 'new', 'Chưa liên hệ'],
    ['UV0006', 'Vũ Đình Khoa', '0917 890 123', 'khoa.vd@gmail.com', 'Hải Phòng', 'Facebook', 'DA001', 'thuylinh', 'contacting', 'Đang chờ phản hồi'],
    ['UV0007', 'Đặng Thanh Hà', '0918 901 234', 'ha.dt@gmail.com', 'Bắc Ninh', 'Website', 'DA004', 'quocbao', 'interviewing', 'Phỏng vấn vòng 2'],
    ['UV0008', 'Bùi Minh Quân', '0919 012 345', '', 'Đồng Nai', 'Zalo OA', 'DA002', 'hoangnam', 'rejected', 'Không đáp ứng sức khỏe'],
    ['UV0009', 'Ngô Thị Bích', '0920 123 456', 'bich.nt@gmail.com', 'Hà Nội', 'Facebook', 'DA005', 'thuylinh', 'hired', 'Bắt đầu 20/12'],
    ['UV0010', 'Trịnh Văn Lâm', '0921 234 567', 'lam.tv@gmail.com', 'Bắc Ninh', 'Giới thiệu', 'DA001', 'ctvlan', 'working', 'Đang làm ca ngày'],
    ['UV0011', 'Lý Thị Nga', '0922 345 678', '', 'TP.HCM', 'Facebook', 'DA003', 'hoangnam', 'new', 'Quan tâm ca tối'],
    ['UV0012', 'Phan Văn Tú', '0923 456 789', 'tu.pv@gmail.com', 'Bình Dương', 'TikTok', 'DA002', 'quocbao', 'contacting', 'Đã gửi thông tin dự án'],
    ['UV0013', 'Đinh Thị Hạnh', '0924 567 890', 'hanh.dt@gmail.com', 'Bắc Ninh', 'Facebook', 'DA004', 'thuylinh', 'confirmed', 'Xác nhận 16/12'],
    ['UV0014', 'Cao Văn Sơn', '0925 678 901', '', 'Hải Dương', 'Zalo OA', 'DA001', 'hoangnam', 'new', 'Cần gọi lại'],
    ['UV0015', 'Mai Thị Yến', '0926 789 012', 'yen.mt@gmail.com', 'TP.HCM', 'Facebook', 'DA005', 'thuylinh', 'interviewing', 'Phỏng vấn online'],
    ['UV0016', 'Tạ Quang Huy', '0927 890 123', 'huy.tq@gmail.com', 'Bắc Ninh', 'Giới thiệu', 'DA001', 'ctvlan', 'working', 'Ổn định'],
    ['UV0017', 'Nguyễn Văn Phúc', '0928 901 234', '', 'Bình Dương', 'Facebook', 'DA006', 'quocbao', 'hired', 'Đã ký hợp đồng'],
    ['UV0018', 'Trương Thị Kim', '0929 012 345', 'kim.tt@gmail.com', 'Đồng Nai', 'Zalo OA', 'DA002', 'hoangnam', 'contacting', 'Hỏi về xe đưa đón'],
    ['UV0019', 'Hồ Văn Nam', '0930 123 456', 'nam.hv@gmail.com', 'Hà Nội', 'Website', 'DA005', 'thuylinh', 'new', 'Mới đăng ký'],
    ['UV0020', 'Lê Thị Thảo', '0931 234 567', '', 'TP.HCM', 'TikTok', 'DA003', 'hoangnam', 'rejected', 'Không đi được ca tối'],
    ['UV0021', 'Võ Thành Luân', '0932 345 678', 'luan.vt@gmail.com', 'Bình Dương', 'Facebook', 'DA006', 'quocbao', 'working', 'Đang thử việc'],
    ['UV0022', 'Bùi Thị Hương', '0933 456 789', 'huong.bt@gmail.com', 'Bắc Ninh', 'Giới thiệu', 'DA004', 'ctvlan', 'confirmed', 'Xác nhận phỏng vấn'],
    ['UV0023', 'Đoàn Văn Kiên', '0934 567 890', '', 'Hải Phòng', 'Facebook', 'DA001', 'thuylinh', 'new', 'Chưa nghe máy'],
    ['UV0024', 'Nguyễn Thị Quỳnh', '0935 678 901', 'quynh.nt@gmail.com', 'TP.HCM', 'Zalo OA', 'DA005', 'hoangnam', 'interviewing', 'Chờ kết quả'],
  ];
  candidates.forEach(([code, name, phone, email, area, source, proj, rec, status, note], i) => {
    run(
      `INSERT INTO candidates (code, full_name, phone, email, area, source, project_interest_id, recruiter_id, status, notes, consent_status, consent_at, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agreed', ?, ?, ?, ?)`,
      [code, name, phone, email, area, source, projectId[proj], empId[rec], status, note, nowIso(60 * 24 * (20 - i % 20)), nowIso(60 * 24 * (20 - i % 20)), nowIso(60), userIds[0]],
    );
    const cid = get('SELECT id FROM candidates WHERE code = ?', [code]).id;
    run(
      'INSERT INTO candidate_project_applications (candidate_id, project_id, status, source, recruiter_id, applied_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [cid, projectId[proj], status, source, empId[rec], nowIso(60 * 24 * (20 - i % 20)), note],
    );
    run('INSERT INTO candidate_consents (candidate_id, purpose, content_version, agreed_at) VALUES (?, ?, ?, ?)', [cid, 'Xử lý hồ sơ ứng tuyển', 'v1', nowIso(60 * 24 * (20 - i % 20))]);
    run(
      'INSERT INTO candidate_activities (candidate_id, type, title, body, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [cid, 'note', 'Ghi chú tư vấn', note || 'Đã liên hệ', userIds[0], 'Nguyễn Minh Khôi', nowIso(60 * 24 * (10 - i % 10))],
    );
  });

  run('INSERT INTO referrers (user_id, name, phone, code, commission_rate) VALUES (?, ?, ?, ?, ?)', [userIds[6], 'Ngô Thị Lan', '0907 890 123', 'CTV-LAN', 50000]);
  run('INSERT INTO referral_commissions (referrer_id, candidate_id, project_id, amount, status) VALUES (?, ?, ?, ?, ?)', [1, 4, projectId.DA002, 500000, 'approved']);
  run('INSERT INTO referral_commissions (referrer_id, candidate_id, project_id, amount, status) VALUES (?, ?, ?, ?, ?)', [1, 10, projectId.DA001, 500000, 'pending']);

  /* ---------------------- Hội thoại & tin nhắn ------------------- */
  const accounts = all('SELECT id, name FROM channel_accounts ORDER BY id');
  const convSpec = [
    ['Nguyễn Thị Hồng', '0912 345 678', 0, 'thuylinh', teamNorth, 'DA001', 'consulting', 'high', 12, 'Em chào chị, em muốn hỏi về ca làm việc bên mình ạ'],
    ['Trần Văn Thắng', '0913 456 789', 0, 'hoangnam', teamNorth, 'DA001', 'scheduled', 'normal', 48, 'Mai em qua ký hợp đồng được không anh?'],
    ['Phạm Thu Trang', '0914 567 890', 1, 'thuylinh', teamSouth, 'DA002', 'consulting', 'high', 5, 'Cho em hỏi lương ca đêm chênh lệch bao nhiêu ạ?'],
    ['Lê Văn Đức', '0915 678 901', 1, 'ctvlan', teamSouth, 'DA002', 'hired', 'normal', 180, 'Em đã nhận được thông báo đi làm, cảm ơn anh chị'],
    ['Hoàng Thị Mai', '0916 789 012', 2, 'hoangnam', teamSouth, 'DA003', 'new', 'normal', 2, 'Hi shop, mình còn tuyển pha chế không ạ?'],
    ['Vũ Đình Khoa', '0917 890 123', 0, 'thuylinh', teamNorth, 'DA001', 'waiting', 'normal', 90, 'Anh gửi hồ sơ qua email rồi nhé'],
    ['Đặng Thanh Hà', '0918 901 234', 0, 'quocbao', teamNorth, 'DA004', 'consulting', 'high', 25, 'Mình muốn đổi lịch phỏng vấn sang chiều thứ 4'],
    ['Bùi Minh Quân', '0919 012 345', 1, 'hoangnam', teamSouth, 'DA002', 'closed', 'low', 600, 'Cảm ơn anh, để em suy nghĩ thêm'],
    ['Ngô Thị Bích', '0920 123 456', 0, 'thuylinh', teamNorth, 'DA005', 'hired', 'normal', 240, 'Em bắt đầu 20/12 đúng không chị?'],
    ['Trịnh Văn Lâm', '0921 234 567', 2, 'hoangnam', teamNorth, 'DA001', 'consulting', 'normal', 15, 'Ca ngày có được tăng ca không ạ?'],
    ['Lý Thị Nga', '0922 345 678', 0, 'hoangnam', teamSouth, 'DA003', 'new', 'normal', 8, 'Mình ở quận 4, đi lại có hỗ trợ không?'],
    ['Phan Văn Tú', '0923 456 789', 1, 'quocbao', teamSouth, 'DA002', 'waiting', 'normal', 120, 'Anh ơi bên mình có hỗ trợ ký túc xá không?'],
    ['Đinh Thị Hạnh', '0924 567 890', 0, 'thuylinh', teamNorth, 'DA004', 'scheduled', 'high', 30, 'Chiều 16h em qua được ạ'],
    ['Cao Văn Sơn', '0925 678 901', 2, 'hoangnam', teamNorth, 'DA001', 'waiting', 'normal', 300, 'Số này không liên lạc được'],
    ['Mai Thị Yến', '0926 789 012', 0, 'thuylinh', teamSouth, 'DA005', 'consulting', 'normal', 6, 'Mình phỏng vấn online qua đâu ạ?'],
    ['Tạ Quang Huy', '0927 890 123', 1, 'ctvlan', teamNorth, 'DA001', 'consulting', 'low', 1440, 'Em cảm ơn anh chị đã hỗ trợ'],
    ['Nguyễn Văn Phúc', '0928 901 234', 2, 'quocbao', teamSouth, 'DA006', 'hired', 'normal', 4320, 'Đã ký hợp đồng, cảm ơn'],
    ['Trương Thị Kim', '0929 012 345', 1, 'hoangnam', teamSouth, 'DA002', 'waiting', 'normal', 60, 'Xe đưa đón đón ở đâu ạ?'],
    ['Hồ Văn Nam', '0930 123 456', 3, 'thuylinh', teamNorth, 'DA005', 'new', 'normal', 1, 'Cho mình xin thông tin vị trí CSKH'],
    ['Lê Thị Thảo', '0931 234 567', 2, 'hoangnam', teamSouth, 'DA003', 'spam', 'low', 2000, 'Spam tin nhắn quảng cáo'],
  ];

  const msgTemplates = {
    inbound: [
      'Em chào anh/chị ạ',
      'Cho em hỏi mức lương vị trí này bao nhiêu ạ?',
      'Bên mình còn tuyển không ạ?',
      'Em muốn nộp hồ sơ thì cần giấy tờ gì ạ?',
      'Ca làm việc bắt đầu mấy giờ ạ?',
      'Có hỗ trợ chỗ ở không anh/chị?',
    ],
    outbound: [
      'Chào bạn, cảm ơn bạn đã quan tâm. Mình gửi bạn thông tin dự án nhé.',
      'Bạn cho mình xin họ tên và năm sinh để mình tạo hồ sơ nhé.',
      'Mức lương khởi điểm 8–12 triệu, có tăng ca và phụ cấp chuyên cần bạn ạ.',
      'Bên mình có xe đưa đón và hỗ trợ ăn ca. Bạn sắp xếp qua văn phòng được ngày nào?',
      'Mình đã ghi nhận, bạn kiểm tra lại thông tin giúp mình nhé.',
      'Cảm ơn bạn, hẹn gặp bạn tại buổi phỏng vấn.',
    ],
  };

  convSpec.forEach(([name, phone, accIdx, rec, team, proj, status, priority, minutesAgo, preview], idx) => {
    const account = accounts[accIdx % accounts.length];
    const spreadDays = (idx * 3) % 27;
    const base = minutesAgo + spreadDays * 1440;
    run(
      'INSERT INTO contacts (channel_account_id, external_id, display_name, phone, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [account.id, `ext_${1000 + idx}`, name, phone, COLORS[idx % COLORS.length], nowIso(minutesAgo + 240)],
    );
    const contactId = get('SELECT last_insert_rowid() AS id').id;
    const code = `GC-${String(1001 + idx)}`;
    run(
      `INSERT INTO conversations (code, channel_account_id, contact_id, assigned_employee_id, team_id, project_id, status, priority,
        visibility_scope, subject, last_message_preview, last_message_at, unread_count, first_response_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?)`,
      [code, account.id, contactId, empId[rec], team, projectId[proj], status, priority, `Tư vấn ${proj}`, preview,
        nowIso(base), idx % 4, nowIso(base + 180), nowIso(base + 240), nowIso(base)],
    );
    const convId = get('SELECT last_insert_rowid() AS id').id;

    const count = 4 + (idx % 5);
    for (let i = count; i >= 1; i -= 1) {
      const inbound = i % 2 === 0;
      const pool = inbound ? msgTemplates.inbound : msgTemplates.outbound;
      const content = i === 1 ? preview : pool[(idx + i) % pool.length];
      run(
        `INSERT INTO messages (conversation_id, external_message_id, direction, sender_type, sender_id, sender_name, content, status, sent_at, created_at, created_by, ai_generated)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'delivered', ?, ?, ?, ?)`,
        [
          convId,
          `msg_${idx}_${i}`,
          inbound ? 'inbound' : 'outbound',
          inbound ? 'contact' : 'employee',
          inbound ? contactId : empId[rec],
          inbound ? name : null,
          content,
          nowIso(base + (i - 1) * 6),
          nowIso(base + (i - 1) * 6),
          inbound ? null : userIds[0],
          !inbound && i === 2 ? 1 : 0,
        ],
      );
    }

    run(
      'INSERT INTO conversation_assignments (conversation_id, from_employee_id, to_employee_id, by_user_id, by_name, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [convId, null, empId[rec], userIds[2], 'Lê Quang Dũng', 'Phân công theo địa bàn', nowIso(base + 230)],
    );

    if (idx % 3 === 0) {
      const tag = all('SELECT id FROM tags ORDER BY id')[idx % 5];
      run('INSERT OR IGNORE INTO conversation_tags (conversation_id, tag_id) VALUES (?, ?)', [convId, tag.id]);
    }
    if (idx % 4 === 0) {
      run(
        'INSERT INTO conversation_notes (conversation_id, author_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)',
        [convId, userIds[3], 'Phạm Thùy Linh', 'Ứng viên có kinh nghiệm 2 năm, ưu tiên xếp phỏng vấn sớm.', nowIso(base + 130)],
      );
    }
  });

  /* --------------------------- Nội dung ------------------------- */
  run('INSERT INTO campaigns (name, project_id, goal, start_date, end_date, status, budget, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['Tuyển gấp 120 CN KCN Quế Võ', projectId.DA001, 'Tuyển đủ 120 lao động trước Tết', dayIso(-20), dayIso(30), 'active', 25000000, nowIso(60 * 24 * 20), userIds[0]]);
  run('INSERT INTO campaigns (name, project_id, goal, start_date, end_date, status, budget, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['Chiến dịch may Sóng Thần', projectId.DA002, '200 công nhân may', dayIso(-10), dayIso(45), 'active', 18000000, nowIso(60 * 24 * 10), userIds[0]]);
  const camp1 = get('SELECT id FROM campaigns WHERE name LIKE ?', ['Tuyển gấp%']).id;

  const contents = [
    ['Tuyển 120 công nhân lắp ráp điện tử – Thu nhập 8–12 triệu', 'Mô tả công việc chi tiết cho dự án DA001...', 'facebook', 'published', 'DA001', camp1, 'maianh', -2],
    ['[Zalo] Cần tuyển gấp công nhân may – bao ăn ở', 'Nội dung đăng Zalo OA...', 'zalo', 'approved', 'DA002', null, 'maianh', 1],
    ['Video ngắn: 1 ngày làm việc tại nhà máy', 'Kịch bản video 45 giây...', 'tiktok', 'pending', 'DA001', camp1, 'maianh', 3],
    ['Bài đăng: Pha chế part-time quận 1', 'Nội dung tuyển pha chế...', 'facebook', 'draft', 'DA003', null, 'admin', null],
    ['[Telegram] Thông báo tuyển dụng tháng 12', 'Nội dung gửi nhóm ứng viên...', 'telegram', 'scheduled', 'DA005', null, 'maianh', 2],
  ];
  contents.forEach(([title, body, platform, status, proj, camp, creator, scheduled]) => {
    run(
      `INSERT INTO content_items (title, body, platform, approval_status, project_id, campaign_id, created_by, created_by_name, approved_by, approved_at, scheduled_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, body, platform, status, projectId[proj], camp, userIds[5], 'Vũ Mai Anh', status === 'draft' ? null : userIds[1], status === 'draft' ? null : nowIso(60 * 5), scheduled ? nowIso(-scheduled * 1440) : null, nowIso(60 * 24 * 4), nowIso(60 * 2)],
    );
  });

  run('INSERT INTO approval_requests (type, resource_type, resource_id, title, summary, requested_by, requested_by_name, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['content_publish', 'content_item', '3', 'Duyệt video TikTok dự án DA001', 'Video 45 giây giới thiệu nhà máy, cần duyệt trước 17h hôm nay', userIds[5], 'Vũ Mai Anh', 'pending', nowIso(120)]);
  run('INSERT INTO approval_requests (type, resource_type, resource_id, title, summary, requested_by, requested_by_name, status, decided_by, decided_by_name, decided_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['payroll_rule', 'pay_rule_version', '2', 'Duyệt bảng lương v2.0 – DA001', 'Tăng lương cơ bản lên 5.000.000đ từ tháng 12', userIds[1], 'Trần Thu Hà', 'approved', userIds[0], 'Nguyễn Minh Khôi', nowIso(60 * 24 * 4), nowIso(60 * 24 * 5)]);

  /* ----------------------------- AI ---------------------------- */
  run('INSERT INTO ai_providers (code, name, adapter, base_url, status, config) VALUES (?, ?, ?, ?, ?, ?)',
    ['mock', 'GopChat Mock (nội bộ)', 'mock', '', 'active', JSON.stringify({ note: 'Sinh câu trả lời mẫu, không gọi internet. Dùng để chạy thử.' })]);
  run('INSERT INTO ai_providers (code, name, adapter, base_url, status, config) VALUES (?, ?, ?, ?, ?, ?)',
    ['openai', 'OpenAI', 'openai', 'https://api.openai.com/v1', 'active', JSON.stringify({ models: ['gpt-4o-mini', 'gpt-4o'] })]);
  run('INSERT INTO ai_providers (code, name, adapter, base_url, status, config) VALUES (?, ?, ?, ?, ?, ?)',
    ['anthropic', 'Anthropic Claude', 'anthropic', 'https://api.anthropic.com/v1', 'active', JSON.stringify({ models: ['claude-sonnet-4-5', 'claude-haiku-4-5'] })]);
  run('INSERT INTO ai_providers (code, name, adapter, base_url, status, config) VALUES (?, ?, ?, ?, ?, ?)',
    ['ollama', 'Ollama (máy chủ nội bộ)', 'openai', 'http://127.0.0.1:11434/v1', 'active', JSON.stringify({ models: ['qwen2.5:7b', 'llama3.1:8b'] })]);

  const providerMock = get('SELECT id FROM ai_providers WHERE code = ?', ['mock']).id;
  run('INSERT INTO ai_model_configs (provider_id, model, label, max_tokens, temperature) VALUES (?, ?, ?, ?, ?)', [providerMock, 'gopchat-mock-1', 'Mô hình mẫu nội bộ', 512, 0.4]);

  run(
    `INSERT INTO ai_settings (id, mode, kill_switch, provider_id, model, confidence_threshold, business_hours, daily_budget, monthly_budget, language, tone, max_length, transfer_topics)
     VALUES (1, 'suggest', 0, ?, 'gopchat-mock-1', 0.7, '08:00-17:30', 200000, 4000000, 'vi', 'thân thiện, chuyên nghiệp, xưng "em" gọi "anh/chị"', 220, ?)`,
    [providerMock, JSON.stringify(['Khiếu nại lương', 'Đòi hoàn tiền', 'Vấn đề pháp lý', 'Thông tin cá nhân nhạy cảm'])],
  );

  const agents = [
    ['master', 'AI Master', 'Điều phối & lập kế hoạch', 'Ban điều hành', 'Nhận mục tiêu, phân rã nhiệm vụ, chọn Agent phù hợp, kiểm tra đầu ra.', 'Bạn là AI Master của GopChat. Nhiệm vụ: phân rã mục tiêu thành nhiệm vụ nhỏ, chỉ định agent phù hợp, KHÔNG tự thực hiện hành động ra bên ngoài.', 'task.read,task.assign,report.read', 2],
    ['inbox_triage', 'Inbox Triage', 'Phân loại hội thoại', 'Tư vấn', 'Gắn nhãn, phân loại ưu tiên, phát hiện hội thoại cần người thật.', 'Bạn là chuyên viên phân loại hội thoại. Chỉ đọc hội thoại được phân công, gắn nhãn và đề xuất ưu tiên.', 'conversation.read,tag.write', 1],
    ['recruitment_consultant', 'Recruitment Consultant', 'Soạn câu trả lời tuyển dụng', 'Tư vấn', 'Soạn nháp trả lời ứng viên dựa trên FAQ và dữ liệu dự án đã công bố.', 'Bạn là tư vấn viên tuyển dụng. Chỉ dùng dữ liệu dự án được cung cấp. Không hứa mức lương ngoài dữ liệu. Nếu thiếu thông tin, hỏi lại nhân viên.', 'conversation.read,draft.write', 2],
    ['content_writer', 'Content Writer', 'Viết nội dung tuyển dụng', 'Marketing', 'Tạo bài đăng đa nền tảng từ dữ liệu dự án.', 'Bạn là copywriter tuyển dụng. Viết nội dung tiếng Việt, rõ ràng, trung thực, không phóng đại quyền lợi.', 'content.draft.write', 2],
    ['content_qa', 'Content QA', 'Kiểm tra nội dung', 'Marketing', 'Kiểm tra chính tả, tính nhất quán, rủi ro tuyên bố sai.', 'Bạn là QA nội dung. Chỉ ra lỗi và rủi ro, không tự đăng bài.', 'content.read', 1],
    ['candidate_extractor', 'Candidate Extractor', 'Trích xuất dữ liệu ứng viên', 'Tư vấn', 'Trích xuất họ tên, SĐT, khu vực, dự án quan tâm từ hội thoại được phân công.', 'Bạn trích xuất dữ liệu ứng viên từ hội thoại được phân công. Không suy đoán thông tin nhạy cảm.', 'conversation.read,candidate.draft.write', 2],
    ['analytics_agent', 'Analytics Agent', 'Báo cáo số liệu', 'Dữ liệu', 'Tổng hợp KPI, thời gian phản hồi, tỷ lệ chuyển đổi.', 'Bạn là chuyên viên phân tích. Chỉ dùng dữ liệu tổng hợp được cấp quyền, nêu rõ nguồn.', 'report.read', 1],
    ['security_monitor', 'Security Monitor', 'Cảnh báo bất thường', 'Vận hành', 'Phát hiện đăng nhập bất thường, truy cập dữ liệu hàng loạt.', 'Bạn giám sát metadata và log. Không đọc nội dung hội thoại không cần thiết.', 'audit.read', 1],
  ];
  agents.forEach(([code, name, role, dept, desc, prompt, tools, level]) => {
    run(
      'INSERT INTO ai_agent_definitions (code, name, role, department, description, prompt, tools, level, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [code, name, role, dept, desc, prompt, tools, level, 'active'],
    );
  });

  const tasks = [
    ['TASK-1001', 'Soạn bộ 5 bài đăng tuyển CN Quế Võ', 'Tạo 5 biến thể nội dung cho Facebook/Zalo/TikTok, mỗi bài 150–250 từ.', 'high', 'agent', 3, null, 'in_progress', 2, 'Đúng mô tả dự án, không hứa lương ngoài bảng', 500000, 120000],
    ['TASK-1002', 'Phân loại 20 hội thoại mới', 'Gắn nhãn ưu tiên và trạng thái cho các hội thoại chưa xử lý.', 'normal', 'agent', 2, null, 'pending', 1, 'Đúng 20 hội thoại, không bỏ sót', 150000, 0],
    ['TASK-1003', 'Tổng hợp báo cáo tuần 50', 'Báo cáo số hội thoại theo kênh, thời gian phản hồi đầu tiên, tỷ lệ chuyển đổi.', 'normal', 'agent', 7, null, 'review', 1, 'Có số liệu và nguồn', 200000, 45000],
    ['TASK-1004', 'Trích xuất ứng viên từ 15 hội thoại', 'Trích xuất họ tên, SĐT, khu vực, dự án quan tâm.', 'high', 'agent', 6, null, 'done', -1, 'Không suy đoán dữ liệu nhạy cảm', 180000, 60000],
    ['TASK-1005', 'Kiểm tra nội dung video TikTok', 'Soát kịch bản 45 giây trước khi duyệt.', 'normal', 'human', null, 5, 'pending', 0, 'Không có tuyên bố sai về thu nhập', 0, 0],
  ];
  tasks.forEach(([code, title, desc, priority, assigneeType, agentId, agentIdAlt, status, dueDays, criteria, budget, cost]) => {
    const agentRow = agentId ? get('SELECT id FROM ai_agent_definitions WHERE id = ?', [agentId]) : null;
    run(
      `INSERT INTO ai_tasks (code, title, description, priority, assignee_type, assignee_id, agent_id, status, due_at, acceptance_criteria, budget, cost, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, title, desc, priority, assigneeType, assigneeType === 'human' ? userIds[1] : null, agentRow?.id || agentIdAlt || null, status, dayIso(dueDays), criteria, budget, cost, userIds[0], nowIso(60 * 24 * 3), nowIso(60)],
    );
    const tid = get('SELECT id FROM ai_tasks WHERE code = ?', [code]).id;
    run('INSERT INTO ai_task_events (task_id, type, message, created_by_name, created_at) VALUES (?, ?, ?, ?, ?)', [tid, 'created', 'Tạo nhiệm vụ', 'Nguyễn Minh Khôi', nowIso(60 * 24 * 3)]);
    if (status !== 'pending') {
      run('INSERT INTO ai_task_events (task_id, type, message, created_by_name, created_at) VALUES (?, ?, ?, ?, ?)', [tid, 'progress', 'Agent bắt đầu xử lý', agentRow?.name || 'Hệ thống', nowIso(60 * 20)]);
    }
    if (status === 'done' || status === 'review') {
      run('INSERT INTO ai_task_events (task_id, type, message, created_by_name, created_at) VALUES (?, ?, ?, ?, ?)', [tid, 'result', 'Hoàn thành, chờ kiểm tra đầu ra', agentRow?.name || 'Hệ thống', nowIso(60 * 2)]);
    }
  });

  const policies = [
    ['Gửi tin nhắn ra ngoài', 'global', 'message.send', 1, 200],
    ['Đăng bài lên kênh xã hội', 'global', 'content.publish', 1, 20],
    ['Thay đổi bảng lương', 'global', 'payroll.update', 1, 0],
    ['Cấp quyền người dùng', 'global', 'user.grant', 1, 0],
    ['Xóa dữ liệu', 'global', 'data.delete', 1, 0],
    ['Chi tiền / hoàn tiền', 'global', 'payment.create', 1, 0],
  ];
  policies.forEach(([name, scope, action, approval, limit]) => {
    run('INSERT INTO ai_policies (name, scope, action, requires_approval, daily_limit, enabled) VALUES (?, ?, ?, ?, ?, 1)', [name, scope, action, approval, limit]);
  });

  run('INSERT INTO ai_knowledge_sources (project_id, title, type, content) VALUES (?, ?, ?, ?)',
    [projectId.DA001, 'FAQ dự án Công nhân lắp ráp điện tử', 'faq', 'Hỏi: Lương bao nhiêu? Đáp: 8–12 triệu tùy ca và tăng ca.\nHỏi: Có xe đưa đón không? Đáp: Có, tuyến Hà Nội – Bắc Ninh.\nHỏi: Có hỗ trợ ăn ca không? Đáp: Có 30.000đ/ngày.']);
  run('INSERT INTO ai_knowledge_sources (project_id, title, type, content) VALUES (?, ?, ?, ?)',
    [projectId.DA002, 'FAQ dự án may Sóng Thần', 'faq', 'Hỏi: Có ký túc xá không? Đáp: Có, miễn phí 2 tháng đầu.\nHỏi: Lương ca đêm? Đáp: Cao hơn ca ngày 30%.']);

  run('INSERT INTO ai_usage_log (user_id, conversation_id, mode, provider, model, tokens_in, tokens_out, cost, latency_ms, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [userIds[3], 1, 'suggest', 'mock', 'gopchat-mock-1', 820, 145, 180, 640, 'ok', nowIso(30)]);
  run('INSERT INTO ai_usage_log (user_id, conversation_id, mode, provider, model, tokens_in, tokens_out, cost, latency_ms, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [userIds[4], 3, 'suggest', 'mock', 'gopchat-mock-1', 640, 132, 140, 520, 'ok', nowIso(180)]);
  run('INSERT INTO ai_usage_log (user_id, conversation_id, mode, provider, model, tokens_in, tokens_out, cost, latency_ms, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [userIds[3], 5, 'auto', 'mock', 'gopchat-mock-1', 410, 98, 90, 380, 'ok', nowIso(600)]);

  /* ------------------------ Thông báo / cài đặt ------------------ */
  run('INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userIds[3], 'conversation', 'Hội thoại mới được phân công', 'Bạn được phân công hội thoại GC-1001 (Nguyễn Thị Hồng)', '/inbox/1', nowIso(12)]);
  run('INSERT INTO notifications (user_id, type, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [userIds[0], 'approval', '2 yêu cầu chờ duyệt', 'Nội dung TikTok và bảng lương v2.0 đang chờ bạn duyệt', '/approvals', nowIso(90)]);

  const settingsSeed = {
    company_name: 'GopChat',
    company_domain: 'gopchat.ap.vn',
    timezone: 'Asia/Ho_Chi_Minh',
    locale: 'vi-VN',
    brand_color: '#6366f1',
    working_hours: '08:00-17:30',
    data_retention_days: 730,
    mfa_required_for_admin: true,
    session_timeout_minutes: 10080,
    backup_schedule: '02:00',
    setup_completed: true,
  };
  Object.entries(settingsSeed).forEach(([k, v]) => {
    run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, JSON.stringify(v)]);
  });
});

console.log('✓ Seed hoàn tất.');
console.log('  Tài khoản demo (mật khẩu chung: ' + DEMO_PASSWORD + ')');
console.log('   · owner@gopchat.vn     – Chủ hệ thống (toàn quyền)');
console.log('   · admin@gopchat.vn     – Quản trị viên');
console.log('   · manager@gopchat.vn   – Quản lý');
console.log('   · thuylinh@gopchat.vn  – Nhân viên tư vấn');
console.log('   · maianh@gopchat.vn    – Nhân viên nội dung');
console.log('   · ctvlan@gopchat.vn    – Cộng tác viên');
