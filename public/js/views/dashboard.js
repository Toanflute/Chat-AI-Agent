import { api } from '../api.js';
import { icon, channelIcon } from '../icons.js';
import {
  esc, fmtNumber, fmtPercent, fmtDate, timeAgo, initials, colorFor, statusBadge, skeletonList, emptyState, toastError,
} from '../ui.js';

export default async function dashboardView(container, ctx) {
  container.innerHTML = `<div class="stat-grid">${Array.from({ length: 4 }).map(() => `<div class="stat"><div class="skeleton" style="height:12px;width:60%"></div><div class="skeleton" style="height:26px;width:40%;margin-top:12px"></div></div>`).join('')}</div>
    <div class="grid grid-2" style="margin-top:18px"><div class="card"><div class="card-body">${skeletonList(4)}</div></div><div class="card"><div class="card-body">${skeletonList(4)}</div></div></div>`;

  let data;
  try {
    data = await api.get('/reports/dashboard');
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="card-body"><div class="note-box danger">${esc(err.message)}</div></div></div>`;
    return;
  }

  const { conversations: cv, projects, candidates, ai, response_time: rt, channels, daily, top_performers: performers, recent_conversations: recent } = data;
  const maxDay = Math.max(1, ...daily.map((d) => d.total));
  const conversion = cv.total ? Math.round((cv.hired_count / cv.total) * 100) : 0;
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 11) return 'Chào buổi sáng';
    if (h < 14) return 'Chào buổi trưa';
    if (h < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  })();

  const kpis = [
    { label: 'Hội thoại đang mở', value: fmtNumber(cv.total), icon: 'inbox', tone: '', foot: `${cv.unread} chưa đọc · ${cv.new_count} mới` },
    { label: 'Ứng viên đã nhận việc', value: fmtNumber(candidates.hired || 0), icon: 'users', tone: 'mint', foot: `Tỷ lệ chuyển đổi ${conversion}%` },
    { label: 'Chỉ tiêu dự án', value: fmtNumber(projects.working), icon: 'target', tone: 'amber', foot: `trên ${fmtNumber(projects.target)} · ${projects.recruiting} dự án đang tuyển` },
    { label: 'Thời gian phản hồi đầu', value: `${rt.avg_first_response_minutes || 0}<small> phút</small>`, icon: 'clock', tone: 'sky', foot: 'Trung bình 30 ngày gần nhất' },
  ];

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${greeting}, ${esc((ctx.user.full_name || '').split(' ').slice(-1)[0] || 'bạn')} 👋</h1>
        <div class="sub">Hôm nay là ${new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} · Dữ liệu cập nhật theo thời gian thực</div>
      </div>
      <div class="actions">
        <button class="btn" id="btn-export">${icon('download', 16)} Xuất báo cáo</button>
        <button class="btn btn-primary" id="btn-inbox">${icon('inbox', 16)} Mở hộp thư</button>
      </div>
    </div>

    <div class="stat-grid">
      ${kpis.map((k) => `
        <div class="stat">
          <div class="stat-label">${esc(k.label)}</div>
          <div class="stat-value">${k.value}</div>
          <div class="stat-foot">${esc(k.foot)}</div>
          <div class="stat-icon ${k.tone}">${icon(k.icon, 19)}</div>
        </div>`).join('')}
    </div>

    <div class="grid grid-2" style="margin-top:18px;align-items:start">
      <div class="card">
        <div class="card-head">
          <h3>Hội thoại theo ngày</h3>
          <span class="hint">30 ngày gần nhất</span>
          <div class="right"><span class="badge badge-brand">${fmtNumber(cv.total)} tổng</span></div>
        </div>
        <div class="card-body">
          ${daily.length ? `<div class="bar-chart">
            ${daily.slice(-14).map((d) => `<div class="bar" style="height:${Math.max(4, (d.total / maxDay) * 100)}%" title="${d.day}: ${d.total} hội thoại">
              <span>${d.day.slice(8)}/${d.day.slice(5, 7)}</span></div>`).join('')}
          </div>` : `<div class="empty-state" style="padding:26px">Chưa có dữ liệu trong khoảng này.</div>`}
          <div class="legend">
            <span class="item"><span class="swatch" style="background:var(--brand-500)"></span> Hội thoại mới</span>
            <span class="item"><span class="swatch" style="background:var(--mint)"></span> Đã nhận việc: <strong style="margin-left:3px">${cv.hired_count}</strong></span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Hiệu suất theo kênh</h3><span class="hint">Chuyển đổi</span></div>
        <div class="card-body" style="display:grid;gap:15px">
          ${channels.length ? channels.map((ch) => {
            const pct = ch.total ? Math.round((ch.hired / ch.total) * 100) : 0;
            return `<div>
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
                <span style="width:9px;height:9px;border-radius:3px;background:${channelIcon(ch.code)}"></span>
                <span style="font-size:13px;font-weight:600">${esc(ch.channel)}</span>
                <span class="text-muted" style="font-size:11.5px;margin-left:auto">${ch.total} hội thoại · ${ch.hired} nhận việc</span>
              </div>
              <div class="progress"><span style="width:${Math.max(2, pct)}%"></span></div>
            </div>`;
          }).join('') : `<div class="text-muted text-sm">Chưa có dữ liệu kênh.</div>`}
        </div>
      </div>
    </div>

    <div class="grid grid-2" style="margin-top:18px;align-items:start">
      <div class="card">
        <div class="card-head">
          <h3>Hội thoại gần đây</h3>
          <div class="right"><a class="btn btn-sm btn-ghost" href="#/inbox">Xem tất cả ${icon('right', 14)}</a></div>
        </div>
        <div class="card-body" style="padding:6px 8px">
          ${recent.length ? recent.map((c) => `
            <a href="#/inbox/${c.id}" style="display:flex;gap:11px;align-items:center;padding:10px;border-radius:10px;text-decoration:none;color:inherit" class="recent-row">
              <span class="avatar" style="background:${colorFor(c.contact_name)}">${esc(initials(c.contact_name))}</span>
              <span style="min-width:0;flex:1">
                <span style="display:flex;gap:7px;align-items:center">
                  <span style="font-size:13.2px;font-weight:600">${esc(c.contact_name)}</span>
                  <span class="badge badge-neutral" style="font-size:10px;padding:1px 6px">${esc({ facebook: 'FB', zalo: 'Zalo', telegram: 'TG', tiktok: 'TT' }[c.channel_code] || c.channel_code || '—')}</span>
                  <span class="text-muted" style="font-size:10.5px;margin-left:auto">${esc(timeAgo(c.last_message_at))}</span>
                </span>
                <span style="display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.last_message_preview || '')}</span>
              </span>
              ${statusBadge(c.status)}
            </a>`).join('') : emptyState('Chưa có hội thoại', 'Kết nối kênh để bắt đầu nhận tin nhắn.', 'inbox')}
        </div>
      </div>

      <div style="display:grid;gap:18px">
        <div class="card">
          <div class="card-head"><h3>Nhân viên nổi bật</h3><span class="hint">Theo số hội thoại</span></div>
          <div class="card-body" style="display:grid;gap:12px">
            ${performers.length ? performers.map((p, i) => `
              <div style="display:flex;align-items:center;gap:10px">
                <span style="font-size:11px;font-weight:700;color:var(--muted);width:14px">${i + 1}</span>
                <span class="avatar sm" style="background:${esc(p.avatar_color || colorFor(p.full_name))}">${esc(initials(p.full_name))}</span>
                <div style="flex:1;min-width:0">
                  <div style="font-size:12.8px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.full_name)}</div>
                  <div style="font-size:11px;color:var(--muted)">${p.conversations} hội thoại · ${p.hired} nhận việc</div>
                </div>
                <span class="badge ${p.hired ? 'badge-success' : 'badge-neutral'}">${p.hired}</span>
              </div>`).join('') : `<div class="text-muted text-sm">Chưa có dữ liệu.</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Chi phí AI</h3><div class="right"><span class="badge badge-brand">${ai.calls} lượt gọi</span></div></div>
          <div class="card-body">
            <div style="display:flex;gap:22px;flex-wrap:wrap">
              <div><div class="text-muted" style="font-size:11.5px">Chi phí kỳ này</div><div style="font-size:20px;font-weight:800">${fmtNumber(Math.round(ai.cost / 1000))}K<small style="font-size:12px;color:var(--muted)"> đ</small></div></div>
              <div><div class="text-muted" style="font-size:11.5px">Độ trễ TB</div><div style="font-size:20px;font-weight:800">${ai.avg_latency || 0}<small style="font-size:12px;color:var(--muted)"> ms</small></div></div>
              <div><div class="text-muted" style="font-size:11.5px">Chờ duyệt</div><div style="font-size:20px;font-weight:800">${data.approvals.pending}</div></div>
            </div>
            <div class="note-box" style="margin-top:14px">AI đang ở chế độ <strong>đề xuất</strong> — câu trả lời không tự gửi cho đến khi nhân viên bấm gửi.</div>
            <a class="btn btn-sm" href="#/ai" style="margin-top:12px">${icon('cpu', 15)} Mở AI Command Center</a>
          </div>
        </div>
      </div>
    </div>`;

  document.querySelectorAll('.recent-row').forEach((row) => {
    row.addEventListener('mouseenter', () => { row.style.background = 'var(--surface-2)'; });
    row.addEventListener('mouseleave', () => { row.style.background = 'transparent'; });
  });

  document.getElementById('btn-inbox')?.addEventListener('click', () => { location.hash = '#/inbox'; });
  document.getElementById('btn-export')?.addEventListener('click', async () => {
    const { downloadFile } = await import('../api.js');
    try { await downloadFile('/reports/export/conversations', 'gopchat-hoi-thoai.csv'); } catch (err) { toastError(err.message); }
  });
}
