import { decryptMonitorHeaders } from "../crypto.js";
import { computeDowntimeMs, computeUptimePct } from "../domain/metrics.js";
import { DAY_MS } from "../domain/monitor-policy.js";
import { parseStoredRequestHeaders } from "../security.js";
import type { Env, MonitorRow } from "../types.js";

const HOUR_MS = 60 * 60 * 1000;

interface WindowSpec {
  key: "24h" | "7d" | "30d";
  durationMs: number;
  bucketCount: number;
  bucketMs: number;
  bucketLabel: string;
}

const WINDOW_SPECS: Record<"24h" | "7d" | "30d", WindowSpec> = {
  "24h": { key: "24h", durationMs: DAY_MS, bucketCount: 48, bucketMs: 30 * 60 * 1000, bucketLabel: "30m" },
  "7d": { key: "7d", durationMs: 7 * DAY_MS, bucketCount: 42, bucketMs: 4 * HOUR_MS, bucketLabel: "4h" },
  "30d": { key: "30d", durationMs: 30 * DAY_MS, bucketCount: 30, bucketMs: DAY_MS, bucketLabel: "1d" },
};

function resolveWindow(raw: string | undefined): WindowSpec {
  const k = (raw || "24h").toLowerCase();
  if (k === "7d") return WINDOW_SPECS["7d"];
  if (k === "30d") return WINDOW_SPECS["30d"];
  return WINDOW_SPECS["24h"];
}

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

