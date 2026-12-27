import { enqueueAlert, processAlertQueue, pruneAlertDeliveriesStatement } from "./alert-queue.js";
import { decryptMonitorHeaders } from "./crypto.js";
import { parseStoredRequestHeaders, validateExternalUrl } from "./security.js";
import type { Env, MonitorRow } from "./types.js";
import { TOUDAI_USER_AGENT } from "./version.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_INSPECT_BYTES = 32 * 1024;

async function readBoundedBody(res: Response, maxBytes = MAX_BODY_INSPECT_BYTES): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    return text.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = "";
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      out += decoder.decode(chunk, { stream: true });
      total += chunk.byteLength;
      if (total >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    out += decoder.decode();
    return out;
  } finally {
    reader.releaseLock();
  }
}

export interface HttpCheckResult {
  status: "up" | "down";
  statusCode: number | null;
  latencyMs: number;
  error: string | null;
}

const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CROSS_ORIGIN_STRIP_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"]);

export function classifyNetworkError(err: unknown, timeoutMs: number): string {
  const msg = err instanceof Error ? err.message : "Network request failed";
  const cause =
    err && typeof err === "object" && "cause" in err && err.cause && typeof err.cause === "object"
      ? (err.cause as { code?: unknown; message?: unknown })
      : null;
  const code = cause && typeof cause.code === "string" ? cause.code : "";
  const causeMsg = cause && typeof cause.message === "string" ? cause.message : "";
  const combined = `${code} ${msg} ${causeMsg}`.toLowerCase();

  if (combined.includes("abort")) {
    return `Timed out after ${timeoutMs}ms`;
  }
  if (
    combined.includes("cert_has_expired") ||
    combined.includes("certificate has expired") ||
    combined.includes("certificate expired") ||
    combined.includes("expired certificate")
  ) {
    return "SSL certificate expired";
  }
  if (
    combined.includes("err_tls_cert_altname_invalid") ||
    combined.includes("hostname/ip does not match") ||
    combined.includes("altname") ||
    combined.includes("certificate hostname")
  ) {
    return "SSL certificate hostname mismatch";
  }
  if (
    combined.includes("self_signed") ||
    combined.includes("self-signed") ||
    combined.includes("unable_to_verify_leaf") ||
    combined.includes("depth_zero_self_signed") ||
    combined.includes("x509") ||
    combined.includes("tls") ||
    combined.includes("certificate") ||
    combined.includes("ssl")
  ) {
    return "SSL/TLS certificate verification failed";
  }
  return msg.slice(0, 240);
}

