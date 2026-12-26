# FlareWatch

Zero-VPS, Cloudflare Free-Tier **Uptime, Heartbeat (Dead-Man's Switch) & SSL Monitor** with a built-in Web Admin UI, Public Status Page, custom themes/branding, and multi-channel webhooks (Discord, Slack, Generic). Also runs standalone outside Cloudflare on **Node 22 + native SQLite** or **Docker**.

## Highlights

- **Zero VPS / $0 Free Tier:** Runs on Cloudflare Workers + Cron Triggers + D1, or standalone on Node 22 / Docker.
- **Web Admin UI (`/admin`):** Manage HTTP/HTTPS & Heartbeat monitors, multi-channel alert webhooks, custom branding, and themes live in the database without redeploying.
- **Push / Heartbeat Monitors (`/api/ping/:token`):** Monitor cron jobs, backups, or external servers ("who watches the watcher?").
- **SSL Expiry Alerts:** Checks HTTPS certificate expiry via CT logs (cached 24h per domain) and alerts before certificates expire.
- **Free-Tier Safe:** Bounded cron concurrency, 5s status micro-cache with single-flight coalescing, covering SQLite/D1 indexes, and automatic log pruning.

## Quick Local Dev (Cloudflare Wrangler)

```bash
pnpm install
echo "ADMIN_TOKEN=$(openssl rand -base64 36)" > .dev.vars
pnpm run db:migrate:local
pnpm run dev
```

Open `http://localhost:8787/` (Public Status Page) and `http://localhost:8787/admin` (Admin Dashboard).

## Standalone Node 22 or Docker (Outside Cloudflare)

Run locally or on any VPS with zero external database (uses Node 22 built-in `node:sqlite`):

```bash
pnpm install
pnpm run build:node
ADMIN_TOKEN="$(openssl rand -base64 36)" pnpm run start:node
```

Or with Docker Compose (hardened non-root, `read_only` rootfs, built-in `HEALTHCHECK`):

```bash
ADMIN_TOKEN="$(openssl rand -base64 36)" docker compose up -d --build
```

## Deploy to Cloudflare Free Tier

```bash
npx wrangler d1 create flarewatch-db
# paste the returned database_id into wrangler.toml
pnpm run db:migrate:remote
openssl rand -base64 36   # copy the generated token
npx wrangler secret put ADMIN_TOKEN
pnpm run deploy
```

## Secure Admin Access

FlareWatch protects `/admin` and `/api/admin/*` with defense-in-depth:

1. **Strong `ADMIN_TOKEN`:** Always generate a high-entropy secret (`openssl rand -base64 36`). Never commit `.dev.vars` or tokens to Git.
2. **Signed Sessions (No Raw Token in Cookies):** `POST /api/admin/login` issues an HMAC-SHA256 signed session cookie (`HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS, 12h TTL). Rotating `ADMIN_TOKEN` immediately invalidates every active session.
3. **Brute-Force Rate Limiting:** Failed logins are tracked per client IP in D1/SQLite (`5` failed attempts lock out that IP for `15` minutes with HTTP `429` + `Retry-After`).
4. **Recommended Perimeter — Cloudflare Access (Free Tier, up to 50 users):**
   Put **Cloudflare Zero Trust → Access → Applications** in front of your custom domain paths:
   - Protect `/admin` and `/api/admin/*` with an **Allow** policy restricted to your email (One-Time PIN, Google, or GitHub SSO).
   - Leave `/`, `/api/status`, and `/api/ping/*` unprotected so your public status page and heartbeat pings keep working.
   - **Optional seamless SSO (skip the second login prompt):** set `CF_ACCESS_TEAM_DOMAIN` (e.g. `myteam.cloudflareaccess.com`) and `CF_ACCESS_AUD` (Application Audience Tag) as Worker variables/secrets. FlareWatch verifies the `Cf-Access-Jwt-Assertion` RS256 JWT via WebCrypto against your team's JWKS.
5. **Hide `/admin` Link on Public Page:** Toggle **"Hide `/admin` icon on the public status page"** under **Admin → Appearance**, or set `HIDE_ADMIN_LINK=1`. The `/admin` route stays accessible directly by URL.
6. **Self-Hosted / Docker Perimeter:** Put Caddy/Nginx with HTTPS and Forward Auth (Authelia, Authentik, `oauth2-proxy`) in front of FlareWatch, or restrict `/admin` to your private network (Tailscale / Cloudflare Tunnel).

## Architecture Decisions (ADRs)

Key engineering trade-offs are documented under [`docs/adr/`](docs/adr/):
- [ADR-0001](docs/adr/0001-dual-runtime-hono-sqlite.md): Dual-runtime TypeScript + Hono (Cloudflare Workers + Node 22 SQLite)
- [ADR-0002](docs/adr/0002-layered-admin-auth.md): Layered Admin Auth (HMAC sessions, rate limit, optional Cloudflare Access SSO)
- [ADR-0003](docs/adr/0003-build-time-and-d1-themes.md): Build-time presets + runtime D1 custom themes

## Verification & Quality Gates

```bash
pnpm run verify       # typecheck + biome lint + dependency-cruiser + knip + unit tests
pnpm run test:stress  # concurrency & DB stress suite (in-memory SQLite)
pnpm run bench:http   # real HTTP load benchmark (autocannon over TCP + isolated SQLite)
pnpm run ui:audit     # Playwright + axe WCAG 2.1 AA + 4-viewport overflow audit
```
