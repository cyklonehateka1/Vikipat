#!/usr/bin/env bash
# Run once, LOCALLY (not on the VPS), after 01-provision-vps.sh and after
# you've confirmed key-based login works:
#   ssh -i ~/.ssh/contabo_vps deploy@<VPS_IP>
#
# Then from this machine:
#   ./deploy/02-setup-app.sh deploy@<VPS_IP>
#
# Rsyncs the repo to the VPS, wires up DNS/SSL (via Caddy's automatic
# HTTPS) and the database, and brings the stack up. Safe to re-run — it
# skips steps that are already done.
set -Eeuo pipefail

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TARGET=${1:?Usage: $0 deploy@<VPS_IP>}
REMOTE_DIR=${REMOTE_DIR:-/opt/vikipat}
SSH_KEY=${SSH_KEY:-$HOME/.ssh/contabo_vps}
API_DOMAIN=${API_DOMAIN:-api.vikipatmediasolutions.com}
ADMIN_DOMAIN=${ADMIN_DOMAIN:-admin.vikipatmediasolutions.com}
ADMIN_EMAIL=${ADMIN_EMAIL:-info@vikipatmediasolutions.com}

ssh_remote() { ssh -i "$SSH_KEY" "$TARGET" "$@"; }

echo "== Syncing repo to ${TARGET}:${REMOTE_DIR} =="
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

echo "== DNS check (best-effort) =="
PUBLIC_IP=$(ssh_remote 'curl -fsS4 ifconfig.me || curl -fsS4 icanhazip.com')
for domain in "$API_DOMAIN" "$ADMIN_DOMAIN"; do
  resolved=$(dig +short "$domain" @1.1.1.1 | tail -n1 || true)
  if [[ "$resolved" == "$PUBLIC_IP" ]]; then
    echo "  $domain -> $resolved (ok)"
  else
    echo "  $domain -> '${resolved:-<none>}' (expected ${PUBLIC_IP})"
  fi
done

echo "== Environment file =="
ssh_remote "mkdir -p '${REMOTE_DIR}' && cd '${REMOTE_DIR}' && test -e .env.production" && {
  echo ".env.production already exists on the VPS, leaving it as-is."
} || {
  ADMIN_PASSWORD=$(openssl rand -base64 24 | tr -d '\n')
  JWT_SECRET=$(openssl rand -hex 64)
  TRACKING_OTP_SECRET=$(openssl rand -hex 32)
  POSTGRES_PASSWORD=$(openssl rand -hex 32)

  ENV_CONTENT=$(cat <<EOF
API_DOMAIN=${API_DOMAIN}
ADMIN_DOMAIN=${ADMIN_DOMAIN}
ADMIN_EMAIL=${ADMIN_EMAIL}
ADMIN_PASSWORD=${ADMIN_PASSWORD}
ADMIN_PUBLIC_URL=https://${ADMIN_DOMAIN}
JWT_SECRET=${JWT_SECRET}
TRACKING_OTP_SECRET=${TRACKING_OTP_SECRET}
POSTGRES_USER=vikipat
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_DB=vikipat

# Cloudflare R2 (S3-compatible). Fill these in before continuing — media
# uploads silently fall back to local disk until they're set.
S3_ENDPOINT=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_BUCKET=
S3_PUBLIC_URL=
S3_REGION=auto

# Transactional email via Resend (password resets, order notices) —
# the app does NOT use SMTP. Leave blank until wired up.
RESEND_API_KEY=
RESEND_API_URL=
MAIL_FROM=Vikipat <info@vikipatmediasolutions.com>
PAYSTACK_SECRET_KEY=
WHATSAPP_API_URL=
WHATSAPP_ACCESS_TOKEN=

# Text messages (Arkesel by default). Sender ID is up to 11 characters and
# must be registered with the provider. Leave the key blank to turn SMS off.
SMS_API_KEY=
SMS_API_URL=
SMS_SENDER_ID=Vikipat

# No public storefront yet — placeholder so the API doesn't crash building
# its Paystack callback link. Point this at the real storefront when it exists.
STOREFRONT_URL=https://${ADMIN_DOMAIN}
EOF
)
  ssh_remote "cat > '${REMOTE_DIR}/.env.production' && chmod 600 '${REMOTE_DIR}/.env.production'" <<< "$ENV_CONTENT"

  echo
  echo "Generated .env.production on the VPS. Initial admin login:"
  echo "  email:    ${ADMIN_EMAIL}"
  echo "  password: ${ADMIN_PASSWORD}"
  echo "Save that password now — you'll be forced to change it at first login."
}

echo
echo "============================================================"
echo "Fill in the S3_* (Cloudflare R2) values in"
echo "${TARGET}:${REMOTE_DIR}/.env.production before bringing the stack up:"
echo "  ssh -i ${SSH_KEY} ${TARGET} 'nano ${REMOTE_DIR}/.env.production'"
echo "============================================================"
read -r -p "Press Enter once the R2 credentials are saved: " _

echo "== Bringing the stack up =="
ssh_remote "cd '${REMOTE_DIR}' && docker compose --env-file .env.production up -d --build --remove-orphans && docker compose --env-file .env.production ps"

echo "== Waiting for health =="
for i in $(seq 1 30); do
  if curl -fsS "https://${API_DOMAIN}/api/health" >/dev/null 2>&1; then
    echo "API is up: https://${API_DOMAIN}/api/health"
    break
  fi
  sleep 5
done
for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "https://${ADMIN_DOMAIN}/" 2>&1; then
    echo "Admin is up: https://${ADMIN_DOMAIN}"
    break
  fi
  sleep 5
done

echo
echo "Setup complete. Use deploy/03-deploy-backend.sh and"
echo "deploy/04-deploy-frontend.sh for every subsequent release."
