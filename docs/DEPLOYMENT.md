# Deployment Guide

FlareWatch runs from a single codebase on **Cloudflare Workers Free Tier**, **standalone Node.js (22+)**, or **Docker**.

## Option A: Cloudflare Workers Free Tier (Recommended, $0/month)

1. Install dependencies and create your D1 database:
   ```bash
   pnpm install
   npx wrangler d1 create flarewatch-db
   ```
2. Paste the returned `database_id` into `wrangler.toml` (keep `binding = "DB"`).
3. Apply migrations remotely:
   ```bash
   pnpm run db:migrate:remote
   ```
4. Deploy the Worker and set a strong `ADMIN_TOKEN`:
   ```bash
   pnpm run deploy
   openssl rand -base64 36   # copy the generated token
   npx wrangler secret put ADMIN_TOKEN
   ```
5. *(Optional)* Attach a custom domain (e.g. `status.yourdomain.com`) in **Workers & Pages → flarewatch → Settings → Domains & Routes**, and set `workers_dev = false` in `wrangler.toml` to disable the default `*.workers.dev` URL.

## Option B: Standalone Node.js (No External Database)

Uses Node.js built-in `node:sqlite` (Node 22.13+, current LTS recommended) and an internal cron scheduler:

```bash
pnpm install
pnpm run build:node
ADMIN_TOKEN="$(openssl rand -base64 36)" pnpm run start:node
```

Environment variables (see `.env.example`): `PORT` (default `8787`), `HOST` (`0.0.0.0`), `DB_PATH` (`./data/flarewatch.sqlite`), `CRON_INTERVAL_MS` (`60000`).

## Option C: Docker Compose (Self-Hosted)

The image runs on Node.js Alpine LTS (see `Dockerfile`) as non-root `USER node` with `read_only` rootfs and a built-in `HEALTHCHECK`:

```bash
ADMIN_TOKEN="$(openssl rand -base64 36)" docker compose up -d --build
```

Put Caddy, Nginx, or a Cloudflare Tunnel in front of port `8787` to terminate HTTPS.
