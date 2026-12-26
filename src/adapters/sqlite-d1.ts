import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface SqliteD1Handle {
  db: D1Database;
  raw: DatabaseSync;
  close(): void;
}

/**
 * Wraps Node.js 22+ built-in `node:sqlite` (`DatabaseSync`) behind Cloudflare's
 * `D1Database` interface so FlareWatch can run identically outside Cloudflare
 * (local dev, VPS, Docker, or isolated in-memory stress-test databases).
 */
export function createSqliteD1(dbPath = ":memory:", migrationsDir?: string): SqliteD1Handle {
  if (dbPath !== ":memory:") {
    const dir = dirname(dbPath);
    if (dir && dir !== "." && !existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  const raw = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    raw.exec("PRAGMA journal_mode = WAL;");
    raw.exec("PRAGMA synchronous = NORMAL;");
  }
  raw.exec("PRAGMA foreign_keys = ON;");
  raw.exec("PRAGMA busy_timeout = 5000;");

  if (migrationsDir) {
    applyMigrations(raw, migrationsDir);
  }

  const makeMeta = (changes = 0, lastRowId = 0, duration = 0) => ({
    duration,
    size_after: 0,
    rows_read: 0,
    rows_written: changes,
    last_row_id: lastRowId,
    changed_db: changes > 0,
    changes,
  });

  const stmtCache = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  const getStmt = (sql: string) => {
    let cached = stmtCache.get(sql);
    if (!cached) {
      if (stmtCache.size >= 128) {
        const firstKey = stmtCache.keys().next().value;
        if (firstKey !== undefined) stmtCache.delete(firstKey);
      }
      cached = raw.prepare(sql);
      stmtCache.set(sql, cached);
    }
    return cached;
  };

  interface InternalStatement extends D1PreparedStatement {
    _execSync(): D1Result<unknown>;
  }

  const makeStatement = (sql: string, boundParams: unknown[] = []): InternalStatement => {
    const execSync = (): D1Result<unknown> => {
      const t0 = performance.now();
      const prepared = getStmt(sql);
      const trimmed = sql.trimStart().toUpperCase();
      if (trimmed.startsWith("SELECT") || trimmed.startsWith("WITH") || trimmed.startsWith("PRAGMA")) {
        const results = prepared.all(...boundParams);
        return { results, success: true, meta: makeMeta(0, 0, performance.now() - t0) };
      }
      const info = prepared.run(...boundParams);
      return {
        results: [],
        success: true,
        meta: makeMeta(Number(info.changes), Number(info.lastInsertRowid), performance.now() - t0),
      };
    };

    const stmt: Partial<InternalStatement> = {
      _execSync: execSync,
      bind(...values: unknown[]) {
        const normalized = values.map((v) => (v === undefined ? null : v));
        return makeStatement(sql, normalized);
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        const prepared = getStmt(sql);
        const row = prepared.get(...boundParams);
        if (!row) return null;
        if (colName) return (row[colName] as T) ?? null;
        return row as unknown as T;
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const t0 = performance.now();
        const prepared = getStmt(sql);
        const results = prepared.all(...boundParams) as unknown as T[];
        return {
          results,
          success: true,
          meta: makeMeta(0, 0, performance.now() - t0),
        };
      },
      async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        const t0 = performance.now();
        const prepared = getStmt(sql);
        const info = prepared.run(...boundParams);
        return {
          results: [] as T[],
          success: true,
          meta: makeMeta(Number(info.changes), Number(info.lastInsertRowid), performance.now() - t0),
        };
      },
      raw: (async (options?: { columnNames?: boolean }) => {
        const prepared = getStmt(sql);
        const rows = prepared.all(...boundParams);
        const values = rows.map((r) => Object.values(r));
        if (options?.columnNames) {
          const cols = rows.length ? Object.keys(rows[0]) : [];
          return [cols, ...values];
        }
        return values;
      }) as D1PreparedStatement["raw"],
    };
    return stmt as InternalStatement;
  };

  const db: Partial<D1Database> = {
    prepare(query: string) {
      return makeStatement(query);
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      raw.exec("BEGIN;");
      try {
        const out: D1Result<T>[] = [];
        for (const s of statements) {
          out.push((s as InternalStatement)._execSync() as D1Result<T>);
        }
        raw.exec("COMMIT;");
        return out;
      } catch (err) {
        raw.exec("ROLLBACK;");
        throw err;
      }
    },
    async exec(query: string): Promise<D1ExecResult> {
      const t0 = performance.now();
      raw.exec(query);
      return { count: 1, duration: performance.now() - t0 };
    },
  };

  return {
    db: db as D1Database,
    raw,
    close() {
      raw.close();
    },
  };
}

function applyMigrations(raw: DatabaseSync, migrationsDir: string): string[] {
  raw.exec(`
    CREATE TABLE IF NOT EXISTS _flarewatch_migrations (
      name TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const applied = new Set(
    raw
      .prepare("SELECT name FROM _flarewatch_migrations")
      .all()
      .map((r) => String(r.name)),
  );

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    raw.exec("BEGIN;");
    try {
      raw.exec(sql);
      raw
        .prepare("INSERT INTO _flarewatch_migrations (name, applied_at) VALUES (?, ?)")
        .run(file, Date.now());
      raw.exec("COMMIT;");
      newlyApplied.push(file);
    } catch (err) {
      raw.exec("ROLLBACK;");
      throw new Error(`Migration '${file}' failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return newlyApplied;
}
