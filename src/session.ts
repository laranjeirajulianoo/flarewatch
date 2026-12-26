/**
 * Stateless signed admin sessions (HMAC-SHA256 over an expiry timestamp).
 * The raw ADMIN_TOKEN never lives in the cookie. Rotating ADMIN_TOKEN revokes every session.
 * Uses WebCrypto, available in both Cloudflare Workers and Node 22.
 */
import { timingSafeEqualStr } from "./security.js";

export const SESSION_TTL_SEC = 60 * 60 * 12;
const VERSION = "v1";

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSession(secret: string, nowMs = Date.now(), ttlSec = SESSION_TTL_SEC): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  const payload = `${VERSION}.${exp}`;
  return `${payload}.${await hmacHex(secret, payload)}`;
}

export async function verifySession(secret: string, value: string | undefined, nowMs = Date.now()): Promise<boolean> {
  if (!secret || !value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) return false;
  const [, expRaw = "", sig = ""] = parts;
  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp * 1000 < nowMs) return false;
  const expected = await hmacHex(secret, `${VERSION}.${exp}`);
  return timingSafeEqualStr(sig, expected);
}
