import type { AlertDispatchBudget } from "../alert-queue.js";
import type { Env, MonitorRow } from "../types.js";
import { handleStatusTransition } from "./incident-lifecycle.js";

/** Marks an expired heartbeat monitor down, logs the failure, and triggers status transition alerts. */
export async function markHeartbeatDown(
  env: Env,
  monitor: MonitorRow,
  nowMs: number,
  fetchImpl: typeof fetch,
  alertBudget?: AlertDispatchBudget,
): Promise<string> {
  const reason = `Missed expected heartbeat (interval ${monitor.interval_sec}s + ${monitor.grace_sec}s grace).`;
  if (monitor.status !== "down") {
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE monitors SET status = 'down', last_checked_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
      ).bind(nowMs, reason, nowMs, monitor.id),
      env.DB.prepare(`INSERT INTO check_logs (monitor_id, status, error, checked_at) VALUES (?, 'down', ?, ?)`).bind(
        monitor.id,
        reason,
        nowMs,
      ),
    ]);
    await handleStatusTransition(env, monitor, "down", reason, null, nowMs, fetchImpl, alertBudget);
  }
  return reason;
}

export async function recordHeartbeatPing(env: Env, token: string, nowMs = Date.now()): Promise<MonitorRow | null> {
  const monitor = await env.DB.prepare("SELECT * FROM monitors WHERE type = 'heartbeat' AND ping_token = ?")
    .bind(token)
    .first<MonitorRow>();

  if (!monitor) return null;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE monitors
       SET status = 'up', consecutive_failures = 0, consecutive_successes = 0,
           last_ping_at = ?, last_checked_at = ?, last_error = NULL, updated_at = ?
       WHERE id = ?`,
    ).bind(nowMs, nowMs, nowMs, monitor.id),
    env.DB.prepare(`INSERT INTO check_logs (monitor_id, status, checked_at) VALUES (?, 'up', ?)`).bind(
      monitor.id,
      nowMs,
    ),
  ]);

  await handleStatusTransition(env, monitor, "up", "Heartbeat received", null, nowMs);
  return {
    ...monitor,
    status: "up",
    consecutive_failures: 0,
    consecutive_successes: 0,
    last_ping_at: nowMs,
    last_checked_at: nowMs,
    last_error: null,
  };
}
