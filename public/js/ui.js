import { icon } from './icons.js';

/* ------------------------------ Tiện ích DOM ----------------------------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function on(root, event, selector, handler) {
  const listener = (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler.call(target, e, target);
  };
  root.addEventListener(event, listener);
  return () => root.removeEventListener(event, listener);
}

export const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const attr = (value) => esc(value).replace(/`/g, '&#96;');

export function debounce(fn, wait = 280) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* -------------------------------- Định dạng ------------------------------ */
export const fmtNumber = (n) => new Intl.NumberFormat('vi-VN').format(Number(n) || 0);
export const fmtCurrency = (n) => `${new Intl.NumberFormat('vi-VN').format(Number(n) || 0)}đ`;
export const fmtPercent = (n, digits = 0) => `${(Number(n) || 0).toFixed(digits)}%`;

export function fmtDate(value, style = 'short') {
  if (!value) return '—';
  const d = new Date(typeof value === 'string' ? value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z') : value);
  if (Number.isNaN(d.getTime())) return '—';
  if (style === 'date') return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  if (style === 'time') return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (style === 'full') return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

export function timeAgo(value) {
  if (!value) return '';
  const d = new Date(typeof value === 'string' ? value.replace(' ', 'T') + (value.includes('Z') ? '' : 'Z') : value);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return 'vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} ngày`;
  return fmtDate(value, 'date');
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const PALETTE = ['#6366f1', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#22c55e'];
export function colorFor(text = '') {
  let hash = 0;
  for (let i = 0; i < String(text).length; i += 1) hash = (hash * 31 + String(text).charCodeAt(i)) % 9973;
  return PALETTE[hash % PALETTE.length];
}

/* ---------------------------------- Badge ------------------------------- */
const STATUS_MAP = {
  new: ['badge-info', 'Mới'],
  consulting: ['badge-brand', 'Đang tư vấn'],
  waiting: ['badge-warning', 'Chờ phản hồi'],
  scheduled: ['badge-brand', 'Đã hẹn'],
  hired: ['badge-success', 'Đã nhận việc'],
  closed: ['badge-neutral', 'Đóng'],
  spam: ['badge-danger', 'Spam'],
  active: ['badge-success', 'Đang hoạt động'],
  locked: ['badge-warning', 'Đã khóa'],
  disabled: ['badge-neutral', 'Vô hiệu'],
  inactive: ['badge-neutral', 'Tạm nghỉ'],
  draft: ['badge-neutral', 'Nháp'],
  pending: ['badge-warning', 'Chờ duyệt'],
  approved: ['badge-success', 'Đã duyệt'],
  rejected: ['badge-danger', 'Từ chối'],
  published: ['badge-success', 'Đã đăng'],
  failed: ['badge-danger', 'Lỗi'],
  queued: ['badge-info', 'Trong hàng đợi'],
  recruiting: ['badge-success', 'Đang tuyển'],
  paused: ['badge-warning', 'Tạm dừng'],
  filled: ['badge-brand', 'Đủ chỉ tiêu'],
  contacting: ['badge-info', 'Đang liên hệ'],
  interviewing: ['badge-brand', 'Phỏng vấn'],
  confirmed: ['badge-success', 'Đã xác nhận'],
  working: ['badge-success', 'Đang làm việc'],
  left: ['badge-neutral', 'Đã nghỉ'],
  in_progress: ['badge-brand', 'Đang xử lý'],
  review: ['badge-warning', 'Chờ duyệt'],
  done: ['badge-success', 'Hoàn thành'],
  connected: ['badge-success', 'Đã kết nối'],
  disconnected: ['badge-neutral', 'Chưa kết nối'],
  limited: ['badge-warning', 'Cần quyền bổ sung'],
  high: ['badge-danger', 'Cao'],
  normal: ['badge-neutral', 'Bình thường'],
  low: ['badge-neutral', 'Thấp'],
  ok: ['badge-success', 'Thành công'],
  error: ['badge-danger', 'Lỗi'],
  warning: ['badge-warning', 'Cảnh báo'],
  archived: ['badge-neutral', 'Lưu trữ'],
  success: ['badge-success', 'Thành công'],
};

export function statusBadge(code, label) {
  const [cls, text] = STATUS_MAP[code] || ['badge-neutral', code || '—'];
  return `<span class="badge ${cls}"><span class="dot"></span>${esc(label || text)}</span>`;
}

/* --------------------------------- Toast -------------------------------- */
let toastRoot = null;
export function toast(message, type = 'info', title = '') {
  if (!toastRoot) toastRoot = document.getElementById('toast-root');
  if (!toastRoot) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="bar"></span><div class="body">${title ? `<div class="title">${esc(title)}</div>` : ''}<div>${esc(message)}</div></div>`;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, type === 'error' ? 5200 : 3200);
}

export const toastSuccess = (m, t) => toast(m, 'success', t);
export const toastError = (m, t) => toast(m, 'error', t || 'Có lỗi xảy ra');

/* --------------------------------- Modal -------------------------------- */
export function openModal({ title = '', body = '', footer = '', wide = false, narrow = false, onMount, closable = true }) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''} ${narrow ? 'narrow' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        ${closable ? `<button class="x" data-close aria-label="Đóng">${icon('x', 16)}</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  root.appendChild(backdrop);

  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = '';
  };
  const onKey = (e) => { if (e.key === 'Escape' && closable) close(); };
  document.addEventListener('keydown', onKey);
  document.body.style.overflow = 'hidden';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && closable) close();
    if (e.target.closest('[data-close]')) close();
  });
  onMount?.(backdrop, close);
  setTimeout(() => backdrop.querySelector('input,textarea,select,button')?.focus(), 60);
  return { close, el: backdrop };
}

