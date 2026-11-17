#!/usr/bin/env bash
# Run LOCALLY for every customer storefront release:
#   ./deploy/05-deploy-storefront.sh deploy@<VPS_IP>
# The storefront is served by the same Caddy (web) container as the admin app.
set -Eeuo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TARGET=${1:?Usage: $0 deploy@<VPS_IP>}
REMOTE_DIR=${REMOTE_DIR:-/opt/vikipat}
SSH_KEY=${SSH_KEY:-$HOME/.ssh/contabo_vps}
STOREFRONT_DOMAIN=${STOREFRONT_DOMAIN:-vikipatmediasolutions.com}

ssh_remote() { ssh -i "$SSH_KEY" "$TARGET" "$@"; }

echo "== Syncing repo =="
rsync -az --delete \
  -e "ssh -i ${SSH_KEY}" \
  --exclude .git \
  --exclude node_modules \
  --exclude '*/node_modules' \
  --exclude '*/dist' \
  --exclude '*/dist-demo' \
  --exclude '*.tsbuildinfo' \
  --exclude .env \
  --exclude .env.production \
  --exclude 'apps/api/data' \
  --exclude 'apps/api/uploads' \
  --exclude '.worktrees' \
  --exclude 'video-demos' \
  --exclude 'backups' \
  "$ROOT_DIR/" "${TARGET}:${REMOTE_DIR}/"

echo "== Setting storefront domain in .env.production =="
ssh_remote "cd '${REMOTE_DIR}' && \
  (grep -q '^STOREFRONT_DOMAIN=' .env.production && sed -i 's#^STOREFRONT_DOMAIN=.*#STOREFRONT_DOMAIN=${STOREFRONT_DOMAIN}#' .env.production || echo 'STOREFRONT_DOMAIN=${STOREFRONT_DOMAIN}' >> .env.production) && \
  (grep -q '^STOREFRONT_URL=' .env.production && sed -i 's#^STOREFRONT_URL=.*#STOREFRONT_URL=https://${STOREFRONT_DOMAIN}#' .env.production || echo 'STOREFRONT_URL=https://${STOREFRONT_DOMAIN}' >> .env.production)"

echo "== Building web, restarting web and api (CORS and payment return URL) =="
ssh_remote "cd '${REMOTE_DIR}' && docker compose --env-file .env.production build web && docker compose --env-file .env.production up -d --no-deps web api"

echo "== Health check =="
ok=false
for i in $(seq 1 24); do
  if curl -fsS -o /dev/null "https://${STOREFRONT_DOMAIN}/" 2>&1; then
    ok=true
    break
  fi
  sleep 5
done

if [[ "$ok" != true ]]; then
  echo "Storefront did not come up. Check logs:" >&2
  ssh_remote "cd '${REMOTE_DIR}' && docker compose --env-file .env.production logs --tail=80 web"
  exit 1
fi

ssh_remote "docker image prune -f >/dev/null"

echo
echo "Storefront deployed: https://${STOREFRONT_DOMAIN}"
