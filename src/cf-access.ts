/**
 * Optional Cloudflare Access (Zero Trust) JWT verifier using WebCrypto RS256.
 * Active only when both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are configured.
 * Zero external dependencies — works identically in Cloudflare Workers and Node 22.
 */

interface JwksEntry {
  keys: JsonWebKey[];
  expiresAt: number;
}

const JWKS_TTL_MS = 60 * 60 * 1000;
const jwksCache = new Map<string, JwksEntry>();

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function decodeJsonPart<T>(part: string): T | null {
  const bytes = base64UrlToBytes(part);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

function normalizeTeamOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

async function loadJwks(origin: string, nowMs: number, fetchFn: typeof fetch): Promise<JsonWebKey[]> {
  const cached = jwksCache.get(origin);
  if (cached && cached.expiresAt > nowMs) return cached.keys;
  const res = await fetchFn(`${origin}/cdn-cgi/access/certs`, { headers: { accept: "application/json" } });
  if (!res.ok) return [];
  const data = (await res.json()) as { keys?: JsonWebKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length > 0) jwksCache.set(origin, { keys, expiresAt: nowMs + JWKS_TTL_MS });
  return keys;
}

export interface CfAccessVerifyOptions {
  nowSec?: number;
  jwksKeys?: JsonWebKey[];
  fetchFn?: typeof fetch;
}

export async function verifyCloudflareAccessJwt(
  jwt: string | undefined,
  teamDomain: string | undefined,
  expectedAud: string | undefined,
  options: CfAccessVerifyOptions = {},
): Promise<boolean> {
  if (!jwt || !teamDomain || !expectedAud) return false;
  const origin = normalizeTeamOrigin(teamDomain);
  const aud = expectedAud.trim();
  if (!origin || !aud) return false;

  const parts = jwt.trim().split(".");
  if (parts.length !== 3) return false;
  const [headerB64 = "", payloadB64 = "", sigB64 = ""] = parts;

  const header = decodeJsonPart<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeJsonPart<{ iss?: string; aud?: string | string[]; exp?: number; nbf?: number }>(payloadB64);
  const sigBytes = base64UrlToBytes(sigB64);
  if (!header || !payload || !sigBytes) return false;
  if (header.alg !== "RS256") return false;
  if (payload.iss !== origin) return false;

  const audList = Array.isArray(payload.aud) ? payload.aud : typeof payload.aud === "string" ? [payload.aud] : [];
  if (!audList.includes(aud)) return false;

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) return false;
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 60) return false;

  let keys: JsonWebKey[];
  try {
    keys = options.jwksKeys ?? (await loadJwks(origin, nowSec * 1000, options.fetchFn ?? fetch));
  } catch {
    return false;
  }

  const candidates = header.kid ? keys.filter((k) => (k as { kid?: string }).kid === header.kid) : keys;
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);

  for (const jwk of candidates) {
    try {
      const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      if (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, sigBytes, data)) return true;
    } catch {
      // Try next candidate key
    }
  }
  return false;
}
