import { decryptMonitorHeaders } from "../crypto.js";
import { classifyNetworkError } from "../domain/tls-errors.js";
import { parseStoredRequestHeaders, validateExternalUrl } from "../security.js";
import type { Env, MonitorRow } from "../types.js";
import { TOUDAI_USER_AGENT } from "../version.js";

const MAX_BODY_INSPECT_BYTES = 32 * 1024;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CF_CHALLENGE_STATUSES = new Set([403, 503]);
const CROSS_ORIGIN_STRIP_HEADERS = new Set(["authorization", "cookie", "proxy-authorization"]);

export interface HttpCheckResult {
  status: "up" | "down";
  statusCode: number | null;
  latencyMs: number;
  error: string | null;
  cfProxied?: boolean | null;
}

function isCloudflareProxied(res: Response): boolean {
  if (res.headers.get("cf-ray")) return true;
  return res.headers.get("server")?.toLowerCase() === "cloudflare";
}

async function cancelBody(res: Response | null): Promise<void> {
  if (!res?.body) return;
  try {
    await res.body.cancel();
  } catch {
    // Ignore already-closed or errored streams during cleanup.
  }
}

function isCloudflareChallenge(res: Response): boolean {
  if (!CF_CHALLENGE_STATUSES.has(res.status)) return false;
  const mitigated = res.headers.get("cf-mitigated");
  if (!mitigated) return false;
  return mitigated
    .toLowerCase()
    .split(",")
    .some((part) => part.trim() === "challenge");
}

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
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }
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

    const hasCacheControl = Object.keys(customHeaders).some((k) => k.toLowerCase() === "cache-control");
    let currentUrl = validated.url;
    let method = monitor.method || "GET";
    let headers: Record<string, string> = {
      "User-Agent": TOUDAI_USER_AGENT,
      ...(hasCacheControl ? {} : { "Cache-Control": "no-cache" }),
      ...customHeaders,
    };

    let res: Response | null = null;
    for (let hops = 0; ; hops++) {
      res = await fetchImpl(currentUrl.toString(), {
        method,
        redirect: "manual",
        cache: "no-store",
        headers,
        signal: controller.signal,
      });

      if (!REDIRECT_STATUSES.has(res.status) || res.status === expectedStatus) {
        break;
      }

      const location = res.headers.get("location");
      if (!location) break;

      await cancelBody(res);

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
    const cfProxied = isCloudflareProxied(res);
    if (res.status !== expectedStatus) {
      await cancelBody(res);
      const error = isCloudflareChallenge(res)
        ? `Cloudflare challenge (HTTP ${res.status}, cf-mitigated: challenge) — check Bot Fight Mode / WAF rules`
        : `Expected HTTP ${expectedStatus}, got ${res.status}`;
      return {
        status: "down",
        statusCode: res.status,
        latencyMs,
        error,
        cfProxied,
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
          cfProxied,
        };
      }
    } else {
      await cancelBody(res);
    }

    return {
      status: "up",
      statusCode: res.status,
      latencyMs,
      error: null,
      cfProxied,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    return {
      status: "down",
      statusCode: null,
      latencyMs,
      error: classifyNetworkError(err, timeoutMs),
      cfProxied: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
