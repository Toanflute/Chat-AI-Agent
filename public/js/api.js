const TOKEN_KEY = 'gopchat_token';
const USER_KEY = 'gopchat_user';
const API_BASE_KEY = 'gopchat_api_base';

/**
 * Khi chạy trong trình duyệt: dùng đường dẫn tương đối (/api).
 * Khi đóng gói app iOS/Android (Capacitor) hoặc mở file tĩnh: trỏ tới máy chủ đã cấu hình.
 */
export function apiBase() {
  const stored = localStorage.getItem(API_BASE_KEY);
  if (stored) return stored.replace(/\/+$/, '');
  const isNative = location.protocol === 'capacitor:' || location.protocol === 'file:'
    || (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());
  if (isNative) return 'https://gopchat.ap.vn';
  return '';
}

export function setApiBase(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (cleaned) localStorage.setItem(API_BASE_KEY, cleaned);
  else localStorage.removeItem(API_BASE_KEY);
}

export const store = {
  get token() { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; },
  set token(value) {
    if (!value) { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); return; }
    localStorage.setItem(TOKEN_KEY, value);
  },
  get user() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  },
  set user(value) { value ? localStorage.setItem(USER_KEY, JSON.stringify(value)) : localStorage.removeItem(USER_KEY); },
  clear() { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); },
  get theme() { return localStorage.getItem('gopchat_theme') || 'light'; },
  set theme(v) { localStorage.setItem('gopchat_theme', v); },
  get fontSize() { return localStorage.getItem('gopchat_font') || 'normal'; },
  set fontSize(v) { localStorage.setItem('gopchat_font', v); },
  get motion() { return localStorage.getItem('gopchat_motion') || 'full'; },
  set motion(v) { localStorage.setItem('gopchat_motion', v); },
};

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request(method, path, body, options = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = store.token;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${apiBase()}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', 0, null);
  }

  if (res.status === 204) return { ok: true };
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { ok: false, error: text }; }

  if (!res.ok || data?.ok === false) {
    if (res.status === 401 && !path.startsWith('/auth/login')) {
      store.clear();
      if (!location.hash.startsWith('#/login')) {
        location.hash = '#/login';
        location.reload();
      }
    }
    throw new ApiError(data?.error || `Lỗi ${res.status}`, res.status, data);
  }
  return data;
}

export const api = {
  get: (path, options) => request('GET', path, undefined, options),
  post: (path, body, options) => request('POST', path, body ?? {}, options),
  patch: (path, body, options) => request('PATCH', path, body ?? {}, options),
  put: (path, body, options) => request('PUT', path, body ?? {}, options),
  del: (path, options) => request('DELETE', path, undefined, options),
};

export async function downloadFile(path, filename) {
  const res = await fetch(`${apiBase()}/api${path}`, { headers: { Authorization: `Bearer ${store.token}` }, credentials: 'same-origin' });
  if (!res.ok) throw new ApiError('Không tải được tệp.', res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'gopchat-export.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ------------------------------ Realtime (SSE) --------------------------- */
let eventSource = null;
const listeners = new Set();

export function connectRealtime() {
  if (eventSource || !store.token) return;
  try {
    eventSource = new EventSource(`${apiBase()}/api/events`);
    const forward = (name) => eventSource.addEventListener(name, (e) => {
      let data = {};
      try { data = JSON.parse(e.data); } catch { /* ignore */ }
      listeners.forEach((fn) => fn(name, data));
    });
    ['connected', 'message_new', 'conversation_updated', 'notification'].forEach(forward);
    eventSource.onerror = () => {
      eventSource?.close();
      eventSource = null;
      setTimeout(() => { if (store.token) connectRealtime(); }, 15000);
    };
  } catch { /* unsupported browser */ }
}

export function disconnectRealtime() {
  eventSource?.close();
  eventSource = null;
}

export function onRealtime(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
