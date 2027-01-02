import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteD1 } from "../src/adapters/sqlite-d1.js";
import { enqueueAlert, MAX_DELIVERY_ATTEMPTS, processAlertQueue, retryDelayMs } from "../src/alert-queue.js";
import { parseAlertRepeatMinutes, runCronCycle } from "../src/checker.js";
import type { Env } from "../src/types.js";

const MIGRATIONS = resolve(process.cwd(), "migrations");
const MONITOR_URL = "https://api.example.com/health";
const HOOK_URL = "https://hooks.example.com/toudai";
const T0 = 1_766_900_000_000;
const MIN = 60_000;

interface Harness {
  env: Env;
  close(): void;
  hookCalls: Array<Record<string, unknown>>;
  setHookUp(up: boolean): void;
  setTargetUp(up: boolean): void;
  fetchImpl: typeof fetch;
}

function setup(opts: { repeatMinutes?: string } = {}): Harness {
  const { db, close } = createSqliteD1(":memory:", MIGRATIONS);
  const env: Env = { DB: db, ADMIN_TOKEN: "test-admin-secret", ALERT_REPEAT_MINUTES: opts.repeatMinutes ?? "0" };
  let hookUp = true;
  let targetUp = true;
  const hookCalls: Array<Record<string, unknown>> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith(HOOK_URL)) {
      hookCalls.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return hookUp ? new Response(null, { status: 204 }) : new Response("unavailable", { status: 503 });
    }
    if (url.startsWith(MONITOR_URL)) return new Response("ok", { status: targetUp ? 200 : 500 });
    return new Response("[]", { status: 200 });
  };
  return {
    env,
    close,
    hookCalls,
    fetchImpl,
    setHookUp: (v) => {
      hookUp = v;
    },
    setTargetUp: (v) => {
      targetUp = v;
    },
  };
}

