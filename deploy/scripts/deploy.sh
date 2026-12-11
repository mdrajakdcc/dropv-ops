#!/usr/bin/env bash
# Redeploy app code on the EC2 host (used by GitHub Actions and manual deploys).
# Does NOT touch .env, .env.mongo, uploads/, or the Mongo Docker volume.
set -euo pipefail

ROOT="${DEPLOY_PATH:-/home/ubuntu/dropv-ops}"
cd "$ROOT"

echo "==> Fetching latest code"
if [[ -d .git ]]; then
  git fetch --prune origin
  BRANCH="${DEPLOY_BRANCH:-main}"
  git checkout "$BRANCH"
  git reset --hard "origin/${BRANCH}"
else
  echo "No git repo at ${ROOT}; expected Actions to rsync/clone first."
  exit 1
fi

echo "==> Checking file ownership"
# npm ci removes node_modules; root-owned files (from an earlier sudo run) break it.
DEPLOY_USER="$(id -un)"
if find "$ROOT" -xdev ! -user "$DEPLOY_USER" -print -quit 2>/dev/null | grep -q .; then
  echo "Found files not owned by ${DEPLOY_USER}; taking ownership of ${ROOT}"
  sudo chown -R "${DEPLOY_USER}:$(id -gn)" "$ROOT"
fi

echo "==> Installing deps and building"
npm ci
npm run build

echo "==> Ensuring Mongo is up"
if [[ -f .env.mongo ]]; then
  docker compose -f deploy/docker-compose.mongo.yml --env-file .env.mongo up -d
  for i in $(seq 1 30); do
    if docker inspect --format='{{.State.Health.Status}}' dropv-ops-mongo 2>/dev/null | grep -q healthy; then
      break
    fi
    sleep 2
    if [[ "$i" -eq 30 ]]; then
      echo "Mongo did not become healthy in time. Check: docker logs dropv-ops-mongo"
      exit 1
    fi
  done
fi

echo "==> Restarting API"
sudo systemctl restart dropv-ops-api

# Node only binds :4100 after mongoose.connect(). Type=simple returns as soon as
# the process is spawned, and a just-finished npm build on a small EC2 often
# needs more than 2s before listen().
echo "==> Waiting for API health"
ok=0
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:4100/health" >/dev/null 2>&1; then
    curl -fsS "http://127.0.0.1:4100/health"
    echo
    ok=1
    break
  fi
  sleep 2
done

if [[ "$ok" -ne 1 ]]; then
  echo "API health failed on 127.0.0.1:4100"
  echo "--- systemctl status ---"
  sudo systemctl status dropv-ops-api --no-pager -l || true
  echo "--- journalctl ---"
  sudo journalctl -u dropv-ops-api -n 80 --no-pager || true
  exit 1
fi

echo "==> Reloading nginx (pick up static assets)"
sudo nginx -t && sudo systemctl reload nginx

echo "==> Deploy finished"