export async function performHttpCheck(
  monitor: MonitorRow,
  fetchImpl: typeof fetch = fetch,
  env?: Pick<Env, "ENCRYPTION_KEY" | "ENCRYPTION_KEY_PREVIOUS" | "ADMIN_TOKEN">,
): Promise<HttpCheckResult> {
  if (!monitor.url) {
    return { status: "down", statusCode: null, latencyMs: 0, error: "Monitor URL is missing" };
  }
  const validated = validateExternalUrl(monitor.url);
  if (!validated.ok) {
    return { status: "down", statusCode: null, latencyMs: 0, error: validated.error };
  }

  const controller = new AbortController();
  const timeoutMs = Math.min(Math.max(monitor.timeout_ms || 8000, 1000), 25000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  const expectedStatus = monitor.expected_status || 200;

  try {
    const rawHeaders = env
      ? await decryptMonitorHeaders(env, monitor.id, monitor.request_headers)
      : monitor.request_headers;
    const customHeaders = parseStoredRequestHeaders(rawHeaders);

    let currentUrl = validated.url;
    let method = monitor.method || "GET";
    let headers: Record<string, string> = {
      "User-Agent": TOUDAI_USER_AGENT,
      ...customHeaders,
    };

    let res: Response | null = null;
    for (let hops = 0; ; hops++) {
      res = await fetchImpl(currentUrl.toString(), {
        method,
        redirect: "manual",
        headers,
        signal: controller.signal,
      });

      if (!REDIRECT_STATUSES.has(res.status) || res.status === expectedStatus) {
        break;
      }

      const location = res.headers.get("location");
      if (!location) break;

      await res.body?.cancel().catch(() => {});

      if (hops >= MAX_REDIRECTS) {
        return {
          status: "down",
          statusCode: res.status,
          latencyMs: Date.now() - started,
          error: `Too many redirects (max ${MAX_REDIRECTS})`,
        };
      }

      let resolved: URL;
      try {
        resolved = new URL(location, currentUrl);
      } catch {
        return {
          status: "down",
          statusCode: res.status,
          latencyMs: Date.now() - started,
          error: "Redirect target URL is invalid",
        };
      }

      const nextCheck = validateExternalUrl(resolved.toString());
      if (!nextCheck.ok) {
        return {
          status: "down",
          statusCode: res.status,
          latencyMs: Date.now() - started,
          error: `Redirect blocked: ${nextCheck.error}`,
        };
      }

      if (nextCheck.url.origin !== currentUrl.origin) {
        const filtered: Record<string, string> = {};
        for (const [k, v] of Object.entries(headers)) {
          if (!CROSS_ORIGIN_STRIP_HEADERS.has(k.toLowerCase())) filtered[k] = v;
        }
        headers = filtered;
      }
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method !== "GET" && method !== "HEAD")) {
        method = "GET";
      }
      currentUrl = nextCheck.url;
    }

    const latencyMs = Date.now() - started;
    if (res.status !== expectedStatus) {
      return {
        status: "down",
        statusCode: res.status,
        latencyMs,
        error: `Expected HTTP ${expectedStatus}, got ${res.status}`,
      };
    }

    const expectedBody = monitor.expected_body?.trim();
    if (expectedBody) {
      const bodyText = await readBoundedBody(res);
      if (!bodyText.includes(expectedBody)) {
        return {
          status: "down",
          statusCode: res.status,
          latencyMs,
          error: "Response body did not contain expected keyword",
        };
      }
    }

    return {
      status: "up",
      statusCode: res.status,
      latencyMs,
      error: null,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    return {
      status: "down",
      statusCode: null,
      latencyMs,
      error: classifyNetworkError(err, timeoutMs),
    };
  } finally {
    clearTimeout(timer);
  }
}

const SSL_RETRY_BACKOFF_MS = 15 * 60 * 1000;

async function fetchCtExpiryMs(url: string, timeoutMs: number, fetchImpl: typeof fetch): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": TOUDAI_USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const certs = (await res.json()) as Array<{ not_after?: string }>;
    if (!Array.isArray(certs) || certs.length === 0) return null;

    const now = Date.now();
    let bestExpiry: number | null = null;
    for (const cert of certs.slice(0, 25)) {
      if (!cert.not_after) continue;
      const ts = Date.parse(cert.not_after.endsWith("Z") ? cert.not_after : `${cert.not_after}Z`);
      if (Number.isFinite(ts) && ts > now - 30 * DAY_MS) {
        if (bestExpiry === null || ts > bestExpiry) bestExpiry = ts;
      }
    }
    return bestExpiry;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks SSL expiry for an HTTPS hostname using public CT logs (CertSpotter primary, crt.sh fallback).
 * Non-blocking fallback: returns null if both are unavailable so uptime checks are never affected.
 */
export async function lookupSslExpiryMs(hostname: string, fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const q = encodeURIComponent(hostname);
  const certSpotter = await fetchCtExpiryMs(
    `https://api.certspotter.com/v1/issuances?domain=${q}&include_subdomains=false&expand=dns_names`,
    4000,
    fetchImpl,
  );
  if (certSpotter !== null) return certSpotter;
  return fetchCtExpiryMs(`https://crt.sh/?q=${q}&output=json`, 5000, fetchImpl);
}

export function isHeartbeatExpired(monitor: MonitorRow, nowMs: number): boolean {
  const reference = monitor.last_ping_at ?? monitor.created_at;
  const deadlineMs = (Math.max(monitor.interval_sec, 30) + Math.max(monitor.grace_sec, 0)) * 1000;
  return nowMs - reference > deadlineMs;
}

function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  if (totalMin < 1) return "less than a minute";
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  return [d ? `${d}d` : "", h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
}

