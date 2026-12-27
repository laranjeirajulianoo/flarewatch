import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  clearStatusInflight,
  getCachedStatus,
  getStatusInflight,
  invalidateStatusCache,
  setCachedStatus,
  setStatusInflight,
} from "../cache.js";
import { performHttpCheck, recordHeartbeatPing } from "../checker.js";
import { computeDowntimeMs, computeUptimePct } from "../domain/metrics.js";
import { checkLoginLimit, clearLoginFailures, recordLoginFailure } from "../login-limit.js";
import { COOKIE_NAME, isAdminAuthorized } from "../middleware/auth.js";
import {
  escapeHtml,
  parseMaxLogoBytes,
  timingSafeEqualStr,
  validateExpectedBody,
  validateExternalUrl,
  validateLogoDataUri,
} from "../security.js";
import { createSession, SESSION_TTL_SEC } from "../session.js";
import { buildThemeOverrideCss } from "../theme.js";
import type { CheckLogRow, Env, MonitorRow } from "../types.js";
import { renderAdminPage } from "../ui/admin-page.js";
import { renderStatusPage } from "../ui/status-page.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function getClientIpKey(header: (name: string) => string | undefined): string {
  const cfIp = header("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 128);
  const xff = header("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff.slice(0, 128);
  const realIp = header("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 128);
  return "unknown";
}

function resolveEnvLogoUrl(env: Env): string | null {
  const raw = env.BRAND_LOGO_URL?.trim() || "";
  if (!raw) return null;
  const check = validateExternalUrl(raw);
  return check.ok ? check.url.toString() : null;
}

async function loadBranding(env: Env): Promise<{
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
    return { siteTitle: defaultTitle, logoUrl: envLogo, hideAdminLink: envHide, theme: buildThemeOverrideCss("instrument", null) };
  }
}

export const publicRoutes = new Hono<{ Bindings: Env }>();

publicRoutes.get("/brand/logo", async (c) => {
  const row = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'brand_logo_data'").first<{
    value: string;
  }>();
  if (!row?.value) return c.notFound();
  const decoded = validateLogoDataUri(row.value, parseMaxLogoBytes(c.env.MAX_LOGO_KB));
  if (!decoded.ok) return c.notFound();
  return new Response(decoded.bytes, {
    headers: {
      "Content-Type": decoded.mime,
      "Cache-Control": "public, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

publicRoutes.get("/", async (c) => {
  const brand = await loadBranding(c.env);
  return c.html(renderStatusPage(brand.siteTitle, brand.theme, brand.logoUrl, brand.hideAdminLink));
});

publicRoutes.get("/admin", async (c) => {
  const authed = await isAdminAuthorized(c, getCookie(c, COOKIE_NAME));
  const brand = await loadBranding(c.env);
  return c.html(renderAdminPage(brand.siteTitle, authed, brand.theme, brand.logoUrl));
});

publicRoutes.get("/api/status", async (c) => {
  const now = Date.now();
  const cached = getCachedStatus(c.env.DB, now);
  if (cached) {
    return new Response(cached, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
        "X-Cache": "HIT",
      },
    });
  }

  let pending = getStatusInflight(c.env.DB);
  if (!pending) {
    pending = (async () => {
      const since24h = now - DAY_MS;
      const sslWarnDays = Math.max(Number(c.env.SSL_WARN_DAYS || "14"), 1);
      const [monitorsRes, logsRes, incidentsRes, downtime24hRes] = await Promise.all([
        c.env.DB.prepare(
          "SELECT * FROM monitors WHERE is_public = 1 AND is_paused = 0 ORDER BY created_at ASC",
        ).all<MonitorRow>(),
        c.env.DB.prepare(
          `SELECT monitor_id, status, latency_ms, checked_at FROM (
             SELECT l.monitor_id, l.status, l.latency_ms, l.checked_at,
                    ROW_NUMBER() OVER (PARTITION BY l.monitor_id ORDER BY l.checked_at DESC) AS rn
             FROM check_logs l
             JOIN monitors m ON m.id = l.monitor_id
             WHERE m.is_public = 1 AND m.is_paused = 0
           ) WHERE rn <= 45
           ORDER BY checked_at ASC`,
        ).all<Pick<CheckLogRow, "monitor_id" | "status" | "latency_ms" | "checked_at">>(),
        c.env.DB.prepare(
          `SELECT i.id, i.kind, i.started_at, i.resolved_at, i.reason, m.name AS monitor_name
           FROM incidents i
           JOIN monitors m ON m.id = i.monitor_id
           WHERE m.is_public = 1
           ORDER BY i.started_at DESC
           LIMIT 15`,
        ).all<{
          id: number;
          kind: string;
          started_at: number;
          resolved_at: number | null;
          reason: string | null;
          monitor_name: string;
        }>(),
        c.env.DB.prepare(
          `SELECT i.monitor_id, i.started_at, i.resolved_at
           FROM incidents i
           JOIN monitors m ON m.id = i.monitor_id
           WHERE m.is_public = 1 AND m.is_paused = 0 AND i.kind = 'downtime'
             AND (i.resolved_at IS NULL OR i.resolved_at >= ?)`,
        )
          .bind(since24h)
          .all<{ monitor_id: string; started_at: number; resolved_at: number | null }>(),
      ]);

      const sanitizePublicReason = (kind: string, raw: string | null | undefined): string => {
        if (kind === "ssl_expiring") return "SSL certificate expiring soon";
        const msg = (raw || "").toLowerCase();
        if (msg.includes("ssl certificate") || msg.includes("ssl/tls")) return "SSL certificate error";
        if (msg.includes("timed out") || msg.includes("timeout")) return "Service unresponsive";
        if (msg.includes("heartbeat") || msg.includes("check-in") || msg.includes("missed")) {
          return "Missed scheduled check-in";
        }
        return "Service unavailable";
      };

      const logsByMonitor = new Map<string, Array<Pick<CheckLogRow, "status" | "latency_ms" | "checked_at">>>();
      for (const row of logsRes.results) {
        let arr = logsByMonitor.get(row.monitor_id);
        if (!arr) {
          arr = [];
          logsByMonitor.set(row.monitor_id, arr);
        }
        arr.push({ status: row.status, latency_ms: row.latency_ms, checked_at: row.checked_at });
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

      const body = JSON.stringify({
        overall,
        summary,
        generatedAt: now,
        monitors: enriched,
        incidents: publicIncidents,
      });
      setCachedStatus(c.env.DB, body);
      return body;
    })().finally(() => {
      clearStatusInflight(c.env.DB);
    });
    setStatusInflight(c.env.DB, pending);
  }

  const body = await pending;
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
      "X-Cache": "MISS",
    },
  });
});

const ALLOWED_PING_METHODS = new Set(["GET", "POST", "HEAD"]);

async function handleHeartbeatPing(c: Context<{ Bindings: Env }>, token: string) {
  if (!ALLOWED_PING_METHODS.has(c.req.method.toUpperCase())) {
    c.header("Allow", "GET, POST, HEAD");
    return c.json({ ok: false, error: "Method not allowed" }, 405);
  }
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex");
  const trimmed = token.trim();
  if (!trimmed) return c.json({ ok: false, error: "Missing ping token" }, 401);
  const mon = await recordHeartbeatPing(c.env, trimmed);
  if (!mon) return c.json({ ok: false, error: "Unknown ping token" }, 404);
  if (mon.status !== "up") invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, monitor: mon.name, status: "up" });
}

