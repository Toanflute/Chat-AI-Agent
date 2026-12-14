#!/usr/bin/env bash
# Khởi động nhanh GopChat trên macOS/Linux
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "✗ Chưa cài Node.js (cần >= 22.5). Tải tại https://nodejs.org"
  exit 1
fi

if [ ! -f .env ]; then
  echo "· Tạo .env từ .env.example"
  cp .env.example .env
  JWT="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
  ENC="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")"
  sed -i.bak "s|^JWT_SECRET=.*|JWT_SECRET=$JWT|; s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$ENC|" .env && rm -f .env.bak
  echo "✓ Đã tạo khóa bảo mật ngẫu nhiên."
fi

[ -d node_modules ] || npm install --no-audit --no-fund
mkdir -p data backups logs

echo ""
echo "  GopChat đang chạy tại http://localhost:${PORT:-8080}"
echo "  Đăng nhập: owner@gopchat.vn / GopChat@2026"
echo ""
exec node server/index.js
