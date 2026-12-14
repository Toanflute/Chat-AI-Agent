import { Router } from 'express';
import { all, get, run } from '../db.js';
import { authRequired, requirePermission, conversationScope } from '../lib/auth.js';
import { ok, clientIp, toCsv } from '../lib/http.js';
import { audit } from '../db.js';
import { CONVERSATION_STATUS, CANDIDATE_STATUS, PROJECT_STATUS } from '../lib/rbac.js';

const router = Router();
router.use(authRequired);

const range = (req) => {
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const from = req.query.from || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  return { from, to };
};

/* =============================== Tổng quan =============================== */
router.get('/dashboard', requirePermission('dashboard.view'), (req, res) => {
  const scope = conversationScope(req.user);
  const { from, to } = range(req);

  const convStats = get(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN c.status = 'new' THEN 1 ELSE 0 END), 0) AS new_count,
            COALESCE(SUM(CASE WHEN c.status = 'consulting' THEN 1 ELSE 0 END), 0) AS consulting_count,
            COALESCE(SUM(CASE WHEN c.status = 'waiting' THEN 1 ELSE 0 END), 0) AS waiting_count,
            COALESCE(SUM(CASE WHEN c.status = 'hired' THEN 1 ELSE 0 END), 0) AS hired_count,
            COALESCE(SUM(CASE WHEN c.status = 'closed' THEN 1 ELSE 0 END), 0) AS closed_count,
            COALESCE(SUM(c.unread_count), 0) AS unread
     FROM conversations c WHERE ${scope.clause}`,
    scope.params,
  );

  const responseTime = get(
    `SELECT ROUND(AVG((julianday(c.first_response_at) - julianday(c.created_at)) * 24 * 60), 1) AS avg_first_response_minutes
     FROM conversations c WHERE c.first_response_at IS NOT NULL AND ${scope.clause}`,
    scope.params,
  );

  const byChannel = all(
    `SELECT ch.name AS channel, ch.code, COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN c.status = 'hired' THEN 1 ELSE 0 END), 0) AS hired
     FROM conversations c JOIN channel_accounts ca ON ca.id = c.channel_account_id JOIN channels ch ON ch.id = ca.channel_id
     WHERE ${scope.clause} GROUP BY ch.id ORDER BY total DESC`,
    scope.params,
  );

  const byDay = all(
    `SELECT date(c.created_at) AS day, COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN c.status = 'hired' THEN 1 ELSE 0 END), 0) AS hired
     FROM conversations c WHERE date(c.created_at) BETWEEN date(?) AND date(?) AND ${scope.clause}
     GROUP BY date(c.created_at) ORDER BY day`,
    [from, to, ...scope.params],
  );

  const projectStats = get(
    `SELECT COUNT(*) AS total_projects,
            COALESCE(SUM(headcount_target), 0) AS target,
            COALESCE(SUM(headcount_registered), 0) AS registered,
            COALESCE(SUM(headcount_confirmed), 0) AS confirmed,
            COALESCE(SUM(headcount_working), 0) AS working,
            COALESCE(SUM(CASE WHEN status = 'recruiting' THEN 1 ELSE 0 END), 0) AS recruiting
     FROM projects`,
  );

  const candidateStats = all('SELECT status, COUNT(*) AS total FROM candidates GROUP BY status');
  const candidates = Object.fromEntries(candidateStats.map((c) => [c.status, c.total]));

  const aiStats = get(
    `SELECT COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost, ROUND(AVG(latency_ms), 0) AS avg_latency,
            COALESCE(SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END), 0) AS success
     FROM ai_usage_log WHERE date(created_at) >= date(?)`,
    [from],
  );

  const approvals = get(`SELECT COUNT(*) AS pending FROM approval_requests WHERE status = 'pending'`);

  const topPerformers = all(
    `SELECT e.full_name, e.avatar_color,
            COUNT(c.id) AS conversations,
            COALESCE(SUM(CASE WHEN c.status = 'hired' THEN 1 ELSE 0 END), 0) AS hired
     FROM employees e LEFT JOIN conversations c ON c.assigned_employee_id = e.id
     WHERE e.status = 'active' GROUP BY e.id ORDER BY conversations DESC LIMIT 5`,
  );

  const recent = all(
    `SELECT c.id, c.code, c.status, c.priority, c.last_message_at, c.last_message_preview,
            ct.display_name AS contact_name, ch.code AS channel_code, e.full_name AS assignee_name
     FROM conversations c LEFT JOIN contacts ct ON ct.id = c.contact_id
     LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id LEFT JOIN channels ch ON ch.id = ca.channel_id
     LEFT JOIN employees e ON e.id = c.assigned_employee_id
     WHERE ${scope.clause} ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 8`,
    scope.params,
  );

  return ok(res, {
    range: { from, to },
    conversations: convStats,
    response_time: responseTime,
    channels: byChannel,
    daily: byDay,
    projects: projectStats,
    candidates,
    ai: aiStats,
    approvals,
    top_performers: topPerformers,
    recent_conversations: recent,
    status_labels: CONVERSATION_STATUS,
  });
});

/* ============================== Hội thoại =============================== */
router.get('/conversations', requirePermission('report.view'), (req, res) => {
  const scope = conversationScope(req.user);
  const { from, to } = range(req);
  const group = ['channel', 'employee', 'day', 'status', 'project'].includes(req.query.group) ? req.query.group : 'channel';

  const groupSql = {
    channel: 'ch.name',
    employee: "COALESCE(e.full_name, 'Chưa phân công')",
    day: 'date(c.created_at)',
    status: 'c.status',
    project: "COALESCE(p.name, 'Không gắn dự án')",
  }[group];

  const rows = all(
    `SELECT ${groupSql} AS label, COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN c.status = 'hired' THEN 1 ELSE 0 END), 0) AS hired,
            COALESCE(SUM(CASE WHEN c.status = 'closed' THEN 1 ELSE 0 END), 0) AS closed,
            ROUND(AVG(CASE WHEN c.first_response_at IS NOT NULL THEN (julianday(c.first_response_at) - julianday(c.created_at)) * 24 * 60 END), 1) AS avg_response_minutes
     FROM conversations c
     LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id LEFT JOIN channels ch ON ch.id = ca.channel_id
     LEFT JOIN employees e ON e.id = c.assigned_employee_id LEFT JOIN projects p ON p.id = c.project_id
     WHERE date(c.created_at) BETWEEN date(?) AND date(?) AND ${scope.clause}
     GROUP BY ${groupSql} ORDER BY total DESC`,
    [from, to, ...scope.params],
  );

  return ok(res, {
    group, from, to, rows,
    totals: {
      total: rows.reduce((s, r) => s + r.total, 0),
      hired: rows.reduce((s, r) => s + r.hired, 0),
      avg_response_minutes: rows.length ? Math.round(rows.reduce((s, r) => s + (r.avg_response_minutes || 0), 0) / rows.length) : 0,
    },
  });
});

/* ============================== Tuyển dụng =============================== */
router.get('/recruitment', requirePermission('report.view'), (req, res) => {
  const funnel = [
    { stage: 'Đăng ký', key: 'new', count: get(`SELECT COUNT(*) AS n FROM candidates`).n },
    { stage: 'Đang liên hệ', key: 'contacting', count: get(`SELECT COUNT(*) AS n FROM candidates WHERE status IN ('contacting','interviewing')`).n },
    { stage: 'Đã xác nhận', key: 'confirmed', count: get(`SELECT COUNT(*) AS n FROM candidates WHERE status IN ('confirmed','hired','working')`).n },
    { stage: 'Đã nhận việc', key: 'hired', count: get(`SELECT COUNT(*) AS n FROM candidates WHERE status IN ('hired','working')`).n },
    { stage: 'Đang làm việc', key: 'working', count: get(`SELECT COUNT(*) AS n FROM candidates WHERE status = 'working'`).n },
  ];
  const bySource = all(`SELECT COALESCE(source, 'Khác') AS source, COUNT(*) AS total FROM candidates GROUP BY source ORDER BY total DESC`);
  const byProject = all(
    `SELECT p.name, p.code, p.headcount_target AS target, p.headcount_registered AS registered,
            p.headcount_confirmed AS confirmed, p.headcount_working AS working,
            ROUND(p.headcount_working * 100.0 / MAX(p.headcount_target, 1), 1) AS fill_rate
     FROM projects p ORDER BY p.id`,
  );
  const byArea = all(`SELECT COALESCE(area, 'Khác') AS area, COUNT(*) AS total FROM candidates GROUP BY area ORDER BY total DESC LIMIT 10`);
  return ok(res, {
    funnel, by_source: bySource, by_project: byProject, by_area: byArea,
    statuses: Object.entries(CANDIDATE_STATUS).map(([code, label]) => ({ code, label })),
    project_statuses: Object.entries(PROJECT_STATUS).map(([code, label]) => ({ code, label })),
  });
});

/* ================================= AI =================================== */
router.get('/ai', requirePermission('report.view'), (req, res) => {
  const { from, to } = range(req);
  const byDay = all(
    `SELECT date(created_at) AS day, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost,
            ROUND(AVG(latency_ms), 0) AS latency, COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens
     FROM ai_usage_log WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY date(created_at) ORDER BY day`,
    [from, to],
  );
  const byMode = all(`SELECT mode, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost FROM ai_usage_log WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY mode`, [from, to]);
  const byEmployee = all(
    `SELECT COALESCE(e.full_name, 'Hệ thống') AS name, COUNT(*) AS calls, COALESCE(SUM(l.cost), 0) AS cost
     FROM ai_usage_log l LEFT JOIN employees e ON e.user_id = l.user_id
     WHERE date(l.created_at) BETWEEN date(?) AND date(?) GROUP BY l.user_id ORDER BY cost DESC LIMIT 20`,
    [from, to],
  );
  const byProvider = all(`SELECT provider, model, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost FROM ai_usage_log WHERE date(created_at) BETWEEN date(?) AND date(?) GROUP BY provider, model`, [from, to]);
  const totals = get(
    `SELECT COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens,
            COALESCE(SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END), 0) AS success
     FROM ai_usage_log WHERE date(created_at) BETWEEN date(?) AND date(?)`,
    [from, to],
  );
  return ok(res, { from, to, by_day: byDay, by_mode: byMode, by_employee: byEmployee, by_provider: byProvider, totals });
});

/* ================================ Audit ================================= */
router.get('/audit', requirePermission('audit.view'), (req, res) => {
  const where = ['1=1'];
  const params = [];
  const { actor, action, resource_type: resourceType, from, to } = req.query;
  if (actor) { where.push('(actor_name LIKE ? OR actor_id = ?)'); params.push(`%${actor}%`, Number(actor) || -1); }
  if (action) { where.push('action LIKE ?'); params.push(`%${action}%`); }
  if (resourceType) { where.push('resource_type = ?'); params.push(resourceType); }
  if (from) { where.push('date(created_at) >= date(?)'); params.push(from); }
  if (to) { where.push('date(created_at) <= date(?)'); params.push(to); }

  const rows = all(`SELECT * FROM audit_logs WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 300`, params);
  const actions = all('SELECT DISTINCT action FROM audit_logs ORDER BY action');
  return ok(res, {
    logs: rows.map((r) => ({ ...r, metadata: r.metadata ? JSON.parse(r.metadata) : null })),
    actions: actions.map((a) => a.action),
    total: get(`SELECT COUNT(*) AS n FROM audit_logs`).n,
  });
});

/* ================================ Export ================================ */
router.get('/export/:type', requirePermission('report.export'), (req, res) => {
  const { from, to } = range(req);
  const type = req.params.type;
  let rows = [];
  let columns = [];

  if (type === 'conversations') {
    const scope = conversationScope(req.user);
    rows = all(
      `SELECT c.code, ct.display_name, ct.phone, ch.name AS channel, e.full_name AS assignee, p.name AS project,
              c.status, c.priority, c.created_at, c.last_message_at
       FROM conversations c LEFT JOIN contacts ct ON ct.id = c.contact_id
       LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id LEFT JOIN channels ch ON ch.id = ca.channel_id
       LEFT JOIN employees e ON e.id = c.assigned_employee_id LEFT JOIN projects p ON p.id = c.project_id
       WHERE date(c.created_at) BETWEEN date(?) AND date(?) AND ${scope.clause} ORDER BY c.id DESC`,
      [from, to, ...scope.params],
    );
    columns = ['code', 'display_name', 'phone', 'channel', 'assignee', 'project', 'status', 'priority', 'created_at', 'last_message_at']
      .map((k) => ({ key: k, label: k }));
  } else if (type === 'candidates') {
    rows = all(`SELECT cd.code, cd.full_name, cd.phone, cd.area, cd.source, cd.status, e.full_name AS recruiter, cd.created_at
                FROM candidates cd LEFT JOIN employees e ON e.id = cd.recruiter_id ORDER BY cd.id DESC`);
    columns = ['code', 'full_name', 'phone', 'area', 'source', 'status', 'recruiter', 'created_at'].map((k) => ({ key: k, label: k }));
  } else if (type === 'projects') {
    rows = all(`SELECT p.code, p.name, c.name AS client, p.location, p.headcount_target, p.headcount_registered,
                       p.headcount_confirmed, p.headcount_working, p.status
                FROM projects p LEFT JOIN clients c ON c.id = p.client_id ORDER BY p.id DESC`);
    columns = ['code', 'name', 'client', 'location', 'headcount_target', 'headcount_registered', 'headcount_confirmed', 'headcount_working', 'status']
      .map((k) => ({ key: k, label: k }));
  } else if (type === 'ai-usage') {
    rows = all(`SELECT created_at, provider, model, mode, tokens_in, tokens_out, cost, latency_ms, status FROM ai_usage_log ORDER BY id DESC LIMIT 5000`);
    columns = ['created_at', 'provider', 'model', 'mode', 'tokens_in', 'tokens_out', 'cost', 'latency_ms', 'status'].map((k) => ({ key: k, label: k }));
  } else {
    return res.status(400).json({ ok: false, error: 'Loại xuất không hợp lệ.' });
  }

  const csv = toCsv(rows, columns);
  audit(req.user, 'report.exported', type, null, clientIp(req), { count: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="gopchat-${type}-${to}.csv"`);
  return res.send(csv);
});

export default router;
