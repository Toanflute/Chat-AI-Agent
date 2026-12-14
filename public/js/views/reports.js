import { api, downloadFile } from '../api.js';
import { icon } from '../icons.js';
import { esc, fmtNumber, fmtDate, fmtCurrency, toastError, toastSuccess, openModal, emptyState, skeletonList, debounce } from '../ui.js';

export default async function reportsView(container, ctx) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const state = { tab: 'conversations', from: monthAgo, to: today, group: 'channel', data: null };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Báo cáo & Nhật ký</h1><div class="sub">KPI vận hành, hiệu suất tuyển dụng và chi phí AI</div></div>
      <div class="actions">
        <input class="input" id="rp-from" type="date" value="${monthAgo}" style="width:150px;height:38px" />
        <input class="input" id="rp-to" type="date" value="${today}" style="width:150px;height:38px" />
        <button class="btn" id="rp-export">${icon('download', 16)} Xuất CSV</button>
      </div>
    </div>
    <div class="tabs" id="rp-tabs">
      <button class="tab active" data-tab="conversations">Hội thoại</button>
      <button class="tab" data-tab="recruitment">Tuyển dụng</button>
      <button class="tab" data-tab="ai">Chi phí AI</button>
      <button class="tab" data-tab="audit">Nhật ký hệ thống</button>
    </div>
    <div id="rp-body">${skeletonList(6)}</div>`;

  async function load() {
    const body = document.getElementById('rp-body');
    body.innerHTML = skeletonList(5);
    try {
      if (state.tab === 'conversations') {
        const data = await api.get(`/reports/conversations?from=${state.from}&to=${state.to}&group=${state.group}`);
        state.data = data;
        renderConversations(data);
      } else if (state.tab === 'recruitment') {
        const data = await api.get('/reports/recruitment');
        state.data = data;
        renderRecruitment(data);
      } else if (state.tab === 'ai') {
        const data = await api.get(`/reports/ai?from=${state.from}&to=${state.to}`);
        state.data = data;
        renderAi(data);
      } else {
        const data = await api.get(`/reports/audit?from=${state.from}&to=${state.to}`);
        state.data = data;
        renderAudit(data);
      }
    } catch (err) {
      body.innerHTML = `<div class="card"><div class="card-body"><div class="note-box danger">${esc(err.message)}</div></div></div>`;
    }
  }

  function renderConversations(d) {
    const max = Math.max(1, ...d.rows.map((r) => r.total));
    document.getElementById('rp-body').innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="stat-label">Tổng hội thoại</div><div class="stat-value">${fmtNumber(d.totals.total)}</div>
          <div class="stat-foot">${esc(fmtDate(d.from, 'date'))} → ${esc(fmtDate(d.to, 'date'))}</div><div class="stat-icon">${icon('inbox', 19)}</div></div>
        <div class="stat"><div class="stat-label">Đã nhận việc</div><div class="stat-value">${fmtNumber(d.totals.hired)}</div>
          <div class="stat-foot">Tỷ lệ ${d.totals.total ? Math.round((d.totals.hired / d.totals.total) * 100) : 0}%</div><div class="stat-icon mint">${icon('check', 19)}</div></div>
        <div class="stat"><div class="stat-label">Phản hồi đầu tiên</div><div class="stat-value">${fmtNumber(d.totals.avg_response_minutes)}<small> phút</small></div>
          <div class="stat-foot">Trung bình có trọng số</div><div class="stat-icon sky">${icon('clock', 19)}</div></div>
      </div>

      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Phân tích theo ${esc({ channel: 'kênh', employee: 'nhân viên', day: 'ngày', status: 'trạng thái', project: 'dự án' }[d.group])}</h3>
          <div class="right">
            <select class="select" id="rp-group" style="height:34px;font-size:13px;width:150px">
              ${[['channel', 'Theo kênh'], ['employee', 'Theo nhân viên'], ['day', 'Theo ngày'], ['status', 'Theo trạng thái'], ['project', 'Theo dự án']]
                .map(([v, l]) => `<option value="${v}" ${d.group === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="card-body">
          ${d.rows.length ? d.rows.map((r) => `
            <div style="margin-bottom:13px">
              <div style="display:flex;justify-content:space-between;font-size:12.8px;margin-bottom:5px">
                <span style="font-weight:600">${esc(r.label)}</span>
                <span class="text-muted">${r.total} hội thoại · ${r.hired} nhận việc · TB ${r.avg_response_minutes || 0} phút</span>
              </div>
              <div class="progress"><span style="width:${Math.max(2, (r.total / max) * 100)}%"></span></div>
            </div>`).join('') : emptyState('Không có dữ liệu', 'Thử đổi khoảng thời gian.', 'chart')}
        </div>
      </div>`;
    document.getElementById('rp-group').addEventListener('change', (e) => { state.group = e.target.value; load(); });
  }

  function renderRecruitment(d) {
    const maxFunnel = Math.max(1, ...d.funnel.map((f) => f.count));
    document.getElementById('rp-body').innerHTML = `
      <div class="grid grid-2" style="align-items:start">
        <div class="card">
          <div class="card-head"><h3>Phễu tuyển dụng</h3><span class="hint">Toàn thời gian</span></div>
          <div class="card-body">
            <div class="funnel">
              ${d.funnel.map((f) => `<div class="funnel-row">
                <span class="text-muted">${esc(f.stage)}</span>
                <div class="bar" style="width:${Math.max(8, (f.count / maxFunnel) * 100)}%"></div>
                <strong style="text-align:right">${fmtNumber(f.count)}</strong>
              </div>`).join('')}
            </div>
            <div class="section-title" style="margin-top:22px">Nguồn ứng viên</div>
            ${d.by_source.map((s) => `<div class="kv"><span class="k">${esc(s.source)}</span><span class="v">${fmtNumber(s.total)}</span></div>`).join('')}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Theo dự án</h3><span class="hint">Tỷ lệ lấp đầy</span></div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>Dự án</th><th class="num">Chỉ tiêu</th><th class="num">Đăng ký</th><th class="num">Đang làm</th><th class="num">Lấp đầy</th></tr></thead>
            <tbody>${d.by_project.map((p) => `<tr>
              <td><div class="cell-main">${esc(p.name)}</div><div class="cell-sub mono">${esc(p.code)}</div></td>
              <td class="num">${p.target}</td><td class="num">${p.registered}</td><td class="num">${p.working}</td>
              <td class="num"><span class="badge ${p.fill_rate >= 80 ? 'badge-success' : p.fill_rate >= 50 ? 'badge-warning' : 'badge-neutral'}">${p.fill_rate}%</span></td>
            </tr>`).join('')}</tbody></table></div>
        </div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Phân bố theo khu vực</h3></div>
        <div class="card-body" style="display:flex;gap:18px;flex-wrap:wrap">
          ${d.by_area.map((a) => `<div style="min-width:120px"><div class="text-muted" style="font-size:11.5px">${esc(a.area)}</div>
            <div style="font-size:19px;font-weight:800">${fmtNumber(a.total)}</div></div>`).join('') || '<span class="text-muted">Chưa có dữ liệu.</span>'}
        </div>
      </div>`;
  }

  function renderAi(d) {
    const maxCost = Math.max(1, ...d.by_day.map((x) => x.cost));
    document.getElementById('rp-body').innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="stat-label">Tổng lượt gọi AI</div><div class="stat-value">${fmtNumber(d.totals.calls)}</div>
          <div class="stat-foot">${fmtNumber(d.totals.tokens)} token</div><div class="stat-icon">${icon('cpu', 19)}</div></div>
        <div class="stat"><div class="stat-label">Chi phí</div><div class="stat-value">${fmtNumber(Math.round(d.totals.cost / 1000))}K<small> đ</small></div>
          <div class="stat-foot">Trong khoảng đã chọn</div><div class="stat-icon amber">${icon('wallet', 19)}</div></div>
        <div class="stat"><div class="stat-label">Tỷ lệ thành công</div><div class="stat-value">${d.totals.calls ? Math.round((d.totals.success / d.totals.calls) * 100) : 0}%</div>
          <div class="stat-foot">${d.totals.success} lượt thành công</div><div class="stat-icon mint">${icon('check', 19)}</div></div>
      </div>
      <div class="card" style="margin-top:18px"><div class="card-head"><h3>Chi phí theo ngày</h3></div>
        <div class="card-body"><div class="bar-chart" style="height:170px">
          ${d.by_day.map((x) => `<div class="bar" style="height:${Math.max(3, (x.cost / maxCost) * 100)}%" title="${x.day}: ${fmtNumber(x.cost)}đ">
            <span>${x.day.slice(8)}/${x.day.slice(5, 7)}</span></div>`).join('') || '<span class="text-muted">Chưa có dữ liệu.</span>'}
        </div></div>
      </div>
      <div class="grid grid-2" style="margin-top:18px;align-items:start">
        <div class="card"><div class="card-head"><h3>Theo nhân viên</h3></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Nhân viên</th><th class="num">Lượt gọi</th><th class="num">Chi phí</th></tr></thead>
          <tbody>${d.by_employee.map((e) => `<tr><td>${esc(e.name)}</td><td class="num">${e.calls}</td><td class="num">${fmtNumber(e.cost)}đ</td></tr>`).join('') || '<tr><td colspan="3" class="text-muted" style="text-align:center;padding:20px">Chưa có.</td></tr>'}</tbody></table></div>
        </div>
        <div class="card"><div class="card-head"><h3>Theo nhà cung cấp</h3></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Provider</th><th>Model</th><th class="num">Lượt</th><th class="num">Chi phí</th></tr></thead>
          <tbody>${d.by_provider.map((p) => `<tr><td>${esc(p.provider)}</td><td class="mono cell-sub">${esc(p.model)}</td><td class="num">${p.calls}</td><td class="num">${fmtNumber(p.cost)}đ</td></tr>`).join('') || '<tr><td colspan="4" class="text-muted" style="text-align:center;padding:20px">Chưa có.</td></tr>'}</tbody></table></div>
        </div>
      </div>`;
  }

  function renderAudit(d) {
    document.getElementById('rp-body').innerHTML = `
      <div class="card">
        <div class="card-head"><h3>Nhật ký hệ thống</h3><span class="hint">${fmtNumber(d.total)} bản ghi</span>
          <div class="right" style="display:flex;gap:7px">
            <input class="input" id="audit-search" placeholder="Lọc theo người thực hiện..." style="height:34px;font-size:13px;width:220px" />
          </div>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Đối tượng</th><th>IP</th><th>Chi tiết</th></tr></thead>
          <tbody id="audit-rows">${d.logs.map((l) => `<tr>
            <td class="cell-sub" style="white-space:nowrap">${esc(fmtDate(l.created_at, 'full'))}</td>
            <td>${esc(l.actor_name || 'Hệ thống')}</td>
            <td><span class="badge ${l.action.includes('failed') || l.action.includes('deleted') ? 'badge-danger' : l.action.includes('login') ? 'badge-info' : 'badge-neutral'}">${esc(l.action)}</span></td>
            <td class="cell-sub">${esc(l.resource_type || '—')} ${l.resource_id ? `#${esc(l.resource_id)}` : ''}</td>
            <td class="mono cell-sub">${esc(l.ip || '—')}</td>
            <td class="cell-sub" style="max-width:240px"><span class="truncate" style="display:block">${esc(l.metadata ? JSON.stringify(l.metadata).slice(0, 90) : '—')}</span></td>
          </tr>`).join('') || '<tr><td colspan="6" class="text-muted" style="text-align:center;padding:24px">Chưa có bản ghi.</td></tr>'}</tbody>
        </table></div>
      </div>`;

    document.getElementById('audit-search').addEventListener('input', debounce((e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('#audit-rows tr').forEach((row) => {
        row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    }, 200));
  }

  document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    state.tab = tab.dataset.tab;
    load();
  }));

  document.getElementById('rp-from').addEventListener('change', (e) => { state.from = e.target.value; load(); });
  document.getElementById('rp-to').addEventListener('change', (e) => { state.to = e.target.value; load(); });

  document.getElementById('rp-export').addEventListener('click', async () => {
    const map = { conversations: 'conversations', recruitment: 'projects', ai: 'ai-usage', audit: 'conversations' };
    try {
      await downloadFile(`/reports/export/${map[state.tab]}?from=${state.from}&to=${state.to}`, `gopchat-${map[state.tab]}-${state.to}.csv`);
      toastSuccess('Đã xuất báo cáo.');
    } catch (err) { toastError(err.message); }
  });

  await load();
}
