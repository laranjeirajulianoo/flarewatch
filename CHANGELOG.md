# Changelog

All notable changes to **Toudai** are documented in this file.

## [0.2.2] — 2026-12-28

Follow-up Cloudflare D1 / SQLite index cleanup and write-amplification reduction after the full query audit.

### Fixed & Optimized

- **Migration `0013_index_cleanup_and_partial_indexes.sql`:**
  - Dropped redundant indexes `idx_check_logs_monitor_time` (strict prefix of `idx_check_logs_covering`, cutting `check_logs` `INSERT` writes by 1 `rows_written`/row) and `idx_monitors_ping_token` (duplicate of `sqlite_autoindex_monitors_2`).
  - Added partial indexes `idx_monitors_silenced_until`, `idx_monitors_down_alert`, and `idx_incidents_open` to eliminate per-minute full table scans on `monitors` and speed up open-incident counts.
  - Added `idx_login_attempts_window` to support indexed hourly retention pruning.
- **Cron Query & Retention Hygiene (`src/application/check-cycle.ts`):** Removed `COALESCE` from `ORDER BY last_checked_at ASC` so `idx_monitors_type_paused` is used without a temp B-tree, and added hourly pruning for expired `login_attempts` rows.

## [0.2.1] — 2026-12-28

Critical Cloudflare D1 `rows_read` optimization that cuts daily reads by >99% (preventing Free Tier 5M `rows_read`/day exhaustion).

### Fixed & Optimized

- **Migration `0012_retention_indexes.sql`:** Added `idx_check_logs_checked_at`, partial index `idx_incidents_resolved_at (WHERE resolved_at IS NOT NULL)`, and partial index `idx_alert_deliveries_prune (updated_at WHERE status != 'pending')` so retention `DELETE`s stop performing full table scans on every run.
- **Hourly Retention Pruning (`src/application/check-cycle.ts`):** Gated retention `DELETE`s to run once per UTC hour (minute `0`) instead of every 1-minute cron tick.
- **Public `/api/status` History Query (`src/application/status-service.ts`):** Replaced the full-table `ROW_NUMBER()` window query with batched per-monitor covering-index queries (`WHERE monitor_id = ? ORDER BY checked_at DESC LIMIT 45`), cutting live reads from `~4x` table size down to `46` rows per monitor (~206× reduction).
- **Admin Latency Percentiles (`src/application/monitor-metrics-service.ts`):** Computed `p50`/`p95`/`p99` from a single sorted `latency_ms` scan instead of 3 separate `OFFSET` queries (3× fewer `rows_read` per metrics load).
- **Status Page Resilience (`src/ui/status-page.ts`):** Fixed `Intl` date formatting crash and added error/retry state handling (commit `5a8e812`).

## [0.2.0] — 2026-12-27

Architecture refactor into clean hexagonal layers, heartbeat POST hardening, structured JSON logs, admin audit log, i18n registry (`en`, `pt-BR`, `es`), auto-escaping HTML helpers, and Wrangler `[build]` theme generation hook.

## [0.1.0] — 2026-12-27

First tagged release of Toudai: a zero-VPS uptime, heartbeat (dead-man's switch), and SSL certificate expiry monitor running from the same TypeScript codebase on **Cloudflare Workers + D1**, standalone **Node.js 22+ (`node:sqlite`)**, and **Docker**.

### What v0.1.0 Guarantees

- **Reliable Alert Delivery:** Every monitor alert (`down`, `still_down`, `recovered`, `ssl_expiring`) is persisted per channel in `alert_deliveries` before network dispatch and retried with exponential backoff (`1m, 2m, 4m …` up to `1h`, 8 attempts) using lease-based claims to prevent duplicate sends. Undelivered `down` alerts are superseded cleanly on recovery, and periodic `STILL DOWN` reminders keep ongoing outages visible (`ALERT_REPEAT_MINUTES`, default `60m`).
- **SSRF-Safe HTTP Checks & Redirects:** Initial URLs and every manual redirect hop (up to 5 hops) are validated against loopback, RFC1918 private networks, link-local/cloud metadata, and non-HTTP(S) schemes. Sensitive headers (`Authorization`, `Cookie`, `Proxy-Authorization`) are stripped on cross-origin redirects.
- **Maintenance Windows & Alert Silencing:** Per-monitor temporary alert silencing (`silence_minutes` / `silenced_until`) suppresses false downtime alerts and incidents during planned deploys while keeping checks running; if a service is still down when the window expires, an incident and `DOWN` alert fire automatically.
- **SSL Certificate Expiry Monitoring:**
  - **Node.js / Docker:** Reads the live `notAfter` date directly from the TLS peer certificate presented by the server.
  - **Cloudflare Workers:** Uses public CT logs (CertSpotter primary, `crt.sh` fallback) due to platform limits on raw TLS peer inspection (documented in `README.md` and `docs/USE_CASES.md`).
- **Honest Cadence Enforcement:** Enforces the `60s` minimum check interval on Cloudflare Workers (matching 1-minute Cron Trigger resolution) while allowing faster cadences in Node.js/Docker via `CRON_INTERVAL_MS`.
- **Portable JSON Config Export/Import:** Export and import monitors, alert channels, custom themes, and settings via `/api/admin/config/export` and `/api/admin/config/import`, with secrets redacted by default and optional re-encryption for D1 ↔ SQLite migration.
- **Hardened Security & Verification:** HMAC-SHA256 signed admin sessions, per-IP login rate limiting, optional Cloudflare Access RS256 JWT SSO, AES-256-GCM + HKDF + AAD encrypted custom request headers with key rotation, standardized `Toudai/0.1.0` `User-Agent`, automated retention pruning, and 50 unit/reliability tests + 5 stress tests + dependency-cruiser + knip + Biome lint.

### Known Trade-offs (Documented in `README.md`)

- Single point of observation / shared fate when monitoring Cloudflare-hosted targets from Cloudflare Workers.
- Single vantage point per instance.
- CT-log SSL checks on Cloudflare Workers measure issued certificates rather than the live presented certificate (use Node.js/Docker mode for live TLS peer inspection).
