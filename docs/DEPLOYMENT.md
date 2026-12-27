# Deployment Guide

Toudai runs from a single TypeScript codebase on **Cloudflare Workers + D1 Free Tier**, **standalone Node.js 22+**, or **Docker Compose**.

## Option A: Cloudflare Workers + D1 Free Tier ($0/month)

Recommended for production: runs at the Cloudflare edge outside the servers you monitor, with built-in Cron Triggers and managed SQLite (D1).

### 1. Create the D1 database and apply migrations

```bash
git clone https://github.com/laranjeirajulianoo/toudai.git
cd toudai
pnpm install
npx wrangler d1 create toudai-db
```

Paste the returned `database_id` into `wrangler.toml` (keeping `binding = "DB"`), then apply all schema migrations remotely:

```bash
pnpm run db:migrate:remote
```

### 2. Deploy the Worker and configure secrets

```bash
pnpm run deploy
openssl rand -base64 36   # copy the generated token
npx wrangler secret put ADMIN_TOKEN
```

*(Recommended if you store custom HTTP auth headers)* Set a dedicated AES-256-GCM encryption key:

```bash
openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY
```

### 3. Attach a custom domain (optional)

1. In **Cloudflare Dashboard → Workers & Pages → toudai → Settings → Domains & Routes**, add your custom domain (e.g., `status.yourdomain.com`).
2. Optionally set `workers_dev = false` in your local `wrangler.toml` to disable the default `*.workers.dev` hostname.

### Upgrading an existing deployment

```bash
git pull origin main
pnpm install
pnpm run db:migrate:remote
pnpm run deploy
```

> **Tip:** Never commit your real `database_id` or `.dev.vars` to a public fork — keep `local-dev-placeholder` in tracked `wrangler.toml` or deploy with a separate config file.

## Option B: Standalone Node.js 22+ (Zero External Database)

Uses Node.js's built-in `node:sqlite` (`>= 22.13`, Node 24 LTS recommended) and an internal cron scheduler in a single ~200 KB bundle:

```bash
pnpm install
pnpm run build:node
ADMIN_TOKEN="$(openssl rand -base64 36)" pnpm run start:node
```

### Running as a `systemd` service

```ini
# /etc/systemd/system/toudai.service
[Unit]
Description=Toudai Uptime & Heartbeat Monitor
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=toudai
WorkingDirectory=/opt/toudai
Environment=PORT=8787
Environment=HOST=127.0.0.1
Environment=DB_PATH=/var/lib/toudai/toudai.sqlite
EnvironmentFile=/etc/toudai.env
ExecStart=/usr/bin/node /opt/toudai/dist/server-node.mjs
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

## Option C: Docker / Docker Compose (Hardened Self-Hosted)

Prebuilt multi-arch images (`linux/amd64` and `linux/arm64`) are published to GitHub Container Registry on every `main` update and `v*` release. The container runs on Node.js Alpine as non-root `USER node` with a built-in `HEALTHCHECK`:

```bash
docker run -d --name toudai --restart unless-stopped \
  -p 8787:8787 \
  -v toudai_data:/data \
  -e ADMIN_TOKEN="$(openssl rand -base64 36)" \
  --read-only --tmpfs /tmp --security-opt no-new-privileges:true \
  ghcr.io/laranjeirajulianoo/toudai:latest
