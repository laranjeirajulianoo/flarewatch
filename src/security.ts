/**
 * Security utilities: SSRF URL validation, timing-safe token check,
 * secure token generation, and HTML escaping.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "0.0.0.0",
]);

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p))) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  return false;
}

function isPrivateIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::1" || h === "::") return true;
  if (h.startsWith("fc") || h.startsWith("fd")) return true; // ULA fc00::/7
  if (h.startsWith("fe80:")) return true; // link-local
  if (h.startsWith("::ffff:")) {
    const mapped = h.slice("::ffff:".length);
    return isPrivateIpv4(mapped);
  }
  return false;
}

export function validateExternalUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "URL must be between 1 and 2048 characters." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateIpv4(host) ||
    isPrivateIpv6(host)
  ) {
    return { ok: false, error: "Private, loopback, or internal hostnames are blocked." };
  }
  return { ok: true, url: parsed };
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function generateToken(byteLength = 18): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const LOGO_DATA_URI_RE = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/;

export function parseMaxLogoBytes(raw?: string): number {
  const parsed = Number.parseInt(raw || "64", 10);
  const kb = Number.isFinite(parsed) ? Math.max(16, Math.min(256, parsed)) : 64;
  return kb * 1024;
}

export function validateLogoDataUri(
  raw: string,
  maxBytes: number,
): { ok: true; mime: string; dataUri: string; bytes: Uint8Array } | { ok: false; error: string } {
  const trimmed = raw.trim();
  const match = LOGO_DATA_URI_RE.exec(trimmed);
  if (!match) {
    return { ok: false, error: "Logo upload must be a valid WebP, PNG, or JPEG image (base64 data URI)." };
  }
  const subtype = match[1];
  const b64 = match[2] ?? "";
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    return { ok: false, error: "Invalid base64 image payload." };
  }
  if (bin.length === 0 || bin.length > maxBytes) {
    return { ok: false, error: `Uploaded logo exceeds maximum size (${Math.round(maxBytes / 1024)} KB).` };
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { ok: true, mime: `image/${subtype}`, dataUri: trimmed, bytes };
}

