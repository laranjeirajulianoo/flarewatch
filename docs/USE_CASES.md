# Use Cases & Recipes

FlareWatch covers four practical monitoring patterns without needing a dedicated VPS.

## 1. Public Status Page for Blogs, APIs, and Indie SaaS
- Add HTTP/HTTPS monitors in **Admin → Monitors** with `Expected Status` (default `200`) and `Check SSL` enabled.
- Customize your page title, company logo, theme, and optional `/admin` link visibility under **Admin → Appearance**.
- Share your custom domain (e.g., `https://status.example.com`) with users; `/api/status` is micro-cached and safe under public traffic bursts.

## 2. "Who Watches the Watcher?" (Monitoring a Self-Hosted VPS)
If you run Uptime Kuma, Grafana, or personal services on a VPS, hosting your monitor on the same server fails silently when the VPS dies.
- Run FlareWatch on Cloudflare Workers Free Tier (completely independent infrastructure).
- Add an HTTP check against your VPS endpoint **or** a Heartbeat monitor pinged every 5 minutes by a systemd timer on your VPS.

## 3. Cron Jobs, Backups & Dead-Man's Switch (`/api/ping/:token`)
Create a **Heartbeat** monitor in **Admin → Monitors**, set the expected interval + grace period, copy the generated ping URL, and append it to the end of your job:

```bash
# Example crontab: nightly database backup at 03:00
0 3 * * * /usr/local/bin/backup-db.sh && curl -fsS -m 10 "https://status.example.com/api/ping/<YOUR_TOKEN>" > /dev/null
```

If the backup script fails or the machine never wakes up, the ping never arrives and FlareWatch opens an incident and alerts your channels once the grace window expires.

## 4. SSL Certificate Expiry Alerts
Enable **SSL check** on any `https://` monitor. FlareWatch inspects certificate expiration via CT logs (cached 24h per domain to stay light on subrequests) and dispatches a warning `SSL_WARN_DAYS` (default `14`) days before expiry.

## 5. Multi-Channel Incident Alerts
Configure multiple Discord, Slack, or generic JSON webhook channels live under **Admin → Alerts** and verify each one with the built-in **Test** button: zero redeploys needed.
