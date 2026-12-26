import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSqliteD1, type SqliteD1Handle } from "../src/adapters/sqlite-d1.js";
import { runCronCycle } from "../src/checker.js";
import { app } from "../src/index.js";
import type { Env } from "../src/types.js";

const ADMIN_TOKEN = "stress-test-admin-token-0123456789";
const MIGRATIONS_DIR = resolve(process.cwd(), "migrations");

interface BenchResult {
  name: string;
  requests: number;
  concurrency: number;
  errors: number;
  totalMs: number;
  avgMs: number;
  p95Ms: number;
  p99Ms: number;
  reqPerSec: number;
}

async function runConcurrentLoad(
  name: string,
  totalRequests: number,
  concurrency: number,
  task: (idx: number) => Promise<boolean>,
): Promise<BenchResult> {
  const latencies: number[] = [];
  let errors = 0;
  let cursor = 0;

  const tStart = performance.now();
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= totalRequests) break;
      const t0 = performance.now();
      try {
        const ok = await task(i);
        if (!ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  });
  await Promise.all(workers);
  const totalMs = performance.now() - tStart;

  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] ?? 0;

  return {
    name,
    requests: totalRequests,
    concurrency,
    errors,
    totalMs,
    avgMs: sum / Math.max(1, latencies.length),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99),
    reqPerSec: (totalRequests / Math.max(1, totalMs)) * 1000,
  };
}