function monitorTarget(monitor: MonitorRow): string {
  return monitor.url || `Heartbeat (${monitor.interval_sec}s + ${monitor.grace_sec}s grace)`;
}

export function isMonitorSilenced(monitor: Pick<MonitorRow, "silenced_until">, nowMs: number): boolean {
  return monitor.silenced_until != null && monitor.silenced_until > nowMs;
}

async function handleStatusTransition(
  env: Env,
  monitor: MonitorRow,
  newStatus: "up" | "down",
  reason: string,
  latencyMs: number | null,
  nowMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const prev = monitor.status;
  if (prev === newStatus) return;

  const silenced = isMonitorSilenced(monitor, nowMs);

  if (newStatus === "down") {
    if (silenced) return;
    // Incident + re-alert anchor are persisted before any network call, and the alert itself is
    // queued per channel, so a provider outage delays the alert instead of dropping it.
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO incidents (monitor_id, kind, started_at, reason) VALUES (?, 'downtime', ?, ?)",
      ).bind(monitor.id, nowMs, reason),
      env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, monitor.id),
    ]);

    await enqueueAlert(
      env,
      {
        monitorName: monitor.name,
        monitorType: monitor.type,
        target: monitorTarget(monitor),
        event: "down",
        reason,
        latencyMs,
        timestampMs: nowMs,
      },
      monitor.id,
      nowMs,
      fetchImpl,
    );
  } else if (newStatus === "up" && prev === "down") {
    const open = await env.DB.prepare(
      "SELECT MIN(started_at) AS started_at FROM incidents WHERE monitor_id = ? AND kind = 'downtime' AND resolved_at IS NULL",
    )
      .bind(monitor.id)
      .first<{ started_at: number | null }>();

    await env.DB.batch([
      env.DB.prepare(
        "UPDATE incidents SET resolved_at = ? WHERE monitor_id = ? AND kind = 'downtime' AND resolved_at IS NULL",
      ).bind(nowMs, monitor.id),
      env.DB.prepare("UPDATE monitors SET last_down_alert_at = NULL WHERE id = ?").bind(monitor.id),
    ]);

    if (silenced) return;

    const downFor = open?.started_at != null ? ` after ${formatDuration(nowMs - open.started_at)} of downtime` : "";
    await enqueueAlert(
      env,
      {
        monitorName: monitor.name,
        monitorType: monitor.type,
        target: monitor.url || "Heartbeat",
        event: "recovered",
        reason: `Service recovered${downFor} and is responding normally.`,
        latencyMs,
        timestampMs: nowMs,
      },
      monitor.id,
      nowMs,
      fetchImpl,
    );
  }
}

/**
 * Clears expired maintenance windows and alerts if a monitor went down during the window
 * and is still down once the window ends.
 */
