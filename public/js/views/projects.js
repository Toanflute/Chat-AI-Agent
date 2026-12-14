import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, statusBadge, toastError, toastSuccess, openModal, emptyState, skeletonList, setBusy,
  debounce, fmtCurrency,
} from '../ui.js';

const STATUS_OPTIONS = [
  ['recruiting', 'Đang tuyển'], ['draft', 'Nháp'], ['paused', 'Tạm dừng'], ['filled', 'Đủ chỉ tiêu'], ['closed', 'Kết thúc'],
];

export default async function projectsView(container, ctx) {
  const state = { projects: [], clients: [], search: '', status: '', summary: null, detail: null };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Dự án tuyển dụng</h1><div class="sub">Quản lý chỉ tiêu, vị trí, chính sách lương và tiến độ tuyển dụng</div></div>
      <div class="actions">
        <button class="btn" id="btn-clients">${icon('building', 16)} Khách hàng</button>
        <button class="btn btn-primary" id="btn-new-project">${icon('plus', 16)} Tạo dự án</button>
      </div>
    </div>
    <div class="stat-grid" id="project-stats"></div>
    <div class="card" style="margin-top:18px">
      <div class="card-head">
        <div style="position:relative;width:280px">
          <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon('search', 15)}</span>
          <input class="input" id="project-search" placeholder="Tìm dự án, mã, địa điểm..." style="height:36px;padding-left:33px;font-size:13px" />
        </div>
        <select class="select" id="project-status" style="width:170px;height:36px;font-size:13px">
          <option value="">Mọi trạng thái</option>
          ${STATUS_OPTIONS.map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}
        </select>
        <div class="right"><span class="badge badge-neutral" id="project-count">0 dự án</span></div>
      </div>
      <div class="table-wrap" id="project-table">${skeletonList(5)}</div>
    </div>`;

  async function load() {
    const qs = new URLSearchParams();
    if (state.search) qs.set('search', state.search);
    if (state.status) qs.set('status', state.status);
    qs.set('limit', '100');
    try {
      const [projects, clients] = await Promise.all([
        api.get(`/recruitment/projects?${qs.toString()}`),
        api.get('/recruitment/clients'),
      ]);
      state.projects = projects.projects;
      state.summary = projects.summary;
      state.clients = clients.clients;
      renderStats();
      renderTable();
    } catch (err) {
      document.getElementById('project-table').innerHTML = `<div style="padding:22px"><div class="note-box danger">${esc(err.message)}</div></div>`;
    }
  }

  function renderStats() {
    const s = state.summary || {};
    const el = document.getElementById('project-stats');
    el.innerHTML = [
      { label: 'Tổng dự án', value: fmtNumber(s.total), icon: 'briefcase', foot: `${s.recruiting || 0} đang tuyển` },
      { label: 'Chỉ tiêu', value: fmtNumber(s.target), icon: 'target', foot: 'Tổng số lượng cần tuyển' },
      { label: 'Đã đăng ký', value: fmtNumber(s.registered), icon: 'users', foot: `${s.target ? Math.round((s.registered / s.target) * 100) : 0}% chỉ tiêu` },
      { label: 'Đang làm việc', value: fmtNumber(s.working), icon: 'check', foot: `${s.confirmed || 0} đã xác nhận` },
    ].map((k) => `<div class="stat"><div class="stat-label">${esc(k.label)}</div><div class="stat-value">${k.value}</div>
      <div class="stat-foot">${esc(k.foot)}</div><div class="stat-icon">${icon(k.icon, 19)}</div></div>`).join('');
  }

  function progressBar(project) {
    const pct = project.headcount_target ? Math.min(100, Math.round((project.headcount_working / project.headcount_target) * 100)) : 0;
    return `<div style="min-width:110px"><div class="progress" style="height:6px"><span style="width:${Math.max(2, pct)}%"></span></div>
      <div style="font-size:11px;color:var(--muted);margin-top:4px">${project.headcount_working}/${project.headcount_target} · ${pct}%</div></div>`;
  }

  function renderTable() {
    const el = document.getElementById('project-table');
    document.getElementById('project-count').textContent = `${state.projects.length} dự án`;
    if (!state.projects.length) {
      el.innerHTML = emptyState('Chưa có dự án', 'Tạo dự án đầu tiên để bắt đầu tuyển dụng.', 'briefcase',
        `<button class="btn btn-primary" id="empty-new">${icon('plus', 16)} Tạo dự án</button>`);
      document.getElementById('empty-new')?.addEventListener('click', openCreate);
      return;
    }
    el.innerHTML = `<table class="table">
      <thead><tr>
        <th>Dự án</th><th>Khách hàng</th><th>Địa điểm</th><th>Tiến độ</th>
        <th class="num">Ứng viên</th><th>Phụ trách</th><th>Trạng thái</th><th></th>
      </tr></thead>
      <tbody>${state.projects.map((p) => `
        <tr data-id="${p.id}" style="cursor:pointer">
          <td><div class="cell-main">${esc(p.name)}</div><div class="cell-sub">${esc(p.code)} · ${esc(p.salary_range || 'Thỏa thuận')}</div></td>
          <td>${esc(p.client_name || '—')}</td>
          <td>${esc(p.location || '—')}</td>
          <td>${progressBar(p)}</td>
          <td class="num">${fmtNumber(p.application_count)}</td>
          <td>${esc(p.owner_name || '—')}</td>
          <td>${statusBadge(p.status)}</td>
          <td class="actions"><button class="btn btn-sm" data-open="${p.id}">Chi tiết</button></td>
        </tr>`).join('')}
      </tbody></table>`;

    el.querySelectorAll('tr[data-id]').forEach((row) => {
      row.addEventListener('click', () => openDetail(Number(row.dataset.id)));
    });
  }

  /* ------------------------------ Chi tiết ------------------------------ */
  async function openDetail(id) {
    let data;
    try { data = await api.get(`/recruitment/projects/${id}`); } catch (err) { return toastError(err.message); }
    state.detail = data;
    const p = data.project;

    const { close } = openModal({
      title: `${p.code} · ${p.name}`,
      wide: true,
      body: `
        <div class="tabs" id="detail-tabs">
          <button class="tab active" data-tab="overview">Tổng quan</button>
          <button class="tab" data-tab="positions">Vị trí (${data.positions.length})</button>
          <button class="tab" data-tab="payroll">Chế độ lương</button>
          <button class="tab" data-tab="candidates">Ứng viên (${data.candidates.length})</button>
          <button class="tab" data-tab="conversations">Hội thoại (${data.conversations.length})</button>
          <button class="tab" data-tab="knowledge">Tri thức AI</button>
        </div>
        <div id="detail-body"></div>`,
      footer: `<button class="btn" id="detail-edit">${icon('edit', 15)} Sửa dự án</button><button class="btn btn-primary" data-close>Đóng</button>`,
      onMount(el) {
        const body = el.querySelector('#detail-body');
        const tabs = {
          overview: () => renderOverview(body, data),
          positions: () => renderPositions(body, data, close),
          payroll: () => renderPayroll(body, data, close),
          candidates: () => renderDetailCandidates(body, data),
          conversations: () => renderDetailConversations(body, data),
          knowledge: () => renderKnowledge(body, data, close),
        };
        el.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
          el.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
          tabs[tab.dataset.tab]();
        }));
        tabs.overview();
        el.querySelector('#detail-edit').addEventListener('click', () => { close(); openEdit(data); });
      },
    });
  }

  function renderOverview(body, data) {
    const p = data.project;
    body.innerHTML = `
      <div class="grid grid-2">
        <div>
          <div class="kv"><span class="k">Khách hàng</span><span class="v">${esc(p.client_name || '—')}</span></div>
          <div class="kv"><span class="k">Liên hệ</span><span class="v">${esc(p.client_contact || '—')} ${p.client_phone ? `· ${esc(p.client_phone)}` : ''}</span></div>
          <div class="kv"><span class="k">Địa điểm</span><span class="v">${esc(p.location || '—')}</span></div>
          <div class="kv"><span class="k">Mức lương</span><span class="v">${esc(p.salary_range || '—')}</span></div>
          <div class="kv"><span class="k">Ca làm</span><span class="v">${esc(p.shift || '—')}</span></div>
          <div class="kv"><span class="k">Ngày làm</span><span class="v">${esc(p.work_days || '—')}</span></div>
          <div class="kv"><span class="k">Phụ trách</span><span class="v">${esc(p.owner_name || '—')}</span></div>
          <div class="kv"><span class="k">Hạn tuyển</span><span class="v">${esc(fmtDate(p.deadline, 'date'))}</span></div>
        </div>
        <div>
          <div class="section-title" style="margin-top:0">Tiến độ tuyển dụng</div>
          ${[['Chỉ tiêu', p.headcount_target], ['Đã đăng ký', p.headcount_registered], ['Đã xác nhận', p.headcount_confirmed], ['Đã nhận việc', p.headcount_hired], ['Đang làm việc', p.headcount_working]]
            .map(([label, value]) => `
              <div style="margin-bottom:9px">
                <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px">
                  <span class="text-muted">${label}</span><strong>${fmtNumber(value)}</strong>
                </div>
                <div class="progress"><span style="width:${p.headcount_target ? Math.min(100, Math.round((value / p.headcount_target) * 100)) : 0}%"></span></div>
              </div>`).join('')}
        </div>
      </div>
      ${p.description ? `<div class="section-title">Mô tả công việc</div><div class="note-box">${esc(p.description)}</div>` : ''}
      ${p.requirements ? `<div class="section-title">Yêu cầu</div><div class="note-box">${esc(p.requirements)}</div>` : ''}`;
  }

  function renderPositions(body, data, close) {
    body.innerHTML = `
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Vị trí</th><th class="num">Số lượng</th><th>Lương</th><th>Yêu cầu</th><th></th></tr></thead>
        <tbody>${data.positions.length ? data.positions.map((pos) => `
          <tr><td class="cell-main">${esc(pos.title)}</td><td class="num">${pos.quantity}</td>
          <td>${pos.salary_min ? `${fmtNumber(pos.salary_min)} – ${fmtNumber(pos.salary_max)}đ` : '—'}</td>
          <td class="cell-sub">${esc(pos.requirements || '—')}</td>
          <td class="actions"><button class="btn btn-sm btn-ghost" data-del-pos="${pos.id}">${icon('trash', 14)}</button></td></tr>`).join('')
          : '<tr><td colspan="5" class="text-muted" style="padding:20px;text-align:center">Chưa có vị trí nào.</td></tr>'}
        </tbody></table></div>
      <button class="btn btn-sm btn-primary" id="add-pos" style="margin-top:14px">${icon('plus', 14)} Thêm vị trí</button>`;

    body.querySelector('#add-pos').addEventListener('click', () => {
      openModal({
        title: 'Thêm vị trí tuyển dụng', narrow: true,
        body: `<div class="form-grid">
          <div class="form-group full"><label class="form-label">Tên vị trí <span class="req">*</span></label><input class="input" id="pos-title" /></div>
          <div class="form-group"><label class="form-label">Số lượng</label><input class="input" id="pos-qty" type="number" value="1" min="1" /></div>
          <div class="form-group"><label class="form-label">Lương từ (đ)</label><input class="input" id="pos-min" type="number" /></div>
          <div class="form-group"><label class="form-label">Đến (đ)</label><input class="input" id="pos-max" type="number" /></div>
          <div class="form-group full"><label class="form-label">Yêu cầu</label><textarea class="textarea" id="pos-req"></textarea></div>
        </div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="pos-save">Lưu</button>`,
        onMount(el2, close2) {
          el2.querySelector('#pos-save').addEventListener('click', async () => {
            try {
              await api.post(`/recruitment/projects/${data.project.id}/positions`, {
                title: el2.querySelector('#pos-title').value.trim(),
                quantity: Number(el2.querySelector('#pos-qty').value) || 1,
                salary_min: Number(el2.querySelector('#pos-min').value) || null,
                salary_max: Number(el2.querySelector('#pos-max').value) || null,
                requirements: el2.querySelector('#pos-req').value.trim(),
              });
              close2(); close(); openDetail(data.project.id);
            } catch (err) { toastError(err.message); }
          });
        },
      });
    });
    body.querySelectorAll('[data-del-pos]').forEach((btn) => btn.addEventListener('click', async () => {
      try { await api.del(`/recruitment/positions/${btn.dataset.delPos}`); close(); openDetail(data.project.id); } catch (err) { toastError(err.message); }
    }));
  }

  function renderPayroll(body, data, close) {
    const versions = data.pay_versions;
    body.innerHTML = `
      <div class="note-box" style="margin-bottom:14px">Mỗi dự án có bộ quy tắc riêng, có ngày hiệu lực và người phê duyệt. Không hard-code công thức.</div>
      ${versions.length ? versions.map((v) => `
        <div class="card" style="margin-bottom:12px">
          <div class="card-head">
            <h3>Phiên bản ${esc(v.version)}</h3>
            ${statusBadge(v.status)}
            <span class="hint">${esc(fmtDate(v.effective_from, 'date'))} ${v.effective_to ? `→ ${esc(fmtDate(v.effective_to, 'date'))}` : '→ nay'}</span>
            <div class="right"><button class="btn btn-sm" data-calc="${v.id}">${icon('wallet', 14)} Tính thử</button></div>
          </div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Thành phần</th><th>Loại</th><th>Công thức</th><th>Điều kiện</th></tr></thead>
            <tbody>${v.components.map((c) => `<tr>
              <td class="cell-main">${esc(c.name)}</td>
              <td>${c.type === 'earning' ? '<span class="badge badge-success">Thu nhập</span>' : '<span class="badge badge-danger">Khấu trừ</span>'}</td>
              <td class="mono">${esc(c.formula)}</td>
              <td class="cell-sub">${esc(c.condition_expr || '—')}</td>
            </tr>`).join('')}</tbody></table></div>
        </div>`).join('') : '<div class="text-muted">Chưa có phiên bảng lương.</div>'}
      <button class="btn btn-sm btn-primary" id="add-pay">${icon('plus', 14)} Tạo phiên bản mới</button>`;

    body.querySelectorAll('[data-calc]').forEach((btn) => btn.addEventListener('click', () => {
      openModal({
        title: 'Tính thử bảng lương',
        body: `<div class="form-grid">
          <div class="form-group"><label class="form-label">Lương cơ bản (đ)</label><input class="input" id="calc-lcb" type="number" value="5000000" /></div>
          <div class="form-group"><label class="form-label">Ngày công</label><input class="input" id="calc-days" type="number" value="26" /></div>
          <div class="form-group"><label class="form-label">Lương giờ (đ)</label><input class="input" id="calc-hour" type="number" value="30000" /></div>
          <div class="form-group"><label class="form-label">Giờ OT</label><input class="input" id="calc-ot" type="number" value="10" /></div>
        </div>
        <div id="calc-result" style="margin-top:16px"></div>`,
        footer: `<button class="btn" data-close>Đóng</button><button class="btn btn-primary" id="calc-run">Tính</button>`,
        onMount(el2) {
          const run = async () => {
            try {
              const res = await api.post(`/recruitment/pay-rules/${btn.dataset.calc}/calculate`, {
                luong_cb: Number(el2.querySelector('#calc-lcb').value),
                ngay_cong: Number(el2.querySelector('#calc-days').value),
                luong_gio: Number(el2.querySelector('#calc-hour').value),
                gio_ot: Number(el2.querySelector('#calc-ot').value),
              });
              el2.querySelector('#calc-result').innerHTML = `
                <table class="table"><thead><tr><th>Thành phần</th><th>Công thức</th><th class="num">Số tiền</th></tr></thead>
                <tbody>${res.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="mono">${esc(l.formula)}</td>
                  <td class="num" style="color:${l.type === 'deduction' ? 'var(--rose)' : 'var(--mint)'}">${l.type === 'deduction' ? '−' : '+'}${fmtCurrency(l.amount)}</td></tr>`).join('')}
                <tr style="background:var(--surface-2)"><td colspan="2" class="fw-700">Tổng thu nhập</td><td class="num fw-700">${fmtCurrency(res.gross)}</td></tr>
                <tr><td colspan="2" class="fw-700">Khấu trừ</td><td class="num fw-700" style="color:var(--rose)">−${fmtCurrency(res.deductions)}</td></tr>
                <tr style="background:var(--brand-50)"><td colspan="2" class="fw-700">Thực lĩnh</td><td class="num fw-700" style="color:var(--brand-600)">${fmtCurrency(res.net)}</td></tr>
                </tbody></table>
                <div class="note-box warn" style="margin-top:12px">${esc(res.explanation)}</div>`;
            } catch (err) { toastError(err.message); }
          };
          el2.querySelector('#calc-run').addEventListener('click', run);
          run();
        },
      });
    }));

    body.querySelector('#add-pay').addEventListener('click', () => {
      openModal({
        title: 'Tạo phiên bản quy tắc lương', narrow: true,
        body: `<div class="form-grid">
          <div class="form-group"><label class="form-label">Phiên bản <span class="req">*</span></label><input class="input" id="pay-ver" value="v${versions.length + 1}.0" /></div>
          <div class="form-group"><label class="form-label">Ngày hiệu lực <span class="req">*</span></label><input class="input" id="pay-from" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
          <div class="form-group full"><label class="form-label">Ghi chú</label><input class="input" id="pay-note" placeholder="VD: Tăng lương cơ bản tháng 12" /></div>
        </div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="pay-save">Lưu</button>`,
        onMount(el2, close2) {
          el2.querySelector('#pay-save').addEventListener('click', async () => {
            try {
              await api.post(`/recruitment/projects/${data.project.id}/pay-rules`, {
                version: el2.querySelector('#pay-ver').value.trim(),
                effective_from: el2.querySelector('#pay-from').value,
                note: el2.querySelector('#pay-note').value.trim(),
              });
              toastSuccess('Đã tạo phiên bản lương mới.');
              close2(); close(); openDetail(data.project.id);
            } catch (err) { toastError(err.message); }
          });
        },
      });
    });
  }

  function renderDetailCandidates(body, data) {
    body.innerHTML = data.candidates.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Mã</th><th>Họ tên</th><th>Điện thoại</th><th>Nguồn</th><th>Phụ trách</th><th>Trạng thái</th></tr></thead>
      <tbody>${data.candidates.map((c) => `<tr>
        <td class="mono">${esc(c.code)}</td><td class="cell-main">${esc(c.full_name)}</td>
        <td>${esc(c.phone || '—')}</td><td>${esc(c.source || '—')}</td>
        <td>${esc(c.recruiter_name || '—')}</td><td>${statusBadge(c.application_status || c.status)}</td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="text-muted" style="padding:20px;text-align:center">Chưa có ứng viên cho dự án này.</div>';
  }

  function renderDetailConversations(body, data) {
    body.innerHTML = data.conversations.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Mã</th><th>Liên hệ</th><th>Trạng thái</th><th>Tin nhắn cuối</th><th></th></tr></thead>
      <tbody>${data.conversations.map((c) => `<tr>
        <td class="mono">${esc(c.code)}</td><td class="cell-main">${esc(c.display_name || '—')}</td>
        <td>${statusBadge(c.status)}</td><td>${esc(fmtDate(c.last_message_at, 'full'))}</td>
        <td class="actions"><a class="btn btn-sm" href="#/inbox/${c.id}" data-close>Mở</a></td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="text-muted" style="padding:20px;text-align:center">Chưa có hội thoại gắn dự án này.</div>';
  }

  function renderKnowledge(body, data, close) {
    body.innerHTML = `
      <div class="note-box" style="margin-bottom:14px">Tài liệu này được AI dùng để soạn câu trả lời. Càng chính xác, câu trả lời càng đúng.</div>
      ${data.knowledge.length ? data.knowledge.map((k) => `<div class="card" style="margin-bottom:10px"><div class="card-head"><h3>${esc(k.title)}</h3>
        <span class="badge badge-neutral">${esc(k.type)}</span>
        <div class="right"><button class="btn btn-sm btn-ghost" data-kdel="${k.id}">${icon('trash', 14)}</button></div></div>
        <div class="card-body" style="font-size:13px;white-space:pre-wrap;color:var(--text-2)">${esc(k.content)}</div></div>`).join('')
        : '<div class="text-muted" style="text-align:center;padding:20px">Chưa có tài liệu.</div>'}
      <button class="btn btn-sm btn-primary" id="add-knowledge" style="margin-top:12px">${icon('plus', 14)} Thêm FAQ / tài liệu</button>`;

    body.querySelectorAll('[data-kdel]').forEach((btn) => btn.addEventListener('click', async () => {
      try { await api.del(`/ai/knowledge/${btn.dataset.kdel}`); close(); openDetail(data.project.id); } catch (err) { toastError(err.message); }
    }));
    body.querySelector('#add-knowledge').addEventListener('click', () => {
      openModal({
        title: 'Thêm tài liệu cho AI', narrow: true,
        body: `<div class="form-group"><label class="form-label">Tiêu đề</label><input class="input" id="k-title" placeholder="VD: FAQ dự án DA001" /></div>
          <div class="form-group" style="margin-top:12px"><label class="form-label">Nội dung (dạng Hỏi: ... Đáp: ...)</label>
          <textarea class="textarea" id="k-body" style="min-height:180px" placeholder="Hỏi: Lương bao nhiêu?&#10;Đáp: 8–12 triệu/tháng"></textarea></div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="k-save">Lưu</button>`,
        onMount(el3, close3) {
          el3.querySelector('#k-save').addEventListener('click', async () => {
            try {
              await api.post('/ai/knowledge', {
                project_id: data.project.id,
                title: el3.querySelector('#k-title').value.trim(),
                content: el3.querySelector('#k-body').value.trim(),
              });
              close3(); close(); openDetail(data.project.id);
            } catch (err) { toastError(err.message); }
          });
        },
      });
    });
  }

  /* --------------------------- Tạo / sửa dự án -------------------------- */
  function projectForm(p = {}) {
    return `<div class="form-grid">
      <div class="form-group"><label class="form-label">Tên dự án <span class="req">*</span></label><input class="input" id="f-name" value="${esc(p.name || '')}" /></div>
      <div class="form-group"><label class="form-label">Mã dự án</label><input class="input" id="f-code" value="${esc(p.code || '')}" placeholder="Tự động" /></div>
      <div class="form-group"><label class="form-label">Khách hàng</label><select class="select" id="f-client">
        <option value="">— Chọn —</option>${state.clients.map((c) => `<option value="${c.id}" ${p.client_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label">Địa điểm</label><input class="input" id="f-location" value="${esc(p.location || '')}" /></div>
      <div class="form-group"><label class="form-label">Chỉ tiêu</label><input class="input" id="f-target" type="number" value="${p.headcount_target || 0}" min="0" /></div>
      <div class="form-group"><label class="form-label">Trạng thái</label><select class="select" id="f-status">
        ${STATUS_OPTIONS.map(([c, l]) => `<option value="${c}" ${p.status === c ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-group"><label class="form-label">Mức lương</label><input class="input" id="f-salary" value="${esc(p.salary_range || '')}" placeholder="VD: 8–12 triệu" /></div>
      <div class="form-group"><label class="form-label">Ca làm</label><input class="input" id="f-shift" value="${esc(p.shift || '')}" placeholder="VD: Ca ngày 08:00–17:00" /></div>
      <div class="form-group"><label class="form-label">Ngày làm</label><input class="input" id="f-days" value="${esc(p.work_days || '')}" placeholder="VD: T2–T6" /></div>
      <div class="form-group"><label class="form-label">Hạn tuyển</label><input class="input" id="f-deadline" type="date" value="${p.deadline || ''}" /></div>
      <div class="form-group full"><label class="form-label">Mô tả công việc</label><textarea class="textarea" id="f-desc">${esc(p.description || '')}</textarea></div>
      <div class="form-group full"><label class="form-label">Yêu cầu</label><textarea class="textarea" id="f-req">${esc(p.requirements || '')}</textarea></div>
    </div>`;
  }

  function collectForm(el) {
    return {
      name: el.querySelector('#f-name').value.trim(),
      code: el.querySelector('#f-code').value.trim() || undefined,
      client_id: Number(el.querySelector('#f-client').value) || null,
      location: el.querySelector('#f-location').value.trim(),
      headcount_target: Number(el.querySelector('#f-target').value) || 0,
      status: el.querySelector('#f-status').value,
      salary_range: el.querySelector('#f-salary').value.trim(),
      shift: el.querySelector('#f-shift').value.trim(),
      work_days: el.querySelector('#f-days').value.trim(),
      deadline: el.querySelector('#f-deadline').value || null,
      description: el.querySelector('#f-desc').value.trim(),
      requirements: el.querySelector('#f-req').value.trim(),
    };
  }

  function openCreate() {
    openModal({
      title: 'Tạo dự án tuyển dụng', wide: true, body: projectForm(),
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="f-save">Tạo dự án</button>`,
      onMount(el, close) {
        el.querySelector('#f-save').addEventListener('click', async (e) => {
          const payload = collectForm(el);
          if (!payload.name) return toastError('Vui lòng nhập tên dự án.');
          setBusy(e.currentTarget, true, 'Đang tạo...');
          try {
            await api.post('/recruitment/projects', payload);
            toastSuccess('Đã tạo dự án.');
            close(); load();
          } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
        });
      },
    });
  }

  function openEdit(data) {
    openModal({
      title: `Sửa dự án ${data.project.code}`, wide: true, body: projectForm(data.project),
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="f-save">Lưu thay đổi</button>`,
      onMount(el, close) {
        el.querySelector('#f-save').addEventListener('click', async (e) => {
          setBusy(e.currentTarget, true, 'Đang lưu...');
          try {
            await api.patch(`/recruitment/projects/${data.project.id}`, collectForm(el));
            toastSuccess('Đã cập nhật dự án.');
            close(); load();
          } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
        });
      },
    });
  }

  /* ------------------------------ Khách hàng ---------------------------- */
  function openClients() {
    openModal({
      title: 'Khách hàng / Nhà máy', wide: true,
      body: `<div id="client-list"></div>
        <button class="btn btn-sm btn-primary" id="client-add" style="margin-top:14px">${icon('plus', 14)} Thêm khách hàng</button>`,
      footer: `<button class="btn btn-primary" data-close>Đóng</button>`,
      onMount(el) {
        const render = () => {
          el.querySelector('#client-list').innerHTML = `<div class="table-wrap"><table class="table">
            <thead><tr><th>Mã</th><th>Tên</th><th>Ngành</th><th>Liên hệ</th><th>Điện thoại</th><th class="num">Dự án</th></tr></thead>
            <tbody>${state.clients.map((c) => `<tr><td class="mono">${esc(c.code)}</td><td class="cell-main">${esc(c.name)}</td>
              <td>${esc(c.industry || '—')}</td><td>${esc(c.contact_name || '—')}</td><td>${esc(c.phone || '—')}</td>
              <td class="num">${c.project_count}</td></tr>`).join('')}</tbody></table></div>`;
        };
        render();
        el.querySelector('#client-add').addEventListener('click', () => {
          openModal({
            title: 'Thêm khách hàng', narrow: true,
            body: `<div class="form-grid">
              <div class="form-group full"><label class="form-label">Tên <span class="req">*</span></label><input class="input" id="c-name" /></div>
              <div class="form-group"><label class="form-label">Ngành</label><input class="input" id="c-industry" /></div>
              <div class="form-group"><label class="form-label">Người liên hệ</label><input class="input" id="c-contact" /></div>
              <div class="form-group"><label class="form-label">Điện thoại</label><input class="input" id="c-phone" /></div>
              <div class="form-group"><label class="form-label">Email</label><input class="input" id="c-email" type="email" /></div>
              <div class="form-group full"><label class="form-label">Địa chỉ</label><input class="input" id="c-address" /></div>
            </div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="c-save">Lưu</button>`,
            onMount(el2, close2) {
              el2.querySelector('#c-save').addEventListener('click', async () => {
                try {
                  await api.post('/recruitment/clients', {
                    name: el2.querySelector('#c-name').value.trim(),
                    industry: el2.querySelector('#c-industry').value.trim(),
                    contact_name: el2.querySelector('#c-contact').value.trim(),
                    phone: el2.querySelector('#c-phone').value.trim(),
                    email: el2.querySelector('#c-email').value.trim(),
                    address: el2.querySelector('#c-address').value.trim(),
                  });
                  toastSuccess('Đã thêm khách hàng.');
                  close2();
                  const res = await api.get('/recruitment/clients');
                  state.clients = res.clients;
                  render();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        });
      },
    });
  }

  document.getElementById('project-search').addEventListener('input', debounce((e) => { state.search = e.target.value.trim(); load(); }, 300));
  document.getElementById('project-status').addEventListener('change', (e) => { state.status = e.target.value; load(); });
  document.getElementById('btn-new-project').addEventListener('click', openCreate);
  document.getElementById('btn-clients').addEventListener('click', openClients);

  await load();

  return () => { container.classList.remove('flush'); };
}
