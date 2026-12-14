import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { authRequired, requirePermission, isOwner } from '../lib/auth.js';
import { ok, fail, asyncHandler, clientIp, sanitizeText } from '../lib/http.js';
import { encryptSecret, maskSecret } from '../lib/crypto.js';
import { config } from '../config.js';
import { getAiSettings, todaySpend, monthSpend, testProvider, generateReply } from '../services/ai.js';
import { AI_MODES } from '../lib/rbac.js';

const router = Router();
router.use(authRequired);

/* =============================== Tổng quan =============================== */
router.get('/overview', requirePermission('ai.view'), (req, res) => {
  const settings = getAiSettings();
  const providers = all('SELECT * FROM ai_providers ORDER BY id').map((p) => {
    const companySecret = get('SELECT * FROM ai_secret_refs WHERE scope = ? AND provider_id = ? ORDER BY id DESC LIMIT 1', ['company', p.id]);
    const personalSecret = req.user.id
      ? get('SELECT * FROM ai_secret_refs WHERE scope = ? AND owner_user_id = ? AND provider_id = ? ORDER BY id DESC LIMIT 1', ['personal', req.user.id, p.id])
      : null;
    return {
      ...p,
      config: p.config ? JSON.parse(p.config) : {},
      company_key: companySecret ? { last4: companySecret.last4, updated_at: companySecret.updated_at } : null,
      personal_key: personalSecret ? { last4: personalSecret.last4, updated_at: personalSecret.updated_at } : null,
      env_key: p.adapter !== 'mock' && config.ai.apiKey ? maskSecret(config.ai.apiKey) : null,
      models: all('SELECT * FROM ai_model_configs WHERE provider_id = ? AND status = ?', [p.id, 'active']),
    };
  });

  const spend = { today: todaySpend(), month: monthSpend() };
  const usageByDay = all(
    `SELECT date(created_at) AS day, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(tokens_in + tokens_out), 0) AS tokens
     FROM ai_usage_log WHERE created_at >= date('now', '-14 day') GROUP BY date(created_at) ORDER BY day`,
  );
  const byMode = all(`SELECT mode, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost FROM ai_usage_log GROUP BY mode`);

  const agents = all(
    `SELECT a.*, (SELECT COUNT(*) FROM ai_tasks t WHERE t.agent_id = a.id) AS task_count,
            (SELECT COALESCE(SUM(cost), 0) FROM ai_tasks t WHERE t.agent_id = a.id) AS total_cost,
            (SELECT MAX(created_at) FROM ai_agent_runs r WHERE r.agent_id = a.id) AS last_run_at
     FROM ai_agent_definitions a ORDER BY a.id`,
  ).map((a) => ({ ...a, tools: String(a.tools || '').split(',').map((t) => t.trim()).filter(Boolean) }));
  const tasks = all(
    `SELECT t.*, a.name AS agent_name, e.full_name AS assignee_name FROM ai_tasks t
     LEFT JOIN ai_agent_definitions a ON a.id = t.agent_id LEFT JOIN employees e ON e.id = t.assignee_id
     ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'pending' THEN 1 WHEN 'review' THEN 2 ELSE 3 END, t.id DESC LIMIT 100`,
  );

  return ok(res, {
    settings: {
      ...settings,
      transfer_topics: JSON.parse(settings.transfer_topics || '[]'),
      kill_switch: !!settings.kill_switch,
    },
    modes: Object.entries(AI_MODES).map(([code, label]) => ({ code, label })),
    providers,
    spend,
    budget: { daily: settings.daily_budget, monthly: settings.monthly_budget, daily_used_pct: Math.min(100, Math.round((spend.today / Math.max(1, settings.daily_budget)) * 100)) },
    usage_by_day: usageByDay,
    usage_by_mode: byMode,
    agents,
    tasks,
    policies: all('SELECT * FROM ai_policies ORDER BY id'),
    knowledge: all('SELECT k.*, p.name AS project_name FROM ai_knowledge_sources k LEFT JOIN projects p ON p.id = k.project_id ORDER BY k.id DESC'),
    permissions: {
      can_configure: req.user.permissions.includes('ai.configure'),
      can_approve: req.user.permissions.includes('ai.approve'),
      can_kill: req.user.permissions.includes('ai.kill_switch'),
      is_owner: isOwner(req.user),
    },
    stats: get(
      `SELECT (SELECT COUNT(*) FROM ai_tasks) AS total_tasks,
              (SELECT COUNT(*) FROM ai_tasks WHERE status = 'pending') AS pending_tasks,
              (SELECT COUNT(*) FROM ai_tasks WHERE status = 'in_progress') AS running_tasks,
              (SELECT COUNT(*) FROM ai_tasks WHERE status = 'review') AS review_tasks,
              (SELECT COUNT(*) FROM ai_agent_definitions WHERE status = 'active') AS active_agents,
              (SELECT COUNT(*) FROM approval_requests WHERE status = 'pending') AS pending_approvals`,
    ),
  });
});

