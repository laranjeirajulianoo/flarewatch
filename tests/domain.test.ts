import { describe, expect, it } from "vitest";
import { createCronBudget } from "../src/domain/cron-budget.js";
import { computeDowntimeMs, computeUptimePct } from "../src/domain/metrics.js";
import { clampThreshold, computeNextMonitorState, shouldWriteCheckLog } from "../src/domain/monitor-policy.js";
import { html, raw } from "../src/ui/html.js";

describe("domain metrics & monitor policy", () => {
  it("merges overlapping and ongoing downtime intervals without double-counting", () => {
    const start = 0;
    const end = 100_000;
    const down = computeDowntimeMs(
      [
        { started_at: 10_000, resolved_at: 30_000 }, // 20s
        { started_at: 20_000, resolved_at: 40_000 }, // overlaps -> merged [10s..40s] = 30s
        { started_at: 90_000, resolved_at: null }, // ongoing -> [90s..100s] = 10s
      ],
      start,
      end,
    );
    expect(down).toBe(40_000);
    expect(
      computeUptimePct({
        windowStartMs: start,
        windowEndMs: end,
        createdAtMs: 0,
        downtimeMs: down,
        hasData: true,
      }),
    ).toBe(60);
  });

  it("returns null uptime when monitor has no data yet and respects createdAtMs for new monitors", () => {
    expect(
      computeUptimePct({ windowStartMs: 0, windowEndMs: 100_000, createdAtMs: 0, downtimeMs: 0, hasData: false }),
    ).toBeNull();
    // Monitor created halfway through window (50s observed) with 5s down -> 90%
    expect(
      computeUptimePct({ windowStartMs: 0, windowEndMs: 100_000, createdAtMs: 50_000, downtimeMs: 5_000, hasData: true }),
    ).toBe(90);
  });

  it("applies failure_threshold, recovery_threshold, clampThreshold, and compact-log persistence rules accurately", () => {
    expect(clampThreshold(undefined, 1)).toBe(1);
    expect(clampThreshold(0, 2)).toBe(2);
    expect(clampThreshold(-3, 1)).toBe(1);
    expect(clampThreshold(99, 1)).toBe(10);
    expect(clampThreshold(3.6, 1)).toBe(4);

    expect(
      computeNextMonitorState({ status: "up", failure_threshold: 2, consecutive_failures: 0 }, "down"),
    ).toEqual({ nextConsecutiveFailures: 1, nextConsecutiveSuccesses: 0, effectiveStatus: "up" });

    expect(
      computeNextMonitorState({ status: "up", failure_threshold: 2, consecutive_failures: 1 }, "down"),
    ).toEqual({ nextConsecutiveFailures: 2, nextConsecutiveSuccesses: 0, effectiveStatus: "down" });

    // Default recovery_threshold (1): recovers immediately on 1st UP check
    expect(
      computeNextMonitorState({ status: "down", failure_threshold: 2, consecutive_failures: 3 }, "up"),
    ).toEqual({ nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 0, effectiveStatus: "up" });

    // Explicit recovery_threshold (2): stays DOWN after 1 UP, resets on flap DOWN, recovers on 2nd consecutive UP
    expect(
      computeNextMonitorState(
        { status: "down", failure_threshold: 2, consecutive_failures: 2, recovery_threshold: 2, consecutive_successes: 0 },
        "up",
      ),
    ).toEqual({ nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 1, effectiveStatus: "down" });

    expect(
      computeNextMonitorState(
        { status: "down", failure_threshold: 2, consecutive_failures: 0, recovery_threshold: 2, consecutive_successes: 1 },
        "down",
      ),
    ).toEqual({ nextConsecutiveFailures: 1, nextConsecutiveSuccesses: 0, effectiveStatus: "down" });

    expect(
      computeNextMonitorState(
        { status: "down", failure_threshold: 2, consecutive_failures: 0, recovery_threshold: 2, consecutive_successes: 1 },
        "up",
      ),
    ).toEqual({ nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 0, effectiveStatus: "up" });

    // pending -> up is always immediate regardless of recovery_threshold
    expect(
      computeNextMonitorState(
        { status: "pending", failure_threshold: 2, consecutive_failures: 0, recovery_threshold: 3, consecutive_successes: 0 },
        "up",
      ),
    ).toEqual({ nextConsecutiveFailures: 0, nextConsecutiveSuccesses: 0, effectiveStatus: "up" });

    // Same 5-min bucket steady-state UP -> skip log
    expect(
      shouldWriteCheckLog({
        compactIntervalSec: 300,
        rawStatus: "up",
        previousStatus: "up",
        effectiveStatus: "up",
        lastCheckedAt: 600_000,
        nowMs: 660_000,
      }),
    ).toBe(false);

    // Same bucket but DOWN -> always write log
    expect(
      shouldWriteCheckLog({
        compactIntervalSec: 300,
        rawStatus: "down",
        previousStatus: "up",
        effectiveStatus: "up",
        lastCheckedAt: 600_000,
        nowMs: 660_000,
      }),
    ).toBe(true);
  });
});

describe("auto-escaping html tagged template helper", () => {
  it("escapes untrusted interpolations by default and allows explicit raw() fragments", () => {
    const payload = '<img src=x onerror="alert(1)">';
    const badge = raw('<span class="pill up">OK</span>');
    const rendered = html`<div title="${payload}">${payload}${badge}${null}${false}${["<a>", raw("<b>ok</b>")]}</div>`;
    expect(rendered).toBe(
      '<div title="&lt;img src=x onerror=&quot;alert(1)&quot;&gt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;<span class="pill up">OK</span>&lt;a&gt;<b>ok</b></div>',
    );
  });
});

describe("domain/cron-budget", () => {
  it("caps synchronous SSL reservations and preserves alert reserve", () => {
    const budget = createCronBudget({ maxSubrequests: 20, maxSslChecks: 3, alertReserve: 10 });
    expect(budget.availableForHttpProbes()).toBe(10);
    expect(budget.tryReserveSslSlot()).toBe(true);
    expect(budget.tryReserveSslSlot()).toBe(true);
    expect(budget.tryReserveSslSlot()).toBe(true);
    expect(budget.tryReserveSslSlot()).toBe(false);

    budget.recordSubrequest(10);
    expect(budget.availableForHttpProbes()).toBe(0);
    expect(budget.maxAlertSubrequests(1)).toBe(9);
  });

  it("refuses HTTP SSL slot when remaining probe headroom is below CT fallback cost", () => {
    const budget = createCronBudget({ maxSubrequests: 15, maxSslChecks: 3, alertReserve: 10 });
    budget.recordSubrequest(4); // only 1 subrequest left before alertReserve
    expect(budget.tryReserveSslSlot(true)).toBe(false);
    expect(budget.tryReserveSslSlot(false)).toBe(true);
  });
});