export async function listAdminMonitors(
  env: Env,
  opts: { page: number; limit: number; offset: number; filter: string; q: string },
) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.filter === "http" || opts.filter === "heartbeat") {
    where.push("type = ?");
    params.push(opts.filter);
  } else if (opts.filter === "down") {
    where.push("status = 'down'");
  }
  if (opts.q) {
    where.push("(LOWER(name) LIKE ? OR LOWER(COALESCE(url, '')) LIKE ?)");
    params.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [countRow, rows] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS total FROM monitors ${whereSql}`)
      .bind(...params)
      .first<{ total: number }>(),
    env.DB.prepare(`SELECT * FROM monitors ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(...params, opts.limit, opts.offset)
      .all<MonitorRow>(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const ids = rows.results.map((r) => r.id);
  const now = Date.now();
  const since = now - DAY_MS;
  const checksMap = new Map<string, number>();
  const incidentsByMonitor = new Map<string, Array<{ started_at: number; resolved_at: number | null }>>();

  if (ids.length > 0) {
    const placeholders = ids.map(() => "?").join(", ");
    const [stats, incRes] = await Promise.all([
      env.DB.prepare(
        `SELECT monitor_id, COUNT(*) AS total_checks
         FROM check_logs
         WHERE monitor_id IN (${placeholders}) AND checked_at >= ?
         GROUP BY monitor_id`,
      )
        .bind(...ids, since)
        .all<{ monitor_id: string; total_checks: number }>(),
      env.DB.prepare(
        `SELECT monitor_id, started_at, resolved_at
         FROM incidents
         WHERE monitor_id IN (${placeholders}) AND kind = 'downtime'
           AND (resolved_at IS NULL OR resolved_at >= ?)`,
      )
        .bind(...ids, since)
        .all<{ monitor_id: string; started_at: number; resolved_at: number | null }>(),
    ]);

    for (const s of stats.results) {
      checksMap.set(s.monitor_id, Number(s.total_checks ?? 0));
    }
    for (const inc of incRes.results) {
      let arr = incidentsByMonitor.get(inc.monitor_id);
      if (!arr) {
        arr = [];
        incidentsByMonitor.set(inc.monitor_id, arr);
      }
      arr.push({ started_at: inc.started_at, resolved_at: inc.resolved_at });
    }
  }

  const monitors = await Promise.all(
    rows.results.map(async (r) => {
      const base = await redactMonitorForAdmin(env, r);
      const checks24h = checksMap.get(r.id) ?? 0;
      const incs = incidentsByMonitor.get(r.id) ?? [];
      const downtimeMs = computeDowntimeMs(incs, since, now);
      const hasData = checks24h > 0 || incs.length > 0 || r.last_checked_at !== null;
      const uptime24h = computeUptimePct({
        windowStartMs: since,
        windowEndMs: now,
        createdAtMs: r.created_at,
        downtimeMs,
        hasData,
      });
      return { ...base, uptime_24h: uptime24h, checks_24h: checks24h };
    }),
  );

  return {
    monitors,
    total,
    page: opts.page,
    limit: opts.limit,
    totalPages: Math.max(1, Math.ceil(total / opts.limit)),
  };
}

export async function getMonitorMetrics(env: Env, id: string, windowQuery: string | undefined) {
  const spec = resolveWindow(windowQuery);
  const monitor = await env.DB.prepare("SELECT * FROM monitors WHERE id = ?").bind(id).first<MonitorRow>();
  if (!monitor) return null;

  const nowMs = Date.now();
  const startMs = nowMs - spec.durationMs;
  const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);

  const [redactedMonitor, summaryRow, bucketRows, incidentRows] = await Promise.all([
    redactMonitorForAdmin(env, monitor),
    env.DB.prepare(
      `SELECT COUNT(*) AS total_checks,
              SUM(CASE WHEN status = 'up' THEN 1 ELSE 0 END) AS up_checks,
              SUM(CASE WHEN status = 'down' THEN 1 ELSE 0 END) AS down_checks,
              SUM(CASE WHEN status = 'up' AND latency_ms IS NOT NULL THEN 1 ELSE 0 END) AS latency_count,
              AVG(CASE WHEN status = 'up' AND latency_ms IS NOT NULL THEN latency_ms END) AS avg_latency_ms
       FROM check_logs
       WHERE monitor_id = ? AND checked_at >= ? AND checked_at <= ?`,
    )
      .bind(id, startMs, nowMs)
      .first<{
        total_checks: number;
        up_checks: number | null;
        down_checks: number | null;
        latency_count: number;
        avg_latency_ms: number | null;
      }>(),
    env.DB.prepare(
      `SELECT CAST((checked_at - ?) / ? AS INTEGER) AS bucket_idx,
              COUNT(*) AS total,
              SUM(CASE WHEN status = 'up' THEN 1 ELSE 0 END) AS up_count,
              SUM(CASE WHEN status = 'down' THEN 1 ELSE 0 END) AS down_count,
              AVG(CASE WHEN status = 'up' AND latency_ms IS NOT NULL THEN latency_ms END) AS avg_latency_ms,
              MAX(CASE WHEN status = 'up' AND latency_ms IS NOT NULL THEN latency_ms END) AS max_latency_ms
       FROM check_logs
       WHERE monitor_id = ? AND checked_at >= ? AND checked_at <= ?
       GROUP BY bucket_idx
       ORDER BY bucket_idx ASC`,
    )
      .bind(startMs, spec.bucketMs, id, startMs, nowMs)
      .all<{
        bucket_idx: number;
        total: number;
        up_count: number;
        down_count: number;
        avg_latency_ms: number | null;
        max_latency_ms: number | null;
      }>(),
    env.DB.prepare(
      `SELECT id, kind, started_at, resolved_at, reason
       FROM incidents
       WHERE monitor_id = ?
       ORDER BY started_at DESC
       LIMIT 50`,
    )
      .bind(id)
      .all<{ id: number; kind: string; started_at: number; resolved_at: number | null; reason: string | null }>(),
  ]);

  const totalChecks = Number(summaryRow?.total_checks ?? 0);
  const upChecks = Number(summaryRow?.up_checks ?? 0);
  const downChecks = Number(summaryRow?.down_checks ?? 0);
  const latencyCount = Number(summaryRow?.latency_count ?? 0);

  let latency: { avg_ms: number; p50_ms: number; p95_ms: number; p99_ms: number } | null = null;
  if (monitor.type === "http" && latencyCount > 0 && summaryRow?.avg_latency_ms != null) {
    const off50 = Math.min(latencyCount - 1, Math.max(0, Math.ceil(0.5 * latencyCount) - 1));
    const off95 = Math.min(latencyCount - 1, Math.max(0, Math.ceil(0.95 * latencyCount) - 1));
    const off99 = Math.min(latencyCount - 1, Math.max(0, Math.ceil(0.99 * latencyCount) - 1));
    const pctSql = `SELECT latency_ms FROM check_logs
                    WHERE monitor_id = ? AND checked_at >= ? AND checked_at <= ? AND status = 'up' AND latency_ms IS NOT NULL
                    ORDER BY latency_ms ASC LIMIT 1 OFFSET ?`;
    const [r50, r95, r99] = await Promise.all([
      env.DB.prepare(pctSql).bind(id, startMs, nowMs, off50).first<{ latency_ms: number }>(),
      env.DB.prepare(pctSql).bind(id, startMs, nowMs, off95).first<{ latency_ms: number }>(),
      env.DB.prepare(pctSql).bind(id, startMs, nowMs, off99).first<{ latency_ms: number }>(),
    ]);
    const avgMs = Math.round(Number(summaryRow.avg_latency_ms));
    latency = {
      avg_ms: avgMs,
      p50_ms: Math.round(Number(r50?.latency_ms ?? avgMs)),
      p95_ms: Math.round(Number(r95?.latency_ms ?? avgMs)),
      p99_ms: Math.round(Number(r99?.latency_ms ?? avgMs)),
    };
  }

  const bucketMap = new Map<
    number,
    { total: number; up: number; down: number; avgLatencyMs: number | null; maxLatencyMs: number | null }
  >();
  for (const row of bucketRows.results) {
    const idx = Math.min(spec.bucketCount - 1, Math.max(0, Number(row.bucket_idx)));
    const prev = bucketMap.get(idx);
    const totalB = Number(row.total ?? 0);
    const upB = Number(row.up_count ?? 0);
    const downB = Number(row.down_count ?? 0);
    const avgB = row.avg_latency_ms != null ? Math.round(Number(row.avg_latency_ms)) : null;
    const maxB = row.max_latency_ms != null ? Math.round(Number(row.max_latency_ms)) : null;
    if (!prev) {
      bucketMap.set(idx, { total: totalB, up: upB, down: downB, avgLatencyMs: avgB, maxLatencyMs: maxB });
    } else {
      prev.total += totalB;
      prev.up += upB;
      prev.down += downB;
      if (avgB != null) prev.avgLatencyMs = prev.avgLatencyMs == null ? avgB : Math.round((prev.avgLatencyMs + avgB) / 2);
      if (maxB != null) prev.maxLatencyMs = prev.maxLatencyMs == null ? maxB : Math.max(prev.maxLatencyMs, maxB);
    }
  }

  const buckets = Array.from({ length: spec.bucketCount }, (_, idx) => {
    const startAt = startMs + idx * spec.bucketMs;
    const endAt = Math.min(nowMs, startAt + spec.bucketMs);
    const b = bucketMap.get(idx);
    if (!b || b.total === 0) {
      return { idx, start_at: startAt, end_at: endAt, total: 0, up: 0, down: 0, status: "empty" as const, avg_latency_ms: null, max_latency_ms: null };
    }
    const status = b.down === 0 ? ("up" as const) : b.up === 0 ? ("down" as const) : ("degraded" as const);
    return { idx, start_at: startAt, end_at: endAt, total: b.total, up: b.up, down: b.down, status, avg_latency_ms: b.avgLatencyMs, max_latency_ms: b.maxLatencyMs };
  });

  let windowIncidentsCount = 0;
  let ongoingCount = 0;
  let resolvedCountInWindow = 0;
  let resolvedTotalDurationMs = 0;
  const downtimeIntervals: Array<{ started_at: number; resolved_at: number | null }> = [];

  const incidents = incidentRows.results.map((inc) => {
    const isOngoing = inc.resolved_at === null;
    const endAt = inc.resolved_at ?? nowMs;
    const durationMs = Math.max(0, endAt - inc.started_at);
    if (inc.kind === "downtime") {
      downtimeIntervals.push({ started_at: inc.started_at, resolved_at: inc.resolved_at });
      if (isOngoing) ongoingCount++;
      if (inc.started_at <= nowMs && endAt >= startMs) {
        windowIncidentsCount++;
        if (!isOngoing) {
          resolvedCountInWindow++;
          resolvedTotalDurationMs += durationMs;
        }
      }
    }
    return { id: inc.id, kind: inc.kind, started_at: inc.started_at, resolved_at: inc.resolved_at, duration_ms: durationMs, reason: inc.reason };
  });

  const downtimeMs = computeDowntimeMs(downtimeIntervals, startMs, nowMs);
  const hasData = totalChecks > 0 || windowIncidentsCount > 0 || monitor.last_checked_at !== null;
  const uptimePct = computeUptimePct({ windowStartMs: startMs, windowEndMs: nowMs, createdAtMs: monitor.created_at, downtimeMs, hasData });
  const mttrMs = resolvedCountInWindow > 0 ? Math.round(resolvedTotalDurationMs / resolvedCountInWindow) : null;

  let ssl: { expires_at: number | null; days_left: number | null; last_checked_at: number | null; status: "ok" | "warn" | "expired" | "pending" } | null = null;
  if (monitor.type === "http" && monitor.check_ssl === 1 && monitor.url?.startsWith("https://")) {
    if (monitor.ssl_expires_at !== null) {
      const daysLeft = Math.floor((monitor.ssl_expires_at - nowMs) / DAY_MS);
      ssl = { expires_at: monitor.ssl_expires_at, days_left: daysLeft, last_checked_at: monitor.ssl_last_checked_at, status: daysLeft < 0 ? "expired" : daysLeft <= sslWarnDays ? "warn" : "ok" };
    } else {
      ssl = { expires_at: null, days_left: null, last_checked_at: monitor.ssl_last_checked_at, status: "pending" };
    }
  }

  const heartbeat =
    monitor.type === "heartbeat"
      ? {
          interval_sec: monitor.interval_sec,
          grace_sec: monitor.grace_sec,
          deadline_sec: monitor.interval_sec + monitor.grace_sec,
          last_ping_at: monitor.last_ping_at,
          next_due_at: monitor.last_ping_at !== null ? monitor.last_ping_at + (monitor.interval_sec + monitor.grace_sec) * 1000 : null,
          ping_token: monitor.ping_token,
          on_time_checks: upChecks,
          missed_checks: downChecks,
        }
      : null;

  return {
    monitor: redactedMonitor,
    window: { key: spec.key, start_at: startMs, end_at: nowMs, bucket_count: spec.bucketCount, bucket_ms: spec.bucketMs, bucket_label: spec.bucketLabel },
    summary: { uptime_pct: uptimePct, total_checks: totalChecks, up_checks: upChecks, down_checks: downChecks, downtime_ms: downtimeMs, incidents_count: windowIncidentsCount, ongoing_incidents: ongoingCount, mttr_ms: mttrMs },
    latency,
    ssl,
    heartbeat,
    buckets,
    incidents,
  };
}
