import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { authRequired, requirePermission } from '../lib/auth.js';
import { ok, fail, asyncHandler, clientIp, sanitizeText } from '../lib/http.js';
import { generateReply } from '../services/ai.js';

const router = Router();
router.use(authRequired);

const STATUS_LABEL = {
  draft: 'Nháp',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  scheduled: 'Đã lên lịch',
  published: 'Đã đăng',
  failed: 'Lỗi',
};

/* ============================== Chiến dịch =============================== */
router.get('/campaigns', requirePermission('content.view'), (req, res) => {
  const rows = all(
    `SELECT cp.*, p.name AS project_name, e.full_name AS owner_name,
            (SELECT COUNT(*) FROM content_items ci WHERE ci.campaign_id = cp.id) AS content_count
     FROM campaigns cp LEFT JOIN projects p ON p.id = cp.project_id LEFT JOIN employees e ON e.id = cp.created_by
     ORDER BY cp.id DESC`,
  );
  return ok(res, { campaigns: rows, statuses: Object.entries(STATUS_LABEL).map(([code, label]) => ({ code, label })) });
});

router.post('/campaigns', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return fail(res, 400, 'Vui lòng nhập tên chiến dịch.');
  const r = run(
    'INSERT INTO campaigns (name, project_id, goal, start_date, end_date, status, budget, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [b.name, b.project_id || null, b.goal || null, b.start_date || null, b.end_date || null, b.status || 'draft', Number(b.budget || 0), req.user.id],
  );
  audit(req.user, 'campaign.created', 'campaign', r.lastInsertRowid, clientIp(req), { name: b.name });
  return ok(res, { message: 'Đã tạo chiến dịch.', campaign: get('SELECT * FROM campaigns WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/campaigns/:id', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const campaign = get('SELECT * FROM campaigns WHERE id = ?', [req.params.id]);
  if (!campaign) return fail(res, 404, 'Không tìm thấy chiến dịch.');
  run(
    `UPDATE campaigns SET name = COALESCE(?, name), goal = COALESCE(?, goal), start_date = COALESCE(?, start_date),
      end_date = COALESCE(?, end_date), status = COALESCE(?, status), budget = COALESCE(?, budget), project_id = COALESCE(?, project_id) WHERE id = ?`,
    [b.name || null, b.goal || null, b.start_date || null, b.end_date || null, b.status || null, b.budget ?? null, b.project_id || null, campaign.id],
  );
  return ok(res, { message: 'Đã cập nhật chiến dịch.', campaign: get('SELECT * FROM campaigns WHERE id = ?', [campaign.id]) });
}));

/* =============================== Nội dung ================================ */
router.get('/items', requirePermission('content.view'), (req, res) => {
  const where = ['1 = 1'];
  const params = [];
  const { search, status, platform, project_id: projectId, campaign_id: campaignId } = req.query;
  if (search) { where.push('(ci.title LIKE ? OR ci.body LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
  if (status) { where.push('ci.approval_status = ?'); params.push(status); }
  if (platform) { where.push('ci.platform = ?'); params.push(platform); }
  if (projectId) { where.push('ci.project_id = ?'); params.push(Number(projectId)); }
  if (campaignId) { where.push('ci.campaign_id = ?'); params.push(Number(campaignId)); }

  const rows = all(
    `SELECT ci.*, p.name AS project_name, cp.name AS campaign_name, e.full_name AS approved_by_name
     FROM content_items ci LEFT JOIN projects p ON p.id = ci.project_id LEFT JOIN campaigns cp ON cp.id = ci.campaign_id
     LEFT JOIN employees e ON e.id = ci.approved_by WHERE ${where.join(' AND ')} ORDER BY ci.id DESC LIMIT 200`,
    params,
  );
  const stats = all('SELECT approval_status, COUNT(*) AS total FROM content_items GROUP BY approval_status');
  return ok(res, {
    items: rows,
    stats: Object.fromEntries(stats.map((s) => [s.approval_status, s.total])),
    statuses: Object.entries(STATUS_LABEL).map(([code, label]) => ({ code, label })),
    platforms: [{ code: 'facebook', label: 'Facebook' }, { code: 'zalo', label: 'Zalo OA' }, { code: 'tiktok', label: 'TikTok' }, { code: 'telegram', label: 'Telegram' }],
  });
});

router.get('/items/:id', requirePermission('content.view'), (req, res) => {
  const item = get(
    `SELECT ci.*, p.name AS project_name, cp.name AS campaign_name FROM content_items ci
     LEFT JOIN projects p ON p.id = ci.project_id LEFT JOIN campaigns cp ON cp.id = ci.campaign_id WHERE ci.id = ?`,
    [req.params.id],
  );
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  return ok(res, {
    item,
    variants: all('SELECT * FROM content_variants WHERE content_item_id = ? ORDER BY id', [item.id]),
    jobs: all('SELECT * FROM publishing_jobs WHERE content_item_id = ? ORDER BY id DESC', [item.id]),
    approvals: all(`SELECT * FROM approval_requests WHERE resource_type = 'content_item' AND resource_id = ? ORDER BY id DESC`, [String(item.id)]),
  });
});

router.post('/items', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.title) return fail(res, 400, 'Vui lòng nhập tiêu đề nội dung.');
  const r = run(
    `INSERT INTO content_items (title, body, media, project_id, campaign_id, platform, approval_status, created_by, created_by_name)
     VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
    [b.title, b.body || null, b.media || null, b.project_id || null, b.campaign_id || null, b.platform || 'facebook', req.user.id, req.user.full_name],
  );
  audit(req.user, 'content.created', 'content_item', r.lastInsertRowid, clientIp(req), { title: b.title });
  return ok(res, { message: 'Đã tạo nội dung nháp.', item: get('SELECT * FROM content_items WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/items/:id', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const item = get('SELECT * FROM content_items WHERE id = ?', [req.params.id]);
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  if (['published'].includes(item.approval_status) && !req.user.permissions.includes('content.approve')) {
    return fail(res, 403, 'Nội dung đã đăng, không thể sửa.');
  }
  const b = req.body || {};
  run(
    `UPDATE content_items SET title = COALESCE(?, title), body = COALESCE(?, body), media = COALESCE(?, media),
      platform = COALESCE(?, platform), project_id = COALESCE(?, project_id), campaign_id = COALESCE(?, campaign_id),
      scheduled_at = COALESCE(?, scheduled_at), updated_at = datetime('now') WHERE id = ?`,
    [b.title || null, b.body || null, b.media || null, b.platform || null, b.project_id || null, b.campaign_id || null, b.scheduled_at || null, item.id],
  );
  return ok(res, { message: 'Đã lưu nội dung.', item: get('SELECT * FROM content_items WHERE id = ?', [item.id]) });
}));

router.post('/items/:id/submit', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const item = get('SELECT * FROM content_items WHERE id = ?', [req.params.id]);
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  if (item.approval_status === 'pending') return fail(res, 400, 'Nội dung đang chờ duyệt.');
  run(`UPDATE content_items SET approval_status = 'pending', updated_at = datetime('now') WHERE id = ?`, [item.id]);
  run('INSERT INTO approval_requests (type, resource_type, resource_id, title, summary, requested_by, requested_by_name, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['content_publish', 'content_item', String(item.id), `Duyệt nội dung: ${item.title}`, (item.body || '').slice(0, 300), req.user.id, req.user.full_name, 'pending']);
  audit(req.user, 'content.submitted', 'content_item', item.id, clientIp(req));
  return ok(res, { message: 'Đã gửi duyệt.' });
}));

router.post('/items/:id/approve', requirePermission('content.approve'), asyncHandler(async (req, res) => {
  const item = get('SELECT * FROM content_items WHERE id = ?', [req.params.id]);
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  const decision = req.body?.decision === 'reject' ? 'rejected' : 'approved';
  run(`UPDATE content_items SET approval_status = ?, approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
    [decision, req.user.employee_id, item.id]);
  run(`UPDATE approval_requests SET status = ?, decided_by = ?, decided_by_name = ?, decided_at = datetime('now'), note = ? WHERE resource_type = 'content_item' AND resource_id = ? AND status = 'pending'`,
    [decision === 'approved' ? 'approved' : 'rejected', req.user.id, req.user.full_name, req.body?.note || null, String(item.id)]);
  audit(req.user, `content.${decision}`, 'content_item', item.id, clientIp(req), { note: req.body?.note });
  return ok(res, { message: decision === 'approved' ? 'Đã duyệt nội dung.' : 'Đã từ chối nội dung.' });
}));

