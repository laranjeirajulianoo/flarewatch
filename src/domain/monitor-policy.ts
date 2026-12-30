import type { Env, MonitorRow } from "../types.js";

export const DAY_MS = 24 * 60 * 60 * 1000;

export function isHeartbeatExpired(monitor: MonitorRow, nowMs: number): boolean {
  const reference = monitor.last_ping_at ?? monitor.created_at;
  const deadlineMs = (Math.max(monitor.interval_sec, 30) + Math.max(monitor.grace_sec, 0)) * 1000;
  return nowMs - reference > deadlineMs;
}

export function isMonitorSilenced(monitor: Pick<MonitorRow, "silenced_until">, nowMs: number): boolean {
  return monitor.silenced_until != null && monitor.silenced_until > nowMs;
}

/** Minutes between STILL DOWN reminders while a monitor stays down (0 disables). */
export function parseAlertRepeatMinutes(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 60;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.max(n, 5), 7 * 24 * 60);
}

/** Seconds between routine UP rows in check_logs (0 = log every check; positive clamped to 60..3600). */
export function parseCompactLogIntervalSec(raw: string | undefined): number {
  const trimmed = raw?.trim();
  if (!trimmed) return 0;
  const n = Math.round(Number(trimmed));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.max(n, 60), 3600);
}

/** Minimum check interval in seconds: 60s on Cloudflare Workers (1-minute cron), lower in Node when CRON_INTERVAL_MS < 60s. */
export function getMinIntervalSec(env: Pick<Env, "MIN_INTERVAL_SEC">): number {
  const raw = env.MIN_INTERVAL_SEC?.trim();
  if (!raw) return 60;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 60;
  return Math.min(Math.max(n, 10), 60);
}

export function formatDowntimeDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  if (totalMin < 1) return "less than a minute";
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  return [d ? `${d}d` : "", h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

export function monitorTargetLabel(monitor: MonitorRow): string {
  return monitor.url || `Heartbeat (${monitor.interval_sec}s + ${monitor.grace_sec}s grace)`;
}

/** Clamps a monitor failure/recovery threshold to the supported 1..10 range. */
export function clampThreshold(raw: unknown, fallback: number): number {
  return Math.min(Math.max(Math.round(Number(raw ?? fallback) || fallback), 1), 10);
}

/** Computes next failure/recovery streaks and effective monitor status applying symmetric anti-flapping thresholds. */
export function computeNextMonitorState(
  monitor: Pick<
    MonitorRow,
    "status" | "failure_threshold" | "consecutive_failures" | "recovery_threshold" | "consecutive_successes"
  >,
  rawStatus: "up" | "down",
): { nextConsecutiveFailures: number; nextConsecutiveSuccesses: number; effectiveStatus: "pending" | "up" | "down" } {
  const failureThreshold = clampThreshold(monitor.failure_threshold, 2);
  const recoveryThreshold = clampThreshold(monitor.recovery_threshold, 1);

  if (rawStatus === "down") {
    const nextConsecutiveFailures = (monitor.consecutive_failures ?? 0) + 1;
    const effectiveStatus: "pending" | "up" | "down" =
      nextConsecutiveFailures >= failureThreshold ? "down" : monitor.status;
    return { nextConsecutiveFailures, nextConsecutiveSuccesses: 0, effectiveStatus };
  }

  if (monitor.status === "down") {
    const nextConsecutiveSuccesses = (monitor.consecutive_successes ?? 0) + 1;
    if (nextConsecutiveSuccesses >= recoveryThreshold) {
      return { nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 0, effectiveStatus: "up" };
    }
    return { nextConsecutiveFailures: 0, nextConsecutiveSuccesses, effectiveStatus: "down" };
  }

  return { nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 0, effectiveStatus: "up" };
}

/** Determines whether a check_logs row should be persisted under optional compact-log mode. */
export function shouldWriteCheckLog(opts: {
  compactIntervalSec: number;
  rawStatus: "up" | "down";
  previousStatus: MonitorRow["status"];
  effectiveStatus: MonitorRow["status"];
  lastCheckedAt: number | null;
  nowMs: number;
}): boolean {
  if (opts.compactIntervalSec === 0) return true;
  if (opts.rawStatus === "down") return true;
  if (opts.effectiveStatus !== opts.previousStatus) return true;
  if (opts.lastCheckedAt == null) return true;
  const compactMs = opts.compactIntervalSec * 1000;
  return Math.floor(opts.nowMs / compactMs) !== Math.floor(opts.lastCheckedAt / compactMs);
}
