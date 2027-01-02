/**
 * Persisted alert delivery queue.
 *
 * Every monitor alert is stored once per channel in `alert_deliveries` before any network call,
 * then delivered immediately. Failures are retried by the cron cycle with exponential backoff, so a
 * provider outage (Discord/Telegram/ntfy down for a few minutes) delays an alert instead of losing it.
 *
 * Concurrency: each attempt first "claims" its row with a conditional UPDATE that pushes
 * `next_attempt_at` forward by a lease. Only the caller whose UPDATE changed the row sends, so
 * overlapping cron runs or a cron run racing an inline delivery never double-send. If the process
 * dies mid-delivery, the lease simply expires and the next cycle retries.
 */
import { deliverToChannel, listActiveChannels, resolveChannelRef } from "./alerts.js";
import { logEvent } from "./log.js";
import type { AlertEvent, Env } from "./types.js";

export const MAX_DELIVERY_ATTEMPTS = 8;
const LEASE_MS = 2 * 60 * 1000;
const BASE_RETRY_MS = 60 * 1000;
const MAX_RETRY_MS = 60 * 60 * 1000;
/** Upper bound of deliveries attempted per cron cycle (Workers Free caps subrequests per invocation). */
export const DEFAULT_QUEUE_BATCH = 10;
/** Upper bound of retries attempted for any single channel in one cron tick so a dead webhook cannot starve others. */
const DEFAULT_MAX_RETRIES_PER_CHANNEL = 2;

/** Shared mutable budget bounding inline alert fetches across a single cron invocation. */
export interface AlertDispatchBudget {
  remainingInline: number;
}

type DeliveryStatus = "pending" | "sent" | "failed" | "superseded";

interface AlertDeliveryRow {
  id: number;
  channel_ref: string;
  monitor_id: string | null;
  event: AlertEvent["event"];
  payload: string;
  status: DeliveryStatus;
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
  created_at: number;
  updated_at: number;
  delivered_at: number | null;
}

/** 1m, 2m, 4m, 8m, 16m, 32m, 60m … — 8 attempts span roughly two hours. */
export function retryDelayMs(attempts: number): number {
  const exp = Math.max(0, attempts - 1);
  return Math.min(BASE_RETRY_MS * 2 ** exp, MAX_RETRY_MS);
}

type AttemptOutcome = "sent" | "retry" | "failed" | "skipped";

async function attemptDelivery(
  env: Env,
  row: Pick<AlertDeliveryRow, "id" | "channel_ref" | "payload" | "attempts">,
  nowMs: number,
  fetchImpl: typeof fetch,
): Promise<AttemptOutcome> {
  const claim = await env.DB.prepare(
    `UPDATE alert_deliveries
     SET attempts = attempts + 1, next_attempt_at = ?, updated_at = ?
     WHERE id = ? AND status = 'pending' AND next_attempt_at <= ?`,
  )
    .bind(nowMs + LEASE_MS, nowMs, row.id, nowMs)
    .run();
  if (Number(claim.meta?.changes ?? 0) !== 1) return "skipped";

  const attempts = row.attempts + 1;
  const channel = await resolveChannelRef(env, row.channel_ref);
  if (!channel) {
    await env.DB.prepare(
      "UPDATE alert_deliveries SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?",
    )
      .bind("Channel was deleted or disabled before delivery", nowMs, row.id)
      .run();
    return "failed";
  }

  let evt: AlertEvent;
  try {
    evt = JSON.parse(row.payload) as AlertEvent;
  } catch {
    await env.DB.prepare(
      "UPDATE alert_deliveries SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?",
    )
      .bind("Corrupt alert payload", nowMs, row.id)
      .run();
    return "failed";
  }

  const result = await deliverToChannel(channel, evt, fetchImpl);
  if (result.ok) {
    await env.DB.prepare(
      "UPDATE alert_deliveries SET status = 'sent', last_error = NULL, delivered_at = ?, updated_at = ? WHERE id = ?",
    )
      .bind(nowMs, nowMs, row.id)
      .run();
    return "sent";
  }

  if (attempts >= MAX_DELIVERY_ATTEMPTS) {
    await env.DB.prepare(
      "UPDATE alert_deliveries SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?",
    )
      .bind(result.error, nowMs, row.id)
      .run();
    return "failed";
  }

  await env.DB.prepare(
    "UPDATE alert_deliveries SET next_attempt_at = ?, last_error = ?, updated_at = ? WHERE id = ?",
  )
    .bind(nowMs + retryDelayMs(attempts), result.error, nowMs, row.id)
    .run();
  return "retry";
}

export interface EnqueueResult {
  queued: number;
  sent: number;
  failed: number;
  deferred?: number;
}

/**
 * Persists one delivery per active channel in a single batch, then attempts them right away
 * up to the optional cron-wide inline budget. Anything not accepted (or deferred) stays
 * `pending` and is retried by {@link processAlertQueue}.
 */
