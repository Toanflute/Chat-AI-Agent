import { all, get, run, getSetting } from '../db.js';
import { config } from '../config.js';
import { decryptSecret } from '../lib/crypto.js';

const MODE_LABELS = { off: 'Tắt AI', suggest: 'AI đề xuất', auto: 'AI tự động', classify: 'Phân loại' };

export function getAiSettings() {
  return get('SELECT * FROM ai_settings WHERE id = 1') || {
    mode: 'suggest', kill_switch: 0, provider_id: null, model: null, confidence_threshold: 0.7,
    business_hours: '08:00-17:30', daily_budget: 200000, monthly_budget: 4000000, language: 'vi',
    tone: 'thân thiện', max_length: 220, transfer_topics: '[]',
  };
}

export function resolveSecret({ userId = null, providerId = null } = {}) {
  if (userId) {
    const personal = get(
      'SELECT * FROM ai_secret_refs WHERE scope = ? AND owner_user_id = ? ORDER BY id DESC LIMIT 1',
      ['personal', userId],
    );
    if (personal) {
      const key = decryptSecret(personal.secret_enc, config.encryptionKey);
      if (key) return { key, scope: 'personal', last4: personal.last4 };
    }
  }
  const company = providerId
    ? get('SELECT * FROM ai_secret_refs WHERE scope = ? AND provider_id = ? ORDER BY id DESC LIMIT 1', ['company', providerId])
    : get('SELECT * FROM ai_secret_refs WHERE scope = ? ORDER BY id DESC LIMIT 1', ['company']);
  if (company) {
    const key = decryptSecret(company.secret_enc, config.encryptionKey);
    if (key) return { key, scope: 'company', last4: company.last4 };
  }
  if (config.ai.apiKey) return { key: config.ai.apiKey, scope: 'env', last4: config.ai.apiKey.slice(-4) };
  return null;
}

export function todaySpend() {
  const row = get(`SELECT COALESCE(SUM(cost), 0) AS total FROM ai_usage_log WHERE date(created_at) = date('now')`);
  return row?.total || 0;
}

export function monthSpend() {
  const row = get(`SELECT COALESCE(SUM(cost), 0) AS total FROM ai_usage_log WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`);
  return row?.total || 0;
}

export function isWithinBusinessHours(range) {
  try {
    const [start, end] = String(range || '08:00-17:30').split('-');
    const now = new Date();
    const hhmm = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    return hhmm >= sh * 60 + sm && hhmm <= eh * 60 + em;
  } catch {
    return true;
  }
}

function knowledgeFor(projectId) {
  if (!projectId) return '';
  const rows = all(`SELECT title, content FROM ai_knowledge_sources WHERE status = 'active' AND (project_id = ? OR project_id IS NULL) LIMIT 5`, [projectId]);
  return rows.map((r) => `### ${r.title}\n${r.content}`).join('\n\n');
}

function buildSystemPrompt(settings, project, knowledge) {
  return [
    'Bạn là trợ lý tư vấn tuyển dụng của GopChat, trả lời bằng tiếng Việt.',
    `Giọng điệu: ${settings.tone || 'thân thiện, chuyên nghiệp'}. Độ dài tối đa: ${settings.max_length || 220} từ.`,
    'QUY TẮC BẮT BUỘC:',
    '- Chỉ sử dụng thông tin trong phần DỮ LIỆU DỰ ÁN và lịch sử hội thoại. Không bịa mức lương, phúc lợi, địa chỉ.',
    '- Nếu thiếu thông tin, hãy hỏi lại một câu ngắn gọn thay vì đoán.',
    '- Không hứa hẹn ngoài dữ liệu. Không thu thập dữ liệu nhạy cảm (CCCD, tài khoản ngân hàng) trong chat.',
    '- Không đưa ra quyết định tuyển/loại ứng viên dựa trên thuộc tính nhạy cảm.',
    '- Nếu gặp chủ đề: ' + (JSON.parse(settings.transfer_topics || '[]').join(', ') || 'khiếu nại, pháp lý') + ' → đề xuất chuyển nhân viên.',
    project ? `\nDỮ LIỆU DỰ ÁN:\n- Tên: ${project.name}\n- Địa điểm: ${project.location || 'đang cập nhật'}\n- Mức lương: ${project.salary_range || 'đang cập nhật'}\n- Ca làm: ${project.shift || 'đang cập nhật'}\n- Ngày làm: ${project.work_days || 'đang cập nhật'}\n- Mô tả: ${project.description || ''}` : '',
    knowledge ? `\nTÀI LIỆU/FAQ:\n${knowledge}` : '',
  ].filter(Boolean).join('\n');
}

