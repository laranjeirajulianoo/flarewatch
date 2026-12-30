import { pruneAlertDeliveriesStatement } from "../alert-queue.js";
import { pruneAuditLog } from "../audit.js";
import { DAY_MS } from "../domain/monitor-policy.js";
import { WINDOW_SEC } from "../login-limit.js";
import type { Env } from "../types.js";

/** Runs hourly retention pruning for logs, resolved incidents, finished alert deliveries, logins, and audit rows. */
export async function pruneExpiredRecords(env: Env, nowMs: number, retentionDays: number): Promise<void> {
  if (Math.floor(nowMs / 60_000) % 60 !== 0) return;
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
