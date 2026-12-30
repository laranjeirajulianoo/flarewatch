import { Hono } from "hono";
import { getMonitorMetrics, listAdminMonitors } from "../application/monitor-metrics-service.js";
import { recordAudit } from "../audit.js";
import { invalidateStatusCache } from "../cache.js";
import { checkSingleMonitor, getMinIntervalSec, runCronCycle } from "../checker.js";
import { encryptMonitorHeaders } from "../crypto.js";
import { clampThreshold, DAY_MS } from "../domain/monitor-policy.js";
import { parsePagination } from "../middleware/auth.js";
import {
  generateToken,
  validateExpectedBody,
  validateExternalUrl,
  validateRequestHeaders,
} from "../security.js";
import type { CheckLogRow, Env, MonitorRow } from "../types.js";

export const adminMonitorRoutes = new Hono<{ Bindings: Env }>();

adminMonitorRoutes.get("/api/admin/monitors", async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"), 20);
  const filter = (c.req.query("filter") || "all").toLowerCase();
  const q = (c.req.query("q") || "").trim().toLowerCase();
  return c.json(await listAdminMonitors(c.env, { page, limit, offset, filter, q }));
});

adminMonitorRoutes.get("/api/admin/monitors/:id/metrics", async (c) => {
  const payload = await getMonitorMetrics(c.env, c.req.param("id"), c.req.query("window"));
  if (!payload) return c.json({ error: "Monitor not found" }, 404);
  return c.json(payload);
});