async function flushExpiredSilences(env: Env, nowMs: number, fetchImpl: typeof fetch = fetch): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM monitors WHERE silenced_until IS NOT NULL AND silenced_until <= ?`,
  )
    .bind(nowMs)
    .all<MonitorRow>();

  if (results.length === 0) return;

  await env.DB.prepare("UPDATE monitors SET silenced_until = NULL WHERE silenced_until IS NOT NULL AND silenced_until <= ?")
    .bind(nowMs)
    .run();

  for (const m of results) {
    if (m.is_paused === 0 && m.status === "down" && m.last_down_alert_at == null) {
      const reason = m.last_error || "Still down after maintenance window ended.";
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO incidents (monitor_id, kind, started_at, reason) VALUES (?, 'downtime', ?, ?)",
        ).bind(m.id, nowMs, reason),
        env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, m.id),
      ]);
      await enqueueAlert(
        env,
        {
          monitorName: m.name,
          monitorType: m.type,
          target: monitorTarget(m),
          event: "down",
          reason,
          latencyMs: m.last_latency_ms,
          timestampMs: nowMs,
        },
        m.id,
        nowMs,
        fetchImpl,
      );
    }
  }
}

/** Minutes between STILL DOWN reminders while a monitor stays down (0 disables). */
export function parseAlertRepeatMinutes(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 60;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.max(n, 5), 7 * 24 * 60);
}

/**
 * Queues a STILL DOWN reminder for every unpaused, unsilenced monitor that has been down for
 * longer than ALERT_REPEAT_MINUTES since its last DOWN alert. Bounded per cycle.
 */
async function queueStillDownReminders(
  env: Env,
  nowMs: number,
  fetchImpl: typeof fetch = fetch,
  limit = 5,
): Promise<number> {
  const repeatMin = parseAlertRepeatMinutes(env.ALERT_REPEAT_MINUTES);
  if (repeatMin === 0) return 0;
  const cutoff = nowMs - repeatMin * 60 * 1000;

  const { results } = await env.DB.prepare(
    `SELECT m.*, (SELECT MIN(i.started_at) FROM incidents i
                  WHERE i.monitor_id = m.id AND i.kind = 'downtime' AND i.resolved_at IS NULL) AS down_since
     FROM monitors m
     WHERE m.status = 'down' AND m.is_paused = 0
       AND (m.silenced_until IS NULL OR m.silenced_until <= ?)
       AND m.last_down_alert_at IS NOT NULL AND m.last_down_alert_at <= ?
     ORDER BY m.last_down_alert_at ASC
     LIMIT ?`,
  )
    .bind(nowMs, cutoff, limit)
    .all<MonitorRow & { down_since: number | null }>();

  for (const m of results) {
    // Advance the anchor first so a crash cannot turn one reminder into a reminder storm.
    await env.DB.prepare("UPDATE monitors SET last_down_alert_at = ? WHERE id = ?").bind(nowMs, m.id).run();
    const since = m.down_since ?? m.last_down_alert_at ?? nowMs;
    await enqueueAlert(
      env,
      {
        monitorName: m.name,
        monitorType: m.type,
        target: monitorTarget(m),
        event: "still_down",
        reason: `Still down for ${formatDuration(nowMs - since)}. Last error: ${m.last_error || "unknown"}`,
        latencyMs: m.last_latency_ms,
        timestampMs: nowMs,
      },
      m.id,
      nowMs,
      fetchImpl,
    );
  }
  return results.length;
}

export interface SingleCheckOutcome {
  status: "pending" | "up" | "down";
  rawStatus: "up" | "down";
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
  checkedAt: number;
  sslChecked: boolean;
}

/** Seconds between routine UP rows in check_logs (0 = log every check; positive clamped to 60..3600). */
export function parseCompactLogIntervalSec(raw: string | undefined): number {
  const trimmed = raw?.trim();
  if (!trimmed) return 0;
  const n = Math.round(Number(trimmed));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.max(n, 60), 3600);
}

/**
 * Asks a federated peer instance whether `monitor.url` is reachable from its vantage point.
 * Returns `"up"` only when the peer responds 200 with `{ status: "up" }`.
 * Fails open (`"confirm"`) on errors/timeouts so a dead peer never hides a real outage.
 */
async function verifyDownWithPeer(
  env: Pick<Env, "PEER_VERIFY_URL" | "PEER_VERIFY_TOKEN">,
  monitor: MonitorRow,
  fetchImpl: typeof fetch,
): Promise<"up" | "confirm"> {
  const verifyUrl = env.PEER_VERIFY_URL?.trim();
  const verifyToken = env.PEER_VERIFY_TOKEN?.trim();
  if (!verifyUrl || !verifyToken || !monitor.url) return "confirm";

  const check = validateExternalUrl(verifyUrl);
  if (!check.ok) return "confirm";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(check.url.toString(), {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${verifyToken}`,
        "User-Agent": TOUDAI_USER_AGENT,
      },
      body: JSON.stringify({
        url: monitor.url,
        method: monitor.method?.toUpperCase() === "HEAD" ? "HEAD" : "GET",
        expected_status: monitor.expected_status || 200,
        expected_body: monitor.expected_body ?? null,
        timeout_ms: Math.min(monitor.timeout_ms || 5000, 10000),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return "confirm";
    const data = (await res.json()) as { status?: string };
    return data.status === "up" ? "up" : "confirm";
  } catch {
    return "confirm";
  } finally {
    clearTimeout(timer);
  }
}

