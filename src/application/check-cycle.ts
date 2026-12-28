import { enqueueAlert, processAlertQueue, pruneAlertDeliveriesStatement } from "../alert-queue.js";
import { pruneAuditLog } from "../audit.js";
import {
  computeNextMonitorState,
  DAY_MS,
  getMinIntervalSec,
  isHeartbeatExpired,
  isMonitorSilenced,
  parseCompactLogIntervalSec,
  shouldWriteCheckLog,
} from "../domain/monitor-policy.js";
import { performHttpCheck } from "../infrastructure/http-prober.js";
import { pingPeerWatchdog, verifyDownWithPeer } from "../infrastructure/peer-client.js";
import { lookupSslExpiryMs, SSL_RETRY_BACKOFF_MS } from "../infrastructure/ssl-inspector.js";
import { logEvent } from "../log.js";
import { WINDOW_SEC } from "../login-limit.js";
import type { Env, MonitorRow } from "../types.js";
import { flushExpiredSilences, handleStatusTransition, queueStillDownReminders } from "./incident-lifecycle.js";

export interface SingleCheckOutcome {
  status: "pending" | "up" | "down";
  rawStatus: "up" | "down";
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
  checkedAt: number;
  sslChecked: boolean;
}

async function evaluateHttpMonitor(
  env: Env,
  monitor: MonitorRow,
  nowMs: number,
  fetchImpl: typeof fetch,
  allowSslCheck: boolean,
  sslWarnDays: number,
): Promise<SingleCheckOutcome> {
  const res = await performHttpCheck(monitor, fetchImpl, env);

  let sslExpiresAt = monitor.ssl_expires_at;
  let sslLastCheckedAt = monitor.ssl_last_checked_at;
  let sslAlerted = monitor.ssl_alerted;
  let sslChecked = false;

  // Rate-limit SSL checks: 24h when known, 15m retry when previously unavailable
  const sslCooldownMs = sslExpiresAt ? DAY_MS : SSL_RETRY_BACKOFF_MS;
  if (
    allowSslCheck &&
    monitor.check_ssl === 1 &&
    monitor.url?.startsWith("https://") &&
    (!sslLastCheckedAt || nowMs - sslLastCheckedAt > sslCooldownMs)
  ) {
    sslChecked = true;
    try {
      const parsedUrl = new URL(monitor.url);
      const port = parsedUrl.port ? Number(parsedUrl.port) : 443;
      const exp = env.sslLookup
        ? await env.sslLookup(parsedUrl.hostname, port)
        : await lookupSslExpiryMs(parsedUrl.hostname, fetchImpl);
      sslLastCheckedAt = nowMs;
      if (exp !== null) {
        sslExpiresAt = exp;
        const daysLeft = Math.floor((exp - nowMs) / DAY_MS);
        if (daysLeft <= sslWarnDays && sslAlerted === 0 && !isMonitorSilenced(monitor, nowMs)) {
          sslAlerted = 1;
          await enqueueAlert(
            env,
            {
              monitorName: monitor.name,
              monitorType: "http",
              target: monitor.url,
              event: "ssl_expiring",
              reason: `SSL certificate expires in ${daysLeft} day(s) (${new Date(exp).toISOString().slice(0, 10)}).`,
              timestampMs: nowMs,
            },
            monitor.id,
            nowMs,
            fetchImpl,
          );
        } else if (daysLeft > sslWarnDays) {
          sslAlerted = 0;
        }
      }
    } catch {
      // ignore invalid URL
    }
  }

  const state = computeNextMonitorState(monitor, res.status);
  const nextConsecutiveFailures = state.nextConsecutiveFailures;
  let effectiveStatus = state.effectiveStatus;
  let loggedError = res.error;

  if (
    effectiveStatus === "down" &&
    monitor.status !== "down" &&
    env.PEER_VERIFY_URL?.trim() &&
    env.PEER_VERIFY_TOKEN?.trim()
  ) {
    const peerResult = await verifyDownWithPeer(env, monitor, fetchImpl);
    if (peerResult === "up") {
      effectiveStatus = monitor.status;
      loggedError = `Regional failure (peer reports UP): ${res.error || "Check failed"}`;
    }
  }

  const writeLog = shouldWriteCheckLog({
    compactIntervalSec: parseCompactLogIntervalSec(env.COMPACT_LOG_INTERVAL_SEC),
    rawStatus: res.status,
    previousStatus: monitor.status,
    effectiveStatus,
    lastCheckedAt: monitor.last_checked_at,
    nowMs,
  });

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE monitors
       SET status = ?, consecutive_failures = ?, last_checked_at = ?, last_latency_ms = ?, last_error = ?,
           ssl_expires_at = ?, ssl_last_checked_at = ?, ssl_alerted = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(
      effectiveStatus,
      nextConsecutiveFailures,
      nowMs,
      res.latencyMs,
      loggedError,
      sslExpiresAt,
      sslLastCheckedAt,
      sslAlerted,
      nowMs,
      monitor.id,
    ),
  ];
  if (writeLog) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, error, checked_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(monitor.id, res.status, res.statusCode, res.latencyMs, loggedError, nowMs),
    );
  }
  await env.DB.batch(stmts);

  if (effectiveStatus === "up" || effectiveStatus === "down") {
    await handleStatusTransition(
      env,
      monitor,
      effectiveStatus,
      loggedError || "Check failed",
      res.latencyMs,
      nowMs,
      fetchImpl,
    );
  }

  return {
    status: effectiveStatus,
    rawStatus: res.status,
    statusCode: res.statusCode,
    latencyMs: res.latencyMs,
    error: loggedError,
    checkedAt: nowMs,
    sslChecked,
  };
}

