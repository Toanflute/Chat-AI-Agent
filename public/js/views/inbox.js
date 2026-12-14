import { api } from '../api.js';
import { icon, channelIcon, channelLabel } from '../icons.js';
import {
  $, $$, esc, fmtDate, timeAgo, initials, colorFor, statusBadge, toast, toastError, toastSuccess,
  openModal, setBusy, emptyState, skeletonList, debounce, copyText,
} from '../ui.js';

const STATUS_FILTERS = [
  { code: '', label: 'Tất cả' },
  { code: 'new', label: 'Mới' },
  { code: 'consulting', label: 'Tư vấn' },
  { code: 'waiting', label: 'Chờ PH' },
  { code: 'scheduled', label: 'Đã hẹn' },
  { code: 'hired', label: 'Nhận việc' },
  { code: 'closed', label: 'Đóng' },
];

function priorityDot(priority) {
  const colors = { high: '#f43f5e', normal: '#f59e0b', low: '#94a3b8' };
  return `<span style="width:6px;height:6px;border-radius:99px;background:${colors[priority] || '#94a3b8'};display:inline-block" title="Ưu tiên ${esc(priority)}"></span>`;
}

export default async function inboxView(container, ctx) {
  container.classList.add('flush');

  const state = {
    filters: { status: '', search: '', channel: '', assignee: '', unread: '' },
    conversations: [],
    meta: null,
    activeId: ctx.params.id ? Number(ctx.params.id) : null,
    detail: null,
    aiDraft: null,
    loading: false,
    page: 1,
  };

  container.innerHTML = `
    <div class="inbox-layout" id="inbox-layout">
      <section class="conv-col">
        <div class="conv-toolbar">
          <div style="display:flex;gap:8px">
            <div style="position:relative;flex:1">
              <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon('search', 15)}</span>
              <input class="input" id="conv-search" placeholder="Tìm tên, số điện thoại, mã..." style="height:36px;padding-left:33px;font-size:13px" />
            </div>
            <button class="icon-btn" id="btn-new-conv" title="Tạo hội thoại" style="height:36px;width:36px">${icon('plus', 16)}</button>
          </div>
          <div class="conv-tabs" id="conv-tabs">
            ${STATUS_FILTERS.map((f) => `<button class="chip ${f.code === '' ? 'active' : ''}" data-status="${f.code}">${esc(f.label)}${f.code === '' ? '<span class="n" id="count-all"></span>' : ''}</button>`).join('')}
          </div>
          <div style="display:flex;gap:6px">
            <select class="select" id="filter-channel" style="height:32px;font-size:12px;padding-left:9px">
              <option value="">Mọi kênh</option>
            </select>
            <select class="select" id="filter-assignee" style="height:32px;font-size:12px;padding-left:9px">
              <option value="">Mọi nhân viên</option>
              <option value="me">Của tôi</option>
              <option value="unassigned">Chưa phân công</option>
            </select>
          </div>
        </div>
        <div class="conv-list" id="conv-list">${skeletonList(7)}</div>
      </section>

      <section class="chat-col" id="chat-col">
        <div class="chat-empty">
          <div class="ico">${icon('inbox', 27)}</div>
          <h3>Chọn một hội thoại</h3>
          <p>Tin nhắn từ Facebook, Zalo, Telegram và TikTok sẽ xuất hiện ở đây.</p>
        </div>
      </section>
    </div>`;

  const layout = $('#inbox-layout');

  /* -------------------------------- Load --------------------------------- */
  async function loadMeta() {
    try {
      state.meta = await api.get('/conversations/filters');
      const channelSelect = $('#filter-channel');
      state.meta.channels.forEach((ch) => {
        const opt = document.createElement('option');
        opt.value = ch.code;
        opt.textContent = ch.name;
        channelSelect.appendChild(opt);
      });
    } catch (err) { toastError(err.message); }
  }

  async function loadList({ silent = false } = {}) {
    if (!silent) $('#conv-list').innerHTML = skeletonList(6);
    const qs = new URLSearchParams();
    Object.entries(state.filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
    qs.set('limit', '50');
    try {
      const data = await api.get(`/conversations?${qs.toString()}`);
      state.conversations = data.conversations;
      renderList(data);
      const badge = document.querySelector('[data-unread-badge]');
      if (badge) {
        const unread = data.counts?.unread || 0;
        badge.textContent = unread > 99 ? '99+' : unread;
        badge.style.display = unread ? '' : 'none';
      }
      const unreadCountEl = document.getElementById('count-all');
      if (unreadCountEl) unreadCountEl.textContent = data.total ? ` (${data.total})` : '';
    } catch (err) {
      $('#conv-list').innerHTML = `<div style="padding:20px"><div class="note-box danger">${esc(err.message)}</div></div>`;
    }
  }

  /* ------------------------------- Render list ---------------------------- */
  function renderList(data) {
    const list = $('#conv-list');
    if (!data.conversations.length) {
      list.innerHTML = emptyState('Không có hội thoại', 'Thử đổi bộ lọc hoặc từ khoá tìm kiếm.', 'inbox',
        `<button class="btn btn-sm btn-primary" id="empty-new">${icon('plus', 15)} Tạo hội thoại</button>`);
      $('#empty-new')?.addEventListener('click', openNewConversation);
      return;
    }
    list.innerHTML = data.conversations.map((c) => `
      <div class="conv-item ${state.activeId === c.id ? 'active' : ''}" data-id="${c.id}">
        <span class="avatar" style="background:${c.channel_code ? channelIcon(c.channel_code) : colorFor(c.contact_name)}">${esc(initials(c.contact_name))}</span>
        <div style="min-width:0">
          <div class="top">
            <span class="name">${esc(c.contact_name)}</span>
            ${priorityDot(c.priority)}
            <span class="time">${esc(timeAgo(c.last_message_at || c.created_at))}</span>
          </div>
          <div class="preview">${esc(c.last_message_preview || 'Chưa có tin nhắn')}</div>
          <div style="display:flex;gap:5px;margin-top:5px;align-items:center;flex-wrap:nowrap;overflow:hidden">
            <span class="ch" style="color:${channelIcon(c.channel_code)};white-space:nowrap">${esc({ facebook: 'FB', zalo: 'Zalo', telegram: 'TG', tiktok: 'TT' }[c.channel_code] || channelLabel(c.channel_code))}</span>
            ${c.assignee_name ? `<span style="font-size:10.5px;color:var(--muted)">${esc(c.assignee_name.split(' ').slice(-1)[0])}</span>` : '<span style="font-size:10.5px;color:var(--amber)">Chưa phân công</span>'}
            ${c.tags?.slice(0, 1).map((t) => `<span class="badge" style="font-size:9.5px;padding:1px 6px;background:${esc(t.color)}1a;color:${esc(t.color)}">${esc(t.name)}</span>`).join('') || ''}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;min-width:0">
          ${c.unread_count ? `<span class="unread">${c.unread_count}</span>` : ''}
          <span class="badge ${(statusBadge(c.status).match(/badge-[a-z]+/) || ['badge-neutral'])[0]}" style="font-size:9.5px;padding:2px 6px;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc({ new: 'Mới', consulting: 'Tư vấn', waiting: 'Chờ', scheduled: 'Hẹn', hired: 'Nhận', closed: 'Đóng', spam: 'Spam' }[c.status] || c.status)}</span>
        </div>
      </div>`).join('');

    list.querySelectorAll('.conv-item').forEach((item) => {
      item.addEventListener('click', () => openConversation(Number(item.dataset.id)));
    });
  }

  /* ----------------------------- Render chat ----------------------------- */
  async function openConversation(id) {
    state.activeId = id;
    state.aiDraft = null;
    layout.classList.add('chat-open');
    $('#chat-col').innerHTML = `<div class="chat-empty"><div class="spin" style="color:var(--brand-500);width:22px;height:22px"></div></div>`;
    $$('.conv-item').forEach((el) => el.classList.toggle('active', Number(el.dataset.id) === id));

    try {
      const data = await api.get(`/conversations/${id}`);
      state.detail = data;
      renderChat();
      history.replaceState(null, '', `#/inbox/${id}`);
      const item = state.conversations.find((c) => c.id === id);
      if (item) item.unread_count = 0;
      renderList({ conversations: state.conversations, total: state.conversations.length });
    } catch (err) {
      $('#chat-col').innerHTML = `<div style="padding:28px"><div class="note-box danger">${esc(err.message)}</div>
        <button class="btn" style="margin-top:14px" onclick="location.hash='#/inbox'">${icon('left', 15)} Quay lại</button></div>`;
    }
  }

  function renderChat() {
    const { conversation: c, contact, messages, tags, notes, assignments, permissions, ai, candidates } = state.detail;
    const chat = $('#chat-col');
    chat.innerHTML = `
      <div class="chat-head">
        <button class="icon-btn mobile-topbar-btn" id="chat-back" style="width:34px;height:34px">${icon('left', 17)}</button>
        <span class="avatar" style="background:${c.channel_code ? channelIcon(c.channel_code) : colorFor(c.contact_name)}">${esc(initials(c.contact_name))}</span>
        <div class="info" style="min-width:0">
          <div class="title">${esc(c.contact_name)} ${statusBadge(c.status)}</div>
          <div class="sub">${esc(channelLabel(c.channel_code))} · ${esc(c.project_name || 'Chưa gắn dự án')} · ${esc(c.assignee_name || 'Chưa phân công')}</div>
        </div>
        <div class="actions">
          ${contact?.phone ? `<a class="icon-btn" href="tel:${esc(contact.phone.replace(/\s/g, ''))}" title="Gọi">${icon('phone', 17)}</a>` : ''}
          <button class="icon-btn" id="chat-info" title="Thông tin">${icon('info', 17)}</button>
          <button class="icon-btn" id="chat-more" title="Tác vụ">${icon('more', 17)}</button>
        </div>
      </div>

      <div class="chat-body" id="chat-body">
        ${renderMessages(messages)}
      </div>

      <div class="chat-composer">
        <div class="composer-tools">
          <button class="tool-btn" id="ai-suggest" ${ai.kill_switch || ai.mode === 'off' ? 'disabled style="opacity:.55"' : ''}>${icon('sparkles', 14)} AI đề xuất</button>
          <button class="tool-btn" id="quick-tag">${icon('tag', 14)} Nhãn</button>
          <button class="tool-btn" id="quick-note">${icon('note', 14)} Ghi chú</button>
          <button class="tool-btn" id="quick-assign" ${permissions.can_assign ? '' : 'disabled style="opacity:.55"'}>${icon('users', 14)} Phân công</button>
          ${ai.kill_switch ? '<span class="badge badge-danger" style="margin-left:auto">AI đang dừng khẩn cấp</span>' : `<span class="badge badge-neutral" style="margin-left:auto">AI: ${esc({ off: 'Tắt', suggest: 'Đề xuất', auto: 'Tự động', classify: 'Phân loại' }[ai.mode] || ai.mode)}</span>`}
        </div>
        ${state.aiDraft ? `
          <div class="ai-draft" id="ai-draft">
            <div class="head">${icon('sparkles', 13)} AI đề xuất · độ tin cậy ${(state.aiDraft.confidence * 100).toFixed(0)}%
              ${state.aiDraft.needsHumanReview ? '<span class="badge badge-warning" style="margin-left:6px">Cần kiểm tra</span>' : ''}</div>
            <div class="body">${esc(state.aiDraft.suggestion || '')}</div>
            <div class="foot">
              <button class="btn btn-sm btn-primary" id="ai-use">${icon('check', 14)} Dùng câu này</button>
              <button class="btn btn-sm" id="ai-regen">${icon('refresh', 14)} Tạo lại</button>
              <button class="btn btn-sm btn-ghost" id="ai-dismiss">Bỏ qua</button>
            </div>
          </div>` : ''}
        <div class="composer-row">
          <textarea class="composer-input" id="composer" rows="1" placeholder="Nhập tin nhắn..." ${permissions.can_reply ? '' : 'disabled'}></textarea>
          <button class="send-btn" id="send-btn" ${permissions.can_reply ? '' : 'disabled'} title="Gửi">${icon('send', 19)}</button>
        </div>
      </div>`;

    const body = $('#chat-body');
    body.scrollTop = body.scrollHeight;
    bindChat();
  }

  function renderMessages(messages) {
    if (!messages.length) {
      return `<div class="chat-empty" style="flex:1"><div class="ico">${icon('inbox', 27)}</div><h3>Chưa có tin nhắn</h3><p>Gửi tin nhắn đầu tiên để bắt đầu tư vấn.</p></div>`;
    }
    let lastDay = '';
    return messages.map((m) => {
      const day = fmtDate(m.sent_at, 'date');
      const sep = day !== lastDay ? `<div class="day-sep">${esc(day)}</div>` : '';
      lastDay = day;
      const out = m.direction === 'outbound';
      const attach = (() => {
        try { return JSON.parse(m.attachments || '[]'); } catch { return []; }
      })();
      return `${sep}
        <div class="msg ${out ? 'out' : 'in'}">
          ${!out ? `<span class="avatar sm" style="background:${colorFor(m.sender_name || 'KH')}">${esc(initials(m.sender_name || 'KH'))}</span>` : ''}
          <div>
            <div class="bubble">${esc(m.content || '')}
              ${attach.map((a) => `<div style="margin-top:6px;font-size:12px;opacity:.85">${icon('paperclip', 12)} ${esc(a.name || 'Tệp đính kèm')}</div>`).join('')}
            </div>
            <div class="meta">
              ${esc(fmtDate(m.sent_at, 'time'))}
              ${out ? (m.status === 'failed' ? '<span class="badge badge-danger" style="font-size:9px;padding:1px 5px">Lỗi gửi</span>' : icon('checkCheck', 12)) : ''}
              ${m.ai_generated ? '<span class="ai-tag">AI</span>' : ''}
              ${out ? `<span>· ${esc(m.sender_name || 'Bạn')}</span>` : ''}
            </div>
          </div>
        </div>`;
    }).join('');
  }

  /* ------------------------------- Bind chat ----------------------------- */
  function bindChat() {
    const c = state.detail.conversation;
    const permissions = state.detail.permissions;

    $('#chat-back')?.addEventListener('click', () => {
      layout.classList.remove('chat-open');
      history.replaceState(null, '', '#/inbox');
    });

    const textarea = $('#composer');
    const autoGrow = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(150, textarea.scrollHeight)}px`;
    };
    textarea?.addEventListener('input', autoGrow);
    textarea?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });
    $('#send-btn')?.addEventListener('click', sendMessage);

    $('#ai-suggest')?.addEventListener('click', generateSuggestion);
    $('#ai-use')?.addEventListener('click', () => {
      textarea.value = state.aiDraft.suggestion || '';
      state.aiDraft = null;
      $('#ai-draft')?.remove();
      autoGrow();
      textarea.focus();
    });
    $('#ai-regen')?.addEventListener('click', generateSuggestion);
    $('#ai-dismiss')?.addEventListener('click', () => { state.aiDraft = null; $('#ai-draft')?.remove(); });

    $('#quick-tag')?.addEventListener('click', openTagDialog);
    $('#quick-note')?.addEventListener('click', openNoteDialog);
    $('#quick-assign')?.addEventListener('click', openAssignDialog);
    $('#chat-info')?.addEventListener('click', openInfoPanel);
    $('#chat-more')?.addEventListener('click', openMoreMenu);
  }

  async function sendMessage() {
    const textarea = $('#composer');
    const content = textarea?.value.trim();
    if (!content) return;
    const button = $('#send-btn');
    setBusy(button, true, '');
    try {
      await api.post(`/conversations/${state.activeId}/messages`, {
        content,
        idempotency_key: `${state.activeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      textarea.value = '';
      textarea.style.height = 'auto';
      await refreshConversation();
      setBusy(button, false);
    } catch (err) {
      setBusy(button, false);
      toastError(err.message, 'Không gửi được');
    }
  }

  async function refreshConversation() {
    if (!state.activeId) return;
    try {
      const data = await api.get(`/conversations/${state.activeId}`);
      state.detail = data;
      const body = $('#chat-body');
      const atBottom = body ? body.scrollHeight - body.scrollTop - body.clientHeight < 120 : true;
      if (body) {
        body.innerHTML = renderMessages(data.messages);
        if (atBottom) body.scrollTop = body.scrollHeight;
      }
      loadList({ silent: true });
    } catch (err) { toastError(err.message); }
  }

  async function generateSuggestion() {
    const button = $('#ai-suggest');
    setBusy(button, true, 'Đang soạn...');
    try {
      const data = await api.post(`/conversations/${state.activeId}/ai/suggest`);
      state.aiDraft = data;
      renderChat();
      toastSuccess(`AI đã soạn xong (${data.latency_ms}ms · ${data.cost}đ). Bạn kiểm tra trước khi gửi.`, 'Đề xuất sẵn sàng');
    } catch (err) {
      toastError(err.message, 'AI chưa phản hồi');
      setBusy(button, false);
    }
  }

  /* ------------------------------- Dialogs ------------------------------- */
  function openTagDialog() {
    const tags = state.meta?.tags || [];
    const current = new Set((state.detail.tags || []).map((t) => t.id));
    openModal({
      title: 'Nhãn hội thoại',
      narrow: true,
      body: `
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px">
          ${tags.map((t) => `<button class="chip ${current.has(t.id) ? 'active' : ''}" data-tag="${t.id}" style="${current.has(t.id) ? '' : `border-color:${esc(t.color)}55`};${current.has(t.id) ? `background:${esc(t.color)};border-color:${esc(t.color)}` : ''}">${esc(t.name)}</button>`).join('')}
        </div>
        <div class="form-group"><label class="form-label">Tạo nhãn mới</label>
          <div style="display:flex;gap:8px"><input class="input" id="new-tag" placeholder="VD: Khách VIP" /><button class="btn btn-primary" id="add-tag">Thêm</button></div>
        </div>`,
      onMount(el, close) {
        el.querySelectorAll('[data-tag]').forEach((btn) => btn.addEventListener('click', async () => {
          const tagId = Number(btn.dataset.tag);
          const action = current.has(tagId) ? 'remove' : 'add';
          try {
            await api.post(`/conversations/${state.activeId}/tags`, { tag_id: tagId, action });
            if (action === 'add') current.add(tagId); else current.delete(tagId);
            btn.classList.toggle('active', action === 'add');
            await refreshConversation();
          } catch (err) { toastError(err.message); }
        }));
        el.querySelector('#add-tag').addEventListener('click', async () => {
          const name = el.querySelector('#new-tag').value.trim();
          if (!name) return;
          try {
            await api.post(`/conversations/${state.activeId}/tags`, { name, action: 'add' });
            toastSuccess('Đã thêm nhãn.');
            close();
            await loadMeta();
            await refreshConversation();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  function openNoteDialog() {
    openModal({
      title: 'Ghi chú nội bộ',
      narrow: true,
      body: `<div class="form-group"><label class="form-label">Ghi chú (không gửi cho khách)</label>
        <textarea class="textarea" id="note-body" placeholder="VD: Ứng viên có 2 năm kinh nghiệm, ưu tiên phỏng vấn sáng thứ 3..."></textarea></div>
        <div class="note-box" style="margin-top:12px">Ghi chú chỉ nhân viên nội bộ thấy, không hiển thị ở kênh chat.</div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="save-note">Lưu ghi chú</button>`,
      onMount(el, close) {
        el.querySelector('#save-note').addEventListener('click', async () => {
          const body = el.querySelector('#note-body').value.trim();
          if (!body) return;
          try {
            await api.post(`/conversations/${state.activeId}/notes`, { body });
            toastSuccess('Đã lưu ghi chú nội bộ.');
            close();
            await refreshConversation();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  function openAssignDialog() {
    const employees = state.meta?.assignees || [];
    openModal({
      title: 'Phân công hội thoại',
      narrow: true,
      body: `<div class="form-group"><label class="form-label">Giao cho nhân viên</label>
        <select class="select" id="assign-select">
          <option value="">— Bỏ phân công —</option>
          ${employees.map((e) => `<option value="${e.id}" ${state.detail.conversation.assigned_employee_id === e.id ? 'selected' : ''}>${esc(e.full_name)}</option>`).join('')}
        </select></div>
        <div class="form-group" style="margin-top:12px"><label class="form-label">Ghi chú (tuỳ chọn)</label>
        <input class="input" id="assign-note" placeholder="VD: Anh này ở Bắc Ninh, ưu tiên dự án DA001" /></div>
        <div class="note-box" style="margin-top:12px">Lịch sử phân công được ghi lại đầy đủ để kiểm tra sau này.</div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="save-assign">Xác nhận</button>`,
      onMount(el, close) {
        el.querySelector('#save-assign').addEventListener('click', async () => {
          try {
            await api.patch(`/conversations/${state.activeId}`, {
              assigned_employee_id: Number(el.querySelector('#assign-select').value) || null,
              assign_note: el.querySelector('#assign-note').value.trim() || null,
            });
            toastSuccess('Đã phân công hội thoại.');
            close();
            await refreshConversation();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  function openInfoPanel() {
    const { conversation: c, contact, notes, assignments, tags, candidates } = state.detail;
    openModal({
      title: 'Thông tin hội thoại',
      wide: true,
      body: `
        <div class="grid grid-2">
          <div>
            <div class="section-title" style="margin-top:0">Liên hệ</div>
            <div class="kv"><span class="k">Họ tên</span><span class="v">${esc(c.contact_name)}</span></div>
            <div class="kv"><span class="k">Điện thoại</span><span class="v">${esc(contact?.phone || '—')}</span></div>
            <div class="kv"><span class="k">Email</span><span class="v">${esc(contact?.email || '—')}</span></div>
            <div class="kv"><span class="k">Kênh</span><span class="v">${esc(channelLabel(c.channel_code))}</span></div>
            <div class="kv"><span class="k">Mã hội thoại</span><span class="v mono">${esc(c.code)}</span></div>
            <div class="kv"><span class="k">Ngày tạo</span><span class="v">${esc(fmtDate(c.created_at, 'full'))}</span></div>
            ${candidates?.length ? `<div class="note-box success" style="margin-top:12px">Đã có hồ sơ ứng viên: <strong>${esc(candidates[0].code)} – ${esc(candidates[0].full_name)}</strong></div>` : ''}

            <div class="section-title" style="margin-top:20px">Trạng thái</div>
            <select class="select" id="info-status">
              ${Object.entries({ new: 'Mới', consulting: 'Đang tư vấn', waiting: 'Chờ phản hồi', scheduled: 'Đã hẹn', hired: 'Đã nhận việc', closed: 'Đóng', spam: 'Spam / Không phù hợp' })
                .map(([code, label]) => `<option value="${code}" ${c.status === code ? 'selected' : ''}>${label}</option>`).join('')}
            </select>
            <div class="form-group" style="margin-top:12px">
              <label class="form-label">Mức ưu tiên</label>
              <select class="select" id="info-priority">
                <option value="low" ${c.priority === 'low' ? 'selected' : ''}>Thấp</option>
                <option value="normal" ${c.priority === 'normal' ? 'selected' : ''}>Bình thường</option>
                <option value="high" ${c.priority === 'high' ? 'selected' : ''}>Cao</option>
              </select>
            </div>
            <div class="form-group" style="margin-top:12px">
              <label class="form-label">Dự án</label>
              <select class="select" id="info-project">
                <option value="">— Không gắn —</option>
                ${(state.meta?.projects || []).map((p) => `<option value="${p.id}" ${c.project_id === p.id ? 'selected' : ''}>${esc(p.code)} – ${esc(p.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div>
            <div class="section-title" style="margin-top:0">Ghi chú nội bộ (${notes.length})</div>
            <div style="max-height:200px;overflow:auto;display:grid;gap:9px">
              ${notes.length ? notes.map((n) => `<div style="background:var(--surface-2);padding:9px 11px;border-radius:9px">
                <div style="font-size:12.5px">${esc(n.body)}</div>
                <div style="font-size:10.5px;color:var(--muted);margin-top:4px">${esc(n.author_name || '')} · ${esc(timeAgo(n.created_at))}</div>
              </div>`).join('') : '<div class="text-muted text-sm">Chưa có ghi chú.</div>'}
            </div>
            <div class="section-title" style="margin-top:20px">Lịch sử phân công</div>
            <div class="timeline">
              ${assignments.length ? assignments.map((a) => `<div class="timeline-item">
                <div class="t">${esc(fmtDate(a.created_at, 'full'))}</div>
                <div class="h">${esc(a.from_name || 'Chưa phân công')} → ${esc(a.to_name || 'Bỏ phân công')}</div>
                ${a.note ? `<div class="b">${esc(a.note)}</div>` : ''}
              </div>`).join('') : '<div class="text-muted text-sm">Chưa có lịch sử.</div>'}
            </div>
            <div class="section-title" style="margin-top:20px">Nhãn</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${tags.length ? tags.map((t) => `<span class="badge" style="background:${esc(t.color)}1f;color:${esc(t.color)}">${esc(t.name)}</span>`).join('') : '<span class="text-muted text-sm">Chưa gắn nhãn.</span>'}
            </div>
          </div>
        </div>`,
      footer: `<button class="btn" data-close>Đóng</button><button class="btn btn-primary" id="info-save">Lưu thay đổi</button>`,
      onMount(el, close) {
        el.querySelector('#info-save').addEventListener('click', async () => {
          try {
            await api.patch(`/conversations/${state.activeId}`, {
              status: el.querySelector('#info-status').value,
              priority: el.querySelector('#info-priority').value,
              project_id: Number(el.querySelector('#info-project').value) || null,
            });
            toastSuccess('Đã cập nhật hội thoại.');
            close();
            await refreshConversation();
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  function openMoreMenu() {
    const c = state.detail.conversation;
    openModal({
      title: 'Tác vụ khác',
      narrow: true,
      body: `<div style="display:grid;gap:8px">
        <button class="btn btn-block" id="act-copy">${icon('copy', 16)} Sao chép mã hội thoại (${esc(c.code)})</button>
        <button class="btn btn-block" id="act-phone">${icon('phone', 16)} Sao chép số điện thoại</button>
        <button class="btn btn-block" id="act-candidate">${icon('users', 16)} Tạo hồ sơ ứng viên từ hội thoại</button>
        <button class="btn btn-block" id="act-close">${icon('check', 16)} Đóng hội thoại</button>
      </div>`,
      onMount(el, close) {
        el.querySelector('#act-copy').addEventListener('click', () => copyText(c.code));
        el.querySelector('#act-phone').addEventListener('click', () => copyText(state.detail.contact?.phone || ''));
        el.querySelector('#act-close').addEventListener('click', async () => {
          await api.patch(`/conversations/${state.activeId}`, { status: 'closed' }).catch((e) => toastError(e.message));
          close();
          await refreshConversation();
        });
        el.querySelector('#act-candidate').addEventListener('click', () => {
          close();
          const name = state.detail.contact?.display_name || '';
          const phone = (state.detail.contact?.phone || '').replace(/\D/g, '');
          openModal({
            title: 'Tạo hồ sơ ứng viên',
            body: `<div class="form-grid">
              <div class="form-group"><label class="form-label">Họ tên <span class="req">*</span></label><input class="input" id="nc-name" value="${esc(name)}" /></div>
              <div class="form-group"><label class="form-label">Điện thoại</label><input class="input" id="nc-phone" value="${esc(state.detail.contact?.phone || '')}" /></div>
              <div class="form-group"><label class="form-label">Khu vực</label><input class="input" id="nc-area" placeholder="Tỉnh/Thành phố" /></div>
              <div class="form-group"><label class="form-label">Nguồn</label><select class="select" id="nc-source"><option>Facebook</option><option>Zalo OA</option><option>Telegram</option><option>TikTok</option><option>Giới thiệu</option><option>Website</option></select></div>
              <div class="form-group"><label class="form-label">Dự án quan tâm</label><select class="select" id="nc-project"><option value="">— Chưa chọn —</option>${(state.meta?.projects || []).map((p) => `<option value="${p.id}" ${c.project_id === p.id ? 'selected' : ''}>${esc(p.code)} – ${esc(p.name)}</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Đồng ý xử lý dữ liệu</label><select class="select" id="nc-consent"><option value="agreed">Đã đồng ý</option><option value="pending">Chưa ghi nhận</option></select></div>
            </div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="nc-save">Tạo hồ sơ</button>`,
            onMount(el2, close2) {
              el2.querySelector('#nc-save').addEventListener('click', async () => {
                try {
                  const created = await api.post('/recruitment/candidates', {
                    full_name: el2.querySelector('#nc-name').value.trim(),
                    phone: el2.querySelector('#nc-phone').value.trim(),
                    area: el2.querySelector('#nc-area').value.trim(),
                    source: el2.querySelector('#nc-source').value,
                    project_interest_id: Number(el2.querySelector('#nc-project').value) || null,
                    consent_status: el2.querySelector('#nc-consent').value,
                  });
                  toastSuccess(`Đã tạo hồ sơ ${created.candidate.code}.`);
                  close2();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        });
      },
    });
  }

  function openNewConversation() {
    openModal({
      title: 'Tạo hội thoại mới',
      body: `<div class="form-grid">
        <div class="form-group"><label class="form-label">Tên liên hệ <span class="req">*</span></label><input class="input" id="new-name" placeholder="Nguyễn Văn A" /></div>
        <div class="form-group"><label class="form-label">Số điện thoại</label><input class="input" id="new-phone" placeholder="09xx xxx xxx" /></div>
        <div class="form-group"><label class="form-label">Email</label><input class="input" id="new-email" type="email" placeholder="email@example.com" /></div>
        <div class="form-group"><label class="form-label">Kênh</label><select class="select" id="new-channel">${(state.meta?.channels || []).map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Dự án</label><select class="select" id="new-project"><option value="">— Chưa gắn —</option>${(state.meta?.projects || []).map((p) => `<option value="${p.id}">${esc(p.code)} – ${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Tiêu đề</label><input class="input" id="new-subject" placeholder="VD: Tư vấn dự án DA001" /></div>
      </div>`,
      footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="new-save">Tạo hội thoại</button>`,
      onMount(el, close) {
        el.querySelector('#new-save').addEventListener('click', async () => {
          const name = el.querySelector('#new-name').value.trim();
          if (!name) return toastError('Vui lòng nhập tên liên hệ.');
          const channelCode = el.querySelector('#new-channel').value;
          const account = state.meta?.channels?.find((c) => c.code === channelCode);
          try {
            const res = await api.post('/conversations', {
              contact_name: name,
              phone: el.querySelector('#new-phone').value.trim(),
              email: el.querySelector('#new-email').value.trim(),
              subject: el.querySelector('#new-subject').value.trim(),
              project_id: Number(el.querySelector('#new-project').value) || null,
            });
            toastSuccess('Đã tạo hội thoại.');
            close();
            await loadList({ silent: true });
            openConversation(res.conversation.id);
          } catch (err) { toastError(err.message); }
        });
      },
    });
  }

  /* -------------------------------- Filters ------------------------------ */
  $('#conv-search').addEventListener('input', debounce((e) => {
    state.filters.search = e.target.value.trim();
    loadList();
  }, 320));

  $('#conv-tabs').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-status]');
    if (!chip) return;
    $$('#conv-tabs .chip').forEach((c) => c.classList.toggle('active', c === chip));
    state.filters.status = chip.dataset.status;
    loadList();
  });

  $('#filter-channel').addEventListener('change', (e) => { state.filters.channel = e.target.value; loadList(); });
  $('#filter-assignee').addEventListener('change', (e) => { state.filters.assignee = e.target.value; loadList(); });
  $('#btn-new-conv').addEventListener('click', openNewConversation);

  const onMessage = () => {
    if (document.body.contains(layout)) {
      loadList({ silent: true });
      if (state.activeId) refreshConversation();
    }
  };
  document.addEventListener('gopchat:message', onMessage);

  await loadMeta();
  await loadList();
  if (state.activeId) await openConversation(state.activeId);

  return () => {
    container.classList.remove('flush');
    document.removeEventListener('gopchat:message', onMessage);
  };
}
