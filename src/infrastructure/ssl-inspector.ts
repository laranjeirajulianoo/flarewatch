import { DAY_MS } from "../domain/monitor-policy.js";
import { TOUDAI_USER_AGENT } from "../version.js";

export const SSL_RETRY_BACKOFF_MS = 15 * 60 * 1000;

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
