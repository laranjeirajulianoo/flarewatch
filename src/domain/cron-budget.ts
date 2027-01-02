/**
 * Per-invocation outbound subrequest and SSL-check budget for cron cycles.
 *
 * Cloudflare Workers Free caps each scheduled() invocation at 50 outbound subrequests.
 * Tracking actual fetch calls and reserving SSL slots synchronously prevents redirect
 * chains, CT log fallbacks, or alert bursts from tripping the hard platform ceiling.
 */
const DEFAULT_CRON_SUBREQUEST_BUDGET = 45;
const DEFAULT_SSL_CHECKS_PER_CRON = 3;
const DEFAULT_ALERT_SUBREQUEST_RESERVE = 10;
const SSL_WORST_CASE_SUBREQUESTS = 2;

export interface CronSubrequestBudget {
  readonly limit: number;
  readonly alertReserve: number;
  used(): number;
  remaining(): number;
  recordSubrequest(count?: number, kind?: "probe" | "other"): void;
  availableForHttpProbes(): number;
  safeHttpBatchSize(maxConcurrency: number, completedProbes: number, remainingAlertReserve?: number): number;
  tryReserveSslSlot(usesHttpSubrequests?: boolean): boolean;
  maxAlertSubrequests(watchdogReserve?: number): number;
}

export function createCronBudget(opts?: {
  maxChecks?: number;
  maxSubrequests?: number;
  maxSslChecks?: number;
  alertReserve?: number;
}): CronSubrequestBudget {
  const maxChecks = opts?.maxChecks ?? 25;
  const alertReserve = Math.max(0, opts?.alertReserve ?? DEFAULT_ALERT_SUBREQUEST_RESERVE);
  const defaultLimit =
    maxChecks > DEFAULT_CRON_SUBREQUEST_BUDGET - alertReserve
      ? maxChecks + alertReserve
      : DEFAULT_CRON_SUBREQUEST_BUDGET;
  const limit = Math.max(alertReserve + 1, opts?.maxSubrequests ?? defaultLimit);
  let remainingSslSlots = Math.max(0, opts?.maxSslChecks ?? DEFAULT_SSL_CHECKS_PER_CRON);
  let usedSubrequests = 0;
  let probeSubrequests = 0;

  return {
    limit,
    alertReserve,
    used() {
      return usedSubrequests;
    },
    remaining() {
      return Math.max(0, limit - usedSubrequests);
    },
    recordSubrequest(count = 1, kind: "probe" | "other" = "other") {
      const n = Math.max(0, count);
      usedSubrequests += n;
      if (kind === "probe") probeSubrequests += n;
    },
    availableForHttpProbes() {
      return Math.max(0, limit - usedSubrequests - alertReserve);
    },
    safeHttpBatchSize(maxConcurrency: number, completedProbes: number, remainingAlertReserve = alertReserve) {
      const reserve = Math.max(0, remainingAlertReserve);
      const available = Math.max(0, limit - usedSubrequests - reserve);
      if (available <= 0) return 0;
      const estimatedCost = completedProbes > 0 ? Math.max(1, Math.ceil(probeSubrequests / completedProbes)) : 1;
      return Math.min(maxConcurrency, Math.floor(available / estimatedCost));
    },
    tryReserveSslSlot(usesHttpSubrequests = true) {
      if (remainingSslSlots <= 0) return false;
      if (usesHttpSubrequests && limit - usedSubrequests - alertReserve < SSL_WORST_CASE_SUBREQUESTS) {
        return false;
      }
      remainingSslSlots--;
      return true;
    },
    maxAlertSubrequests(watchdogReserve = 0) {
      return Math.max(0, limit - usedSubrequests - Math.max(0, watchdogReserve));
    },
  };
}
