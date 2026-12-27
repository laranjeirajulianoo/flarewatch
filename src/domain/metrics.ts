export interface DowntimeInterval {
  started_at: number;
  resolved_at: number | null;
}

/**
 * Computes total downtime (ms) overlapping [windowStartMs, windowEndMs].
 * Merges overlapping intervals so concurrent/duplicate incidents are never double-counted.
 */
export function computeDowntimeMs(
  intervals: readonly DowntimeInterval[],
  windowStartMs: number,
  windowEndMs: number,
): number {
  if (windowEndMs <= windowStartMs || intervals.length === 0) return 0;

  const clamped: Array<[number, number]> = [];
  for (const inc of intervals) {
    const endAt = inc.resolved_at ?? windowEndMs;
    if (inc.started_at > windowEndMs || endAt < windowStartMs) continue;
    const s = Math.max(inc.started_at, windowStartMs);
    const e = Math.min(endAt, windowEndMs);
    if (e > s) clamped.push([s, e]);
  }
  if (clamped.length === 0) return 0;

  clamped.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = clamped[0];
  for (let i = 1; i < clamped.length; i++) {
    const [nextStart, nextEnd] = clamped[i];
    if (nextStart <= curEnd) {
      if (nextEnd > curEnd) curEnd = nextEnd;
    } else {
      total += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  total += curEnd - curStart;
  return total;
}

/**
 * Computes time-based uptime percentage over the monitor's observed window
 * [max(windowStartMs, createdAtMs), windowEndMs].
 * Immune to check-log compaction because it derives from incident durations rather than row counts.
 */
export function computeUptimePct(opts: {
  windowStartMs: number;
  windowEndMs: number;
  createdAtMs: number;
  downtimeMs: number;
  hasData: boolean;
}): number | null {
  if (!opts.hasData) return null;
  const effectiveStart = Math.max(opts.windowStartMs, Math.min(opts.createdAtMs, opts.windowEndMs));
  const observedMs = Math.max(0, opts.windowEndMs - effectiveStart);
  if (observedMs <= 0) {
    return opts.downtimeMs > 0 ? 0 : 100;
  }
  const boundedDown = Math.min(Math.max(0, opts.downtimeMs), observedMs);
  return Math.round(((observedMs - boundedDown) / observedMs) * 10000) / 100;
}
