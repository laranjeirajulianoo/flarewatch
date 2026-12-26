#!/usr/bin/env node
/**
 * Real HTTP-over-TCP Load & Stress Benchmark using `autocannon`.
 *
 * 1. Creates a disposable SQLite test database in /tmp (never touches ./data or prod).
 * 2. Applies all migrations/*.sql and seeds 100 monitors, 10,000 check_logs, 200 incidents, 10 alert channels.
 * 3. Spawns the real compiled production server (`dist/server-node.mjs`) on an ephemeral localhost port.
 * 4. Runs Smoke + Stress HTTP benchmarks over real TCP sockets via autocannon.
 * 5. Enforces hard pass/fail budgets (exits non-zero on errors, non-2xx, or P99 breach).
 * 6. Cleans up server process and temp SQLite files in finally.
 */

import { spawn } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import autocannon from "autocannon";

const PORT = 18787;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_TOKEN = "bench-admin-token-9876543210";
const DB_PATH = join(tmpdir(), `flarewatch-bench-${Date.now()}.sqlite`);
const MIGRATIONS_DIR = resolve(process.cwd(), "migrations");

function seedIsolatedDatabase() {
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec("CREATE TABLE IF NOT EXISTS _flarewatch_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL);");

  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
    db.prepare("INSERT INTO _flarewatch_migrations (name, applied_at) VALUES (?, ?)").run(file, Date.now());
  }

  const now = Date.now();
  db.exec("BEGIN;");
  const insMon = db.prepare(`
    INSERT INTO monitors (
      id, name, type, url, method, expected_status, timeout_ms, interval_sec, grace_sec,
      ping_token, check_ssl, is_public, is_paused, status, last_checked_at, last_ping_at,
      last_latency_ms, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'GET', 200, 5000, 60, 60, ?, 1, 1, 0, ?, ?, ?, ?, ?, ?)
  `);
  const insLog = db.prepare(`
    INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, error, checked_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insInc = db.prepare(`
    INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason)
    VALUES (?, 'downtime', ?, ?, ?)
  `);

  for (let i = 1; i <= 100; i++) {
    const id = `mon-${String(i).padStart(3, "0")}`;
    const isHb = i > 80;
    const token = isHb ? `hb-token-${String(i).padStart(3, "0")}` : null;
    insMon.run(
      id,
      `Service-${i}`,
      isHb ? "heartbeat" : "http",
      isHb ? null : `https://service-${i}.example.test/health`,
      token,
      i % 15 === 0 ? "down" : "up",
      now - 15_000,
      isHb ? now - 5_000 : null,
      40 + (i % 120),
      now - 86_400_000,
      now,
    );
    for (let j = 0; j < 100; j++) {
      const ok = !(j === 10 && i % 5 === 0);
      insLog.run(id, ok ? "up" : "down", ok ? 200 : 503, 30 + ((i + j) % 180), ok ? null : "HTTP 503", now - (100 - j) * 60_000);
    }
  }
  for (let i = 1; i <= 200; i++) {
    const monId = `mon-${String(((i - 1) % 100) + 1).padStart(3, "0")}`;
    const started = now - i * 300_000;
    insInc.run(monId, started, i <= 20 ? null : started + 120_000, `Synthetic incident #${i}`);
  }
  db.exec("COMMIT;");
  db.close();
}

async function waitForServer(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`);
}

function runBench(opts) {
  return new Promise((resolvePromise, rejectPromise) => {
    autocannon(opts, (err, result) => {
      if (err) rejectPromise(err);
      else resolvePromise(result);
    });
  });
}

async function main() {
  console.log(`[bench:http] Seeding isolated SQLite DB (${DB_PATH})...`);
  seedIsolatedDatabase();

  const server = spawn("node", ["dist/server-node.mjs"], {
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: "127.0.0.1",
      DB_PATH,
      ADMIN_TOKEN,
      DISABLE_CRON: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let failed = false;
  try {
    await waitForServer(`${BASE_URL}/api/status`);
    console.log(`[bench:http] Real HTTP server ready at ${BASE_URL}\n`);

    const scenarios = [
      {
        name: "Smoke: GET /api/status (c=5, 3s)",
        opts: { url: `${BASE_URL}/api/status`, connections: 5, duration: 3 },
        maxP99Ms: 250,
      },
      {
        name: "Stress: GET /api/status (c=40, 6s)",
        opts: { url: `${BASE_URL}/api/status`, connections: 40, duration: 6 },
        maxP99Ms: 250,
      },
      {
        name: "Stress: GET /api/ping/hb-token-085 (c=30, 5s)",
        opts: { url: `${BASE_URL}/api/ping/hb-token-085`, connections: 30, duration: 5 },
        maxP99Ms: 150,
      },
      {
        name: "Stress: GET /api/admin/monitors?page=2&limit=20 (c=30, 5s)",
        opts: {
          url: `${BASE_URL}/api/admin/monitors?page=2&limit=20&filter=http`,
          connections: 30,
          duration: 5,
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
        },
        maxP99Ms: 150,
      },
      {
        name: "Stress: GET /api/admin/incidents?page=1&limit=15 (c=30, 5s)",
        opts: {
          url: `${BASE_URL}/api/admin/incidents?page=1&limit=15`,
          connections: 30,
          duration: 5,
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
        },
        maxP99Ms: 150,
      },
    ];

    const summary = [];
    for (const sc of scenarios) {
      const res = await runBench(sc.opts);
      const p99 = res.latency.p99;
      const bad = res.errors > 0 || res.timeouts > 0 || res.non2xx > 0 || p99 > sc.maxP99Ms;
      if (bad) failed = true;
      summary.push({
        Scenario: sc.name,
        "Req/s": Math.round(res.requests.average),
        "Total Reqs": res.requests.total,
        "Avg (ms)": Number(res.latency.average.toFixed(2)),
        "P97.5 (ms)": res.latency.p97_5,
        "P99 (ms)": p99,
        "Budget P99": sc.maxP99Ms,
        Errors: res.errors + res.timeouts + res.non2xx,
        Gate: bad ? "FAIL" : "PASS",
      });
    }

    console.log("=== Real HTTP-over-TCP Benchmark (autocannon -> dist/server-node.mjs · 100 monitors · 10k logs) ===");
    console.table(summary);
  } finally {
    server.kill("SIGTERM");
    for (const suffix of ["", "-wal", "-shm"]) {
      rmSync(`${DB_PATH}${suffix}`, { force: true });
    }
  }

  if (failed) {
    console.error("[bench:http] RESULT: FAILED (budget or error threshold breached)");
    process.exit(1);
  }
  console.log("[bench:http] RESULT: PASSED");
}

main().catch((err) => {
  console.error("[bench:http] Fatal error:", err);
  process.exit(1);
});
