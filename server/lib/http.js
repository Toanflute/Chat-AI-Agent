export const ok = (res, data = {}, status = 200) => res.status(status).json({ ok: true, ...data });
export const fail = (res, status, message, extra = {}) => res.status(status).json({ ok: false, error: message, ...extra });

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function parsePaging(req, defaultLimit = 25, maxLimit = 100) {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(maxLimit, Math.max(1, Number(req.query.limit || defaultLimit)));
  return { page, limit, offset: (page - 1) * limit };
}

export function requireFields(body, fields) {
  const missing = fields.filter((f) => body?.[f] === undefined || body?.[f] === null || body?.[f] === '');
  return missing;
}

export function toCsv(rows, columns) {
  const escape = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.label)).join(',');
  const body = rows.map((row) => columns.map((c) => escape(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(',')).join('\n');
  return `\uFEFF${header}\n${body}`;
}

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || '';
}

export function sanitizeText(value, maxLength = 5000) {
  if (value === null || value === undefined) return '';
  return String(value).slice(0, maxLength).trim();
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''));
}

export function normalisePhone(value) {
  return String(value || '').replace(/[^\d+]/g, '');
}

/** Đánh giá công thức lương an toàn: chỉ cho phép số, + - * / ( ) và biến đã khai báo */
export function evaluateFormula(formula, vars = {}) {
  // Quy ước: dấu chấm là phân cách thập phân, dấu phẩy là phân cách hàng nghìn.
  const cleaned = String(formula || '')
    .replace(/,/g, '')
    .replace(/(\d)[ \t]+(?=\d)/g, '$1');
  if (!/^[\d\s+\-*/().a-zA-Z_]+$/.test(cleaned)) return { ok: false, error: 'Công thức chứa ký tự không hợp lệ' };
  const tokens = cleaned.match(/[a-zA-Z_][a-zA-Z0-9_]*|\d+(?:\.\d+)?|[()+\-*/]/g) || [];
  let expr = '';
  for (const token of tokens) {
    if (/^[a-zA-Z_]/.test(token)) {
      if (!(token in vars)) return { ok: false, error: `Biến chưa khai báo: ${token}` };
      expr += `(${Number(vars[token]) || 0})`;
    } else {
      expr += token;
    }
  }
  try {
    // eslint-disable-next-line no-new-func
    const result = Function(`"use strict"; return (${expr});`)();
    if (typeof result !== 'number' || !Number.isFinite(result)) return { ok: false, error: 'Kết quả không hợp lệ' };
    return { ok: true, value: Math.round(result) };
  } catch (err) {
    return { ok: false, error: 'Không tính được công thức' };
  }
}
