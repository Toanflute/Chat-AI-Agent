import { Router } from 'express';
import { all, get, run, audit } from '../db.js';
import { authRequired, requirePermission } from '../lib/auth.js';
import { ok, fail, asyncHandler, clientIp } from '../lib/http.js';
import { broadcast } from '../lib/events.js';
import { encryptSecret, decryptSecret } from '../lib/crypto.js';
import { config } from '../config.js';
import { telegramGetMe, telegramSetWebhook, telegramSendMessage, telegramGetUpdates, saveTelegramToken } from '../services/telegram.js';
import { generateReply, getAiSettings } from '../services/ai.js';

/* =========================================================================
 * Router công khai: webhook từ các nền tảng (không dùng phiên đăng nhập)
 * ========================================================================= */
export const webhookRouter = Router();

webhookRouter.get('/telegram/:accountId', (req, res) => {
  const account = get('SELECT * FROM channel_accounts WHERE id = ?', [req.params.accountId]);
  if (!account) return res.status(404).json({ ok: false });
  return res.json({ ok: true, webhook: `${config.publicUrl}/api/webhooks/telegram/${account.id}` });
});

webhookRouter.post('/telegram/:accountId', asyncHandler(async (req, res) => {
  const account = get(
    'SELECT ca.*, ch.code AS channel_code FROM channel_accounts ca JOIN channels ch ON ch.id = ca.channel_id WHERE ca.id = ?',
    [req.params.accountId],
  );
  if (!account) return res.status(404).json({ ok: false });

  const update = req.body || {};
  const message = update.message || update.channel_post;
  if (!message) return res.json({ ok: true, skipped: true });

  // Chống trùng sự kiện
  const eventId = `tg_${update.update_id}`;
  const seen = get('SELECT id FROM message_events WHERE channel_account_id = ? AND event_id = ?', [account.id, eventId]);
  if (seen) return res.json({ ok: true, duplicate: true });

  const chatId = String(message.chat?.id || '');
  const displayName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(' ') || message.chat?.title || chatId;
  const text = message.text || message.caption || '[Tệp đính kèm]';

  let contact = get('SELECT * FROM contacts WHERE channel_account_id = ? AND external_id = ?', [account.id, chatId]);
  if (!contact) {
    const r = run(
      'INSERT INTO contacts (channel_account_id, external_id, display_name, phone, avatar_color) VALUES (?, ?, ?, ?, ?)',
      [account.id, chatId, displayName, null, '#0ea5e9'],
    );
    contact = get('SELECT * FROM contacts WHERE id = ?', [r.lastInsertRowid]);
  }

  let conversation = get('SELECT * FROM conversations WHERE contact_id = ? AND channel_account_id = ? ORDER BY id DESC LIMIT 1', [contact.id, account.id]);
  if (!conversation) {
    const nextCode = 1000 + get('SELECT COUNT(*) AS n FROM conversations').n + 1;
    const r = run(
      `INSERT INTO conversations (code, channel_account_id, contact_id, status, priority, subject, last_message_preview, last_message_at, unread_count)
       VALUES (?, ?, ?, 'new', 'normal', ?, ?, datetime('now'), 1)`,
      [`GC-${nextCode}`, account.id, contact.id, `Hội thoại Telegram – ${displayName}`, text.slice(0, 160)],
    );
    conversation = get('SELECT * FROM conversations WHERE id = ?', [r.lastInsertRowid]);
  }

  run(
    `INSERT INTO messages (conversation_id, external_message_id, direction, sender_type, sender_id, sender_name, content, status)
     VALUES (?, ?, 'inbound', 'contact', ?, ?, ?, 'delivered')`,
    [conversation.id, String(message.message_id || ''), contact.id, displayName, text],
  );
  run(`UPDATE conversations SET last_message_preview = ?, last_message_at = datetime('now'), unread_count = unread_count + 1, updated_at = datetime('now') WHERE id = ?`, [text.slice(0, 160), conversation.id]);
  run('INSERT INTO message_events (channel_account_id, event_id, payload_hash, status) VALUES (?, ?, ?, ?)', [account.id, eventId, String(message.message_id || ''), 'processed']);

  const fresh = get('SELECT * FROM conversations WHERE id = ?', [conversation.id]);
  broadcast('message_new', { conversation_id: conversation.id, message: { content: text, direction: 'inbound', sender_name: displayName }, conversation: fresh });

  /* -------- AI tự động (chỉ khi được bật và có kill switch tắt) -------- */
  const aiSettings = getAiSettings();
  if (aiSettings.mode === 'auto' && !aiSettings.kill_switch) {
    const history = all('SELECT direction, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 10', [conversation.id]).reverse();
    const result = await generateReply({ conversation: fresh, messages: history, user: null, mode: 'auto' });
    if (result.ok && result.confidence >= Number(aiSettings.confidence_threshold || 0.7)) {
      const sendResult = await telegramSendMessage(account.id, chatId, result.text);
      run(
        `INSERT INTO messages (conversation_id, external_message_id, direction, sender_type, sender_name, content, status, ai_generated)
         VALUES (?, ?, 'outbound', 'ai', 'AI Agent', ?, ?, 1)`,
        [conversation.id, sendResult.external_id || null, result.text, sendResult.ok ? 'sent' : 'failed'],
      );
      run(`UPDATE conversations SET last_message_preview = ?, last_message_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, [result.text.slice(0, 160), conversation.id]);
      broadcast('message_new', { conversation_id: conversation.id, message: { content: result.text, direction: 'outbound', sender_name: 'AI Agent', ai_generated: 1 } });
    }
  }

  return res.json({ ok: true });
}));

webhookRouter.get('/meta', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === config.meta.verifyToken) return res.status(200).send(challenge);
  return res.sendStatus(403);
});

webhookRouter.post('/meta', asyncHandler(async (req, res) => {
  // Xác minh chữ ký X-Hub-Signature-256 khi có app secret
  const crypto = await import('node:crypto');
  const raw = JSON.stringify(req.body || {});
  if (config.meta.appSecret && req.headers['x-hub-signature-256']) {
    const expected = 'sha256=' + crypto.createHmac('sha256', config.meta.appSecret).update(raw).digest('hex');
    if (expected !== req.headers['x-hub-signature-256']) return res.sendStatus(401);
  }
  const entries = req.body?.entry || [];
  for (const entry of entries) {
    for (const messaging of entry.messaging || []) {
      const senderId = messaging.sender?.id;
      const text = messaging.message?.text;
      if (!senderId || !text) continue;
      const account = get(`SELECT ca.* FROM channel_accounts ca JOIN channels ch ON ch.id = ca.channel_id WHERE ch.code = 'facebook' ORDER BY ca.id LIMIT 1`);
      if (!account) continue;
      let contact = get('SELECT * FROM contacts WHERE channel_account_id = ? AND external_id = ?', [account.id, senderId]);
      if (!contact) {
        const r = run('INSERT INTO contacts (channel_account_id, external_id, display_name) VALUES (?, ?, ?)', [account.id, senderId, `Facebook ${senderId}`]);
        contact = get('SELECT * FROM contacts WHERE id = ?', [r.lastInsertRowid]);
      }
      let conversation = get('SELECT * FROM conversations WHERE contact_id = ? ORDER BY id DESC LIMIT 1', [contact.id]);
      if (!conversation) {
        const nextCode = 1000 + get('SELECT COUNT(*) AS n FROM conversations').n + 1;
        const r = run('INSERT INTO conversations (code, channel_account_id, contact_id, status, subject) VALUES (?, ?, ?, ?, ?)',
          [`GC-${nextCode}`, account.id, contact.id, 'new', 'Hội thoại Facebook Messenger']);
        conversation = get('SELECT * FROM conversations WHERE id = ?', [r.lastInsertRowid]);
      }
      run(`INSERT INTO messages (conversation_id, external_message_id, direction, sender_type, sender_id, sender_name, content, status) VALUES (?, ?, 'inbound', 'contact', ?, ?, ?, 'delivered')`,
        [conversation.id, messaging.message?.mid || null, contact.id, contact.display_name, text]);
      run(`UPDATE conversations SET last_message_preview = ?, last_message_at = datetime('now'), unread_count = unread_count + 1 WHERE id = ?`, [text.slice(0, 160), conversation.id]);
      broadcast('message_new', { conversation_id: conversation.id, message: { content: text, direction: 'inbound' } });
    }
  }
  return res.sendStatus(200);
}));

/* =========================================================================
 * Router nội bộ: quản lý kết nối kênh
 * ========================================================================= */
const router = Router();
router.use(authRequired);

const CAPABILITY_LABELS = {
  send: 'Gửi tin nhắn',
  receive: 'Nhận tin nhắn',
  attachments: 'Tệp đính kèm',
  delivery: 'Trạng thái gửi',
  publish: 'Đăng bài',
};

router.get('/', requirePermission('channel.view'), (req, res) => {
  const channels = all('SELECT * FROM channels ORDER BY sort_order, id').map((ch) => {
    const accounts = all(
      `SELECT ca.*, e.full_name AS connected_by_name,
              (SELECT COUNT(*) FROM conversations c WHERE c.channel_account_id = ca.id) AS conversation_count,
              (SELECT MAX(m.sent_at) FROM messages m JOIN conversations c2 ON c2.id = m.conversation_id WHERE c2.channel_account_id = ca.id) AS last_activity
       FROM channel_accounts ca LEFT JOIN employees e ON e.id = ca.connected_by WHERE ca.channel_id = ? ORDER BY ca.id`,
      [ch.id],
    );
    return {
      ...ch,
      capabilities: String(ch.capabilities || '').split(',').filter(Boolean).map((c) => ({ code: c, label: CAPABILITY_LABELS[c] || c })),
      accounts: accounts.map((a) => ({
        ...a,
        has_secret: !!a.credentials_enc,
        credentials_enc: undefined,
        capabilities: String(a.capabilities || '').split(',').filter(Boolean),
      })),
      ready: ch.code === 'telegram',
      requirement: ch.code === 'facebook'
        ? 'Cần Meta App đã xét duyệt (Page Messenger) + Business Verification'
        : ch.code === 'zalo'
          ? 'Cần Zalo OA đã xác thực và quyền OpenAPI tương ứng gói dịch vụ'
          : ch.code === 'tiktok'
            ? 'TikTok for Developers: quyền messaging hạn chế theo khu vực, cần duyệt ứng dụng'
            : 'Chỉ cần token bot từ @BotFather',
    };
  });
  return ok(res, {
    channels,
    public_url: config.publicUrl,
    oauth_ready: { meta: !!config.meta.appId, zalo: !!config.zalo.appId, tiktok: !!config.tiktok.clientKey },
    webhook_urls: {
      meta: `${config.publicUrl}/api/webhooks/meta`,
      telegram: `${config.publicUrl}/api/webhooks/telegram/<account_id>`,
    },
  });
});

router.post('/telegram/connect', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const accountId = req.body?.account_id ? Number(req.body.account_id) : null;
  if (!token) return fail(res, 400, 'Vui lòng nhập token bot Telegram (lấy từ @BotFather).');

  let info;
  try {
    info = await telegramGetMe(token);
  } catch (err) {
    return fail(res, 400, `Không xác thực được token: ${err.message}`);
  }

  let targetId = accountId;
  if (!targetId) {
    const telegramChannel = get(`SELECT id FROM channels WHERE code = 'telegram'`).id;
    const r = run(
      `INSERT INTO channel_accounts (channel_id, name, external_id, status, connected_by, capabilities, last_checked_at)
       VALUES (?, ?, ?, 'connected', ?, ?, datetime('now'))`,
      [telegramChannel, info.first_name || info.username || 'Telegram Bot', String(info.id), req.user.employee_id, 'send,receive,attachments'],
    );
    targetId = r.lastInsertRowid;
  } else {
    run('UPDATE channel_accounts SET name = ?, external_id = ?, status = ?, last_checked_at = datetime(\'now\') WHERE id = ?',
      [info.first_name || info.username || 'Telegram Bot', String(info.id), 'connected', targetId]);
  }
  saveTelegramToken(targetId, token);

  let webhook = null;
  if (config.publicUrl.startsWith('https://')) {
    try {
      await telegramSetWebhook(token, `${config.publicUrl}/api/webhooks/telegram/${targetId}`);
      webhook = `${config.publicUrl}/api/webhooks/telegram/${targetId}`;
    } catch (err) {
      webhook = `Chưa đặt được webhook: ${err.message}`;
    }
  }

  audit(req.user, 'channel.telegram_connected', 'channel_account', targetId, clientIp(req), { bot: info.username });
  return ok(res, {
    message: `Đã kết nối bot @${info.username || info.first_name}. Tin nhắn gửi tới bot sẽ xuất hiện trong hộp thư.`,
    account_id: targetId,
    bot: info,
    webhook,
  });
}));

router.post('/accounts/:id/check', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  const account = get(
    'SELECT ca.*, ch.code AS channel_code FROM channel_accounts ca JOIN channels ch ON ch.id = ca.channel_id WHERE ca.id = ?',
    [req.params.id],
  );
  if (!account) return fail(res, 404, 'Không tìm thấy tài khoản kênh.');

  let status = 'connected';
  let detail = 'Kết nối bình thường.';

  if (account.channel_code === 'telegram') {
    const token = decryptSecret(account.credentials_enc, config.encryptionKey) || config.telegram.token;
    if (!token) {
      status = 'disconnected';
      detail = 'Chưa có token. Nhập token bot để kết nối.';
    } else {
      try {
        const info = await telegramGetMe(token);
        detail = `Bot @${info.username} hoạt động bình thường.`;
      } catch (err) {
        status = 'error';
        detail = `Token lỗi hoặc bot bị chặn: ${err.message}`;
      }
    }
  } else if (account.channel_code === 'facebook') {
    status = config.meta.appId ? 'connected' : 'limited';
    detail = config.meta.appId ? 'Đã cấu hình Meta App. Kiểm tra quyền Page trong Business Suite.' : 'Chưa cấu hình META_APP_ID trong .env.';
  } else if (account.channel_code === 'zalo') {
    status = config.zalo.appId ? 'connected' : 'limited';
    detail = config.zalo.appId ? 'Đã cấu hình Zalo App.' : 'Chưa cấu hình ZALO_APP_ID trong .env.';
  } else if (account.channel_code === 'tiktok') {
    status = config.tiktok.clientKey ? 'connected' : 'limited';
    detail = config.tiktok.clientKey ? 'Đã cấu hình TikTok Client.' : 'Chưa cấu hình TIKTOK_CLIENT_KEY trong .env.';
  }

  run(`UPDATE channel_accounts SET status = ?, last_checked_at = datetime('now') WHERE id = ?`, [status, account.id]);
  audit(req.user, 'channel.checked', 'channel_account', account.id, clientIp(req), { status });
  return ok(res, { status, detail, checked_at: new Date().toISOString() });
}));

router.post('/accounts/:id/test-send', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  const account = get('SELECT ca.*, ch.code AS channel_code FROM channel_accounts ca JOIN channels ch ON ch.id = ca.channel_id WHERE ca.id = ?', [req.params.id]);
  if (!account) return fail(res, 404, 'Không tìm thấy tài khoản kênh.');
  if (account.channel_code !== 'telegram') return fail(res, 400, 'Chỉ hỗ trợ gửi thử qua Telegram Bot API.');
  const chatId = String(req.body?.chat_id || '').trim();
  if (!chatId) return fail(res, 400, 'Vui lòng nhập chat_id người nhận (ví dụ ID Telegram của bạn).');
  const result = await telegramSendMessage(account.id, chatId, req.body?.text || 'GopChat – tin nhắn kiểm tra kết nối.');
  if (!result.ok) return fail(res, 400, result.error);
  return ok(res, { message: result.simulated ? 'Chưa có token nên chỉ lưu nội bộ.' : 'Đã gửi tin nhắn thử.', result });
}));

router.get('/accounts/:id/updates', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  const result = await telegramGetUpdates(req.params.id);
  if (!result.ok) return fail(res, 400, result.error);
  return ok(res, { updates: result.updates, count: result.updates.length });
}));

router.post('/accounts/:id/disconnect', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  const account = get('SELECT * FROM channel_accounts WHERE id = ?', [req.params.id]);
  if (!account) return fail(res, 404, 'Không tìm thấy tài khoản kênh.');
  run(`UPDATE channel_accounts SET status = 'disconnected', credentials_enc = NULL WHERE id = ?`, [account.id]);
  audit(req.user, 'channel.disconnected', 'channel_account', account.id, clientIp(req));
  return ok(res, { message: 'Đã ngắt kết nối và xoá token lưu trữ.' });
}));

router.delete('/accounts/:id', requirePermission('channel.manage'), asyncHandler(async (req, res) => {
  run('DELETE FROM channel_accounts WHERE id = ?', [req.params.id]);
  audit(req.user, 'channel.account_deleted', 'channel_account', req.params.id, clientIp(req));
  return ok(res, { message: 'Đã xoá tài khoản kênh.' });
}));

export default router;
