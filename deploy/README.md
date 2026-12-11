# Production deploy (single EC2 + Mongo on AWS)

Low-cost setup for ≤10 users in **us-east-1 (N. Virginia)**:

- One EC2 runs **nginx** (SPA + TLS), **Express API**, and **MongoDB 7** (Docker, auth required)
- Domain: `ops.dropv.com` → Elastic IP (Let’s Encrypt)
- CI: GitHub Actions SSH deploy on push to `main`

```text
Users / website / Stripe → nginx :443 → SPA (apps/web/dist)
                              → /api /uploads /health /s /socket.io → API :4100
API → mongodb://USER:PASS@127.0.0.1:27017/dropv-ops?authSource=dropv-ops
```

---

## Files in this folder

| File | Purpose |
|------|---------|
| `docker-compose.mongo.yml` | Mongo 7, localhost bind, named volume, auth |
| `mongo-init.sh` | Creates app DB user on first volume init |
| `.env.mongo.example` | Mongo root + app credentials template |
| `.env.production.example` | API `.env` template (credentialed `MONGODB_URI`) |
| `nginx-dropv-ops.conf` | SPA + API proxy for `ops.dropv.com` |
| `dropv-ops-api.service` | systemd unit for the API |
| `scripts/bootstrap-ec2.sh` | Install Node 22, nginx, Docker, Certbot, UFW |
| `scripts/setup-app.sh` | First-time Mongo + build + nginx + systemd |
| `scripts/deploy.sh` | Redeploy (used by Actions; preserves env/uploads/mongo) |
| `scripts/backup-mongo.sh` | Credentialed `mongodump` |

---

## Phase 0 — Prerequisites

1. AWS account, region **us-east-1**
2. DNS control for `ops.dropv.com`
3. GitHub repo with Actions enabled
4. Stripe account (webhook after HTTPS) and an SMTP sender (Amazon SES, verified domain)
5. Generate secrets (do not reuse local `.env`):
   - `JWT_SECRET`, `JWT_REFRESH_SECRET`
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SMTP_*`
   - Mongo root + app passwords

---

## Phase 1 — Provision EC2

1. Launch **Ubuntu 22.04 or 24.04**, instance type **t3.small** or **t4g.small**, **30–40 GB gp3**.
2. Attach an **Elastic IP**.
3. Security group:
   - **22** — your IP only
   - **80 / 443** — `0.0.0.0/0`
   - Do **not** open `27017` or `4100`
4. SSH in and bootstrap:

```bash
# After cloning once, or copy the script up:
sudo bash deploy/scripts/bootstrap-ec2.sh
# log out/in so docker group applies
```

5. Clone the repo (first time only):

```bash
sudo mkdir -p /home/ubuntu/dropv-ops
sudo chown "$USER:$USER" /home/ubuntu/dropv-ops
git clone git@github.com:YOUR_ORG/dropv-ops.git /home/ubuntu/dropv-ops
# or HTTPS clone
cd /home/ubuntu/dropv-ops
```

---

## Phase 2 — MongoDB (auth required)

```bash
cd /home/ubuntu/dropv-ops
cp deploy/.env.mongo.example .env.mongo
# edit .env.mongo — strong MONGO_ROOT_* and MONGO_APP_* passwords
```

`MONGO_INITDB_*` creates the root user; `mongo-init.sh` creates app user `dropv_ops` with `readWrite` on `dropv-ops`.

**Important:** Auth users are created only when the data volume is empty. Changing passwords later requires `mongosh` as root, not re-running init.

Start Mongo alone (or use `setup-app.sh` in Phase 3):

```bash
docker compose -f deploy/docker-compose.mongo.yml --env-file .env.mongo up -d
docker ps
```

Port must be `127.0.0.1:27017` only.

---

## Phase 3 — App env, build, nginx, systemd

```bash
cp deploy/.env.production.example .env
# edit .env — set JWT, Stripe, SMTP, CORS, and:
# MONGODB_URI=mongodb://dropv_ops:<URL_ENCODED_PASSWORD>@127.0.0.1:27017/dropv-ops?authSource=dropv-ops
```

`authSource=dropv-ops` matches the app user created in that database. Never use an unauthenticated URI in production.

If you use S3 uploads, set `AWS_S3_BUCKET` / region and prefer an **EC2 instance role** over access keys.

Then:

```bash
bash deploy/scripts/setup-app.sh
```

This starts Mongo, runs `npm ci` + `npm run build`, installs nginx + systemd, and checks `/health`.

DNS: create **A** record `ops.dropv.com` → Elastic IP.

TLS:

```bash
sudo certbot --nginx -d ops.dropv.com
```

Seed once, then rotate seeded passwords:

```bash
cd /home/ubuntu/dropv-ops
npm run seed
```

---

## Phase 4 — Payments & customer emails

Orders come from the dropV website (Stripe Checkout, USD + state sales tax) or are entered manually under **Orders → New order**. Both start at **Order Received** and the customer gets an email at every step (Admin → Customer emails to preview / turn off events and set the ops BCC).

Customer-facing links (delivery time picker and remote signature) are served by the Ops web app at `/p/schedule/:token` and `/p/sign/:token`; set `CUSTOMER_PORTAL_URL` to the public Ops origin. Links expire after `PUBLIC_LINK_TTL_HOURS`.

Set default sales tax per state in **Admin → Sales tax** (each order can override its rate).

### Stripe payment links (unpaid jobs)

On any unpaid job, ops can **Send payment link** (job detail Payment section, or **Pay link** on the jobs list). That creates a Stripe Checkout session and emails the customer.

Required env:

```text
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...
SMTP_HOST=...
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
SMTP_FROM=dropV <noreply@dropv.com>
OPS_WEB_URL=https://ops.dropv.com
```

Webhook URL (event: `checkout.session.completed`):

```text
https://ops.dropv.com/api/v1/integrations/stripe/webhook
```

If SMTP is not configured, the link is still created and returned (ops can copy / open it).

---

## Phase 5 — GitHub Actions

Repo secrets:

| Secret | Example |
|--------|---------|
| `EC2_HOST` | Elastic IP or hostname |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | Private key (full PEM) with access to the host |
| `DEPLOY_PATH` | optional, default `/home/ubuntu/dropv-ops` |

Ensure the server clone can `git fetch` (deploy key or HTTPS with credentials).

Push to `main` runs [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml), which SSHs in and runs `deploy/scripts/deploy.sh`. That script **does not** overwrite `.env`, `.env.mongo`, `uploads/`, or the Mongo volume.

Manual redeploy:

```bash
bash deploy/scripts/deploy.sh
```

---

## Phase 6 — Backups

Daily dump:

```bash
sudo chmod +x /home/ubuntu/dropv-ops/deploy/scripts/backup-mongo.sh
# crontab -e
15 2 * * * /home/ubuntu/dropv-ops/deploy/scripts/backup-mongo.sh >> /var/log/dropv-ops-mongo-backup.log 2>&1
```

Also enable **weekly EBS snapshots** (AWS Backup or Data Lifecycle Manager) for the instance volume.

---

## Short links (`/s/:code`)

`deploy.sh` reloads nginx but does **not** copy `nginx-dropv-ops.conf` onto the host. After the short-links feature is deployed, copy the updated site config so public QR / short URLs 302 through the API instead of falling through to the SPA:

```bash
cd /home/ubuntu/dropv-ops
sudo cp deploy/nginx-dropv-ops.conf /etc/nginx/sites-available/dropv-ops
# If Certbot already added a :443 server block, merge the `location /s/` block
# into that block as well (same proxy headers as /api/).
sudo nginx -t && sudo systemctl reload nginx

