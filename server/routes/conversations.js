import { Router } from 'express';
import { all, get, run, audit, tx } from '../db.js';
import { authRequired, requirePermission, conversationScope, canAccessConversation, hasPermission, teamIdsOf } from '../lib/auth.js';
import { ok, fail, asyncHandler, parsePaging, clientIp, sanitizeText, toCsv } from '../lib/http.js';
import { broadcast, sendToUser } from '../lib/events.js';
import { generateReply, getAiSettings } from '../services/ai.js';
import { telegramSendMessage } from '../services/telegram.js';
import { CONVERSATION_STATUS, AI_MODES } from '../lib/rbac.js';

const router = Router();
router.use(authRequired);

const BASE_SELECT = `
  SELECT c.*,
         ct.display_name AS contact_name, ct.phone AS contact_phone, ct.email AS contact_email,
         ca.name AS channel_account_name, ca.external_id AS channel_account_external,
         ch.code AS channel_code, ch.name AS channel_name,
         e.full_name AS assignee_name, e.avatar_color AS assignee_color,
         p.name AS project_name, p.code AS project_code,
         t.name AS team_name
  FROM conversations c
  LEFT JOIN contacts ct ON ct.id = c.contact_id
  LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id
  LEFT JOIN channels ch ON ch.id = ca.channel_id
  LEFT JOIN employees e ON e.id = c.assigned_employee_id
  LEFT JOIN projects p ON p.id = c.project_id
  LEFT JOIN teams t ON t.id = c.team_id
`;

function getConversationForUser(id, req, { auditAccess = true } = {}) {
  const conv = get(`${BASE_SELECT} WHERE c.id = ?`, [id]);
  if (!conv) return { error: [404, 'Không tìm thấy hội thoại.'] };
  if (!canAccessConversation(req.user, conv)) {
    return { error: [403, 'Bạn không được phân công hội thoại này nên không thể xem.'] };
  }
  if (auditAccess && hasPermission(req.user, 'inbox.view_all') && conv.assigned_employee_id !== req.user.employee_id) {
    audit(req.user, 'conversation.privileged_view', 'conversation', conv.id, clientIp(req), { reason: 'inbox.view_all' });
  }
  return { conv };
}

