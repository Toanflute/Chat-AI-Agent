#!/usr/bin/env bash
# ==========================================================
# GopChat – Phục hồi từ bản sao lưu
# Cách dùng:
#   bash scripts/restore.sh backups/gopchat-20261214-020000.db
# ⚠️  Dừng ứng dụng trước khi phục hồi.
# ==========================================================
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Cách dùng: bash scripts/restore.sh <đường-dẫn-file-sao-lưu.db>" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE="$1"
DB_PATH="${DB_PATH:-$ROOT/data/gopchat.db}"

if [ ! -f "$SOURCE" ]; then
  echo "✗ Không tìm thấy file: $SOURCE" >&2
  exit 1
fi

echo "⚠️  Bạn sắp GHI ĐÈ cơ sở dữ liệu hiện tại bằng:"
echo "    $SOURCE"
read -r -p "Tiếp tục? (gõ YES để xác nhận): " CONFIRM
if [ "$CONFIRM" != "YES" ]; then
  echo "· Đã hủy."
  exit 1
fi

mkdir -p "$(dirname "$DB_PATH")"

# Sao lưu bản hiện tại trước khi ghi đè (an toàn)
if [ -f "$DB_PATH" ]; then
  SAFETY="$ROOT/backups/gopchat-truoc-khi-phuc-hoi-$(date +%Y%m%d-%H%M%S).db"
  mkdir -p "$ROOT/backups"
  cp "$DB_PATH" "$SAFETY"
  echo "· Đã giữ bản hiện tại: $SAFETY"
fi

rm -f "$DB_PATH" "$DB_PATH-wal" "$DB_PATH-shm"
cp "$SOURCE" "$DB_PATH"
echo "✓ Đã phục hồi. Khởi động lại ứng dụng: npm start"
