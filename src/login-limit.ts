/** Brute-force protection for the admin login: N failures per window per client key. */

export const MAX_FAILURES = 5;
export const WINDOW_SEC = 15 * 60;

export interface LimitState {
  blocked: boolean;
  retryAfterSec: number;
}

export async function checkLoginLimit(db: D1Database, key: string, nowSec = Math.floor(Date.now() / 1000)): Promise<LimitState> {
  const row = await db
    .prepare("SELECT failures, window_start FROM login_attempts WHERE key = ?")
    .bind(key)
    .first<{ failures: number; window_start: number }>();
  if (!row || nowSec - row.window_start >= WINDOW_SEC) return { blocked: false, retryAfterSec: 0 };
  if (row.failures >= MAX_FAILURES) return { blocked: true, retryAfterSec: WINDOW_SEC - (nowSec - row.window_start) };
  return { blocked: false, retryAfterSec: 0 };
}

export async function recordLoginFailure(db: D1Database, key: string, nowSec = Math.floor(Date.now() / 1000)): Promise<void> {
  await db
    .prepare(
      `INSERT INTO login_attempts (key, failures, window_start) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         failures = CASE WHEN ? - window_start >= ? THEN 1 ELSE failures + 1 END,
         window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END`,
    )
    .bind(key, nowSec, nowSec, WINDOW_SEC, nowSec, WINDOW_SEC, nowSec)
    .run();
}

export async function clearLoginFailures(db: D1Database, key: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run();
}