/* --------------------------------- Danh sách ------------------------------- */
router.get('/', requirePermission('inbox.view'), (req, res) => {
  const { limit, offset, page } = parsePaging(req, 30, 100);
  const scope = conversationScope(req.user);
  const where = [scope.clause];
  const params = [...scope.params];

  const { status, channel, assignee, project, priority, tag, search, unread } = req.query;
  if (status) { where.push('c.status = ?'); params.push(status); }
  if (priority) { where.push('c.priority = ?'); params.push(priority); }
  if (channel) { where.push('ch.code = ?'); params.push(channel); }
  if (project) { where.push('c.project_id = ?'); params.push(Number(project)); }
  if (assignee === 'me') { where.push('c.assigned_employee_id = ?'); params.push(req.user.employee_id); }
  else if (assignee === 'unassigned') { where.push('c.assigned_employee_id IS NULL'); }
  else if (assignee) { where.push('c.assigned_employee_id = ?'); params.push(Number(assignee)); }
  if (tag) {
    where.push('EXISTS (SELECT 1 FROM conversation_tags ctg JOIN tags tg ON tg.id = ctg.tag_id WHERE ctg.conversation_id = c.id AND tg.id = ?)');
    params.push(Number(tag));
  }
  if (unread === '1') where.push('c.unread_count > 0');
  if (search) {
    where.push('(ct.display_name LIKE ? OR ct.phone LIKE ? OR c.code LIKE ? OR c.last_message_preview LIKE ? OR c.subject LIKE ?)');
    params.push(...Array(5).fill(`%${search}%`));
  }

  const whereSql = where.join(' AND ');
  const rows = all(
    `${BASE_SELECT} WHERE ${whereSql} ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const total = get(
    `SELECT COUNT(*) AS n FROM conversations c
     LEFT JOIN contacts ct ON ct.id = c.contact_id
     LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id
     LEFT JOIN channels ch ON ch.id = ca.channel_id
     WHERE ${whereSql}`,
    params,
  ).n;

  const counts = get(
    `SELECT COALESCE(SUM(c.unread_count), 0) AS unread,
            COALESCE(SUM(CASE WHEN c.status = 'new' THEN 1 ELSE 0 END), 0) AS new_count,
            COALESCE(SUM(CASE WHEN c.status = 'consulting' THEN 1 ELSE 0 END), 0) AS consulting_count
     FROM conversations c
     LEFT JOIN contacts ct ON ct.id = c.contact_id
     LEFT JOIN channel_accounts ca ON ca.id = c.channel_account_id
     LEFT JOIN channels ch ON ch.id = ca.channel_id
     WHERE ${whereSql}`,
    params,
  );

  return ok(res, {
    conversations: rows.map((c) => ({ ...c, tags: all(`SELECT t.id, t.name, t.color FROM tags t JOIN conversation_tags ct ON ct.tag_id = t.id WHERE ct.conversation_id = ?`, [c.id]) })),
    total, page, pages: Math.ceil(total / limit), counts,
  });
});

router.get('/filters', requirePermission('inbox.view'), (req, res) => {
  const scope = conversationScope(req.user);
  return ok(res, {
    statuses: Object.entries(CONVERSATION_STATUS).map(([code, label]) => ({ code, label })),
    priorities: [{ code: 'low', label: 'Thấp' }, { code: 'normal', label: 'Bình thường' }, { code: 'high', label: 'Cao' }],
    channels: all('SELECT DISTINCT ch.code, ch.name FROM channels ch JOIN channel_accounts ca ON ca.channel_id = ch.id'),
    assignees: all('SELECT e.id, e.full_name, e.avatar_color FROM employees e WHERE e.status = ? ORDER BY e.full_name', ['active']),
    projects: all('SELECT id, code, name FROM projects ORDER BY id DESC'),
    tags: all('SELECT id, name, color FROM tags ORDER BY name'),
    ai_modes: Object.entries(AI_MODES).map(([code, label]) => ({ code, label })),
    my_employee_id: req.user.employee_id,
    can_assign: hasPermission(req.user, 'inbox.assign'),
    can_view_all: hasPermission(req.user, 'inbox.view_all'),
    team_ids: teamIdsOf(req.user.employee_id),
    _scope_debug: undefined,
  });
});

/* ---------------------------------- Chi tiết ------------------------------- */
router.get('/:id', requirePermission('inbox.view'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req);
  if (error) return fail(res, error[0], error[1]);

  const messages = all(
    `SELECT m.*, e.full_name AS sender_full_name, e.avatar_color AS sender_color
     FROM messages m LEFT JOIN employees e ON e.id = m.sender_id AND m.sender_type = 'employee'
     WHERE m.conversation_id = ? ORDER BY m.id ASC LIMIT 300`,
    [conv.id],
  );
  const notes = all('SELECT * FROM conversation_notes WHERE conversation_id = ? ORDER BY id DESC LIMIT 50', [conv.id]);
  const tags = all('SELECT t.id, t.name, t.color FROM tags t JOIN conversation_tags ct ON ct.tag_id = t.id WHERE ct.conversation_id = ?', [conv.id]);
  const assignments = all(
    `SELECT a.*, f.full_name AS from_name, t2.full_name AS to_name
     FROM conversation_assignments a
     LEFT JOIN employees f ON f.id = a.from_employee_id
     LEFT JOIN employees t2 ON t2.id = a.to_employee_id
     WHERE a.conversation_id = ? ORDER BY a.id DESC LIMIT 30`,
    [conv.id],
  );
  const contact = conv.contact_id ? get('SELECT * FROM contacts WHERE id = ?', [conv.contact_id]) : null;
  const candidates = get('SELECT id, code, full_name, phone, status, recruiter_id FROM candidates WHERE phone = ? OR phone = ? LIMIT 3', [conv.contact_phone || '', String(conv.contact_phone || '').replace(/\s/g, '')]);
  const aiSettings = getAiSettings();

  if (conv.unread_count > 0) {
    run('UPDATE conversations SET unread_count = 0 WHERE id = ?', [conv.id]);
    conv.unread_count = 0;
  }

  return ok(res, {
    conversation: conv,
    contact,
    messages,
    notes,
    tags,
    assignments,
    candidates,
    ai: {
      mode: aiSettings.mode,
      kill_switch: !!aiSettings.kill_switch,
      provider: aiSettings.provider_id,
      model: aiSettings.model,
      threshold: aiSettings.confidence_threshold,
    },
    permissions: {
      can_reply: hasPermission(req.user, 'inbox.reply'),
      can_assign: hasPermission(req.user, 'inbox.assign'),
      can_manage_tags: hasPermission(req.user, 'inbox.manage_tags'),
      can_view_sensitive: hasPermission(req.user, 'candidate.view_sensitive'),
    },
  });
}));

/* -------------------------------- Tạo hội thoại ---------------------------- */
router.post('/', requirePermission('inbox.reply'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.contact_name) return fail(res, 400, 'Vui lòng nhập tên liên hệ.');
  const account = b.channel_account_id
    ? get('SELECT * FROM channel_accounts WHERE id = ?', [b.channel_account_id])
    : get('SELECT * FROM channel_accounts ORDER BY id LIMIT 1');
  if (!account) return fail(res, 400, 'Chưa có tài khoản kênh kết nối.');

  const result = tx(() => {
    const contact = run(
      'INSERT INTO contacts (channel_account_id, external_id, display_name, phone, email, avatar_color) VALUES (?, ?, ?, ?, ?, ?)',
      [account.id, b.external_id || `manual_${Date.now()}`, b.contact_name, b.phone || null, b.email || null, '#6366f1'],
    );
    const nextCode = 1000 + (get('SELECT COUNT(*) AS n FROM conversations').n + 1);
    const conv = run(
      `INSERT INTO conversations (code, channel_account_id, contact_id, assigned_employee_id, team_id, project_id, status, priority, subject, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'new', 'normal', ?, ?)`,
      [`GC-${nextCode}`, account.id, contact.lastInsertRowid, b.assigned_employee_id || req.user.employee_id || null, b.team_id || null, b.project_id || null, b.subject || null, req.user.id],
    );
    if (!b.assigned_employee_id && req.user.employee_id) {
      run('UPDATE conversations SET assigned_employee_id = ? WHERE id = ?', [req.user.employee_id, conv.lastInsertRowid]);
    }
    return get('SELECT * FROM conversations WHERE id = ?', [conv.lastInsertRowid]);
  });

  audit(req.user, 'conversation.created', 'conversation', result.id, clientIp(req));
  return ok(res, { message: 'Đã tạo hội thoại.', conversation: result }, 201);
}));

/* -------------------------------- Cập nhật hội thoại ----------------------- */
router.patch('/:id', requirePermission('inbox.reply'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);
  const b = req.body || {};
  const updates = [];
  const params = [];

  if (b.status) {
    if (!CONVERSATION_STATUS[b.status]) return fail(res, 400, 'Trạng thái không hợp lệ.');
    updates.push('status = ?'); params.push(b.status);
    if (b.status === 'closed') updates.push(`closed_at = datetime('now')`);
  }
  if (b.priority) { updates.push('priority = ?'); params.push(b.priority); }
  if (b.project_id !== undefined) { updates.push('project_id = ?'); params.push(b.project_id || null); }
  if (b.subject !== undefined) { updates.push('subject = ?'); params.push(sanitizeText(b.subject, 200)); }

  if (b.assigned_employee_id !== undefined) {
    if (!hasPermission(req.user, 'inbox.assign')) return fail(res, 403, 'Bạn không có quyền phân công hội thoại.');
    updates.push('assigned_employee_id = ?'); params.push(b.assigned_employee_id || null);
    run(
      'INSERT INTO conversation_assignments (conversation_id, from_employee_id, to_employee_id, by_user_id, by_name, note) VALUES (?, ?, ?, ?, ?, ?)',
      [conv.id, conv.assigned_employee_id, b.assigned_employee_id || null, req.user.id, req.user.full_name, b.assign_note || null],
    );
    if (b.assigned_employee_id) {
      const targetUser = get('SELECT user_id FROM employees WHERE id = ?', [b.assigned_employee_id]);
      if (targetUser?.user_id) {
        run('INSERT INTO notifications (user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?)',
          [targetUser.user_id, 'conversation', 'Hội thoại được phân công', `Bạn được phân công hội thoại ${conv.code}`, `/inbox/${conv.id}`]);
        sendToUser(targetUser.user_id, 'notification', { title: 'Hội thoại được phân công', body: conv.code, link: `/inbox/${conv.id}` });
      }
    }
  }

  if (updates.length) {
    run(`UPDATE conversations SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, conv.id]);
    audit(req.user, 'conversation.updated', 'conversation', conv.id, clientIp(req), Object.keys(b));
  }
  const fresh = get(`${BASE_SELECT} WHERE c.id = ?`, [conv.id]);
  broadcast('conversation_updated', { conversation: fresh });
  return ok(res, { message: 'Đã cập nhật hội thoại.', conversation: fresh });
}));

