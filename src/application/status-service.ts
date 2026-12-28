import {
  clearStatusInflight,
  getCachedStatus,
  getStatusInflight,
  setCachedStatus,
  setStatusInflight,
} from "../cache.js";
import { computeDowntimeMs, computeUptimePct } from "../domain/metrics.js";
import { DAY_MS } from "../domain/monitor-policy.js";
import { escapeHtml, validateExternalUrl } from "../security.js";
import { buildThemeOverrideCss } from "../theme.js";
import type { CheckLogRow, Env, MonitorRow } from "../types.js";

function resolveEnvLogoUrl(env: Env): string | null {
  const raw = env.BRAND_LOGO_URL?.trim() || "";
  if (!raw) return null;
  const check = validateExternalUrl(raw);
  return check.ok ? check.url.toString() : null;
}

export async function loadBranding(env: Env): Promise<{
  siteTitle: string;
  logoUrl: string | null;
  hideAdminLink: boolean;
  theme: { css: string; forcedMode: "light" | "dark" | null };
}> {
  const defaultTitle = env.SITE_TITLE || "Toudai";
  const envHide = env.HIDE_ADMIN_LINK === "1" || env.HIDE_ADMIN_LINK?.toLowerCase() === "true";
  const envLogo = resolveEnvLogoUrl(env);
  try {
    const { results } = await env.DB.prepare(
      "SELECT key, value, updated_at FROM settings WHERE key IN ('theme_preset', 'custom_theme_json', 'site_title', 'brand_logo_url', 'brand_logo_data', 'hide_admin_link')",
    ).all<{ key: string; value: string; updated_at: number }>();
    const map: Record<string, string> = {};
    let uploadedLogoAt = 0;
    for (const r of results) {
      map[r.key] = r.value;
      if (r.key === "brand_logo_data") uploadedLogoAt = r.updated_at || 1;
    }

    const siteTitle = map.site_title?.trim() || defaultTitle;
    let logoUrl: string | null = envLogo;
    if (map.brand_logo_data?.trim()) {
      logoUrl = `/brand/logo?v=${uploadedLogoAt}`;
    } else if (map.brand_logo_url?.trim()) {
      const logoCheck = validateExternalUrl(map.brand_logo_url.trim());
      if (logoCheck.ok) logoUrl = logoCheck.url.toString();
    }
    const hideAdminLink = envHide || map.hide_admin_link === "1";

    const presetId = map.theme_preset || "instrument";
    let theme: { css: string; forcedMode: "light" | "dark" | null };
    if (presetId.startsWith("d1:")) {
      const customId = presetId.slice(3);
      const row = await env.DB.prepare("SELECT theme_json FROM custom_themes WHERE id = ?")
        .bind(customId)
        .first<{ theme_json: string }>();
      theme = row?.theme_json
        ? buildThemeOverrideCss(null, row.theme_json)
        : buildThemeOverrideCss("instrument", null);
    } else {
      theme = buildThemeOverrideCss(presetId, presetId === "custom" ? map.custom_theme_json || null : null);
    }

    return { siteTitle, logoUrl, hideAdminLink, theme };
  } catch {
    return {
      siteTitle: defaultTitle,
      logoUrl: envLogo,
      hideAdminLink: envHide,
      theme: buildThemeOverrideCss("instrument", null),
    };
  }
}

function sanitizePublicReason(kind: string, raw: string | null | undefined): string {
  if (kind === "ssl_expiring") return "SSL certificate expiring soon";
  const msg = (raw || "").toLowerCase();
  if (msg.includes("ssl certificate") || msg.includes("ssl/tls")) return "SSL certificate error";
  if (msg.includes("timed out") || msg.includes("timeout")) return "Service unresponsive";
  if (msg.includes("heartbeat") || msg.includes("check-in") || msg.includes("missed")) {
    return "Missed scheduled check-in";
  }
  return "Service unavailable";
}