describe("FlareWatch stress test (isolated SQLite DB)", () => {
  let handle: SqliteD1Handle;
  let env: Env;
  const heartbeatTokens: string[] = [];
  const results: BenchResult[] = [];

  beforeAll(() => {
    // Isolated in-memory SQLite database — never touches local or remote production DB
    handle = createSqliteD1(":memory:", MIGRATIONS_DIR);
    env = {
      DB: handle.db,
      ADMIN_TOKEN,
      SITE_TITLE: "FlareWatch Stress Test",
    };

    const raw = handle.raw;
    const now = Date.now();

    raw.exec("BEGIN;");
    try {
      const insMon = raw.prepare(`
        INSERT INTO monitors (
          id, name, type, url, method, expected_status, timeout_ms,
          interval_sec, grace_sec, ping_token, check_ssl, is_public,
          is_paused, status, last_checked_at, last_ping_at, last_latency_ms,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'GET', 200, 5000, 60, 60, ?, 1, 1, 0, ?, ?, ?, ?, ?, ?)
      `);

      const insLog = raw.prepare(`
        INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, error, checked_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const insInc = raw.prepare(`
        INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason)
        VALUES (?, 'downtime', ?, ?, ?)
      `);

      const insAlert = raw.prepare(`
        INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `);

      // Seed 100 monitors (80 HTTP + 20 Heartbeat) and 10,000 check logs (100/monitor)
      for (let i = 1; i <= 100; i++) {
        const id = `mon-${String(i).padStart(3, "0")}`;
        const isHb = i > 80;
        const token = isHb ? `hb-token-${String(i).padStart(3, "0")}` : null;
        if (token) heartbeatTokens.push(token);
        const status = i % 15 === 0 ? "down" : "up";
        const lastChecked = now - 120_000; // due for cron check
        const lastPing = isHb ? now - 10_000 : null;

        insMon.run(
          id,
          `Service-${i}`,
          isHb ? "heartbeat" : "http",
          isHb ? null : `https://service-${i}.example.test/health`,
          token,
          status,
          lastChecked,
          lastPing,
          45 + (i % 120),
          now - 86_400_000,
          now,
        );

        for (let j = 0; j < 100; j++) {
          const logStatus = j === 10 && i % 5 === 0 ? "down" : "up";
          insLog.run(
            id,
            logStatus,
            logStatus === "up" ? 200 : 503,
            30 + ((i + j) % 180),
            logStatus === "up" ? null : "Expected HTTP 200, got 503",
            now - (100 - j) * 60_000,
          );
        }
      }

      // Seed 200 incidents (20 ongoing, 180 resolved)
      for (let i = 1; i <= 200; i++) {
        const monId = `mon-${String(((i - 1) % 100) + 1).padStart(3, "0")}`;
        const started = now - i * 300_000;
        const resolved = i <= 20 ? null : started + 120_000;
        insInc.run(monId, started, resolved, `Synthetic incident #${i}`);
      }

      // Seed 10 alert channels across Discord, Slack, and Generic
      const types = ["discord", "slack", "generic"] as const;
      for (let i = 1; i <= 10; i++) {
        insAlert.run(
          `ch-${i}`,
          `Channel ${i}`,
          types[i % 3],
          `https://hooks.example.test/channel-${i}`,
          now,
          now,
        );
      }

      raw.exec("COMMIT;");
    } catch (err) {
      raw.exec("ROLLBACK;");
      throw err;
    }
  });

  afterAll(() => {
    if (results.length) {
      console.log("\n=== FlareWatch Stress Test Summary (100 monitors · 10,000 logs · 200 incidents) ===");
      console.table(
        results.map((r) => ({
          Scenario: r.name,
          Reqs: r.requests,
          Conc: r.concurrency,
          Errors: r.errors,
          "Avg (ms)": Number(r.avgMs.toFixed(2)),
          "P95 (ms)": Number(r.p95Ms.toFixed(2)),
          "P99 (ms)": Number(r.p99Ms.toFixed(2)),
          "Req/s": Math.round(r.reqPerSec),
        })),
      );
    }
    handle.close();
  });

  it("handles concurrent public /api/status bursts across 100 monitors & 10,000 logs without N+1", async () => {
    const res = await runConcurrentLoad("GET /api/status (10k logs)", 120, 20, async () => {
      const r = await app.fetch(new Request("http://localhost/api/status"), env);
      if (r.status !== 200) return false;
      const cacheHeader = r.headers.get("cache-control") || "";
      if (!cacheHeader.includes("max-age=15")) return false;
      const body = (await r.json()) as { monitors: unknown[] };
      return body.monitors.length === 100;
    });
    results.push(res);
    expect(res.errors).toBe(0);
    expect(res.p95Ms).toBeLessThan(250);
  });

  it("absorbs a 300-request Heartbeat /api/ping/:token storm concurrently", async () => {
    const res = await runConcurrentLoad("GET /api/ping/:token storm", 300, 30, async (idx) => {
      const tok = heartbeatTokens[idx % heartbeatTokens.length];
      const r = await app.fetch(new Request(`http://localhost/api/ping/${tok}`), env);
      return r.status === 200;
    });
    results.push(res);
    expect(res.errors).toBe(0);
    expect(res.p95Ms).toBeLessThan(150);
  });

  it("serves paginated & filtered /api/admin/monitors under concurrent admin traffic", async () => {
    const filters = ["all", "http", "heartbeat", "down"] as const;
    const authHeader = { Authorization: `Bearer ${ADMIN_TOKEN}` };

    const res = await runConcurrentLoad("GET /api/admin/monitors (paginated)", 150, 20, async (idx) => {
      const page = (idx % 5) + 1;
      const filter = filters[idx % filters.length];
      const q = idx % 3 === 0 ? "&q=Service-4" : "";
      const r = await app.fetch(
        new Request(`http://localhost/api/admin/monitors?page=${page}&limit=20&filter=${filter}${q}`, {
          headers: authHeader,
        }),
        env,
      );
      if (r.status !== 200) return false;
      const data = (await r.json()) as { monitors: unknown[]; totalPages: number; limit: number };
      return data.limit === 20 && data.monitors.length <= 20 && data.totalPages >= 1;
    });
    results.push(res);
    expect(res.errors).toBe(0);
    expect(res.p95Ms).toBeLessThan(100);
  });

  it("serves paginated /api/admin/incidents across 200 records concurrently", async () => {
    const authHeader = { Authorization: `Bearer ${ADMIN_TOKEN}` };

    const res = await runConcurrentLoad("GET /api/admin/incidents (paginated)", 100, 20, async (idx) => {
      const page = (idx % 14) + 1;
      const r = await app.fetch(
        new Request(`http://localhost/api/admin/incidents?page=${page}&limit=15`, {
          headers: authHeader,
        }),
        env,
      );
      if (r.status !== 200) return false;
      const data = (await r.json()) as { incidents: unknown[]; total: number; ongoing: number };
      return data.total === 200 && data.ongoing === 20 && data.incidents.length <= 15;
    });
    results.push(res);
    expect(res.errors).toBe(0);
    expect(res.p95Ms).toBeLessThan(100);
  });

  it("executes batched parallel HTTP cron cycle (25 due checks @ ~40ms each) well under sequential time", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      await new Promise((r) => setTimeout(r, 40));
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    try {
      const t0 = performance.now();
      const stats = await runCronCycle(env);
      const elapsed = performance.now() - t0;

      results.push({
        name: `Cron batch (${stats.httpChecked} HTTP + ${stats.heartbeatsChecked} HB)`,
        requests: stats.httpChecked + stats.heartbeatsChecked,
        concurrency: 6,
        errors: 0,
        totalMs: elapsed,
        avgMs: elapsed / Math.max(1, stats.httpChecked),
        p95Ms: elapsed,
        p99Ms: elapsed,
        reqPerSec: (stats.httpChecked / Math.max(1, elapsed)) * 1000,
      });

      expect(stats.httpChecked).toBe(25);
      expect(stats.heartbeatsChecked).toBe(20);
      // Sequential 25 * 40ms would take >= 1000ms; parallel batches of 6 should finish well under 700ms
      expect(elapsed).toBeLessThan(700);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
