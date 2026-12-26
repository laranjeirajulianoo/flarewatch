# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, use **GitHub Private Vulnerability Reporting** (Security tab -> *Report a vulnerability*) or contact the maintainer directly. Include:
- Affected endpoint or file
- Steps to reproduce or proof of concept
- Potential impact

You can expect an acknowledgment within 72 hours.

## Security Model Summary

FlareWatch is designed around defense-in-depth:
- **Admin Auth:** `ADMIN_TOKEN` login issues HMAC-SHA256 signed cookies (`HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS, 12h TTL) with per-IP brute-force rate limiting (5 failures / 15 min). Optional Cloudflare Access RS256 JWT verification is supported for Zero Trust SSO.
- **SSRF Protection:** Outbound monitor and webhook URLs are validated against loopback, RFC1918 private ranges, CGNAT, link-local, and cloud metadata endpoints (`src/security.ts`).
- **Container Hardening:** The official Docker image runs as non-root (`USER node`) with a read-only root filesystem in `docker-compose.yml`.
