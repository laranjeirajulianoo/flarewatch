import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createSqliteD1 } from "../src/adapters/sqlite-d1.js";

const MIGRATIONS = resolve(process.cwd(), "migrations");

describe("D1 <-> SQLite adapter contract", () => {
  it("supports prepare/bind/first/all/run/raw with D1-compatible result shapes and undefined->null normalization", async () => {
    const { db, close } = createSqliteD1(":memory:", MIGRATIONS);
    try {
      const now = 1_766_900_000_000;
      const ins = await db
        .prepare(
          `INSERT INTO monitors (id, name, type, url, status, is_public, is_paused, created_at, updated_at)
           VALUES (?, ?, 'http', ?, 'up', 1, 0, ?, ?)`,
        )
        .bind("m-contract", "Contract API", undefined, now, now)
        .run();

      expect(ins.success).toBe(true);
      expect(ins.meta.changes).toBe(1);
      expect(ins.meta.changed_db).toBe(true);

      const firstRow = await db
        .prepare("SELECT id, name, url FROM monitors WHERE id = ?")
        .bind("m-contract")
        .first<{ id: string; name: string; url: string | null }>();
      expect(firstRow).toEqual({ id: "m-contract", name: "Contract API", url: null });

      const firstCol = await db
        .prepare("SELECT name FROM monitors WHERE id = ?")
        .bind("m-contract")
        .first<string>("name");
      expect(firstCol).toBe("Contract API");

      const missing = await db.prepare("SELECT id FROM monitors WHERE id = ?").bind("nope").first();
      expect(missing).toBeNull();

      const allRes = await db.prepare("SELECT id FROM monitors").all<{ id: string }>();
      expect(allRes.success).toBe(true);
      expect(allRes.results).toEqual([{ id: "m-contract" }]);
    } finally {
      close();
    }
  });

  it("executes batch() atomically (rolls back all statements if one fails)", async () => {
    const { db, close } = createSqliteD1(":memory:", MIGRATIONS);
    try {
      const now = 1_766_900_000_000;
      const okBatch = await db.batch([
        db
          .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
          .bind("k1", "v1", now),
        db
          .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
          .bind("k2", "v2", now),
      ]);
      expect(okBatch).toHaveLength(2);
      expect(okBatch.every((r) => r.success)).toBe(true);

      // Second statement violates PRIMARY KEY -> entire batch must roll back
      await expect(
        db.batch([
          db
            .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
            .bind("k3", "v3", now),
          db
            .prepare("INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)")
            .bind("k1", "duplicate", now),
        ]),
      ).rejects.toThrow();

      const k3 = await db.prepare("SELECT value FROM settings WHERE key = 'k3'").first();
      expect(k3).toBeNull();
    } finally {
      close();
    }
  });

  it("enforces ON CONFLICT upserts, foreign-key ON DELETE CASCADE, and window functions (ROW_NUMBER)", async () => {
    const { db, close } = createSqliteD1(":memory:", MIGRATIONS);
    try {
      const now = 1_766_900_000_000;
      await db
        .prepare(
          "INSERT INTO settings (key, value, updated_at) VALUES ('site_title', 'Alpha', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        )
        .bind(now)
        .run();
      await db
        .prepare(
          "INSERT INTO settings (key, value, updated_at) VALUES ('site_title', 'Beta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        )
        .bind(now + 1)
        .run();
      expect(await db.prepare("SELECT value FROM settings WHERE key = 'site_title'").first<string>("value")).toBe("Beta");

      await db
        .prepare(
          `INSERT INTO monitors (id, name, type, url, status, is_public, is_paused, created_at, updated_at)
           VALUES ('m-fk', 'FK Test', 'http', 'https://example.com', 'up', 1, 0, ?, ?)`,
        )
        .bind(now, now)
        .run();
      for (let i = 0; i < 5; i++) {
        await db
          .prepare("INSERT INTO check_logs (monitor_id, status, latency_ms, checked_at) VALUES ('m-fk', 'up', ?, ?)")
          .bind(100 + i, now + i * 1000)
          .run();
      }
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, reason) VALUES ('m-fk', 'downtime', ?, 'boom')")
        .bind(now)
        .run();

      // Window function parity used by /api/status
      const top2 = await db
        .prepare(
          `SELECT latency_ms FROM (
             SELECT latency_ms, ROW_NUMBER() OVER (PARTITION BY monitor_id ORDER BY checked_at DESC) AS rn
             FROM check_logs WHERE monitor_id = 'm-fk'
           ) WHERE rn <= 2 ORDER BY latency_ms ASC`,
        )
        .all<{ latency_ms: number }>();
      expect(top2.results.map((r) => r.latency_ms)).toEqual([103, 104]);

      // Foreign-key cascade delete
      await db.prepare("DELETE FROM monitors WHERE id = 'm-fk'").run();
      const remainingLogs = await db
        .prepare("SELECT COUNT(*) AS c FROM check_logs WHERE monitor_id = 'm-fk'")
        .first<number>("c");
      const remainingInc = await db
        .prepare("SELECT COUNT(*) AS c FROM incidents WHERE monitor_id = 'm-fk'")
        .first<number>("c");
      expect(remainingLogs).toBe(0);
      expect(remainingInc).toBe(0);
    } finally {
      close();
    }
  });

  it("applies migrations idempotently when reopening a file-backed SQLite database", async () => {
    const dir = mkdtempSync(join(tmpdir(), "toudai-contract-"));
    const dbFile = join(dir, "state.db");
    try {
      const first = createSqliteD1(dbFile, MIGRATIONS);
      await first.db
        .prepare("INSERT INTO settings (key, value, updated_at) VALUES ('persist_key', 'ok', 1)")
        .run();
      first.close();

      // Reopen same file with migrationsDir -> must not fail or lose data
      const second = createSqliteD1(dbFile, MIGRATIONS);
      try {
        const val = await second.db
          .prepare("SELECT value FROM settings WHERE key = 'persist_key'")
          .first<string>("value");
        expect(val).toBe("ok");
      } finally {
        second.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
