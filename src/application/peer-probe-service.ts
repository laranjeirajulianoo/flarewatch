import { performHttpCheck } from "../infrastructure/http-prober.js";
import { timingSafeEqualStr, validateExpectedBody, validateExternalUrl } from "../security.js";
import type { Env, MonitorRow } from "../types.js";

const PEER_PROBE_WINDOW_MS = 60_000;
const PEER_PROBE_MAX_REQUESTS = 60;
const peerProbeHits = new Map<string, number[]>();

function checkPeerProbeRateLimit(
  key: string,
  now: number,
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const cutoff = now - PEER_PROBE_WINDOW_MS;
  const list = (peerProbeHits.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length >= PEER_PROBE_MAX_REQUESTS) {
    peerProbeHits.set(key, list);
    const oldest = list[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + PEER_PROBE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  list.push(now);
  peerProbeHits.set(key, list);
  if (peerProbeHits.size > 256) {
    for (const [k, v] of peerProbeHits) {
      if (v.every((ts) => ts <= cutoff)) peerProbeHits.delete(k);
    }
  }
  return { allowed: true };
}

function isHostInAllowlist(hostname: string, allowlistEnv: string | undefined): boolean {
  if (!allowlistEnv?.trim()) return false;
  const target = hostname.toLowerCase();
  const entries = allowlistEnv
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const entry of entries) {
    if (entry.startsWith("*.")) {
      const suffix = entry.slice(1);
      if (target.endsWith(suffix) && target.length > suffix.length) return true;
    } else if (target === entry) {
      return true;
    }
  }
  return false;
}

async function isPeerTargetAllowed(env: Env, targetUrl: URL): Promise<boolean> {
  if (isHostInAllowlist(targetUrl.hostname, env.PEER_ALLOWLIST_HOSTS)) return true;
  const normalized = targetUrl.toString();
  const withoutTrailingSlash = normalized.endsWith("/") ? normalized.slice(0, -1) : `${normalized}/`;
  const row = await env.DB.prepare(
    "SELECT id FROM monitors WHERE type = 'http' AND (url = ? OR url = ?) LIMIT 1",
  )
    .bind(normalized, withoutTrailingSlash)
    .first<{ id: string }>();
  return Boolean(row);
}

export type PeerProbeOutcome =
  | {
      ok: true;
      status: 200;
      payload: { ok: true; status: "up" | "down"; statusCode: number | null; latencyMs: number; error: string | null };
    }
  | { ok: false; status: 400 | 401 | 403 | 404 | 429; error: string; retryAfterSec?: number };

export async function executePeerProbe(
  env: Env,
  opts: { authHeader: string; clientIp: string; body: Record<string, unknown> | null },
): Promise<PeerProbeOutcome> {
  const expectedToken = env.PEER_VERIFY_TOKEN?.trim();
  if (!expectedToken) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const match = /^Bearer\s+(.+)$/i.exec(opts.authHeader.trim());
  if (!match || !timingSafeEqualStr(match[1].trim(), expectedToken)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const now = Date.now();
  const rateKey = `${expectedToken.slice(0, 8)}:${opts.clientIp}`;
  const rate = checkPeerProbeRateLimit(rateKey, now);
  if (!rate.allowed) {
    return { ok: false, status: 429, error: "Too many peer probe requests", retryAfterSec: rate.retryAfterSec };
  }

  if (!opts.body) return { ok: false, status: 400, error: "Invalid JSON body" };

  const urlCheck = validateExternalUrl(String(opts.body.url ?? ""));
  if (!urlCheck.ok) return { ok: false, status: 400, error: urlCheck.error };

  const rawMethod = String(opts.body.method ?? "GET").trim().toUpperCase();
  if (rawMethod !== "GET" && rawMethod !== "HEAD") {
    return { ok: false, status: 400, error: "Peer probe only supports GET and HEAD methods" };
  }

  const allowedTarget = await isPeerTargetAllowed(env, urlCheck.url);
  if (!allowedTarget) {
    return { ok: false, status: 403, error: "Target URL is not in this peer's allowlist" };
  }

  const bodyCheck = validateExpectedBody(opts.body.expected_body);
  if (!bodyCheck.ok) return { ok: false, status: 400, error: bodyCheck.error };

  const expectedStatus = Math.min(Math.max(Number(opts.body.expected_status ?? 200), 100), 599);
  const timeoutMs = Math.min(Math.max(Number(opts.body.timeout_ms ?? 5000), 1000), 10000);

  const synthetic: MonitorRow = {
    id: "peer-probe",
    name: "Peer Probe",
    type: "http",
    url: urlCheck.url.toString(),
    method: rawMethod,
    expected_status: expectedStatus,
    expected_body: bodyCheck.value,
    request_headers: null,
    timeout_ms: timeoutMs,
    interval_sec: 60,
    grace_sec: 0,
    ping_token: null,
    check_ssl: 0,
    ssl_expires_at: null,
    ssl_last_checked_at: null,
    ssl_alerted: 0,
    is_public: 0,
    is_paused: 0,
    status: "pending",
    last_checked_at: null,
    last_ping_at: null,
    last_latency_ms: null,
    last_error: null,
    created_at: now,
    updated_at: now,
  };

  const res = await performHttpCheck(synthetic);
  return {
    ok: true,
    status: 200,
    payload: {
      ok: true,
      status: res.status,
      statusCode: res.statusCode,
      latencyMs: res.latencyMs,
      error: res.error,
    },
  };
}
