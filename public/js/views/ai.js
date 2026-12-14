import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, fmtCurrency, timeAgo, statusBadge, toastError, toastSuccess, openModal,
  emptyState, skeletonList, setBusy, confirmDialog,
} from '../ui.js';

const MODE_INFO = {
  off: { label: 'Tắt AI', desc: 'Nhân viên tự trả lời. Không có đề xuất nào.', icon: 'pause', tone: '' },
  suggest: { label: 'AI đề xuất', desc: 'AI soạn câu trả lời trong khung nháp, nhân viên duyệt và bấm gửi.', icon: 'sparkles', tone: 'brand' },
  auto: { label: 'AI tự động', desc: 'AI tự gửi trong kịch bản đã duyệt. Có kill switch và ngưỡng tin cậy.', icon: 'zap', tone: 'amber' },
  classify: { label: 'Phân loại', desc: 'Chỉ gắn nhãn, tóm tắt, trích xuất dữ liệu. Không gửi tin.', icon: 'layers', tone: 'sky' },
};

export default async function aiView(container, ctx) {
  const state = { data: null, tab: 'agents' };

  container.innerHTML = `<div class="card"><div class="card-body">${skeletonList(6)}</div></div>`;

  async function load() {
    try {
      state.data = await api.get('/ai/overview');
      render();
    } catch (err) {
      container.innerHTML = `<div class="card"><div class="card-body"><div class="note-box danger">${esc(err.message)}</div></div></div>`;
    }
  }

  function render() {
    const d = state.data;
    const s = d.settings;
    const perms = d.permissions;

    container.innerHTML = `
      <div class="page-head">
        <div><h1>AI Command Center</h1><div class="sub">AI Master điều phối các Agent chuyên môn · Mặc định ở chế độ đề xuất</div></div>
        <div class="actions">
          <button class="btn" id="btn-settings">${icon('settings', 16)} Cấu hình</button>
          <button class="btn ${s.kill_switch ? 'btn-success' : 'btn-danger'}" id="btn-kill" ${perms.can_kill ? '' : 'disabled'}>
            ${icon(s.kill_switch ? 'play' : 'pause', 16)} ${s.kill_switch ? 'Bật lại AI' : 'Dừng khẩn cấp'}
          </button>
        </div>
      </div>

      ${s.kill_switch ? `<div class="kill-banner">${icon('alert', 18)} AI đang bị DỪNG KHẨN CẤP. Toàn bộ Agent ngừng xử lý, không tin nhắn nào được tạo tự động.</div>` : ''}

      <div class="stat-grid">
        <div class="stat"><div class="stat-label">Chi phí hôm nay</div><div class="stat-value">${fmtNumber(Math.round(d.spend.today / 1000))}K<small> đ</small></div>
          <div class="stat-foot">Ngân sách ${fmtNumber(Math.round(d.budget.daily / 1000))}K · ${d.budget.daily_used_pct}%</div>
          <div class="stat-icon amber">${icon('wallet', 19)}</div></div>
        <div class="stat"><div class="stat-label">Chi phí tháng</div><div class="stat-value">${fmtNumber(Math.round(d.spend.month / 1000))}K<small> đ</small></div>
          <div class="stat-foot">Ngân sách ${fmtNumber(Math.round(d.budget.monthly / 1000))}K</div>
          <div class="stat-icon sky">${icon('chart', 19)}</div></div>
        <div class="stat"><div class="stat-label">Nhiệm vụ đang chạy</div><div class="stat-value">${d.stats.running_tasks}</div>
          <div class="stat-foot">${d.stats.pending_tasks} chờ · ${d.stats.review_tasks} chờ duyệt</div>
          <div class="stat-icon">${icon('activity', 19)}</div></div>
        <div class="stat"><div class="stat-label">Agent hoạt động</div><div class="stat-value">${d.stats.active_agents}</div>
          <div class="stat-foot">${d.stats.pending_approvals} yêu cầu chờ duyệt</div>
          <div class="stat-icon mint">${icon('robot', 19)}</div></div>
      </div>

      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Chế độ AI</h3><span class="hint">Áp dụng cho toàn hệ thống</span>
          <div class="right"><span class="badge badge-brand">${esc(MODE_INFO[s.mode]?.label || s.mode)}</span></div></div>
        <div class="card-body">
          <div class="grid grid-4" id="mode-grid">
            ${Object.entries(MODE_INFO).map(([code, info]) => `
              <button class="ai-switch-row ${s.mode === code ? 'active' : ''}" data-mode="${code}" ${perms.can_configure ? '' : 'disabled'} style="text-align:left">
                <span class="stat-icon ${info.tone}" style="position:static;width:34px;height:34px;flex:0 0 34px">${icon(info.icon, 17)}</span>
                <span class="meta"><span class="t" style="display:block">${esc(info.label)}</span><span class="d">${esc(info.desc)}</span></span>
              </button>`).join('')}
          </div>
          <div class="grid grid-3" style="margin-top:18px">
            <div><div class="text-muted text-sm">Ngưỡng tin cậy tối thiểu</div><div class="fw-700" style="font-size:17px">${(s.confidence_threshold * 100).toFixed(0)}%</div></div>
            <div><div class="text-muted text-sm">Giờ hoạt động</div><div class="fw-700" style="font-size:17px">${esc(s.business_hours)}</div></div>
            <div><div class="text-muted text-sm">Nhà cung cấp</div><div class="fw-700" style="font-size:17px">${esc(d.providers.find((p) => p.id === s.provider_id)?.name || 'Chưa chọn')}</div></div>
          </div>
          <div class="note-box" style="margin-top:16px">Ở chế độ <strong>Đề xuất</strong>, AI không bao giờ tự gửi tin. Câu trả lời chỉ xuất hiện trong khung nháp để nhân viên kiểm tra.</div>
        </div>
      </div>

      <div class="card" style="margin-top:18px">
        <div class="card-head">
          <div class="tabs" style="margin:0;border:none;flex:1">
            <button class="tab active" data-tab="agents">Agents</button>
            <button class="tab" data-tab="tasks">Nhiệm vụ</button>
            <button class="tab" data-tab="providers">Nhà cung cấp & Khóa</button>
            <button class="tab" data-tab="usage">Sử dụng</button>
            <button class="tab" data-tab="policies">Chính sách</button>
            <button class="tab" data-tab="knowledge">Tri thức</button>
          </div>
        </div>
        <div id="ai-body" style="min-height:340px"></div>
      </div>`;

    bind();
    renderTab();
  }

  function bind() {
    const d = state.data;
    document.getElementById('btn-kill').addEventListener('click', async (e) => {
      const enable = !d.settings.kill_switch;
      if (enable) {
        const confirmed = await confirmDialog({
          title: 'Dừng khẩn cấp AI',
          message: 'Toàn bộ Agent sẽ dừng xử lý ngay lập tức. Các tác vụ đang chạy bị tạm dừng. Bạn có chắc chắn?',
          confirmText: 'Dừng ngay',
          danger: true,
        });
        if (!confirmed) return;
      }
      setBusy(e.currentTarget, true, 'Đang xử lý...');
      try {
        await api.post('/ai/kill-switch', { enabled: enable, reason: enable ? 'Thao tác từ giao diện' : 'Bật lại' });
        toastSuccess(enable ? 'Đã dừng AI khẩn cấp.' : 'Đã bật lại AI.');
        await load();
      } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
    });
    document.getElementById('btn-settings').addEventListener('click', openSettings);
    document.getElementById('mode-grid').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn || !state.data.permissions.can_configure) return;
      const mode = btn.dataset.mode;
      if (mode === 'auto') {
        const ok = await confirmDialog({
          title: 'Bật AI tự động',
          message: 'AI sẽ tự gửi tin trong kịch bản đã duyệt. Hãy chắc chắn bạn đã kiểm thử và có kill switch sẵn sàng.',
          confirmText: 'Tôi đã hiểu, bật',
        });
        if (!ok) return;
      }
      try {
        await api.patch('/ai/settings', { mode });
        toastSuccess(`Đã chuyển sang chế độ: ${MODE_INFO[mode].label}.`);
        await load();
      } catch (err) { toastError(err.message); }
    });
    document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
      document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      state.tab = tab.dataset.tab;
      renderTab();
    }));
  }

  function renderTab() {
    const body = document.getElementById('ai-body');
    if (state.tab === 'agents') renderAgents(body);
    if (state.tab === 'tasks') renderTasks(body);
    if (state.tab === 'providers') renderProviders(body);
    if (state.tab === 'usage') renderUsage(body);
    if (state.tab === 'policies') renderPolicies(body);
    if (state.tab === 'knowledge') renderKnowledge(body);
  }

  function renderAgents(body) {
    const agents = state.data.agents;
    body.innerHTML = `<div class="card-body" style="display:grid;gap:12px">
      ${agents.map((a) => `
        <div style="border:1px solid var(--border);border-radius:13px;padding:15px">
          <div style="display:flex;gap:11px;align-items:flex-start;flex-wrap:wrap">
            <span class="stat-icon" style="position:static;width:36px;height:36px;flex:0 0 36px">${icon('robot', 18)}</span>
            <div style="flex:1;min-width:180px">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <strong style="font-size:14px">${esc(a.name)}</strong>
                <span class="badge badge-neutral">${esc(a.department || '')}</span>
                <span class="badge badge-brand">Level ${a.level}</span>
                ${statusBadge(a.status)}
              </div>
              <div class="cell-sub" style="margin-top:4px">${esc(a.role || '')} · ${esc(a.description || '')}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
                ${(a.tools || []).map((t) => `<span class="badge badge-neutral mono" style="font-size:10px">${esc(t)}</span>`).join('')}
              </div>
            </div>
            <div style="text-align:right;font-size:11.5px;color:var(--muted)">
              <div>${a.task_count} nhiệm vụ</div>
              <div>${fmtNumber(Math.round(a.total_cost / 1000))}K chi phí</div>
              <div>${a.last_run_at ? timeAgo(a.last_run_at) : 'chưa chạy'}</div>
            </div>
          </div>
          <div style="display:flex;gap:7px;margin-top:11px">
            <button class="btn btn-sm" data-agent-edit="${a.id}">${icon('edit', 14)} Sửa prompt</button>
            <button class="btn btn-sm btn-ghost" data-agent-toggle="${a.id}" data-status="${a.status}">${a.status === 'active' ? 'Tạm dừng' : 'Kích hoạt'}</button>
          </div>
        </div>`).join('')}
    </div>`;

    body.querySelectorAll('[data-agent-edit]').forEach((btn) => btn.addEventListener('click', () => {
      const agent = state.data.agents.find((a) => a.id === Number(btn.dataset.agentEdit));
      openModal({
        title: `Cấu hình ${agent.name}`, wide: true,
        body: `<div class="form-grid">
          <div class="form-group"><label class="form-label">Tên</label><input class="input" id="ag-name" value="${esc(agent.name)}" /></div>
          <div class="form-group"><label class="form-label">Cấp tự động hoá</label><select class="select" id="ag-level">
            ${[0, 1, 2, 3, 4].map((l) => `<option value="${l}" ${agent.level === l ? 'selected' : ''}>Level ${l}</option>`).join('')}</select></div>
          <div class="form-group full"><label class="form-label">System prompt</label>
            <textarea class="textarea" id="ag-prompt" style="min-height:190px">${esc(agent.prompt || '')}</textarea></div>
          <div class="form-group full"><label class="form-label">Tool cho phép (phân cách bằng dấu phẩy)</label>
            <input class="input" id="ag-tools" value="${esc((agent.tools || []).join(','))}" /></div>
        </div>
        <div class="note-box warn" style="margin-top:14px">Prompt chỉ nên mô tả nhiệm vụ chuyên môn. Không cấp quyền vượt quá quyền của người giao việc.</div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="ag-save">Lưu</button>`,
        onMount(el, close) {
          el.querySelector('#ag-save').addEventListener('click', async () => {
            try {
              await api.patch(`/ai/agents/${agent.id}`, {
                name: el.querySelector('#ag-name').value.trim(),
                level: Number(el.querySelector('#ag-level').value),
                prompt: el.querySelector('#ag-prompt').value.trim(),
                tools: el.querySelector('#ag-tools').value.split(',').map((s) => s.trim()).filter(Boolean),
              });
              toastSuccess('Đã lưu cấu hình agent.');
              close(); await load();
            } catch (err) { toastError(err.message); }
          });
        },
      });
    }));
    body.querySelectorAll('[data-agent-toggle]').forEach((btn) => btn.addEventListener('click', async () => {
      try {
        await api.patch(`/ai/agents/${btn.dataset.agentToggle}`, { status: btn.dataset.status === 'active' ? 'paused' : 'active' });
        await load();
      } catch (err) { toastError(err.message); }
    }));
  }

  function renderTasks(body) {
    const tasks = state.data.tasks;
    const events = state.data.tasks.map((t) => t).slice(0, 0);
    body.innerHTML = `
      <div class="card-body">
        <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">
          <button class="btn btn-sm btn-primary" id="new-task">${icon('plus', 14)} Tạo nhiệm vụ</button>
          <button class="btn btn-sm" id="refresh-tasks">${icon('refresh', 14)} Làm mới</button>
        </div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Mã</th><th>Nhiệm vụ</th><th>Agent</th><th>Ưu tiên</th><th>Hạn</th><th class="num">Chi phí</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>${tasks.length ? tasks.map((t) => `<tr>
            <td class="mono">${esc(t.code)}</td>
            <td><div class="cell-main">${esc(t.title)}</div><div class="cell-sub truncate" style="max-width:320px">${esc(t.description || '')}</div></td>
            <td>${esc(t.agent_name || t.assignee_name || '—')}</td>
            <td>${statusBadge(t.priority)}</td>
            <td class="cell-sub">${esc(fmtDate(t.due_at, 'date'))}</td>
            <td class="num">${fmtNumber(t.cost)}đ</td>
            <td>${statusBadge(t.status)}</td>
            <td class="actions">
              <button class="btn btn-sm" data-task-run="${t.id}" ${t.status === 'done' ? 'disabled' : ''}>${icon('play', 13)} Chạy</button>
            </td>
          </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;padding:24px" class="text-muted">Chưa có nhiệm vụ nào.</td></tr>'}</tbody>
        </table></div>
        <div class="note-box" style="margin-top:16px">Agent chạy ở chế độ mô phỏng: kết quả được lưu thành bản nháp và chuyển sang “Chờ duyệt”. Không có tin nhắn nào được gửi ra ngoài.</div>
      </div>`;

    document.getElementById('new-task').addEventListener('click', openTaskForm);
    document.getElementById('refresh-tasks').addEventListener('click', load);
    body.querySelectorAll('[data-task-run]').forEach((btn) => btn.addEventListener('click', async (e) => {
      setBusy(e.currentTarget, true, 'Đang chạy...');
      try {
        const res = await api.post(`/ai/tasks/${btn.dataset.taskRun}/run`);
        openModal({
          title: 'Kết quả Agent',
          wide: true,
          body: `<div style="display:flex;gap:8px;margin-bottom:12px">
            ${statusBadge('review')}<span class="badge badge-neutral">Chi phí: ${fmtNumber(res.cost)}đ</span>
            <span class="badge badge-info">Độ tin cậy: ${(res.confidence * 100).toFixed(0)}%</span></div>
            <div style="white-space:pre-wrap;font-size:13.5px;line-height:1.7;background:var(--surface-2);padding:16px;border-radius:12px;border:1px solid var(--border)">${esc(res.result)}</div>
            <div class="note-box warn" style="margin-top:14px">Kết quả chỉ là bản nháp. Cần người có thẩm quyền phê duyệt trước khi sử dụng.</div>`,
          footer: `<button class="btn btn-primary" data-close>Đã hiểu</button>`,
        });
        await load();
      } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
    }));
  }

  function openTaskForm() {
    openModal({
      title: 'Tạo nhiệm vụ cho Agent', wide: true,
      body: `<div class="form-grid">
        <div class="form-group full"><label class="form-label">Tên nhiệm vụ <span class="req">*</span></label><input class="input" id="tk-title" /></div>
        <div class="form-group"><label class="form-label">Agent phụ trách</label><select class="select" id="tk-agent">
          ${state.data.agents.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Ưu tiên</label><select class="select" id="tk-priority">
          <option value="low">Thấp</option><option value="normal" selected>Bình thường</option><option value="high">Cao</option></select></div>
        <div class="form-group"><label class="form-label">Hạn hoàn thành</label><input class="input" id="tk-due" type="date" /></div>
        <div class="form-group"><label class="form-label">Ngân sách (đ)</label><input class="input" id="tk-budget" type="number" value="100000" /></div>
        <div class="form-group full"><label class="form-label">Mô tả</label><textarea class="textarea" id="tk-desc"></textarea></div>
        <div class="form-group full"><label class="form-label">Tiêu chí nghiệm thu</label><textarea class="textarea" id="tk-criteria"></textarea></div>
      </div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="tk-save">Tạo nhiệm vụ</button>`,
      onMount(el, close) {
        el.querySelector('#tk-save').addEventListener('click', async () => {
          try {
            await api.post('/ai/tasks', {
              title: el.querySelector('#tk-title').value.trim(),
              agent_id: Number(el.querySelector('#tk-agent').value),
              assignee_type: 'agent',
              priority: el.querySelector('#tk-priority').value,
              due_at: el.querySelector('#tk-due').value || null,
              budget: Number(el.querySelector('#tk-budget').value) || 0,
              description: el.querySelector('#tk-desc').value.trim(),
              acceptance_criteria: el.querySelector('#tk-criteria').value.trim(),
            });
            toastSuccess('Đã tạo nhiệm vụ.');
            close(); await load();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  function renderProviders(body) {
    const providers = state.data.providers;
    body.innerHTML = `<div class="card-body" style="display:grid;gap:13px">
      <div class="note-box">Khóa API được mã hoá AES-256-GCM phía máy chủ. Giao diện chỉ hiển thị 4 ký tự cuối, không bao giờ trả khóa đầy đủ về trình duyệt.</div>
      ${providers.map((p) => `
        <div style="border:1px solid var(--border);border-radius:13px;padding:15px">
          <div style="display:flex;gap:11px;align-items:center;flex-wrap:wrap">
            <span class="stat-icon" style="position:static;width:34px;height:34px;flex:0 0 34px">${icon('cpu', 17)}</span>
            <div style="flex:1;min-width:160px">
              <div style="display:flex;gap:8px;align-items:center"><strong style="font-size:13.8px">${esc(p.name)}</strong>${statusBadge(p.status)}</div>
              <div class="cell-sub">${esc(p.adapter)}${p.base_url ? ` · ${esc(p.base_url)}` : ''}</div>
            </div>
            <div style="font-size:11.5px;color:var(--muted);text-align:right">
              <div>Khóa công ty: ${p.company_key ? `<span class="mono">${esc(p.company_key.last4)}</span>` : (p.env_key || 'chưa có')}</div>
              <div>Khóa cá nhân: ${p.personal_key ? `<span class="mono">${esc(p.personal_key.last4)}</span>` : 'chưa có'}</div>
            </div>
          </div>
          <div style="display:flex;gap:7px;margin-top:11px;flex-wrap:wrap">
            <button class="btn btn-sm" data-key="${p.id}" data-scope="company">${icon('key', 14)} Nhập khóa công ty</button>
            <button class="btn btn-sm btn-ghost" data-key="${p.id}" data-scope="personal">${icon('user', 14)} Khóa cá nhân</button>
            <button class="btn btn-sm btn-ghost" data-test="${p.id}">${icon('zap', 14)} Kiểm tra kết nối</button>
          </div>
        </div>`).join('')}
    </div>`;

    body.querySelectorAll('[data-key]').forEach((btn) => btn.addEventListener('click', () => {
      openModal({
        title: 'Nhập khóa API', narrow: true,
        body: `<div class="form-group"><label class="form-label">Khóa API (${btn.dataset.scope === 'personal' ? 'cá nhân' : 'công ty'})</label>
          <input class="input" id="key-input" type="password" placeholder="sk-..." autocomplete="off" /></div>
          <div class="note-box" style="margin-top:12px">Khóa được mã hoá ngay khi lưu. Không ghi vào log, không trả lại qua API.</div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="key-save">Lưu khóa</button>`,
        onMount(el, close) {
          el.querySelector('#key-save').addEventListener('click', async (e) => {
            const apiKey = el.querySelector('#key-input').value.trim();
            if (apiKey.length < 12) return toastError('Khóa API quá ngắn.');
            setBusy(e.currentTarget, true, 'Đang lưu...');
            try {
              await api.post(`/ai/providers/${btn.dataset.key}/secret`, { api_key: apiKey, scope: btn.dataset.scope });
              toastSuccess('Đã lưu khóa an toàn.');
              close(); await load();
            } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
          });
        },
      });
    }));
    body.querySelectorAll('[data-test]').forEach((btn) => btn.addEventListener('click', async (e) => {
      setBusy(e.currentTarget, true, 'Đang kiểm tra...');
      try {
        const res = await api.post(`/ai/providers/${btn.dataset.test}/test`);
        if (res.ok) toastSuccess(res.message || 'Kết nối thành công.');
        else toastError(res.error || 'Kết nối thất bại.');
      } catch (err) { toastError(err.message); }
      setBusy(e.currentTarget, false);
    }));
  }

  function renderUsage(body) {
    const d = state.data;
    const max = Math.max(1, ...d.usage_by_day.map((u) => u.cost));
    body.innerHTML = `<div class="card-body">
      <div class="bar-chart" style="height:180px">
        ${d.usage_by_day.map((u) => `<div class="bar" style="height:${Math.max(3, (u.cost / max) * 100)}%" title="${u.day}: ${fmtNumber(u.cost)}đ · ${u.calls} lượt">
          <span>${u.day.slice(8)}/${u.day.slice(5, 7)}</span></div>`).join('') || '<div class="text-muted">Chưa có dữ liệu.</div>'}
      </div>
      <div class="grid grid-2" style="margin-top:26px">
        <div>
          <div class="section-title">Theo chế độ</div>
          ${d.usage_by_mode.map((m) => `<div class="kv"><span class="k">${esc(MODE_INFO[m.mode]?.label || m.mode)}</span><span class="v">${m.calls} lượt · ${fmtNumber(m.cost)}đ</span></div>`).join('') || '<div class="text-muted text-sm">Chưa có.</div>'}
        </div>
        <div>
          <div class="section-title">Ngân sách</div>
          <div class="kv"><span class="k">Hôm nay</span><span class="v">${fmtNumber(d.spend.today)}đ / ${fmtNumber(d.budget.daily)}đ</span></div>
          <div class="progress" style="margin:7px 0 14px"><span style="width:${d.budget.daily_used_pct}%"></span></div>
          <div class="kv"><span class="k">Tháng này</span><span class="v">${fmtNumber(d.spend.month)}đ / ${fmtNumber(d.budget.monthly)}đ</span></div>
          <div class="progress"><span style="width:${Math.min(100, Math.round((d.spend.month / Math.max(1, d.budget.monthly)) * 100))}%"></span></div>
        </div>
      </div>
    </div>`;
  }

  function renderPolicies(body) {
    body.innerHTML = `<div class="card-body">
      <div class="note-box warn" style="margin-bottom:14px">Các hành động sau luôn cần người thật phê duyệt, kể cả khi AI ở chế độ tự động.</div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Chính sách</th><th>Hành động</th><th>Cần duyệt</th><th class="num">Giới hạn/ngày</th><th>Bật</th></tr></thead>
        <tbody>${state.data.policies.map((p) => `<tr>
          <td class="cell-main">${esc(p.name)}</td><td class="mono cell-sub">${esc(p.action)}</td>
          <td>${p.requires_approval ? '<span class="badge badge-warning">Bắt buộc</span>' : '<span class="badge badge-neutral">Không</span>'}</td>
          <td class="num">${p.daily_limit || '—'}</td>
          <td><label class="switch"><input type="checkbox" ${p.enabled ? 'checked' : ''} data-policy="${p.id}" /><span></span></label></td>
        </tr>`).join('')}</tbody></table></div>
    </div>`;
    body.querySelectorAll('[data-policy]').forEach((input) => input.addEventListener('change', async () => {
      try { await api.patch(`/ai/policies/${input.dataset.policy}`, { enabled: input.checked ? 1 : 0 }); toastSuccess('Đã cập nhật chính sách.'); } catch (err) { toastError(err.message); }
    }));
  }

  function renderKnowledge(body) {
    const list = state.data.knowledge;
    body.innerHTML = `<div class="card-body">
      <button class="btn btn-sm btn-primary" id="k-add" style="margin-bottom:14px">${icon('plus', 14)} Thêm tài liệu</button>
      ${list.length ? list.map((k) => `<div style="border:1px solid var(--border);border-radius:11px;padding:13px;margin-bottom:9px">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
          <strong style="font-size:13.3px">${esc(k.title)}</strong>
          <span class="badge badge-neutral">${esc(k.project_name || 'Toàn hệ thống')}</span>
          <button class="btn btn-sm btn-ghost" data-kdel="${k.id}" style="margin-left:auto">${icon('trash', 13)}</button>
        </div>
        <div style="font-size:12.5px;color:var(--text-2);white-space:pre-wrap;max-height:90px;overflow:hidden">${esc((k.content || '').slice(0, 260))}</div>
      </div>`).join('') : '<div class="text-muted" style="text-align:center;padding:22px">Chưa có tài liệu tri thức.</div>'}
    </div>`;
    body.querySelector('#k-add').addEventListener('click', () => {
      openModal({
        title: 'Thêm tài liệu tri thức', narrow: true,
        body: `<div class="form-group"><label class="form-label">Tiêu đề</label><input class="input" id="kb-title" /></div>
          <div class="form-group" style="margin-top:12px"><label class="form-label">Nội dung</label><textarea class="textarea" id="kb-body" style="min-height:170px"></textarea></div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="kb-save">Lưu</button>`,
        onMount(el, close) {
          el.querySelector('#kb-save').addEventListener('click', async () => {
            try {
              await api.post('/ai/knowledge', { title: el.querySelector('#kb-title').value.trim(), content: el.querySelector('#kb-body').value.trim() });
              toastSuccess('Đã thêm tài liệu.');
              close(); await load();
            } catch (err) { toastError(err.message); }
          });
        },
      });
    });
    body.querySelectorAll('[data-kdel]').forEach((btn) => btn.addEventListener('click', async () => {
      try { await api.del(`/ai/knowledge/${btn.dataset.kdel}`); await load(); } catch (err) { toastError(err.message); }
    }));
  }

  function openSettings() {
    const s = state.data.settings;
    openModal({
      title: 'Cấu hình AI', wide: true,
      body: `<div class="form-grid">
        <div class="form-group"><label class="form-label">Nhà cung cấp</label><select class="select" id="as-provider">
          ${state.data.providers.map((p) => `<option value="${p.id}" ${s.provider_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Mô hình</label><input class="input" id="as-model" value="${esc(s.model || '')}" placeholder="VD: gpt-4o-mini" /></div>
        <div class="form-group"><label class="form-label">Ngưỡng tin cậy (0–1)</label><input class="input" id="as-threshold" type="number" step="0.05" min="0" max="1" value="${s.confidence_threshold}" /></div>
        <div class="form-group"><label class="form-label">Giờ hoạt động</label><input class="input" id="as-hours" value="${esc(s.business_hours)}" /></div>
        <div class="form-group"><label class="form-label">Ngân sách ngày (đ)</label><input class="input" id="as-daily" type="number" value="${s.daily_budget}" /></div>
        <div class="form-group"><label class="form-label">Ngân sách tháng (đ)</label><input class="input" id="as-monthly" type="number" value="${s.monthly_budget}" /></div>
        <div class="form-group"><label class="form-label">Độ dài tối đa (từ)</label><input class="input" id="as-length" type="number" value="${s.max_length}" /></div>
        <div class="form-group"><label class="form-label">Giọng điệu</label><input class="input" id="as-tone" value="${esc(s.tone)}" /></div>
        <div class="form-group full"><label class="form-label">Chủ đề phải chuyển nhân viên (phân cách bằng dấu phẩy)</label>
          <input class="input" id="as-topics" value="${esc((s.transfer_topics || []).join(', '))}" /></div>
      </div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="as-save">Lưu cấu hình</button>`,
      onMount(el, close) {
        el.querySelector('#as-save').addEventListener('click', async (e) => {
          setBusy(e.currentTarget, true, 'Đang lưu...');
          try {
            await api.patch('/ai/settings', {
              provider_id: Number(el.querySelector('#as-provider').value),
              model: el.querySelector('#as-model').value.trim(),
              confidence_threshold: Number(el.querySelector('#as-threshold').value),
              business_hours: el.querySelector('#as-hours').value.trim(),
              daily_budget: Number(el.querySelector('#as-daily').value),
              monthly_budget: Number(el.querySelector('#as-monthly').value),
              max_length: Number(el.querySelector('#as-length').value),
              tone: el.querySelector('#as-tone').value.trim(),
              transfer_topics: el.querySelector('#as-topics').value.split(',').map((t) => t.trim()).filter(Boolean),
            });
            toastSuccess('Đã lưu cấu hình AI.');
            close(); await load();
          } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
        });
      },
    });
  }

  await load();
}