async function pingPeerWatchdog(env: Pick<Env, "PEER_HEARTBEAT_URL">, fetchImpl: typeof fetch): Promise<void> {
  const url = env.PEER_HEARTBEAT_URL?.trim();
  if (!url) return;
  const check = validateExternalUrl(url);
  if (!check.ok) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetchImpl(check.url.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": TOUDAI_USER_AGENT },
      signal: controller.signal,
    });
  } catch {
    // Best-effort watchdog ping; never fail the cron cycle
  } finally {
    clearTimeout(timer);
  }
}

async function evaluateHttpMonitor(
  env: Env,
  monitor: MonitorRow,
  nowMs: number,
  fetchImpl: typeof fetch,
  allowSslCheck: boolean,
  sslWarnDays: number,
): Promise<SingleCheckOutcome> {
  const res = await performHttpCheck(monitor, fetchImpl, env);

  let sslExpiresAt = monitor.ssl_expires_at;
  let sslLastCheckedAt = monitor.ssl_last_checked_at;
  let sslAlerted = monitor.ssl_alerted;
  let sslChecked = false;

  // Rate-limit SSL checks: 24h when known, 15m retry when previously unavailable
  const sslCooldownMs = sslExpiresAt ? DAY_MS : SSL_RETRY_BACKOFF_MS;
  if (
    allowSslCheck &&
    monitor.check_ssl === 1 &&
    monitor.url?.startsWith("https://") &&
    (!sslLastCheckedAt || nowMs - sslLastCheckedAt > sslCooldownMs)
  ) {
    sslChecked = true;
    try {
      const parsedUrl = new URL(monitor.url);
      const port = parsedUrl.port ? Number(parsedUrl.port) : 443;
      const exp = env.sslLookup
        ? await env.sslLookup(parsedUrl.hostname, port)
        : await lookupSslExpiryMs(parsedUrl.hostname, fetchImpl);
      sslLastCheckedAt = nowMs;
      if (exp !== null) {
        sslExpiresAt = exp;
        const daysLeft = Math.floor((exp - nowMs) / DAY_MS);
        if (daysLeft <= sslWarnDays && sslAlerted === 0 && !isMonitorSilenced(monitor, nowMs)) {
          sslAlerted = 1;
          await enqueueAlert(
            env,
            {
              monitorName: monitor.name,
              monitorType: "http",
              target: monitor.url,
              event: "ssl_expiring",
              reason: `SSL certificate expires in ${daysLeft} day(s) (${new Date(exp).toISOString().slice(0, 10)}).`,
              timestampMs: nowMs,
            },
            monitor.id,
            nowMs,
            fetchImpl,
          );
        } else if (daysLeft > sslWarnDays) {
          sslAlerted = 0;
        }
      }
    } catch {
      // ignore invalid URL
    }
  }

  const threshold = Math.min(Math.max(Number(monitor.failure_threshold ?? 2), 1), 10);
  const nextConsecutiveFailures = res.status === "down" ? (monitor.consecutive_failures ?? 0) + 1 : 0;
  let effectiveStatus: "pending" | "up" | "down" =
    res.status === "up"
      ? "up"
      : nextConsecutiveFailures >= threshold
        ? "down"
        : monitor.status;
  let loggedError = res.error;

  if (
    effectiveStatus === "down" &&
    monitor.status !== "down" &&
    env.PEER_VERIFY_URL?.trim() &&
    env.PEER_VERIFY_TOKEN?.trim()
  ) {
    const peerResult = await verifyDownWithPeer(env, monitor, fetchImpl);
    if (peerResult === "up") {
      effectiveStatus = monitor.status;
      loggedError = `Regional failure (peer reports UP): ${res.error || "Check failed"}`;
    }
  }

  const compactSec = parseCompactLogIntervalSec(env.COMPACT_LOG_INTERVAL_SEC);
  const compactMs = compactSec * 1000;
  const shouldWriteLog =
    compactSec === 0 ||
    res.status === "down" ||
    effectiveStatus !== monitor.status ||
    monitor.last_checked_at == null ||
    Math.floor(nowMs / compactMs) !== Math.floor(monitor.last_checked_at / compactMs);

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE monitors
       SET status = ?, consecutive_failures = ?, last_checked_at = ?, last_latency_ms = ?, last_error = ?,
           ssl_expires_at = ?, ssl_last_checked_at = ?, ssl_alerted = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(
      effectiveStatus,
      nextConsecutiveFailures,
      nowMs,
      res.latencyMs,
      loggedError,
      sslExpiresAt,
      sslLastCheckedAt,
      sslAlerted,
      nowMs,
      monitor.id,
    ),
  ];
  if (shouldWriteLog) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, error, checked_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(monitor.id, res.status, res.statusCode, res.latencyMs, loggedError, nowMs),
    );
  }
  await env.DB.batch(stmts);

  if (effectiveStatus === "up" || effectiveStatus === "down") {
    await handleStatusTransition(
      env,
      monitor,
      effectiveStatus,
      loggedError || "Check failed",
      res.latencyMs,
      nowMs,
      fetchImpl,
    );
  }

  return {
    status: effectiveStatus,
    rawStatus: res.status,
    statusCode: res.statusCode,
    latencyMs: res.latencyMs,
    error: loggedError,
    checkedAt: nowMs,
    sslChecked,
  };
}