async function seed(env: Env): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
     VALUES ('ch1', 'Ops hook', 'generic', ?, 1, ?, ?)`,
  )
    .bind(HOOK_URL, T0, T0)
    .run();
  await env.DB.prepare(
    `INSERT INTO monitors (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
       failure_threshold, check_ssl, is_public, is_paused, status, created_at, updated_at)
     VALUES ('m1', 'API', 'http', ?, 'GET', 200, 8000, 60, 60, 1, 0, 1, 0, 'up', ?, ?)`,
  )
    .bind(MONITOR_URL, T0, T0)
    .run();
}

async function deliveries(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, event, status, attempts, next_attempt_at, last_error FROM alert_deliveries ORDER BY id",
  ).all<{ id: number; event: string; status: string; attempts: number; next_attempt_at: number; last_error: string | null }>();
  return results;
}

describe("persisted alert delivery queue", () => {
  it("uses exponential backoff capped at one hour", () => {
    expect(retryDelayMs(1)).toBe(MIN);
    expect(retryDelayMs(2)).toBe(2 * MIN);
    expect(retryDelayMs(4)).toBe(8 * MIN);
    expect(retryDelayMs(7)).toBe(60 * MIN);
    expect(retryDelayMs(20)).toBe(60 * MIN);
  });

  it("keeps a DOWN alert when the provider is offline and delivers it once the provider recovers", async () => {
    const h = setup();
    try {
      await seed(h.env);
      h.setTargetUp(false);
      h.setHookUp(false);

      await runCronCycle(h.env, T0, h.fetchImpl);
      let rows = await deliveries(h.env);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ event: "down", status: "pending", attempts: 1 });
      expect(rows[0]?.last_error).toContain("HTTP 503");
      expect(rows[0]?.next_attempt_at).toBe(T0 + MIN);

      // Before backoff elapses nothing is retried; monitor stays down, no duplicate DOWN is queued.
      await runCronCycle(h.env, T0 + 30_000, h.fetchImpl);
      expect(h.hookCalls).toHaveLength(1);

      // Provider still down at the first retry -> backoff doubles.
      await runCronCycle(h.env, T0 + MIN, h.fetchImpl);
      rows = await deliveries(h.env);
      expect(rows[0]).toMatchObject({ status: "pending", attempts: 2, next_attempt_at: T0 + 3 * MIN });

      // Provider back -> delivered on the next due retry.
      h.setHookUp(true);
      const cycle = await runCronCycle(h.env, T0 + 3 * MIN, h.fetchImpl);
      expect(cycle.alertsDeliveredOnRetry).toBe(1);
      rows = await deliveries(h.env);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: "sent", attempts: 3 });
      expect(h.hookCalls.at(-1)?.event).toBe("down");
    } finally {
      h.close();
    }
  });

  it("marks a delivery failed after MAX_DELIVERY_ATTEMPTS and supports manual retry via the admin API", async () => {
    const h = setup();
    try {
      await seed(h.env);
      h.setHookUp(false);
      await enqueueAlert(
        h.env,
        { monitorName: "API", monitorType: "http", target: MONITOR_URL, event: "down", reason: "x", timestampMs: T0 },
        "m1",
        T0,
        h.fetchImpl,
      );
      let now = T0;
      for (let i = 1; i < MAX_DELIVERY_ATTEMPTS; i++) {
        now += retryDelayMs(i);
        await processAlertQueue(h.env, now, h.fetchImpl);
      }
      const rows = await deliveries(h.env);
      expect(rows[0]).toMatchObject({ status: "failed", attempts: MAX_DELIVERY_ATTEMPTS });
      expect(h.hookCalls).toHaveLength(MAX_DELIVERY_ATTEMPTS);
    } finally {
      h.close();
    }
  });

  it("never double-sends when two queue runs race for the same delivery", async () => {
    const h = setup();
    try {
      await seed(h.env);
      h.setHookUp(false);
      await enqueueAlert(
        h.env,
        { monitorName: "API", monitorType: "http", target: MONITOR_URL, event: "down", reason: "x", timestampMs: T0 },
        "m1",
        T0,
        h.fetchImpl,
      );
      h.setHookUp(true);
      const due = T0 + MIN;
      const [a, b] = await Promise.all([
        processAlertQueue(h.env, due, h.fetchImpl),
        processAlertQueue(h.env, due, h.fetchImpl),
      ]);
      expect(a.sent + b.sent).toBe(1);
      expect(h.hookCalls).toHaveLength(2); // 1 failed inline attempt + exactly 1 retry
    } finally {
      h.close();
    }
  });

  it("supersedes an undelivered DOWN on recovery and reports the downtime duration", async () => {
    const h = setup();
    try {
      await seed(h.env);
      h.setTargetUp(false);
      h.setHookUp(false);
      await runCronCycle(h.env, T0, h.fetchImpl);

      h.setTargetUp(true);
      h.setHookUp(true);
      await runCronCycle(h.env, T0 + 25 * MIN, h.fetchImpl);

      const rows = await deliveries(h.env);
      expect(rows.map((r) => [r.event, r.status])).toEqual([
        ["down", "superseded"],
        ["recovered", "sent"],
      ]);
      expect(String(h.hookCalls.at(-1)?.reason)).toContain("after 25m of downtime");
    } finally {
      h.close();
    }
  });

  it("fails fast when the channel was deleted or disabled before a retry", async () => {
    const h = setup();
    try {
      await seed(h.env);
      h.setHookUp(false);
      await enqueueAlert(
        h.env,
        { monitorName: "API", monitorType: "http", target: MONITOR_URL, event: "down", reason: "x", timestampMs: T0 },
        "m1",
        T0,
        h.fetchImpl,
      );
      await h.env.DB.prepare("UPDATE alert_channels SET is_enabled = 0 WHERE id = 'ch1'").run();
      await processAlertQueue(h.env, T0 + MIN, h.fetchImpl);
      const rows = await deliveries(h.env);
      expect(rows[0]?.status).toBe("failed");
      expect(rows[0]?.last_error).toContain("deleted or disabled");
    } finally {
      h.close();
    }
  });
});

describe("STILL DOWN reminders", () => {
  it("parses ALERT_REPEAT_MINUTES with a 60 minute default, 0 to disable and a 5 minute floor", () => {
    expect(parseAlertRepeatMinutes(undefined)).toBe(60);
    expect(parseAlertRepeatMinutes("")).toBe(60);
    expect(parseAlertRepeatMinutes("0")).toBe(0);
    expect(parseAlertRepeatMinutes("2")).toBe(5);
    expect(parseAlertRepeatMinutes("90")).toBe(90);
  });

  it("re-alerts while a monitor stays down and stops after recovery", async () => {
    const h = setup({ repeatMinutes: "30" });
    try {
      await seed(h.env);
      h.setTargetUp(false);
      await runCronCycle(h.env, T0, h.fetchImpl);
      await runCronCycle(h.env, T0 + 10 * MIN, h.fetchImpl);
      expect(h.hookCalls.map((c) => c.event)).toEqual(["down"]);

      await runCronCycle(h.env, T0 + 30 * MIN, h.fetchImpl);
      expect(h.hookCalls.map((c) => c.event)).toEqual(["down", "still_down"]);
      expect(String(h.hookCalls.at(-1)?.reason)).toContain("Still down for 30m");

      await runCronCycle(h.env, T0 + 45 * MIN, h.fetchImpl);
      expect(h.hookCalls).toHaveLength(2);

      h.setTargetUp(true);
      await runCronCycle(h.env, T0 + 61 * MIN, h.fetchImpl);
      await runCronCycle(h.env, T0 + 120 * MIN, h.fetchImpl);
      expect(h.hookCalls.map((c) => c.event)).toEqual(["down", "still_down", "recovered"]);
    } finally {
      h.close();
    }
  });

  it("does not stack reminders on a channel that still has an undelivered DOWN", async () => {
    const h = setup({ repeatMinutes: "5" });
    try {
      await seed(h.env);
      h.setTargetUp(false);
      h.setHookUp(false);
      for (let t = 0; t <= 20; t += 5) await runCronCycle(h.env, T0 + t * MIN, h.fetchImpl);
      const rows = await deliveries(h.env);
      expect(rows.filter((r) => r.status === "pending")).toHaveLength(1);
      expect(rows.every((r) => r.event === "down")).toBe(true);
    } finally {
      h.close();
    }
  });
});

import { performHttpCheck } from "../src/checker.js";
import type { MonitorRow } from "../src/types.js";

function makeHttpMonitor(overrides: Partial<MonitorRow> = {}): MonitorRow {
  return {
    id: "m-redir",
    name: "Redirect Test",
    type: "http",
    url: "https://start.example.com/entry",
    method: "GET",
    expected_status: 200,
    expected_body: null,
    request_headers: null,
    timeout_ms: 5000,
    interval_sec: 60,
    grace_sec: 60,
    failure_threshold: 1,
    consecutive_failures: 0,
    ping_token: null,
    check_ssl: 0,
    ssl_expires_at: null,
    ssl_last_checked_at: null,
    ssl_alerted: 0,
    is_public: 1,
    is_paused: 0,
    status: "pending",
    last_checked_at: null,
    last_ping_at: null,
    last_latency_ms: null,
    last_error: null,
    created_at: T0,
    updated_at: T0,
    ...overrides,
  };
}

describe("SSRF-safe redirect following", () => {
  it("follows valid public redirects up to the limit and strips Authorization across origins", async () => {
    const seen: Array<{ url: string; auth: string | null }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const h = new Headers(init?.headers);
      seen.push({ url, auth: h.get("authorization") });
      expect(init?.redirect).toBe("manual");
      if (url === "https://start.example.com/entry") {
        return new Response(null, { status: 302, headers: { location: "/same-origin" } });
      }
      if (url === "https://start.example.com/same-origin") {
        return new Response(null, { status: 301, headers: { location: "https://cdn.other.example.com/final" } });
      }
      return new Response("ok", { status: 200 });
    };

    const res = await performHttpCheck(
      makeHttpMonitor({ request_headers: JSON.stringify({ Authorization: "Bearer secret-token" }) }),
      fetchImpl,
    );
    expect(res.status).toBe("up");
    expect(res.statusCode).toBe(200);
    expect(seen).toEqual([
      { url: "https://start.example.com/entry", auth: "Bearer secret-token" },
      { url: "https://start.example.com/same-origin", auth: "Bearer secret-token" },
      { url: "https://cdn.other.example.com/final", auth: null },
    ]);
  });

  it("blocks redirects to loopback, private IP, cloud metadata, and non-HTTP schemes", async () => {
    for (const target of [
      "http://127.0.0.1:8080/admin",
      "http://169.254.169.254/latest/meta-data/",
      "http://localhost/internal",
      "http://10.0.0.5/secret",
      "file:///etc/passwd",
    ]) {
      let hops = 0;
      const fetchImpl: typeof fetch = async () => {
        hops++;
        return new Response(null, { status: 302, headers: { location: target } });
      };
      const res = await performHttpCheck(makeHttpMonitor(), fetchImpl);
      expect(res.status).toBe("down");
      expect(res.error).toMatch(/^Redirect blocked:/);
      expect(hops).toBe(1);
    }
  });

  it("stops redirect loops after MAX_REDIRECTS hops", async () => {
    let hops = 0;
    const fetchImpl: typeof fetch = async (input) => {
      hops++;
      return new Response(null, { status: 302, headers: { location: `${String(input)}?h=${hops}` } });
    };
    const res = await performHttpCheck(makeHttpMonitor(), fetchImpl);
    expect(res.status).toBe("down");
    expect(res.error).toContain("Too many redirects");
    expect(hops).toBe(6); // initial request + 5 redirects
  });

  it("succeeds without following when expected_status matches the redirect code", async () => {
    let hops = 0;
    const fetchImpl: typeof fetch = async () => {
      hops++;
      return new Response(null, { status: 301, headers: { location: "https://other.example.com/" } });
    };
    const res = await performHttpCheck(makeHttpMonitor({ expected_status: 301 }), fetchImpl);
    expect(res.status).toBe("up");
    expect(res.statusCode).toBe(301);
    expect(hops).toBe(1);
  });
});

describe("HTTP prober body cancellation and Cloudflare challenge classification", () => {
  function makeTrackedStream(chunks: Uint8Array[] = [new Uint8Array([111, 107])]) {
    let canceled = false;
    let pullCount = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pullCount < chunks.length) {
          controller.enqueue(chunks[pullCount++]);
        } else {
          controller.close();
        }
      },
      cancel() {
        canceled = true;
      },
    });
    return { stream, wasCanceled: () => canceled, getPullCount: () => pullCount };
  }

  it("cancels the response body on UP checks when expected_body is not set", async () => {
    const tracked = makeTrackedStream();
    const res = await performHttpCheck(
      makeHttpMonitor({ expected_body: null }),
      async () => new Response(tracked.stream, { status: 200 }),
    );
    expect(res.status).toBe("up");
    expect(res.statusCode).toBe(200);
    expect(tracked.wasCanceled()).toBe(true);
  });

  it("cancels the response body on status mismatch", async () => {
    const tracked = makeTrackedStream();
    const res = await performHttpCheck(
      makeHttpMonitor({ expected_status: 200 }),
      async () => new Response(tracked.stream, { status: 500 }),
    );
    expect(res.status).toBe("down");
    expect(res.statusCode).toBe(500);
    expect(res.error).toBe("Expected HTTP 200, got 500");
    expect(tracked.wasCanceled()).toBe(true);
  });

  it("caps body inspection at 32 KB and cancels oversized streams during keyword checks", async () => {
    const chunk = new Uint8Array(16 * 1024).fill(65); // 16 KB of 'A'
    const tracked = makeTrackedStream([chunk, chunk, chunk, chunk, chunk]); // 80 KB total
    const res = await performHttpCheck(
      makeHttpMonitor({ expected_body: "NEVER_PRESENT" }),
      async () => new Response(tracked.stream, { status: 200 }),
    );
    expect(res.status).toBe("down");
    expect(res.error).toBe("Response body did not contain expected keyword");
    expect(tracked.wasCanceled()).toBe(true);
    expect(tracked.getPullCount()).toBeLessThanOrEqual(3);
  });

  it("classifies 403 and 503 responses with cf-mitigated: challenge and cancels their bodies", async () => {
    for (const status of [403, 503]) {
      const tracked = makeTrackedStream();
      const res = await performHttpCheck(
        makeHttpMonitor({ expected_status: 200 }),
        async () =>
          new Response(tracked.stream, {
            status,
            headers: { "CF-Mitigated": "Challenge" },
          }),
      );
      expect(res.status).toBe("down");
      expect(res.statusCode).toBe(status);
      expect(res.error).toBe(
        `Cloudflare challenge (HTTP ${status}, cf-mitigated: challenge) — check Bot Fight Mode / WAF rules`,
      );
      expect(tracked.wasCanceled()).toBe(true);
    }
  });

  it("preserves standard status mismatch error when cf-mitigated is absent or not challenge", async () => {
    const res403 = await performHttpCheck(
      makeHttpMonitor({ expected_status: 200 }),
      async () => new Response("forbidden", { status: 403 }),
    );
    expect(res403.status).toBe("down");
    expect(res403.error).toBe("Expected HTTP 200, got 403");

    const resOtherHeader = await performHttpCheck(
      makeHttpMonitor({ expected_status: 200 }),
      async () => new Response("denied", { status: 403, headers: { "cf-mitigated": "block" } }),
    );
    expect(resOtherHeader.status).toBe("down");
    expect(resOtherHeader.error).toBe("Expected HTTP 200, got 403");
  });
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer } from "node:tls";
import { lookupTlsCertExpiryMs } from "../src/adapters/node-tls.js";
import { checkSingleMonitor } from "../src/checker.js";

describe("Node TLS certificate expiry inspection", () => {
  it("reads the actual peer certificate valid_to via TLS handshake", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toudai-tls-"));
    const keyPath = join(dir, "key.pem");
    const certPath = join(dir, "cert.pem");
    try {
      execFileSync("openssl", [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        keyPath,
        "-out",
        certPath,
        "-days",
        "10",
        "-subj",
        "/CN=localhost",
      ]);

      const server = createTlsServer({
        key: readFileSync(keyPath, "utf8"),
        cert: readFileSync(certPath, "utf8"),
      });
      await new Promise<void>((res) => server.listen(0, "127.0.0.1", () => res()));
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;

      try {
        const expMs = await lookupTlsCertExpiryMs("127.0.0.1", port, 3000);
        expect(expMs).not.toBeNull();
        const daysLeft = ((expMs as number) - Date.now()) / 86_400_000;
        expect(daysLeft).toBeGreaterThan(8.5);
        expect(daysLeft).toBeLessThan(10.5);
      } finally {
        await new Promise<void>((res) => server.close(() => res()));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prefers env.sslLookup over CT logs and alerts when the served cert is expiring", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const expiringMs = T0 + 5 * 86_400_000; // 5 days left (below default 14d warn)
      let ctCalled = false;
      const fetchWithCtTrap: typeof fetch = async (input, init) => {
        const u = String(input);
        if (u.includes("certspotter") || u.includes("crt.sh")) {
          ctCalled = true;
          return new Response(JSON.stringify([{ not_after: new Date(T0 + 90 * 86_400_000).toISOString() }]));
        }
        return h.fetchImpl(input, init);
      };

      const envWithTls: Env = {
        ...h.env,
        sslLookup: async (host, port) => {
          expect(host).toBe("api.example.com");
          expect(port).toBe(443);
          return expiringMs;
        },
      };

      await h.env.DB.prepare("UPDATE monitors SET check_ssl = 1 WHERE id = 'm1'").run();
      const monitor = (await h.env.DB.prepare("SELECT * FROM monitors WHERE id = 'm1'").first<MonitorRow>())!;
      const outcome = await checkSingleMonitor(envWithTls, monitor, T0, fetchWithCtTrap);
      expect(outcome.sslChecked).toBe(true);
      expect(ctCalled).toBe(false);
      expect(h.hookCalls.some((c) => c.event === "ssl_expiring")).toBe(true);
    } finally {
      h.close();
    }
  });
});

import { isMonitorSilenced } from "../src/checker.js";
import { app } from "../src/index.js";

describe("maintenance windows / temporary alert silencing", () => {
  it("suppresses downtime alerts & incidents during silence and fires DOWN if still down when silence expires", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const silenceUntil = T0 + 15 * MIN;
      await h.env.DB.prepare("UPDATE monitors SET silenced_until = ? WHERE id = 'm1'").bind(silenceUntil).run();

      expect(isMonitorSilenced({ silenced_until: silenceUntil }, T0)).toBe(true);
      expect(isMonitorSilenced({ silenced_until: silenceUntil }, silenceUntil)).toBe(false);

      // Service goes down during deploy window: checks still log, but no alert and no incident.
      h.setTargetUp(false);
      await runCronCycle(h.env, T0 + 2 * MIN, h.fetchImpl);
      expect(h.hookCalls).toHaveLength(0);
      const incDuring = await h.env.DB.prepare("SELECT COUNT(*) AS n FROM incidents").first<{ n: number }>();
      expect(Number(incDuring?.n)).toBe(0);

      // Window expires while service is STILL broken -> incident opens and DOWN alert fires.
      await runCronCycle(h.env, silenceUntil + MIN, h.fetchImpl);
      expect(h.hookCalls.map((c) => c.event)).toEqual(["down"]);
      const incAfter = await h.env.DB.prepare("SELECT COUNT(*) AS n FROM incidents WHERE resolved_at IS NULL").first<{ n: number }>();
      expect(Number(incAfter?.n)).toBe(1);
    } finally {
      h.close();
    }
  });

  it("produces zero alerts when a deploy recovers before the maintenance window ends", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const silenceUntil = T0 + 15 * MIN;
      await h.env.DB.prepare("UPDATE monitors SET silenced_until = ? WHERE id = 'm1'").bind(silenceUntil).run();

      h.setTargetUp(false);
      await runCronCycle(h.env, T0 + 2 * MIN, h.fetchImpl);
      h.setTargetUp(true);
      await runCronCycle(h.env, T0 + 5 * MIN, h.fetchImpl);
      await runCronCycle(h.env, silenceUntil + MIN, h.fetchImpl);

      expect(h.hookCalls).toHaveLength(0);
      const inc = await h.env.DB.prepare("SELECT COUNT(*) AS n FROM incidents").first<{ n: number }>();
      expect(Number(inc?.n)).toBe(0);
    } finally {
      h.close();
    }
  });

  it("sets and clears silence_minutes via PATCH /api/admin/monitors/:id and reflects in_maintenance in /api/status", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const auth = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
      const patchRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m1", {
          method: "PATCH",
          headers: auth,
          body: JSON.stringify({ silence_minutes: 30 }),
        }),
        h.env,
      );
      expect(patchRes.status).toBe(200);

      const statusRes = await app.fetch(new Request("http://localhost/api/status"), h.env);
      const statusJson = (await statusRes.json()) as { monitors: Array<{ id: string; in_maintenance: boolean }> };
      expect(statusJson.monitors.find((m) => m.id === "m1")?.in_maintenance).toBe(true);

      await app.fetch(
        new Request("http://localhost/api/admin/monitors/m1", {
          method: "PATCH",
          headers: auth,
          body: JSON.stringify({ silence_minutes: 0 }),
        }),
        h.env,
      );
      const statusRes2 = await app.fetch(new Request("http://localhost/api/status"), h.env);
      const statusJson2 = (await statusRes2.json()) as { monitors: Array<{ id: string; in_maintenance: boolean }> };
      expect(statusJson2.monitors.find((m) => m.id === "m1")?.in_maintenance).toBe(false);
    } finally {
      h.close();
    }
  });
});

import { getMinIntervalSec } from "../src/checker.js";

describe("Workers vs Node minimum interval enforcement", () => {
  it("clamps interval_sec to 60s by default (Workers) and honors MIN_INTERVAL_SEC in Node mode", async () => {
    expect(getMinIntervalSec({})).toBe(60);
    expect(getMinIntervalSec({ MIN_INTERVAL_SEC: "30" })).toBe(30);
    expect(getMinIntervalSec({ MIN_INTERVAL_SEC: "5" })).toBe(10);

    const h = setup();
    try {
      const auth = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
      const workersRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ name: "Workers API", type: "http", url: "https://example.com", interval_sec: 30 }),
        }),
        h.env,
      );
      const { id: wId } = (await workersRes.json()) as { id: string };
      const wRow = await h.env.DB.prepare("SELECT interval_sec FROM monitors WHERE id = ?").bind(wId).first<{ interval_sec: number }>();
      expect(wRow?.interval_sec).toBe(60);

      const nodeEnv: Env = { ...h.env, MIN_INTERVAL_SEC: "30" };
      const nodeRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ name: "Node API", type: "http", url: "https://example.com", interval_sec: 30 }),
        }),
        nodeEnv,
      );
      const { id: nId } = (await nodeRes.json()) as { id: string };
      const nRow = await h.env.DB.prepare("SELECT interval_sec FROM monitors WHERE id = ?").bind(nId).first<{ interval_sec: number }>();
      expect(nRow?.interval_sec).toBe(30);
    } finally {
      h.close();
    }
  });
});

import { decryptMonitorHeaders } from "../src/crypto.js";

describe("JSON config export and import", () => {
  it("exports without secrets by default, exports full migration backup with include_secrets=1, and imports into a fresh DB", async () => {
    const src = setup();
    const dst = setup();
    try {
      const auth = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
      const dstEnv: Env = { ...dst.env, ENCRYPTION_KEY: "destination-instance-key-48-chars" };

      await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({
            name: "Billing API",
            type: "http",
            url: "https://billing.example.com/health",
            request_headers: { "X-Api-Key": "super-secret" },
          }),
        }),
        src.env,
      );
      await app.fetch(
        new Request("http://localhost/api/admin/alerts", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ name: "Ops Hook", type: "generic", url: "https://hooks.example.com/ops" }),
        }),
        src.env,
      );
      await app.fetch(
        new Request("http://localhost/api/admin/settings", {
          method: "PUT",
          headers: auth,
          body: JSON.stringify({ site_title: "Acme Status" }),
        }),
        src.env,
      );

      // Safe export redacts custom headers
      const safeRes = await app.fetch(new Request("http://localhost/api/admin/config/export", { headers: auth }), src.env);
      expect(safeRes.status).toBe(200);
      const safeJson = (await safeRes.json()) as {
        schema_version: number;
        includes_secrets: boolean;
        monitors: Array<Record<string, unknown>>;
      };
      expect(safeJson.schema_version).toBe(1);
      expect(safeJson.includes_secrets).toBe(false);
      expect(safeJson.monitors[0]?.has_custom_headers).toBe(true);
      expect(safeJson.monitors[0]?.request_headers).toBeUndefined();

      // Full migration export includes decrypted headers, which get re-encrypted on import
      const fullRes = await app.fetch(
        new Request("http://localhost/api/admin/config/export?include_secrets=1&download=1", { headers: auth }),
        src.env,
      );
      expect(fullRes.headers.get("content-disposition")).toContain("toudai-config.json");
      const fullJson = (await fullRes.json()) as Record<string, unknown>;

      const impRes = await app.fetch(
        new Request("http://localhost/api/admin/config/import", {
          method: "POST",
          headers: auth,
          body: JSON.stringify(fullJson),
        }),
        dstEnv,
      );
      expect(impRes.status).toBe(200);
      const impData = (await impRes.json()) as { imported: { monitors: number; alert_channels: number; settings: number } };
      expect(impData.imported).toMatchObject({ monitors: 1, alert_channels: 1, settings: 1 });

      const importedMon = await dstEnv.DB.prepare("SELECT * FROM monitors WHERE name = 'Billing API'").first<MonitorRow>();
      expect(importedMon).not.toBeNull();
      const dec = await decryptMonitorHeaders(dstEnv, importedMon!.id, importedMon!.request_headers);
      expect(dec).toContain("super-secret");

      // SSRF target in imported config must be rejected
      const badRes = await app.fetch(
        new Request("http://localhost/api/admin/config/import", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({
            schema_version: 1,
            monitors: [{ name: "Internal", type: "http", url: "http://127.0.0.1:8080/secret" }],
          }),
        }),
        dstEnv,
      );
      expect(badRes.status).toBe(400);
    } finally {
      src.close();
      dst.close();
    }
  });
});

import { convertUpptimeConfig, convertUptimeKumaBackup } from "../src/importers.js";

describe("Uptime Kuma and Upptime config importers", () => {
  it("converts Uptime Kuma JSON backups and imports via POST /api/admin/config/import", async () => {
    const kumaBackup = {
      version: "1.23.15",
      monitorList: [
        {
          name: "Storefront",
          type: "http",
          url: "https://shop.example.com/health",
          method: "GET",
          interval: 120,
          maxretries: 2,
          ignoreTls: false,
          active: true,
        },
        {
          name: "Search API",
          type: "keyword",
          url: "https://search.example.com/status",
          keyword: '"ok":true',
          interval: 60,
          maxretries: 1,
          ignoreTls: true,
          active: false,
        },
        {
          name: "Nightly Dump",
          type: "push",
          interval: 3600,
          active: true,
        },
        {
          name: "Legacy DB TCP",
          type: "port",
          hostname: "db.example.com",
          port: 5432,
        },
      ],
      notificationList: [
        {
          name: "Ops Discord",
          active: true,
          config: JSON.stringify({
            type: "discord",
            discordWebhookUrl: "https://discord.com/api/webhooks/123456/abcdef",
          }),
        },
        {
          name: "Ops Telegram",
          active: true,
          config: JSON.stringify({
            type: "telegram",
            telegramBotToken: "123:abc",
            telegramChatID: "-100999",
          }),
        },
        {
          name: "PagerDuty Legacy",
          active: true,
          config: JSON.stringify({ type: "pagerduty" }),
        },
      ],
    };

    const converted = convertUptimeKumaBackup(kumaBackup);
    expect(converted.monitors).toHaveLength(3);
    expect(converted.alert_channels).toHaveLength(2);
    expect(converted.skipped).toHaveLength(2);
    expect(converted.monitors[0]).toMatchObject({
      name: "Storefront",
      type: "http",
      interval_sec: 120,
      failure_threshold: 3,
      check_ssl: 1,
      is_paused: 0,
    });
    expect(converted.monitors[1]).toMatchObject({
      name: "Search API",
      expected_body: '"ok":true',
      check_ssl: 0,
      is_paused: 1,
    });
    expect(converted.monitors[2]).toMatchObject({
      name: "Nightly Dump",
      type: "heartbeat",
      interval_sec: 3600,
      grace_sec: 60,
    });

    const h = setup();
    try {
      const auth = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
      const res = await app.fetch(
        new Request("http://localhost/api/admin/config/import", {
          method: "POST",
          headers: auth,
          body: JSON.stringify(kumaBackup),
        }),
        h.env,
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        source_format: string;
        imported: { monitors: number; alert_channels: number };
        skipped: string[];
      };
      expect(data.source_format).toBe("uptime-kuma");
      expect(data.imported).toMatchObject({ monitors: 3, alert_channels: 2 });
      expect(data.skipped).toHaveLength(2);

      // SSRF rejection must still apply to Uptime Kuma imports
      const badRes = await app.fetch(
        new Request("http://localhost/api/admin/config/import", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({
            monitorList: [{ name: "Internal Admin", type: "http", url: "http://127.0.0.1:9000/admin" }],
          }),
        }),
        h.env,
      );
      expect(badRes.status).toBe(400);
    } finally {
      h.close();
    }
  });

  it("converts Upptime .upptimerc.yml and imports via raw text POST /api/admin/config/import", async () => {
    const upptimeYaml = `
