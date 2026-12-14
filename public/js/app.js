import { api, store, connectRealtime, disconnectRealtime, onRealtime } from './api.js';
import { icon } from './icons.js';
import {
  $, esc, applyTheme, toggleTheme, toast, toastError, fmtDate, timeAgo, initials, colorFor,
  debounce, openModal, statusBadge,
} from './ui.js';

import loginView from './views/login.js';
import dashboardView from './views/dashboard.js';
import inboxView from './views/inbox.js';
import projectsView from './views/projects.js';
import candidatesView from './views/candidates.js';
import contentView from './views/content.js';
import aiView from './views/ai.js';
import employeesView from './views/employees.js';
import reportsView from './views/reports.js';
import settingsView from './views/settings.js';

const app = document.getElementById('app');

const NAV = [
  {
    group: 'Điều hành',
    items: [{ id: 'dashboard', label: 'Tổng quan', icon: 'dashboard', perm: 'dashboard.view' }],
  },
  {
    group: 'Tuyển dụng',
    items: [
      { id: 'inbox', label: 'Hộp thư', icon: 'inbox', perm: 'inbox.view', badge: 'unread' },
      { id: 'projects', label: 'Dự án', icon: 'briefcase', perm: 'project.view' },
      { id: 'candidates', label: 'Ứng viên', icon: 'users', perm: 'candidate.view' },
      { id: 'content', label: 'Nội dung', icon: 'file', perm: 'content.view' },
    ],
  },
  {
    group: 'Vận hành & AI',
    items: [
      { id: 'ai', label: 'AI Command Center', icon: 'cpu', perm: 'ai.view' },
      { id: 'employees', label: 'Nhân viên', icon: 'user', perm: 'employee.view' },
      { id: 'reports', label: 'Báo cáo', icon: 'chart', perm: 'report.view' },
      { id: 'settings', label: 'Cài đặt', icon: 'settings', perm: 'settings.manage' },
    ],
  },
];

const TITLES = {
  dashboard: ['Tổng quan', 'Toàn cảnh hoạt động tuyển dụng và hộp thư'],
  inbox: ['Hộp thư hợp nhất', 'Tin nhắn từ mọi kênh trong một nơi'],
  projects: ['Dự án tuyển dụng', 'Quản lý dự án, vị trí và chính sách lương'],
  candidates: ['Ứng viên', 'Hồ sơ, lịch sử tư vấn và trạng thái'],
  content: ['Nội dung & Chiến dịch', 'Kho nội dung, duyệt bài và lịch đăng'],
  ai: ['AI Command Center', 'Master Agent, nhiệm vụ và kiểm soát chi phí'],
  employees: ['Nhân viên & Phân quyền', 'Tài khoản, vai trò và nhóm làm việc'],
  reports: ['Báo cáo & Nhật ký', 'KPI, hiệu suất và audit log'],
  settings: ['Cài đặt hệ thống', 'Kênh kết nối, bảo mật và sao lưu'],
};

const state = {
  user: null,
  route: { name: 'dashboard', params: {}, query: new URLSearchParams() },
  unread: 0,
  notifications: 0,
  cleanup: null,
  shellMounted: false,
};

/* ------------------------------- Điều hướng ----------------------------- */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [pathPart, queryPart] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  return {
    name: segments[0] || 'dashboard',
    params: { id: segments[1] ? decodeURIComponent(segments[1]) : null },
    query: new URLSearchParams(queryPart || ''),
  };
}

export function navigate(path) {
  if (location.hash === `#${path}`) return render();
  location.hash = `#${path}`;
}

export const go = navigate;

const VIEWS = {
  dashboard: dashboardView,
  inbox: inboxView,
  projects: projectsView,
  candidates: candidatesView,
  content: contentView,
  ai: aiView,
  employees: employeesView,
  reports: reportsView,
  settings: settingsView,
};

function canSee(item) {
  return !item.perm || state.user?.permissions?.includes(item.perm);
}

function renderSidebar(active) {
  return `
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-head">
        <span class="logo-mark">G</span>
        <span class="logo-text">GopChat</span>
        <span class="ver">v1.0</span>
      </div>
      <nav class="nav">
        ${NAV.map((group) => {
          const items = group.items.filter(canSee);
          if (!items.length) return '';
          return `<div class="nav-group-label">${esc(group.group)}</div>
            ${items.map((item) => `
              <a class="nav-item ${active === item.id ? 'active' : ''}" href="#/${item.id}" data-nav="${item.id}">
                <span class="nav-icon">${icon(item.icon, 18)}</span>
                <span>${esc(item.label)}</span>
                ${item.badge === 'unread' && state.unread ? `<span class="nav-badge" data-unread-badge>${state.unread > 99 ? '99+' : state.unread}</span>` : ''}
              </a>`).join('')}`;
        }).join('')}
      </nav>
      <div class="sidebar-foot">
        <div class="user-chip">
          <span class="avatar sm" style="background:${esc(state.user?.avatar_color || colorFor(state.user?.full_name))}">${esc(initials(state.user?.full_name || ''))}</span>
          <div class="meta">
            <div class="name">${esc(state.user?.full_name || '')}</div>
            <div class="role">${esc((state.user?.role_names || []).join(' · '))}</div>
          </div>
        </div>
      </div>
    </aside>
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>`;
}

