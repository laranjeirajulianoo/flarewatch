import { Hono } from "hono";
import { invalidateStatusCache } from "../cache.js";
import { runCronCycle } from "../checker.js";
import { decryptMonitorHeaders, encryptMonitorHeaders } from "../crypto.js";
import { parsePagination } from "../middleware/auth.js";
import {
  generateToken,
  parseStoredRequestHeaders,
  validateExpectedBody,
  validateExternalUrl,
  validateRequestHeaders,
} from "../security.js";
import type { Env, MonitorRow } from "../types.js";

export const adminMonitorRoutes = new Hono<{ Bindings: Env }>();

async function redactMonitorForAdmin(env: Env, row: MonitorRow) {
  const decrypted = await decryptMonitorHeaders(env, row.id, row.request_headers);
  const headerNames = Object.keys(parseStoredRequestHeaders(decrypted));
  return {
    ...row,
    request_headers: null,
    has_custom_headers: headerNames.length > 0 || Boolean(row.request_headers),
    custom_header_names: headerNames,
  };
}

adminMonitorRoutes.get("/api/admin/monitors", async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"), 20);
  const filter = (c.req.query("filter") || "all").toLowerCase();
  const q = (c.req.query("q") || "").trim().toLowerCase();

  const where: string[] = [];
  const params: unknown[] = [];
  if (filter === "http" || filter === "heartbeat") {
    where.push("type = ?");
    params.push(filter);
  } else if (filter === "down") {
    where.push("status = 'down'");
  }
  if (q) {
    where.push("(LOWER(name) LIKE ? OR LOWER(COALESCE(url, '')) LIKE ?)");
    params.push(`%${q}%`, `%${q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [countRow, rows] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS total FROM monitors ${whereSql}`)
      .bind(...params)
      .first<{ total: number }>(),
    c.env.DB.prepare(`SELECT * FROM monitors ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...params, limit, offset)
      .all<MonitorRow>(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const redacted = await Promise.all(rows.results.map((r) => redactMonitorForAdmin(c.env, r)));
  return c.json({
    monitors: redacted,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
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

  const expectedStatus = Math.min(Math.max(Number(body.expected_status ?? 200), 100), 599);
  const intervalSec = Math.min(Math.max(Number(body.interval_sec ?? 60), 30), 86400);
  const graceSec = Math.min(Math.max(Number(body.grace_sec ?? 60), 0), 86400);
  const failureThreshold = Math.min(Math.max(Math.round(Number(body.failure_threshold ?? 2) || 2), 1), 10);
  const isPublic = body.is_public === 0 || body.is_public === false ? 0 : 1;
  const checkSsl = type === "http" && body.check_ssl !== 0 && body.check_ssl !== false ? 1 : 0;

  const pingToken = type === "heartbeat" ? generateToken(16) : null;
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO monitors
     (id, name, type, url, method, expected_status, expected_body, request_headers, timeout_ms, interval_sec, grace_sec, failure_threshold, consecutive_failures, ping_token, check_ssl, is_public, is_paused, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'GET', ?, ?, ?, 8000, ?, ?, ?, 0, ?, ?, ?, 0, 'pending', ?, ?)`,
  )
    .bind(
      id,
      name,
      type,
      url,
      expectedStatus,
      expectedBody,
      requestHeadersStored,
      intervalSec,
      graceSec,
      failureThreshold,
      pingToken,
      checkSsl,
      isPublic,
      now,
      now,
    )
    .run();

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
  if (body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (!name || name.length > 100) return c.json({ error: "Name must be 1-100 characters" }, 400);
    sets.push("name = ?");
    params.push(name);
  }
  if (body.interval_sec !== undefined) {
    sets.push("interval_sec = ?");
    params.push(Math.min(Math.max(Number(body.interval_sec ?? 60), 30), 86400));
  }
  if (body.grace_sec !== undefined) {
    sets.push("grace_sec = ?");
    params.push(Math.min(Math.max(Number(body.grace_sec ?? 60), 0), 86400));
  }
  if (body.failure_threshold !== undefined) {
    sets.push("failure_threshold = ?");
    params.push(Math.min(Math.max(Math.round(Number(body.failure_threshold ?? 2) || 2), 1), 10));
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

  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminMonitorRoutes.delete("/api/admin/monitors/:id", async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM monitors WHERE id = ?").bind(id).run();
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminMonitorRoutes.post("/api/admin/check-now", async (c) => {
  const stats = await runCronCycle(c.env);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, ...stats });
});
