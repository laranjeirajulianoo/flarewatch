# Admin Authentication & Security Guide

All admin authorization flows through a single gateway (`src/middleware/auth.ts`), supporting layered protection for both Cloudflare and self-hosted deployments.

## 1. Built-in Protection (Always On)
- **High-entropy `ADMIN_TOKEN`:** Generate with `openssl rand -base64 36`. Never commit `.dev.vars` or secrets.
- **Signed Stateless Sessions:** `POST /api/admin/login` issues an `HMAC-SHA256` cookie (`HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS, 12h TTL). The raw token never lives in cookies; rotating `ADMIN_TOKEN` revokes all sessions immediately.
- **Brute-Force Rate Limiting:** Failed logins are counted per client IP in D1/SQLite (`5` failures lock out that IP for `15` minutes with HTTP `429` + `Retry-After`).
- **API Automation:** Scripts can authenticate using `Authorization: Bearer <ADMIN_TOKEN>`.

## 2. Cloudflare Zero Trust Access: Email SSO (Recommended on Cloudflare, Free up to 50 users)
1. In **Cloudflare Zero Trust → Access → Applications**, create a **Self-hosted** application protecting:
   - `status.yourdomain.com/admin*`
   - `status.yourdomain.com/api/admin*`
   Leave `/`, `/api/status`, and `/api/ping/*` unprotected so the public status page and heartbeats keep working.
2. Add an **Allow** policy restricted to your email (One-Time PIN, Google, or GitHub).
3. *(Optional, skips the second `ADMIN_TOKEN` login screen)* Set your team domain and Application Audience Tag (`AUD`) as Worker secrets:
   ```bash
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN   # e.g. yourteam.cloudflareaccess.com
   npx wrangler secret put CF_ACCESS_AUD           # Application Audience Tag from Access
   ```
   FlareWatch cryptographically verifies the `Cf-Access-Jwt-Assertion` RS256 JWT against your team's JWKS via WebCrypto.

## 3. Hiding the `/admin` Icon on the Public Page
Toggle **"Hide `/admin` icon on the public status page"** in **Admin → Appearance**, or set `HIDE_ADMIN_LINK=1`. The `/admin` route remains accessible directly by URL.

## 4. Self-Hosted / Docker Perimeter (Without Cloudflare Zero Trust)
- Put **Forward Auth** (Authelia, Authentik, `oauth2-proxy`, Pomerium) in front of `/admin*` and `/api/admin/*` at your reverse proxy, **or**
- Expose only `/` and `/api/status` publicly and reach `/admin` over a private network (Tailscale / WireGuard / Cloudflare Tunnel).