function renderTopbar() {
  const [title, sub] = TITLES[state.route.name] || ['GopChat', ''];
  return `
    <header class="topbar">
      <button class="icon-btn mobile-topbar-btn" id="menu-btn" aria-label="Mở menu">${icon('menu', 18)}</button>
      <div>
        <div class="topbar-title" id="page-title">${esc(title)}</div>
        <div class="topbar-sub" id="page-sub">${esc(sub)}</div>
      </div>
      <div class="topbar-spacer"></div>
      <div class="searchbox" id="global-search-wrap">
        <span>${icon('search', 16)}</span>
        <input id="global-search" type="search" placeholder="Tìm hội thoại, ứng viên, dự án..." autocomplete="off" />
        <div id="search-results" style="display:none;position:absolute;top:44px;left:0;right:0;background:var(--surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow-lg);max-height:400px;overflow:auto;z-index:60;padding:6px"></div>
      </div>
      <button class="icon-btn" id="theme-btn" aria-label="Đổi giao diện">${icon(store.theme === 'dark' ? 'sun' : 'moon', 18)}</button>
      <button class="icon-btn" id="notif-btn" aria-label="Thông báo">
        ${icon('bell', 18)}${state.notifications ? '<span class="dot"></span>' : ''}
      </button>
      <button class="icon-btn" id="profile-btn" aria-label="Tài khoản" style="overflow:hidden">
        <span class="avatar sm" style="background:${esc(state.user?.avatar_color || '#6366f1')};width:100%;height:100%;border-radius:9px">${esc(initials(state.user?.full_name || ''))}</span>
      </button>
    </header>`;
}

function renderMobileNav(active) {
  const items = [
    { id: 'dashboard', label: 'Tổng quan', icon: 'dashboard', perm: 'dashboard.view' },
    { id: 'inbox', label: 'Hộp thư', icon: 'inbox', perm: 'inbox.view', badge: true },
    { id: 'projects', label: 'Dự án', icon: 'briefcase', perm: 'project.view' },
    { id: 'candidates', label: 'Ứng viên', icon: 'users', perm: 'candidate.view' },
    { id: 'ai', label: 'AI', icon: 'cpu', perm: 'ai.view' },
  ].filter(canSee);
  return `<nav class="mobile-nav">
    ${items.map((item) => `<a href="#/${item.id}" class="${active === item.id ? 'active' : ''}">
      ${icon(item.icon, 21)}<span>${esc(item.label)}</span>
      ${item.badge && state.unread ? `<span class="n" data-unread-badge>${state.unread > 9 ? '9+' : state.unread}</span>` : ''}
    </a>`).join('')}
  </nav>`;
}

function renderShell() {
  const active = state.route.name;
  app.innerHTML = `
    <div class="shell">
      ${renderSidebar(active)}
      <div class="main">
        ${renderTopbar()}
        <main class="content" id="view"></main>
      </div>
      ${renderMobileNav(active)}
    </div>`;
  bindShell();
  state.shellMounted = true;
}

function updateNavState() {
  const active = state.route.name;
  document.querySelectorAll('[data-nav]').forEach((el) => el.classList.toggle('active', el.dataset.nav === active));
  document.querySelectorAll('.mobile-nav a').forEach((el) => el.classList.toggle('active', el.getAttribute('href') === `#/${active}`));
  const [title, sub] = TITLES[active] || ['GopChat', ''];
  const t = document.getElementById('page-title');
  const s = document.getElementById('page-sub');
  if (t) t.textContent = title;
  if (s) s.textContent = sub;
}

