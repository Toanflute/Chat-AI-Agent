import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, statusBadge, toastError, toastSuccess, openModal, emptyState, skeletonList, setBusy, debounce,
} from '../ui.js';

const PLATFORM_LABEL = { facebook: 'Facebook', zalo: 'Zalo OA', tiktok: 'TikTok', telegram: 'Telegram' };
const PLATFORM_COLOR = { facebook: '#1877f2', zalo: '#0068ff', tiktok: '#111827', telegram: '#229ed9' };

export default async function contentView(container, ctx) {
  const state = { tab: 'items', items: [], campaigns: [], approvals: [], stats: {}, calendar: null, projects: [] };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Nội dung & Chiến dịch</h1><div class="sub">Kho nội dung, duyệt bài và lịch đăng đa kênh</div></div>
      <div class="actions">
        <button class="btn" id="btn-campaign">${icon('target', 16)} Tạo chiến dịch</button>
        <button class="btn btn-primary" id="btn-new-content">${icon('plus', 16)} Tạo nội dung</button>
      </div>
    </div>
    <div class="stat-grid" id="content-stats"></div>
    <div class="card" style="margin-top:18px">
      <div class="card-head">
        <div class="tabs" style="margin:0;border:none;flex:1">
          <button class="tab active" data-tab="items">Kho nội dung</button>
          <button class="tab" data-tab="campaigns">Chiến dịch</button>
          <button class="tab" data-tab="calendar">Lịch đăng</button>
          <button class="tab" data-tab="approvals">Chờ duyệt <span class="badge badge-danger" id="approval-badge" style="margin-left:4px;display:none"></span></button>
        </div>
        <div style="position:relative;width:230px" id="content-search-wrap">
          <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon('search', 15)}</span>
          <input class="input" id="content-search" placeholder="Tìm nội dung..." style="height:34px;padding-left:33px;font-size:13px" />
        </div>
      </div>
      <div id="content-body" style="min-height:320px">${skeletonList(5)}</div>
    </div>`;

  async function loadAll() {
    try {
      const [items, campaigns, approvals, projects] = await Promise.all([
        api.get('/content/items'),
        api.get('/content/campaigns'),
        api.get('/content/approvals'),
        api.get('/recruitment/projects?limit=100'),
      ]);
      state.items = items.items;
      state.stats = items.stats;
      state.campaigns = campaigns.campaigns;
      state.approvals = approvals.approvals;
      state.projects = projects.projects;
      const pending = approvals.pending || 0;
      const badge = document.getElementById('approval-badge');
      if (badge) { badge.textContent = pending; badge.style.display = pending ? 'inline-flex' : 'none'; }
      renderStats();
      renderTab();
    } catch (err) {
      document.getElementById('content-body').innerHTML = `<div style="padding:22px"><div class="note-box danger">${esc(err.message)}</div></div>`;
    }
  }

  function renderStats() {
    const s = state.stats || {};
    const total = Object.values(s).reduce((a, b) => a + b, 0);
    const cards = [
      { label: 'Tổng nội dung', value: total, icon: 'file', foot: `${state.campaigns.length} chiến dịch` },
      { label: 'Chờ duyệt', value: s.pending || 0, icon: 'clock', tone: 'amber', foot: 'Cần người có quyền duyệt' },
      { label: 'Đã duyệt', value: s.approved || 0, icon: 'check', tone: 'mint', foot: 'Sẵn sàng lên lịch' },
      { label: 'Đã đăng', value: s.published || 0, icon: 'globe', tone: 'sky', foot: 'Đã xuất bản lên kênh' },
    ];
    document.getElementById('content-stats').innerHTML = cards.map((k) => `
      <div class="stat"><div class="stat-label">${esc(k.label)}</div><div class="stat-value">${fmtNumber(k.value)}</div>
      <div class="stat-foot">${esc(k.foot)}</div><div class="stat-icon ${k.tone || ''}">${icon(k.icon, 19)}</div></div>`).join('');
  }

  function renderTab() {
    const body = document.getElementById('content-body');
    document.getElementById('content-search-wrap').style.display = state.tab === 'items' ? 'block' : 'none';
    if (state.tab === 'items') renderItems(body);
    if (state.tab === 'campaigns') renderCampaigns(body);
    if (state.tab === 'calendar') renderCalendar(body);
    if (state.tab === 'approvals') renderApprovals(body);
  }

  function renderItems(body) {
    if (!state.items.length) {
      body.innerHTML = emptyState('Chưa có nội dung', 'Tạo bài đăng đầu tiên cho chiến dịch tuyển dụng.', 'file',
        `<button class="btn btn-primary" id="empty-content">${icon('plus', 16)} Tạo nội dung</button>`);
      document.getElementById('empty-content')?.addEventListener('click', () => openContentForm());
      return;
    }
    body.innerHTML = `<div class="table-wrap"><table class="table">
      <thead><tr><th>Tiêu đề</th><th>Kênh</th><th>Dự án</th><th>Chiến dịch</th><th>Lịch đăng</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>${state.items.map((i) => `<tr data-id="${i.id}" style="cursor:pointer">
        <td class="cell-main" style="max-width:320px"><div class="truncate">${esc(i.title)}</div>
          <div class="cell-sub truncate">${esc((i.body || '').slice(0, 80))}</div></td>
        <td><span class="badge" style="background:${PLATFORM_COLOR[i.platform]}1a;color:${PLATFORM_COLOR[i.platform]}">${esc(PLATFORM_LABEL[i.platform] || i.platform)}</span></td>
        <td class="cell-sub">${esc(i.project_name || '—')}</td>
        <td class="cell-sub">${esc(i.campaign_name || '—')}</td>
        <td class="cell-sub">${i.scheduled_at ? esc(fmtDate(i.scheduled_at, 'full')) : '—'}</td>
        <td>${statusBadge(i.approval_status)}</td>
        <td class="actions"><button class="btn btn-sm" data-open="${i.id}">Xem</button></td>
      </tr>`).join('')}</tbody></table></div>`;
    body.querySelectorAll('tr[data-id]').forEach((row) => row.addEventListener('click', () => openContentView(Number(row.dataset.id))));
  }

  function renderCampaigns(body) {
    body.innerHTML = state.campaigns.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Tên chiến dịch</th><th>Dự án</th><th>Mục tiêu</th><th>Thời gian</th><th class="num">Nội dung</th><th class="num">Ngân sách</th><th>Trạng thái</th></tr></thead>
      <tbody>${state.campaigns.map((c) => `<tr>
        <td class="cell-main">${esc(c.name)}</td><td>${esc(c.project_name || '—')}</td>
        <td class="cell-sub">${esc(c.goal || '—')}</td>
        <td class="cell-sub">${esc(fmtDate(c.start_date, 'date'))} → ${esc(fmtDate(c.end_date, 'date'))}</td>
        <td class="num">${c.content_count}</td><td class="num">${fmtNumber(c.budget)}đ</td>
        <td>${statusBadge(c.status)}</td></tr>`).join('')}</tbody></table></div>`
      : emptyState('Chưa có chiến dịch', 'Tạo chiến dịch để nhóm các nội dung tuyển dụng.', 'target');
  }

  function renderCalendar(body) {
    const items = [...(state.calendar?.items || [])].sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
    const grouped = items.reduce((acc, item) => {
      const day = String(item.scheduled_at).slice(0, 10);
      (acc[day] = acc[day] || []).push(item);
      return acc;
    }, {});
    body.innerHTML = items.length ? `<div class="card-body">${Object.entries(grouped).map(([day, list]) => `
      <div class="section-title">${esc(fmtDate(day, 'date'))} <span class="badge badge-neutral">${list.length} bài</span><span class="line"></span></div>
      <div style="display:grid;gap:8px;margin-bottom:16px">
        ${list.map((i) => `<div style="display:flex;gap:11px;align-items:center;padding:11px 13px;border:1px solid var(--border);border-radius:11px">
          <span style="width:4px;height:34px;border-radius:99px;background:${PLATFORM_COLOR[i.platform] || '#6366f1'}"></span>
          <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600" class="truncate">${esc(i.title)}</div>
          <div class="cell-sub">${esc(PLATFORM_LABEL[i.platform] || i.platform)} · ${esc(i.project_name || 'Không dự án')}</div></div>
          ${statusBadge(i.approval_status)}
          <span class="text-muted text-sm">${esc(fmtDate(i.scheduled_at, 'time'))}</span>
        </div>`).join('')}
      </div>`).join('')}</div>`
      : emptyState('Chưa có lịch đăng', 'Duyệt nội dung rồi lên lịch để hiển thị ở đây.', 'calendar');
  }

  function renderApprovals(body) {
    if (!state.approvals.length) {
      body.innerHTML = emptyState('Không có yêu cầu nào', 'Mọi yêu cầu đã được xử lý.', 'check');
      return;
    }
    body.innerHTML = `<div class="card-body" style="display:grid;gap:11px">
      ${state.approvals.map((a) => `<div style="border:1px solid var(--border);border-radius:12px;padding:14px">
        <div style="display:flex;gap:9px;align-items:center;margin-bottom:6px">
          <strong style="font-size:13.5px">${esc(a.title)}</strong>
          ${statusBadge(a.status)}
          <span class="text-muted" style="font-size:11px;margin-left:auto">${esc(fmtDate(a.created_at, 'full'))}</span>
        </div>
        <div class="cell-sub" style="margin-bottom:10px">${esc(a.summary || '')}</div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:10px">Người gửi: ${esc(a.requested_by_name || '—')}${a.decided_by_name ? ` · Người duyệt: ${esc(a.decided_by_name)}` : ''}</div>
        ${a.status === 'pending' ? `<div style="display:flex;gap:8px">
          <button class="btn btn-sm btn-success" data-approve="${a.id}">${icon('check', 14)} Duyệt</button>
          <button class="btn btn-sm btn-danger" data-reject="${a.id}">${icon('x', 14)} Từ chối</button>
        </div>` : ''}
      </div>`).join('')}
    </div>`;
    body.querySelectorAll('[data-approve]').forEach((btn) => btn.addEventListener('click', () => decide(btn.dataset.approve, 'approve')));
    body.querySelectorAll('[data-reject]').forEach((btn) => btn.addEventListener('click', () => decide(btn.dataset.reject, 'reject')));
  }

  async function decide(id, decision) {
    try {
      await api.post(`/content/approvals/${id}/decide`, { decision });
      toastSuccess(decision === 'approve' ? 'Đã phê duyệt.' : 'Đã từ chối.');
      await loadAll();
    } catch (err) { toastError(err.message); }
  }

  /* --------------------------- Xem / sửa nội dung ----------------------- */
  async function openContentView(id) {
    let data;
    try { data = await api.get(`/content/items/${id}`); } catch (err) { return toastError(err.message); }
    const item = data.item;
    const { close } = openModal({
      title: item.title,
      wide: true,
      body: `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <span class="badge" style="background:${PLATFORM_COLOR[item.platform]}1a;color:${PLATFORM_COLOR[item.platform]}">${esc(PLATFORM_LABEL[item.platform] || item.platform)}</span>
          ${statusBadge(item.approval_status)}
          <span class="badge badge-neutral">${esc(item.project_name || 'Không dự án')}</span>
          ${item.scheduled_at ? `<span class="badge badge-info">${esc(fmtDate(item.scheduled_at, 'full'))}</span>` : ''}
        </div>
        <div style="border:1px solid var(--border);border-radius:12px;padding:16px;font-size:13.5px;white-space:pre-wrap;line-height:1.7;background:var(--surface-2)">${esc(item.body || 'Chưa có nội dung.')}</div>
        <div class="section-title" style="margin-top:20px">Biến thể theo nền tảng (${data.variants.length})</div>
        <div style="display:grid;gap:9px">
          ${data.variants.map((v) => `<div style="border:1px solid var(--border);border-radius:10px;padding:12px">
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><span class="badge" style="background:${PLATFORM_COLOR[v.platform]}1a;color:${PLATFORM_COLOR[v.platform]}">${esc(PLATFORM_LABEL[v.platform] || v.platform)}</span>
            <span class="text-muted" style="font-size:11px;margin-left:auto">${esc(fmtDate(v.created_at, 'full'))}</span></div>
            <div style="font-size:13px;white-space:pre-wrap;color:var(--text-2)">${esc(v.body || '')}</div>
          </div>`).join('') || '<div class="text-muted text-sm">Chưa có biến thể. Dùng AI để tạo nhanh.</div>'}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn btn-sm" id="gen-variant">${icon('sparkles', 14)} Tạo biến thể bằng AI</button>
          ${item.approval_status === 'draft' ? `<button class="btn btn-sm btn-primary" id="submit-approval">${icon('send', 14)} Gửi duyệt</button>` : ''}
          ${item.approval_status === 'approved' ? `<button class="btn btn-sm btn-success" id="schedule-btn">${icon('calendar', 14)} Lên lịch đăng</button>` : ''}
        </div>`,
      footer: `<button class="btn" data-close>Đóng</button>`,
      onMount(el, closeModal) {
        el.querySelector('#gen-variant').addEventListener('click', () => {
          openModal({
            title: 'Tạo biến thể nội dung', narrow: true,
            body: `<div class="form-group"><label class="form-label">Nền tảng</label><select class="select" id="v-platform">
              ${Object.entries(PLATFORM_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
              <div class="note-box" style="margin-top:12px">AI sẽ viết lại nội dung phù hợp từng nền tảng, dựa trên dữ liệu dự án. Kết quả ở dạng nháp, bạn cần duyệt trước khi đăng.</div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="v-run">Tạo</button>`,
            onMount(el2, close2) {
              el2.querySelector('#v-run').addEventListener('click', async (e) => {
                setBusy(e.currentTarget, true, 'AI đang viết...');
                try {
                  const res = await api.post(`/content/items/${item.id}/variants/generate`, { platform: el2.querySelector('#v-platform').value });
                  toastSuccess('Đã tạo biến thể nội dung.');
                  close2(); closeModal(); openContentView(item.id);
                } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
              });
            },
          });
        });
        el.querySelector('#submit-approval')?.addEventListener('click', async () => {
          try {
            await api.post(`/content/items/${item.id}/submit`);
            toastSuccess('Đã gửi duyệt.');
            closeModal(); await loadAll();
          } catch (err) { toastError(err.message); }
        });
        el.querySelector('#schedule-btn')?.addEventListener('click', () => {
          openModal({
            title: 'Lên lịch đăng bài', narrow: true,
            body: `<div class="form-group"><label class="form-label">Thời gian đăng</label>
              <input class="input" id="sch-time" type="datetime-local" value="${new Date(Date.now() + 3600000).toISOString().slice(0, 16)}" /></div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="sch-save">Lên lịch</button>`,
            onMount(el2, close2) {
              el2.querySelector('#sch-save').addEventListener('click', async () => {
                try {
                  await api.post(`/content/items/${item.id}/schedule`, { scheduled_at: el2.querySelector('#sch-time').value.replace('T', ' ') + ':00' });
                  toastSuccess('Đã lên lịch đăng.');
                  close2(); closeModal(); await loadAll();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        });
      },
    });
  }

  function openContentForm() {
    openModal({
      title: 'Tạo nội dung tuyển dụng', wide: true,
      body: `<div class="form-grid">
        <div class="form-group full"><label class="form-label">Tiêu đề <span class="req">*</span></label><input class="input" id="ct-title" placeholder="VD: Tuyển 120 công nhân lắp ráp – Thu nhập 8–12 triệu" /></div>
        <div class="form-group"><label class="form-label">Nền tảng</label><select class="select" id="ct-platform">
          ${Object.entries(PLATFORM_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Dự án</label><select class="select" id="ct-project">
          <option value="">— Chưa gắn —</option>${state.projects.map((p) => `<option value="${p.id}">${esc(p.code)} – ${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group full"><label class="form-label">Nội dung</label><textarea class="textarea" id="ct-body" style="min-height:200px" placeholder="Mô tả công việc, quyền lợi, yêu cầu, cách liên hệ..."></textarea></div>
      </div>
      <div class="note-box" style="margin-top:14px">Nội dung sẽ ở trạng thái “Nháp”. Bạn có thể dùng AI tạo biến thể theo từng nền tảng sau khi lưu.</div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="ct-save">Tạo nội dung</button>`,
      onMount(el, close) {
        el.querySelector('#ct-save').addEventListener('click', async (e) => {
          const title = el.querySelector('#ct-title').value.trim();
          if (!title) return toastError('Vui lòng nhập tiêu đề.');
          setBusy(e.currentTarget, true, 'Đang tạo...');
          try {
            await api.post('/content/items', {
              title,
              body: el.querySelector('#ct-body').value.trim(),
              platform: el.querySelector('#ct-platform').value,
              project_id: Number(el.querySelector('#ct-project').value) || null,
            });
            toastSuccess('Đã tạo nội dung nháp.');
            close(); await loadAll();
          } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
        });
      },
    });
  }

  document.getElementById('btn-new-content').addEventListener('click', openContentForm);
  document.getElementById('btn-campaign').addEventListener('click', () => {
    openModal({
      title: 'Tạo chiến dịch', wide: true,
      body: `<div class="form-grid">
        <div class="form-group full"><label class="form-label">Tên chiến dịch <span class="req">*</span></label><input class="input" id="cp-name" /></div>
        <div class="form-group"><label class="form-label">Dự án</label><select class="select" id="cp-project"><option value="">— Chưa gắn —</option>
          ${state.projects.map((p) => `<option value="${p.id}">${esc(p.code)} – ${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Ngân sách (đ)</label><input class="input" id="cp-budget" type="number" value="0" /></div>
        <div class="form-group"><label class="form-label">Bắt đầu</label><input class="input" id="cp-from" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="form-group"><label class="form-label">Kết thúc</label><input class="input" id="cp-to" type="date" /></div>
        <div class="form-group full"><label class="form-label">Mục tiêu</label><textarea class="textarea" id="cp-goal"></textarea></div>
      </div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="cp-save">Tạo chiến dịch</button>`,
      onMount(el, close) {
        el.querySelector('#cp-save').addEventListener('click', async () => {
          try {
            await api.post('/content/campaigns', {
              name: el.querySelector('#cp-name').value.trim(),
              project_id: Number(el.querySelector('#cp-project').value) || null,
              budget: Number(el.querySelector('#cp-budget').value) || 0,
              start_date: el.querySelector('#cp-from').value,
              end_date: el.querySelector('#cp-to').value,
              goal: el.querySelector('#cp-goal').value.trim(),
              status: 'active',
            });
            toastSuccess('Đã tạo chiến dịch.');
            close(); await loadAll();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  });

  document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', async () => {
    document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    state.tab = tab.dataset.tab;
    if (state.tab === 'calendar' && !state.calendar) {
      try { state.calendar = await api.get('/content/calendar'); } catch (err) { toastError(err.message); }
    }
    renderTab();
  }));

  document.getElementById('content-search').addEventListener('input', debounce(async (e) => {
    const q = e.target.value.trim();
    try {
      const data = await api.get(`/content/items${q ? `?search=${encodeURIComponent(q)}` : ''}`);
      state.items = data.items;
      renderTab();
    } catch (err) { toastError(err.message); }
  }, 300));

  await loadAll();
}
