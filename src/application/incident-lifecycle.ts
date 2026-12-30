import { type AlertDispatchBudget, enqueueAlert } from "../alert-queue.js";
import {
  formatDowntimeDuration,
  isMonitorSilenced,
  monitorTargetLabel,
  parseAlertRepeatMinutes,
} from "../domain/monitor-policy.js";
import { logEvent } from "../log.js";
import type { Env, MonitorRow } from "../types.js";

export async function handleStatusTransition(
  env: Env,
  monitor: MonitorRow,
  newStatus: "up" | "down",
  reason: string,
  latencyMs: number | null,
  nowMs: number,
  fetchImpl: typeof fetch = fetch,
  alertBudget?: AlertDispatchBudget,
): Promise<void> {
  const prev = monitor.status;
  if (prev === newStatus) return;
  logEvent("monitor_transition", {
    monitor_id: monitor.id,
    monitor_name: monitor.name,
    from: prev,
    to: newStatus,
    silenced: isMonitorSilenced(monitor, nowMs),
  });

  const silenced = isMonitorSilenced(monitor, nowMs);

  if (newStatus === "down") {
    if (silenced) return;
    // Incident + re-alert anchor are persisted before any network call, and the alert itself is
    // queued per channel, so a provider outage delays the alert instead of dropping it.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO incidents (monitor_id, kind, started_at, reason) VALUES (?, 'downtime', ?, ?)",
      ).bind(monitor.id, nowMs, reason),
      env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, monitor.id),
    ]);

    await enqueueAlert(
      env,
      {
        monitorName: monitor.name,
        monitorType: monitor.type,
        target: monitorTargetLabel(monitor),
        event: "down",
        reason,
        latencyMs,
        timestampMs: nowMs,
      },
      monitor.id,
      nowMs,
      fetchImpl,
      alertBudget,
    );
  } else if (newStatus === "up" && prev === "down") {
    const open = await env.DB.prepare(
      "SELECT MIN(started_at) AS started_at FROM incidents WHERE monitor_id = ? AND kind = 'downtime' AND resolved_at IS NULL",
    )
      .bind(monitor.id)
      .first<{ started_at: number | null }>();

    await env.DB.batch([
      env.DB.prepare(
        "UPDATE incidents SET resolved_at = ? WHERE monitor_id = ? AND kind = 'downtime' AND resolved_at IS NULL",
      ).bind(nowMs, monitor.id),
      env.DB.prepare("UPDATE monitors SET last_down_alert_at = NULL WHERE id = ?").bind(monitor.id),
    ]);

    if (silenced) return;

    const downFor =
      open?.started_at != null ? ` after ${formatDowntimeDuration(nowMs - open.started_at)} of downtime` : "";
    await enqueueAlert(
      env,
      {
        monitorName: monitor.name,
        monitorType: monitor.type,
        target: monitor.url || "Heartbeat",
        event: "recovered",
        reason: `Service recovered${downFor} and is responding normally.`,
        latencyMs,
        timestampMs: nowMs,
      },
      monitor.id,
      nowMs,
      fetchImpl,
      alertBudget,
    );
  }
}

/**
 * Clears expired maintenance windows and alerts if a monitor went down during the window
 * and is still down once the window ends.
 */
export async function flushExpiredSilences(
  env: Env,
  nowMs: number,
  fetchImpl: typeof fetch = fetch,
  alertBudget?: AlertDispatchBudget,
): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM monitors WHERE silenced_until IS NOT NULL AND silenced_until <= ?`,
  )
    .bind(nowMs)
    .all<MonitorRow>();

  if (results.length === 0) return;

  await env.DB.prepare("UPDATE monitors SET silenced_until = NULL WHERE silenced_until IS NOT NULL AND silenced_until <= ?")
    .bind(nowMs)
    .run();

  for (const m of results) {
    if (m.is_paused === 0 && m.status === "down" && m.last_down_alert_at == null) {
      const reason = m.last_error || "Still down after maintenance window ended.";
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO incidents (monitor_id, kind, started_at, reason) VALUES (?, 'downtime', ?, ?)",
        ).bind(m.id, nowMs, reason),
        env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, m.id),
      ]);
      await enqueueAlert(
        env,
        {
          monitorName: m.name,
          monitorType: m.type,
          target: monitorTargetLabel(m),
          event: "down",
          reason,
          latencyMs: m.last_latency_ms,
          timestampMs: nowMs,
        },
        m.id,
        nowMs,
        fetchImpl,
        alertBudget,
      );
    }
  }
}

/**
 * Queues a STILL DOWN reminder for every unpaused, unsilenced monitor that has been down for
 * longer than ALERT_REPEAT_MINUTES since its last DOWN alert. Bounded per cycle.
 */
export async function queueStillDownReminders(
  env: Env,
  nowMs: number,
  fetchImpl: typeof fetch = fetch,
  limit = 5,
  alertBudget?: AlertDispatchBudget,
): Promise<number> {
  const repeatMin = parseAlertRepeatMinutes(env.ALERT_REPEAT_MINUTES);
  if (repeatMin === 0) return 0;
  const cutoff = nowMs - repeatMin * 60 * 1000;

  const { results } = await env.DB.prepare(
    `SELECT m.*, (SELECT MIN(i.started_at) FROM incidents i
                  WHERE i.monitor_id = m.id AND i.kind = 'downtime' AND i.resolved_at IS NULL) AS down_since
     FROM monitors m
     WHERE m.status = 'down' AND m.is_paused = 0
       AND (m.silenced_until IS NULL OR m.silenced_until <= ?)
       AND m.last_down_alert_at IS NOT NULL AND m.last_down_alert_at <= ?
     ORDER BY m.last_down_alert_at ASC
     LIMIT ?`,
  )
    .bind(nowMs, cutoff, limit)
    .all<MonitorRow & { down_since: number | null }>();

  for (const m of results) {
    // Advance the anchor first so a crash cannot turn one reminder into a reminder storm.
    await env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, m.id).run();
    const since = m.down_since ?? m.last_down_alert_at ?? nowMs;
    await enqueueAlert(
      env,
      {
        monitorName: m.name,
        monitorType: m.type,
        target: monitorTargetLabel(m),
        event: "still_down",
        reason: `Still down for ${formatDowntimeDuration(nowMs - since)}. Last error: ${m.last_error || "unknown"}`,
        latencyMs: m.last_latency_ms,
        timestampMs: nowMs,
      },
      m.id,
      nowMs,
      fetchImpl,
      alertBudget,
    );
  }
  return results.length;
}