/* --------------------------------- Gửi tin nhắn ---------------------------- */
router.post('/:id/messages', requirePermission('inbox.reply'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);

  const content = sanitizeText(req.body?.content, 8000);
  const idempotencyKey = req.body?.idempotency_key || null;
  if (!content && !req.body?.attachments?.length) return fail(res, 400, 'Nội dung tin nhắn trống.');

  if (idempotencyKey) {
    const existing = get('SELECT * FROM messages WHERE idempotency_key = ?', [idempotencyKey]);
    if (existing) return ok(res, { message: 'Tin nhắn đã được gửi trước đó.', message_row: existing, deduplicated: true });
  }

  let deliveryStatus = 'sent';
  let externalId = null;
  let sendError = null;

  if (conv.channel_code === 'telegram' && conv.contact_phone) {
    const external = get('SELECT external_id FROM contacts WHERE id = ?', [conv.contact_id]);
    if (external?.external_id) {
      const sendResult = await telegramSendMessage(conv.channel_account_id, external.external_id, content);
      if (sendResult.ok) {
        deliveryStatus = sendResult.simulated ? 'queued' : 'sent';
        externalId = sendResult.external_id || null;
      } else {
        deliveryStatus = 'failed';
        sendError = sendResult.error;
      }
    }
  }

  const inserted = run(
    `INSERT INTO messages (conversation_id, external_message_id, direction, sender_type, sender_id, sender_name, content, attachments, status, idempotency_key, created_by)
     VALUES (?, ?, 'outbound', 'employee', ?, ?, ?, ?, ?, ?, ?)`,
    [conv.id, externalId, req.user.employee_id, req.user.full_name, content, req.body?.attachments ? JSON.stringify(req.body.attachments) : null, deliveryStatus, idempotencyKey, req.user.id],
  );
  run(
    `UPDATE conversations SET last_message_preview = ?, last_message_at = datetime('now'), updated_at = datetime('now'),
       first_response_at = COALESCE(first_response_at, datetime('now')),
       status = CASE WHEN status = 'new' THEN 'consulting' ELSE status END
     WHERE id = ?`,
    [content.slice(0, 160), conv.id],
  );

  const messageRow = get('SELECT * FROM messages WHERE id = ?', [inserted.lastInsertRowid]);
  broadcast('message_new', { conversation_id: conv.id, message: messageRow });

  if (sendError) {
    audit(req.user, 'message.send_failed', 'conversation', conv.id, clientIp(req), { error: sendError });
    return ok(res, { message: 'Đã lưu tin nhắn nhưng gửi ra kênh thất bại.', message_row: messageRow, delivery_warning: sendError, pending: true });
  }
  return ok(res, { message: 'Đã gửi tin nhắn.', message_row: messageRow }, 201);
}));