/* =============================== Cấu hình ================================ */
router.patch('/settings', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const current = getAiSettings();
  if (b.mode && !AI_MODES[b.mode]) return fail(res, 400, 'Chế độ AI không hợp lệ.');
  if (b.mode === 'auto' && !req.user.permissions.includes('ai.approve')) {
    return fail(res, 403, 'Chỉ người có quyền phê duyệt mới bật được chế độ tự động.');
  }
  run(
    `UPDATE ai_settings SET mode = COALESCE(?, mode), provider_id = COALESCE(?, provider_id), model = COALESCE(?, model),
      confidence_threshold = COALESCE(?, confidence_threshold), business_hours = COALESCE(?, business_hours),
      daily_budget = COALESCE(?, daily_budget), monthly_budget = COALESCE(?, monthly_budget),
      tone = COALESCE(?, tone), max_length = COALESCE(?, max_length),
      transfer_topics = COALESCE(?, transfer_topics), updated_at = datetime('now'), updated_by = ? WHERE id = 1`,
    [b.mode || null, b.provider_id ?? null, b.model || null, b.confidence_threshold ?? null, b.business_hours || null,
      b.daily_budget ?? null, b.monthly_budget ?? null, b.tone || null, b.max_length ?? null,
      b.transfer_topics ? JSON.stringify(b.transfer_topics) : null, req.user.id],
  );
  audit(req.user, 'ai.settings_updated', 'ai_settings', 1, clientIp(req), b);
  return ok(res, { message: 'Đã lưu cấu hình AI.', settings: getAiSettings() });
}));

router.post('/kill-switch', requirePermission('ai.kill_switch'), asyncHandler(async (req, res) => {
  const enabled = req.body?.enabled === undefined ? true : !!req.body.enabled;
  run(`UPDATE ai_settings SET kill_switch = ?, updated_at = datetime('now'), updated_by = ? WHERE id = 1`, [enabled ? 1 : 0, req.user.id]);
  if (enabled) run(`UPDATE ai_tasks SET status = 'paused', updated_at = datetime('now') WHERE status = 'in_progress'`);
  audit(req.user, enabled ? 'ai.kill_switch_on' : 'ai.kill_switch_off', 'ai_settings', 1, clientIp(req), { reason: req.body?.reason || null });
  return ok(res, {
    message: enabled ? 'ĐÃ DỪNG KHẨN CẤP: toàn bộ AI ngừng xử lý.' : 'Đã bật lại AI.',
    kill_switch: enabled,
  });
}));

/* =============================== Nhà cung cấp ============================ */
router.post('/providers/:id/secret', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const provider = get('SELECT * FROM ai_providers WHERE id = ?', [req.params.id]);
  if (!provider) return fail(res, 404, 'Không tìm thấy nhà cung cấp.');
  const apiKey = String(req.body?.api_key || '').trim();
  const scope = req.body?.scope === 'personal' ? 'personal' : 'company';
  if (!apiKey) return fail(res, 400, 'Vui lòng nhập khóa API.');
  if (apiKey.length < 12) return fail(res, 400, 'Khóa API quá ngắn, vui lòng kiểm tra lại.');
  if (scope === 'company' && !req.user.permissions.includes('ai.configure')) return fail(res, 403, 'Bạn không có quyền lưu khóa công ty.');

  const encrypted = encryptSecret(apiKey, config.encryptionKey);
  const last4 = apiKey.slice(-4);
  if (scope === 'personal') {
    run('DELETE FROM ai_secret_refs WHERE scope = ? AND owner_user_id = ? AND provider_id = ?', ['personal', req.user.id, provider.id]);
    run('INSERT INTO ai_secret_refs (scope, owner_user_id, provider_id, secret_enc, last4) VALUES (?, ?, ?, ?, ?)',
      ['personal', req.user.id, provider.id, encrypted, last4]);
  } else {
    run('DELETE FROM ai_secret_refs WHERE scope = ? AND provider_id = ?', ['company', provider.id]);
    run('INSERT INTO ai_secret_refs (scope, provider_id, secret_enc, last4) VALUES (?, ?, ?, ?)',
      ['company', provider.id, encrypted, last4]);
  }
  audit(req.user, 'ai.secret_saved', 'ai_provider', provider.id, clientIp(req), { scope, last4 });
  return ok(res, {
    message: `Đã lưu khóa ${scope === 'personal' ? 'cá nhân' : 'công ty'}. Khóa được mã hoá, chỉ hiển thị 4 ký tự cuối.`,
    last4,
  });
}));