function bindShell() {
  document.getElementById('menu-btn')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('open');
    document.getElementById('sidebar-backdrop')?.classList.toggle('show');
  });
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('show');
  });
  document.getElementById('theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    document.getElementById('theme-btn').innerHTML = icon(store.theme === 'dark' ? 'sun' : 'moon', 18);
  });
  document.getElementById('notif-btn')?.addEventListener('click', showNotifications);
  document.getElementById('profile-btn')?.addEventListener('click', showProfileMenu);

  const search = document.getElementById('global-search');
  const results = document.getElementById('search-results');
  if (search) {
    const run = debounce(async () => {
      const q = search.value.trim();
      if (q.length < 2) { results.style.display = 'none'; return; }
      try {
        const data = await api.get(`/system/search?q=${encodeURIComponent(q)}`);
        if (!data.results.length) {
          results.innerHTML = `<div style="padding:14px;font-size:13px;color:var(--muted)">Không tìm thấy kết quả cho "${esc(q)}"</div>`;
        } else {
          const label = { conversation: 'Hội thoại', candidate: 'Ứng viên', project: 'Dự án', content: 'Nội dung' };
          results.innerHTML = data.results.map((r) => `
            <a href="#${esc(r.link || '/dashboard')}" data-search-go style="display:flex;gap:10px;padding:9px 11px;border-radius:9px;text-decoration:none;color:inherit" onmouseover="this.style.background='var(--surface-2)'" onmouseout="this.style.background='transparent'">
              <span class="badge badge-neutral" style="flex:0 0 auto">${esc(label[r.type] || r.type)}</span>
              <span style="min-width:0;flex:1"><div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.title || '')}</div>
              <div style="font-size:11.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.subtitle || '')}</div></span>
            </a>`).join('');
        }
        results.style.display = 'block';
      } catch { results.style.display = 'none'; }
    }, 300);
    search.addEventListener('input', run);
    search.addEventListener('focus', () => { if (search.value.trim().length >= 2) results.style.display = 'block'; });
    document.addEventListener('click', (e) => {
      if (!document.getElementById('global-search-wrap')?.contains(e.target)) results.style.display = 'none';
      if (e.target.closest('[data-search-go]')) search.value = '';
    });
  }
}

async function showNotifications() {
  const { close } = openModal({
    title: 'Thông báo',
    body: `<div id="notif-list"><div class="skeleton" style="height:52px;margin-bottom:9px"></div><div class="skeleton" style="height:52px"></div></div>`,
    footer: `<button class="btn" id="notif-read-all">Đánh dấu tất cả đã đọc</button><button class="btn btn-primary" data-close>Đóng</button>`,
    onMount: async (el) => {
      const list = el.querySelector('#notif-list');
      try {
        const data = await api.get('/system/notifications');
        state.notifications = data.unread;
        list.innerHTML = data.notifications.length
          ? data.notifications.map((n) => `<div style="padding:11px 13px;border-radius:10px;background:${n.read_at ? 'transparent' : 'var(--brand-50)'};margin-bottom:6px;cursor:pointer" data-notif="${n.id}" data-link="${esc(n.link || '')}">
              <div style="font-size:13px;font-weight:600">${esc(n.title)}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:2px">${esc(n.body || '')}</div>
              <div style="font-size:10.5px;color:var(--muted);margin-top:4px">${esc(timeAgo(n.created_at))}</div>
            </div>`).join('')
          : `<div style="padding:26px;text-align:center;color:var(--muted);font-size:13px">Không có thông báo mới.</div>`;
        list.querySelectorAll('[data-notif]').forEach((item) => item.addEventListener('click', async () => {
          await api.post(`/system/notifications/${item.dataset.notif}/read`).catch(() => {});
          if (item.dataset.link) { close(); navigate(item.dataset.link); }
        }));
      } catch (err) { list.innerHTML = `<div class="modal-error">${esc(err.message)}</div>`; }
      el.querySelector('#notif-read-all')?.addEventListener('click', async () => {
        await api.post('/system/notifications/read-all').catch(() => {});
        state.notifications = 0;
        document.querySelector('#notif-btn .dot')?.remove();
        close();
        toast('Đã đánh dấu tất cả đã đọc.');
      });
    },
  });
}

function showProfileMenu() {
  openModal({
    title: 'Tài khoản của bạn',
    narrow: true,
    body: `
      <div style="display:flex;gap:13px;align-items:center;margin-bottom:18px">
        <span class="avatar lg" style="background:${esc(state.user?.avatar_color || '#6366f1')}">${esc(initials(state.user?.full_name || ''))}</span>
        <div><div style="font-weight:700;font-size:15px">${esc(state.user?.full_name || '')}</div>
        <div style="font-size:12.5px;color:var(--muted)">${esc((state.user?.role_names || []).join(' · '))}</div></div>
      </div>
      <div class="kv"><span class="k">Email</span><span class="v">${esc(state.user?.email || '')}</span></div>
      <div class="kv"><span class="k">Mã nhân viên</span><span class="v">${esc(state.user?.employee_code || '—')}</span></div>
      <div class="kv"><span class="k">Bộ phận</span><span class="v">${esc(state.user?.department || '—')}</span></div>
      <div class="kv"><span class="k">MFA</span><span class="v">${state.user?.mfa_enabled ? 'Đã bật' : 'Chưa bật'}</span></div>
      <div class="divider"></div>
      <div style="display:grid;gap:8px">
        <button class="btn btn-block" id="pm-settings">${icon('settings', 16)} Cài đặt tài khoản & bảo mật</button>
        <button class="btn btn-block" id="pm-install">${icon('download', 16)} Cài GopChat lên thiết bị</button>
        <button class="btn btn-block btn-danger" id="pm-logout">${icon('logout', 16)} Đăng xuất</button>
      </div>`,
    onMount(el, close) {
      el.querySelector('#pm-settings').addEventListener('click', () => { close(); navigate('/settings?tab=account'); });
      el.querySelector('#pm-install').addEventListener('click', async () => {
        if (window.__installPrompt) { window.__installPrompt.prompt(); window.__installPrompt = null; }
        else toast('Trên iPhone: bấm nút Chia sẻ → "Thêm vào MH chính". Trên Android/Chrome: menu ⋮ → "Cài đặt ứng dụng".', 'info', 'Cài đặt PWA');
      });
      el.querySelector('#pm-logout').addEventListener('click', async () => {
        try { await api.post('/auth/logout'); } catch { /* ignore */ }
        store.clear();
        disconnectRealtime();
        location.hash = '';
        window.location.reload();
      });
    },
  });
}