/* ------------------------------- Đánh dấu đã đọc ---------------------------- */
router.post('/:id/read', requirePermission('inbox.view'), asyncHandler(async (req, res) => {
  const { error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);
  run('UPDATE conversations SET unread_count = 0 WHERE id = ?', [req.params.id]);
  return ok(res, { message: 'Đã đánh dấu đã đọc.' });
}));

/* ---------------------------------- Ghi chú -------------------------------- */
router.post('/:id/notes', requirePermission('inbox.manage_tags'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);
  const body = sanitizeText(req.body?.body, 4000);
  if (!body) return fail(res, 400, 'Ghi chú trống.');
  const r = run('INSERT INTO conversation_notes (conversation_id, author_id, author_name, body) VALUES (?, ?, ?, ?)', [conv.id, req.user.id, req.user.full_name, body]);
  audit(req.user, 'conversation.note_added', 'conversation', conv.id, clientIp(req));
  return ok(res, { message: 'Đã thêm ghi chú nội bộ.', note: get('SELECT * FROM conversation_notes WHERE id = ?', [r.lastInsertRowid]) }, 201);
}));

/* ----------------------------------- Nhãn ---------------------------------- */
router.post('/:id/tags', requirePermission('inbox.manage_tags'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);
  const { tag_id: tagId, name, action = 'add' } = req.body || {};

  let targetId = tagId;
  if (!targetId && name) {
    const existing = get('SELECT id FROM tags WHERE LOWER(name) = LOWER(?)', [name]);
    targetId = existing?.id || run('INSERT INTO tags (name, color) VALUES (?, ?)', [name, '#6366f1']).lastInsertRowid;
  }
  if (!targetId) return fail(res, 400, 'Thiếu nhãn.');

  if (action === 'remove') run('DELETE FROM conversation_tags WHERE conversation_id = ? AND tag_id = ?', [conv.id, targetId]);
  else run('INSERT OR IGNORE INTO conversation_tags (conversation_id, tag_id) VALUES (?, ?)', [conv.id, targetId]);

  return ok(res, {
    message: 'Đã cập nhật nhãn.',
    tags: all('SELECT t.id, t.name, t.color FROM tags t JOIN conversation_tags ct ON ct.tag_id = t.id WHERE ct.conversation_id = ?', [conv.id]),
  });
}));

