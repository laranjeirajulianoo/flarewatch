import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { executePeerProbe } from "../application/peer-probe-service.js";
import { getMonitorBadgeSvg, getPublicStatusPayload, loadBranding } from "../application/status-service.js";
import { invalidateStatusCache } from "../cache.js";
import { recordHeartbeatPing } from "../checker.js";
import { resolveLocale } from "../i18n/index.js";
import { checkLoginLimit, clearLoginFailures, recordLoginFailure } from "../login-limit.js";
import { COOKIE_NAME, isAdminAuthorized } from "../middleware/auth.js";
import { parseMaxLogoBytes, timingSafeEqualStr, validateLogoDataUri } from "../security.js";
import { createSession, SESSION_TTL_SEC } from "../session.js";
import type { Env } from "../types.js";
import { renderAdminPage } from "../ui/admin-page.js";
import { renderStatusPage } from "../ui/status-page.js";

function getClientIpKey(header: (name: string) => string | undefined): string {
  const cfIp = header("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 128);
  const xff = header("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return xff.slice(0, 128);
  const realIp = header("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 128);
  return "unknown";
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
  return c.html(
    renderStatusPage(brand.siteTitle, brand.theme, brand.logoUrl, brand.hideAdminLink, resolveLocale(c.env.LOCALE)),
  );
});

publicRoutes.get("/admin", async (c) => {
  const [brand, authed] = await Promise.all([
    loadBranding(c.env),
    isAdminAuthorized(c, getCookie(c, COOKIE_NAME)),
  ]);
  return c.html(renderAdminPage(brand.siteTitle, authed, brand.theme, brand.logoUrl, resolveLocale(c.env.LOCALE)));
});

publicRoutes.get("/api/status", async (c) => {
  const { body, cacheStatus } = await getPublicStatusPayload(c.env);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=15, stale-while-revalidate=30",
      "X-Cache": cacheStatus,
    },
  });
});

const ALLOWED_PING_METHODS = new Set(["GET", "POST", "HEAD"]);

async function handleHeartbeatPing(c: Context<{ Bindings: Env }>, token: string) {
  const method = c.req.method.toUpperCase();
  if (!ALLOWED_PING_METHODS.has(method)) {
    c.header("Allow", "GET, POST, HEAD");
    return c.json({ ok: false, error: "Method not allowed" }, 405);
  }
  const requirePost = ["1", "true"].includes((c.env.HEARTBEAT_REQUIRE_POST || "").trim().toLowerCase());
  if (requirePost && method !== "POST") {
    c.header("Allow", "POST");
    return c.json(
      { ok: false, error: "Heartbeat pings require POST (HEARTBEAT_REQUIRE_POST is enabled)" },
      405,
    );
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

publicRoutes.get("/badge/:id", async (c) => {
  const { svg, found } = await getMonitorBadgeSvg(c.env, c.req.param("id"));
  return new Response(svg, {
    status: found ? 200 : 404,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

publicRoutes.post("/api/peer/probe", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  const result = await executePeerProbe(c.env, {
    authHeader: c.req.header("authorization") || "",
    clientIp: getClientIpKey((name) => c.req.header(name)),
    body,
  });
  if (!result.ok) {
    if (result.retryAfterSec !== undefined) c.header("Retry-After", String(result.retryAfterSec));
    return c.json({ error: result.error }, result.status);
  }
  return c.json(result.payload, result.status);
});
