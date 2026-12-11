# dropV Ops

Internal operations platform for dropV smart parcel boxes (US market, USD, state sales tax).

Order flow (single source of truth: `packages/shared/src/jobFlow.ts`):

1. **Order Received** — website (Stripe) or manual order (Orders → New order)
2. **Order Confirmed** — payment confirmed or approved
3. **Mechanical** → 4. **Hardware** → 5. **Software** — box preparation checklists, each by its own role
6. **Box Ready** — staff propose delivery windows; customer picks one by email link (or staff confirm by phone)
7. **Delivery Scheduled** → 8. **Out for Delivery** — driver, carrier/tracking, failed attempts send it back to Box Ready
9. **Delivered** — customer signs & acknowledges remotely by email link
10. **Completed** — signed receipt emailed

The customer gets a branded email at every step (Admin → Customer emails).

## Stack

- **Monorepo**: npm workspaces
- **API**: Express + TypeScript + Mongoose (`apps/api`) — module layout mirrors dcd-warehouse
- **Web**: React + Vite + TypeScript (`apps/web`) — responsive, phone-friendly
- **Shared**: permissions, enums (`packages/shared`)

## Quick start

```bash
# MongoDB (Docker)
docker compose up -d

npm install
cp .env.example .env   # if needed
npm run seed
npm run dev:api        # http://localhost:4100
npm run dev:web        # http://localhost:5173
npm run dev:desktop    # dropV Chat Electron (needs API + web running)
```

## Desktop app — TeemBOOK (Windows + macOS)

`apps/desktop` is an Electron app named **TeemBOOK**. It loads Chat and the company feed from the same dropV Ops site.

- Dev: `npm run dev:api` + `npm run dev:web` + `npm run dev:desktop` → `http://localhost:5173/feeds`
- Packaged: loads `https://ops.dropv.com/feeds`
- Installers (desktop shortcut + start at login): `npm run build:installer:win` or `build:installer:mac`
- Output: **[installer/](installer/)** — `TeemBOOK-Setup-1.0.0-win.exe` / `TeemBOOK-1.0.0-mac.dmg`

See **[installer/README.md](installer/README.md)** and **[apps/desktop/README.md](apps/desktop/README.md)**.

## Production (AWS)

Single EC2 in us-east-1 (nginx + API + Docker Mongo with auth) at `ops.dropv.com`.  
See **[deploy/README.md](deploy/README.md)** for bootstrap, env, TLS, Stripe webhook, backups, and GitHub Actions.

### Seeded logins (password `Admin@12345`)

| Email | Role |
|-------|------|
| admin@dropv.com | admin |
| salesmgr@dropv.com | sales_manager |
| csr@dropv.com | csr |
| mechanical@dropv.com | mechanical_technician |
| hardware@dropv.com | hardware_engineer |
| software@dropv.com | software_engineer |
| delivery@dropv.com | delivery_manager |
| driver@dropv.com | driver |
| support@dropv.com | support |
| viewer@dropv.com | viewer |

Passwords are stored (bcrypt) and checked in the Ops database — there is no external auth dependency.

## Integrations

- **Stripe** (USD): website checkout adds a state sales-tax line; `POST /api/v1/integrations/stripe/webhook` (`checkout.session.completed` → mark paid)
  - Unpaid orders: **Send payment link** (Stripe Checkout emailed to customer) via order detail / orders list
  - After pay → customer lands on `/success-payment` (set `OPS_WEB_URL=https://ops.dropv.com`)
- **Customer emails** (SMTP): one per step, logged per order (`/api/v1/email/logs`), previews at `/api/v1/email/previews/:event`
- **Customer links**: `/p/schedule/:token` (pick delivery time) and `/p/sign/:token` (remote signature) — API under `/api/v1/public/portal`
- **DROPV-BACKEND**: box provisioning in the Software step (`DEVICE_BACKEND_*` env)
- **Products & colours**: leads and manual orders use products from the Ops **Products** section; RAL colours come from the Ops catalog (`GET /api/v1/catalog/ral-colors`)
- **AWS S3 uploads**: browser → private bucket via signed PUT; downloads via signed GET

### S3 uploads

New photos/documents use a private S3 bucket (legacy files under `UPLOAD_DIR` remain readable at `/uploads`).

Required env:

| Variable | Purpose |
|----------|---------|
| `AWS_REGION` | Bucket region |
| `AWS_S3_BUCKET` | Private bucket name |
| `AWS_S3_UPLOAD_PRESIGN_EXPIRES_SEC` | Optional PUT URL TTL (default 300) |
| `AWS_S3_DOWNLOAD_PRESIGN_EXPIRES_SEC` | Optional GET URL TTL (default 900) |

Credentials come from the default AWS chain (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`, profile, or task role).

Bucket CORS (allow the web origin to PUT):

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedOrigins": ["http://localhost:5173"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

Flow: `POST /api/v1/uploads/presign` → browser `PUT` to the signed URL → `POST /api/v1/uploads/:id/complete`. List (`GET /api/v1/uploads`) returns short-lived signed download URLs in `path` for S3 objects.

## API

Base path: `/api/v1` — health: `GET /health`