export async function checkSingleMonitor(
  env: Env,
  monitor: MonitorRow,
  nowMs = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<SingleCheckOutcome> {
  const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);
  if (monitor.type === "http") {
    return evaluateHttpMonitor(env, monitor, nowMs, fetchImpl, true, sslWarnDays);
  }

  if (isHeartbeatExpired(monitor, nowMs)) {
    const reason = `Missed expected heartbeat (interval ${monitor.interval_sec}s + ${monitor.grace_sec}s grace).`;
    if (monitor.status !== "down") {
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE monitors SET status = 'down', last_checked_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        ).bind(nowMs, reason, nowMs, monitor.id),
        env.DB.prepare(
          `INSERT INTO check_logs (monitor_id, status, error, checked_at) VALUES (?, 'down', ?, ?)`,
        ).bind(monitor.id, reason, nowMs),
      ]);
      await handleStatusTransition(env, monitor, "down", reason, null, nowMs, fetchImpl);
    }
    return {
      status: "down",
      rawStatus: "down",
      statusCode: null,
      latencyMs: null,
      error: reason,
      checkedAt: nowMs,
      sslChecked: false,
    };
  }

  return {
    status: monitor.status,
    rawStatus: monitor.status === "down" ? "down" : "up",
    statusCode: null,
    latencyMs: null,
    error: monitor.last_error,
    checkedAt: nowMs,
    sslChecked: false,
  };
}