function mockResponse({ settings, project, messages, knowledge }) {
  const lastInbound = [...messages].reverse().find((m) => m.direction === 'inbound')?.content || '';
  const text = lastInbound.toLowerCase();
  const salary = project?.salary_range || 'thỏa thuận theo vị trí';
  const location = project?.location || 'địa điểm dự án';

  let reply;
  if (/(lương|thu nhập|bao nhiêu tiền|trả lương)/.test(text)) {
    reply = `Dạ vị trí ${project?.name || 'này'} bên em đang có mức thu nhập ${salary}/tháng, đã gồm phụ cấp chuyên cần và ăn ca. Anh/chị cho em xin số điện từng làm để em tư vấn kỹ hơn nhé.`;
  } else if (/(ca làm|giờ làm|mấy giờ|tăng ca|ca đêm)/.test(text)) {
    reply = `Dạ ca làm việc bên em: ${project?.shift || 'ca ngày 08:00–17:00'}, ngày làm ${project?.work_days || 'thứ 2 – thứ 6'}. Có tăng ca theo lịch sản xuất, lương tăng ca tính 150% ngày thường ạ. Anh/chị sắp xếp được ca nào để em ghi nhận?`;
  } else if (/(chỗ ở|ký túc|nhà ở|xe|đưa đón|đi lại)/.test(text)) {
    reply = `Dạ bên em có hỗ trợ xe đưa đón tuyến và phụ cấp ăn ca. Anh/chị đang ở khu vực nào để em kiểm tra tuyến xe gần nhất ạ?`;
  } else if (/(hồ sơ|giấy tờ|nộp|phỏng vấn|ứng tuyển)/.test(text)) {
    reply = `Dạ hồ sơ chỉ cần CCCD photo và số điện thoại thôi ạ. Anh/chị cho em xin họ tên, năm sinh và khu vực đang ở, em tạo hồ sơ và hẹn lịch phỏng vấn tại ${location} nhé.`;
  } else if (/(còn tuyển|tuyển không|vị trí)/.test(text)) {
    reply = `Dạ bên em vẫn còn tuyển vị trí ${project?.name || 'này'} tại ${location} ạ. Anh/chị quan tâm ca ngày hay ca đêm để em gửi thông tin chi tiết?`;
  } else {
    reply = `Dạ em đã nhận được tin nhắn của anh/chị về vị trí ${project?.name || 'tuyển dụng'}. Anh/chị cho em biết thêm mình đang quan tâm mức lương, ca làm hay hồ sơ để em tư vấn chính xác ạ.`;
  }

  return {
    text: reply.slice(0, Math.max(120, Number(settings.max_length || 220) * 4)),
    confidence: 0.78,
    tokensIn: 420,
    tokensOut: Math.ceil(reply.length / 4),
  };
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, system, messages, maxTokens, temperature }) {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.direction === 'inbound' ? 'user' : 'assistant', content: m.content }))],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Nhà cung cấp AI trả về lỗi ${res.status}`);
  const data = await res.json();
  return {
    text: data.choices?.[0]?.message?.content?.trim() || '',
    tokensIn: data.usage?.prompt_tokens || 0,
    tokensOut: data.usage?.completion_tokens || 0,
  };
}

async function callAnthropic({ baseUrl, apiKey, model, system, messages, maxTokens, temperature }) {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      system,
      max_tokens: maxTokens,
      temperature,
      messages: messages.map((m) => ({ role: m.direction === 'inbound' ? 'user' : 'assistant', content: m.content || '' })),
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Anthropic trả về lỗi ${res.status}`);
  const data = await res.json();
  return {
    text: (data.content || []).map((c) => c.text || '').join('').trim(),
    tokensIn: data.usage?.input_tokens || 0,
    tokensOut: data.usage?.output_tokens || 0,
  };
}

/**
 * Sinh câu trả lời đề xuất cho một hội thoại.
 * Không bao giờ tự gửi. Caller quyết định gửi hay không.
 */