adminMonitorRoutes.get("/api/admin/monitors/:id/logs", async (c) => {
  const id = c.req.param("id");
  const exists = await c.env.DB.prepare("SELECT id FROM monitors WHERE id = ?").bind(id).first<{ id: string }>();
  if (!exists) return c.json({ error: "Monitor not found" }, 404);

  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"), 20);
  const filter = (c.req.query("filter") || "all").toLowerCase() === "errors" ? "errors" : "all";
  const whereStatus = filter === "errors" ? "AND status = 'down'" : "";

  const [countsRow, rows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS total_all,
              SUM(CASE WHEN status = 'down' THEN 1 ELSE 0 END) AS total_errors
       FROM check_logs
       WHERE monitor_id = ?`,
    )
      .bind(id)
      .first<{ total_all: number; total_errors: number | null }>(),
    c.env.DB.prepare(
      `SELECT id, monitor_id, status, status_code, latency_ms, error, checked_at
       FROM check_logs
       WHERE monitor_id = ? ${whereStatus}
       ORDER BY checked_at DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(id, limit, offset)
      .all<CheckLogRow>(),
  ]);

  const totalAll = Number(countsRow?.total_all ?? 0);
  const totalErrors = Number(countsRow?.total_errors ?? 0);
  const total = filter === "errors" ? totalErrors : totalAll;

  return c.json({
    logs: rows.results,
    filter,
    total,
    total_all: totalAll,
    total_errors: totalErrors,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

adminMonitorRoutes.post("/api/admin/monitors/:id/check-now", async (c) => {
  const id = c.req.param("id");
  const monitor = await c.env.DB.prepare("SELECT * FROM monitors WHERE id = ?").bind(id).first<MonitorRow>();
  if (!monitor) return c.json({ error: "Monitor not found" }, 404);

  const outcome = await checkSingleMonitor(c.env, monitor);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, ...outcome });
});

adminMonitorRoutes.post("/api/admin/monitors", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON body" }, 400);

  const name = String(body.name ?? "").trim();
  const type = body.type === "heartbeat" ? "heartbeat" : "http";
  if (!name || name.length > 100) return c.json({ error: "Name must be 1-100 characters" }, 400);

  const id = generateToken(8);
  let url: string | null = null;
  let expectedBody: string | null = null;
  let requestHeadersStored: string | null = null;
  if (type === "http") {
    const check = validateExternalUrl(String(body.url ?? ""));
    if (!check.ok) return c.json({ error: check.error }, 400);
    url = check.url.toString();

    const bodyCheck = validateExpectedBody(body.expected_body);
    if (!bodyCheck.ok) return c.json({ error: bodyCheck.error }, 400);
    expectedBody = bodyCheck.value;

    const headersCheck = validateRequestHeaders(body.request_headers);
    if (!headersCheck.ok) return c.json({ error: headersCheck.error }, 400);
    requestHeadersStored = await encryptMonitorHeaders(c.env, id, headersCheck.json);
  }

  const minInterval = getMinIntervalSec(c.env);
  const expectedStatus = Math.min(Math.max(Number(body.expected_status ?? 200), 100), 599);
  const intervalSec = Math.min(Math.max(Number(body.interval_sec ?? 60), minInterval), 86400);
  const graceSec = Math.min(Math.max(Number(body.grace_sec ?? 60), 0), 86400);
  const failureThreshold = clampThreshold(body.failure_threshold, 2);
  const recoveryThreshold = clampThreshold(body.recovery_threshold, 1);
  const isPublic = body.is_public === 0 || body.is_public === false ? 0 : 1;
  const checkSsl = type === "http" && body.check_ssl !== 0 && body.check_ssl !== false ? 1 : 0;

  const pingToken = type === "heartbeat" ? generateToken(16) : null;
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO monitors
     (id, name, type, url, method, expected_status, expected_body, request_headers, timeout_ms, interval_sec, grace_sec, failure_threshold, consecutive_failures, recovery_threshold, consecutive_successes, ping_token, check_ssl, is_public, is_paused, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'GET', ?, ?, ?, 8000, ?, ?, ?, 0, ?, 0, ?, ?, ?, 0, 'pending', ?, ?)`,
  )
    .bind(
      id, name, type, url, expectedStatus, expectedBody, requestHeadersStored,
      intervalSec, graceSec, failureThreshold, recoveryThreshold, pingToken, checkSsl, isPublic, now, now,
    )
    .run();

  await recordAudit(c.env, "monitor.create", "monitor", id, name);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, id, ping_token: pingToken }, 201);
});

adminMonitorRoutes.patch("/api/admin/monitors/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON" }, 400);

  const existing = await c.env.DB.prepare("SELECT * FROM monitors WHERE id = ?").bind(id).first<MonitorRow>();
  if (!existing) return c.json({ error: "Monitor not found" }, 404);

  const sets: string[] = [];
  const params: unknown[] = [];

  if (body.is_paused !== undefined) {
    sets.push("is_paused = ?");
    params.push(body.is_paused ? 1 : 0);
  }
  const MAX_SILENCE_MS = 7 * DAY_MS;
  if (body.silence_minutes !== undefined) {
    const mins = Number(body.silence_minutes);
    if (!Number.isFinite(mins) || mins <= 0) {
      sets.push("silenced_until = NULL");
    } else {
      sets.push("silenced_until = ?");
      params.push(Date.now() + Math.min(Math.round(mins * 60_000), MAX_SILENCE_MS));
    }
  } else if (body.silenced_until !== undefined) {
    const ts = body.silenced_until === null ? 0 : Number(body.silenced_until);
    const now = Date.now();
    if (!Number.isFinite(ts) || ts <= now) {
      sets.push("silenced_until = NULL");
    } else {
      sets.push("silenced_until = ?");
      params.push(Math.min(Math.round(ts), now + MAX_SILENCE_MS));
    }
  }
  if (body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (!name || name.length > 100) return c.json({ error: "Name must be 1-100 characters" }, 400);
    sets.push("name = ?");
    params.push(name);
  }
  if (body.interval_sec !== undefined) {
    const minInterval = getMinIntervalSec(c.env);
    sets.push("interval_sec = ?");
    params.push(Math.min(Math.max(Number(body.interval_sec ?? 60), minInterval), 86400));
  }
  if (body.grace_sec !== undefined) {
    sets.push("grace_sec = ?");
    params.push(Math.min(Math.max(Number(body.grace_sec ?? 60), 0), 86400));
  }
  if (body.failure_threshold !== undefined) {
    sets.push("failure_threshold = ?");
    params.push(clampThreshold(body.failure_threshold, 2));
  }
  if (body.recovery_threshold !== undefined) {
    sets.push("recovery_threshold = ?");
    params.push(clampThreshold(body.recovery_threshold, 1));
  }
  if (body.is_public !== undefined) {
    sets.push("is_public = ?");
    params.push(body.is_public === 0 || body.is_public === false ? 0 : 1);
  }

  if (existing.type === "http") {
    if (body.url !== undefined) {
      const check = validateExternalUrl(String(body.url ?? ""));
      if (!check.ok) return c.json({ error: check.error }, 400);
      sets.push("url = ?");
      params.push(check.url.toString());
    }
    if (body.expected_status !== undefined) {
      sets.push("expected_status = ?");
      params.push(Math.min(Math.max(Number(body.expected_status ?? 200), 100), 599));
    }
    if (body.expected_body !== undefined) {
      const bodyCheck = validateExpectedBody(body.expected_body);
      if (!bodyCheck.ok) return c.json({ error: bodyCheck.error }, 400);
      sets.push("expected_body = ?");
      params.push(bodyCheck.value);
    }
    if (body.clear_request_headers === true) {
      sets.push("request_headers = NULL");
    } else if (body.request_headers !== undefined) {
      const hasContent =
        typeof body.request_headers === "string"
          ? body.request_headers.trim() !== ""
          : Boolean(body.request_headers && typeof body.request_headers === "object" && Object.keys(body.request_headers).length > 0);
      if (hasContent) {
        const headersCheck = validateRequestHeaders(body.request_headers);
        if (!headersCheck.ok) return c.json({ error: headersCheck.error }, 400);
        const encrypted = await encryptMonitorHeaders(c.env, id, headersCheck.json);
        sets.push("request_headers = ?");
        params.push(encrypted);
      }
    }
    if (body.check_ssl !== undefined) {
      sets.push("check_ssl = ?");
      params.push(body.check_ssl === 0 || body.check_ssl === false ? 0 : 1);
    }
  }

  if (sets.length === 0) return c.json({ ok: true });

  sets.push("updated_at = ?");
  params.push(Date.now(), id);

  await c.env.DB.prepare(`UPDATE monitors SET ${sets.join(", ")} WHERE id = ?`).bind(...params).run();

  const action =
    body.is_paused !== undefined
      ? body.is_paused
        ? "monitor.pause"
        : "monitor.resume"
      : body.silence_minutes !== undefined || body.silenced_until !== undefined
        ? "monitor.silence"
        : "monitor.update";
  await recordAudit(c.env, action, "monitor", id, existing.name);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminMonitorRoutes.delete("/api/admin/monitors/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT name FROM monitors WHERE id = ?")
    .bind(id)
    .first<{ name: string }>();
  await c.env.DB.prepare("DELETE FROM monitors WHERE id = ?").bind(id).run();
  await recordAudit(c.env, "monitor.delete", "monitor", id, existing?.name);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminMonitorRoutes.post("/api/admin/check-now", async (c) => {
  const stats = await runCronCycle(c.env);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, ...stats });
});
