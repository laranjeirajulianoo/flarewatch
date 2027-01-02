import { type AlertDispatchBudget, DEFAULT_QUEUE_BATCH, enqueueAlert, processAlertQueue } from "../alert-queue.js";
import { createCronBudget } from "../domain/cron-budget.js";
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
import type { Env, MonitorRow } from "../types.js";
import { markHeartbeatDown } from "./heartbeat-service.js";
import { flushExpiredSilences, handleStatusTransition, queueStillDownReminders } from "./incident-lifecycle.js";
import { pruneExpiredRecords } from "./retention.js";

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
  tryReserveSslSlot: () => boolean,
  sslWarnDays: number,
  alertBudget?: AlertDispatchBudget,
  probeFetch: typeof fetch = fetchImpl,
): Promise<SingleCheckOutcome> {
  const res = await performHttpCheck(monitor, probeFetch, env);

  let sslExpiresAt = monitor.ssl_expires_at;
  let sslLastCheckedAt = monitor.ssl_last_checked_at;
  let sslAlerted = monitor.ssl_alerted;
  let sslChecked = false;

  // Rate-limit SSL checks: 24h when known, 15m retry when previously unavailable
  const sslCooldownMs = sslExpiresAt ? DAY_MS : SSL_RETRY_BACKOFF_MS;
  if (
    monitor.check_ssl === 1 &&
    monitor.url?.startsWith("https://") &&
    (!sslLastCheckedAt || nowMs - sslLastCheckedAt > sslCooldownMs) &&
    tryReserveSslSlot()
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
            alertBudget,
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
  const nextConsecutiveSuccesses = state.nextConsecutiveSuccesses;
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

  const cfProxied = res.cfProxied == null ? (monitor.cf_proxied ?? 0) : res.cfProxied ? 1 : 0;
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE monitors
       SET status = ?, consecutive_failures = ?, consecutive_successes = ?, last_checked_at = ?, last_latency_ms = ?,
           last_error = ?, cf_proxied = ?, ssl_expires_at = ?, ssl_last_checked_at = ?, ssl_alerted = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(
      effectiveStatus,
      nextConsecutiveFailures,
      nextConsecutiveSuccesses,
      nowMs,
      res.latencyMs,
      loggedError,
      cfProxied,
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
      alertBudget,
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
    return evaluateHttpMonitor(env, monitor, nowMs, fetchImpl, () => true, sslWarnDays);
  }

  if (isHeartbeatExpired(monitor, nowMs)) {
    const reason = await markHeartbeatDown(env, monitor, nowMs, fetchImpl);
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
  let deferredMonitors = 0;
  const CONCURRENCY = 6;
  const budget = createCronBudget({ maxChecks });
  const alertBudget: AlertDispatchBudget = { remainingInline: DEFAULT_QUEUE_BATCH };
  const trackedFetch: typeof fetch = (input, init) => {
    budget.recordSubrequest(1, "other");
    return fetchImpl(input, init);
  };
  const trackedProbeFetch: typeof fetch = (input, init) => {
    budget.recordSubrequest(1, "probe");
    return fetchImpl(input, init);
  };

  for (let i = 0; i < dueMonitors.length; ) {
    const batchSize = budget.safeHttpBatchSize(CONCURRENCY, httpChecked, alertBudget.remainingInline);
    if (batchSize <= 0) {
      deferredMonitors = dueMonitors.length - i;
      break;
    }
    const batch = dueMonitors.slice(i, i + batchSize);
    i += batch.length;
    await Promise.all(
      batch.map(async (monitor) => {
        const outcome = await evaluateHttpMonitor(
          env,
          monitor,
          nowMs,
          trackedFetch,
          () => budget.tryReserveSslSlot(!env.sslLookup),
          sslWarnDays,
          alertBudget,
          trackedProbeFetch,
        );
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
      await markHeartbeatDown(env, hb, nowMs, trackedFetch, alertBudget);
    }
  }

  // 3. Expire finished maintenance windows, queue STILL DOWN reminders, then retry due deliveries
  await flushExpiredSilences(env, nowMs, trackedFetch, alertBudget);
  const remindersQueued = await queueStillDownReminders(env, nowMs, trackedFetch, 5, alertBudget);
  const watchdogReserve = env.PEER_HEARTBEAT_URL?.trim() ? 1 : 0;
  const retryLimit = Math.min(alertBudget.remainingInline, budget.maxAlertSubrequests(watchdogReserve));
  const queue = await processAlertQueue(env, nowMs, trackedFetch, retryLimit);

  // 4. Prune old check_logs, resolved incidents, finished deliveries and expired login attempts once per hour
  await pruneExpiredRecords(env, nowMs, retentionDays);

  // 5. Optional watchdog ping to a federated peer instance (zero-cost dead-man's switch for Toudai itself)
  await pingPeerWatchdog(env, trackedFetch);

  const result = {
    httpChecked,
    heartbeatsChecked,
    sslChecked,
    remindersQueued,
    alertsRetried: queue.attempted,
    alertsDeliveredOnRetry: queue.sent,
  };
  logEvent("check_cycle_finish", {
    duration_ms: Date.now() - cycleStartedAt,
    subrequestsUsed: budget.used(),
    deferredMonitors,
    ...result,
  });
  return result;
}
