import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, timeAgo, statusBadge, toastError, toastSuccess, openModal, emptyState,
  skeletonList, debounce, initials, colorFor, setBusy, confirmDialog,
} from '../ui.js';

export default async function employeesView(container, ctx) {
  const state = { users: [], roles: [], teams: [], summary: null, filters: { search: '', role: '', status: '' }, tab: 'users' };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Nhân viên & Phân quyền</h1><div class="sub">Quản lý tài khoản, vai trò, nhóm làm việc và nhật ký truy cập</div></div>
      <div class="actions">
        <button class="btn" id="btn-teams">${icon('users', 16)} Nhóm làm việc</button>
        <button class="btn btn-primary" id="btn-new-user">${icon('plus', 16)} Thêm nhân viên</button>
      </div>
    </div>
    <div class="stat-grid" id="emp-stats"></div>

    <div class="card" style="margin-top:18px">
      <div class="card-head">
        <div class="tabs" style="margin:0;border:none">
          <button class="tab active" data-tab="users">Nhân viên</button>
          <button class="tab" data-tab="roles">Vai trò & Quyền</button>
        </div>
        <div style="position:relative;width:230px" id="emp-search-wrap">
          <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon('search', 15)}</span>
          <input class="input" id="emp-search" placeholder="Tên, email, mã NV..." style="height:34px;padding-left:33px;font-size:13px" />
        </div>
        <select class="select" id="emp-role" style="width:160px;height:34px;font-size:13px"><option value="">Mọi vai trò</option></select>
      </div>
      <div class="table-wrap" id="emp-body">${skeletonList(6)}</div>
    </div>`;

  async function load() {
    try {
      const [users, roles, teams, summary] = await Promise.all([
        api.get(`/users?limit=200${state.filters.search ? `&search=${encodeURIComponent(state.filters.search)}` : ''}${state.filters.role ? `&role=${state.filters.role}` : ''}${state.filters.status ? `&status=${state.filters.status}` : ''}`),
        api.get('/users/roles'),
        api.get('/users/teams/list'),
        api.get('/users/summary'),
      ]);
      state.users = users.users;
      state.roles = roles.roles;
      state.teams = teams.teams;
      state.summary = summary;
      renderStats();
      const roleSelect = document.getElementById('emp-role');
      if (roleSelect.options.length === 1) {
        roles.roles.forEach((r) => roleSelect.insertAdjacentHTML('beforeend', `<option value="${r.code}">${esc(r.name)}</option>`));
      }
      renderTab();
    } catch (err) {
      document.getElementById('emp-body').innerHTML = `<div style="padding:22px"><div class="note-box danger">${esc(err.message)}</div></div>`;
    }
  }

  function renderStats() {
    const t = state.summary?.totals || {};
    const cards = [
      { label: 'Nhân viên', value: t.employees || 0, icon: 'users', foot: `${t.active_users || 0} tài khoản hoạt động` },
      { label: 'Đã bật MFA', value: t.mfa_enabled || 0, icon: 'shield', tone: 'mint', foot: 'Bảo vệ tài khoản quản trị' },
      { label: 'Tài khoản bị khóa', value: t.locked || 0, icon: 'alert', tone: 'amber', foot: 'Cần xem xét' },
      { label: 'Vai trò', value: state.roles.length || 0, icon: 'key', tone: 'sky', foot: 'Mô hình RBAC' },
    ];
    document.getElementById('emp-stats').innerHTML = cards.map((k) => `
      <div class="stat"><div class="stat-label">${esc(k.label)}</div><div class="stat-value">${fmtNumber(k.value)}</div>
      <div class="stat-foot">${esc(k.foot)}</div><div class="stat-icon ${k.tone || ''}">${icon(k.icon, 19)}</div></div>`).join('');
  }

  function renderTab() {
    const body = document.getElementById('emp-body');
    document.getElementById('emp-search-wrap').style.display = state.tab === 'users' ? 'block' : 'none';
    document.getElementById('emp-role').style.display = state.tab === 'users' ? 'block' : 'none';
    if (state.tab === 'users') renderUsers(body);
    else renderRoles(body);
  }

  function renderUsers(body) {
    if (!state.users.length) {
      body.innerHTML = emptyState('Chưa có nhân viên', 'Thêm tài khoản để bắt đầu phân quyền.', 'users');
      return;
    }
    body.innerHTML = `<table class="table">
      <thead><tr><th>Nhân viên</th><th>Mã</th><th>Bộ phận</th><th>Vai trò</th><th class="num">Hội thoại</th><th>Đăng nhập cuối</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>${state.users.map((u) => `<tr>
        <td><div style="display:flex;gap:10px;align-items:center">
          <span class="avatar sm" style="background:${esc(u.avatar_color || colorFor(u.full_name))}">${esc(initials(u.full_name || u.username))}</span>
          <div><div class="cell-main">${esc(u.full_name || u.username)}</div><div class="cell-sub">${esc(u.email)}</div></div>
        </div></td>
        <td class="mono">${esc(u.employee_code || '—')}</td>
        <td class="cell-sub">${esc(u.department || '—')}</td>
        <td>${(u.roles || []).map((r) => `<span class="badge badge-brand">${esc(r)}</span>`).join(' ')}</td>
        <td class="num">${u.open_conversations}</td>
        <td class="cell-sub">${u.last_login_at ? esc(timeAgo(u.last_login_at)) : 'Chưa đăng nhập'}</td>
        <td>${statusBadge(u.status)}</td>
        <td class="actions"><button class="btn btn-sm" data-edit="${u.id}">Sửa</button></td>
      </tr>`).join('')}</tbody></table>`;

    body.querySelectorAll('[data-edit]').forEach((btn) => btn.addEventListener('click', () => {
      const user = state.users.find((u) => u.id === Number(btn.dataset.edit));
      openUserForm(user);
    }));
  }

  function renderRoles(body) {
    body.innerHTML = `<div style="padding:20px;display:grid;gap:14px">
      ${state.roles.map((role) => {
        const groups = {};
        (role.permissions || []).forEach((p) => { (groups[p.group_name] = groups[p.group_name] || []).push(p); });
        return `<div style="border:1px solid var(--border);border-radius:13px;overflow:hidden">
          <div style="padding:13px 16px;background:var(--surface-2);display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <strong style="font-size:14px">${esc(role.name)}</strong>
            <span class="badge badge-neutral">${esc(role.code)}</span>
            <span class="badge badge-brand">${role.user_count} người dùng</span>
            <span class="text-muted" style="font-size:12px;margin-left:auto">${esc(role.description || '')}</span>
          </div>
          <div style="padding:14px 16px;display:flex;gap:8px;flex-wrap:wrap">
            ${Object.entries(groups).map(([group, perms]) => `
              <div style="min-width:150px">
                <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:700;margin-bottom:5px">${esc(group)}</div>
                ${perms.map((p) => `<div style="font-size:12px;color:var(--text-2);padding:1px 0">${icon('check', 11)} ${esc(p.name)}</div>`).join('')}
              </div>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }

  /* ------------------------------- Form user ---------------------------- */
  function openUserForm(user = null) {
    const u = user || {};
    openModal({
      title: user ? `Sửa tài khoản: ${u.full_name || u.username}` : 'Thêm nhân viên',
      wide: true,
      body: `<div class="form-grid">
        <div class="form-group"><label class="form-label">Họ tên <span class="req">*</span></label><input class="input" id="u-name" value="${esc(u.full_name || '')}" /></div>
        <div class="form-group"><label class="form-label">Mã nhân viên</label><input class="input" id="u-code" value="${esc(u.employee_code || '')}" placeholder="Tự động" /></div>
        <div class="form-group"><label class="form-label">Email <span class="req">*</span></label><input class="input" id="u-email" type="email" value="${esc(u.email || '')}" /></div>
        <div class="form-group"><label class="form-label">Tên đăng nhập ${user ? '' : '<span class="req">*</span>'}</label><input class="input" id="u-username" value="${esc(u.username || '')}" ${user ? 'disabled' : ''} /></div>
        ${user ? '' : `<div class="form-group"><label class="form-label">Mật khẩu ban đầu <span class="req">*</span></label><input class="input" id="u-password" type="text" value="GopChat@2026" /></div>`}
        <div class="form-group"><label class="form-label">Vai trò <span class="req">*</span></label><select class="select" id="u-role">
          ${state.roles.map((r) => `<option value="${r.code}" ${(u.roles || []).includes(r.code) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Bộ phận</label><input class="input" id="u-dept" value="${esc(u.department || '')}" /></div>
        <div class="form-group"><label class="form-label">Chức vụ</label><input class="input" id="u-title" value="${esc(u.job_title || '')}" /></div>
        <div class="form-group"><label class="form-label">Điện thoại</label><input class="input" id="u-phone" value="${esc(u.phone || '')}" /></div>
        <div class="form-group"><label class="form-label">Quản lý trực tiếp</label><select class="select" id="u-manager">
          <option value="">— Không —</option>
          ${state.users.filter((x) => x.employee_id).map((x) => `<option value="${x.employee_id}" ${u.manager_id === x.employee_id ? 'selected' : ''}>${esc(x.full_name)}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Trạng thái</label><select class="select" id="u-status">
          <option value="active" ${u.status === 'active' || !user ? 'selected' : ''}>Đang hoạt động</option>
          <option value="locked" ${u.status === 'locked' ? 'selected' : ''}>Đã khóa</option>
          <option value="disabled" ${u.status === 'disabled' ? 'selected' : ''}>Vô hiệu hoá</option>
        </select></div>
      </div>
      ${user ? `<div class="divider"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-sm" id="u-reset">${icon('key', 14)} Đặt lại mật khẩu</button>
          <button class="btn btn-sm btn-ghost" id="u-activity">${icon('activity', 14)} Nhật ký hoạt động</button>
          <button class="btn btn-sm btn-danger" id="u-lock">${u.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa'}</button>
        </div>` : ''}`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="u-save">${user ? 'Lưu thay đổi' : 'Tạo tài khoản'}</button>`,
      onMount(el, close) {
        el.querySelector('#u-save').addEventListener('click', async (e) => {
          const payload = {
            full_name: el.querySelector('#u-name').value.trim(),
            employee_code: el.querySelector('#u-code').value.trim(),
            email: el.querySelector('#u-email').value.trim(),
            role: el.querySelector('#u-role').value,
            department: el.querySelector('#u-dept').value.trim(),
            job_title: el.querySelector('#u-title').value.trim(),
            phone: el.querySelector('#u-phone').value.trim(),
            manager_id: Number(el.querySelector('#u-manager').value) || null,
            status: el.querySelector('#u-status').value,
          };
          if (!payload.full_name || !payload.email) return toastError('Vui lòng nhập họ tên và email.');
          setBusy(e.currentTarget, true, 'Đang lưu...');
          try {
            if (user) await api.patch(`/users/${user.id}`, payload);
            else await api.post('/users', {
              ...payload,
              username: el.querySelector('#u-username').value.trim(),
              password: el.querySelector('#u-password').value,
            });
            toastSuccess(user ? 'Đã cập nhật tài khoản.' : 'Đã tạo tài khoản nhân viên.');
            close(); await load();
          } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
        });

        el.querySelector('#u-reset')?.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: 'Đặt lại mật khẩu', message: 'Mật khẩu mới sẽ được tạo và mọi phiên đăng nhập bị thu hồi. Tiếp tục?', confirmText: 'Đặt lại' });
          if (!ok) return;
          try {
            const res = await api.post(`/users/${user.id}/reset-password`);
            openModal({
              title: 'Mật khẩu tạm thời', narrow: true,
              body: `<div class="note-box success">Mật khẩu mới: <strong class="mono" style="font-size:15px">${esc(res.temporary_password)}</strong></div>
                <p class="text-muted text-sm" style="margin-top:10px">Hãy gửi mật khẩu này cho nhân viên qua kênh bảo mật và yêu cầu đổi ngay sau khi đăng nhập.</p>`,
              footer: `<button class="btn btn-primary" data-close>Đã hiểu</button>`,
            });
          } catch (err) { toastError(err.message); }
        });

        el.querySelector('#u-lock')?.addEventListener('click', async () => {
          try {
            if (user.status === 'active') await api.post(`/users/${user.id}/lock`);
            else await api.post(`/users/${user.id}/unlock`);
            toastSuccess(user.status === 'active' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
            close(); await load();
          } catch (err) { toastError(err.message); }
        });

        el.querySelector('#u-activity')?.addEventListener('click', async () => {
          try {
            const data = await api.get(`/users/${user.id}/activity`);
            openModal({
              title: 'Nhật ký hoạt động', wide: true,
              body: data.activity.length ? `<div class="timeline">${data.activity.map((a) => `<div class="timeline-item">
                <div class="t">${esc(fmtDate(a.created_at, 'full'))}</div>
                <div class="h">${esc(a.action)}</div>
                <div class="b">${esc(a.resource_type || '')} ${a.resource_id ? `#${esc(a.resource_id)}` : ''} · IP: ${esc(a.ip || '—')}</div>
              </div>`).join('')}</div>` : '<div class="text-muted">Chưa có hoạt động.</div>',
              footer: `<button class="btn btn-primary" data-close>Đóng</button>`,
            });
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  /* --------------------------------- Teams ------------------------------ */
  function openTeams() {
    openModal({
      title: 'Nhóm làm việc', wide: true,
      body: `<div id="team-list"></div>
        <button class="btn btn-sm btn-primary" id="team-add" style="margin-top:14px">${icon('plus', 14)} Tạo nhóm</button>`,
      footer: `<button class="btn btn-primary" data-close>Đóng</button>`,
      onMount(el) {
        el.querySelector('#team-list').innerHTML = `<div class="table-wrap"><table class="table">
          <thead><tr><th>Tên nhóm</th><th>Quản lý</th><th class="num">Thành viên</th><th class="num">Hội thoại</th></tr></thead>
          <tbody>${state.teams.map((t) => `<tr><td class="cell-main">${esc(t.name)}</td><td>${esc(t.manager_name || '—')}</td>
            <td class="num">${t.member_count}</td><td class="num">${t.conversation_count}</td></tr>`).join('') || '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:22px">Chưa có nhóm.</td></tr>'}
          </tbody></table></div>`;
        el.querySelector('#team-add').addEventListener('click', () => {
          openModal({
            title: 'Tạo nhóm làm việc', narrow: true,
            body: `<div class="form-group"><label class="form-label">Tên nhóm</label><input class="input" id="tm-name" /></div>
              <div class="form-group" style="margin-top:12px"><label class="form-label">Quản lý</label><select class="select" id="tm-manager">
                <option value="">— Chưa chọn —</option>${state.users.filter((u) => u.employee_id).map((u) => `<option value="${u.employee_id}">${esc(u.full_name)}</option>`).join('')}
              </select></div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="tm-save">Tạo</button>`,
            onMount(el2, close2) {
              el2.querySelector('#tm-save').addEventListener('click', async () => {
                try {
                  await api.post('/users/teams/create', {
                    name: el2.querySelector('#tm-name').value.trim(),
                    manager_id: Number(el2.querySelector('#tm-manager').value) || null,
                  });
                  toastSuccess('Đã tạo nhóm.');
                  close2(); await load();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        });
      },
    });
  }

  document.getElementById('btn-new-user').addEventListener('click', () => openUserForm());
  document.getElementById('btn-teams').addEventListener('click', openTeams);
  document.getElementById('emp-search').addEventListener('input', debounce((e) => { state.filters.search = e.target.value.trim(); load(); }, 320));
  document.getElementById('emp-role').addEventListener('change', (e) => { state.filters.role = e.target.value; load(); });
  document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    state.tab = tab.dataset.tab;
    renderTab();
  }));

  await load();
}
