# Admin Authentication & Security Guide

All admin authorization flows through a single gateway (`src/middleware/auth.ts`), combining zero-dependency cryptographic defaults with optional Zero Trust SSO and strict network/data boundaries.

## 1. Built-in Protection (Always On)

- **High-entropy `ADMIN_TOKEN`:** Generate with `openssl rand -base64 36`. Never commit `.dev.vars`, `.env`, or secrets to Git.
- **Signed Stateless Sessions:** `POST /api/admin/login` validates your token in constant time (`timingSafeEqualStr`) and issues an **HMAC-SHA256** signed cookie (`HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS, 12h TTL). The raw token never lives in cookies; rotating `ADMIN_TOKEN` invalidates all active sessions immediately.
- **Brute-Force Rate Limiting:** Failed logins are tracked per client IP in D1/SQLite (`login_attempts` table). After `5` failed attempts within `15` minutes, further attempts return HTTP `429` with `Retry-After`.
- **API Automation:** Scripts and CI jobs can authenticate directly with `Authorization: Bearer <ADMIN_TOKEN>`.

```bash
curl -fsS -H "Authorization: Bearer $ADMIN_TOKEN" \
  "https://status.yourdomain.com/api/admin/monitors"
```

## 2. Cloudflare Zero Trust Access (Email SSO — Free up to 50 users)

1. In **Cloudflare Zero Trust → Access → Applications**, create a **Self-hosted** application protecting:
   - `status.yourdomain.com/admin*`
   - `status.yourdomain.com/api/admin*`
   Leave `/`, `/api/status`, `/badge/*`, and `/api/ping/*` unprotected so the public status page, SVG badges, and heartbeats keep working.
2. Add an **Allow** policy restricted to your email (One-Time PIN, Google, or GitHub).
3. *(Optional — skips the second `ADMIN_TOKEN` login screen)* Set your team domain and Application Audience Tag (`AUD`) as Worker secrets:

```bash
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN   # e.g. yourteam.cloudflareaccess.com
npx wrangler secret put CF_ACCESS_AUD           # Application Audience Tag from Access
```

Toudai cryptographically verifies the `Cf-Access-Jwt-Assertion` RS256 JWT against your team's JWKS via WebCrypto before granting access.

## 3. SSRF & Network Target Validation

Every HTTP monitor URL and alert webhook URL passes through `validateExternalUrl` (`src/security.ts`) both on write and right before outbound `fetch`:

- Only `http://` and `https://` schemes are allowed (`file://`, `javascript:`, `data:` are rejected).
- Loopback (`localhost`, `127.0.0.0/8`, `::1`), RFC1918 private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud metadata endpoints (`169.254.169.254`, `metadata.google.internal`), and IPv6 ULA ranges are blocked.

## 4. Encrypted Custom Request Headers (`AES-256-GCM`)

When an HTTP monitor uses custom headers (such as `Authorization: Bearer ...` or internal health tokens):

- Header values are encrypted with **AES-256-GCM** using HKDF-derived keys from `ENCRYPTION_KEY` (falling back to `ADMIN_TOKEN`) bound to the monitor's ID as AAD.
- `GET /api/admin/monitors` only returns header **names** (`custom_header_names`), never plaintext secrets.
- To rotate keys without downtime, set `ENCRYPTION_KEY_PREVIOUS` to the old key while deploying the new `ENCRYPTION_KEY`.

## 5. Public vs. Admin Diagnostic Boundary

| Surface | Visibility | Error detail exposed |
| :--- | :--- | :--- |
| Public Status Page (`/`, `/api/status`) | Only `is_public = 1` monitors | Sanitized generic categories (`Service unavailable`, `Service unresponsive`, `SSL certificate expiring soon`) — never leaks internal hostnames, keywords, or upstream status codes |
| Admin Dashboard (`/admin`, `/api/admin/*`) | Public **and** private (`is_public = 0`) monitors | Full raw HTTP status codes (`502`, `503`, `ERR`), exact latency, and unsanitized failure reasons (`Expected HTTP 200, got 502`, `Timed out after 8000ms`) |

## 6. Self-Hosted / Docker Perimeter

- Toggle **"Hide `/admin` icon on the public status page"** in **Admin → Appearance**, or set `HIDE_ADMIN_LINK=1`.
- Put **Forward Auth** (Authelia, Authentik, `oauth2-proxy`, Pomerium) in front of `/admin*` and `/api/admin/*` at your reverse proxy, **or**
- Expose only `/` and `/api/status` publicly and reach `/admin` strictly over Tailscale, WireGuard, or a Cloudflare Tunnel.
