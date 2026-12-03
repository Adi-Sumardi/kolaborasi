#!/bin/bash
# Update aplikasi di server produksi (server kantor kkpanwar, sejak Des 2026).
# Dijalankan DI SERVER sebagai root — dipanggil otomatis oleh
# scripts/push-deploy.sh setelah rsync selesai.
#
# Build dijalankan sebagai user `kolaborasi` (pemilik /var/www/kolaborasi),
# lalu service systemd `kolaborasi` di-restart. Tidak memakai PM2.
set -euo pipefail

APP_DIR="/var/www/kolaborasi"
APP_USER="kolaborasi"
SERVICE="kolaborasi"

if [ "$(id -u)" -ne 0 ]; then
  echo "Jalankan sebagai root: bash $APP_DIR/update.sh" >&2
  exit 1
fi

echo "======================================"
echo "  Deploy: $SERVICE"
echo "  $(date '+%Y-%m-%d %H:%M:%S')"
echo "======================================"

chown -R "$APP_USER:$APP_USER" "$APP_DIR"

as_app() { sudo -u "$APP_USER" -H bash -lc "cd $APP_DIR && $*"; }

echo ""
echo "[1/4] Install dependencies..."
as_app "npm ci --no-audit --no-fund"

echo ""
echo "[2/4] Run database migrations..."
as_app "node scripts/migrate.js"

echo ""
echo "[3/4] Build..."
as_app "npm run build"

echo ""
echo "[4/4] Restart service..."
# Satu proses saja (state monitor layar & Socket.IO ada di memori proses)
systemctl restart "$SERVICE"
sleep 8

echo ""
echo "======================================"
echo "  Deploy selesai!"
systemctl is-active "$SERVICE"
curl -s -o /dev/null -w "  health: %{http_code}\n" http://127.0.0.1:3001/api/health
echo "======================================"
