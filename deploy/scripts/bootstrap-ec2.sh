#!/usr/bin/env bash
# Bootstrap a fresh Ubuntu EC2 for dropv-ops (Node 22, nginx, Docker, Certbot).
# Run as a sudo-capable user (e.g. ubuntu):
#   curl -fsSL ... | bash
#   OR: sudo bash deploy/scripts/bootstrap-ec2.sh
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Re-running with sudo..."
  exec sudo -E bash "$0" "$@"
fi

export DEBIAN_FRONTEND=noninteractive

APP_USER="${SUDO_USER:-ubuntu}"
APP_ROOT="/home/ubuntu/dropv-ops"

echo "==> Updating apt"
apt-get update -y
apt-get upgrade -y

echo "==> Installing base packages"
apt-get install -y ca-certificates curl gnupg git ufw nginx

echo "==> Installing Node.js 22 (NodeSource)"
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v
npm -v

echo "==> Installing Docker Engine + Compose plugin"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
usermod -aG docker "$APP_USER" || true
docker --version
docker compose version

echo "==> Installing Certbot"
apt-get install -y certbot python3-certbot-nginx

echo "==> Creating ${APP_ROOT}"
mkdir -p "${APP_ROOT}/uploads"
chown -R "${APP_USER}:${APP_USER}" "${APP_ROOT}"

echo "==> UFW (SSH + HTTP/HTTPS)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable || true

echo "==> Bootstrap complete"
echo "Next:"
echo "  1. Clone repo into ${APP_ROOT} as ${APP_USER}"
echo "  2. Configure .env and .env.mongo (see deploy/README.md)"
echo "  3. Start Mongo, build app, enable nginx + systemd"
echo "  4. Point ops.dropv.com A record at this Elastic IP, then: certbot --nginx -d ops.dropv.com"
echo "Log out/in (or newgrp docker) so ${APP_USER} can run docker without sudo."
