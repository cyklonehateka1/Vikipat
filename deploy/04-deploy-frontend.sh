#!/usr/bin/env bash
# Run LOCALLY for every admin-frontend release:
#   ./deploy/04-deploy-frontend.sh deploy@<VPS_IP>
set -Eeuo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TARGET=${1:?Usage: $0 deploy@<VPS_IP>}
REMOTE_DIR=${REMOTE_DIR:-/opt/vikipat}
SSH_KEY=${SSH_KEY:-$HOME/.ssh/contabo_vps}

ssh_remote() { ssh -i "$SSH_KEY" "$TARGET" "$@"; }

echo "== Syncing repo =="
rsync -az --delete \
  -e "ssh -i ${SSH_KEY}" \
  --exclude .git \
  --exclude node_modules \
  --exclude '*/node_modules' \
  --exclude '*/dist' \
  --exclude '*.tsbuildinfo' \
  --exclude .env \
  --exclude .env.production \
  --exclude 'apps/api/data' \
  --exclude 'apps/api/uploads' \
  --exclude '.worktrees' \
  --exclude 'video-demos' \
  --exclude 'backups' \
  "$ROOT_DIR/" "${TARGET}:${REMOTE_DIR}/"

ADMIN_DOMAIN=$(ssh_remote "grep '^ADMIN_DOMAIN=' '${REMOTE_DIR}/.env.production' | cut -d= -f2-")

echo "== Building and restarting the admin container =="
ssh_remote "cd '${REMOTE_DIR}' && docker compose --env-file .env.production build web && docker compose --env-file .env.production up -d --no-deps web"

echo "== Health check =="
ok=false
for i in $(seq 1 24); do
  if curl -fsS -o /dev/null "https://${ADMIN_DOMAIN}/" 2>&1; then
    ok=true
    break
  fi
  sleep 5
done

if [[ "$ok" != true ]]; then
  echo "Admin site did not come back after rebuild — check logs:" >&2
  ssh_remote "cd '${REMOTE_DIR}' && docker compose --env-file .env.production logs --tail=80 web"
  exit 1
fi

ssh_remote "docker image prune -f >/dev/null"

echo
echo "Frontend deployed: https://${ADMIN_DOMAIN}"