export async function checkSingleMonitor(
  env: Env,
  monitor: MonitorRow,
  nowMs = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<SingleCheckOutcome> {
  const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);
  if (monitor.type === "http") {
    return evaluateHttpMonitor(env, monitor, nowMs, fetchImpl, true, sslWarnDays);
  }

  if (isHeartbeatExpired(monitor, nowMs)) {
    const reason = `Missed expected heartbeat (interval ${monitor.interval_sec}s + ${monitor.grace_sec}s grace).`;
    if (monitor.status !== "down") {
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE monitors SET status = 'down', last_checked_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        ).bind(nowMs, reason, nowMs, monitor.id),
        env.DB.prepare(
          `INSERT INTO check_logs (monitor_id, status, error, checked_at) VALUES (?, 'down', ?, ?)`,
        ).bind(monitor.id, reason, nowMs),
      ]);
      await handleStatusTransition(env, monitor, "down", reason, null, nowMs, fetchImpl);
    }
    return {
      status: "down",
      rawStatus: "down",
      statusCode: null,
      latencyMs: null,
      error: reason,
      checkedAt: nowMs,
      sslChecked: false,
    };
  }

  return {
    status: monitor.status,
    rawStatus: monitor.status === "down" ? "down" : "up",
    statusCode: null,
    latencyMs: null,
    error: monitor.last_error,
    checkedAt: nowMs,
    sslChecked: false,
  };
}

/** Minimum check interval in seconds: 60s on Cloudflare Workers (1-minute cron), lower in Node when CRON_INTERVAL_MS < 60s. */
export function getMinIntervalSec(env: Pick<Env, "MIN_INTERVAL_SEC">): number {
  const raw = env.MIN_INTERVAL_SEC?.trim();
  if (!raw) return 60;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 60;
  return Math.min(Math.max(n, 10), 60);
}

