#!/bin/bash
# Kirim kode dari laptop ke server produksi lalu jalankan update.sh di sana.
#
#   bash scripts/push-deploy.sh            # deploy branch yang sedang aktif
#   DRY_RUN=1 bash scripts/push-deploy.sh  # lihat file yang akan berubah saja
#
# Yang TIDAK pernah disentuh di server: .env, node_modules, .next, file
# unggahan (public/uploads), installer Desktop Agent (public/downloads),
# dan source electron-app (tidak dibutuhkan server).
set -euo pipefail

SERVER="${DEPLOY_SERVER:-root@kkpanwar}"   # server kantor, lewat Tailscale SSH
APP_DIR="/var/www/kolaborasi"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

cd "$ROOT"

# Hanya deploy kode yang sudah di-commit, supaya isi server selalu bisa
# ditelusuri ke satu commit.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Ada perubahan yang belum di-commit. Commit dulu sebelum deploy." >&2
  exit 1
fi
COMMIT="$(git rev-parse --short HEAD)"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"

RSYNC_FLAGS=(-az --delete --itemize-changes
  # Ikuti .gitignore: file lokal (setelan editor, kredensial, hasil build)
  # tidak boleh ikut terkirim ke server.
  --filter=':- .gitignore'
  --exclude='.claude/'
  --exclude='.vscode/'
  --exclude='.git/'
  --exclude='.env*'
  --exclude='node_modules/'
  --exclude='.next/'
  --exclude='public/uploads/'
  --exclude='public/downloads/'
  --exclude='electron-app/'
  --exclude='backups/'
  --exclude='docs/secret.md'
  --exclude='CREDENTIALS.txt'
  --exclude='.DS_Store'
)

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "DRY RUN — $BRANCH @ $COMMIT → $SERVER:$APP_DIR"
  rsync "${RSYNC_FLAGS[@]}" --dry-run ./ "$SERVER:$APP_DIR/"
  exit 0
fi

echo "Deploy $BRANCH @ $COMMIT → $SERVER:$APP_DIR"
rsync "${RSYNC_FLAGS[@]}" --partial --timeout=120 -e "ssh -o ServerAliveInterval=15" ./ "$SERVER:$APP_DIR/"
ssh -o ServerAliveInterval=15 "$SERVER" "echo '$BRANCH@$COMMIT $(date -u +%FT%TZ)' > $APP_DIR/DEPLOYED_VERSION && bash $APP_DIR/update.sh"
