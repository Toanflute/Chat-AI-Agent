import { api, downloadFile } from '../api.js';
import { icon, channelIcon } from '../icons.js';
import {
  esc, fmtNumber, fmtDate, timeAgo, statusBadge, toastError, toastSuccess, openModal, emptyState,
  skeletonList, setBusy, copyText, confirmDialog,
} from '../ui.js';

export default async function settingsView(container, ctx) {
  const state = { tab: ctx.query.get('tab') || 'system', info: null, settings: {}, channels: null, backups: null, sessions: null };

  container.innerHTML = `
    <div class="page-head">
      <div><h1>Cài đặt hệ thống</h1><div class="sub">Cấu hình máy chủ, kênh kết nối, bảo mật và sao lưu</div></div>
      <div class="actions"><span class="badge badge-success"><span class="dot"></span> Hệ thống đang chạy</span></div>
    </div>
    <div class="tabs" id="st-tabs">
      <button class="tab" data-tab="system">Thông tin hệ thống</button>
      <button class="tab" data-tab="channels">Kênh kết nối</button>
      <button class="tab" data-tab="security">Bảo mật & Phiên</button>
      <button class="tab" data-tab="backup">Sao lưu & Phục hồi</button>
      <button class="tab" data-tab="account">Tài khoản</button>
    </div>
    <div id="st-body">${skeletonList(6)}</div>`;

  async function load() {
    try {
      const [info, settings, channels] = await Promise.all([
        api.get('/system/info'),
        api.get('/system/settings').catch(() => ({ settings: {} })),
        api.get('/channels').catch(() => ({ channels: [] })),
      ]);
      state.info = info;
      state.settings = settings.settings || {};
      state.channels = channels;
      renderTab();
    } catch (err) {
      document.getElementById('st-body').innerHTML = `<div class="card"><div class="card-body"><div class="note-box danger">${esc(err.message)}</div></div></div>`;
    }
  }

  function renderTab() {
    document.querySelectorAll('#st-tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === state.tab));
    if (state.tab === 'system') renderSystem();
    if (state.tab === 'channels') renderChannels();
    if (state.tab === 'security') renderSecurity();
    if (state.tab === 'backup') renderBackup();
    if (state.tab === 'account') renderAccount();
  }

  /* -------------------------------- Hệ thống ---------------------------- */
  function renderSystem() {
    const i = state.info;
    const s = state.settings;
    document.getElementById('st-body').innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="stat-label">Phiên bản</div><div class="stat-value" style="font-size:22px">${esc(i.app.version)}</div>
          <div class="stat-foot">${esc(i.app.environment)} · ${esc(i.runtime.node)}</div><div class="stat-icon">${icon('layers', 19)}</div></div>
        <div class="stat"><div class="stat-label">Dung lượng dữ liệu</div><div class="stat-value">${i.database.size_mb}<small> MB</small></div>
          <div class="stat-foot">${fmtNumber(i.counts.messages)} tin nhắn · ${fmtNumber(i.counts.conversations)} hội thoại</div><div class="stat-icon sky">${icon('database', 19)}</div></div>
        <div class="stat"><div class="stat-label">Thời gian hoạt động</div><div class="stat-value">${Math.floor(i.runtime.uptime_seconds / 3600)}<small> giờ</small></div>
          <div class="stat-foot">RAM: ${i.runtime.memory_mb} MB</div><div class="stat-icon mint">${icon('activity', 19)}</div></div>
        <div class="stat"><div class="stat-label">Kết nối realtime</div><div class="stat-value">${i.realtime_clients}</div>
          <div class="stat-foot">Trình duyệt đang mở</div><div class="stat-icon amber">${icon('zap', 19)}</div></div>
      </div>

      <div class="grid grid-2" style="margin-top:18px;align-items:start">
        <div class="card">
          <div class="card-head"><h3>Thông tin công ty</h3><div class="right"><button class="btn btn-sm btn-primary" id="sys-save">${icon('check', 14)} Lưu</button></div></div>
          <div class="card-body">
            <div class="form-grid">
              <div class="form-group full"><label class="form-label">Tên công ty</label><input class="input" id="sys-name" value="${esc(s.company_name || 'GopChat')}" /></div>
              <div class="form-group"><label class="form-label">Tên miền</label><input class="input" id="sys-domain" value="${esc(s.company_domain || 'gopchat.ap.vn')}" /></div>
              <div class="form-group"><label class="form-label">Múi giờ</label><input class="input" value="Asia/Ho_Chi_Minh" disabled /></div>
              <div class="form-group"><label class="form-label">Giờ làm việc</label><input class="input" id="sys-hours" value="${esc(s.working_hours || '08:00-17:30')}" /></div>
              <div class="form-group"><label class="form-label">Giữ dữ liệu (ngày)</label><input class="input" id="sys-retention" type="number" value="${s.data_retention_days || 730}" /></div>
              <div class="form-group full"><label class="checkbox"><input type="checkbox" id="sys-mfa" ${s.mfa_required_for_admin ? 'checked' : ''} /> Bắt buộc MFA cho tài khoản quản trị</label></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Chẩn đoán hệ thống</h3><button class="btn btn-sm btn-ghost" id="diag-refresh">${icon('refresh', 14)} Kiểm tra</button></div>
          <div class="card-body" id="diag-list">${skeletonList(4)}</div>
        </div>
      </div>

      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Thống kê dữ liệu</h3></div>
        <div class="card-body" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:18px">
          ${[['Nhân viên', i.counts.employees], ['Hội thoại', i.counts.conversations], ['Tin nhắn', i.counts.messages],
            ['Ứng viên', i.counts.candidates], ['Dự án', i.counts.projects], ['Nội dung', i.counts.content], ['Audit log', i.counts.audit_logs]]
            .map(([label, value]) => `<div><div class="text-muted" style="font-size:11.5px">${label}</div>
              <div style="font-size:21px;font-weight:800">${fmtNumber(value)}</div></div>`).join('')}
        </div>
      </div>`;

    document.getElementById('sys-save').addEventListener('click', async (e) => {
      setBusy(e.currentTarget, true, 'Đang lưu...');
      try {
        await api.patch('/system/settings', {
          company_name: document.getElementById('sys-name').value.trim(),
          company_domain: document.getElementById('sys-domain').value.trim(),
          working_hours: document.getElementById('sys-hours').value.trim(),
          data_retention_days: Number(document.getElementById('sys-retention').value),
          mfa_required_for_admin: document.getElementById('sys-mfa').checked,
        });
        toastSuccess('Đã lưu cài đặt hệ thống.');
      } catch (err) { toastError(err.message); }
      setBusy(e.currentTarget, false);
    });

    const loadDiag = async () => {
      const list = document.getElementById('diag-list');
      try {
        const data = await api.get('/system/diagnostics');
        list.innerHTML = data.checks.map((c) => `
          <div style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--border)">
            <span class="badge ${c.status === 'ok' ? 'badge-success' : c.status === 'warning' ? 'badge-warning' : 'badge-danger'}">${c.status === 'ok' ? 'OK' : c.status === 'warning' ? 'Lưu ý' : 'Lỗi'}</span>
            <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600">${esc(c.name)}</div>
              <div class="cell-sub">${esc(c.detail || '')}</div></div>
          </div>`).join('');
      } catch (err) { list.innerHTML = `<div class="note-box danger">${esc(err.message)}</div>`; }
    };
    document.getElementById('diag-refresh').addEventListener('click', loadDiag);
    loadDiag();
  }

  /* --------------------------------- Kênh ------------------------------- */
  function renderChannels() {
    const chans = state.channels?.channels || [];
    document.getElementById('st-body').innerHTML = `
      <div class="note-box" style="margin-bottom:16px">
        <strong>Telegram</strong> chạy được ngay khi nhập token bot. <strong>Facebook/Zalo/TikTok</strong> cần ứng dụng đã được nền tảng xét duyệt quyền tương ứng — hướng dẫn chi tiết trong tài liệu kèm theo.
      </div>
      <div class="grid grid-2" style="align-items:start">
        ${chans.map((ch) => `
          <div class="card">
            <div class="card-head">
              <span class="avatar" style="background:${channelIcon(ch.code)}">${icon('globe', 17)}</span>
              <div><h3>${esc(ch.name)}</h3><div class="hint">${esc(ch.requirement || '')}</div></div>
              <div class="right">${statusBadge(ch.accounts?.[0]?.status || (ch.status === 'available' ? 'disconnected' : ch.status))}</div>
            </div>
            <div class="card-body">
              <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:12px">
                ${(ch.capabilities || []).map((c) => `<span class="badge badge-neutral">${esc(c.label)}</span>`).join('')}
              </div>
              ${ch.accounts?.length ? ch.accounts.map((a) => `
                <div style="border:1px solid var(--border);border-radius:11px;padding:11px;margin-bottom:8px">
                  <div style="display:flex;gap:8px;align-items:center">
                    <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600" class="truncate">${esc(a.name)}</div>
                      <div class="cell-sub mono">${esc(a.external_id || '—')} · ${a.conversation_count} hội thoại</div></div>
                    <button class="btn btn-sm btn-ghost" data-check="${a.id}">${icon('refresh', 13)}</button>
                    <button class="btn btn-sm btn-ghost" data-disconnect="${a.id}" title="Ngắt kết nối">${icon('x', 13)}</button>
                  </div>
                  <div class="cell-sub" style="margin-top:5px">Kiểm tra lần cuối: ${a.last_checked_at ? esc(timeAgo(a.last_checked_at)) : '—'} · ${a.has_secret ? 'Đã lưu token' : 'Chưa có token'}</div>
                </div>`).join('') : `<div class="cell-sub" style="margin-bottom:10px">Chưa có tài khoản nào được kết nối.</div>`}
              ${ch.code === 'telegram'
                ? `<button class="btn btn-sm btn-primary" data-connect-telegram>${icon('link', 14)} Kết nối bot Telegram</button>`
                : `<button class="btn btn-sm" data-guide="${ch.code}">${icon('info', 14)} Hướng dẫn kết nối</button>`}
            </div>
          </div>`).join('')}
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Webhook URL</h3><span class="hint">Dùng khi cấu hình trên trang nhà phát triển</span></div>
        <div class="card-body" style="display:grid;gap:9px">
          <div><div class="text-muted text-sm">Meta / Facebook</div>
            <div style="display:flex;gap:7px"><input class="input mono" readonly value="${esc(state.channels?.webhook_urls?.meta || '')}" /><button class="btn btn-sm" data-copy="${esc(state.channels?.webhook_urls?.meta || '')}">${icon('copy', 14)}</button></div></div>
          <div><div class="text-muted text-sm">Telegram (tự đặt khi kết nối)</div>
            <input class="input mono" readonly value="${esc(state.channels?.webhook_urls?.telegram || '')}" /></div>
          <div class="text-muted text-sm">URL công khai: <span class="mono">${esc(state.channels?.public_url || '')}</span></div>
        </div>
      </div>`;

    document.querySelectorAll('[data-check]').forEach((btn) => btn.addEventListener('click', async (e) => {
      setBusy(e.currentTarget, true, '');
      try {
        const res = await api.post(`/channels/accounts/${btn.dataset.check}/check`);
        toastSuccess(res.detail, res.status === 'connected' ? 'Kết nối tốt' : 'Cần kiểm tra');
        await load();
      } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
    }));

    document.querySelectorAll('[data-disconnect]').forEach((btn) => btn.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Ngắt kết nối', message: 'Token lưu trữ sẽ bị xoá. Bạn cần nhập lại token để kết nối lại. Tiếp tục?', confirmText: 'Ngắt kết nối', danger: true });
      if (!ok) return;
      try { await api.post(`/channels/accounts/${btn.dataset.disconnect}/disconnect`); toastSuccess('Đã ngắt kết nối.'); await load(); } catch (err) { toastError(err.message); }
    }));

    document.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', () => copyText(btn.dataset.copy)));

    document.querySelectorAll('[data-guide]').forEach((btn) => btn.addEventListener('click', () => {
      const guides = {
        facebook: ['Facebook Page / Messenger', [
          'Tạo ứng dụng tại developers.facebook.com → chọn loại Business.',
          'Thêm sản phẩm Messenger, lấy App ID và App Secret điền vào META_APP_ID / META_APP_SECRET trong .env.',
          'Cấu hình Redirect URI: https://gopchat.ap.vn/api/channels/oauth/meta/callback',
          'Đặt Webhook URL: https://gopchat.ap.vn/api/webhooks/meta và Verify Token trùng META_VERIFY_TOKEN.',
          'Xin quyền pages_messaging, pages_manage_metadata; gửi app review + Business Verification (thường 3–10 ngày làm việc).',
        ]],
        zalo: ['Zalo Official Account', [
          'Tạo OA tại oa.zalo.me, xác thực doanh nghiệp.',
          'Vào developers.zalo.me → tạo ứng dụng → điền ZALO_APP_ID / ZALO_APP_SECRET.',
          'Cấp quyền OA API: quản lý tin nhắn, gửi tin tư vấn (tuỳ gói dịch vụ).',
          'Cấu hình webhook về https://gopchat.ap.vn/api/webhooks/zalo.',
        ]],
        tiktok: ['TikTok Business', [
          'Đăng ký TikTok for Developers, tạo ứng dụng loại Business.',
          'Điền TIKTOK_CLIENT_KEY / SECRET. Quyền messaging hiện rất hạn chế theo khu vực.',
          'Chỉ dùng chức năng đăng nội dung; không giả lập tương tác hàng loạt.',
        ]],
      };
      const [title, steps] = guides[btn.dataset.guide] || ['Hướng dẫn', []];
      openModal({
        title, wide: true,
        body: `<ol style="padding-left:20px;display:grid;gap:10px;font-size:13.5px;line-height:1.65">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          <div class="note-box warn" style="margin-top:16px">GopChat chỉ dùng API/OAuth chính thức. Không đọc cookie trình duyệt, không yêu cầu mật khẩu mạng xã hội, không vượt MFA/CAPTCHA.</div>`,
        footer: `<button class="btn btn-primary" data-close>Đã hiểu</button>`,
      });
    }));

    document.querySelector('[data-connect-telegram]')?.addEventListener('click', () => {
      openModal({
        title: 'Kết nối Telegram Bot', narrow: true,
        body: `<div class="form-group"><label class="form-label">Bot Token</label>
          <input class="input" id="tg-token" placeholder="123456789:AAH..." autocomplete="off" /></div>
          <div class="note-box" style="margin-top:12px">Mở @BotFather trên Telegram → /newbot → sao chép token. Token được mã hoá trước khi lưu.</div>
          <div id="tg-result" style="margin-top:12px"></div>`,
        footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="tg-save">Kết nối</button>`,
        onMount(el, close) {
          el.querySelector('#tg-save').addEventListener('click', async (e) => {
            const token = el.querySelector('#tg-token').value.trim();
            if (!token) return toastError('Vui lòng nhập token.');
            setBusy(e.currentTarget, true, 'Đang kiểm tra...');
            try {
              const res = await api.post('/channels/telegram/connect', { token });
              el.querySelector('#tg-result').innerHTML = `<div class="note-box success">${esc(res.message)}</div>`;
              toastSuccess('Đã kết nối Telegram Bot.');
              setTimeout(async () => { close(); await load(); }, 1200);
            } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
          });
        },
      });
    });
  }

  /* ------------------------------- Bảo mật ------------------------------ */
  async function renderSecurity() {
    const body = document.getElementById('st-body');
    body.innerHTML = `<div class="grid grid-2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Xác thực 2 lớp (MFA)</h3></div>
        <div class="card-body" id="mfa-box">${skeletonList(2)}</div></div>
      <div class="card"><div class="card-head"><h3>Phiên đăng nhập</h3><button class="btn btn-sm btn-ghost" id="revoke-others">Đăng xuất thiết bị khác</button></div>
        <div class="card-body" id="sessions-box">${skeletonList(3)}</div></div>
    </div>`;

    try {
      const sessions = await api.get('/auth/sessions');
      state.sessions = sessions;
      document.getElementById('sessions-box').innerHTML = sessions.sessions.map((s) => `
        <div style="display:flex;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--border)">
          <span class="stat-icon" style="position:static;width:32px;height:32px;flex:0 0 32px">${icon(s.device === 'mobile' ? 'phone' : 'globe', 15)}</span>
          <div style="flex:1;min-width:0">
            <div style="font-size:12.8px;font-weight:600">${esc(s.device === 'mobile' ? 'Thiết bị di động' : 'Máy tính')} ${s.current ? '<span class="badge badge-success" style="font-size:9px">Hiện tại</span>' : ''}</div>
            <div class="cell-sub mono">${esc(s.ip || '—')} · ${esc(timeAgo(s.created_at))}</div>
          </div>
          ${s.revoked_at ? '<span class="badge badge-neutral">Đã thu hồi</span>' : `<button class="btn btn-sm btn-ghost" data-revoke="${s.id}">Thu hồi</button>`}
        </div>`).join('') || '<div class="text-muted text-sm">Không có phiên nào.</div>';

      document.querySelectorAll('[data-revoke]').forEach((btn) => btn.addEventListener('click', async () => {
        try { await api.del(`/auth/sessions/${btn.dataset.revoke}`); toastSuccess('Đã thu hồi phiên.'); await renderSecurity(); } catch (err) { toastError(err.message); }
      }));
      document.getElementById('revoke-others').addEventListener('click', async () => {
        try { await api.post('/auth/sessions/revoke-others'); toastSuccess('Đã đăng xuất các thiết bị khác.'); await renderSecurity(); } catch (err) { toastError(err.message); }
      });
    } catch (err) {
      document.getElementById('sessions-box').innerHTML = `<div class="note-box danger">${esc(err.message)}</div>`;
    }

    try {
      const me = await api.get('/auth/me');
      const box = document.getElementById('mfa-box');
      box.innerHTML = me.user.mfa_enabled
        ? `<div class="note-box success">MFA đang <strong>bật</strong> cho tài khoản này.</div>
          <button class="btn btn-sm btn-danger" id="mfa-disable" style="margin-top:12px">Tắt MFA</button>`
        : `<div class="note-box warn">MFA đang <strong>tắt</strong>. Nên bật cho tài khoản quản trị.</div>
          <button class="btn btn-sm btn-primary" id="mfa-enable" style="margin-top:12px">${icon('shield', 14)} Thiết lập MFA</button>`;

      box.querySelector('#mfa-disable')?.addEventListener('click', () => {
        openModal({
          title: 'Tắt MFA', narrow: true,
          body: `<div class="form-group"><label class="form-label">Mật khẩu hiện tại</label><input class="input" id="mfa-pass" type="password" /></div>
            <div class="form-group" style="margin-top:12px"><label class="form-label">Mã 6 số</label><input class="input" id="mfa-code" inputmode="numeric" maxlength="6" /></div>`,
          footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-danger" id="mfa-off">Tắt MFA</button>`,
          onMount(el, close) {
            el.querySelector('#mfa-off').addEventListener('click', async () => {
              try {
                await api.post('/auth/mfa/disable', { password: el.querySelector('#mfa-pass').value, code: el.querySelector('#mfa-code').value });
                toastSuccess('Đã tắt MFA.');
                close(); await renderSecurity();
              } catch (err) { toastError(err.message); }
            });
          },
        });
      });

      box.querySelector('#mfa-enable')?.addEventListener('click', async () => {
        try {
          const data = await api.post('/auth/mfa/setup');
          openModal({
            title: 'Thiết lập MFA', narrow: true,
            body: `<div class="note-box">Quét mã bên dưới bằng Google Authenticator / Authy, sau đó nhập mã 6 số để hoàn tất.</div>
              <div style="text-align:center;margin:16px 0">
                <img src="https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(data.otpauth_url)}" alt="Mã QR MFA" style="width:180px;height:180px;border-radius:12px;border:1px solid var(--border)" />
                <div class="mono" style="font-size:12px;margin-top:9px;word-break:break-all">${esc(data.secret)}</div>
              </div>
              <div class="form-group"><label class="form-label">Mã xác thực</label><input class="input" id="mfa-setup-code" inputmode="numeric" maxlength="6" placeholder="123456" /></div>`,
            footer: `<button class="btn" data-close>Hủy</button><button class="btn btn-primary" id="mfa-confirm">Bật MFA</button>`,
            onMount(el, close) {
              el.querySelector('#mfa-confirm').addEventListener('click', async () => {
                try {
                  await api.post('/auth/mfa/enable', { code: el.querySelector('#mfa-setup-code').value });
                  toastSuccess('Đã bật MFA.');
                  close(); await renderSecurity();
                } catch (err) { toastError(err.message); }
              });
            },
          });
        } catch (err) { toastError(err.message); }
      });
    } catch (err) {
      document.getElementById('mfa-box').innerHTML = `<div class="note-box danger">${esc(err.message)}</div>`;
    }
  }

  /* -------------------------------- Sao lưu ---------------------------- */
  async function renderBackup() {
    const body = document.getElementById('st-body');
    body.innerHTML = `<div class="card"><div class="card-head"><h3>Sao lưu cơ sở dữ liệu</h3>
      <div class="right"><button class="btn btn-sm btn-primary" id="backup-create">${icon('database', 14)} Tạo bản sao lưu</button></div></div>
      <div class="card-body" id="backup-box">${skeletonList(3)}</div></div>`;
    try {
      const data = await api.get('/system/backup');
      document.getElementById('backup-box').innerHTML = `
        <div class="note-box" style="margin-bottom:14px">Thư mục: <span class="mono">${esc(data.directory)}</span> · Lịch tự động: <span class="mono">${esc(String(data.schedule).replace(/"/g, ''))}</span></div>
        ${data.files.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>Tệp</th><th class="num">Dung lượng</th><th>Thời điểm</th><th></th></tr></thead>
          <tbody>${data.files.map((f) => `<tr><td class="mono">${esc(f.file)}</td><td class="num">${f.size_mb} MB</td>
            <td>${esc(fmtDate(f.created_at, 'full'))}</td>
            <td class="actions"><button class="btn btn-sm" data-download="${esc(f.file)}">${icon('download', 13)} Tải</button></td></tr>`).join('')}</tbody>
        </table></div>` : `<div class="empty-state" style="padding:26px">${icon('database', 26)}<h3>Chưa có bản sao lưu</h3><p>Bấm “Tạo bản sao lưu” để tạo bản đầu tiên.</p></div>`}
        <div class="section-title" style="margin-top:20px">Quy trình khuyến nghị</div>
        <ul style="padding-left:18px;display:grid;gap:7px;font-size:13px;color:var(--text-2);line-height:1.6">
          ${data.instructions.map((i) => `<li>${esc(i)}</li>`).join('')}
        </ul>`;

      document.getElementById('backup-create').addEventListener('click', async (e) => {
        setBusy(e.currentTarget, true, 'Đang sao lưu...');
        try { await api.post('/system/backup'); toastSuccess('Đã tạo bản sao lưu.'); await renderBackup(); } catch (err) { setBusy(e.currentTarget, false); toastError(err.message); }
      });
      document.querySelectorAll('[data-download]').forEach((btn) => btn.addEventListener('click', async () => {
        try { await downloadFile(`/system/backup/download?file=${encodeURIComponent(btn.dataset.download)}`, btn.dataset.download); } catch (err) { toastError(err.message); }
      }));
    } catch (err) { document.getElementById('backup-box').innerHTML = `<div class="note-box danger">${esc(err.message)}</div>`; }
  }

  /* -------------------------------- Tài khoản -------------------------- */
  async function renderAccount() {
    const me = (await api.get('/auth/me')).user;
    document.getElementById('st-body').innerHTML = `
      <div class="grid grid-2" style="align-items:start">
        <div class="card"><div class="card-head"><h3>Hồ sơ của bạn</h3></div>
          <div class="card-body">
            <div style="display:flex;gap:13px;align-items:center;margin-bottom:16px">
              <span class="avatar lg" style="background:${esc(me.avatar_color)}">${esc((me.full_name || '').split(' ').slice(-1)[0]?.slice(0, 2).toUpperCase() || '')}</span>
              <div><div style="font-weight:700;font-size:15px">${esc(me.full_name)}</div>
              <div class="cell-sub">${esc((me.role_names || []).join(' · '))}</div></div>
            </div>
            <div class="kv"><span class="k">Email</span><span class="v">${esc(me.email)}</span></div>
            <div class="kv"><span class="k">Tên đăng nhập</span><span class="v">${esc(me.username)}</span></div>
            <div class="kv"><span class="k">Mã nhân viên</span><span class="v">${esc(me.employee_code || '—')}</span></div>
            <div class="kv"><span class="k">Bộ phận</span><span class="v">${esc(me.department || '—')}</span></div>
            <div class="kv"><span class="k">Chức vụ</span><span class="v">${esc(me.job_title || '—')}</span></div>
            <div class="kv"><span class="k">Điện thoại</span><span class="v">${esc(me.phone || '—')}</span></div>
          </div>
        </div>
        <div class="card"><div class="card-head"><h3>Đổi mật khẩu</h3></div>
          <div class="card-body">
            <div class="form-group"><label class="form-label">Mật khẩu hiện tại</label><input class="input" id="pw-current" type="password" /></div>
            <div class="form-group" style="margin-top:12px"><label class="form-label">Mật khẩu mới</label><input class="input" id="pw-new" type="password" /></div>
            <div class="form-group" style="margin-top:12px"><label class="form-label">Nhập lại mật khẩu mới</label><input class="input" id="pw-confirm" type="password" /></div>
            <button class="btn btn-primary" id="pw-save" style="margin-top:16px">${icon('key', 15)} Đổi mật khẩu</button>
            <div class="note-box" style="margin-top:14px">Sau khi đổi, mọi thiết bị khác sẽ bị đăng xuất.</div>
          </div>
        </div>
      </div>
      <div class="card" style="margin-top:18px">
        <div class="card-head"><h3>Tùy chọn giao diện</h3></div>
        <div class="card-body" style="display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
          <div class="form-group"><label class="form-label">Giao diện</label>
            <select class="select" id="ui-theme"><option value="light" ${localStorage.getItem('gopchat_theme') !== 'dark' ? 'selected' : ''}>Sáng</option>
              <option value="dark" ${localStorage.getItem('gopchat_theme') === 'dark' ? 'selected' : ''}>Tối</option></select></div>
          <div class="form-group"><label class="form-label">Cỡ chữ</label>
            <select class="select" id="ui-font"><option value="normal">Bình thường</option><option value="large">Lớn hơn</option></select></div>
          <div class="form-group"><label class="form-label">Hiệu ứng</label>
            <select class="select" id="ui-motion"><option value="full">Đầy đủ</option><option value="reduced">Giảm chuyển động</option></select></div>
        </div>
      </div>`;

    document.getElementById('ui-theme').addEventListener('change', (e) => {
      localStorage.setItem('gopchat_theme', e.target.value);
      document.documentElement.setAttribute('data-theme', e.target.value);
      toastSuccess('Đã đổi giao diện.');
    });
    document.getElementById('ui-font').value = localStorage.getItem('gopchat_font') || 'normal';
    document.getElementById('ui-motion').value = localStorage.getItem('gopchat_motion') || 'full';
    document.getElementById('ui-font').addEventListener('change', (e) => {
      localStorage.setItem('gopchat_font', e.target.value);
      document.documentElement.setAttribute('data-font', e.target.value);
    });
    document.getElementById('ui-motion').addEventListener('change', (e) => {
      localStorage.setItem('gopchat_motion', e.target.value);
      document.documentElement.setAttribute('data-motion', e.target.value);
    });

    document.getElementById('pw-save').addEventListener('click', async (e) => {
      const current = document.getElementById('pw-current').value;
      const next = document.getElementById('pw-new').value;
      const confirm = document.getElementById('pw-confirm').value;
      if (next.length < 8) return toastError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      if (next !== confirm) return toastError('Mật khẩu nhập lại không khớp.');
      setBusy(e.currentTarget, true, 'Đang đổi...');
      try {
        await api.post('/auth/change-password', { current_password: current, new_password: next });
        toastSuccess('Đã đổi mật khẩu.');
        document.getElementById('pw-current').value = '';
        document.getElementById('pw-new').value = '';
        document.getElementById('pw-confirm').value = '';
      } catch (err) { toastError(err.message); }
      setBusy(e.currentTarget, false);
    });
  }

  document.querySelectorAll('#st-tabs .tab').forEach((tab) => tab.addEventListener('click', () => {
    state.tab = tab.dataset.tab;
    renderTab();
  }));

  await load();
}