export async function runCronCycle(env: Env, nowMs = Date.now(), fetchImpl: typeof fetch = fetch): Promise<{
  httpChecked: number;
  heartbeatsChecked: number;
  sslChecked: number;
  remindersQueued: number;
  alertsRetried: number;
  alertsDeliveredOnRetry: number;
}> {
  const maxChecks = Math.min(Math.max(Number(env.MAX_CHECKS_PER_CRON || "25"), 1), 40);
  const sslWarnDays = Math.max(Number(env.SSL_WARN_DAYS || "14"), 1);
  const retentionDays = Math.max(Number(env.HISTORY_RETENTION_DAYS || "30"), 7);
  const minInterval = getMinIntervalSec(env);

  // 1. Evaluate active HTTP monitors (ordered by oldest checked first to stay within Free Tier subrequest cap)
  const httpRows = await env.DB.prepare(
    `SELECT * FROM monitors
     WHERE type = 'http' AND is_paused = 0
     ORDER BY COALESCE(last_checked_at, 0) ASC
     LIMIT ?`,
  )
    .bind(maxChecks)
    .all<MonitorRow>();

  const dueMonitors = httpRows.results.filter((m) => {
    const dueMs = Math.max(m.interval_sec, minInterval) * 1000;
    return !m.last_checked_at || nowMs - m.last_checked_at >= dueMs - 5000;
  });

  let httpChecked = 0;
  let sslChecked = 0;
  const CONCURRENCY = 6;

  for (let i = 0; i < dueMonitors.length; i += CONCURRENCY) {
    const batch = dueMonitors.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (monitor) => {
        const allowSsl = sslChecked < 3;
        const outcome = await evaluateHttpMonitor(env, monitor, nowMs, fetchImpl, allowSsl, sslWarnDays);
        httpChecked++;
        if (outcome.sslChecked) sslChecked++;
      }),
    );
  }

  // 2. Evaluate active Heartbeat (Dead-Man's Switch) monitors (zero outbound HTTP!)
  const hbRows = await env.DB.prepare(
    `SELECT * FROM monitors WHERE type = 'heartbeat' AND is_paused = 0`,
  ).all<MonitorRow>();

  let heartbeatsChecked = 0;
  for (const hb of hbRows.results) {
    heartbeatsChecked++;
    if (isHeartbeatExpired(hb, nowMs) && hb.status !== "down") {
      const reason = `Missed expected heartbeat (interval ${hb.interval_sec}s + ${hb.grace_sec}s grace).`;
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE monitors SET status = 'down', last_checked_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        ).bind(nowMs, reason, nowMs, hb.id),
        env.DB.prepare(
          `INSERT INTO check_logs (monitor_id, status, error, checked_at) VALUES (?, 'down', ?, ?)`,
        ).bind(hb.id, reason, nowMs),
      ]);
      await handleStatusTransition(env, hb, "down", reason, null, nowMs, fetchImpl);
    }
  }

  // 3. Expire finished maintenance windows, queue STILL DOWN reminders, then retry due deliveries
  await flushExpiredSilences(env, nowMs, fetchImpl);
  const remindersQueued = await queueStillDownReminders(env, nowMs, fetchImpl);
  const queue = await processAlertQueue(env, nowMs, fetchImpl);

  // 4. Prune old check_logs, resolved incidents and finished deliveries (keeps D1 well within Free Tier)
  const cutoff = nowMs - retentionDays * DAY_MS;
  const incidentRetentionDays = Math.max(Number(env.INCIDENT_RETENTION_DAYS || "90"), 7);
  const incidentCutoff = nowMs - incidentRetentionDays * DAY_MS;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM check_logs WHERE checked_at < ?").bind(cutoff),
    env.DB.prepare("DELETE FROM incidents WHERE resolved_at IS NOT NULL AND resolved_at < ?").bind(incidentCutoff),
    pruneAlertDeliveriesStatement(env, nowMs - 14 * DAY_MS),
  ]);

  // 5. Optional watchdog ping to a federated peer instance (zero-cost dead-man's switch for Toudai itself)
  await pingPeerWatchdog(env, fetchImpl);

  return {
    httpChecked,
    heartbeatsChecked,
    sslChecked,
    remindersQueued,
    alertsRetried: queue.attempted,
    alertsDeliveredOnRetry: queue.sent,
  };
}

export async function recordHeartbeatPing(env: Env, token: string, nowMs = Date.now()): Promise<MonitorRow | null> {
  const monitor = await env.DB.prepare(
    "SELECT * FROM monitors WHERE type = 'heartbeat' AND ping_token = ?",
  )
    .bind(token)
    .first<MonitorRow>();

  if (!monitor) return null;

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE monitors
       SET status = 'up', last_ping_at = ?, last_checked_at = ?, last_error = NULL, updated_at = ?
       WHERE id = ?`,
    ).bind(nowMs, nowMs, nowMs, monitor.id),
    env.DB.prepare(
      `INSERT INTO check_logs (monitor_id, status, checked_at) VALUES (?, 'up', ?)`,
    ).bind(monitor.id, nowMs),
  ]);

  await handleStatusTransition(env, monitor, "up", "Heartbeat received", null, nowMs);
  return { ...monitor, status: "up", last_ping_at: nowMs, last_checked_at: nowMs, last_error: null };
}