owner: example
repo: status

status-website:
  name: "Acme Status"

sites:
  - name: Main Website
    url: https://acme.example.com
    expectedStatusCodes:
      - 200
  - name: API Health
    url: https://api.acme.example.com/health
    method: HEAD
    maxResponseTime: 5000
    expectedStatusCodes: [204]
  - name: Internal Mail TCP
    url: mail.acme.example.com
    check: tcp-ping
`;

    const converted = convertUpptimeConfig(upptimeYaml);
    expect(converted.settings.site_title).toBe("Acme Status");
    expect(converted.monitors).toHaveLength(2);
    expect(converted.skipped).toEqual(['site "Internal Mail TCP" (unsupported check: tcp-ping)']);
    expect(converted.monitors[1]).toMatchObject({
      name: "API Health",
      method: "HEAD",
      expected_status: 204,
      timeout_ms: 5000,
    });

    const h = setup();
    try {
      const auth = { authorization: "Bearer test-admin-secret", "content-type": "text/plain; charset=utf-8" };
      const res = await app.fetch(
        new Request("http://localhost/api/admin/config/import?format=upptime", {
          method: "POST",
          headers: auth,
          body: upptimeYaml,
        }),
        h.env,
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        source_format: string;
        imported: { monitors: number; settings: number };
        skipped: string[];
      };
      expect(data.source_format).toBe("upptime");
      expect(data.imported).toMatchObject({ monitors: 2, settings: 1 });
      expect(data.skipped).toHaveLength(1);

      // SSRF rejection must still apply to Upptime YAML imports
      const badYaml = `
