/**
 * Application-layer AEAD encryption for stored secrets (e.g. monitor request headers).
 * Uses Web Crypto HKDF-SHA256 -> AES-256-GCM with per-record 96-bit random IVs,
 * monitor-bound AAD (prevents ciphertext swapping across rows), and key rotation.
 */
import type { Env } from "./types.js";

const ENC_PREFIX = "enc:v1:";
const HKDF_SALT = new TextEncoder().encode("flarewatch:hkdf:salt:v1");
const HKDF_INFO = new TextEncoder().encode("flarewatch:request-headers:aes256gcm:v1");

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] as number);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function deriveAesKey(secret: string, usages: ("encrypt" | "decrypt")[]): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: HKDF_SALT, info: HKDF_INFO },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    usages,
  );
}

function buildAad(monitorId: string): Uint8Array {
  return new TextEncoder().encode(`flarewatch:monitor:${monitorId}:headers:v1`);
}

function getPrimarySecret(env: Pick<Env, "ENCRYPTION_KEY" | "ADMIN_TOKEN">): string | null {
  const key = env.ENCRYPTION_KEY?.trim() || env.ADMIN_TOKEN?.trim() || "";
  return key.length > 0 ? key : null;
}

function getDecryptionSecrets(env: Pick<Env, "ENCRYPTION_KEY" | "ENCRYPTION_KEY_PREVIOUS" | "ADMIN_TOKEN">): string[] {
  const candidates = [env.ENCRYPTION_KEY?.trim(), env.ENCRYPTION_KEY_PREVIOUS?.trim(), env.ADMIN_TOKEN?.trim()].filter(
    (v): v is string => Boolean(v && v.length > 0),
  );
  return Array.from(new Set(candidates));
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return Boolean(value?.startsWith(ENC_PREFIX));
}

/**
 * Encrypts a validated JSON string of request headers bound to `monitorId` via AAD.
 * Returns plaintext unchanged only if neither ENCRYPTION_KEY nor ADMIN_TOKEN is configured.
 */
export async function encryptMonitorHeaders(
  env: Pick<Env, "ENCRYPTION_KEY" | "ADMIN_TOKEN">,
  monitorId: string,
  headersJson: string | null,
): Promise<string | null> {
  if (!headersJson) return null;
  const secret = getPrimarySecret(env);
  if (!secret) return headersJson;

  const key = await deriveAesKey(secret, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = buildAad(monitorId);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad as BufferSource },
    key,
    new TextEncoder().encode(headersJson) as BufferSource,
  );
  return `${ENC_PREFIX}${toBase64Url(iv)}:${toBase64Url(new Uint8Array(ct))}`;
}

/**
 * Decrypts stored monitor request headers. Supports key rotation via ENCRYPTION_KEY_PREVIOUS
 * and remains backward-compatible with legacy plaintext JSON rows.
 */
export async function decryptMonitorHeaders(
  env: Pick<Env, "ENCRYPTION_KEY" | "ENCRYPTION_KEY_PREVIOUS" | "ADMIN_TOKEN">,
  monitorId: string,
  stored: string | null | undefined,
): Promise<string | null> {
  if (!stored) return null;
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  const rest = stored.slice(ENC_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0) return null;
  const iv = fromBase64Url(rest.slice(0, sep));
  const ct = fromBase64Url(rest.slice(sep + 1));
  if (iv?.byteLength !== 12 || !ct || ct.byteLength < 16) return null;

  const aad = buildAad(monitorId);
  const secrets = getDecryptionSecrets(env);
  for (const secret of secrets) {
    try {
      const key = await deriveAesKey(secret, ["decrypt"]);
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as BufferSource, additionalData: aad as BufferSource },
        key,
        ct as BufferSource,
      );
      return new TextDecoder().decode(plain);
    } catch {
      // Try next candidate key (e.g. ENCRYPTION_KEY_PREVIOUS during rotation)
    }
  }
  return null;
}
