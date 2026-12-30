# Monitoring, Metrics & Recipes

Toudai covers HTTP/HTTPS polling, dead-man's switch heartbeats, SSL expiry alerts, and detailed per-monitor telemetry from a single lightweight runtime.

## 1. HTTP / HTTPS Monitoring

Create an HTTP/HTTPS monitor in **Admin → Monitors → + New monitor**.

- **Expected status:** Match any HTTP code (`200`, `204`, `301`, etc.).
- **Response keyword matching:** Optional substring check (bounded to the first `32 KB` of the response body) to catch broken app states that still return `200 OK` — for example `"status":"healthy"`.
- **Custom request headers:** Attach `Authorization`, API keys, or `Accept` headers via key-value rows or raw mode. Headers are encrypted at rest with **AES-256-GCM** and never exposed on the public status page.
- **Anti-flapping thresholds:** Configure `failure_threshold` (`1–10`, default `2`) and `recovery_threshold` (`1–10`, default `1`) so a single transient network blip does not open a false incident or repeatedly flap recovery alerts.
- **Public vs. Private monitors:** Uncheck **Show on public status page** (`is_public = 0`) to monitor internal APIs, staging services, or admin webhooks privately inside `/admin` with full metrics and alerts.

## 2. Detailed Per-Monitor Metrics (`/admin`)

Click any monitor row (or the chart icon) in **Admin → Monitors** to open its dedicated detail view (`/admin#monitor/<id>`):

- **Window selector (`24h | 7d | 30d`):** Switches KPIs, availability buckets (`48×30m`, `42×4h`, `30×1d`), and latency trends without reloading the page.
- **KPI Strip (`tabular-nums`):**
  - **Uptime & Downtime:** Exact availability percentage, total downtime duration, and check count in the active window.
  - **Latency Percentiles:** Highlights **P95** alongside `Avg`, `P50`, and `P99` (computed via bounded SQL `OFFSET` queries on D1/SQLite).
  - **Incidents & MTTR:** Count of downtime incidents, ongoing outages, and Mean Time To Recovery.
  - **SSL Certificate (conditional):** Shown only when SSL checks are enabled on an `https://` monitor; omitted cleanly otherwise so the grid adapts from 4 to 3 columns.
- **Raw Unsanitized Check Logs:** Paginated table with `All | Errors only` filter showing exact HTTP status codes (`200`, `502`, `ERR`), latency in `ms`, and raw error strings (`Expected HTTP 200, got 502`, `Timed out after 8000ms`).
- **On-demand Check (`Run check`):** Immediately executes a single-monitor probe (`POST /api/admin/monitors/:id/check-now`) and refreshes metrics, logs, and incidents.

## 3. Heartbeat (Dead-Man's Switch) Recipes

Use **Heartbeat** monitors when a job or private host cannot be polled from the internet — if it stops checking in within `interval_sec + grace_sec`, Toudai opens an incident automatically.

### Crontab Backup Job

```bash
# Nightly database backup at 03:00 — only pings Toudai if backup succeeds (&&)
0 3 * * * /usr/local/bin/backup-db.sh && curl -fsS -m 10 "https://status.example.com/api/ping/<YOUR_TOKEN>" > /dev/null
```

### "Who Watches the Watcher?" (VPS systemd Timer)

Host Toudai on **Cloudflare Workers Free Tier** (completely independent from your VPS) and ping it every 5 minutes from your server:

```ini
# /etc/systemd/system/toudai-heartbeat.service
[Unit]
Description=Ping Toudai Heartbeat

[Service]
Type=oneshot
ExecStart=/usr/bin/curl -fsS -m 10 https://status.example.com/api/ping/<YOUR_TOKEN>
```

```ini
# /etc/systemd/system/toudai-heartbeat.timer
[Unit]
Description=Send Toudai heartbeat every 5 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now toudai-heartbeat.timer
```

> **Tip:** Inside the Heartbeat detail view in `/admin`, Toudai omits HTTP latency charts and SSL cards, focusing instead on cadence (`interval + grace`), last check-in, regularity strip, and a one-click copyable `curl` command.

## 4. SSL Certificate Expiry Alerts

Enable **Alert when SSL expires in ≤ 14 days** on any `https://` monitor. Toudai checks certificate expiry (cached 24h per domain, 15m retry on transient failure) and fires an `ssl_expiring` alert once the threshold (`SSL_WARN_DAYS`) is crossed.

- **Node.js / Docker mode (live TLS handshake):** Toudai opens a direct TLS connection to the target host/port and reads the `notAfter` date of the certificate **actually presented by the server**. This detects misconfigured servers still serving an old or expired certificate even after a renewal has been issued.
- **Cloudflare Workers mode (CT logs — known limitation):** Cloudflare Workers cannot inspect raw TLS peer certificates from outbound connections, so Workers mode queries public Certificate Transparency logs (CertSpotter primary, `crt.sh` fallback) and takes the latest issued certificate's `not_after`. That measures **what was issued**, not necessarily **what the server is currently presenting** (if a new cert was issued but not yet installed/reloaded on the server, Workers mode will report the newer expiry).