sites:
  - name: Metadata
    url: http://169.254.169.254/latest/meta-data/
`;
      const badRes = await app.fetch(
        new Request("http://localhost/api/admin/config/import?format=upptime", {
          method: "POST",
          headers: auth,
          body: badYaml,
        }),
        h.env,
      );
      expect(badRes.status).toBe(400);
    } finally {
      h.close();
    }
  });
});

import { classifyNetworkError, parseCompactLogIntervalSec } from "../src/checker.js";

describe("TLS error classification", () => {
  it("classifies expired certs, hostname mismatches, generic TLS errors, and timeouts clearly", () => {
    const expiredCause = Object.assign(new Error("fetch failed"), {
      cause: { code: "CERT_HAS_EXPIRED", message: "certificate has expired" },
    });
    expect(classifyNetworkError(expiredCause, 8000)).toBe("SSL certificate expired");
    expect(classifyNetworkError(new Error("TLS handshake failed: certificate has expired"), 8000)).toBe(
      "SSL certificate expired",
    );

    const altnameCause = Object.assign(new Error("fetch failed"), {
      cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID", message: "Hostname/IP does not match certificate's altnames" },
    });
    expect(classifyNetworkError(altnameCause, 8000)).toBe("SSL certificate hostname mismatch");

    expect(classifyNetworkError(new Error("DEPTH_ZERO_SELF_SIGNED_CERT"), 8000)).toBe(
      "SSL/TLS certificate verification failed",
    );
    expect(classifyNetworkError(new Error("The operation was aborted"), 5000)).toBe("Timed out after 5000ms");
    expect(classifyNetworkError(new Error("ECONNRESET"), 8000)).toBe("ECONNRESET");
  });
});

describe("peer federation (watchdog + quorum down-verification)", () => {
  it("pings PEER_HEARTBEAT_URL at the end of runCronCycle", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const pingUrl = "https://peer.example.com/api/ping/watchdog-tok";
      let pinged = false;
      const fetchImpl: typeof fetch = async (input, init) => {
        if (String(input) === pingUrl && init?.method === "GET") {
          pinged = true;
          return new Response("ok", { status: 200 });
        }
        return h.fetchImpl(input, init);
      };
      await runCronCycle({ ...h.env, PEER_HEARTBEAT_URL: pingUrl }, T0, fetchImpl);
      expect(pinged).toBe(true);
    } finally {
      h.close();
    }
  });

  it("exposes POST /api/peer/probe only when PEER_VERIFY_TOKEN is configured and enforces auth, SSRF, GET/HEAD, allowlist, and rate limit", async () => {
    const h = setup();
    try {
      await seed(h.env);
      // 404 when unconfigured
      const offRes = await app.fetch(
        new Request("http://localhost/api/peer/probe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: MONITOR_URL }),
        }),
        h.env,
      );
      expect(offRes.status).toBe(404);

      const peerEnv: Env = { ...h.env, PEER_VERIFY_TOKEN: "shared-peer-secret-1" };

      // 401 wrong token
      const unauthRes = await app.fetch(
        new Request("http://localhost/api/peer/probe", {
          method: "POST",
          headers: { authorization: "Bearer wrong", "content-type": "application/json" },
          body: JSON.stringify({ url: MONITOR_URL }),
        }),
        peerEnv,
      );
      expect(unauthRes.status).toBe(401);

      // 400 SSRF target
      const ssrfRes = await app.fetch(
        new Request("http://localhost/api/peer/probe", {
          method: "POST",
          headers: { authorization: "Bearer shared-peer-secret-1", "content-type": "application/json" },
          body: JSON.stringify({ url: "http://127.0.0.1:8080/internal" }),
        }),
        peerEnv,
      );
      expect(ssrfRes.status).toBe(400);

      // 400 disallowed HTTP method (POST/DELETE blocked)
      const badMethodRes = await app.fetch(
        new Request("http://localhost/api/peer/probe", {
          method: "POST",
          headers: { authorization: "Bearer shared-peer-secret-1", "content-type": "application/json" },
          body: JSON.stringify({ url: MONITOR_URL, method: "DELETE" }),
        }),
        peerEnv,
      );
      expect(badMethodRes.status).toBe(400);

      // 403 target not registered on peer and not in PEER_ALLOWLIST_HOSTS
      const blockedRes = await app.fetch(
        new Request("http://localhost/api/peer/probe", {
          method: "POST",
          headers: { authorization: "Bearer shared-peer-secret-1", "content-type": "application/json" },
          body: JSON.stringify({ url: "https://unregistered.example.org/test" }),
        }),
        peerEnv,
      );
      expect(blockedRes.status).toBe(403);

      // 200 valid probe for registered monitor URL and for PEER_ALLOWLIST_HOSTS wildcard
      const origFetch = globalThis.fetch;
      globalThis.fetch = async () => new Response("ok", { status: 200 });
      try {
        const okRes = await app.fetch(
          new Request("http://localhost/api/peer/probe", {
            method: "POST",
            headers: { authorization: "Bearer shared-peer-secret-1", "content-type": "application/json" },
            body: JSON.stringify({ url: MONITOR_URL, method: "HEAD", expected_status: 200 }),
          }),
          peerEnv,
        );
        expect(okRes.status).toBe(200);
        const data = (await okRes.json()) as { ok: boolean; status: string; statusCode: number };
        expect(data).toMatchObject({ ok: true, status: "up", statusCode: 200 });

        const allowlistEnv: Env = { ...peerEnv, PEER_ALLOWLIST_HOSTS: "*.partner.example" };
        const allowRes = await app.fetch(
          new Request("http://localhost/api/peer/probe", {
            method: "POST",
            headers: { authorization: "Bearer shared-peer-secret-1", "content-type": "application/json" },
            body: JSON.stringify({ url: "https://api.partner.example/health" }),
          }),
          allowlistEnv,
        );
        expect(allowRes.status).toBe(200);

        // Rate limit enforced after 60 requests within 60s for a token+IP key
        const rlEnv: Env = { ...h.env, PEER_VERIFY_TOKEN: "rl-peer-token-99" };
        let lastStatus = 200;
        for (let i = 0; i < 61; i++) {
          const r = await app.fetch(
            new Request("http://localhost/api/peer/probe", {
              method: "POST",
              headers: {
                authorization: "Bearer rl-peer-token-99",
                "cf-connecting-ip": "203.0.113.55",
                "content-type": "application/json",
              },
              body: JSON.stringify({ url: MONITOR_URL }),
            }),
            rlEnv,
          );
          lastStatus = r.status;
        }
        expect(lastStatus).toBe(429);
      } finally {
        globalThis.fetch = origFetch;
      }
    } finally {
      h.close();
    }
  });

  it("suppresses false DOWN alert when peer reports UP, and fails open when peer reports DOWN or errors", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const peerUrl = "https://peer.example.com/api/peer/probe";
      const fedEnv: Env = { ...h.env, PEER_VERIFY_URL: peerUrl, PEER_VERIFY_TOKEN: "peer-tok" };
      h.setTargetUp(false);

      // Peer reports UP -> suppress DOWN transition and annotate error
      let peerMode: "up" | "down" | "error" = "up";
      const fetchImpl: typeof fetch = async (input, init) => {
        if (String(input) === peerUrl) {
          if (peerMode === "error") throw new Error("peer unreachable");
          return new Response(JSON.stringify({ ok: true, status: peerMode }), { status: 200 });
        }
        return h.fetchImpl(input, init);
      };

      await runCronCycle(fedEnv, T0, fetchImpl);
      expect(h.hookCalls).toHaveLength(0);
      const mAfterUp = await h.env.DB.prepare("SELECT status, last_error FROM monitors WHERE id = 'm1'").first<{
        status: string;
        last_error: string;
      }>();
      expect(mAfterUp?.status).toBe("up");
      expect(mAfterUp?.last_error).toContain("Regional failure (peer reports UP)");

      // Peer unreachable -> fail open and alert DOWN
      peerMode = "error";
      await runCronCycle(fedEnv, T0 + 2 * MIN, fetchImpl);
      expect(h.hookCalls.map((c) => c.event)).toEqual(["down"]);
    } finally {
      h.close();
    }
  });
});

describe("compact check-log mode (D1 Free Tier write optimization)", () => {
  it("parses COMPACT_LOG_INTERVAL_SEC with 0 default and 60..3600 clamp", () => {
    expect(parseCompactLogIntervalSec(undefined)).toBe(0);
    expect(parseCompactLogIntervalSec("0")).toBe(0);
    expect(parseCompactLogIntervalSec("15")).toBe(60);
    expect(parseCompactLogIntervalSec("300")).toBe(300);
    expect(parseCompactLogIntervalSec("9999")).toBe(3600);
  });

  it("skips redundant steady-state UP logs within the same bucket while always logging DOWN and transitions", async () => {
    const h = setup();
    try {
      await seed(h.env);
      const compactEnv: Env = { ...h.env, COMPACT_LOG_INTERVAL_SEC: "300" };
      const bucketStart = Math.floor(T0 / 300_000) * 300_000;

      // First UP check in bucket -> logged
      await runCronCycle(compactEnv, bucketStart + 10_000, h.fetchImpl);
      // Second UP check in SAME 5-min bucket (1 min later) -> skipped
      await runCronCycle(compactEnv, bucketStart + 70_000, h.fetchImpl);
      // DOWN check inside SAME bucket -> ALWAYS logged
      h.setTargetUp(false);
      await runCronCycle(compactEnv, bucketStart + 130_000, h.fetchImpl);
      // Recovery UP check inside SAME bucket (status transition) -> ALWAYS logged
      h.setTargetUp(true);
      await runCronCycle(compactEnv, bucketStart + 190_000, h.fetchImpl);
      // First UP check in NEXT 5-min bucket -> logged
      await runCronCycle(compactEnv, bucketStart + 310_000, h.fetchImpl);

      const { results } = await h.env.DB.prepare(
        "SELECT status, checked_at FROM check_logs WHERE monitor_id = 'm1' ORDER BY checked_at ASC",
      ).all<{ status: string; checked_at: number }>();

      expect(results.map((r) => [r.status, r.checked_at - bucketStart])).toEqual([
        ["up", 10_000],
        ["down", 130_000],
        ["up", 190_000],
        ["up", 310_000],
      ]);
    } finally {
      h.close();
    }
  });

  it("keeps time-based uptime_pct accurate under log compaction (10m outage in 24h stays ~99.31%, not distorted by row ratios)", async () => {
    const h = setup();
    try {
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      await h.env.DB.prepare(
        `INSERT INTO monitors (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
           failure_threshold, check_ssl, is_public, is_paused, status, last_checked_at, created_at, updated_at)
         VALUES ('m-comp', 'Compacted API', 'http', ?, 'GET', 200, 8000, 60, 60, 1, 0, 1, 0, 'up', ?, ?, ?)`,
      )
        .bind(MONITOR_URL, now, now - 3 * dayMs, now)
        .run();

      // Simulate 48 compacted UP logs (every 30m) + 10 uncompacted DOWN logs (1/min during a 10m incident)
      for (let i = 0; i < 48; i++) {
        await h.env.DB.prepare(
          "INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, checked_at) VALUES ('m-comp', 'up', 200, 100, ?)",
        )
          .bind(now - dayMs + i * 30 * MIN)
          .run();
      }
      const incStart = now - 2 * 60 * MIN;
      for (let i = 0; i < 10; i++) {
        await h.env.DB.prepare(
          "INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, checked_at) VALUES ('m-comp', 'down', 503, 8000, ?)",
        )
          .bind(incStart + i * MIN)
          .run();
      }
      await h.env.DB.prepare(
        "INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-comp', 'downtime', ?, ?, 'HTTP 503')",
      )
        .bind(incStart, incStart + 10 * MIN)
        .run();

      const auth = { authorization: `Bearer ${h.env.ADMIN_TOKEN}` };
      const metRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-comp/metrics?window=24h", { headers: auth }),
        h.env,
      );
      expect(metRes.status).toBe(200);
      const met = (await metRes.json()) as {
        summary: { uptime_pct: number; downtime_ms: number };
        latency: { avg_ms: number; p95_ms: number };
      };
      // 10m / 1440m = 0.694% downtime -> 99.31% uptime (whereas naive 48/58 would have been 82.76%)
      expect(met.summary.downtime_ms).toBe(10 * MIN);
      expect(met.summary.uptime_pct).toBe(99.31);
      // 8000ms timeout latencies from down checks must NOT pollute latency stats
      expect(met.latency.avg_ms).toBe(100);
      expect(met.latency.p95_ms).toBe(100);

      // Public /api/status must report the exact same 99.31%
      const pubRes = await app.fetch(new Request("http://localhost/api/status"), h.env);
      expect(pubRes.status).toBe(200);
      const pub = (await pubRes.json()) as { monitors: Array<{ id: string; uptime_pct: number; avg_latency_ms: number }> };
      const mPub = pub.monitors.find((m) => m.id === "m-comp");
      expect(mPub?.uptime_pct).toBe(99.31);
      expect(mPub?.avg_latency_ms).toBe(100);
    } finally {
      h.close();
    }
  });
});

describe("edge security headers, health endpoint, ping hardening, and import body cap", () => {
  it("sets global security headers on HTML and JSON responses and exposes GET /health", async () => {
    const h = setup();
    try {
      const homeRes = await app.fetch(new Request("http://localhost/"), h.env);
      expect(homeRes.status).toBe(200);
      expect(homeRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(homeRes.headers.get("x-frame-options")).toBe("DENY");
      expect(homeRes.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect(homeRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");

      const healthRes = await app.fetch(new Request("http://localhost/health"), h.env);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get("cache-control")).toBe("no-store");
      const body = (await healthRes.json()) as { ok: boolean; status: string };
      expect(body).toMatchObject({ ok: true, status: "healthy" });
    } finally {
      h.close();
    }
  });

  it("restricts heartbeat pings to GET/POST/HEAD and supports header tokens at /api/ping", async () => {
    const h = setup();
    try {
      await h.env.DB.prepare(
        `INSERT INTO monitors (id, name, type, ping_token, interval_sec, grace_sec, is_public, is_paused, status, created_at, updated_at)
         VALUES ('hb1', 'Nightly Backup', 'heartbeat', 'hb-secret-tok', 3600, 300, 0, 0, 'pending', ?, ?)`,
      )
        .bind(T0, T0)
        .run();

      // Rejects DELETE with 405
      const delRes = await app.fetch(new Request("http://localhost/api/ping/hb-secret-tok", { method: "DELETE" }), h.env);
      expect(delRes.status).toBe(405);

      // Accepts POST with X-Ping-Token header (avoids token in URL/proxy logs)
      const hdrRes = await app.fetch(
        new Request("http://localhost/api/ping", {
          method: "POST",
          headers: { "x-ping-token": "hb-secret-tok" },
        }),
        h.env,
      );
      expect(hdrRes.status).toBe(200);
      expect(hdrRes.headers.get("cache-control")).toBe("no-store");
      expect(hdrRes.headers.get("x-robots-tag")).toBe("noindex");
    } finally {
      h.close();
    }
  });

  it("rejects oversized config import payloads (> 1 MB) with 413", async () => {
    const h = setup();
    try {
      const auth = { authorization: `Bearer ${h.env.ADMIN_TOKEN}` };
      const huge = "x".repeat(1024 * 1024 + 64);
      const res = await app.fetch(
        new Request("http://localhost/api/admin/config/import", {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: huge,
        }),
        h.env,
      );
      expect(res.status).toBe(413);
    } finally {
      h.close();
    }
  });
});



describe("heartbeat POST enforcement, structured logs, audit log, i18n", () => {
  async function seedHeartbeat(env: Env): Promise<void> {
    await env.DB.prepare(
      `INSERT INTO monitors (id, name, type, ping_token, interval_sec, grace_sec, is_public, is_paused, status, created_at, updated_at)
       VALUES ('hb1', 'Nightly Backup', 'heartbeat', 'hb-secret-tok', 3600, 300, 0, 0, 'pending', ?, ?)`,
    )
      .bind(T0, T0)
      .run();
  }

  it("rejects GET/HEAD pings with 405 when HEARTBEAT_REQUIRE_POST is on, accepts POST header token", async () => {
    const h = setup();
    try {
      await seedHeartbeat(h.env);
      const strict: Env = { ...h.env, HEARTBEAT_REQUIRE_POST: "1" };
      const getRes = await app.fetch(new Request("http://localhost/api/ping/hb-secret-tok"), strict);
      expect(getRes.status).toBe(405);
      expect(getRes.headers.get("allow")).toBe("POST");
      const headRes = await app.fetch(
        new Request("http://localhost/api/ping/hb-secret-tok", { method: "HEAD" }),
        strict,
      );
      expect(headRes.status).toBe(405);
      const postRes = await app.fetch(
        new Request("http://localhost/api/ping", {
          method: "POST",
          headers: { authorization: "Bearer hb-secret-tok" },
        }),
        strict,
      );
      expect(postRes.status).toBe(200);
    } finally {
      h.close();
    }
  });

  it("keeps GET pings working by default (flag off)", async () => {
    const h = setup();
    try {
      await seedHeartbeat(h.env);
      const res = await app.fetch(new Request("http://localhost/api/ping/hb-secret-tok"), h.env);
      expect(res.status).toBe(200);
    } finally {
      h.close();
    }
  });

  it("emits parseable JSON log lines for cycle boundaries and transitions", async () => {
    const h = setup();
    const lines: string[] = [];
    const orig = console.log;
    console.log = (...args: unknown[]) => lines.push(args.map(String).join(" "));
    try {
      await seed(h.env);
      h.setTargetUp(false);
      await runCronCycle(h.env, T0 + MIN, h.fetchImpl);
    } finally {
      console.log = orig;
      h.close();
    }
    const events = lines.map((l) => JSON.parse(l) as { event: string; [k: string]: unknown });
    const names = events.map((e) => e.event);
    expect(names).toContain("check_cycle_start");
    expect(names).toContain("check_cycle_finish");
    expect(names).toContain("monitor_transition");
    expect(names).toContain("alert_dispatch");
    const finish = events.find((e) => e.event === "check_cycle_finish");
    expect(typeof finish?.duration_ms).toBe("number");
    expect(finish?.httpChecked).toBe(1);
    const transition = events.find((e) => e.event === "monitor_transition");
    expect(transition).toMatchObject({ monitor_id: "m1", from: "up", to: "down" });
    for (const e of events) expect(typeof e.ts).toBe("string");
  });

  it("records admin mutations in the audit log and serves them behind auth, secret-free", async () => {
    const h = setup();
    try {
      const auth = { authorization: `Bearer ${h.env.ADMIN_TOKEN}`, "content-type": "application/json" };
      const unauth = await app.fetch(new Request("http://localhost/api/admin/audit-log"), h.env);
      expect(unauth.status).toBe(401);

      const created = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ name: "API", url: "https://api.example.com/health" }),
        }),
        h.env,
      );
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };

      await app.fetch(
        new Request(`http://localhost/api/admin/monitors/${id}`, {
          method: "PATCH",
          headers: auth,
          body: JSON.stringify({ is_paused: 1 }),
        }),
        h.env,
      );
      const channel = await app.fetch(
        new Request("http://localhost/api/admin/alerts", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ name: "Ops", type: "generic", url: "https://hooks.example.com/secret-path" }),
        }),
        h.env,
      );
      expect(channel.status).toBe(201);

      const settingsRes = await app.fetch(
        new Request("http://localhost/api/admin/settings", {
          method: "PUT",
          headers: auth,
          body: JSON.stringify({ site_title: "Acme", discord_webhook_url: "https://discord.com/api/webhooks/1/top-secret-hook" }),
        }),
        h.env,
      );
      expect(settingsRes.status).toBe(200);

      const themePayload = JSON.stringify({
        name: "Audit Theme",
        mode: "dark",
        dark: {
          bg: "#111111",
          surface: "#1a1a1a",
          surface_subtle: "#222222",
          border: "#333333",
          text: "#f5f5f5",
          text_secondary: "#aaaaaa",
          accent: "#f26430",
          teal: "#34a89a",
          up: "#15803d",
          down: "#c82829",
          warn: "#d97706",
        },
      });
      const themeCreate = await app.fetch(
        new Request("http://localhost/api/admin/themes", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({ theme_json: themePayload }),
        }),
        h.env,
      );
      expect(themeCreate.status).toBe(201);
      const { id: themeId } = (await themeCreate.json()) as { id: string };

      const themeDelete = await app.fetch(
        new Request(`http://localhost/api/admin/themes/${encodeURIComponent(themeId)}`, {
          method: "DELETE",
          headers: auth,
        }),
        h.env,
      );
      expect(themeDelete.status).toBe(200);

      const res = await app.fetch(new Request("http://localhost/api/admin/audit-log", { headers: auth }), h.env);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        entries: Array<{ action: string; target_id: string | null; detail: string | null }>;
        total: number;
      };
      const actions = body.entries.map((e) => e.action);
      expect(actions).toContain("monitor.create");
      expect(actions).toContain("monitor.pause");
      expect(actions).toContain("channel.create");
      expect(actions).toContain("settings.update");
      expect(actions).toContain("theme.upsert");
      expect(actions).toContain("theme.delete");
      expect(body.total).toBeGreaterThanOrEqual(6);
      const serialized = JSON.stringify(body.entries);
      expect(serialized).not.toContain("secret-path");
      expect(serialized).not.toContain("top-secret-hook");
      expect(serialized).not.toContain("test-admin-secret");
    } finally {
      h.close();
    }
  });

  it("i18n registry has en/pt-BR/es, resolves and falls back to English", async () => {
    const { LOCALES, localeRegistry, resolveLocale, stringsFor } = await import("../src/i18n/index.js");
    const { en } = await import("../src/i18n/en.js");
    expect(LOCALES).toEqual(expect.arrayContaining(["en", "pt-BR", "es"]));
    expect(resolveLocale("pt_br")).toBe("pt-BR");
    expect(resolveLocale("es-ES")).toBe("es");
    expect(resolveLocale("xx-YY")).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
    expect(stringsFor("pt-BR").navMonitors).toBe("Monitores");
    expect(stringsFor("en").navMonitors).toBe("Monitors");
    // Missing key in a locale falls back to the English string.
    const esMessages = localeRegistry.es.messages as Record<string, string | undefined>;
    const saved = esMessages.navMonitors;
    delete esMessages.navMonitors;
    try {
      expect(stringsFor("es").navMonitors).toBe(en.navMonitors);
    } finally {
      esMessages.navMonitors = saved;
    }
    const key: import("../src/i18n/index.js").MessageKey = "navMonitors";
    expect(stringsFor("es")[key]).toBe(saved);
  });

  it("renders pt-BR and es pages with correct lang, default stays English", async () => {
    const { renderStatusPage } = await import("../src/ui/status-page.js");
    const { renderAdminPage } = await import("../src/ui/admin-page.js");
    const pt = renderStatusPage("Status", undefined, null, false, "pt-BR");
    expect(pt).toContain('<html lang="pt-BR">');
    expect(pt).toContain("Serviços");
    const es = renderStatusPage("Status", undefined, null, false, "es");
    expect(es).toContain('<html lang="es">');
    expect(es).toContain("Servicios");
    const enPage = renderStatusPage("Status", undefined, null, false);
    expect(enPage).toContain('<html lang="en">');
    expect(enPage).toContain("Services");
    const adminPt = renderAdminPage("Status", true, undefined, null, "pt-BR");
    expect(adminPt).toContain('<html lang="pt-BR">');
    expect(adminPt).toContain("Monitores");
    expect(adminPt).toContain("Incidentes");
  });

  it("executes status page inline script across locales with consistent timezone and error recovery", async () => {
    const { renderStatusPage } = await import("../src/ui/status-page.js");
    const samplePayload = {
      overall: "up",
      summary: {
        total: 2,
        up: 2,
        down: 0,
        avg_uptime_pct: 99.9,
        avg_latency_ms: 120,
        nearest_ssl_days: 10,
        ssl_warnings: 1,
      },
      generatedAt: Date.UTC(2026, 11, 28, 2, 40, 0),
      monitors: [
        {
          id: "http-1",
          name: "Web <App>",
          type: "http",
          status: "up",
          interval_sec: 60,
          grace_sec: 60,
          last_checked_at: Date.UTC(2026, 11, 28, 2, 39, 0),
          last_latency_ms: 42,
          avg_latency_ms: 70,
          p95_latency_ms: 140,
          last_error: null,
          ssl_days_left: 10,
          uptime_pct: 99.9,
          history: [
            { status: "up", latency_ms: 40, checked_at: Date.UTC(2026, 11, 28, 2, 38, 0) },
            { status: "up", latency_ms: 42, checked_at: Date.UTC(2026, 11, 28, 2, 39, 0) },
          ],
        },
        {
          id: "hb-1",
          name: "Nightly Cron",
          type: "heartbeat",
          status: "up",
          interval_sec: 300,
          grace_sec: 60,
          last_checked_at: Date.UTC(2026, 11, 28, 2, 35, 0),
          last_latency_ms: null,
          avg_latency_ms: null,
          p95_latency_ms: null,
          last_error: null,
          ssl_days_left: null,
          uptime_pct: 100,
          history: [],
        },
      ],
      incidents: [
        {
          id: 1,
          kind: "downtime",
          started_at: Date.UTC(2026, 11, 27, 1, 0, 0),
          resolved_at: Date.UTC(2026, 11, 27, 1, 15, 0),
          reason: "Service unavailable",
          monitor_name: "Web <App>",
        },
      ],
    };

    const extractInlineScript = (html: string): string => {
      const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
      expect(scripts.length).toBeGreaterThanOrEqual(2);
      return scripts[1][1];
    };

    const expectedTz = new Date(samplePayload.generatedAt).toLocaleString(undefined, {
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
    const expectedIncTz = new Date(samplePayload.incidents[0].started_at).toLocaleString(undefined, {
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });

    const locales: Array<{ locale: "en" | "pt-BR" | "es"; okLabel: string; errLabel: string; retryLabel: string }> = [
      {
        locale: "en",
        okLabel: "All systems operational · SSL attention needed",
        errLabel: "Unable to load status data right now.",
        retryLabel: "Retry",
      },
      {
        locale: "pt-BR",
        okLabel: "Todos os sistemas operacionais · atenção ao SSL",
        errLabel: "Não foi possível carregar os dados de status agora.",
        retryLabel: "Tentar novamente",
      },
      {
        locale: "es",
        okLabel: "Todos los sistemas operativos · atención al SSL",
        errLabel: "No se pudieron cargar los datos de estado en este momento.",
        retryLabel: "Reintentar",
      },
    ];

    for (const { locale, okLabel, errLabel, retryLabel } of locales) {
      const script = extractInlineScript(renderStatusPage("Status", undefined, null, false, locale));
      const els = {
        verdict: { innerHTML: "loading" },
        services: { innerHTML: "loading" },
        incidents: { innerHTML: "loading" },
      };
      const doc = { getElementById: (id: string) => els[id as keyof typeof els] };
      const win: Record<string, unknown> = {};
      const loggedErrors: unknown[] = [];
      const mockConsole = { error: (...args: unknown[]) => loggedErrors.push(args) };

      let responder: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> = async () => ({
        ok: false,
        status: 500,
        json: async () => ({ error: "boom" }),
      });

      const run = new Function(
        "document",
        "window",
        "fetch",
        "setInterval",
        "console",
        `${script}\nreturn { load };`,
      ) as (
        d: typeof doc,
        w: typeof win,
        f: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>,
        si: () => number,
        c: typeof mockConsole,
      ) => { load: () => Promise<void> };

      const api = run(doc, win, () => responder(), () => 0, mockConsole);
      await new Promise((r) => setTimeout(r, 0));

      // Initial failure renders error + retry button instead of hanging on Loading...
      expect(els.verdict.innerHTML).toContain(errLabel);
      expect(els.verdict.innerHTML).toContain(retryLabel);
      expect(els.services.innerHTML).toContain(errLabel);
      expect(els.incidents.innerHTML).toContain(errLabel);
      expect(loggedErrors.length).toBe(1);

      // Recovery on retry renders escaped HTML and consistent timezone timestamps
      responder = async () => ({ ok: true, status: 200, json: async () => samplePayload });
      await api.load();

      expect(els.verdict.innerHTML).toContain(okLabel);
      expect(els.verdict.innerHTML).toContain(expectedTz);
      expect(els.services.innerHTML).toContain("Web &lt;App&gt;");
      expect(els.services.innerHTML).toContain("Nightly Cron");
      expect(els.incidents.innerHTML).toContain("Web &lt;App&gt;");
      expect(els.incidents.innerHTML).toContain(expectedIncTz);

      // Subsequent background refresh failure preserves last known good DOM
      const prevVerdict = els.verdict.innerHTML;
      const prevServices = els.services.innerHTML;
      responder = async () => {
        throw new Error("network down");
      };
      await api.load();
      expect(els.verdict.innerHTML).toBe(prevVerdict);
      expect(els.services.innerHTML).toBe(prevServices);
      expect(loggedErrors.length).toBe(2);
    }
  });
});

