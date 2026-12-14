export const PERMISSIONS = [
  ['dashboard.view', 'Xem tổng quan', 'Tổng quan'],

  ['inbox.view', 'Xem hộp thư', 'Hộp thư'],
  ['inbox.reply', 'Trả lời hội thoại', 'Hộp thư'],
  ['inbox.assign', 'Phân công hội thoại', 'Hộp thư'],
  ['inbox.manage_tags', 'Quản lý nhãn & ghi chú', 'Hộp thư'],
  ['inbox.view_team', 'Xem hội thoại trong nhóm quản lý', 'Hộp thư'],
  ['inbox.view_all', 'Xem toàn bộ hội thoại (đặc quyền, có ghi log)', 'Hộp thư'],
  ['inbox.export', 'Xuất dữ liệu hội thư', 'Hộp thư'],

  ['project.view', 'Xem dự án tuyển dụng', 'Tuyển dụng'],
  ['project.manage', 'Tạo/sửa dự án', 'Tuyển dụng'],
  ['payroll.view', 'Xem cấu hình lương', 'Tuyển dụng'],
  ['payroll.manage', 'Sửa quy tắc lương', 'Tuyển dụng'],
  ['payroll.approve', 'Phê duyệt bảng lương', 'Tuyển dụng'],

  ['candidate.view', 'Xem hồ sơ ứng viên', 'Ứng viên'],
  ['candidate.manage', 'Tạo/sửa hồ sơ ứng viên', 'Ứng viên'],
  ['candidate.view_sensitive', 'Xem dữ liệu định danh nhạy cảm', 'Ứng viên'],

  ['content.view', 'Xem kho nội dung', 'Nội dung'],
  ['content.create', 'Tạo nội dung', 'Nội dung'],
  ['content.approve', 'Duyệt nội dung', 'Nội dung'],
  ['content.publish', 'Lên lịch & đăng bài', 'Nội dung'],

  ['ai.view', 'Xem AI Command Center', 'AI'],
  ['ai.configure', 'Cấu hình AI & khóa API', 'AI'],
  ['ai.approve', 'Phê duyệt hành động AI', 'AI'],
  ['ai.kill_switch', 'Bật/tắt khẩn cấp AI', 'AI'],

  ['employee.view', 'Xem danh sách nhân viên', 'Nhân sự'],
  ['employee.manage', 'Quản lý nhân viên & phân quyền', 'Nhân sự'],

  ['channel.view', 'Xem kênh kết nối', 'Kênh'],
  ['channel.manage', 'Kết nối/ngắt kênh', 'Kênh'],

  ['report.view', 'Xem báo cáo', 'Báo cáo'],
  ['report.export', 'Xuất báo cáo', 'Báo cáo'],

  ['audit.view', 'Xem nhật ký hệ thống', 'Hệ thống'],
  ['settings.manage', 'Cài đặt hệ thống', 'Hệ thống'],
];

const P = PERMISSIONS.map(([code]) => code);

export const ROLE_DEFINITIONS = [
  {
    code: 'owner',
    name: 'Chủ hệ thống',
    level: 100,
    description: 'Toàn quyền, cấu hình hạ tầng, khóa công ty, phân quyền cấp cao.',
    permissions: P,
  },
  {
    code: 'admin',
    name: 'Quản trị viên',
    level: 80,
    description: 'Quản lý nhân viên, dự án, kênh, AI, báo cáo.',
    permissions: P.filter((c) => c !== 'inbox.view_all'),
  },
  {
    code: 'manager',
    name: 'Quản lý',
    level: 60,
    description: 'Quản lý hội thoại/dự án trong phạm vi được giao, phân công nhân viên.',
    permissions: [
      'dashboard.view',
      'inbox.view', 'inbox.reply', 'inbox.assign', 'inbox.manage_tags', 'inbox.view_team', 'inbox.export',
      'project.view', 'project.manage', 'payroll.view',
      'candidate.view', 'candidate.manage',
      'content.view', 'content.create',
      'ai.view', 'ai.approve',
      'employee.view', 'channel.view',
      'report.view', 'report.export',
    ],
  },
  {
    code: 'consultant',
    name: 'Nhân viên tư vấn',
    level: 40,
    description: 'Chỉ xem hội thoại được phân công, cập nhật trạng thái và trao đổi.',
    permissions: [
      'dashboard.view',
      'inbox.view', 'inbox.reply', 'inbox.manage_tags',
      'project.view', 'payroll.view',
      'candidate.view', 'candidate.manage',
      'ai.view',
      'report.view',
    ],
  },
  {
    code: 'content',
    name: 'Nhân viên nội dung / Marketing',
    level: 40,
    description: 'Tạo và quản lý nội dung, không mặc định xem dữ liệu ứng viên.',
    permissions: [
      'dashboard.view',
      'project.view',
      'content.view', 'content.create',
      'ai.view', 'ai.approve',
      'report.view',
    ],
  },
  {
    code: 'ctv',
    name: 'Cộng tác viên',
    level: 20,
    description: 'Chỉ xem ứng viên do mình giới thiệu và thông tin được chia sẻ.',
    permissions: ['dashboard.view', 'project.view', 'candidate.view', 'report.view'],
  },
];

export const ROLE_LABELS = Object.fromEntries(ROLE_DEFINITIONS.map((r) => [r.code, r.name]));

export const CONVERSATION_STATUS = {
  new: 'Mới',
  consulting: 'Đang tư vấn',
  waiting: 'Chờ phản hồi',
  scheduled: 'Đã hẹn',
  hired: 'Đã nhận việc',
  closed: 'Đóng',
  spam: 'Spam / Không phù hợp',
};

export const PROJECT_STATUS = {
  draft: 'Nháp',
  recruiting: 'Đang tuyển',
  paused: 'Tạm dừng',
  filled: 'Đủ chỉ tiêu',
  closed: 'Kết thúc',
};

export const CANDIDATE_STATUS = {
  new: 'Mới',
  contacting: 'Đang liên hệ',
  interviewing: 'Phỏng vấn',
  confirmed: 'Đã xác nhận',
  hired: 'Đã nhận việc',
  working: 'Đang làm việc',
  left: 'Đã nghỉ',
  rejected: 'Từ chối',
};

export const AI_MODES = {
  off: 'Tắt AI',
  suggest: 'AI đề xuất (nhân viên duyệt)',
  auto: 'AI tự động có giới hạn',
  classify: 'AI hỗ trợ phân loại',
};