## 5. Multi-Channel Alerts & Embeddable SVG Badges

- **5 Webhook Providers:** Configure **Discord**, **Slack**, **Telegram**, **ntfy.sh**, or **Generic JSON** webhooks live under **Admin → Alerts** with a built-in **Test** button and zero redeploys. Alerts fire only on state transitions (`UP ↔ DOWN`) and SSL warnings.
- **SVG Status Badges:** Every public monitor exposes a cacheable badge at `/badge/:id.svg` (one-click Markdown copy from **Admin → Monitors**):

```markdown
![API Status](https://status.example.com/badge/<MONITOR_ID>.svg)
```

## 6. Nightly Database Backup Heartbeat (`pg_dump` + `restic`)

Catch silent cron failures: create a **Heartbeat** monitor with `interval_sec: 86400` (24h) and `grace_sec: 3600` (1h), then run the backup script so Toudai only receives a ping when **both** the dump and offsite upload succeed:

```bash
#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="/tmp/prod-$(date +%F).sql.gz"
trap 'rm -f "$BACKUP_FILE"' EXIT

pg_dump "$DATABASE_URL" | gzip > "$BACKUP_FILE"
restic backup "$BACKUP_FILE" --tag postgres

# Only pings on full success — if pg_dump or restic fails, Toudai alerts after 25h
curl -fsS -m 10 "https://status.example.com/api/ping/<YOUR_TOKEN>" > /dev/null
```

```cron
# /etc/cron.d/postgres-backup
0 3 * * * backup /usr/local/bin/backup-postgres.sh >> /var/log/pg-backup.log 2>&1
```

## 7. Homelab / Proxmox / NAS Behind CGNAT (Zero Port Forwarding)

No public IP or open firewall ports needed: deploy Toudai on **Cloudflare Workers Free Tier** (using the Deploy to Cloudflare button in the README), create one **Heartbeat** monitor per host (`interval_sec: 300`, `grace_sec: 120`), and add a cron job on your Proxmox node, Raspberry Pi, or TrueNAS/Unraid box:

```cron
# Ping Toudai every 5 minutes over outbound HTTPS (works behind CGNAT/residential NAT)
*/5 * * * * curl -fsS -m 10 "https://status.example.com/api/ping/<YOUR_TOKEN>" > /dev/null
```

If your ISP drops, power goes out, or the box freezes, outbound pings stop and Toudai sends an alert from outside your home network.

## 8. Agency / Client White-Label Status Page

Serve a clean, client-facing status page on `status.client.com` without exposing internal tooling:

1. Set `SITE_TITLE="Acme Systems"` and `HIDE_ADMIN_LINK=1` in your Worker/Docker environment variables so the `/admin` link is hidden from the public header.
2. Under **Admin → Appearance**, upload the client's logo (WebP/PNG/JPEG — automatically updates both the header and favicon) and pick or paste a custom JSON brand theme.
3. Mark customer-facing endpoints as **Public** (`is_public = 1`) and internal dependencies (Redis, staging APIs, internal webhooks) as **Private** (`is_public = 0`) so you still receive alerts and metrics without cluttering the public page.
4. During planned client deploys, click **Silence** on the affected monitor for `15–60` minutes so alerts and incidents are suppressed unless the service is still down when the window closes.
5. Embed a live status badge inside the client's README or docs:

```markdown
![Acme API](https://status.client.com/badge/<MONITOR_ID>.svg)
```

## 9. One-Step Migration from Uptime Kuma or Upptime

Toudai's import endpoint (`POST /api/admin/config/import`) and the **Admin → Appearance → Config Backup & Portability → Import config** button auto-detect **Toudai JSON**, **Uptime Kuma backup JSON**, and **Upptime `.upptimerc.yml`**:

- **From Uptime Kuma:** Export your backup JSON in Uptime Kuma (**Settings → Backup → Download Backup**), then upload it in Toudai Admin (or via `curl`). HTTP, keyword, JSON-query, and push (→ Heartbeat) monitors are migrated along with Discord, Slack, Telegram, ntfy, and generic webhook channels. Unsupported monitor/notification types are listed in the `skipped` array.
- **From Upptime:** Upload your `.upptimerc.yml` directly (or pass `?format=upptime`). HTTP/HTTPS entries under `sites:` and `status-website.name` are imported; non-HTTP checks such as `tcp-ping` are reported in `skipped`.

```bash
# Import Uptime Kuma backup JSON via API
curl -fsS -X POST "https://status.example.com/api/admin/config/import" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @kuma-backup.json

# Import Upptime .upptimerc.yml via API
curl -fsS -X POST "https://status.example.com/api/admin/config/import?format=upptime" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: text/plain; charset=utf-8" \
  --data-binary @.upptimerc.yml
```

> **Security note:** Every imported monitor and alert channel URL goes through the exact same anti-SSRF validation and AES-256-GCM encryption as manually created monitors.

