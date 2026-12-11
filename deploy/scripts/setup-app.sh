#!/usr/bin/env bash
# First-time app setup on the EC2 host (Mongo + build + nginx + systemd).
# Run from the repo root as the deploy user (e.g. ubuntu), after bootstrap-ec2.sh:
#   cd /home/ubuntu/dropv-ops && bash deploy/scripts/setup-app.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

if [[ ! -f .env.mongo ]]; then
  echo "Missing ${ROOT}/.env.mongo — copy deploy/.env.mongo.example and set strong passwords."
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Missing ${ROOT}/.env — copy deploy/.env.production.example and set production values."
  exit 1
fi

# Ensure MONGODB_URI has credentials
if grep -Eq '^MONGODB_URI=mongodb://[^:]+:[^@]+@' .env; then
  :
else
  echo "MONGODB_URI in .env must include username and password, e.g."
  echo "  mongodb://dropv_ops:SECRET@127.0.0.1:27017/dropv-ops?authSource=dropv-ops"
  exit 1
fi

mkdir -p uploads
chmod 750 uploads || true

echo "==> Starting MongoDB (auth enabled)"
docker compose -f deploy/docker-compose.mongo.yml --env-file .env.mongo up -d

echo "==> Waiting for Mongo healthy"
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

echo "==> npm ci + build"
sudo npm ci
sudo npm run build

echo "==> Installing nginx site"
sudo cp deploy/nginx-dropv-ops.conf /etc/nginx/sites-available/dropv-ops
sudo ln -sf /etc/nginx/sites-available/dropv-ops /etc/nginx/sites-enabled/dropv-ops
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx

echo "==> Installing systemd unit"
# Adjust User= if not ubuntu
DEPLOY_USER="$(whoami)"
TMP_UNIT="$(mktemp)"
sed "s/^User=ubuntu$/User=${DEPLOY_USER}/; s/^Group=ubuntu$/Group=${DEPLOY_USER}/" \
  deploy/dropv-ops-api.service > "$TMP_UNIT"
sudo cp "$TMP_UNIT" /etc/systemd/system/dropv-ops-api.service
rm -f "$TMP_UNIT"
sudo systemctl daemon-reload
sudo systemctl enable --now dropv-ops-api

echo "==> Health check"
sleep 2
curl -fsS "http://127.0.0.1:4100/health" || {
  echo "API health failed. Logs: journalctl -u dropv-ops-api -n 50 --no-pager"
  exit 1
}

echo "==> Setup complete"
echo "Point DNS ops.dropv.com → Elastic IP, then:"
echo "  sudo certbot --nginx -d ops.dropv.com"
echo "Seed once (then rotate seeded passwords):"
echo "  npm run seed"
echo "Stripe webhook (checkout.session.completed):"
echo "  https://ops.dropv.com/api/v1/integrations/stripe/webhook"