router.delete('/providers/:id/secret', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const scope = req.query.scope === 'personal' ? 'personal' : 'company';
  if (scope === 'personal') {
    run('DELETE FROM ai_secret_refs WHERE scope = ? AND owner_user_id = ? AND provider_id = ?', ['personal', req.user.id, req.params.id]);
  } else {
    run('DELETE FROM ai_secret_refs WHERE scope = ? AND provider_id = ?', ['company', req.params.id]);
  }
  audit(req.user, 'ai.secret_deleted', 'ai_provider', req.params.id, clientIp(req), { scope });
  return ok(res, { message: 'Đã thu hồi khóa.' });
}));

router.post('/providers/:id/test', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const result = await testProvider(Number(req.params.id), req.body?.api_key);
  return ok(res, result);
}));

/* ================================= Agents ================================ */
router.get('/agents', requirePermission('ai.view'), (req, res) => {
  return ok(res, {
    agents: all(`SELECT * FROM ai_agent_definitions ORDER BY id`).map((a) => ({
      ...a,
      tools: String(a.tools || '').split(',').filter(Boolean),
      recent_runs: all('SELECT * FROM ai_agent_runs WHERE agent_id = ? ORDER BY id DESC LIMIT 5', [a.id]),
    })),
  });
});

router.patch('/agents/:id', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const agent = get('SELECT * FROM ai_agent_definitions WHERE id = ?', [req.params.id]);
  if (!agent) return fail(res, 404, 'Không tìm thấy agent.');
  const b = req.body || {};
  run(
    `UPDATE ai_agent_definitions SET name = COALESCE(?, name), role = COALESCE(?, role), description = COALESCE(?, description),
      prompt = COALESCE(?, prompt), tools = COALESCE(?, tools), level = COALESCE(?, level), status = COALESCE(?, status) WHERE id = ?`,
    [b.name || null, b.role || null, b.description || null, b.prompt ? sanitizeText(b.prompt, 4000) : null,
      Array.isArray(b.tools) ? b.tools.join(',') : (b.tools || null), b.level ?? null, b.status || null, agent.id],
  );
  audit(req.user, 'ai.agent_updated', 'ai_agent', agent.id, clientIp(req), Object.keys(b));
  return ok(res, { message: 'Đã cập nhật agent.', agent: get('SELECT * FROM ai_agent_definitions WHERE id = ?', [agent.id]) });
}));

/* ================================= Tasks ================================= */
router.get('/tasks', requirePermission('ai.view'), (req, res) => {
  const status = req.query.status;
  const rows = all(
    `SELECT t.*, a.name AS agent_name, e.full_name AS assignee_name,
            (SELECT COUNT(*) FROM ai_task_events ev WHERE ev.task_id = t.id) AS event_count
     FROM ai_tasks t LEFT JOIN ai_agent_definitions a ON a.id = t.agent_id LEFT JOIN employees e ON e.id = t.assignee_id
     WHERE (? IS NULL OR t.status = ?) ORDER BY t.id DESC LIMIT 200`,
    [status || null, status || null],
  );
  return ok(res, {
    tasks: rows,
    events: all('SELECT ev.*, t.code AS task_code FROM ai_task_events ev JOIN ai_tasks t ON t.id = ev.task_id ORDER BY ev.id DESC LIMIT 60'),
    statuses: [
      { code: 'pending', label: 'Chờ xử lý' }, { code: 'in_progress', label: 'Đang xử lý' },
      { code: 'review', label: 'Chờ duyệt' }, { code: 'done', label: 'Hoàn thành' },
      { code: 'paused', label: 'Tạm dừng' }, { code: 'failed', label: 'Lỗi' },
    ],
  });
});

