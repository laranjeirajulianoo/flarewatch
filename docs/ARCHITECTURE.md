# Architecture & Design Decisions

Toudai is designed to stay fast, portable, and predictable within **Cloudflare Workers + D1 Free Tier** limits while also running standalone on **Node.js 22+** or **Docker** with zero external database servers.

## 1. Dual-Runtime TypeScript Core

Both Cloudflare Workers and standalone Node.js execute the exact same Hono application (`src/index.ts`), routes (`src/routes/*`), checker engine (`src/checker.ts`), and UI renderers (`src/ui/*`).

- **Cloudflare Workers:** Uses native `env.DB` (D1) and Cloudflare Cron Triggers (`* * * * *`).
- **Node.js 22+ & Docker:** Wraps Node's built-in `node:sqlite` behind a thin D1-compatible adapter (`src/adapters/sqlite-d1.ts`) and boots an internal interval scheduler (`src/server-node.ts`).
- **Enforced Layer Boundaries:** `dependency-cruiser` blocks circular imports, prevents `src/ui/` from importing routes/adapters/checker, and prevents routes/core modules from importing Node-specific code.

## 2. Free-Tier Durability & Performance

| Mechanism | Where | Why it matters |
| :--- | :--- | :--- |
| Bounded cron batches | `src/checker.ts` (`MAX_CHECKS_PER_CRON=25`, `CONCURRENCY=6`) | Stays comfortably inside Workers Free Tier subrequest caps while ordering by oldest `last_checked_at` so no monitor starves |
| 5s status micro-cache + single-flight | `src/cache.ts`, `src/routes/public.ts` | Coalesces concurrent `/api/status` bursts into a single D1 read per isolate |
| Covering SQLite/D1 indexes | `migrations/0004_perf_indexes.sql`, `migrations/0008_admin_metrics_indexes.sql` | Satisfies status strips, 24h uptime rollups, `Errors only` log filters, and per-monitor incidents via index scans |
| Bounded SQL percentile lookups | `src/routes/admin-monitors.ts` | Computes `P50`, `P95`, and `P99` using 3 `LIMIT 1 OFFSET ?` queries instead of loading 30 days of logs into Worker memory |
| Automatic retention pruning | `src/checker.ts` | Prunes `check_logs` older than `HISTORY_RETENTION_DAYS` (30d) and resolved `incidents` older than `INCIDENT_RETENTION_DAYS` (90d) |

## 3. Quality & Security Verification Gates

Every change in CI (`pnpm run verify`) must pass five deterministic checks:

```bash
pnpm run verify       # TypeScript + Biome lint + dependency-cruiser + knip + Vitest unit/integration tests
pnpm run test:stress  # 100 monitors / 10,000 logs / 200 incidents concurrency stress test
pnpm run bench:http   # Real HTTP load benchmark over TCP (autocannon + isolated SQLite)
pnpm run ui:audit     # Playwright + axe-core WCAG 2.1 AA + 4-viewport zero-overflow gate
```

## 4. Architecture Decision Records (ADRs)

The core trade-offs behind Toudai's runtime, authentication model, and theme engine are documented below directly from `docs/adr/`.
