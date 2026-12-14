#!/usr/bin/env bash
# ==========================================================
# GopChat – Sao lưu cơ sở dữ liệu
# Cách dùng:
#   bash scripts/backup.sh                 # lưu vào ./backups
#   BACKUP_DIR=/mnt/usb/gopchat bash scripts/backup.sh
#   RSYNC_TARGET=user@nas:/volume1/backup/gopchat bash scripts/backup.sh
# ==========================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_PATH="${DB_PATH:-$ROOT/data/gopchat.db}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/gopchat-$STAMP.db"

mkdir -p "$BACKUP_DIR"

if [ ! -f "$DB_PATH" ]; then
  echo "✗ Không tìm thấy cơ sở dữ liệu: $DB_PATH" >&2
  exit 1
fi

echo "· Đang sao lưu $DB_PATH"
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".backup '$TARGET'"
else
  # WAL checkpoint trước khi copy để bản sao nhất quán
  if command -v node >/dev/null 2>&1; then
    node -e "
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(process.env.DB_PATH);
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      db.close();
    "
  fi
  cp "$DB_PATH" "$TARGET"
fi

SIZE="$(du -h "$TARGET" | cut -f1)"
echo "✓ Đã tạo: $TARGET ($SIZE)"

# Xoá bản sao lưu cũ hơn $KEEP_DAYS ngày
find "$BACKUP_DIR" -name 'gopchat-*.db' -type f -mtime "+$KEEP_DAYS" -print -delete | while read -r f; do
  echo "· Đã xoá bản cũ: $(basename "$f")"
done

# Đồng bộ sang thiết bị khác (khuyến nghị: KHÔNG để bản sao duy nhất trên cùng NAS)
if [ -n "${RSYNC_TARGET:-}" ]; then
  echo "· Đang đồng bộ sang $RSYNC_TARGET"
  if command -v rsync >/dev/null 2>&1; then
    rsync -az --delete --include='gopchat-*.db' --exclude='*' "$BACKUP_DIR/" "$RSYNC_TARGET/"
  else
    echo "! Máy chưa có rsync, bỏ qua bước đồng bộ." >&2
  fi
fi

echo "✓ Sao lưu hoàn tất lúc $(date '+%d/%m/%Y %H:%M:%S')"