/* -------------------------------- Render -------------------------------- */
async function render() {
  state.route = parseHash();
  const name = state.route.name;

  if (!state.user) {
    app.innerHTML = '';
    await loginView(app, { onLogin: handleLogin });
    return;
  }

  if (name === 'login') { navigate('/dashboard'); return; }
  if (!VIEWS[name]) { navigate('/dashboard'); return; }

  if (!state.shellMounted || !document.querySelector('.shell')) renderShell();
  updateNavState();

  const view = VIEWS[name];
  const container = document.getElementById('view');
  container.innerHTML = '';
  state.cleanup?.();
  state.cleanup = null;

  try {
    const cleanup = await view(container, {
      params: state.route.params,
      query: state.route.query,
      user: state.user,
      navigate,
      refreshUser: loadMe,
    });
    if (typeof cleanup === 'function') state.cleanup = cleanup;
  } catch (err) {
    if (err?.status === 401) return;
    container.innerHTML = `<div class="card"><div class="card-body">
      <div class="note-box danger"><strong>Không tải được trang.</strong><br/>${esc(err.message || 'Lỗi không xác định')}</div>
      <button class="btn" style="margin-top:14px" onclick="location.reload()">Tải lại</button></div></div>`;
  }

  document.querySelector('.sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('show');
  window.scrollTo({ top: 0 });
}

async function handleLogin(data) {
  store.token = data.token;
  store.user = data.user;
  state.user = data.user;
  connectRealtime();
  await loadMe();
  state.shellMounted = false;
  navigate('/dashboard');
  setTimeout(() => {
    app.innerHTML = '';
    render();
  }, 10);
}

async function loadMe() {
  const data = await api.get('/auth/me');
  state.user = data.user;
  store.user = data.user;
  state.notifications = data.unread_notifications || 0;
  updateUnreadBadge();
  return data.user;
}

function updateUnreadBadge() {
  document.querySelectorAll('[data-unread-badge]').forEach((el) => {
    el.textContent = state.unread > 99 ? '99+' : state.unread;
    el.style.display = state.unread ? '' : 'none';
  });
}

/* -------------------------------- Boot ---------------------------------- */
async function boot() {
  applyTheme();
  window.addEventListener('hashchange', render);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__installPrompt = e;
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  if (!store.token) {
    state.user = null;
    await render();
    return;
  }

  try {
    await loadMe();
    state.user = store.user;
    connectRealtime();
    onRealtime((event, data) => {
      if (event === 'message_new') {
        if (['dashboard', 'inbox'].includes(state.route.name)) {
          document.dispatchEvent(new CustomEvent('gopchat:message', { detail: data }));
        }
        if (data?.message?.direction === 'inbound' && state.route.name !== 'inbox') {
          state.unread += 1;
          updateUnreadBadge();
          toast(data.message.content?.slice(0, 90) || 'Tin nhắn mới', 'info', data.message.sender_name || 'Tin nhắn mới');
        }
      }
      if (event === 'notification') {
        state.notifications += 1;
        toast(data.body || data.title || 'Bạn có thông báo mới', 'info', data.title || 'Thông báo');
      }
    });
    await render();
  } catch (err) {
    if (err.status === 401) { store.clear(); state.user = null; await render(); return; }
    app.innerHTML = `<div style="display:grid;place-content:center;min-height:100vh;padding:24px;text-align:center;gap:14px">
      <div style="font-size:17px;font-weight:700">Không kết nối được máy chủ GopChat</div>
      <div style="color:var(--muted);font-size:13.5px">${esc(err.message)}</div>
      <button class="btn btn-primary" onclick="location.reload()" style="justify-self:center">Thử lại</button></div>`;
  }
}

export { state, statusBadge, fmtDate, navigate as goTo };
boot();
