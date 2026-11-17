#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR=${APP_DIR:-/opt/vikipat}
BACKUP_DIR=${BACKUP_DIR:-/opt/vikipat-backups}
KEEP_DAYS=${KEEP_DAYS:-14}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
DATABASE_BACKUP="${BACKUP_DIR}/postgres-${STAMP}.sql.gz"
UPLOAD_BACKUP="${BACKUP_DIR}/uploads-${STAMP}.tar.gz"

mkdir -p "$BACKUP_DIR"
cd "$APP_DIR"
# Read only what we need: sourcing the file breaks on unquoted values like MAIL_FROM.
env_value() { grep -m1 "^$1=" .env.production | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
POSTGRES_USER=$(env_value POSTGRES_USER)
POSTGRES_DB=$(env_value POSTGRES_DB)

docker compose --env-file .env.production exec -T postgres \
  pg_dump --clean --if-exists --no-owner --username "$POSTGRES_USER" "$POSTGRES_DB" \
  | gzip -9 > "$DATABASE_BACKUP"

docker run --rm \
  -v vikipat_gh_api_uploads:/uploads:ro \
  -v "$BACKUP_DIR":/backup \
  alpine:3.22 tar -czf "/backup/uploads-${STAMP}.tar.gz" -C /uploads .

find "$BACKUP_DIR" -type f \( -name 'postgres-*.sql.gz' -o -name 'uploads-*.tar.gz' \) -mtime "+${KEEP_DAYS}" -delete
echo "Backups created: ${DATABASE_BACKUP} and ${UPLOAD_BACKUP}"

BACKUP_EMAIL=${BACKUP_EMAIL:-info@vikipatmediasolutions.com}
RESEND_API_KEY=$(env_value RESEND_API_KEY)
RESEND_API_URL=$(env_value RESEND_API_URL)
MAIL_FROM=$(env_value MAIL_FROM)
PAYLOAD=$(mktemp)
trap 'rm -f "$PAYLOAD"' EXIT
cat > "$PAYLOAD" <<JSON
{"from":"${MAIL_FROM//\"/}","to":["${BACKUP_EMAIL}"],"subject":"Vikipat backup ${STAMP}","text":"Nightly backup attached: database and uploads.",
"attachments":[{"filename":"postgres-${STAMP}.sql.gz","content":"$(base64 -w0 "$DATABASE_BACKUP")"},{"filename":"uploads-${STAMP}.tar.gz","content":"$(base64 -w0 "$UPLOAD_BACKUP")"}]}
JSON
curl -fsS -X POST "${RESEND_API_URL:-https://api.resend.com}/emails" \
  -H "Authorization: Bearer ${RESEND_API_KEY}" -H 'Content-Type: application/json' \
  --data-binary "@$PAYLOAD" > /dev/null
echo "Backup emailed to ${BACKUP_EMAIL}"
