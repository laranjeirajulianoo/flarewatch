import type { Env } from "./types.js";

export interface AuditEntry {
  id: number;
  ts: number;
  action: string;
  target_type: string;
  target_id: string | null;
  detail: string | null;
}

/**
 * Records an admin mutation. Detail must stay secret-free: pass names, ids and
 * flags only — never tokens, webhook URLs or request headers. Audit failures
 * never break the mutation itself (e.g. a database that has not run the
 * migration yet), they are swallowed after a structured log line.
 */
export async function recordAudit(
  env: Env,
  action: string,
  targetType: string,
  targetId: string | null,
  detail?: string,
): Promise<void> {
  try {
    await env.DB.prepare(
      "INSERT INTO audit_log (ts, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(Date.now(), action, targetType, targetId, detail ? detail.slice(0, 300) : null)
      .run();
  } catch {
    console.log(JSON.stringify({ event: "audit_log_write_failed", action, target_type: targetType }));
  }
}