export async function runCronCycle(env: Env, nowMs = Date.now(), fetchImpl: typeof fetch = fetch): Promise<{
  httpChecked: number;
  heartbeatsChecked: number;
  sslChecked: number;
  remindersQueued: number;
  alertsRetried: number;
  alertsDeliveredOnRetry: number;
}> {
  const cycleStartedAt = Date.now();
  logEvent("check_cycle_start", { now_ms: nowMs });
  const maxChecks = Math.min(Math.max(Number(env.MAX_CHECKS_PER_CRON || "25"), 1), 40);
  const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);
  const retentionDays = Math.max(Number(env.HISTORY_RETENTION_DAYS || "30"), 7);
  const minInterval = getMinIntervalSec(env);

  // 1. Evaluate active HTTP monitors (ordered by oldest checked first to stay within Free Tier subrequest cap)
  const httpRows = await env.DB.prepare(
    `SELECT * FROM monitors
     WHERE type = 'http' AND is_paused = 0
     ORDER BY last_checked_at ASC
     LIMIT ?`,
  )
    .bind(maxChecks)
    .all<MonitorRow>();

  const dueMonitors = httpRows.results.filter((m) => {
    const dueMs = Math.max(m.interval_sec, minInterval) * 1000;
    return !m.last_checked_at || nowMs - m.last_checked_at >= dueMs - 5000;
  });

  let httpChecked = 0;
  let sslChecked = 0;
  const CONCURRENCY = 6;

  for (let i = 0; i < dueMonitors.length; i += CONCURRENCY) {
    const batch = dueMonitors.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (monitor) => {
        const allowSsl = sslChecked < 3;
        const outcome = await evaluateHttpMonitor(env, monitor, nowMs, fetchImpl, allowSsl, sslWarnDays);
        httpChecked++;
        if (outcome.sslChecked) sslChecked++;
      }),
    );
  }

  // 2. Evaluate active Heartbeat (Dead-Man's Switch) monitors (zero outbound HTTP!)
  const hbRows = await env.DB.prepare(
    `SELECT * FROM monitors WHERE type = 'heartbeat' AND is_paused = 0`,
  ).all<MonitorRow>();

  let heartbeatsChecked = 0;
  for (const hb of hbRows.results) {
    heartbeatsChecked++;
    if (isHeartbeatExpired(hb, nowMs) && hb.status !== "down") {
      const reason = `Missed expected heartbeat (interval ${hb.interval_sec}s + ${hb.grace_sec}s grace).`;
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE monitors SET status = 'down', last_checked_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        ).bind(nowMs, reason, nowMs, hb.id),
        env.DB.prepare(
          `INSERT INTO check_logs (monitor_id, status, error, checked_at) VALUES (?, 'down', ?, ?)`,
        ).bind(hb.id, reason, nowMs),
      ]);
      await handleStatusTransition(env, hb, "down", reason, null, nowMs, fetchImpl);
    }
  }

  // 3. Expire finished maintenance windows, queue STILL DOWN reminders, then retry due deliveries
  await flushExpiredSilences(env, nowMs, fetchImpl);
  const remindersQueued = await queueStillDownReminders(env, nowMs, fetchImpl);
  const queue = await processAlertQueue(env, nowMs, fetchImpl);

  // 4. Prune old check_logs, resolved incidents, finished deliveries and expired login attempts once per hour
  if (Math.floor(nowMs / 60_000) % 60 === 0) {
    const cutoff = nowMs - retentionDays * DAY_MS;
    const incidentRetentionDays = Math.max(Number(env.INCIDENT_RETENTION_DAYS || "90"), 7);
    const incidentCutoff = nowMs - incidentRetentionDays * DAY_MS;
    const loginCutoffSec = Math.floor(nowMs / 1000) - WINDOW_SEC;
    await env.DB.batch([
      env.DB.prepare("DELETE FROM check_logs WHERE checked_at < ?").bind(cutoff),
      env.DB.prepare("DELETE FROM incidents WHERE resolved_at IS NOT NULL AND resolved_at < ?").bind(incidentCutoff),
      pruneAlertDeliveriesStatement(env, nowMs - 14 * DAY_MS),
      env.DB.prepare("DELETE FROM login_attempts WHERE window_start < ?").bind(loginCutoffSec),
    ]);
    await pruneAuditLog(env, incidentCutoff);
  }

  // 5. Optional watchdog ping to a federated peer instance (zero-cost dead-man's switch for Toudai itself)
  await pingPeerWatchdog(env, fetchImpl);

  const result = {
    httpChecked,
    heartbeatsChecked,
    sslChecked,
    remindersQueued,
    alertsRetried: queue.attempted,
    alertsDeliveredOnRetry: queue.sent,
  };
  logEvent("check_cycle_finish", { duration_ms: Date.now() - cycleStartedAt, ...result });
  return result;
}

export async function recordHeartbeatPing(env: Env, token: string, nowMs = Date.now()): Promise<MonitorRow | null> {
  const monitor = await env.DB.prepare(
    "SELECT * FROM monitors WHERE type = 'heartbeat' AND ping_token = ?",
  )
    .bind(token)
    .first<MonitorRow>();

  if (!monitor) return null;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE monitors
       SET status = 'up', last_ping_at = ?, last_checked_at = ?, last_error = NULL, updated_at = ?
       WHERE id = ?`,
    ).bind(nowMs, nowMs, nowMs, monitor.id),
    env.DB.prepare(
      `INSERT INTO check_logs (monitor_id, status, checked_at) VALUES (?, 'up', ?)`,
    ).bind(monitor.id, nowMs),
  ]);

  await handleStatusTransition(env, monitor, "up", "Heartbeat received", null, nowMs);
  return { ...monitor, status: "up", last_ping_at: nowMs, last_checked_at: nowMs, last_error: null };
}