export function confirmDialog({ title = 'Xác nhận', message = '', confirmText = 'Đồng ý', danger = false }) {
  return new Promise((resolve) => {
    const { close } = openModal({
      title,
      narrow: true,
      body: `<p style="font-size:14px;line-height:1.65;color:var(--text-2)">${esc(message)}</p>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok">${esc(confirmText)}</button>`,
      onMount(el) {
        el.querySelector('#confirm-ok').addEventListener('click', () => { close(); resolve(true); });
        el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) resolve(false); });
      },
    });
  });
}

export function promptDialog({ title, label, value = '', placeholder = '', type = 'text', hint = '' }) {
  return new Promise((resolve) => {
    const { close } = openModal({
      title,
      narrow: true,
      body: `<div class="form-group"><label class="form-label">${esc(label)}</label>
        <input class="input" id="prompt-input" type="${type}" value="${attr(value)}" placeholder="${attr(placeholder)}" />
        ${hint ? `<span class="form-hint">${esc(hint)}</span>` : ''}</div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="prompt-ok">Xác nhận</button>`,
      onMount(el) {
        const input = el.querySelector('#prompt-input');
        const done = () => { const v = input.value.trim(); if (v) { close(); resolve(v); } else input.focus(); };
        el.querySelector('#prompt-ok').addEventListener('click', done);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
        el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) resolve(null); });
      },
    });
  });
}

/* -------------------------------- Skeleton ------------------------------ */
export function skeletonList(rows = 5) {
  return `<div style="padding:14px;display:grid;gap:11px">${Array.from({ length: rows }).map(() =>
    `<div style="display:flex;gap:11px;align-items:center"><div class="skeleton" style="width:40px;height:40px;border-radius:11px"></div>
     <div style="flex:1;display:grid;gap:7px"><div class="skeleton" style="height:11px;width:55%"></div><div class="skeleton" style="height:10px;width:78%"></div></div></div>`).join('')}</div>`;
}

export function emptyState(title, description, iconName = 'inbox', action = '') {
  return `<div class="empty-state"><div class="ico">${icon(iconName, 26)}</div><h3>${esc(title)}</h3><p>${esc(description)}</p>${action ? `<div style="margin-top:16px">${action}</div>` : ''}</div>`;
}

export function setBusy(button, busy = true, label) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spin"></span> ${esc(label || 'Đang xử lý...')}`;
  } else {
    button.disabled = false;
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toastSuccess('Đã sao chép.');
  } catch {
    toast('Không sao chép được, hãy chọn thủ công.', 'warning');
  }
}

export function applyTheme() {
  const theme = localStorage.getItem('gopchat_theme') || 'light';
  const font = localStorage.getItem('gopchat_font') || 'normal';
  const motion = localStorage.getItem('gopchat_motion') || 'full';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-font', font);
  document.documentElement.setAttribute('data-motion', motion);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#070b16' : '#5b5bf5');
}

export function toggleTheme() {
  const next = (localStorage.getItem('gopchat_theme') || 'light') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('gopchat_theme', next);
  applyTheme();
  return next;
}