export async function getPublicStatusPayload(env: Env): Promise<{ body: string; cacheStatus: "HIT" | "MISS" }> {
  const now = Date.now();
  const cached = getCachedStatus(env.DB, now);
  if (cached) return { body: cached, cacheStatus: "HIT" };

  let pending = getStatusInflight(env.DB);
  if (!pending) {
    pending = (async () => {
      const since24h = now - DAY_MS;
      const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);
      const monitorsRes = await env.DB.prepare(
        "SELECT * FROM monitors WHERE is_public = 1 AND is_paused = 0 ORDER BY created_at ASC",
      ).all<MonitorRow>();
      const historyStmts = monitorsRes.results.map((m) =>
        env.DB.prepare(
          `SELECT monitor_id, status, latency_ms, checked_at
           FROM check_logs
           WHERE monitor_id = ?
           ORDER BY checked_at DESC
           LIMIT 45`,
        ).bind(m.id),
      );
      const [historyBatch, incidentsRes, downtime24hRes] = await Promise.all([
        historyStmts.length > 0
          ? env.DB.batch<Pick<CheckLogRow, "monitor_id" | "status" | "latency_ms" | "checked_at">>(historyStmts)
          : Promise.resolve([]),
        env.DB.prepare(
          `SELECT i.id, i.kind, i.started_at, i.resolved_at, i.reason, m.name AS monitor_name
           FROM incidents i
           JOIN monitors m ON m.id = i.monitor_id
           WHERE m.is_public = 1
           ORDER BY i.started_at DESC
           LIMIT 15`,
        ).all<{ id: number; kind: string; started_at: number; resolved_at: number | null; reason: string | null; monitor_name: string }>(),
        env.DB.prepare(
          `SELECT i.monitor_id, i.started_at, i.resolved_at
           FROM incidents i
           JOIN monitors m ON m.id = i.monitor_id
           WHERE m.is_public = 1 AND m.is_paused = 0 AND i.kind = 'downtime'
             AND (i.resolved_at IS NULL OR i.resolved_at >= ?)`,
        )
          .bind(since24h)
          .all<{ monitor_id: string; started_at: number; resolved_at: number | null }>(),
      ]);

      const logsByMonitor = new Map<string, Array<Pick<CheckLogRow, "status" | "latency_ms" | "checked_at">>>();
      for (const res of historyBatch) {
        const rows = res.results;
        if (rows.length === 0) continue;
        const monitorId = rows[0].monitor_id;
        const chronological = rows
          .slice()
          .reverse()
          .map((row) => ({ status: row.status, latency_ms: row.latency_ms, checked_at: row.checked_at }));
        logsByMonitor.set(monitorId, chronological);
      }

      const downtimeByMonitor = new Map<string, Array<{ started_at: number; resolved_at: number | null }>>();
      for (const inc of downtime24hRes.results) {
        let arr = downtimeByMonitor.get(inc.monitor_id);
        if (!arr) {
          arr = [];
          downtimeByMonitor.set(inc.monitor_id, arr);
        }
        arr.push({ started_at: inc.started_at, resolved_at: inc.resolved_at });
      }

      const enriched = monitorsRes.results.map((m) => {
        const history = logsByMonitor.get(m.id) || [];
        const incs = downtimeByMonitor.get(m.id) || [];
        const downtimeMs = computeDowntimeMs(incs, since24h, now);
        const hasData = history.length > 0 || incs.length > 0 || m.last_checked_at !== null;
        const uptime_pct = computeUptimePct({
          windowStartMs: since24h,
          windowEndMs: now,
          createdAtMs: m.created_at,
          downtimeMs,
          hasData,
        });
        const latencies = history
          .filter((l) => l.status === "up")
          .map((l) => l.latency_ms)
          .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
          .sort((a, b) => a - b);
        const avg_latency_ms = latencies.length
          ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
          : null;
        const p95_latency_ms = latencies.length
          ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)]
          : null;
        const ssl_days_left = m.ssl_expires_at != null ? Math.floor((m.ssl_expires_at - now) / DAY_MS) : null;

        return {
          id: m.id,
          name: m.name,
          type: m.type,
          status: m.status,
          in_maintenance: m.silenced_until != null && m.silenced_until > now,
          interval_sec: m.interval_sec,
          grace_sec: m.grace_sec,
          last_checked_at: m.last_checked_at,
          last_latency_ms: m.last_latency_ms,
          avg_latency_ms,
          p95_latency_ms,
          last_error: m.last_error ? sanitizePublicReason("downtime", m.last_error) : null,
          ssl_days_left,
          uptime_pct,
          history,
        };
      });

      const overall =
        enriched.length === 0
          ? "pending"
          : enriched.some((m) => m.status === "down")
            ? "down"
            : enriched.some((m) => m.status === "up")
              ? "up"
              : "pending";

      const uptimes = enriched.map((m) => m.uptime_pct).filter((v): v is number => v !== null);
      const avgUptimePct = uptimes.length
        ? Number((uptimes.reduce((a, b) => a + b, 0) / uptimes.length).toFixed(2))
        : null;
      const httpAvgs = enriched.map((m) => m.avg_latency_ms).filter((v): v is number => v !== null);
      const overallAvgLatencyMs = httpAvgs.length
        ? Math.round(httpAvgs.reduce((a, b) => a + b, 0) / httpAvgs.length)
        : null;
      const sslDays = enriched.map((m) => m.ssl_days_left).filter((v): v is number => v !== null);
      const nearestSslDays = sslDays.length ? Math.min(...sslDays) : null;
      const sslWarnings = sslDays.filter((d) => d <= sslWarnDays).length;

      const summary = {
        total: enriched.length,
        up: enriched.filter((m) => m.status === "up").length,
        down: enriched.filter((m) => m.status === "down").length,
        avg_uptime_pct: avgUptimePct,
        avg_latency_ms: overallAvgLatencyMs,
        nearest_ssl_days: nearestSslDays,
        ssl_warnings: sslWarnings,
      };

      const publicIncidents = incidentsRes.results.map((inc) => ({
        ...inc,
        reason: sanitizePublicReason(inc.kind, inc.reason),
      }));

      const body = JSON.stringify({ overall, summary, generatedAt: now, monitors: enriched, incidents: publicIncidents });
      setCachedStatus(env.DB, body);
      return body;
    })().finally(() => {
      clearStatusInflight(env.DB);
    });
    setStatusInflight(env.DB, pending);
  }

  return { body: await pending, cacheStatus: "MISS" };
}