router.get('/meta/tags', (req, res) => ok(res, { tags: all('SELECT * FROM tags ORDER BY name') }));

/* ------------------------------- AI đề xuất -------------------------------- */
router.post('/:id/ai/suggest', requirePermission('inbox.view'), asyncHandler(async (req, res) => {
  const { conv, error } = getConversationForUser(req.params.id, req, { auditAccess: false });
  if (error) return fail(res, error[0], error[1]);

  const messages = all('SELECT direction, content, sender_name FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 15', [conv.id]).reverse();
  if (!messages.length) return fail(res, 400, 'Hội thoại chưa có tin nhắn để AI phân tích.');

  const result = await generateReply({ conversation: conv, messages, user: req.user, mode: 'suggest' });
  if (!result.ok) return fail(res, 400, result.error, { code: result.code });

  audit(req.user, 'ai.suggestion_generated', 'conversation', conv.id, clientIp(req), { provider: result.provider, model: result.model, cost: result.cost });
  return ok(res, {
    suggestion: result.text,
    confidence: result.confidence,
    needs_human_review: result.needsHumanReview,
    provider: result.provider,
    model: result.model,
    cost: result.cost,
    latency_ms: result.latencyMs,
    auto_sent: false,
  });
}));

/* --------------------------- Xuất CSV hội thoại ---------------------------- */
router.get('/export/csv', requirePermission('inbox.export'), (req, res) => {
  const scope = conversationScope(req.user);
  const rows = all(
    `${BASE_SELECT} WHERE ${scope.clause} ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 5000`,
    scope.params,
  );
  const csv = toCsv(rows, [
    { key: 'code', label: 'Mã hội thoại' },
    { key: 'contact_name', label: 'Liên hệ' },
    { key: 'contact_phone', label: 'Điện thoại' },
    { key: 'channel_name', label: 'Kênh' },
    { key: 'assignee_name', label: 'Người phụ trách' },
    { key: 'project_name', label: 'Dự án' },
    { key: 'status', label: 'Trạng thái', value: (r) => CONVERSATION_STATUS[r.status] || r.status },
    { key: 'priority', label: 'Ưu tiên' },
    { key: 'last_message_at', label: 'Tin nhắn cuối' },
  ]);
  audit(req.user, 'conversation.exported', 'conversation', null, clientIp(req), { count: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="gopchat-hoi-thoai.csv"');
  return res.send(csv);
});

export default router;
