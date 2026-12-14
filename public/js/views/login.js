import { api, store, setApiBase, apiBase } from '../api.js';
import { icon } from '../icons.js';
import { $, esc, toastError, setBusy, applyTheme } from '../ui.js';

const DEMO = [
  { role: 'Chủ hệ thống', email: 'owner@gopchat.vn', color: '#6366f1' },
  { role: 'Quản trị viên', email: 'admin@gopchat.vn', color: '#0ea5e9' },
  { role: 'Quản lý', email: 'manager@gopchat.vn', color: '#14b8a6' },
  { role: 'Tư vấn viên', email: 'thuylinh@gopchat.vn', color: '#f59e0b' },
  { role: 'Nội dung', email: 'maianh@gopchat.vn', color: '#8b5cf6' },
  { role: 'Cộng tác viên', email: 'ctvlan@gopchat.vn', color: '#ec4899' },
];

export default async function loginView(root, { onLogin }) {
  applyTheme();
  let mfaRequired = false;

  root.innerHTML = `
    <div class="auth-screen">
      <section class="auth-visual">
        <div class="auth-brand">
          <span class="logo-mark">G</span>
          <span class="logo-text">GopChat</span>
        </div>
        <div class="auth-hero">
          <h1>Điều hành tuyển dụng<br/><span>trong một hộp thư duy nhất.</span></h1>
          <p>Facebook, Zalo, Telegram, TikTok — mọi tin nhắn ứng viên về chung một nơi. AI soạn nháp, bạn duyệt. Dữ liệu nằm trên máy chủ của bạn.</p>
          <div class="auth-features">
            <div class="auth-feature"><span class="ico">${icon('inbox', 16)}</span> Hộp thư đa kênh, phân quyền theo hội thoại</div>
            <div class="auth-feature"><span class="ico">${icon('robot', 16)}</span> AI đề xuất câu trả lời, kill switch tức thời</div>
            <div class="auth-feature"><span class="ico">${icon('briefcase', 16)}</span> Dự án, ứng viên, bảng lương có phiên bản</div>
            <div class="auth-feature"><span class="ico">${icon('shield', 16)}</span> Tự host trên PC/NAS, dữ liệu không rời khỏi công ty</div>
          </div>
        </div>
        <div class="auth-legal">GopChat 1.0 · Self-hosted · Tiếng Việt</div>
      </section>

      <section class="auth-panel">
        <div class="auth-card">
          <h2>Đăng nhập</h2>
          <p class="sub">Sử dụng tài khoản nội bộ do quản trị viên cấp.</p>

          <form id="login-form" class="auth-form" autocomplete="on">
            <div id="login-error" class="modal-error" style="display:none"></div>
            <div class="form-group">
              <label class="form-label" for="username">Email hoặc tên đăng nhập</label>
              <div class="field-icon-wrap">
                ${icon('user', 16)}
                <input class="input" id="username" name="username" type="text" placeholder="ten.ban@gopchat.vn" autocomplete="username" required />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="password">Mật khẩu</label>
              <div class="field-icon-wrap">
                ${icon('key', 16)}
                <input class="input" id="password" name="password" type="password" placeholder="••••••••" autocomplete="current-password" required />
                <button class="password-toggle" type="button" id="toggle-pass" aria-label="Hiện mật khẩu">${icon('eye', 16)}</button>
              </div>
            </div>
            <div class="form-group" id="mfa-group" style="display:none">
              <label class="form-label" for="mfa_code">Mã xác thực 2 lớp</label>
              <input class="input" id="mfa_code" name="mfa_code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code" />
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit" id="login-btn">Đăng nhập</button>
          </form>

          <div style="margin-top:14px;text-align:center">
            <button type="button" id="server-config" style="background:none;border:none;color:var(--muted);font-size:12px;text-decoration:underline">
              Cấu hình máy chủ (dùng cho app iOS/Android)
            </button>
          </div>

          <div class="auth-accounts">
            <div class="title">Tài khoản demo (mật khẩu: GopChat@2026)</div>
            ${DEMO.map((d) => `<button class="demo-account" type="button" data-email="${esc(d.email)}">
              <span class="avatar sm" style="background:${d.color}">${esc(d.role.slice(0, 2))}</span>
              <span class="role">${esc(d.role)}</span>
              <span class="mail">${esc(d.email)}</span>
            </button>`).join('')}
          </div>
        </div>
      </section>
    </div>`;

  $('#server-config')?.addEventListener('click', () => {
    const current = apiBase() || location.origin;
    const value = window.prompt('Nhập địa chỉ máy chủ GopChat (ví dụ: https://gopchat.ap.vn)', current);
    if (value !== null) {
      setApiBase(value.trim());
      toastError('Đã lưu địa chỉ máy chủ. Đang tải lại...', 'Cấu hình');
      setTimeout(() => location.reload(), 900);
    }
  });

  $('#toggle-pass')?.addEventListener('click', () => {
    const input = $('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  root.querySelectorAll('[data-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#username').value = btn.dataset.email;
      $('#password').value = 'GopChat@2026';
      $('#login-btn').focus();
    });
  });

  const form = $('#login-form');
  const errorBox = $('#login-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.style.display = 'none';
    const button = $('#login-btn');
    setBusy(button, true, 'Đang đăng nhập...');
    try {
      const data = await api.post('/auth/login', {
        username: $('#username').value.trim(),
        password: $('#password').value,
        mfa_code: $('#mfa_code')?.value.trim() || undefined,
      });
      store.token = data.token;
      store.user = data.user;
      await onLogin(data);
    } catch (err) {
      setBusy(button, false);
      if (err.payload?.mfaRequired) {
        mfaRequired = true;
        $('#mfa-group').style.display = 'flex';
        $('#mfa_code').focus();
      }
      errorBox.textContent = err.message;
      errorBox.style.display = 'block';
      if (!mfaRequired) toastError(err.message, 'Đăng nhập thất bại');
    }
  });
}