router.post('/items/:id/schedule', requirePermission('content.publish'), asyncHandler(async (req, res) => {
  const item = get('SELECT * FROM content_items WHERE id = ?', [req.params.id]);
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  if (item.approval_status !== 'approved') return fail(res, 400, 'Chỉ có thể lên lịch cho nội dung đã duyệt.');
  const scheduledAt = req.body?.scheduled_at;
  if (!scheduledAt) return fail(res, 400, 'Vui lòng chọn thời gian đăng.');
  const accountId = req.body?.channel_account_id || get(`SELECT ca.id FROM channel_accounts ca JOIN channels ch ON ch.id = ca.channel_id WHERE ch.code = ? ORDER BY ca.id LIMIT 1`, [item.platform])?.id;
  run(`UPDATE content_items SET approval_status = 'scheduled', scheduled_at = ?, updated_at = datetime('now') WHERE id = ?`, [scheduledAt, item.id]);
  const r = run('INSERT INTO publishing_jobs (content_item_id, channel_account_id, scheduled_at, status) VALUES (?, ?, ?, ?)',
    [item.id, accountId || null, scheduledAt, 'queued']);
  audit(req.user, 'content.scheduled', 'content_item', item.id, clientIp(req), { scheduledAt });
  return ok(res, { message: 'Đã lên lịch đăng.', job: get('SELECT * FROM publishing_jobs WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.post('/items/:id/variants/generate', requirePermission('content.create'), asyncHandler(async (req, res) => {
  const item = get('SELECT * FROM content_items WHERE id = ?', [req.params.id]);
  if (!item) return fail(res, 404, 'Không tìm thấy nội dung.');
  const project = item.project_id ? get('SELECT * FROM projects WHERE id = ?', [item.project_id]) : null;
  const platform = req.body?.platform || 'facebook';

  const prompt = `Viết một biến thể nội dung tuyển dụng cho ${platform}.
Dự án: ${project?.name || item.title}
Địa điểm: ${project?.location || 'đang cập nhật'}
Lương: ${project?.salary_range || 'thỏa thuận'}
Ca làm: ${project?.shift || 'đang cập nhật'}
Nội dung gốc: ${item.body || ''}
Yêu cầu: tiếng Việt, 150–220 từ, có CTA rõ ràng, không hứa hẹn ngoài dữ liệu.`;

  const result = await generateReply({
    conversation: { id: null, project_id: item.project_id },
    messages: [{ direction: 'inbound', content: prompt }],
    user: req.user,
    mode: 'suggest',
  });
  if (!result.ok) return fail(res, 400, result.error, { code: result.code });

  const r = run('INSERT INTO content_variants (content_item_id, platform, body, status) VALUES (?, ?, ?, ?)',
    [item.id, platform, result.text, 'draft']);
  audit(req.user, 'content.variant_generated', 'content_item', item.id, clientIp(req), { platform, cost: result.cost });
  return ok(res, { message: 'Đã tạo biến thể nội dung.', variant: get('SELECT * FROM content_variants WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

/* =============================== Lịch nội dung =========================== */
router.get('/calendar', requirePermission('content.view'), (req, res) => {
  const from = req.query.from || new Date().toISOString().slice(0, 8) + '01';
  const to = req.query.to || new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const items = all(
    `SELECT ci.id, ci.title, ci.platform, ci.approval_status, ci.scheduled_at, p.name AS project_name
     FROM content_items ci LEFT JOIN projects p ON p.id = ci.project_id
     WHERE ci.scheduled_at IS NOT NULL AND date(ci.scheduled_at) BETWEEN date(?) AND date(?) ORDER BY ci.scheduled_at`,
    [from, to],
  );
  const jobs = all(
    `SELECT pj.*, ci.title FROM publishing_jobs pj JOIN content_items ci ON ci.id = pj.content_item_id
     WHERE pj.scheduled_at IS NOT NULL AND date(pj.scheduled_at) BETWEEN date(?) AND date(?) ORDER BY pj.scheduled_at`,
    [from, to],
  );
  return ok(res, { from, to, items, jobs });
});

/* ================================ Phê duyệt ============================== */
router.get('/approvals', requirePermission('content.approve'), (req, res) => {
  const rows = all(
    `SELECT ar.*, e.full_name AS decided_by_name FROM approval_requests ar LEFT JOIN employees e ON e.id = ar.decided_by
     WHERE ar.status = 'pending' OR ar.status IN ('approved', 'rejected') ORDER BY CASE ar.status WHEN 'pending' THEN 0 ELSE 1 END, ar.id DESC LIMIT 100`,
  );
  return ok(res, { approvals: rows, pending: rows.filter((r) => r.status === 'pending').length });
});

router.post('/approvals/:id/decide', requirePermission('content.approve'), asyncHandler(async (req, res) => {
  const request = get('SELECT * FROM approval_requests WHERE id = ?', [req.params.id]);
  if (!request) return fail(res, 404, 'Không tìm thấy yêu cầu.');
  if (request.status !== 'pending') return fail(res, 400, 'Yêu cầu này đã được xử lý.');
  const decision = req.body?.decision === 'reject' ? 'rejected' : 'approved';
  run(`UPDATE approval_requests SET status = ?, decided_by = ?, decided_by_name = ?, decided_at = datetime('now'), note = ? WHERE id = ?`,
    [decision, req.user.id, req.user.full_name, req.body?.note || null, request.id]);
  if (request.resource_type === 'content_item') {
    run(`UPDATE content_items SET approval_status = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ?`,
      [decision, req.user.employee_id, Number(request.resource_id)]);
  }
  audit(req.user, `approval.${decision}`, request.resource_type, request.resource_id, clientIp(req));
  return ok(res, { message: decision === 'approved' ? 'Đã phê duyệt.' : 'Đã từ chối.' });
}));

export default router;
