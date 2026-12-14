import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { authRequired, requirePermission, candidateScope, isManager, hasPermission } from '../lib/auth.js';
import { ok, fail, asyncHandler, parsePaging, clientIp, sanitizeText, evaluateFormula, toCsv } from '../lib/http.js';
import { PROJECT_STATUS, CANDIDATE_STATUS } from '../lib/rbac.js';

const router = Router();
router.use(authRequired);

/* ============================ Khách hàng ================================= */
router.get('/clients', requirePermission('project.view'), (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = all(
    `SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
     FROM clients c WHERE (? = '' OR c.name LIKE ? OR c.code LIKE ?) ORDER BY c.id DESC`,
    [search, `%${search}%`, `%${search}%`],
  );
  return ok(res, { clients: rows });
});

router.post('/clients', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 400, 'Vui lòng nhập tên khách hàng.');
  const code = b.code || `KH${String(get('SELECT COUNT(*) AS n FROM clients').n + 1).padStart(3, '0')}`;
  const r = run(
    `INSERT INTO clients (code, name, industry, contact_name, phone, email, address, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [code, b.name, b.industry || null, b.contact_name || null, b.phone || null, b.email || null, b.address || null, b.notes || null],
  );
  audit(req.user, 'client.created', 'client', r.lastInsertRowid, clientIp(req), { name: b.name });
  return ok(res, { message: 'Đã tạo khách hàng.', client: get('SELECT * FROM clients WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/clients/:id', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const client = get('SELECT * FROM clients WHERE id = ?', [req.params.id]);
  if (!client) return fail(res, 404, 'Không tìm thấy khách hàng.');
  run(
    `UPDATE clients SET name = COALESCE(?, name), industry = COALESCE(?, industry), contact_name = COALESCE(?, contact_name),
      phone = COALESCE(?, phone), email = COALESCE(?, email), address = COALESCE(?, address), status = COALESCE(?, status),
      notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?`,
    [b.name || null, b.industry || null, b.contact_name || null, b.phone || null, b.email || null, b.address || null, b.status || null, b.notes || null, client.id],
  );
  audit(req.user, 'client.updated', 'client', client.id, clientIp(req));
  return ok(res, { message: 'Đã cập nhật khách hàng.', client: get('SELECT * FROM clients WHERE id = ?', [client.id]) });
}));

/* =============================== Dự án =================================== */
router.get('/projects', requirePermission('project.view'), (req, res) => {
  const { limit, offset, page } = parsePaging(req, 20, 100);
  const where = ['1 = 1'];
  const params = [];
  const { search, status, client_id: clientId, owner } = req.query;
  if (search) {
    where.push('(p.name LIKE ? OR p.code LIKE ? OR p.location LIKE ?)');
    params.push(...Array(3).fill(`%${search}%`));
  }
  if (status) { where.push('p.status = ?'); params.push(status); }
  if (clientId) { where.push('p.client_id = ?'); params.push(Number(clientId)); }
  if (owner === 'me') { where.push('p.owner_employee_id = ?'); params.push(req.user.employee_id); }

  const whereSql = where.join(' AND ');
  const rows = all(
    `SELECT p.*, c.name AS client_name, e.full_name AS owner_name,
            (SELECT COUNT(*) FROM candidate_project_applications a WHERE a.project_id = p.id) AS application_count,
            (SELECT COUNT(*) FROM conversations cv WHERE cv.project_id = p.id) AS conversation_count
     FROM projects p LEFT JOIN clients c ON c.id = p.client_id LEFT JOIN employees e ON e.id = p.owner_employee_id
     WHERE ${whereSql} ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = get(`SELECT COUNT(*) AS n FROM projects p WHERE ${whereSql}`, params).n;
  const summary = get(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(headcount_target), 0) AS target,
            COALESCE(SUM(headcount_registered), 0) AS registered,
            COALESCE(SUM(headcount_confirmed), 0) AS confirmed,
            COALESCE(SUM(headcount_working), 0) AS working,
            COALESCE(SUM(CASE WHEN status = 'recruiting' THEN 1 ELSE 0 END), 0) AS recruiting
     FROM projects`,
  );
  return ok(res, {
    projects: rows,
    total, page, pages: Math.ceil(total / limit), summary,
    statuses: Object.entries(PROJECT_STATUS).map(([code, label]) => ({ code, label })),
  });
});

router.get('/projects/:id', requirePermission('project.view'), (req, res) => {
  const project = get(
    `SELECT p.*, c.name AS client_name, c.phone AS client_phone, c.contact_name AS client_contact, e.full_name AS owner_name
     FROM projects p LEFT JOIN clients c ON c.id = p.client_id LEFT JOIN employees e ON e.id = p.owner_employee_id WHERE p.id = ?`,
    [req.params.id],
  );
  if (!project) return fail(res, 404, 'Không tìm thấy dự án.');

  const payVersions = all('SELECT pv.*, e.full_name AS approved_by_name FROM pay_rule_versions pv LEFT JOIN employees e ON e.id = pv.approved_by WHERE pv.project_id = ? ORDER BY pv.effective_from DESC', [project.id])
    .map((v) => ({ ...v, components: all('SELECT * FROM pay_components WHERE pay_rule_version_id = ? ORDER BY sort_order', [v.id]) }));

  return ok(res, {
    project,
    positions: all('SELECT * FROM project_positions WHERE project_id = ? ORDER BY id', [project.id]),
    work_rules: all('SELECT * FROM project_work_rules WHERE project_id = ? ORDER BY id', [project.id]),
    pay_versions: payVersions,
    candidates: all(
      `SELECT cd.id, cd.code, cd.full_name, cd.phone, cd.status, cd.source, a.status AS application_status, e.full_name AS recruiter_name
       FROM candidate_project_applications a JOIN candidates cd ON cd.id = a.candidate_id
       LEFT JOIN employees e ON e.id = cd.recruiter_id WHERE a.project_id = ? ORDER BY a.id DESC LIMIT 100`,
      [project.id],
    ),
    conversations: all(
      `SELECT c.id, c.code, c.status, c.last_message_at, ct.display_name FROM conversations c LEFT JOIN contacts ct ON ct.id = c.contact_id
       WHERE c.project_id = ? ORDER BY c.last_message_at DESC LIMIT 50`,
      [project.id],
    ),
    knowledge: all('SELECT * FROM ai_knowledge_sources WHERE project_id = ? ORDER BY id', [project.id]),
    faq_stats: get(`SELECT COUNT(*) AS faq FROM ai_knowledge_sources WHERE project_id = ?`, [project.id]),
    statuses: Object.entries(PROJECT_STATUS).map(([code, label]) => ({ code, label })),
  });
});

router.post('/projects', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 400, 'Vui lòng nhập tên dự án.');
  const code = b.code || `DA${String(get('SELECT COUNT(*) AS n FROM projects').n + 1).padStart(3, '0')}`;
  if (get('SELECT id FROM projects WHERE code = ?', [code])) return fail(res, 409, 'Mã dự án đã tồn tại.');
  const r = run(
    `INSERT INTO projects (code, name, client_id, location, headcount_target, status, owner_employee_id, description, requirements,
      salary_range, shift, work_days, start_date, deadline, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [code, b.name, b.client_id || null, b.location || null, Number(b.headcount_target || 0), b.status || 'draft',
      b.owner_employee_id || req.user.employee_id || null, b.description || null, b.requirements || null,
      b.salary_range || null, b.shift || null, b.work_days || null, b.start_date || null, b.deadline || null, req.user.id],
  );
  audit(req.user, 'project.created', 'project', r.lastInsertRowid, clientIp(req), { name: b.name });
  return ok(res, { message: 'Đã tạo dự án.', project: get('SELECT * FROM projects WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/projects/:id', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  const project = get('SELECT * FROM projects WHERE id = ?', [req.params.id]);
  if (!project) return fail(res, 404, 'Không tìm thấy dự án.');
  const b = req.body || {};
  const fields = ['name', 'client_id', 'location', 'headcount_target', 'headcount_registered', 'headcount_confirmed',
    'headcount_hired', 'headcount_working', 'status', 'owner_employee_id', 'description', 'requirements',
    'salary_range', 'shift', 'work_days', 'start_date', 'deadline'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (b[f] !== undefined) { updates.push(`${f} = ?`); params.push(b[f] === '' ? null : b[f]); }
  }
  if (!updates.length) return ok(res, { message: 'Không có thay đổi.' });
  run(`UPDATE projects SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, project.id]);
  audit(req.user, 'project.updated', 'project', project.id, clientIp(req), Object.keys(b));
  return ok(res, { message: 'Đã cập nhật dự án.', project: get('SELECT * FROM projects WHERE id = ?', [project.id]) });
}));

router.post('/projects/:id/positions', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.title) return fail(res, 400, 'Vui lòng nhập tên vị trí.');
  const r = run(
    'INSERT INTO project_positions (project_id, title, quantity, salary_min, salary_max, requirements) VALUES (?, ?, ?, ?, ?, ?)',
    [req.params.id, b.title, Number(b.quantity || 1), b.salary_min || null, b.salary_max || null, b.requirements || null],
  );
  return ok(res, { message: 'Đã thêm vị trí.', position: get('SELECT * FROM project_positions WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.delete('/positions/:id', requirePermission('project.manage'), asyncHandler(async (req, res) => {
  run('DELETE FROM project_positions WHERE id = ?', [req.params.id]);
  return ok(res, { message: 'Đã xoá vị trí.' });
}));

/* ============================= Quy tắc lương ============================= */
router.post('/projects/:id/pay-rules', requirePermission('payroll.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.version || !b.effective_from) return fail(res, 400, 'Vui lòng nhập phiên bản và ngày hiệu lực.');
  run(`UPDATE pay_rule_versions SET status = 'archived', effective_to = ? WHERE project_id = ? AND status = 'active'`, [b.effective_from, req.params.id]);
  const r = run(
    `INSERT INTO pay_rule_versions (project_id, version, effective_from, effective_to, status, approved_by, approved_at, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.params.id, b.version, b.effective_from, b.effective_to || null, b.status || 'draft', b.approved_by || null,
      b.approved_by ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, b.note || null],
  );
  audit(req.user, 'payroll.version_created', 'pay_rule_version', r.lastInsertRowid, clientIp(req), { version: b.version });
  return ok(res, { message: 'Đã tạo phiên bản quy tắc lương.', pay_version: get('SELECT * FROM pay_rule_versions WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.post('/pay-rules/:id/components', requirePermission('payroll.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.formula) return fail(res, 400, 'Vui lòng nhập tên và công thức thành phần lương.');
  const version = get('SELECT * FROM pay_rule_versions WHERE id = ?', [req.params.id]);
  if (!version) return fail(res, 404, 'Không tìm thấy phiên bản quy tắc lương.');
  if (version.status === 'active' && !hasPermission(req.user, 'payroll.approve')) {
    return fail(res, 403, 'Phiên bản đang có hiệu lực. Cần quyền phê duyệt để sửa.');
  }
  const check = evaluateFormula(b.formula, { luong_cb: 5000000, ngay_cong: 26, luong_gio: 30000, gio_ot: 10 });
  if (!check.ok) return fail(res, 400, `Công thức không hợp lệ: ${check.error}`);
  const r = run(
    `INSERT INTO pay_components (pay_rule_version_id, code, name, type, formula, unit, condition_expr, description, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [version.id, b.code || b.name.slice(0, 12).toUpperCase().replace(/\s/g, '_'), b.name, b.type || 'earning',
      b.formula, b.unit || 'VND', b.condition || null, b.description || null, Number(b.sort_order || 0)],
  );
  audit(req.user, 'payroll.component_created', 'pay_component', r.lastInsertRowid, clientIp(req), { name: b.name });
  return ok(res, { message: 'Đã thêm thành phần lương.', component: get('SELECT * FROM pay_components WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/pay-components/:id', requirePermission('payroll.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const component = get('SELECT * FROM pay_components WHERE id = ?', [req.params.id]);
  if (!component) return fail(res, 404, 'Không tìm thấy thành phần lương.');
  if (b.formula) {
    const check = evaluateFormula(b.formula, { luong_cb: 5000000, ngay_cong: 26, luong_gio: 30000, gio_ot: 10 });
    if (!check.ok) return fail(res, 400, `Công thức không hợp lệ: ${check.error}`);
  }
  run(
    `UPDATE pay_components SET name = COALESCE(?, name), formula = COALESCE(?, formula), type = COALESCE(?, type),
      condition_expr = COALESCE(?, condition_expr), description = COALESCE(?, description), sort_order = COALESCE(?, sort_order) WHERE id = ?`,
    [b.name || null, b.formula || null, b.type || null, b.condition ?? null, b.description ?? null, b.sort_order ?? null, component.id],
  );
  audit(req.user, 'payroll.component_updated', 'pay_component', component.id, clientIp(req));
  return ok(res, { message: 'Đã cập nhật thành phần lương.', component: get('SELECT * FROM pay_components WHERE id = ?', [component.id]) });
}));

router.post('/pay-rules/:id/calculate', requirePermission('payroll.view'), asyncHandler(async (req, res) => {
  const version = get('SELECT * FROM pay_rule_versions WHERE id = ?', [req.params.id]);
  if (!version) return fail(res, 404, 'Không tìm thấy phiên bản quy tắc lương.');
  const components = all('SELECT * FROM pay_components WHERE pay_rule_version_id = ? ORDER BY sort_order', [version.id]);
  const vars = {
    luong_cb: Number(req.body?.luong_cb ?? 5000000),
    ngay_cong: Number(req.body?.ngay_cong ?? 26),
    luong_gio: Number(req.body?.luong_gio ?? 30000),
    gio_ot: Number(req.body?.gio_ot ?? 10),
  };
  const lines = components.map((c) => {
    let conditionMet = true;
    if (c.condition_expr && /[<>=]/.test(c.condition_expr)) {
      const expr = c.condition_expr
        .replace(/luong_cb/g, vars.luong_cb).replace(/ngay_cong/g, vars.ngay_cong)
        .replace(/luong_gio/g, vars.luong_gio).replace(/gio_ot/g, vars.gio_ot);
      try {
        // eslint-disable-next-line no-new-func
        conditionMet = Boolean(Function(`"use strict"; return (${expr});`)());
      } catch { conditionMet = true; }
    }
    const evalResult = evaluateFormula(c.formula, vars);
    const amount = evalResult.ok && conditionMet ? evalResult.value : 0;
    return { code: c.code, name: c.name, type: c.type, formula: c.formula, condition: c.condition_expr, condition_met: conditionMet, amount, error: evalResult.ok ? null : evalResult.error };
  });
  const gross = lines.filter((l) => l.type === 'earning').reduce((s, l) => s + l.amount, 0);
  const deductions = lines.filter((l) => l.type === 'deduction').reduce((s, l) => s + l.amount, 0);
  audit(req.user, 'payroll.calculated', 'pay_rule_version', version.id, clientIp(req), { gross, net: gross - deductions });
  return ok(res, {
    version: version.version,
    inputs: vars,
    lines,
    gross,
    deductions,
    net: gross - deductions,
    explanation: 'Bảng giải thích từng thành phần. Kết quả chỉ mang tính tham khảo, cần người có thẩm quyền phê duyệt trước khi chốt.',
  });
}));

/* ============================== Ứng viên ================================= */
router.get('/candidates', requirePermission('candidate.view'), (req, res) => {
  const { limit, offset, page } = parsePaging(req, 25, 100);
  const scope = candidateScope(req.user);
  const where = [scope.clause];
  const params = [...scope.params];
  const { search, status, project_id: projectId, recruiter, source } = req.query;
  if (search) {
    where.push('(cd.full_name LIKE ? OR cd.phone LIKE ? OR cd.code LIKE ? OR cd.email LIKE ?)');
    params.push(...Array(4).fill(`%${search}%`));
  }
  if (status) { where.push('cd.status = ?'); params.push(status); }
  if (projectId) {
    where.push('EXISTS (SELECT 1 FROM candidate_project_applications a WHERE a.candidate_id = cd.id AND a.project_id = ?)');
    params.push(Number(projectId));
  }
  if (recruiter) { where.push('cd.recruiter_id = ?'); params.push(Number(recruiter)); }
  if (source) { where.push('cd.source = ?'); params.push(source); }

  const whereSql = where.join(' AND ');
  const rows = all(
    `SELECT cd.*, e.full_name AS recruiter_name, p.name AS project_name,
            (SELECT COUNT(*) FROM candidate_activities ac WHERE ac.candidate_id = cd.id) AS activity_count
     FROM candidates cd LEFT JOIN employees e ON e.id = cd.recruiter_id LEFT JOIN projects p ON p.id = cd.project_interest_id
     WHERE ${whereSql} ORDER BY cd.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = get(`SELECT COUNT(*) AS n FROM candidates cd WHERE ${whereSql}`, params).n;
  const stats = all(`SELECT status, COUNT(*) AS total FROM candidates GROUP BY status`);
  return ok(res, {
    candidates: rows,
    total, page, pages: Math.ceil(total / limit),
    stats: Object.fromEntries(stats.map((s) => [s.status, s.total])),
    statuses: Object.entries(CANDIDATE_STATUS).map(([code, label]) => ({ code, label })),
  });
});

router.get('/candidates/duplicates', requirePermission('candidate.view'), (req, res) => {
  const rows = all(
    `SELECT phone, COUNT(*) AS total, GROUP_CONCAT(code || ':' || full_name, ' | ') AS items
     FROM candidates WHERE phone IS NOT NULL AND phone <> '' GROUP BY phone HAVING COUNT(*) > 1`,
  );
  return ok(res, { duplicates: rows });
});

router.get('/candidates/:id', requirePermission('candidate.view'), (req, res) => {
  const candidate = get(
    `SELECT cd.*, e.full_name AS recruiter_name, p.name AS project_name
     FROM candidates cd LEFT JOIN employees e ON e.id = cd.recruiter_id LEFT JOIN projects p ON p.id = cd.project_interest_id WHERE cd.id = ?`,
    [req.params.id],
  );
  if (!candidate) return fail(res, 404, 'Không tìm thấy ứng viên.');
  if (req.user.roles.includes('ctv') && candidate.recruiter_id !== req.user.employee_id) {
    return fail(res, 403, 'Bạn chỉ xem được ứng viên do mình giới thiệu.');
  }
  const canViewSensitive = hasPermission(req.user, 'candidate.view_sensitive') || isManager(req.user);
  return ok(res, {
    candidate: {
      ...candidate,
      dob: canViewSensitive ? candidate.dob : (candidate.dob ? '••/••/••••' : null),
    },
    applications: all(
      `SELECT a.*, p.name AS project_name, p.code AS project_code, e.full_name AS recruiter_name
       FROM candidate_project_applications a JOIN projects p ON p.id = a.project_id LEFT JOIN employees e ON e.id = a.recruiter_id
       WHERE a.candidate_id = ? ORDER BY a.id DESC`,
      [candidate.id],
    ),
    activities: all('SELECT * FROM candidate_activities WHERE candidate_id = ? ORDER BY id DESC LIMIT 100', [candidate.id]),
    consents: all('SELECT * FROM candidate_consents WHERE candidate_id = ? ORDER BY id DESC', [candidate.id]),
    conversations: all(
      `SELECT c.id, c.code, c.status, c.last_message_at FROM conversations c JOIN contacts ct ON ct.id = c.contact_id
       WHERE ct.phone = ? ORDER BY c.last_message_at DESC LIMIT 10`,
      [candidate.phone || ''],
    ),
    statuses: Object.entries(CANDIDATE_STATUS).map(([code, label]) => ({ code, label })),
  });
});

router.post('/candidates', requirePermission('candidate.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.full_name) return fail(res, 400, 'Vui lòng nhập họ tên ứng viên.');
  if (b.phone) {
    const dup = get('SELECT id, code, full_name FROM candidates WHERE phone = ?', [b.phone]);
    if (dup && !b.allow_duplicate) {
      return fail(res, 409, `Số điện thoại đã tồn tại ở hồ sơ ${dup.code} – ${dup.full_name}.`, { duplicate: dup });
    }
  }
  const code = b.code || `UV${String(get('SELECT COUNT(*) AS n FROM candidates').n + 1).padStart(4, '0')}`;
  const r = run(
    `INSERT INTO candidates (code, full_name, phone, email, area, source, project_interest_id, recruiter_id, status, dob, gender, notes, consent_status, consent_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [code, b.full_name, b.phone || null, b.email || null, b.area || null, b.source || null, b.project_interest_id || null,
      b.recruiter_id || req.user.employee_id || null, b.status || 'new', b.dob || null, b.gender || null, b.notes || null,
      b.consent_status || 'pending', b.consent_status === 'agreed' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, req.user.id],
  );
  if (b.project_interest_id) {
    run('INSERT OR IGNORE INTO candidate_project_applications (candidate_id, project_id, status, source, recruiter_id) VALUES (?, ?, ?, ?, ?)',
      [r.lastInsertRowid, b.project_interest_id, b.status || 'new', b.source || null, b.recruiter_id || req.user.employee_id || null]);
    run('UPDATE projects SET headcount_registered = headcount_registered + 1 WHERE id = ?', [b.project_interest_id]);
  }
  run('INSERT INTO candidate_activities (candidate_id, type, title, body, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)',
    [r.lastInsertRowid, 'created', 'Tạo hồ sơ', `Nguồn: ${b.source || 'chưa xác định'}`, req.user.id, req.user.full_name]);
  audit(req.user, 'candidate.created', 'candidate', r.lastInsertRowid, clientIp(req), { name: b.full_name });
  return ok(res, { message: 'Đã tạo hồ sơ ứng viên.', candidate: get('SELECT * FROM candidates WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/candidates/:id', requirePermission('candidate.manage'), asyncHandler(async (req, res) => {
  const candidate = get('SELECT * FROM candidates WHERE id = ?', [req.params.id]);
  if (!candidate) return fail(res, 404, 'Không tìm thấy ứng viên.');
  const b = req.body || {};
  const fields = ['full_name', 'phone', 'email', 'area', 'source', 'project_interest_id', 'recruiter_id', 'status', 'dob', 'gender', 'notes', 'consent_status'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (b[f] !== undefined) { updates.push(`${f} = ?`); params.push(b[f] === '' ? null : b[f]); }
  }
  if (!updates.length) return ok(res, { message: 'Không có thay đổi.' });
  run(`UPDATE candidates SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, candidate.id]);
  if (b.status && b.status !== candidate.status) {
    run('INSERT INTO candidate_activities (candidate_id, type, title, body, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)',
      [candidate.id, 'status', 'Đổi trạng thái', `${candidate.status} → ${b.status}`, req.user.id, req.user.full_name]);
    run('UPDATE candidate_project_applications SET status = ? WHERE candidate_id = ?', [b.status, candidate.id]);
    if (b.status === 'hired' && candidate.project_interest_id) {
      run('UPDATE projects SET headcount_confirmed = headcount_confirmed + 1 WHERE id = ?', [candidate.project_interest_id]);
    }
  }
  audit(req.user, 'candidate.updated', 'candidate', candidate.id, clientIp(req), Object.keys(b));
  return ok(res, { message: 'Đã cập nhật hồ sơ.', candidate: get('SELECT * FROM candidates WHERE id = ?', [candidate.id]) });
}));

router.post('/candidates/:id/activities', requirePermission('candidate.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.body && !b.title) return fail(res, 400, 'Vui lòng nhập nội dung ghi chú.');
  const r = run(
    'INSERT INTO candidate_activities (candidate_id, type, title, body, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)',
    [req.params.id, b.type || 'note', b.title || 'Ghi chú', sanitizeText(b.body, 4000), req.user.id, req.user.full_name],
  );
  return ok(res, { message: 'Đã thêm ghi chú.', activity: get('SELECT * FROM candidate_activities WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.post('/candidates/:id/consent', requirePermission('candidate.manage'), asyncHandler(async (req, res) => {
  run('UPDATE candidates SET consent_status = ?, consent_at = datetime(\'now\') WHERE id = ?', [req.body?.status || 'agreed', req.params.id]);
  const r = run('INSERT INTO candidate_consents (candidate_id, purpose, content_version) VALUES (?, ?, ?)',
    [req.params.id, req.body?.purpose || 'Xử lý hồ sơ ứng tuyển', req.body?.version || 'v1']);
  audit(req.user, 'candidate.consent_recorded', 'candidate', req.params.id, clientIp(req));
  return ok(res, { message: 'Đã ghi nhận đồng ý xử lý dữ liệu.', consent: get('SELECT * FROM candidate_consents WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.post('/candidates/:id/apply', requirePermission('candidate.manage'), asyncHandler(async (req, res) => {
  const { project_id: projectId, status = 'registered', note } = req.body || {};
  if (!projectId) return fail(res, 400, 'Thiếu dự án.');
  const exists = get('SELECT id FROM candidate_project_applications WHERE candidate_id = ? AND project_id = ?', [req.params.id, projectId]);
  if (exists) return fail(res, 409, 'Ứng viên đã có trong dự án này.');
  run('INSERT INTO candidate_project_applications (candidate_id, project_id, status, source, recruiter_id, note) VALUES (?, ?, ?, ?, ?, ?)',
    [req.params.id, projectId, status, req.body?.source || null, req.user.employee_id || null, note || null]);
  run('UPDATE projects SET headcount_registered = headcount_registered + 1 WHERE id = ?', [projectId]);
  audit(req.user, 'candidate.applied', 'candidate', req.params.id, clientIp(req), { projectId });
  return ok(res, { message: 'Đã thêm ứng viên vào dự án.' });
}));

router.get('/candidates/export/csv', requirePermission('report.export'), (req, res) => {
  const rows = all(`SELECT cd.*, e.full_name AS recruiter_name, p.name AS project_name FROM candidates cd
    LEFT JOIN employees e ON e.id = cd.recruiter_id LEFT JOIN projects p ON p.id = cd.project_interest_id ORDER BY cd.id DESC`);
  const csv = toCsv(rows, [
    { key: 'code', label: 'Mã' },
    { key: 'full_name', label: 'Họ tên' },
    { key: 'phone', label: 'Điện thoại' },
    { key: 'email', label: 'Email' },
    { key: 'area', label: 'Khu vực' },
    { key: 'project_name', label: 'Dự án' },
    { key: 'recruiter_name', label: 'Người phụ trách' },
    { key: 'status', label: 'Trạng thái', value: (r) => CANDIDATE_STATUS[r.status] || r.status },
    { key: 'source', label: 'Nguồn' },
    { key: 'created_at', label: 'Ngày tạo' },
  ]);
  audit(req.user, 'candidate.exported', 'candidate', null, clientIp(req), { count: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="gopchat-ung-vien.csv"');
  return res.send(csv);
});

/* =============================== CTV / Hoa hồng ========================== */
router.get('/referrers', requirePermission('report.view'), (req, res) => {
  const rows = all(
    `SELECT r.*, (SELECT COUNT(*) FROM referral_commissions rc WHERE rc.referrer_id = r.id) AS case_count,
            (SELECT COALESCE(SUM(amount), 0) FROM referral_commissions rc WHERE rc.referrer_id = r.id AND rc.status = 'approved') AS approved_amount
     FROM referrers r ORDER BY r.id DESC`,
  );
  return ok(res, { referrers: rows, commissions: all('SELECT * FROM referral_commissions ORDER BY id DESC LIMIT 100') });
});

router.post('/referrers', requirePermission('employee.manage'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 400, 'Vui lòng nhập tên CTV.');
  const code = b.code || `CTV-${String(get('SELECT COUNT(*) AS n FROM referrers').n + 1).padStart(3, '0')}`;
  const r = run('INSERT INTO referrers (user_id, name, phone, code, commission_rate) VALUES (?, ?, ?, ?, ?)',
    [b.user_id || null, b.name, b.phone || null, code, Number(b.commission_rate || 0)]);
  return ok(res, { message: 'Đã thêm cộng tác viên.', referrer: get('SELECT * FROM referrers WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

export default router;