publicRoutes.all("/api/ping/:token", (c) => handleHeartbeatPing(c, c.req.param("token")));

publicRoutes.all("/api/ping", (c) => {
  const authHeader = c.req.header("authorization") || "";
  const bearer = /^Bearer\s+(.+)$/i.exec(authHeader.trim())?.[1];
  const headerToken = c.req.header("x-ping-token") || bearer || "";
  return handleHeartbeatPing(c, headerToken);
});

publicRoutes.get("/health", async (c) => {
  c.header("Cache-Control", "no-store");
  const now = Date.now();
  try {
    await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    return c.json({ ok: true, status: "healthy", timestamp: now });
  } catch {
    return c.json({ ok: false, status: "unhealthy", timestamp: now, error: "Database unavailable" }, 503);
  }
});

publicRoutes.post("/api/admin/login", async (c) => {
  const body = await c.req.json<{ token?: string }>().catch(() => ({ token: "" }));
  const expected = c.env.ADMIN_TOKEN?.trim();
  if (!expected) {
    return c.json({ error: "ADMIN_TOKEN secret is not configured on the Worker." }, 503);
  }
  const clientKey = getClientIpKey((name) => c.req.header(name));
  const limit = await checkLoginLimit(c.env.DB, clientKey);
  if (limit.blocked) {
    c.header("Retry-After", String(limit.retryAfterSec));
    const mins = Math.max(1, Math.ceil(limit.retryAfterSec / 60));
    return c.json({ error: `Too many failed attempts. Try again in ${mins}m.` }, 429);
  }
  if (!body.token || !timingSafeEqualStr(body.token.trim(), expected)) {
    await recordLoginFailure(c.env.DB, clientKey);
    return c.json({ error: "Invalid credentials" }, 401);
  }
  await clearLoginFailures(c.env.DB, clientKey);
  const sessionCookie = await createSession(expected);
  const isHttps = c.req.url.startsWith("https://");
  setCookie(c, COOKIE_NAME, sessionCookie, {
    httpOnly: true,
    sameSite: "Strict",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
  return c.json({ ok: true });
});

publicRoutes.post("/api/admin/logout", (c) => {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
  const isCfAccess = Boolean(c.req.header("cf-access-jwt-assertion"));
  if (!isCfAccess) return c.json({ ok: true, redirect: null });

  deleteCookie(c, "CF_Authorization", { path: "/" });
  const team = c.env.CF_ACCESS_TEAM_DOMAIN?.trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  if (!team) return c.json({ ok: true, redirect: "/cdn-cgi/access/logout" });

  const returnTo = `${new URL(c.req.url).origin}/`;
  return c.json({ ok: true, redirect: `https://${team}/cdn-cgi/access/logout?returnTo=${encodeURIComponent(returnTo)}` });
});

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

publicRoutes.get("/badge/:id", async (c) => {
  const rawId = c.req.param("id");
  const id = rawId.endsWith(".svg") ? rawId.slice(0, -4) : rawId;
  const monitor = await c.env.DB.prepare(
    "SELECT id, name, status, created_at, last_checked_at FROM monitors WHERE id = ? AND is_public = 1 AND is_paused = 0",
  )
    .bind(id)
    .first<Pick<MonitorRow, "id" | "name" | "status" | "created_at" | "last_checked_at">>();

  if (!monitor) {
    return new Response(renderBadgeSvg("status", "unavailable", "#6e685d"), {
      status: 404,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60",
      },
    });
  }

  const now = Date.now();
  const since24h = now - DAY_MS;
  const [incRes, logExists] = await Promise.all([
    c.env.DB.prepare(
      `SELECT started_at, resolved_at
       FROM incidents
       WHERE monitor_id = ? AND kind = 'downtime' AND (resolved_at IS NULL OR resolved_at >= ?)`,
    )
      .bind(monitor.id, since24h)
      .all<{ started_at: number; resolved_at: number | null }>(),
    c.env.DB.prepare("SELECT 1 AS ok FROM check_logs WHERE monitor_id = ? LIMIT 1")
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
  const text =
    monitor.status === "up"
      ? `up${uptimeSuffix}`
      : monitor.status === "down"
        ? "down"
        : "pending";

  return new Response(renderBadgeSvg(monitor.name, text, color), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

const PEER_PROBE_WINDOW_MS = 60_000;
const PEER_PROBE_MAX_REQUESTS = 60;
const peerProbeHits = new Map<string, number[]>();

function checkPeerProbeRateLimit(key: string, now: number): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const cutoff = now - PEER_PROBE_WINDOW_MS;
  const list = (peerProbeHits.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length >= PEER_PROBE_MAX_REQUESTS) {
    peerProbeHits.set(key, list);
    const oldest = list[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + PEER_PROBE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  list.push(now);
  peerProbeHits.set(key, list);
  if (peerProbeHits.size > 256) {
    for (const [k, v] of peerProbeHits) {
      if (v.every((ts) => ts <= cutoff)) peerProbeHits.delete(k);
    }
  }
  return { allowed: true };
}

function isHostInAllowlist(hostname: string, allowlistEnv: string | undefined): boolean {
  if (!allowlistEnv?.trim()) return false;
  const target = hostname.toLowerCase();
  const entries = allowlistEnv
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const entry of entries) {
    if (entry.startsWith("*.")) {
      const suffix = entry.slice(1); // ".example.com"
      if (target.endsWith(suffix) && target.length > suffix.length) return true;
    } else if (target === entry) {
      return true;
    }
  }
  return false;
}

async function isPeerTargetAllowed(env: Env, targetUrl: URL): Promise<boolean> {
  if (isHostInAllowlist(targetUrl.hostname, env.PEER_ALLOWLIST_HOSTS)) return true;
  const normalized = targetUrl.toString();
  const withoutTrailingSlash = normalized.endsWith("/") ? normalized.slice(0, -1) : `${normalized}/`;
  const row = await env.DB.prepare(
    "SELECT id FROM monitors WHERE type = 'http' AND (url = ? OR url = ?) LIMIT 1",
  )
    .bind(normalized, withoutTrailingSlash)
    .first<{ id: string }>();
  return Boolean(row);
}

publicRoutes.post("/api/peer/probe", async (c) => {
  const expectedToken = c.env.PEER_VERIFY_TOKEN?.trim();
  if (!expectedToken) {
    return c.json({ error: "Not found" }, 404);
  }

  const authHeader = c.req.header("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match || !timingSafeEqualStr(match[1].trim(), expectedToken)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const now = Date.now();
  const rateKey = `${expectedToken.slice(0, 8)}:${getClientIpKey((name) => c.req.header(name))}`;
  const rate = checkPeerProbeRateLimit(rateKey, now);
  if (!rate.allowed) {
    c.header("Retry-After", String(rate.retryAfterSec));
    return c.json({ error: "Too many peer probe requests" }, 429);
  }

  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);

  const urlCheck = validateExternalUrl(String(body.url ?? ""));
  if (!urlCheck.ok) return c.json({ error: urlCheck.error }, 400);

  const rawMethod = String(body.method ?? "GET").trim().toUpperCase();
  if (rawMethod !== "GET" && rawMethod !== "HEAD") {
    return c.json({ error: "Peer probe only supports GET and HEAD methods" }, 400);
  }

  const allowedTarget = await isPeerTargetAllowed(c.env, urlCheck.url);
  if (!allowedTarget) {
    return c.json({ error: "Target URL is not in this peer's allowlist" }, 403);
  }

  const bodyCheck = validateExpectedBody(body.expected_body);
  if (!bodyCheck.ok) return c.json({ error: bodyCheck.error }, 400);

  const expectedStatus = Math.min(Math.max(Number(body.expected_status ?? 200), 100), 599);
  const timeoutMs = Math.min(Math.max(Number(body.timeout_ms ?? 5000), 1000), 10000);

  const synthetic: MonitorRow = {
    id: "peer-probe",
    name: "Peer Probe",
    type: "http",
    url: urlCheck.url.toString(),
    method: rawMethod,
    expected_status: expectedStatus,
    expected_body: bodyCheck.value,
    request_headers: null,
    timeout_ms: timeoutMs,
    interval_sec: 60,
    grace_sec: 0,
    ping_token: null,
    check_ssl: 0,
    ssl_expires_at: null,
    ssl_last_checked_at: null,
    ssl_alerted: 0,
    is_public: 0,
    is_paused: 0,
    status: "pending",
    last_checked_at: null,
    last_ping_at: null,
    last_latency_ms: null,
    last_error: null,
    created_at: now,
    updated_at: now,
  };

  const res = await performHttpCheck(synthetic);
  return c.json({
    ok: true,
    status: res.status,
    statusCode: res.statusCode,
    latencyMs: res.latencyMs,
    error: res.error,
  });
});

