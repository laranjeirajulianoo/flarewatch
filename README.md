<p align="center">
  <img src="assets/brand/logo-mark.svg" width="88" height="88" alt="Toudai logo" />
</p>

<h1 align="center">Toudai</h1>

<p align="center">
  Zero-VPS, Cloudflare Free-Tier <strong>Uptime, Heartbeat (Dead-Man's Switch) &amp; SSL Expiry Monitor</strong><br />
  with a live Web Admin UI, public status page, custom themes, and multi-channel webhook alerts.
</p>

<p align="center">
  <a href="https://status.laranjeira.blog"><strong>Live Demo (status.laranjeira.blog)</strong></a> ·
  <a href="https://laranjeirajulianoo.github.io/toudai/"><strong>Interactive Overview &amp; Theme Preview</strong></a> ·
  <a href="docs/DEPLOYMENT.md">Deployment</a> ·
  <a href="docs/USE_CASES.md">Recipes</a> ·
  <a href="docs/THEMING.md">Theming</a> ·
  <a href="docs/SECURITY_AUTH.md">Security</a> ·
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/laranjeirajulianoo/toudai"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare" /></a>
</p>

<p align="center">
  <sub>Or run anywhere with Docker (<code>linux/amd64</code> &amp; <code>linux/arm64</code>):</sub>
</p>

```bash
docker run -d --name toudai --restart unless-stopped -p 8787:8787 -v toudai_data:/data \
  -e ADMIN_TOKEN="$(openssl rand -base64 36)" \
  --read-only --tmpfs /tmp --security-opt no-new-privileges:true \
  ghcr.io/laranjeirajulianoo/toudai:latest
```

---

<p align="center">
  <img src="assets/screenshots/status-page.png" alt="Toudai public status page showing HTTP and Heartbeat uptime strips, SSL warning badge, and recent resolved incident" width="100%" />
</p>

<p align="center">
  <img src="assets/screenshots/admin-detail.png" alt="Toudai admin monitor detail view with 24h uptime KPI, P95/P99 latency chart, MTTR, SSL certificate status, and raw check logs" width="100%" />
</p>

---

Runs from the same TypeScript codebase on **Cloudflare Workers + D1**, standalone **Node.js 22+ (native SQLite)**, or **Docker**.

## Honest Comparison

| | **Toudai** | **Uptime Kuma** | **Upptime** | **Healthchecks.io** |
| :--- | :--- | :--- | :--- | :--- |
| **Hosting & cost** | **\$0 Cloudflare Free Tier** (no VPS) or self-hosted Node/Docker | Requires a VPS / always-on server | **\$0** (GitHub Actions + Pages) | Self-hosted VPS or paid SaaS |
| **Monitor types in one app** | HTTP/HTTPS + Heartbeat (dead-man's switch) + SSL expiry | HTTP, TCP, DNS, Ping, Push, Docker & more | HTTP/HTTPS (cron via Actions) | Heartbeat / cron jobs only |
| **SSL expiry check** | Live TLS handshake (Node/Docker); **CT logs only on Workers** | Live TLS handshake | None built-in | N/A |
| **Min check interval** | `60s` on Workers · `10s+` on Node/Docker | `20s` | `5 min` (GitHub Actions cron) | Event-driven (push) |
| **Alert retry queue** | **Yes** — persisted `alert_deliveries` with backoff + `STILL DOWN` reminders | Immediate retry options | Via GitHub Issues/workflows | Built-in |
| **Notification providers** | **5** (Discord, Slack, Telegram, ntfy, Generic JSON) | **90+** | GitHub Issues + Slack/Discord/etc. | **25+** |
| **Maintenance / silencing** | Per-monitor timed silence (`silence_minutes`) | Full scheduled maintenance pages | Manual | Pause / grace period |
| **Vantage points** | **Single** (1 Worker or 1 host) | Single (per instance) | Single (GitHub runner) | Single (or self-hosted) |
| **Status page & admin UI** | Built-in, live editing, SVG badges, custom JSON themes | Built-in, mature & feature-rich | Static generated site | Basic status badges |

**Where Toudai wins:** zero-VPS free tier, HTTP + heartbeat + SSL together in one tiny codebase, persisted alert retry queue, and one-click Cloudflare or Docker deployment.  
**Where Toudai loses:** far fewer notification integrations than Uptime Kuma, single vantage point, and CT-log SSL checks on Cloudflare Workers (use Docker/Node mode if you need live TLS peer inspection).

## Features

- **HTTP/HTTPS & Heartbeat Monitoring:** Poll endpoints on a schedule (with optional response keyword matching, custom auth headers, and anti-flapping failure threshold) or receive dead-man's switch pings at `/api/ping/:token`.
- **SSL Certificate Alerts:** Tracks HTTPS certificate expiry — via live TLS peer handshake in Node.js/Docker mode, or public CT logs on Cloudflare Workers — and alerts before certificates expire.
- **Live Web Admin UI (`/admin`):** Create/edit public or private monitors without losing history, silence alerts during planned maintenance, inspect detailed per-monitor metrics (`24h`/`7d`/`30d` uptime strips, `Avg/P50/P95/P99` latency charts, MTTR, and raw unsanitized check logs), configure Discord, Slack, Telegram, ntfy.sh, or generic webhooks (with a persisted retry queue and delivery log), customize branding/themes, and copy embeddable SVG status badges (`/badge/:id.svg`) with zero redeploys.
- **Hardened Admin Auth:** HMAC-SHA256 signed cookies, per-IP brute-force rate limiting, and optional **Cloudflare Access (Zero Trust)** RS256 JWT SSO.
- **Portable & Free-Tier Safe:** Bounded cron concurrency, 5s status micro-cache with single-flight coalescing, covering SQLite/D1 indexes, and a small minified Node bundle.

## Known Limitations & Trade-offs

Toudai is designed to run with **zero VPS** on the Cloudflare Free Tier (or on a single self-hosted Node.js/Docker instance). Understand these trade-offs before relying on it for critical infrastructure:

- **Single point of observation & shared fate:** When deployed on Cloudflare Workers, if Cloudflare itself suffers an outage, Toudai, its status page, and any services you host behind Cloudflare go down together. You can mitigate this for **\$0** using opt-in **Peer Federation** (`PEER_HEARTBEAT_URL` watchdog + `PEER_VERIFY_URL` / `PEER_VERIFY_TOKEN` quorum check — see [Deployment Guide](docs/DEPLOYMENT.md#peer-federation-zero-cost-multi-vantage--watchdog)).
- **Single vantage point:** Every check runs from one location (a single Cloudflare Worker execution or your single Node/Docker host). Pairing two instances via `PEER_VERIFY_URL` suppresses regional false positives: if your peer still sees `UP`, no downtime alert fires.
- **SSL expiry on Cloudflare Workers uses CT logs:** Workers cannot inspect raw TLS peer certificates from outbound connections, so Workers mode reads public Certificate Transparency logs (CertSpotter primary, `crt.sh` fallback) and uses the latest issued certificate's expiry. That reflects **what was issued**, not necessarily **what the server is currently presenting** (e.g., if a renewed cert was issued but nginx was never reloaded). However, if the served certificate has already expired or fails validation, `fetch()` TLS errors are now explicitly classified as `SSL certificate expired` / `SSL certificate hostname mismatch` even on Workers. **Node.js and Docker deployments perform a direct TLS handshake** and read the actual certificate presented by the server.
- **60-second minimum interval on Cloudflare Workers:** Cloudflare Cron Triggers fire at 1-minute resolution (`* * * * *`), so the minimum real check cadence on Workers is `60s`. Sub-minute intervals (`10s–59s`) are only available in Node.js/Docker mode by lowering `CRON_INTERVAL_MS`.
- **D1 Free Tier write budget (100,000 rows written/day):** Each HTTP check writes ~2–3 rows in steady state (`UPDATE monitors` + `INSERT check_logs` + eventual pruning `DELETE`). At `60s` intervals, that fits **~23–34 monitors** per day; at `5m` intervals, **~115–170 monitors**. Set `COMPACT_LOG_INTERVAL_SEC=300` to record routine `UP` logs once per 5-minute bucket (failures, transitions, and `UPDATE monitors` still run every check), pushing `60s` monitoring past **100+ monitors** within the D1 Free Tier.

## Quickstart (Local Dev)

Requires **Node.js 22+** (current LTS recommended) and **pnpm 12+**.

```bash
pnpm install
cp .env.example .dev.vars
pnpm run db:migrate:local
pnpm run dev
```

Open `http://localhost:8787/` (Public Status Page) and `http://localhost:8787/admin` (Admin Dashboard).

## Documentation

| Guide | What it covers |
| :--- | :--- |
| [Monitoring, Metrics & Recipes](docs/USE_CASES.md) | HTTP/HTTPS, Admin detailed metrics (`24h/7d/30d`, P95, MTTR), cron heartbeats, SSL alerts, badges |
| [Deployment Guide](docs/DEPLOYMENT.md) | Cloudflare Workers Free Tier, standalone Node.js (`systemd`), Docker Compose + reverse proxy |
| [Admin Auth & Security](docs/SECURITY_AUTH.md) | Signed sessions, rate limiting, Cloudflare Access SSO, SSRF protection, AES-256-GCM headers |
| [Theming & Branding](docs/THEMING.md) | Built-in presets, validated JSON custom themes, WCAG AA contrast, logo & visibility options |
| [Architecture & ADRs](docs/ARCHITECTURE.md) | Dual-runtime core, free-tier durability, covering indexes, and Architecture Decision Records |
| [Brand & Logo Kit](assets/brand/README.md) | Official SVG mark, 24×24 vector grid, palette tokens, `pnpm run logo:sync` |
| [Design System](DESIGN.md) | Visual tokens, WCAG AA contrast rules, typography, motion, accessibility |
| [Contributing](CONTRIBUTING.md) | Local workflow, architecture boundaries, PR checklist |
| [Security Policy](SECURITY.md) | Responsible vulnerability reporting and security boundaries |

## Verification

```bash
pnpm run verify       # typecheck + biome lint + dependency-cruiser + knip + unit tests
pnpm run test:stress  # concurrency & DB stress suite (in-memory SQLite)
pnpm run bench:http   # real HTTP load benchmark (autocannon over TCP + isolated SQLite)
pnpm run ui:audit     # Playwright + axe WCAG 2.1 AA + 4-viewport overflow audit
```

## License

[MIT](LICENSE)
