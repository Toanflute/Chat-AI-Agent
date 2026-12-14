import { get, run } from '../db.js';
import { config } from '../config.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';

const API = 'https://api.telegram.org';

function accountToken(accountId) {
  const account = get(
    `SELECT ca.*, c.code AS channel_code FROM channel_accounts ca JOIN channels c ON c.id = ca.channel_id WHERE ca.id = ?`,
    [accountId],
  );
  if (!account) return { account: null, token: null };
  const stored = decryptSecret(account.credentials_enc, config.encryptionKey);
  return { account, token: stored || config.telegram.token || null };
}

export function saveTelegramToken(accountId, token) {
  run('UPDATE channel_accounts SET credentials_enc = ?, status = ?, last_checked_at = datetime(\'now\') WHERE id = ?', [
    encryptSecret(token, config.encryptionKey), 'connected', accountId,
  ]);
}

export async function telegramGetMe(token) {
  const res = await fetch(`${API}/bot${token}/getMe`, { signal: AbortSignal.timeout(12000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.description || 'Token không hợp lệ');
  return data.result;
}

export async function telegramSetWebhook(token, url) {
  const res = await fetch(`${API}/bot${token}/setWebhook?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(12000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.description || 'Không đặt được webhook');
  return data;
}

export async function telegramSendMessage(accountId, chatId, text) {
  const { account, token } = accountToken(accountId);
  if (!account) return { ok: false, error: 'Không tìm thấy tài khoản kênh.' };
  if (!token) {
    return { ok: true, simulated: true, message: 'Chưa cấu hình token Telegram. Tin nhắn được lưu trong hộp thư nhưng chưa gửi ra ngoài.' };
  }
  try {
    const res = await fetch(`${API}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return { ok: false, error: data.description || `Telegram lỗi ${res.status}` };
    return { ok: true, external_id: String(data.result?.message_id || '') };
  } catch (err) {
    return { ok: false, error: 'Không gửi được tin nhắn ra Telegram (kiểm tra kết nối mạng).' };
  }
}

export async function telegramGetUpdates(accountId) {
  const { token } = accountToken(accountId);
  if (!token) return { ok: false, error: 'Chưa cấu hình token Telegram.' };
  const res = await fetch(`${API}/bot${token}/getUpdates?limit=50&timeout=0`, { signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  return res.ok && data.ok ? { ok: true, updates: data.result || [] } : { ok: false, error: data.description || 'Lỗi Telegram' };
}
