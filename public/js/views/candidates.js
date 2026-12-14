import { api, downloadFile } from '../api.js';
import { icon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, timeAgo, statusBadge, toastError, toastSuccess, openModal, emptyState,
  skeletonList, debounce, initials, colorFor, setBusy,
} from '../ui.js';

const STATUSES = [
  ['new', 'Mới'], ['contacting', 'Đang liên hệ'], ['interviewing', 'Phỏng vấn'],
  ['confirmed', 'Đã xác nhận'], ['hired', 'Đã nhận việc'], ['working', 'Đang làm việc'],
  ['left', 'Đã nghỉ'], ['rejected', 'Từ chối'],
];

export default async function candidatesView(container, ctx) {
  const state = { candidates: [], stats: {}, projects: [], employees: [], filters: { search: '', status: '', project_id: '', recruiter: '', source: '' } };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Hồ sơ ứng viên</h1><div class="sub">Quản lý thông tin, lịch sử tư vấn và trạng thái tuyển dụng</div></div>
      <div class="actions">
        <button class="btn" id="btn-duplicates">${icon('copy', 16)} Kiểm tra trùng</button>
        <button class="btn" id="btn-export">${icon('download', 16)} Xuất CSV</button>
        <button class="btn btn-primary" id="btn-new-candidate">${icon('plus', 16)} Thêm ứng viên</button>
      </div>
    </div>
    <div class="stat-grid" id="cand-stats"></div>

    <div class="card" style="margin-top:18px">
      <div class="card-head">
        <div style="position:relative;width:250px">
          <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon('search', 15)}</span>
          <input class="input" id="cand-search" placeholder="Tên, SĐT, mã hồ sơ..." style="height:36px;padding-left:33px;font-size:13px" />
        </div>
        <select class="select" id="cand-status" style="width:160px;height:36px;font-size:13px">
          <option value="">Mọi trạng thái</option>${STATUSES.map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}
        </select>
        <select class="select" id="cand-project" style="width:190px;height:36px;font-size:13px"><option value="">Mọi dự án</option></select>
        <select class="select" id="cand-recruiter" style="width:170px;height:36px;font-size:13px"><option value="">Mọi phụ trách</option></select>
        <div class="right"><span class="badge badge-neutral" id="cand-count">0 hồ sơ</span></div>
      </div>
      <div class="table-wrap" id="cand-table">${skeletonList(6)}</div>
    </div>`;

  async function loadMeta() {
    try {
      const [filters, projects, employees] = await Promise.all([
        api.get('/conversations/filters'),
        api.get('/recruitment/projects?limit=100'),
        api.get('/users?limit=200'),
      ]);
      state.projects = projects.projects;
      state.employees = employees.users;
      const projectSelect = document.getElementById('cand-project');
      state.projects.forEach((p) => { projectSelect.insertAdjacentHTML('beforeend', `<option value="${p.id}">${esc(p.code)} – ${esc(p.name)}</option>`); });
      const recruiterSelect = document.getElementById('cand-recruiter');
      state.employees.forEach((e) => { recruiterSelect.insertAdjacentHTML('beforeend', `<option value="${e.employee_id}">${esc(e.full_name)}</option>`); });
    } catch (err) { toastError(err.message); }
  }

  async function load() {
    const qs = new URLSearchParams();
    Object.entries(state.filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('limit', '100');
    try {
      const data = await api.get(`/recruitment/candidates?${qs.toString()}`);
      state.candidates = data.candidates;
      state.stats = data.stats;
      renderStats();
      renderTable();
    } catch (err) {
      document.getElementById('cand-table').innerHTML = `<div style="padding:22px"><div class="note-box danger">${esc(err.message)}</div></div>`;
    }
  }

  function renderStats() {
    const s = state.stats;
    const total = Object.values(s).reduce((a, b) => a + b, 0);
    const cards = [
      { label: 'Tổng hồ sơ', value: total, icon: 'users', foot: 'Tất cả ứng viên' },
      { label: 'Đang tư vấn', value: (s.contacting || 0) + (s.interviewing || 0), icon: 'phone', tone: 'sky', foot: 'Đang liên hệ & phỏng vấn' },
      { label: 'Đã xác nhận', value: s.confirmed || 0, icon: 'check', tone: 'mint', foot: 'Chờ ngày nhận việc' },
      { label: 'Đang làm việc', value: s.working || 0, icon: 'briefcase', tone: 'amber', foot: `Đã nhận việc: ${s.hired || 0}` },
    ];
    document.getElementById('cand-stats').innerHTML = cards.map((k) => `
      <div class="stat"><div class="stat-label">${esc(k.label)}</div><div class="stat-value">${fmtNumber(k.value)}</div>
      <div class="stat-foot">${esc(k.foot)}</div><div class="stat-icon ${k.tone || ''}">${icon(k.icon, 19)}</div></div>`).join('');
  }

  function renderTable() {
    const el = document.getElementById('cand-table');
    document.getElementById('cand-count').textContent = `${state.candidates.length} hồ sơ`;
    if (!state.candidates.length) {
      el.innerHTML = emptyState('Chưa có ứng viên', 'Thêm hồ sơ đầu tiên hoặc thay đổi bộ lọc.', 'users',
        `<button class="btn btn-primary" id="empty-add">${icon('plus', 16)} Thêm ứng viên</button>`);
      document.getElementById('empty-add')?.addEventListener('click', () => openForm());
      return;
    }
    el.innerHTML = `<table class="table">
      <thead><tr><th>Ứng viên</th><th>Điện thoại</th><th>Khu vực</th><th>Dự án</th><th>Nguồn</th><th>Phụ trách</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>${state.candidates.map((c) => `
        <tr data-id="${c.id}" style="cursor:pointer">
          <td><div style="display:flex;gap:10px;align-items:center">
            <span class="avatar sm" style="background:${colorFor(c.full_name)}">${esc(initials(c.full_name))}</span>
            <div><div class="cell-main">${esc(c.full_name)}</div><div class="cell-sub mono">${esc(c.code)}</div></div>
          </div></td>
          <td>${esc(c.phone || '—')}</td>
          <td>${esc(c.area || '—')}</td>
          <td class="cell-sub">${esc(c.project_name || '—')}</td>
          <td class="cell-sub">${esc(c.source || '—')}</td>
          <td>${esc(c.recruiter_name || '—')}</td>
          <td>${statusBadge(c.status)}</td>
          <td class="actions"><button class="btn btn-sm" data-open="${c.id}">Xem</button></td>
        </tr>`).join('')}</tbody></table>`;

    el.querySelectorAll('tr[data-id]').forEach((row) => row.addEventListener('click', () => openDetail(Number(row.dataset.id))));
  }

  /* ------------------------------- Chi tiết ----------------------------- */
  async function openDetail(id) {
    let data;
    try { data = await api.get(`/recruitment/candidates/${id}`); } catch (err) { return toastError(err.message); }
    const c = data.candidate;
    const { close } = openModal({
      title: `${esc(c.full_name)} · ${esc(c.code)}`,
      wide: true,
      body: `
        <div class="tabs" id="cand-tabs">
          <button class="tab active" data-tab="info">Thông tin</button>
          <button class="tab" data-tab="activities">Lịch sử (${data.activities.length})</button>
          <button class="tab" data-tab="applications">Dự án (${data.applications.length})</button>
          <button class="tab" data-tab="consent">Đồng ý dữ liệu</button>
          <button class="tab" data-tab="linked">Hội thoại (${data.conversations.length})</button>
        </div>
        <div id="cand-detail"></div>`,
      footer: `<button class="btn" id="cand-edit">${icon('edit', 15)} Sửa hồ sơ</button><button class="btn" id="cand-activity">${icon('plus', 15)} Thêm ghi chú</button><button class="btn btn-primary" data-close>Đóng</button>`,
      onMount(el) {
        const body = el.querySelector('#cand-detail');
        const tabs = {
          info: () => {
            body.innerHTML = `<div class="grid grid-2">
              <div>
                <div class="kv"><span class="k">Điện thoại</span><span class="v">${esc(c.phone || '—')}</span></div>
                <div class="kv"><span class="k">Email</span><span class="v">${esc(c.email || '—')}</span></div>
                <div class="kv"><span class="k">Khu vực</span><span class="v">${esc(c.area || '—')}</span></div>
                <div class="kv"><span class="k">Nguồn</span><span class="v">${esc(c.source || '—')}</span></div>
                <div class="kv"><span class="k">Ngày sinh</span><span class="v">${esc(c.dob || '—')}</span></div>
                <div class="kv"><span class="k">Giới tính</span><span class="v">${esc(c.gender || '—')}</span></div>
                <div class="kv"><span class="k">Dự án quan tâm</span><span class="v">${esc(c.project_name || '—')}</span></div>
                <div class="kv"><span class="k">Phụ trách</span><span class="v">${esc(c.recruiter_name || '—')}</span></div>
                <div class="kv"><span class="k">Ngày tạo</span><span class="v">${esc(fmtDate(c.created_at, 'full'))}</span></div>
              </div>
              <div>
                <div class="section-title" style="margin-top:0">Trạng thái</div>
                <select class="select" id="cs-status">${STATUSES.map(([code, label]) => `<option value="${code}" ${c.status === code ? 'selected' : ''}>${label}</option>`).join('')}</select>
                <button class="btn btn-sm btn-primary" id="cs-save" style="margin-top:9px">Cập nhật trạng thái</button>
                <div class="section-title">Ghi chú</div>
                <div class="note-box" style="white-space:pre-wrap">${esc(c.notes || 'Chưa có ghi chú.')}</div>
              </div>
            </div>`;
            body.querySelector('#cs-save').addEventListener('click', async () => {
              try {
                await api.patch(`/recruitment/candidates/${c.id}`, { status: body.querySelector('#cs-status').value });
                toastSuccess('Đã cập nhật trạng thái.');
                close(); load();
              } catch (err) { toastError(err.message); }
            });
          },
          activities: () => {
            body.innerHTML = `<div class="timeline">${data.activities.length ? data.activities.map((a) => `
              <div class="timeline-item"><div class="t">${esc(fmtDate(a.created_at, 'full'))}</div>
              <div class="h">${esc(a.title || a.type)}</div><div class="b">${esc(a.body || '')}</div>
              <div class="t">${esc(a.created_by_name || '')}</div></div>`).join('') : '<div class="text-muted">Chưa có lịch sử.</div>'}</div>`;
          },
          applications: () => {
            body.innerHTML = data.applications.length ? `<div class="table-wrap"><table class="table">
              <thead><tr><th>Dự án</th><th>Trạng thái</th><th>Nguồn</th><th>Ngày</th></tr></thead>
              <tbody>${data.applications.map((a) => `<tr><td class="cell-main">${esc(a.project_code)} – ${esc(a.project_name)}</td>
                <td>${statusBadge(a.status)}</td><td>${esc(a.source || '—')}</td><td>${esc(fmtDate(a.applied_at, 'date'))}</td></tr>`).join('')}</tbody></table></div>`
              : '<div class="text-muted" style="padding:20px;text-align:center">Chưa có dự án nào.</div>';
          },
          consent: () => {
            body.innerHTML = `<div class="note-box ${c.consent_status === 'agreed' ? 'success' : 'warn'}">
              Trạng thái đồng ý: <strong>${c.consent_status === 'agreed' ? 'Đã đồng ý' : 'Chưa ghi nhận'}</strong></div>
              <div class="table-wrap" style="margin-top:14px"><table class="table">
                <thead><tr><th>Mục đích</th><th>Phiên bản</th><th>Thời điểm</th></tr></thead>
                <tbody>${data.consents.map((x) => `<tr><td>${esc(x.purpose)}</td><td>${esc(x.content_version)}</td><td>${esc(fmtDate(x.agreed_at, 'full'))}</td></tr>`).join('') || '<tr><td colspan="3" class="text-muted" style="text-align:center;padding:18px">Chưa có bản ghi đồng ý.</td></tr>'}</tbody></table></div>
              <button class="btn btn-sm btn-primary" id="consent-add" style="margin-top:12px">Ghi nhận đồng ý</button>`;
            body.querySelector('#consent-add').addEventListener('click', async () => {
              try {
                await api.post(`/recruitment/candidates/${c.id}/consent`, { status: 'agreed', purpose: 'Xử lý hồ sơ ứng tuyển' });
                toastSuccess('Đã ghi nhận đồng ý xử lý dữ liệu.');
                close();
              } catch (err) { toastError(err.message); }
            });
          },
          linked: () => {
            body.innerHTML = data.conversations.length ? `<div class="table-wrap"><table class="table">
              <thead><tr><th>Mã</th><th>Trạng thái</th><th>Tin nhắn cuối</th><th></th></tr></thead>
              <tbody>${data.conversations.map((x) => `<tr><td class="mono">${esc(x.code)}</td><td>${statusBadge(x.status)}</td>
                <td>${esc(fmtDate(x.last_message_at, 'full'))}</td><td class="actions"><a class="btn btn-sm" href="#/inbox/${x.id}" data-close>Mở</a></td></tr>`).join('')}</tbody></table></div>`
              : '<div class="text-muted" style="padding:20px;text-align:center">Không tìm thấy hội thoại trùng số điện thoại.</div>';
          },
        };
        el.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
          el.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
          tabs[tab.dataset.tab]();
        }));
        tabs.info();
        el.querySelector('#cand-edit').addEventListener('click', () => { close(); openForm(c); });
        el.querySelector('#cand-activity').addEventListener('click', () => {
          openModal({
            title: 'Thêm ghi chú tư vấn', narrow: true,
            body: `<div class="form-group"><label class="form-label">Nội dung</label>
              <textarea class="textarea" id="act-body" placeholder="VD: Đã gọi 15/12, ứng viên quan tâm ca đêm..."></textarea></div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="act-save">Lưu</button>`,
            onMount(el2, close2) {
              el2.querySelector('#act-save').addEventListener('click', async () => {
                try {
                  await api.post(`/recruitment/candidates/${c.id}/activities`, { body: el2.querySelector('#act-body').value.trim(), title: 'Ghi chú tư vấn' });
                  toastSuccess('Đã thêm ghi chú.');
                  close2(); close(); load();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        });
      },
    });
  }

  /* ----------------------------- Tạo / sửa ----------------------------- */
  function openForm(candidate = null) {
    const c = candidate || {};
    openModal({
      title: candidate ? `Sửa hồ sơ ${c.code}` : 'Thêm ứng viên',
      wide: true,
      body: `<div class="form-grid">
        <div class="form-group"><label class="form-label">Họ tên <span class="req">*</span></label><input class="input" id="cf-name" value="${esc(c.full_name || '')}" /></div>
        <div class="form-group"><label class="form-label">Điện thoại</label><input class="input" id="cf-phone" value="${esc(c.phone || '')}" /></div>
        <div class="form-group"><label class="form-label">Email</label><input class="input" id="cf-email" type="email" value="${esc(c.email || '')}" /></div>
        <div class="form-group"><label class="form-label">Khu vực</label><input class="input" id="cf-area" value="${esc(c.area || '')}" placeholder="Tỉnh/Thành phố" /></div>
        <div class="form-group"><label class="form-label">Nguồn</label><select class="select" id="cf-source">
          ${['Facebook', 'Zalo OA', 'Telegram', 'TikTok', 'Giới thiệu', 'Website', 'Khác'].map((s) => `<option ${c.source === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Dự án quan tâm</label><select class="select" id="cf-project">
          <option value="">— Chưa chọn —</option>${state.projects.map((p) => `<option value="${p.id}" ${c.project_interest_id === p.id ? 'selected' : ''}>${esc(p.code)} – ${esc(p.name)}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Người phụ trách</label><select class="select" id="cf-recruiter">
          <option value="">— Chưa phân công —</option>${state.employees.map((e) => `<option value="${e.employee_id}" ${c.recruiter_id === e.employee_id ? 'selected' : ''}>${esc(e.full_name)}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Trạng thái</label><select class="select" id="cf-status">
          ${STATUSES.map(([code, label]) => `<option value="${code}" ${c.status === code ? 'selected' : ''}>${label}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Ngày sinh</label><input class="input" id="cf-dob" type="date" value="${esc(c.dob || '')}" /></div>
        <div class="form-group"><label class="form-label">Giới tính</label><select class="select" id="cf-gender">
          <option value="">—</option><option ${c.gender === 'Nam' ? 'selected' : ''}>Nam</option><option ${c.gender === 'Nữ' ? 'selected' : ''}>Nữ</option><option ${c.gender === 'Khác' ? 'selected' : ''}>Khác</option>
        </select></div>
        <div class="form-group full"><label class="form-label">Ghi chú</label><textarea class="textarea" id="cf-notes">${esc(c.notes || '')}</textarea></div>
      </div>
      <div class="note-box" style="margin-top:14px">Chỉ thu thập dữ liệu cần thiết. Không nhập CCCD/tài khoản ngân hàng vào ghi chú.</div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="cf-save">${candidate ? 'Lưu thay đổi' : 'Tạo hồ sơ'}</button>`,
      onMount(el, close) {
        el.querySelector('#cf-save').addEventListener('click', async (e) => {
          const payload = {
            full_name: el.querySelector('#cf-name').value.trim(),
            phone: el.querySelector('#cf-phone').value.trim(),
            email: el.querySelector('#cf-email').value.trim(),
            area: el.querySelector('#cf-area').value.trim(),
            source: el.querySelector('#cf-source').value,
            project_interest_id: Number(el.querySelector('#cf-project').value) || null,
            recruiter_id: Number(el.querySelector('#cf-recruiter').value) || null,
            status: el.querySelector('#cf-status').value,
            dob: el.querySelector('#cf-dob').value || null,
            gender: el.querySelector('#cf-gender').value || null,
            notes: el.querySelector('#cf-notes').value.trim(),
          };
          if (!payload.full_name) return toastError('Vui lòng nhập họ tên.');
          setBusy(e.currentTarget, true, 'Đang lưu...');
          try {
            if (candidate) await api.patch(`/recruitment/candidates/${candidate.id}`, payload);
            else await api.post('/recruitment/candidates', payload);
            toastSuccess(candidate ? 'Đã cập nhật hồ sơ.' : 'Đã tạo hồ sơ ứng viên.');
            close(); load();
          } catch (err) {
            setBusy(e.currentTarget, false);
            toastError(err.message, err.status === 409 ? 'Trùng số điện thoại' : 'Không lưu được');
          }
        });
      },
    });
  }

  /* ------------------------------- Sự kiện ------------------------------ */
  document.getElementById('cand-search').addEventListener('input', debounce((e) => { state.filters.search = e.target.value.trim(); load(); }, 300));
  document.getElementById('cand-status').addEventListener('change', (e) => { state.filters.status = e.target.value; load(); });
  document.getElementById('cand-project').addEventListener('change', (e) => { state.filters.project_id = e.target.value; load(); });
  document.getElementById('cand-recruiter').addEventListener('change', (e) => { state.filters.recruiter = e.target.value; load(); });
  document.getElementById('btn-new-candidate').addEventListener('click', () => openForm());
  document.getElementById('btn-export').addEventListener('click', async () => {
    try { await downloadFile('/recruitment/candidates/export/csv', 'gopchat-ung-vien.csv'); } catch (err) { toastError(err.message); }
  });
  document.getElementById('btn-duplicates').addEventListener('click', async () => {
    try {
      const data = await api.get('/recruitment/candidates/duplicates');
      openModal({
        title: 'Hồ sơ trùng số điện thoại',
        body: data.duplicates.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>Số điện thoại</th><th class="num">Số hồ sơ</th><th>Chi tiết</th></tr></thead>
          <tbody>${data.duplicates.map((d) => `<tr><td class="mono">${esc(d.phone)}</td><td class="num">${d.total}</td><td class="cell-sub">${esc(d.items)}</td></tr>`).join('')}</tbody>
        </table></div><div class="note-box warn" style="margin-top:12px">Hãy xác minh và hợp nhất thủ công. Hệ thống không tự động gộp để tránh mất dữ liệu.</div>`
          : '<div class="note-box success">Không phát hiện hồ sơ trùng số điện thoại.</div>',
        footer: `<button class="btn btn-primary" data-close>Đóng</button>`,
      });
    } catch (err) { toastError(err.message); }
  });

  await loadMeta();
  await load();

  if (ctx.query.get('open')) openDetail(Number(ctx.query.get('open')));
}
