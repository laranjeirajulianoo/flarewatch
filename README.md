<p align="center">
  <img src="assets/brand/logo-mark.svg" width="88" height="88" alt="Toudai logo" />
</p>

<h1 align="center">Toudai</h1>

<p align="center">
  Zero-VPS, Cloudflare Free-Tier <strong>Uptime, Heartbeat (Dead-Man's Switch) &amp; SSL Expiry Monitor</strong><br />
  with a live Web Admin UI, public status page, custom themes, and multi-channel webhook alerts.
</p>

<p align="center">
  <a href="https://laranjeirajulianoo.github.io/toudai/"><strong>Interactive Overview &amp; Theme Preview</strong></a> ·
  <a href="docs/DEPLOYMENT.md">Deployment</a> ·
  <a href="docs/THEMING.md">Theming</a> ·
  <a href="docs/SECURITY_AUTH.md">Security</a> ·
  <a href="LICENSE">MIT License</a>
</p>

---

Runs from the same TypeScript codebase on **Cloudflare Workers + D1**, standalone **Node.js 22+ (native SQLite)**, or **Docker**.

## Features

- **HTTP/HTTPS & Heartbeat Monitoring:** Poll endpoints on a schedule (with optional response keyword matching, custom auth headers, and anti-flapping failure threshold) or receive dead-man's switch pings at `/api/ping/:token`.
- **SSL Certificate Alerts:** Tracks HTTPS certificate expiry via CT logs (cached 24h per domain) and alerts before certificates expire.
- **Live Web Admin UI (`/admin`):** Create/edit public or private monitors without losing history, inspect detailed per-monitor metrics (`24h`/`7d`/`30d` uptime strips, `Avg/P50/P95/P99` latency charts, MTTR, and raw unsanitized check logs), configure Discord, Slack, Telegram, ntfy.sh, or generic webhooks, customize branding/themes, and copy embeddable SVG status badges (`/badge/:id.svg`) with zero redeploys.
- **Hardened Admin Auth:** HMAC-SHA256 signed cookies, per-IP brute-force rate limiting, and optional **Cloudflare Access (Zero Trust)** RS256 JWT SSO.
- **Portable & Free-Tier Safe:** Bounded cron concurrency, 5s status micro-cache with single-flight coalescing, covering SQLite/D1 indexes, and a ~128 KB minified Node bundle.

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
| [Use Cases & Recipes](docs/USE_CASES.md) | Status pages, VPS "watch the watcher", cron heartbeats, SSL alerts |
| [Deployment Guide](docs/DEPLOYMENT.md) | Cloudflare Workers Free Tier, standalone Node.js, Docker Compose |
| [Admin Auth & Security](docs/SECURITY_AUTH.md) | Signed sessions, rate limiting, Cloudflare Access SSO, self-hosted proxies |
| [Theming & Branding](docs/THEMING.md) | Built-in presets, validated JSON custom themes, logo & visibility options |
| [Brand & Logo Kit](assets/brand/README.md) | Official SVG mark, 24×24 vector grid, palette tokens, `pnpm run logo:sync` |
| [Design System](DESIGN.md) | Visual tokens, WCAG AA contrast rules, typography, motion, accessibility |
| [Architecture Decisions](docs/adr/) | ADRs explaining runtime, authentication, and theme engine trade-offs |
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
