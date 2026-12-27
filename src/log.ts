/**
 * Structured single-line JSON logging.
 *
 * Plain console.log works identically on Cloudflare Workers (wrangler tail /
 * Workers Logs) and Node/Docker (stdout), so no logging dependency is needed.
 * Keep volume low: cycle boundaries, status transitions and alert dispatch
 * outcomes only — never one line per successful check. Never log secrets,
 * tokens or webhook URLs.
 */
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ event, ts: new Date().toISOString(), ...fields }));
}
