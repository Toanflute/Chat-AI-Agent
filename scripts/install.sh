#!/usr/bin/env bash
# ==========================================================
# GopChat – Cài đặt tự động trên Linux/macOS (chạy 24/7 bằng systemd)
# Cách dùng:
#   sudo bash scripts/install.sh
# ==========================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE_NAME="gopchat"
RUN_USER="${SUDO_USER:-$(whoami)}"

echo "=== GopChat Installer ==="
echo "· Thư mục: $ROOT"
echo "· Người chạy: $RUN_USER"

command -v node >/dev/null 2>&1 || { echo "✗ Chưa cài Node.js. Cần Node >= 22.5. Tải tại https://nodejs.org"; exit 1; }
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
NODE_MINOR="$(node -p 'process.versions.node.split(".")[1]')"
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 5 ]; }; then
  echo "✗ Cần Node.js >= 22.5 (hiện tại: $(node -v))."
  exit 1
fi
echo "· Node.js: $(node -v)"

if [ ! -f "$ROOT/.env" ]; then
  echo "· Tạo file .env với khóa ngẫu nhiên..."
  cp "$ROOT/.env.example" "$ROOT/.env"
  JWT="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
  ENC="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")"
  if sed --version >/dev/null 2>&1; then
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$JWT|" "$ROOT/.env"
    sed -i "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$ENC|" "$ROOT/.env"
  else
    sed -i '' "s|^JWT_SECRET=.*|JWT_SECRET=$JWT|" "$ROOT/.env"
    sed -i '' "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$ENC|" "$ROOT/.env"
  fi
  echo "✓ Đã tạo .env – hãy kiểm tra lại thông tin tên miền/kênh."
fi

mkdir -p "$ROOT/data" "$ROOT/backups" "$ROOT/logs"

echo "· Cài dependency..."
cd "$ROOT"
npm install --omit=dev --no-audit --no-fund

if [ ! -f "$ROOT/data/gopchat.db" ]; then
  echo "· Tạo dữ liệu mẫu (lần đầu)..."
  node server/seed.js
fi

chown -R "$RUN_USER" "$ROOT/data" "$ROOT/backups" "$ROOT/logs" 2>/dev/null || true

# systemd (Linux)
if command -v systemctl >/dev/null 2>&1; then
  echo "· Cấu hình systemd service..."
  cat > "/etc/systemd/system/$SERVICE_NAME.service" <<EOF
[Unit]
Description=GopChat – Nền tảng điều hành tuyển dụng đa kênh
After=network.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$ROOT
EnvironmentFile=$ROOT/.env
ExecStart=$(command -v node) $ROOT/server/index.js
Restart=always
RestartSec=5
StandardOutput=append:$ROOT/logs/gopchat.log
StandardError=append:$ROOT/logs/gopchat-error.log
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable "$SERVICE_NAME" >/dev/null 2>&1 || true
  systemctl restart "$SERVICE_NAME"
  sleep 2
  systemctl --no-pager --lines=0 status "$SERVICE_NAME" || true
  echo "✓ Đã chạy nền. Xem log: journalctl -u $SERVICE_NAME -f"
else
  echo "! Không có systemd (macOS?). Chạy thủ công: cd $ROOT && npm start"
  echo "  Hoặc tạo LaunchAgent trong ~/Library/LaunchAgents nếu cần tự khởi động."
fi

# Cron sao lưu 02:00 hằng ngày
if command -v crontab >/dev/null 2>&1; then
  ( crontab -l 2>/dev/null | grep -v "gopchat/scripts/backup.sh" ; \
    echo "0 2 * * * cd $ROOT && bash scripts/backup.sh >> logs/backup.log 2>&1" ) | crontab - || true
  echo "✓ Đã đặt lịch sao lưu 02:00 hằng ngày."
fi

PORT="$(grep -E '^PORT=' "$ROOT/.env" | cut -d= -f2 | tr -d ' ' || echo 8080)"
echo ""
echo "════════════════════════════════════════════"
echo "  ✓ Cài đặt xong!"
echo "  ▸ Truy cập: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo localhost):${PORT:-8080}"
echo "  ▸ Đăng nhập: owner@gopchat.vn / GopChat@2026"
echo "  ▸ Đổi mật khẩu ngay sau khi đăng nhập!"
echo "════════════════════════════════════════════"