export async function generateReply({ conversation, messages, user, mode = 'suggest' }) {
  const settings = getAiSettings();
  const started = Date.now();

  if (settings.kill_switch) {
    return { ok: false, code: 'KILL_SWITCH', error: 'AI đang bị tạm dừng bởi quản trị viên (kill switch).' };
  }
  if (settings.mode === 'off' && mode !== 'classify') {
    return { ok: false, code: 'AI_OFF', error: 'AI đang tắt. Bật trong Cài đặt AI để dùng tính năng này.' };
  }
  if (todaySpend() >= Number(settings.daily_budget || 0) && Number(settings.daily_budget) > 0) {
    return { ok: false, code: 'BUDGET', error: 'Đã đạt ngân sách AI trong ngày. Liên hệ quản trị viên để tăng hạn mức.' };
  }

  const project = conversation?.project_id
    ? get('SELECT * FROM projects WHERE id = ?', [conversation.project_id])
    : null;
  const knowledge = knowledgeFor(conversation?.project_id);
  const system = buildSystemPrompt(settings, project, knowledge);

  const provider = settings.provider_id
    ? get('SELECT * FROM ai_providers WHERE id = ?', [settings.provider_id])
    : get(`SELECT * FROM ai_providers WHERE code = ?`, [config.ai.defaultProvider]) || get('SELECT * FROM ai_providers ORDER BY id LIMIT 1');

  let result;
  let providerCode = provider?.adapter || 'mock';
  let model = settings.model || config.ai.model || 'gopchat-mock-1';
  let status = 'ok';
  let errorMessage = null;

  try {
    if (!provider || provider.adapter === 'mock') {
      result = mockResponse({ settings, project, messages, knowledge });
      providerCode = 'mock';
    } else {
      const secret = resolveSecret({ userId: user?.id, providerId: provider.id });
      if (!secret?.key) {
        throw Object.assign(new Error('Chưa cấu hình khóa API cho nhà cung cấp AI này.'), { code: 'NO_KEY' });
      }
      const payload = {
        baseUrl: provider.base_url || '',
        apiKey: secret.key,
        model,
        system,
        messages: messages.slice(-12),
        maxTokens: 600,
        temperature: 0.4,
      };
      result = provider.adapter === 'anthropic' ? await callAnthropic(payload) : await callOpenAiCompatible(payload);
    }
  } catch (err) {
    status = 'error';
    errorMessage = err.code === 'NO_KEY' ? err.message : 'Không gọi được nhà cung cấp AI. Kiểm tra kết nối hoặc khóa API.';
    run(
      `INSERT INTO ai_usage_log (user_id, conversation_id, mode, provider, model, tokens_in, tokens_out, cost, latency_ms, status)
       VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
      [user?.id || null, conversation?.id || null, mode, providerCode, model, Date.now() - started, status],
    );
    return { ok: false, code: 'PROVIDER_ERROR', error: errorMessage };
  }

  const cost = Math.max(1, Math.round(((result.tokensIn || 0) * 0.15 + (result.tokensOut || 0) * 0.6) / 1000) * 100);
  run(
    `INSERT INTO ai_usage_log (user_id, conversation_id, mode, provider, model, tokens_in, tokens_out, cost, latency_ms, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ok')`,
    [user?.id || null, conversation?.id || null, mode, providerCode, model, result.tokensIn || 0, result.tokensOut || 0, cost, Date.now() - started],
  );

  return {
    ok: true,
    text: result.text,
    confidence: result.confidence ?? 0.75,
    provider: providerCode,
    model,
    cost,
    latencyMs: Date.now() - started,
    modeLabel: MODE_LABELS[mode] || mode,
    needsHumanReview: (result.confidence ?? 0.75) < Number(settings.confidence_threshold || 0.7),
    knowledgeUsed: !!knowledge,
  };
}

export async function testProvider(providerId, apiKey) {
  const provider = get('SELECT * FROM ai_providers WHERE id = ?', [providerId]);
  if (!provider) return { ok: false, error: 'Không tìm thấy nhà cung cấp.' };
  if (provider.adapter === 'mock') return { ok: true, message: 'Nhà cung cấp mẫu luôn sẵn sàng.' };
  const key = apiKey || resolveSecret({ providerId })?.key;
  if (!key) return { ok: false, error: 'Chưa có khóa API.' };
  if (provider.adapter === 'anthropic') {
    try {
      const res = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(12000) });
      return res.ok ? { ok: true, message: 'Kết nối thành công.' } : { ok: false, error: `Khóa không hợp lệ (${res.status}).` };
    } catch { return { ok: false, error: 'Không kết nối được tới Anthropic.' }; }
  }
  try {
    const res = await fetch(`${(provider.base_url || '').replace(/\/$/, '')}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(12000) });
    return res.ok ? { ok: true, message: 'Kết nối thành công.' } : { ok: false, error: `Khóa không hợp lệ (${res.status}).` };
  } catch { return { ok: false, error: 'Không kết nối được tới nhà cung cấp.' }; }
}

export { MODE_LABELS };