describe("anti-flapping recovery_threshold and cron alert dispatch budget", () => {
  it("keeps monitor down and incident open until consecutive_successes meets recovery_threshold", async () => {
    const h = setup();
    try {
      const auth = { authorization: `Bearer ${h.env.ADMIN_TOKEN}`, "content-type": "application/json" };
      const createRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: auth,
          body: JSON.stringify({
            name: "Flap Guard",
            type: "http",
            url: "https://flap.example.com/health",
            failure_threshold: 2,
            recovery_threshold: 2,
            check_ssl: 0,
          }),
        }),
        h.env,
      );
      expect(createRes.status).toBe(201);
      const { id } = (await createRes.json()) as { id: string };

      await h.env.DB.prepare(
        `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
         VALUES ('ch-flap', 'Hook', 'generic', 'https://hooks.example.com/alert', 1, 1, 1)`,
      ).run();

      const delivered: string[] = [];
      let isHealthy = true;
      const mockFetch: typeof fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.startsWith("https://hooks.example.com/")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as { event?: string };
          delivered.push(body.event || "unknown");
          return new Response("ok", { status: 200 });
        }
        return new Response(isHealthy ? "ok" : "err", { status: isHealthy ? 200 : 503 });
      };

      const t0 = 1_766_900_000_000;
      await runCronCycle(h.env, t0, mockFetch); // pending -> up
      isHealthy = false;
      await runCronCycle(h.env, t0 + 65_000, mockFetch); // 1st failure (stays up)
      await runCronCycle(h.env, t0 + 130_000, mockFetch); // 2nd failure -> down

      let row = await h.env.DB.prepare(
        "SELECT status, consecutive_failures, consecutive_successes, recovery_threshold FROM monitors WHERE id = ?",
      )
        .bind(id)
        .first<{ status: string; consecutive_failures: number; consecutive_successes: number; recovery_threshold: number }>();
      expect(row).toEqual({ status: "down", consecutive_failures: 2, consecutive_successes: 0, recovery_threshold: 2 });
      expect(delivered).toEqual(["down"]);

      // 1st UP check while down: stays down, incident stays open, no recovered alert
      isHealthy = true;
      await runCronCycle(h.env, t0 + 195_000, mockFetch);
      row = await h.env.DB.prepare(
        "SELECT status, consecutive_failures, consecutive_successes, recovery_threshold FROM monitors WHERE id = ?",
      )
        .bind(id)
        .first<{ status: string; consecutive_failures: number; consecutive_successes: number; recovery_threshold: number }>();
      expect(row).toEqual({ status: "down", consecutive_failures: 0, consecutive_successes: 1, recovery_threshold: 2 });
      let openInc = await h.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM incidents WHERE monitor_id = ? AND resolved_at IS NULL",
      )
        .bind(id)
        .first<{ n: number }>();
      expect(openInc?.n).toBe(1);
      expect(delivered).toEqual(["down"]);

      // Flap back to DOWN: resets consecutive_successes, no duplicate incident or down alert
      isHealthy = false;
      await runCronCycle(h.env, t0 + 260_000, mockFetch);
      row = await h.env.DB.prepare(
        "SELECT status, consecutive_failures, consecutive_successes, recovery_threshold FROM monitors WHERE id = ?",
      )
        .bind(id)
        .first<{ status: string; consecutive_failures: number; consecutive_successes: number; recovery_threshold: number }>();
      expect(row).toEqual({ status: "down", consecutive_failures: 1, consecutive_successes: 0, recovery_threshold: 2 });
      expect(delivered).toEqual(["down"]);

      // Two consecutive UP checks: resolves incident and sends recovered alert
      isHealthy = true;
      await runCronCycle(h.env, t0 + 325_000, mockFetch);
      expect(delivered).toEqual(["down"]);
      await runCronCycle(h.env, t0 + 390_000, mockFetch);
      row = await h.env.DB.prepare(
        "SELECT status, consecutive_failures, consecutive_successes, recovery_threshold FROM monitors WHERE id = ?",
      )
        .bind(id)
        .first<{ status: string; consecutive_failures: number; consecutive_successes: number; recovery_threshold: number }>();
      expect(row).toEqual({ status: "up", consecutive_failures: 0, consecutive_successes: 0, recovery_threshold: 2 });
      openInc = await h.env.DB.prepare(
        "SELECT COUNT(*) AS n FROM incidents WHERE monitor_id = ? AND resolved_at IS NULL",
      )
        .bind(id)
        .first<{ n: number }>();
      expect(openInc?.n).toBe(0);
      expect(delivered).toEqual(["down", "recovered"]);

      // Config export/import preserves recovery_threshold
      const expRes = await app.fetch(
        new Request("http://localhost/api/admin/config/export", { headers: { authorization: auth.authorization } }),
        h.env,
      );
      const exported = (await expRes.json()) as { monitors: Array<{ id: string; recovery_threshold: number }> };
      expect(exported.monitors.find((m) => m.id === id)?.recovery_threshold).toBe(2);
    } finally {
      h.close();
    }
  });

  it("caps inline webhook dispatches per cron cycle and drains deferred pending rows on the next tick", async () => {
    const h = setup();
    try {
      const now = 1_766_900_000_000;
      for (let i = 1; i <= 4; i++) {
        await h.env.DB.prepare(
          `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
           VALUES (?, ?, 'generic', ?, 1, 1, 1)`,
        )
          .bind(`ch-${i}`, `Hook ${i}`, `https://hooks.example.com/ch-${i}`)
          .run();
      }
      for (let i = 1; i <= 3; i++) {
        await h.env.DB.prepare(
          `INSERT INTO monitors
           (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
            failure_threshold, consecutive_failures, recovery_threshold, consecutive_successes,
            check_ssl, is_public, is_paused, status, created_at, updated_at)
           VALUES (?, ?, 'http', ?, 'GET', 200, 5000, 60, 60, 1, 0, 1, 0, 0, 1, 0, 'up', ?, ?)`,
        )
          .bind(`burst-${i}`, `Burst ${i}`, `https://burst-${i}.example.com/health`, now - 120_000, now - 120_000)
          .run();
      }

      let webhookCalls = 0;
      const mockFetch: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.startsWith("https://hooks.example.com/")) {
          webhookCalls++;
          return new Response("ok", { status: 200 });
        }
        return new Response("err", { status: 503 });
      };

      // 3 monitors x 4 channels = 12 deliveries; cron caps inline webhook dispatches to 10
      await runCronCycle(h.env, now, mockFetch);
      expect(webhookCalls).toBe(10);

      let counts = await h.env.DB.prepare(
        `SELECT status, COUNT(*) AS n FROM alert_deliveries GROUP BY status`,
      ).all<{ status: string; n: number }>();
      const byStatus1 = Object.fromEntries(counts.results.map((r) => [r.status, r.n]));
      expect(byStatus1).toEqual({ sent: 10, pending: 2 });

      // Next cron cycle drains the 2 deferred pending deliveries without duplicating sent ones
      await runCronCycle(h.env, now + 65_000, mockFetch);
      expect(webhookCalls).toBe(12);

      counts = await h.env.DB.prepare(
        `SELECT status, COUNT(*) AS n FROM alert_deliveries GROUP BY status`,
      ).all<{ status: string; n: number }>();
      const byStatus2 = Object.fromEntries(counts.results.map((r) => [r.status, r.n]));
      expect(byStatus2).toEqual({ sent: 12 });
    } finally {
      h.close();
    }
  });
});

