#!/bin/bash
# Update aplikasi di server produksi. Dijalankan DI SERVER sebagai user rek-ai
# (pemilik /var/www/kolaborasi dan daemon PM2 "kolaborasi") — TANPA sudo.
#
# Kode dikirim dari laptop lewat scripts/push-deploy.sh (folder di server bukan
# repo git). Script itu otomatis menjalankan file ini setelah rsync selesai.
#
# Catatan: jangan pakai "sudo pm2" — itu bicara ke daemon PM2 milik root yang
# kosong, sehingga aplikasi yang sebenarnya tidak ikut di-restart. Jangan pakai
# "sudo npm run build" — .next/ jadi milik root dan aplikasi (rek-ai) gagal baca.
set -euo pipefail

APP_DIR="/var/www/kolaborasi"
PM2_NAME="kolaborasi"

if [ "$(id -u)" -eq 0 ]; then
  echo "Jangan jalankan sebagai root/sudo. Jalankan sebagai rek-ai: bash $APP_DIR/update.sh" >&2
  exit 1
fi

echo "======================================"
echo "  Deploy: $PM2_NAME"
echo "  $(date '+%Y-%m-%d %H:%M:%S')"
echo "======================================"

cd "$APP_DIR"

echo ""
echo "[1/4] Install dependencies..."
npm install --no-audit --no-fund

echo ""
echo "[2/4] Run database migrations..."
node scripts/migrate.js

echo ""
echo "[3/4] Build..."
npm run build

echo ""
echo "[4/4] Reload app (PM2 milik $(whoami))..."
# Cluster 1 instance: reload = restart tanpa memutus koneksi baru yang masuk.
pm2 reload "$PM2_NAME" --update-env

echo ""
echo "======================================"
echo "  Deploy selesai!"
pm2 describe "$PM2_NAME" | grep -E "status|uptime" | head -2
echo "======================================"