# Grant short_links:read/create/delete on existing roles (idempotent $addToSet)
npm run grant:short-link-perms
```

Until nginx is updated, `https://ops.dropv.com/s/CODE` serves the React app and will not redirect.

## Go-live checklist

- [ ] `https://ops.dropv.com` shows login
- [ ] `https://ops.dropv.com/health` OK
- [ ] `https://ops.dropv.com/s/:code` 302s (nginx `/s/` location copied after deploy)
- [ ] Upload / job flows work
- [ ] SPA deep links work (nginx `try_files`)
- [ ] Stripe webhook delivery succeeds (test mode first)
- [ ] A test order emails every step (check Admin → Customer emails previews)
- [ ] `27017` closed to the public; unauthenticated Mongo fails
- [ ] SSH restricted to your IP
- [ ] Credentialed `mongodump` + EBS snapshot scheduled
- [ ] Seeded app passwords rotated; Mongo passwords only on the server

---

## Useful commands

```bash
# API logs
journalctl -u dropv-ops-api -f

# Mongo logs
docker logs -f dropv-ops-mongo

# Restart API
sudo systemctl restart dropv-ops-api

# mongosh as app user
docker compose -f deploy/docker-compose.mongo.yml --env-file .env.mongo exec mongo \
  mongosh -u "$MONGO_APP_USERNAME" -p "$MONGO_APP_PASSWORD" --authenticationDatabase dropv-ops dropv-ops
```

---

## Troubleshooting

### `npm error EACCES ... rmdir '.../node_modules/.bin'` during deploy

Something was previously installed or built with `sudo`, so parts of the tree are owned by `root`
while the deploy runs as the normal user. `npm ci` deletes `node_modules` first and cannot.

```bash
sudo chown -R "$USER:$USER" ~/dropv-ops
```

`deploy/scripts/deploy.sh` now detects foreign ownership and reclaims it before `npm ci`.
Never run `npm ci`, `npm run build`, or `setup-app.sh` with `sudo`.

### 500 on `POST /api/v1/auth/login` from the browser but `curl` works

The browser sends an `Origin` header and `curl` does not. If the origin is not in `CORS_ORIGIN`,
the CORS callback raises an error that surfaces as a masked 500. Add the exact origin
(scheme + host + port, no trailing slash) to `CORS_ORIGIN` in `.env` and restart the API.

### Connecting Compass to production Mongo

Mongo is published on `127.0.0.1:27017` only, so a public host/port will never connect no matter
what security group rules exist. Tunnel instead:

```bash
ssh -i your-key.pem -L 27017:127.0.0.1:27017 ubuntu@<elastic-ip>
# then in Compass:
# mongodb://dropv_ops:<password>@127.0.0.1:27017/dropv-ops?authSource=dropv-ops
```