router.post('/tasks', requirePermission('ai.view'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.title) return fail(res, 400, 'Vui lòng nhập tên nhiệm vụ.');
  const code = `TASK-${1000 + get('SELECT COUNT(*) AS n FROM ai_tasks').n + 1}`;
  const agent = b.agent_id || b.assignee_type === 'agent'
    ? get('SELECT * FROM ai_agent_definitions WHERE code = ? OR id = ?', [b.agent_code || '', b.agent_id || 0])
    : null;
  const r = run(
    `INSERT INTO ai_tasks (code, title, description, priority, assignee_type, assignee_id, agent_id, project_id, status, due_at, acceptance_criteria, budget, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    [code, b.title, b.description || null, b.priority || 'normal', b.assignee_type || 'agent', b.assignee_id || null,
      agent?.id || null, b.project_id || null, b.due_at || null, b.acceptance_criteria || null, Number(b.budget || 0), req.user.id],
  );
  run('INSERT INTO ai_task_events (task_id, type, message, created_by_name) VALUES (?, ?, ?, ?)',
    [r.lastInsertRowid, 'created', 'Tạo nhiệm vụ', req.user.full_name]);
  audit(req.user, 'ai.task_created', 'ai_task', r.lastInsertRowid, clientIp(req), { title: b.title });
  return ok(res, { message: 'Đã tạo nhiệm vụ.', task: get('SELECT * FROM ai_tasks WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.patch('/tasks/:id', requirePermission('ai.view'), asyncHandler(async (req, res) => {
  const task = get('SELECT * FROM ai_tasks WHERE id = ?', [req.params.id]);
  if (!task) return fail(res, 404, 'Không tìm thấy nhiệm vụ.');
  const b = req.body || {};
  run(
    `UPDATE ai_tasks SET title = COALESCE(?, title), description = COALESCE(?, description), priority = COALESCE(?, priority),
      status = COALESCE(?, status), assignee_id = COALESCE(?, assignee_id), due_at = COALESCE(?, due_at),
      acceptance_criteria = COALESCE(?, acceptance_criteria), updated_at = datetime('now') WHERE id = ?`,
    [b.title || null, b.description || null, b.priority || null, b.status || null, b.assignee_id ?? null, b.due_at || null, b.acceptance_criteria || null, task.id],
  );
  if (b.status && b.status !== task.status) {
    run('INSERT INTO ai_task_events (task_id, type, message, created_by_name) VALUES (?, ?, ?, ?)',
      [task.id, 'status', `Chuyển trạng thái: ${task.status} → ${b.status}`, req.user.full_name]);
  }
  audit(req.user, 'ai.task_updated', 'ai_task', task.id, clientIp(req), Object.keys(b));
  return ok(res, { message: 'Đã cập nhật nhiệm vụ.', task: get('SELECT * FROM ai_tasks WHERE id = ?', [task.id]) });
}));

router.post('/tasks/:id/events', requirePermission('ai.view'), asyncHandler(async (req, res) => {
  const task = get('SELECT * FROM ai_tasks WHERE id = ?', [req.params.id]);
  if (!task) return fail(res, 404, 'Không tìm thấy nhiệm vụ.');
  if (!req.body?.message) return fail(res, 400, 'Vui lòng nhập nội dung cập nhật.');
  const r = run('INSERT INTO ai_task_events (task_id, type, message, created_by_name) VALUES (?, ?, ?, ?)',
    [task.id, req.body?.type || 'note', sanitizeText(req.body.message, 2000), req.user.full_name]);
  return ok(res, { message: 'Đã thêm cập nhật.', event: get('SELECT * FROM ai_task_events WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

/** Chạy thử một nhiệm vụ bằng agent tương ứng (chỉ tạo bản nháp, không gửi ra ngoài) */
router.post('/tasks/:id/run', requirePermission('ai.view'), asyncHandler(async (req, res) => {
  const task = get('SELECT * FROM ai_tasks WHERE id = ?', [req.params.id]);
  if (!task) return fail(res, 404, 'Không tìm thấy nhiệm vụ.');
  const settings = getAiSettings();
  if (settings.kill_switch) return fail(res, 423, 'AI đang bị dừng khẩn cấp.');
  if (task.status === 'done') return fail(res, 400, 'Nhiệm vụ đã hoàn thành.');

  const agent = task.agent_id ? get('SELECT * FROM ai_agent_definitions WHERE id = ?', [task.agent_id]) : null;
  const runRow = run('INSERT INTO ai_agent_runs (agent_id, task_id, status) VALUES (?, ?, ?)', [agent?.id || null, task.id, 'running']);
  run(`UPDATE ai_tasks SET status = 'in_progress', updated_at = datetime('now') WHERE id = ?`, [task.id]);
  run('INSERT INTO ai_task_events (task_id, type, message, created_by_name) VALUES (?, ?, ?, ?)',
    [task.id, 'run', `${agent?.name || 'Agent'} bắt đầu xử lý`, req.user.full_name]);

  const result = await generateReply({
    conversation: { id: null, project_id: task.project_id },
    messages: [{
      direction: 'inbound',
      content: `Nhiệm vụ: ${task.title}\nMô tả: ${task.description || ''}\nTiêu chí nghiệm thu: ${task.acceptance_criteria || ''}\nHãy thực hiện và trả về kết quả tóm tắt, nêu rõ dữ liệu đã dùng.`,
    }],
    user: req.user,
    mode: 'suggest',
  });

  if (!result.ok) {
    run(`UPDATE ai_agent_runs SET status = 'failed', ended_at = datetime('now'), error = ? WHERE id = ?`, [result.error, runRow.lastInsertRowid]);
    run(`UPDATE ai_tasks SET status = 'pending', updated_at = datetime('now') WHERE id = ?`, [task.id]);
    return fail(res, 400, result.error);
  }

  run(`UPDATE ai_agent_runs SET status = 'success', ended_at = datetime('now'), tokens_in = ?, tokens_out = ?, cost = ?, result_summary = ? WHERE id = ?`,
    [Math.ceil(task.description?.length / 3) || 100, Math.ceil(result.text.length / 4), result.cost, result.text.slice(0, 2000), runRow.lastInsertRowid]);
  run(`UPDATE ai_tasks SET status = 'review', cost = cost + ?, updated_at = datetime('now') WHERE id = ?`, [result.cost, task.id]);
  run('INSERT INTO ai_task_events (task_id, type, message, created_by_name) VALUES (?, ?, ?, ?)',
    [task.id, 'result', result.text.slice(0, 2000), agent?.name || 'Agent']);

  audit(req.user, 'ai.task_run', 'ai_task', task.id, clientIp(req), { cost: result.cost });
  return ok(res, {
    message: 'Agent đã xử lý xong. Kết quả ở trạng thái chờ duyệt (không tự gửi ra ngoài).',
    result: result.text,
    confidence: result.confidence,
    cost: result.cost,
    status: 'review',
  });
}));

/* =============================== Sử dụng ================================= */
router.get('/usage', requirePermission('ai.view'), (req, res) => {
  const byUser = all(
    `SELECT u.username, e.full_name, COUNT(*) AS calls, COALESCE(SUM(l.cost), 0) AS cost
     FROM ai_usage_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN employees e ON e.user_id = u.id
     GROUP BY l.user_id ORDER BY cost DESC LIMIT 20`,
  );
  const byProvider = all(`SELECT provider, model, COUNT(*) AS calls, COALESCE(SUM(cost), 0) AS cost FROM ai_usage_log GROUP BY provider, model`);
  const recent = all('SELECT * FROM ai_usage_log ORDER BY id DESC LIMIT 50');
  return ok(res, {
    today: todaySpend(), month: monthSpend(),
    by_user: byUser, by_provider: byProvider, recent,
    budget: { daily: getAiSettings().daily_budget, monthly: getAiSettings().monthly_budget },
  });
});

/* =============================== Chính sách ============================== */
router.patch('/policies/:id', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const policy = get('SELECT * FROM ai_policies WHERE id = ?', [req.params.id]);
  if (!policy) return fail(res, 404, 'Không tìm thấy chính sách.');
  const b = req.body || {};
  run('UPDATE ai_policies SET requires_approval = COALESCE(?, requires_approval), daily_limit = COALESCE(?, daily_limit), enabled = COALESCE(?, enabled) WHERE id = ?',
    [b.requires_approval ?? null, b.daily_limit ?? null, b.enabled ?? null, policy.id]);
  audit(req.user, 'ai.policy_updated', 'ai_policy', policy.id, clientIp(req), b);
  return ok(res, { message: 'Đã cập nhật chính sách.' });
}));

/* =============================== Tri thức ================================ */
router.post('/knowledge', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.title || !b.content) return fail(res, 400, 'Vui lòng nhập tiêu đề và nội dung.');
  const r = run('INSERT INTO ai_knowledge_sources (project_id, title, type, content) VALUES (?, ?, ?, ?)',
    [b.project_id || null, b.title, b.type || 'faq', sanitizeText(b.content, 20000)]);
  audit(req.user, 'ai.knowledge_created', 'knowledge', r.lastInsertRowid, clientIp(req), { title: b.title });
  return ok(res, { message: 'Đã thêm tài liệu tri thức.', source: get('SELECT * FROM ai_knowledge_sources WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

router.delete('/knowledge/:id', requirePermission('ai.configure'), asyncHandler(async (req, res) => {
  run('DELETE FROM ai_knowledge_sources WHERE id = ?', [req.params.id]);
  audit(req.user, 'ai.knowledge_deleted', 'knowledge', req.params.id, clientIp(req));
  return ok(res, { message: 'Đã xoá tài liệu.' });
}));

export default router;
