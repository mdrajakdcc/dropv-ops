#!/usr/bin/env bash
# Credentialed mongodump to /home/ubuntu/dropv-ops/backups (keep off the Mongo volume if possible).
# Cron example (daily 02:15):
#   15 2 * * * /home/ubuntu/dropv-ops/deploy/scripts/backup-mongo.sh >> /var/log/dropv-ops-mongo-backup.log 2>&1
set -euo pipefail

ROOT="${DEPLOY_PATH:-/home/ubuntu/dropv-ops}"
cd "$ROOT"

if [[ ! -f .env.mongo ]]; then
  echo "Missing .env.mongo"
  exit 1
fi

# shellcheck disable=SC1091
set -a
source .env.mongo
set +a

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="${ROOT}/backups/mongo-${STAMP}"
mkdir -p "$OUT_DIR"

docker compose -f deploy/docker-compose.mongo.yml --env-file .env.mongo exec -T mongo \
  mongodump \
  -u "${MONGO_APP_USERNAME}" \
  -p "${MONGO_APP_PASSWORD}" \
  --authenticationDatabase "${MONGO_APP_DB:-dropv-ops}" \
  --db "${MONGO_APP_DB:-dropv-ops}" \
  --archive \
  > "${OUT_DIR}/dropv-ops.archive"

gzip -f "${OUT_DIR}/dropv-ops.archive"

# Keep last 14 dumps
ls -1dt "${ROOT}/backups"/mongo-* 2>/dev/null | tail -n +15 | xargs -r rm -rf

echo "Backup written: ${OUT_DIR}/dropv-ops.archive.gz"
echo "Also schedule weekly EBS snapshots of this instance in AWS Console / DLM."
