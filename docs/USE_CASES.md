# Monitoring, Metrics & Recipes

Toudai covers HTTP/HTTPS polling, dead-man's switch heartbeats, SSL expiry alerts, and detailed per-monitor telemetry from a single lightweight runtime.

## 1. HTTP / HTTPS Monitoring

Create an HTTP/HTTPS monitor in **Admin → Monitors → + New monitor**.

- **Expected status:** Match any HTTP code (`200`, `204`, `301`, etc.).
- **Response keyword matching:** Optional substring check (bounded to the first `32 KB` of the response body) to catch broken app states that still return `200 OK` — for example `"status":"healthy"`.
- **Custom request headers:** Attach `Authorization`, API keys, or `Accept` headers via key-value rows or raw mode. Headers are encrypted at rest with **AES-256-GCM** and never exposed on the public status page.
- **Anti-flapping failure threshold:** Configure `failure_threshold` (`1–10`, default `2`) so a single transient network blip does not open a false incident or wake up your alert channels.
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