```

Or build locally with Docker Compose:

```bash
ADMIN_TOKEN="$(openssl rand -base64 36)" docker compose up -d --build
```

### Reverse proxy with Caddy (automatic HTTPS)

```caddyfile
status.yourdomain.com {
  reverse_proxy 127.0.0.1:8787
}
```

### Reverse proxy with Nginx

```nginx
server {
  listen 443 ssl http2;
  server_name status.yourdomain.com;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## Peer Federation (Zero-Cost Multi-Vantage & Watchdog)

Run two independent Toudai instances (for example, **Cloudflare Workers** + **Docker on a homelab or separate VPS**) to eliminate single-point-of-failure blind spots with zero extra infrastructure:

1. **Mutual watchdog (`PEER_HEARTBEAT_URL`):** Create a Heartbeat monitor on Instance B and set `PEER_HEARTBEAT_URL=https://instance-b.example.com/api/ping/<TOKEN>` on Instance A (and vice versa). Each cron cycle pings the peer; if Cloudflare or your VPS goes down completely, the surviving instance alerts you.
2. **Quorum down-verification (`PEER_VERIFY_URL` + `PEER_VERIFY_TOKEN`):** Set the same high-entropy `PEER_VERIFY_TOKEN` on both instances and point each instance's `PEER_VERIFY_URL` to the other's `https://<peer>/api/peer/probe`. Before opening a `DOWN` incident, Toudai asks the peer to probe the target URL:
   - If the peer reports `UP`, the alert is suppressed and logged as `Regional failure (peer reports UP)`.
   - If the peer confirms `DOWN` — or is unreachable/times out — Toudai fails open and alerts normally.

Both features are 100% opt-in; when `PEER_VERIFY_TOKEN` is unset, `POST /api/peer/probe` returns `404`.

## Environment Variables Reference

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ADMIN_TOKEN` | *(required)* | High-entropy secret used for `/admin` login and `Bearer` API auth |
| `ENCRYPTION_KEY` | falls back to `ADMIN_TOKEN` | Dedicated secret for AES-256-GCM encryption of custom monitor headers |
| `ENCRYPTION_KEY_PREVIOUS` | *(unset)* | Previous encryption key accepted during zero-downtime key rotation |
| `CF_ACCESS_TEAM_DOMAIN` | *(unset)* | Cloudflare Zero Trust team domain for RS256 JWT SSO |
| `CF_ACCESS_AUD` | *(unset)* | Cloudflare Access Application Audience (AUD) tag |
| `SITE_TITLE` | `Toudai Status` | Default status page title (overridable live in `/admin → Appearance`) |
| `HIDE_ADMIN_LINK` | `0` | Set to `1` to hide the `/admin` icon on the public status page |
| `MAX_CHECKS_PER_CRON` | `25` | Max due HTTP monitors checked per cron run (`1–40`, free-tier safe) |
| `SSL_WARN_DAYS` | `14` | Days before certificate expiry to trigger an `ssl_expiring` alert |
| `HISTORY_RETENTION_DAYS` | `30` | Days of `check_logs` kept before automatic cron pruning |
| `INCIDENT_RETENTION_DAYS` | `90` | Days of resolved `incidents` kept before automatic pruning |
| `ALERT_REPEAT_MINUTES` | `60` | Minutes between `STILL DOWN` reminders (`0` disables) |
| `COMPACT_LOG_INTERVAL_SEC` | `0` *(log all)* | When set (`60–3600`), writes routine `UP` `check_logs` at most once per bucket to stretch D1 Free Tier writes |
| `HEARTBEAT_REQUIRE_POST` | `0` | Set to `1` to reject `GET`/`HEAD` heartbeat pings with `405`; `POST` only (token via path, `Authorization: Bearer`, or `X-Ping-Token` header) |
| `LOCALE` | `en` | UI language for the admin and public status page: `en`, `pt-BR` or `es` (see [Adding a language](#adding-a-language)); unknown values fall back to English |
| `PEER_HEARTBEAT_URL` | *(unset)* | Optional peer `/api/ping/:token` URL pinged at the end of every cron cycle |
| `PEER_VERIFY_URL` | *(unset)* | Optional peer `/api/peer/probe` URL queried before declaring a monitor `DOWN` |
| `PEER_VERIFY_TOKEN` | *(unset)* | Shared Bearer secret enabling `POST /api/peer/probe` and peer down-verification |
| `PORT` / `HOST` / `DB_PATH` | `8787` / `0.0.0.0` / `./data/toudai.sqlite` | Node.js & Docker standalone server settings |


## Heartbeat ping forms

A heartbeat monitor accepts its token in three forms:

```bash
# Path form (simplest; token appears in proxy/access logs)
curl -fsS -m 10 https://status.example.com/api/ping/<TOKEN>

# Header form (token stays out of URLs and logs) — preferred
curl -fsS -m 10 -X POST https://status.example.com/api/ping -H "X-Ping-Token: <TOKEN>"
curl -fsS -m 10 -X POST https://status.example.com/api/ping -H "Authorization: Bearer <TOKEN>"
```

By default `GET`/`HEAD` pings work for compatibility with simple cron setups.
Set `HEARTBEAT_REQUIRE_POST=1` to reject them with `405`, so link previews,
scanners or browser prefetches cannot fake a job run.

## Structured logs & audit trail

The check cycle emits single-line JSON logs to stdout (Workers Logs / `wrangler
tail` on Cloudflare, container stdout on Docker): `check_cycle_start`,
`check_cycle_finish` (with counts and `duration_ms`), `monitor_transition`,
`alert_dispatch` and `alert_queue_retry`. Successful checks are not logged.

Admin mutations (monitor/channel create, update, pause, silence, delete,
config import, delivery retry) are recorded in the `audit_log` table and
readable at `GET /api/admin/audit-log` (admin auth, paginated). Entries hold
action, target and a minimal secret-free detail — never tokens or webhook
URLs — and are pruned with the incident retention window.

## Adding a language

The UI language is selected with the `LOCALE` variable (`en` by default;
`pt-BR` and `es` ship built in). Values are matched case-insensitively,
`_` counts as `-`, and a bare or unregistered-region language resolves to
the registered locale for that language when there is exactly one
(`pt` → `pt-BR`, `es-ES` → `es`). Anything unknown falls back to English.

Locales live in `src/i18n/`, one dictionary module per language, registered
in `src/i18n/index.ts`. English (`src/i18n/en.ts`) is the source dictionary:
its keys define the message contract. To add a language:

1. Create `src/i18n/<code>.ts` exporting a dictionary typed
   `satisfies PartialMessages` (import the type from `./en.js`). Translate
   as many keys as you can — omitted keys automatically fall back to
   English, and unknown keys are a type error. Keep `{placeholder}` tokens
   intact; they are filled in at render time.
2. Register it in `localeRegistry` in `src/i18n/index.ts` with a display
   label, e.g. `fr: { label: "Français", messages: fr }`.

That is all: the `Locale` type, `resolveLocale` validation and both pages
(admin and public status) pick the new language up from the registry, and
`LOCALE=<code>` starts serving it.