export async function enqueueAlert(
  env: Env,
  evt: AlertEvent,
  monitorId: string | null,
  nowMs = Date.now(),
  fetchImpl: typeof fetch = fetch,
  alertBudget?: AlertDispatchBudget,
): Promise<EnqueueResult> {
  const channels = await listActiveChannels(env);
  if (channels.length === 0) return { queued: 0, sent: 0, failed: 0 };

  if (monitorId && evt.event === "recovered") {
    // A recovery makes any undelivered DOWN for this monitor stale; the recovery message
    // carries the downtime duration, so the user still learns the service was down.
    await env.DB.prepare(
      `UPDATE alert_deliveries
       SET status = 'superseded', last_error = 'Superseded by recovery alert', updated_at = ?
       WHERE monitor_id = ? AND status = 'pending' AND event IN ('down', 'still_down')`,
    )
      .bind(nowMs, monitorId)
      .run();
  }

  let targets = channels;
  if (monitorId && evt.event === "still_down") {
    // Never stack reminders on a channel that still has an undelivered DOWN for this monitor.
    const { results } = await env.DB.prepare(
      `SELECT DISTINCT channel_ref FROM alert_deliveries
       WHERE monitor_id = ? AND status = 'pending' AND event IN ('down', 'still_down')`,
    )
      .bind(monitorId)
      .all<{ channel_ref: string }>();
    const busy = new Set(results.map((r) => r.channel_ref));
    targets = channels.filter((c) => !busy.has(c.ref));
    if (targets.length === 0) return { queued: 0, sent: 0, failed: 0 };
  }

  const payload = JSON.stringify(evt);
  const insertResults = await env.DB.batch(
    targets.map((ch) =>
      env.DB.prepare(
        `INSERT INTO alert_deliveries
         (channel_ref, monitor_id, event, payload, status, attempts, next_attempt_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
      ).bind(ch.ref, monitorId, evt.event, payload, nowMs, nowMs, nowMs),
    ),
  );
  const rows: Array<Pick<AlertDeliveryRow, "id" | "channel_ref" | "payload" | "attempts">> = insertResults.map(
    (res, idx) => ({
      id: Number(res.meta.last_row_id),
      channel_ref: targets[idx].ref,
      payload,
      attempts: 0,
    }),
  );

  // Reserve inline slots synchronously before dispatching so concurrent monitors share the cap.
  const canSendNow = alertBudget
    ? Math.max(0, Math.min(rows.length, alertBudget.remainingInline))
    : rows.length;
  if (alertBudget) alertBudget.remainingInline -= canSendNow;

  const toSendNow = rows.slice(0, canSendNow);
  const deferred = rows.length - toSendNow.length;
  const outcomes = await Promise.all(toSendNow.map((row) => attemptDelivery(env, row, nowMs, fetchImpl)));
  const sent = outcomes.filter((o) => o === "sent").length;
  logEvent("alert_dispatch", {
    alert_event: evt.event,
    monitor_id: monitorId,
    queued: rows.length,
    sent,
    failed: toSendNow.length - sent,
    deferred,
  });
  return { queued: rows.length, sent, failed: toSendNow.length - sent, deferred };
}

export interface QueueRunResult {
  attempted: number;
  sent: number;
  retrying: number;
  failed: number;
}

/** Retries due `pending` deliveries in fair round-robin order across channels with a per-channel cap. */
export async function processAlertQueue(
  env: Env,
  nowMs = Date.now(),
  fetchImpl: typeof fetch = fetch,
  limit = DEFAULT_QUEUE_BATCH,
  maxPerChannel = DEFAULT_MAX_RETRIES_PER_CHANNEL,
): Promise<QueueRunResult> {
  if (limit <= 0 || maxPerChannel <= 0) return { attempted: 0, sent: 0, retrying: 0, failed: 0 };

  const { results } = await env.DB.prepare(
    `SELECT id, channel_ref, payload, attempts
     FROM (
       SELECT id, channel_ref, payload, attempts, created_at,
              ROW_NUMBER() OVER (PARTITION BY channel_ref ORDER BY created_at ASC, id ASC) AS channel_rank
       FROM alert_deliveries
       WHERE status = 'pending' AND next_attempt_at <= ?
     )
     WHERE channel_rank <= ?
     ORDER BY channel_rank ASC, created_at ASC, id ASC
     LIMIT ?`,
  )
    .bind(nowMs, maxPerChannel, limit)
    .all<Pick<AlertDeliveryRow, "id" | "channel_ref" | "payload" | "attempts">>();

  const outcomes = await Promise.all(results.map((row) => attemptDelivery(env, row, nowMs, fetchImpl)));
  const result = {
    attempted: outcomes.filter((o) => o !== "skipped").length,
    sent: outcomes.filter((o) => o === "sent").length,
    retrying: outcomes.filter((o) => o === "retry").length,
    failed: outcomes.filter((o) => o === "failed").length,
  };
  if (result.attempted > 0) logEvent("alert_queue_retry", { ...result });
  return result;
}

/** Prunes finished deliveries (sent/failed/superseded) older than the cutoff. */
export function pruneAlertDeliveriesStatement(env: Env, cutoffMs: number): D1PreparedStatement {
  return env.DB.prepare("DELETE FROM alert_deliveries WHERE status != 'pending' AND updated_at < ?").bind(cutoffMs);
}