describe("Workers Free subrequest protection, per-channel retry fairness, and CF proxy detection", () => {
  it("strictly caps concurrent SSL/CT lookups at 3 per cron tick without Promise.all race", async () => {
    const h = setup();
    try {
      const now = 1_766_910_000_000;
      for (let i = 1; i <= 6; i++) {
        await h.env.DB.prepare(
          `INSERT INTO monitors
           (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
            check_ssl, is_public, is_paused, status, created_at, updated_at)
           VALUES (?, ?, 'http', ?, 'GET', 200, 5000, 60, 60, 1, 1, 0, 'pending', ?, ?)`,
        )
          .bind(`ssl-${i}`, `SSL ${i}`, `https://ssl-${i}.example.com/`, now - 120_000, now - 120_000)
          .run();
      }

      let ctCalls = 0;
      const mockFetch: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("api.certspotter.com") || url.includes("crt.sh")) {
          ctCalls++;
          return new Response(JSON.stringify([{ not_after: "2027-06-01T00:00:00Z" }]), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("ok", { status: 200 });
      };

      const res = await runCronCycle(h.env, now, mockFetch);
      expect(res.httpChecked).toBe(6);
      expect(res.sslChecked).toBe(3);
      expect(ctCalls).toBe(3);
    } finally {
      h.close();
    }
  });

  it("defers remaining HTTP monitors before hitting Cloudflare Workers 50-subrequest limit on redirect-heavy targets", async () => {
    const h = setup();
    try {
      const now = 1_766_920_000_000;
      for (let i = 1; i <= 12; i++) {
        await h.env.DB.prepare(
          `INSERT INTO monitors
           (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
            check_ssl, is_public, is_paused, status, created_at, updated_at)
           VALUES (?, ?, 'http', ?, 'GET', 200, 5000, 60, 60, 0, 1, 0, 'pending', ?, ?)`,
        )
          .bind(`redir-${i}`, `Redir ${i}`, `https://redir-${i}.example.com/hop/0`, now - 120_000, now - 120_000)
          .run();
      }

      let fetches = 0;
      const mockFetch: typeof fetch = async (input) => {
        fetches++;
        const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        const hop = Number(url.pathname.split("/").pop() || "0");
        if (hop < 4) {
          return new Response(null, { status: 302, headers: { location: `/hop/${hop + 1}` } });
        }
        return new Response("ok", { status: 200 });
      };

      const res1 = await runCronCycle(h.env, now, mockFetch);
      expect(fetches).toBeLessThanOrEqual(45);
      expect(res1.httpChecked).toBeLessThan(12);

      // Next tick picks up the deferred monitors (oldest last_checked_at = NULL first)
      fetches = 0;
      const res2 = await runCronCycle(h.env, now + 60_000, mockFetch);
      expect(fetches).toBeLessThanOrEqual(45);
      expect(res1.httpChecked + res2.httpChecked).toBeGreaterThanOrEqual(12);
    } finally {
      h.close();
    }
  });

  it("caps retries per channel so a dead webhook cannot starve healthy alert channels", async () => {
    const h = setup();
    try {
      const now = 1_766_930_000_000;
      await h.env.DB.prepare(
        `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
         VALUES ('ch-dead', 'Dead Webhook', 'generic', 'https://dead.example.com/hook', 1, 1, 1),
                ('ch-ok', 'Healthy Webhook', 'generic', 'https://ok.example.com/hook', 1, 1, 1)`,
      ).run();

      const payload = JSON.stringify({
        monitorName: "API",
        monitorType: "http",
        target: "https://api.example.com",
        event: "down",
        reason: "503",
        timestampMs: now,
      });
      // Queue 6 older pending rows for dead channel and 2 newer rows for healthy channel
      for (let i = 0; i < 6; i++) {
        await h.env.DB.prepare(
          `INSERT INTO alert_deliveries
           (channel_ref, monitor_id, event, payload, status, attempts, next_attempt_at, created_at, updated_at)
           VALUES ('ch-dead', NULL, 'down', ?, 'pending', 1, ?, ?, ?)`,
        )
          .bind(payload, now - 10_000, now - 60_000 + i, now - 10_000)
          .run();
      }
      for (let i = 0; i < 2; i++) {
        await h.env.DB.prepare(
          `INSERT INTO alert_deliveries
           (channel_ref, monitor_id, event, payload, status, attempts, next_attempt_at, created_at, updated_at)
           VALUES ('ch-ok', NULL, 'down', ?, 'pending', 1, ?, ?, ?)`,
        )
          .bind(payload, now - 5_000, now - 10_000 + i, now - 5_000)
          .run();
      }

      let deadAttempts = 0;
      let okAttempts = 0;
      const mockFetch: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("dead.example.com")) {
          deadAttempts++;
          return new Response("down", { status: 500 });
        }
        okAttempts++;
        return new Response("ok", { status: 200 });
      };

      const res = await processAlertQueue(h.env, now, mockFetch, 10);
      expect(deadAttempts).toBe(2);
      expect(okAttempts).toBe(2);
      expect(res.sent).toBe(2);
      expect(res.retrying).toBe(2);
    } finally {
      h.close();
    }
  });

  it("sends cache-bypass headers and detects/preserves Cloudflare-proxied target status", async () => {
    const h = setup();
    try {
      const now = 1_766_940_000_000;
      await h.env.DB.prepare(
        `INSERT INTO monitors
         (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
          check_ssl, is_public, is_paused, status, created_at, updated_at)
         VALUES ('cf-1', 'CF Site', 'http', 'https://cf.example.com/', 'GET', 200, 5000, 60, 60, 0, 1, 0, 'pending', ?, ?),
                ('orig-1', 'Origin Site', 'http', 'https://orig.example.com/', 'GET', 200, 5000, 60, 60, 0, 1, 0, 'pending', ?, ?)`,
      )
        .bind(now - 120_000, now - 120_000, now - 120_000, now - 120_000)
        .run();

      const seenInits: Array<{ url: string; cache?: string; cacheControl?: string }> = [];
      const mockFetch: typeof fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seenInits.push({ url, cache: init?.cache, cacheControl: headers["Cache-Control"] });
        if (url.includes("cf.example.com")) {
          return new Response("ok", { status: 200, headers: { "cf-ray": "8abc123-GRU", server: "cloudflare" } });
        }
        return new Response("ok", { status: 200, headers: { server: "nginx" } });
      };

      await runCronCycle(h.env, now, mockFetch);
      expect(seenInits.every((s) => s.cache === "no-store" && s.cacheControl === "no-cache")).toBe(true);

      const rows1 = await h.env.DB.prepare("SELECT id, cf_proxied FROM monitors ORDER BY id ASC").all<{
        id: string;
        cf_proxied: number;
      }>();
      expect(Object.fromEntries(rows1.results.map((r) => [r.id, r.cf_proxied]))).toEqual({
        "cf-1": 1,
        "orig-1": 0,
      });

      // Network failure during outage must preserve previously detected cf_proxied = 1
      const failFetch: typeof fetch = async () => {
        throw new Error("connection reset");
      };
      await runCronCycle(h.env, now + 65_000, failFetch);
      const cfRow = await h.env.DB.prepare("SELECT cf_proxied FROM monitors WHERE id = 'cf-1'").first<{
        cf_proxied: number;
      }>();
      expect(cfRow?.cf_proxied).toBe(1);
    } finally {
      h.close();
    }
  });

  it("cancels unused response body streams immediately when expected_body is not set or status mismatches", async () => {
    const h = setup();
    try {
      const now = 1_766_950_000_000;
      await h.env.DB.prepare(
        `INSERT INTO monitors
         (id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
          check_ssl, is_public, is_paused, status, created_at, updated_at)
         VALUES ('cancel-ok', 'Cancel OK', 'http', 'https://ok.example.com/', 'GET', 200, 5000, 60, 60, 0, 1, 0, 'pending', ?, ?),
                ('cancel-err', 'Cancel Err', 'http', 'https://err.example.com/', 'GET', 200, 5000, 60, 60, 0, 1, 0, 'pending', ?, ?)`,
      )
        .bind(now - 120_000, now - 120_000, now - 120_000, now - 120_000)
        .run();

      let canceledCount = 0;
      const makeStreamResponse = (status: number) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("x".repeat(1024)));
            },
            cancel() {
              canceledCount++;
            },
          }),
          { status },
        );

      const mockFetch: typeof fetch = async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        return makeStreamResponse(url.includes("ok.example.com") ? 200 : 503);
      };

      await runCronCycle(h.env, now, mockFetch);
      expect(canceledCount).toBe(2);
    } finally {
      h.close();
    }
  });
});