function renderBadgeSvg(label: string, message: string, color: string): string {
  const safeLabel = escapeHtml(label.slice(0, 42));
  const safeMsg = escapeHtml(message.slice(0, 32));
  const labelW = Math.max(46, Math.round(safeLabel.length * 6.8 + 16));
  const msgW = Math.max(54, Math.round(safeMsg.length * 6.8 + 16));
  const totalW = labelW + msgW;
  const labelX = Math.round(labelW / 2);
  const msgX = labelW + Math.round(msgW / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="20" role="img" aria-label="${safeLabel}: ${safeMsg}">
  <title>${safeLabel}: ${safeMsg}</title>
  <clipPath id="r"><rect width="${totalW}" height="20" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelW}" height="20" fill="#171a18"/>
    <rect x="${labelW}" width="${msgW}" height="20" fill="${color}"/>
  </g>
  <g fill="#f2efe9" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="600">
    <text x="${labelX}" y="14">${safeLabel}</text>
    <text x="${msgX}" y="14">${safeMsg}</text>
  </g>
</svg>`;
}

export async function getMonitorBadgeSvg(env: Env, rawId: string): Promise<{ svg: string; found: boolean }> {
  const id = rawId.endsWith(".svg") ? rawId.slice(0, -4) : rawId;
  const monitor = await env.DB.prepare(
    "SELECT id, name, status, created_at, last_checked_at FROM monitors WHERE id = ? AND is_public = 1 AND is_paused = 0",
  )
    .bind(id)
    .first<Pick<MonitorRow, "id" | "name" | "status" | "created_at" | "last_checked_at">>();

  if (!monitor) {
    return { svg: renderBadgeSvg("status", "unavailable", "#6e685d"), found: false };
  }

  const now = Date.now();
  const since24h = now - DAY_MS;
  const [incRes, logExists] = await Promise.all([
    env.DB.prepare(
      `SELECT started_at, resolved_at
       FROM incidents
       WHERE monitor_id = ? AND kind = 'downtime' AND (resolved_at IS NULL OR resolved_at >= ?)`,
    )
      .bind(monitor.id, since24h)
      .all<{ started_at: number; resolved_at: number | null }>(),
    env.DB.prepare("SELECT 1 AS ok FROM check_logs WHERE monitor_id = ? LIMIT 1")
      .bind(monitor.id)
      .first<{ ok: number }>(),
  ]);
  const downtimeMs = computeDowntimeMs(incRes.results, since24h, now);
  const hasData = Boolean(logExists) || incRes.results.length > 0 || monitor.last_checked_at !== null;
  const uptimePct = computeUptimePct({
    windowStartMs: since24h,
    windowEndMs: now,
    createdAtMs: monitor.created_at,
    downtimeMs,
    hasData,
  });
  const uptimeSuffix = uptimePct != null ? ` ${uptimePct.toFixed(uptimePct === 100 ? 0 : 1)}%` : "";

  const color = monitor.status === "up" ? "#15803d" : monitor.status === "down" ? "#c82829" : "#6e685d";
  const text = monitor.status === "up" ? `up${uptimeSuffix}` : monitor.status === "down" ? "down" : "pending";
  return { svg: renderBadgeSvg(monitor.name, text, color), found: true };
}
