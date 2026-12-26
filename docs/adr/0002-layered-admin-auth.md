# ADR-0002: Layered Admin Authentication (HMAC Sessions, Rate Limit, Optional Zero Trust SSO)

- **Status:** Accepted
- **Date:** 2026-12-25

## Context
FlareWatch exposes a public status page (`/`, `/api/status`), public heartbeat ingestion (`/api/ping/:token`), and a protected Admin UI (`/admin`, `/api/admin/*`). Users deploy FlareWatch both on Cloudflare (often with Zero Trust) and standalone in Docker/VPS environments without Cloudflare.

## Decision
Centralize authorization in a single gateway (`src/middleware/auth.ts` -> `isAdminAuthorized`) supporting three pluggable layers without external dependencies:
1. **Built-in default:** `ADMIN_TOKEN` login issuing stateless **HMAC-SHA256 signed cookies** (`src/session.ts`, 12h TTL, `HttpOnly`, `SameSite=Strict`, `Secure`) + per-IP **brute-force rate limiting** in D1/SQLite (`src/login-limit.ts`, 5 failures / 15 min).
2. **Optional Cloudflare Access SSO:** When `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are set, `src/cf-access.ts` verifies the `Cf-Access-Jwt-Assertion` RS256 JWT against Cloudflare's JWKS using WebCrypto.
3. **Optional link hiding:** `hide_admin_link` (Admin setting or `HIDE_ADMIN_LINK=1`) removes the `/admin` icon from the public status page while keeping `/admin` reachable directly.

## Consequences
- **Positive:** Zero-config out of the box (1 env var), instant session revocation by rotating `ADMIN_TOKEN`, seamless SSO with Cloudflare Access, and compatible with Forward Auth proxies (Authelia/Authentik/Tailscale) on Docker.
- **Trade-off:** No multi-user RBAC or built-in OAuth provider table; intentionally out of scope for a single-owner/small-team lightweight monitor.
