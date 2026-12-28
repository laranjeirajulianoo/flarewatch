import { describe, expect, it } from "vitest";
import { isHeartbeatExpired, lookupSslExpiryMs, performHttpCheck } from "../src/checker.js";
import { escapeHtml, timingSafeEqualStr, validateExternalUrl } from "../src/security.js";
import type { MonitorRow } from "../src/types.js";

function makeMonitor(overrides: Partial<MonitorRow> = {}): MonitorRow {
  const now = 1_700_000_000_000;
  return {
    id: "m1",
    name: "Test Monitor",
    type: "http",
    url: "https://example.com",
    method: "GET",
    expected_status: 200,
    timeout_ms: 5000,
    interval_sec: 60,
    grace_sec: 60,
    ping_token: null,
    check_ssl: 1,
    ssl_expires_at: null,
    ssl_last_checked_at: null,
    ssl_alerted: 0,
    is_public: 1,
    is_paused: 0,
    status: "pending",
    last_checked_at: null,
    last_ping_at: null,
    last_latency_ms: null,
    last_error: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

describe("security utilities", () => {
  it("allows valid public HTTP/HTTPS URLs", () => {
    expect(validateExternalUrl("https://laranjeira.dev/pt/").ok).toBe(true);
    expect(validateExternalUrl("http://example.com:8080/health").ok).toBe(true);
  });

  it("blocks SSRF targets (loopback, RFC1918, cloud metadata, non-HTTP schemes)", () => {
    const blocked = [
      "http://localhost:8787",
      "http://127.0.0.1/admin",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.5/",
      "http://192.168.1.1/",
      "http://172.16.0.1/",
      "http://[::1]/",
      "http://metadata.google.internal/",
      "file:///etc/passwd",
      "javascript:alert(1)",
    ];
    for (const u of blocked) {
      expect(validateExternalUrl(u).ok, `Expected ${u} to be blocked`).toBe(false);
    }
  });

  it("compares tokens in constant time and escapes HTML", () => {
    expect(timingSafeEqualStr("secret-123", "secret-123")).toBe(true);
    expect(timingSafeEqualStr("secret-123", "secret-124")).toBe(false);
    expect(timingSafeEqualStr("short", "much-longer")).toBe(false);
    expect(escapeHtml('<script>alert("x")</script>')).toBe("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});

describe("checker engine", () => {
  it("marks HTTP monitor UP on expected status and DOWN on mismatch", async () => {
    const m = makeMonitor();
    const upRes = await performHttpCheck(m, async () => new Response("ok", { status: 200 }));
    expect(upRes.status).toBe("up");
    expect(upRes.statusCode).toBe(200);
    expect(upRes.error).toBeNull();

    const downRes = await performHttpCheck(m, async () => new Response("err", { status: 503 }));
    expect(downRes.status).toBe("down");
    expect(downRes.statusCode).toBe(503);
    expect(downRes.error).toContain("Expected HTTP 200, got 503");
  });

  it("evaluates Heartbeat (Dead-Man's Switch) expiration accurately", () => {
    const base = 1_700_000_000_000;
    const hb = makeMonitor({
      type: "heartbeat",
      url: null,
      interval_sec: 60,
      grace_sec: 30,
      last_ping_at: base,
    });
    expect(isHeartbeatExpired(hb, base + 89_000)).toBe(false);
    expect(isHeartbeatExpired(hb, base + 91_000)).toBe(true);
  });

  it("parses SSL expiry from CT logs with CertSpotter -> crt.sh fallback", async () => {
    const futureIso = new Date(Date.now() + 45 * 86400_000).toISOString();
    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify([{ not_after: futureIso }]), { status: 200 });
    const exp = await lookupSslExpiryMs("example.com", okFetch);
    expect(exp).not.toBeNull();
    expect(exp!).toBeGreaterThan(Date.now());

    // Primary (CertSpotter) fails -> falls back to crt.sh
    const fallbackFetch: typeof fetch = async (input) => {
      if (String(input).includes("certspotter")) return new Response("rate limited", { status: 429 });
      return new Response(JSON.stringify([{ not_after: futureIso }]), { status: 200 });
    };
    expect(await lookupSslExpiryMs("example.com", fallbackFetch)).not.toBeNull();

    const failFetch: typeof fetch = async () => new Response("rate limited", { status: 429 });
    expect(await lookupSslExpiryMs("example.com", failFetch)).toBeNull();
  });
});

import { buildThemeOverrideCss, validateCustomThemeJson } from "../src/theme.js";

describe("theme engine", () => {
  it("validates well-formed custom JSON themes and generates CSS vars", () => {
    const valid = JSON.stringify({
      name: "Acme",
      mode: "dark",
      dark: {
        bg: "#101211",
        surface: "#171a18",
        surface_subtle: "#1f2421",
        border: "#2a302c",
        text: "#f2efe9",
        text_secondary: "#a6a298",
        accent: "#f26430",
        teal: "#2a8c7e",
        up: "#34d399",
        down: "#f87171",
        warn: "#fbbf24",
        radius: "10px",
      },
    });
    const res = validateCustomThemeJson(valid);
    expect(res.ok).toBe(true);
    const built = buildThemeOverrideCss("custom", valid);
    expect(built.css).toContain("--accent:#f26430;");
    expect(built.forcedMode).toBe("dark");
  });

  it("blocks CSS injection payloads inside custom theme tokens", () => {
    const malicious = JSON.stringify({
      mode: "dark",
      dark: {
        bg: "#101211; } body { background: url(https://evil.test); } :root { --x: #000",
        surface: "#171a18",
        surface_subtle: "#1f2421",
        border: "#2a302c",
        text: "#f2efe9",
        text_secondary: "#a6a298",
        accent: "#f26430",
        teal: "#2a8c7e",
        up: "#34d399",
        down: "#f87171",
        warn: "#fbbf24",
      },
    });
    const res = validateCustomThemeJson(malicious);
    expect(res.ok).toBe(false);
  });

  it("falls back safely to Instrument on corrupt JSON or unknown preset ID", () => {
    const corrupt = buildThemeOverrideCss("custom", "{not valid json");
    expect(corrupt.fellBack).toBe(true);
    expect(corrupt.css).toContain("--accent:#c2410c;");

    const unknown = buildThemeOverrideCss("does-not-exist", null);
    expect(unknown.fellBack).toBe(true);
    expect(unknown.css).toContain("--accent:#c2410c;");
  });
});

import { buildChannelPayload } from "../src/alerts.js";
import { parsePagination } from "../src/index.js";

describe("alerts & pagination", () => {
  it("formats payloads cleanly for discord, slack, and generic webhooks", () => {
    const payload = {
      event: "down" as const,
      monitorName: "API Gateway",
      monitorType: "http" as const,
      target: "https://api.example.com",
      reason: "HTTP 503",
      timestampMs: 1_766_707_200_000,
    };

    const discord = buildChannelPayload("discord", payload) as { embeds: Array<{ title: string; color: number }> };
    expect(discord.embeds[0].title).toBe("[DOWN] API Gateway");
    expect(discord.embeds[0].color).toBe(0xc82829);

    const slack = buildChannelPayload("slack", payload) as { text: string; attachments: Array<{ color: string }> };
    expect(slack.text).toBe("[DOWN] API Gateway");
    expect(slack.attachments[0].color).toBe("#c82829");

    const generic = buildChannelPayload("generic", payload) as { source: string; event: string };
    expect(generic.source).toBe("toudai");
    expect(generic.event).toBe("down");
  });

  it("clamps pagination parameters safely against invalid or oversized values", () => {
    expect(parsePagination("2", "25")).toEqual({ page: 2, limit: 25, offset: 25 });
    expect(parsePagination("-5", "999")).toEqual({ page: 1, limit: 100, offset: 0 });
    expect(parsePagination("abc", "0", 15)).toEqual({ page: 1, limit: 15, offset: 0 });
    expect(parsePagination(undefined, undefined, 20)).toEqual({ page: 1, limit: 20, offset: 0 });
  });
});

import { resolve } from "node:path";
import { createSqliteD1 } from "../src/adapters/sqlite-d1.js";
import {
  checkLoginLimit,
  clearLoginFailures,
  MAX_FAILURES,
  recordLoginFailure,
  WINDOW_SEC,
} from "../src/login-limit.js";
import { createSession, verifySession } from "../src/session.js";

describe("admin session & login rate limit", () => {
  it("signs, verifies, expires, and rejects tampered or raw-token cookies", async () => {
    const secret = "super-secret-admin-token-48chars-minimum";
    const now = 1_766_707_200_000;
    const cookie = await createSession(secret, now, 3600);

    expect(cookie).not.toContain(secret);
    expect(await verifySession(secret, cookie, now + 1000)).toBe(true);
    expect(await verifySession(secret, cookie, now + 3601 * 1000)).toBe(false);
    expect(await verifySession("rotated-secret", cookie, now + 1000)).toBe(false);
    expect(await verifySession(secret, secret, now + 1000)).toBe(false);
    expect(await verifySession(secret, `${cookie}0`, now + 1000)).toBe(false);
  });

  it("blocks after MAX_FAILURES, resets after WINDOW_SEC, and clears on success", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    try {
      const ip = "203.0.113.42";
      const t0 = 1_766_707_200;

      expect((await checkLoginLimit(db, ip, t0)).blocked).toBe(false);
      for (let i = 0; i < MAX_FAILURES; i++) {
        await recordLoginFailure(db, ip, t0 + i);
      }

      const blocked = await checkLoginLimit(db, ip, t0 + 10);
      expect(blocked.blocked).toBe(true);
      expect(blocked.retryAfterSec).toBeGreaterThan(0);

      // Different IP is unaffected
      expect((await checkLoginLimit(db, "198.51.100.7", t0 + 10)).blocked).toBe(false);

      // Window expiry unblocks automatically
      expect((await checkLoginLimit(db, ip, t0 + WINDOW_SEC + 1)).blocked).toBe(false);

      // Clearing failures unblocks immediately
      await clearLoginFailures(db, ip);
      expect((await checkLoginLimit(db, ip, t0 + 10)).blocked).toBe(false);
    } finally {
      close();
    }
  });
});

import { verifyCloudflareAccessJwt } from "../src/cf-access.js";
import { renderStatusPage } from "../src/ui/status-page.js";

function toBase64Url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

describe("Cloudflare Access JWT & admin link visibility", () => {
  it("verifies RS256 Cloudflare Access JWT and rejects wrong aud, expired, or tampered tokens", async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const exported = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
    const pubJwk: JsonWebKey & { kid?: string } = { ...exported, kid: "test-kid-1" };

    const signJwt = async (payload: Record<string, unknown>) => {
      const h = toBase64Url(JSON.stringify({ alg: "RS256", kid: "test-kid-1", typ: "JWT" }));
      const p = toBase64Url(JSON.stringify(payload));
      const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${h}.${p}`));
      return `${h}.${p}.${toBase64Url(new Uint8Array(sig))}`;
    };

    const nowSec = 1_766_707_200;
    const team = "myteam.cloudflareaccess.com";
    const aud = "aud-tag-123";

    const validJwt = await signJwt({ iss: `https://${team}`, aud: [aud], exp: nowSec + 600 });
    expect(await verifyCloudflareAccessJwt(validJwt, team, aud, { nowSec, jwksKeys: [pubJwk] })).toBe(true);
    expect(await verifyCloudflareAccessJwt(validJwt, team, "other-aud", { nowSec, jwksKeys: [pubJwk] })).toBe(false);
    expect(await verifyCloudflareAccessJwt(validJwt, team, aud, { nowSec: nowSec + 700, jwksKeys: [pubJwk] })).toBe(false);

    const tampered = `${validJwt.slice(0, -2)}${validJwt.endsWith("AA") ? "BB" : "AA"}`;
    expect(await verifyCloudflareAccessJwt(tampered, team, aud, { nowSec, jwksKeys: [pubJwk] })).toBe(false);
    expect(await verifyCloudflareAccessJwt(validJwt, "", aud, { nowSec, jwksKeys: [pubJwk] })).toBe(false);
  });

  it("hides the /admin icon on the public status page when hideAdminLink is enabled", () => {
    const shown = renderStatusPage("Acme Status", undefined, null, false);
    const hidden = renderStatusPage("Acme Status", undefined, null, true);
    expect(shown).toContain('href="/admin"');
    expect(hidden).not.toContain('href="/admin"');
  });
});

import { app } from "../src/index.js";
import { parseMaxLogoBytes, validateLogoDataUri } from "../src/security.js";

describe("brand logo upload, dynamic favicon & DB non-accumulation", () => {
  const sampleWebp = `data:image/webp;base64,${btoa("RIFF0000WEBPVP8 ")}`;
  const samplePng = `data:image/png;base64,${btoa("\x89PNG\r\n\x1a\n0000")}`;

  it("validates raster data URIs, rejects SVG/oversized payloads, and clamps MAX_LOGO_KB", () => {
    expect(parseMaxLogoBytes(undefined)).toBe(64 * 1024);
    expect(parseMaxLogoBytes("4")).toBe(16 * 1024);
    expect(parseMaxLogoBytes("999")).toBe(256 * 1024);

    expect(validateLogoDataUri(sampleWebp, 64 * 1024).ok).toBe(true);
    expect(validateLogoDataUri(`data:image/svg+xml;base64,${btoa("<svg><script>alert(1)</script></svg>")}`, 64 * 1024).ok).toBe(false);
    expect(validateLogoDataUri(sampleWebp, 8).ok).toBe(false);
  });

  it("renders custom logo as favicon and falls back to default SVG favicon", () => {
    const custom = renderStatusPage("Acme", undefined, "/brand/logo?v=123");
    const fallback = renderStatusPage("Acme", undefined, null);
    expect(custom).toContain('<link rel="icon" href="/brand/logo?v=123" />');
    expect(fallback).toContain('type="image/svg+xml"');
  });

  it("overwrites uploaded logo in place, serves /brand/logo, and deletes blob when switching to external URL", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const env = { DB: db, ADMIN_TOKEN: "test-admin-secret" };
    const authHeaders = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
    try {
      // Upload logo #1
      const r1 = await app.fetch(
        new Request("http://localhost/api/admin/settings", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ brand_logo_data: sampleWebp }),
        }),
        env,
      );
      expect(r1.status).toBe(200);

      // Replace with logo #2 — must overwrite, never accumulate
      const r2 = await app.fetch(
        new Request("http://localhost/api/admin/settings", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ brand_logo_data: samplePng }),
        }),
        env,
      );
      expect(r2.status).toBe(200);

      const logoRes = await app.fetch(new Request("http://localhost/brand/logo"), env);
      expect(logoRes.status).toBe(200);
      expect(logoRes.headers.get("content-type")).toBe("image/png");
      expect(logoRes.headers.get("cache-control")).toContain("max-age=86400");

      const countUploaded = await db
        .prepare("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'brand_logo%'")
        .first<{ n: number }>();
      expect(countUploaded?.n).toBe(1);

      // Switch to external URL — must delete brand_logo_data so zero stale bytes remain
      const r3 = await app.fetch(
        new Request("http://localhost/api/admin/settings", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ brand_logo_url: "https://cdn.example.com/logo.svg" }),
        }),
        env,
      );
      expect(r3.status).toBe(200);

      const afterSwitch = await db
        .prepare("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'brand_logo%'")
        .first<{ n: number }>();
      expect(afterSwitch?.n).toBe(1);
      expect((await app.fetch(new Request("http://localhost/brand/logo"), env)).status).toBe(404);
    } finally {
      close();
    }
  });
});

import { validateExpectedBody, validateRequestHeaders } from "../src/security.js";

describe("HTTP response keyword match & custom request headers", () => {
  it("validates custom headers (lines and JSON) and blocks forbidden/CRLF headers", () => {
    const lines = validateRequestHeaders("Authorization: Bearer ptlc_123\nAccept: application/json");
    expect(lines.ok).toBe(true);
    if (lines.ok) {
      expect(lines.headers).toEqual({ Authorization: "Bearer ptlc_123", Accept: "application/json" });
    }

    const json = validateRequestHeaders('{"X-API-Key":"abc"}');
    expect(json.ok).toBe(true);

    expect(validateRequestHeaders("Host: evil.com").ok).toBe(false);
    expect(validateRequestHeaders("X-Forwarded-For: 1.2.3.4").ok).toBe(false);
    expect(validateRequestHeaders("InvalidHeaderWithoutColon").ok).toBe(false);
    expect(validateExpectedBody("a".repeat(257)).ok).toBe(false);
    expect(validateExpectedBody('  "current_state":"running"  ')).toEqual({ ok: true, value: '"current_state":"running"' });
  });

  it("sends custom headers and verifies expected_body keyword in performHttpCheck", async () => {
    let capturedAuth: string | null = null;
    const mockFetch: typeof fetch = async (_url, init) => {
      const h = new Headers(init?.headers);
      capturedAuth = h.get("Authorization");
      return new Response(JSON.stringify({ attributes: { current_state: "running" } }), { status: 200 });
    };

    const baseMonitor = {
      id: "m1",
      name: "Minecraft",
      type: "http" as const,
      url: "https://painel.blazebr.com/api/client/servers/abc/resources",
      method: "GET",
      expected_status: 200,
      expected_body: '"current_state":"running"',
      request_headers: JSON.stringify({ Authorization: "Bearer ptlc_secret", Accept: "application/json" }),
      timeout_ms: 5000,
      interval_sec: 60,
      grace_sec: 60,
      ping_token: null,
      check_ssl: 0,
      ssl_expires_at: null,
      ssl_last_checked_at: null,
      ssl_alerted: 0,
      is_public: 1,
      is_paused: 0,
      status: "pending" as const,
      last_checked_at: null,
      last_ping_at: null,
      last_latency_ms: null,
      last_error: null,
      created_at: Date.now(),
      updated_at: Date.now(),
    };

    const up = await performHttpCheck(baseMonitor, mockFetch);
    expect(up.status).toBe("up");
    expect(capturedAuth).toBe("Bearer ptlc_secret");

    const offlineFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ attributes: { current_state: "offline" } }), { status: 200 });
    const down = await performHttpCheck(baseMonitor, offlineFetch);
    expect(down.status).toBe("down");
    expect(down.statusCode).toBe(200);
    expect(down.error).toContain("expected keyword");
  });

  it("persists expected_body/request_headers via admin API and redacts secret header values on GET", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const env = { DB: db, ADMIN_TOKEN: "test-admin-secret" };
    const authHeaders = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
    try {
      const createRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            name: "MC Server",
            type: "http",
            url: "https://painel.blazebr.com/api/client/servers/abc123/resources",
            expected_status: 200,
            expected_body: '"current_state":"running"',
            request_headers: "Authorization: Bearer ptlc_super_secret\nAccept: application/json",
            interval_sec: 60,
            is_public: 1,
            check_ssl: 0,
          }),
        }),
        env,
      );
      expect(createRes.status).toBe(201);

      const listRes = await app.fetch(new Request("http://localhost/api/admin/monitors", { headers: authHeaders }), env);
      const listJson = (await listRes.json()) as {
        monitors: Array<{
          expected_body: string | null;
          request_headers: string | null;
          has_custom_headers: boolean;
          custom_header_names: string[];
        }>;
      };
      expect(listJson.monitors).toHaveLength(1);
      expect(listJson.monitors[0]?.expected_body).toBe('"current_state":"running"');
      expect(listJson.monitors[0]?.request_headers).toBeNull();
      expect(listJson.monitors[0]?.has_custom_headers).toBe(true);
      expect(listJson.monitors[0]?.custom_header_names).toEqual(["Authorization", "Accept"]);

      const publicRes = await app.fetch(new Request("http://localhost/api/status"), env);
      const publicText = await publicRes.text();
      expect(publicText).not.toContain("ptlc_super_secret");
      expect(publicText).not.toContain("request_headers");
    } finally {
      close();
    }
  });
});

import { sendToChannel } from "../src/alerts.js";
import { runCronCycle } from "../src/checker.js";
import { decryptMonitorHeaders, encryptMonitorHeaders, isEncryptedSecret } from "../src/crypto.js";

describe("AES-256-GCM + HKDF + AAD header encryption & key rotation", () => {
  it("encrypts with random IVs, binds AAD to monitorId, and supports ENCRYPTION_KEY_PREVIOUS rotation", async () => {
    const envV1 = { ENCRYPTION_KEY: "key-v1-super-secret", ADMIN_TOKEN: "admin-tok" };
    const plain = JSON.stringify({ Authorization: "Bearer ptlc_secret_123" });

    const c1 = await encryptMonitorHeaders(envV1, "mon-A", plain);
    const c2 = await encryptMonitorHeaders(envV1, "mon-A", plain);
    expect(isEncryptedSecret(c1)).toBe(true);
    expect(c1).not.toBe(c2); // unique 96-bit IV per write
    expect(c1).not.toContain("ptlc_secret_123");

    // Decrypts cleanly with matching monitorId
    expect(await decryptMonitorHeaders(envV1, "mon-A", c1)).toBe(plain);

    // AAD rejects ciphertext swapping to another monitorId
    expect(await decryptMonitorHeaders(envV1, "mon-B", c1)).toBeNull();

    // Key rotation: new ENCRYPTION_KEY + old key in ENCRYPTION_KEY_PREVIOUS still decrypts
    const envRotated = {
      ENCRYPTION_KEY: "key-v2-brand-new",
      ENCRYPTION_KEY_PREVIOUS: "key-v1-super-secret",
      ADMIN_TOKEN: "admin-tok",
    };
    expect(await decryptMonitorHeaders(envRotated, "mon-A", c1)).toBe(plain);

    // Wrong key without previous fails safely
    expect(await decryptMonitorHeaders({ ENCRYPTION_KEY: "wrong-key", ADMIN_TOKEN: "other" }, "mon-A", c1)).toBeNull();

    // Legacy plaintext JSON remains readable for backward compatibility
    expect(await decryptMonitorHeaders(envV1, "mon-A", plain)).toBe(plain);
  });
});

describe("monitor edit, anti-flapping threshold, Telegram/ntfy alerts & SVG badges", () => {
  it("edits monitors via PATCH without losing history or overwriting encrypted headers unless requested", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const env = { DB: db, ADMIN_TOKEN: "test-admin-secret" };
    const authHeaders = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
    try {
      const createRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            name: "API v1",
            type: "http",
            url: "https://api.example.com/v1",
            request_headers: "Authorization: Bearer initial_secret",
            failure_threshold: 3,
          }),
        }),
        env,
      );
      const { id } = (await createRes.json()) as { id: string };

      // Edit name and keyword while leaving request_headers empty -> keeps existing encrypted header
      const patchRes = await app.fetch(
        new Request(`http://localhost/api/admin/monitors/${id}`, {
          method: "PATCH",
          headers: authHeaders,
          body: JSON.stringify({
            name: "API v2",
            expected_body: '"ok":true',
            failure_threshold: 2,
          }),
        }),
        env,
      );
      expect(patchRes.status).toBe(200);

      const stored = await db
        .prepare("SELECT name, expected_body, request_headers, failure_threshold FROM monitors WHERE id = ?")
        .bind(id)
        .first<{ name: string; expected_body: string | null; request_headers: string | null; failure_threshold: number }>();
      expect(stored?.name).toBe("API v2");
      expect(stored?.expected_body).toBe('"ok":true');
      expect(stored?.failure_threshold).toBe(2);
      expect(isEncryptedSecret(stored?.request_headers)).toBe(true);
      expect(stored?.request_headers).not.toContain("initial_secret");
      expect(await decryptMonitorHeaders(env, id, stored?.request_headers)).toContain("initial_secret");

      // Explicitly clear headers
      const clearRes = await app.fetch(
        new Request(`http://localhost/api/admin/monitors/${id}`, {
          method: "PATCH",
          headers: authHeaders,
          body: JSON.stringify({ clear_request_headers: true }),
        }),
        env,
      );
      expect(clearRes.status).toBe(200);
      const cleared = await db
        .prepare("SELECT request_headers FROM monitors WHERE id = ?")
        .bind(id)
        .first<{ request_headers: string | null }>();
      expect(cleared?.request_headers).toBeNull();
    } finally {
      close();
    }
  });

  it("requires consecutive failures matching failure_threshold before marking down and opening an incident", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const env = { DB: db, ADMIN_TOKEN: "test-admin-secret" };
    const authHeaders = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
    try {
      const createRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            name: "Flaky API",
            type: "http",
            url: "https://flaky.example.com/health",
            failure_threshold: 2,
            check_ssl: 0,
          }),
        }),
        env,
      );
      const { id } = (await createRes.json()) as { id: string };

      const okFetch: typeof fetch = async () => new Response("ok", { status: 200 });
      const failFetch: typeof fetch = async () => new Response("err", { status: 503 });

      const t0 = 1_766_800_000_000;
      await runCronCycle(env, t0, okFetch);
      let row = await db.prepare("SELECT status, consecutive_failures FROM monitors WHERE id = ?").bind(id).first<{ status: string; consecutive_failures: number }>();
      expect(row).toEqual({ status: "up", consecutive_failures: 0 });

      // 1st failure: stays UP, consecutive_failures = 1, 0 incidents
      await runCronCycle(env, t0 + 65_000, failFetch);
      row = await db.prepare("SELECT status, consecutive_failures FROM monitors WHERE id = ?").bind(id).first<{ status: string; consecutive_failures: number }>();
      expect(row).toEqual({ status: "up", consecutive_failures: 1 });
      let inc = await db.prepare("SELECT COUNT(*) AS n FROM incidents WHERE monitor_id = ?").bind(id).first<{ n: number }>();
      expect(inc?.n).toBe(0);

      // 2nd consecutive failure: transitions to DOWN and opens 1 incident
      await runCronCycle(env, t0 + 130_000, failFetch);
      row = await db.prepare("SELECT status, consecutive_failures FROM monitors WHERE id = ?").bind(id).first<{ status: string; consecutive_failures: number }>();
      expect(row).toEqual({ status: "down", consecutive_failures: 2 });
      inc = await db.prepare("SELECT COUNT(*) AS n FROM incidents WHERE monitor_id = ? AND resolved_at IS NULL").bind(id).first<{ n: number }>();
      expect(inc?.n).toBe(1);

      // Recovery: resets consecutive_failures to 0 and resolves incident
      await runCronCycle(env, t0 + 195_000, okFetch);
      row = await db.prepare("SELECT status, consecutive_failures FROM monitors WHERE id = ?").bind(id).first<{ status: string; consecutive_failures: number }>();
      expect(row).toEqual({ status: "up", consecutive_failures: 0 });
      inc = await db.prepare("SELECT COUNT(*) AS n FROM incidents WHERE monitor_id = ? AND resolved_at IS NULL").bind(id).first<{ n: number }>();
      expect(inc?.n).toBe(0);
    } finally {
      close();
    }
  });

  it("delivers Telegram and ntfy alerts and serves embeddable SVG badges for public monitors only", async () => {
    let tgBody: Record<string, unknown> = {};
    let tgUrl = "";
    const tgSent = await sendToChannel(
      { type: "telegram", url: "https://api.telegram.org/bot123:abc/sendMessage?chat_id=-100999" },
      { monitorName: "MC", monitorType: "http", target: "https://mc.example.com", event: "down", reason: "Offline", timestampMs: Date.now() },
      async (url, init) => {
        tgUrl = String(url);
        tgBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response('{"ok":true}', { status: 200 });
      },
    );
    expect(tgSent).toBe(true);
    expect(tgUrl).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(tgBody.chat_id).toBe("-100999");

    let ntfyTitle = "";
    let ntfyPriority = "";
    const ntfySent = await sendToChannel(
      { type: "ntfy", url: "https://ntfy.sh/toudai-test" },
      { monitorName: "MC", monitorType: "http", target: "https://mc.example.com", event: "down", reason: "Offline", timestampMs: Date.now() },
      async (_url, init) => {
        const h = new Headers(init?.headers);
        ntfyTitle = h.get("Title") || "";
        ntfyPriority = h.get("Priority") || "";
        return new Response("ok", { status: 200 });
      },
    );
    expect(ntfySent).toBe(true);
    expect(ntfyTitle).toBe("[DOWN] MC");
    expect(ntfyPriority).toBe("high");

    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const env = { DB: db, ADMIN_TOKEN: "test-admin-secret" };
    const authHeaders = { authorization: "Bearer test-admin-secret", "content-type": "application/json" };
    try {
      const pubRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ name: "Public API", type: "http", url: "https://example.com", is_public: 1 }),
        }),
        env,
      );
      const { id: pubId } = (await pubRes.json()) as { id: string };

      const privRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ name: "Private API", type: "http", url: "https://example.com", is_public: 0 }),
        }),
        env,
      );
      const { id: privId } = (await privRes.json()) as { id: string };

      await db.prepare("UPDATE monitors SET status = 'up' WHERE id = ?").bind(pubId).run();
      await db.prepare("INSERT INTO check_logs (monitor_id, status, checked_at) VALUES (?, 'up', ?)").bind(pubId, Date.now()).run();

      const badgeRes = await app.fetch(new Request(`http://localhost/badge/${pubId}.svg`), env);
      expect(badgeRes.status).toBe(200);
      expect(badgeRes.headers.get("content-type")).toContain("image/svg+xml");
      const svg = await badgeRes.text();
      expect(svg).toContain("Public API");
      expect(svg).toContain("up 100%");

      const privBadge = await app.fetch(new Request(`http://localhost/badge/${privId}.svg`), env);
      expect(privBadge.status).toBe(404);
    } finally {
      close();
    }
  });
});

import { transformSync } from "esbuild";
import { renderAdminScript } from "../src/ui/admin-script.js";

describe("admin inline script syntax safety", () => {
  it("emits syntactically valid JavaScript without broken template escapes", () => {
    const js = renderAdminScript({ copyIcon: "", editIcon: "", pauseIcon: "", playIcon: "", trashIcon: "" }, []);
    expect(() => transformSync(js, { loader: "js" })).not.toThrow();
  });

  it("ships the client html/raw auto-escaping helper and uses it for all admin renders", () => {
    const js = renderAdminScript({ copyIcon: "", editIcon: "", pauseIcon: "", playIcon: "", trashIcon: "" }, []);
    expect(js).toContain("const html = (strings, ...values)");
    expect(js).toContain("const raw = (trusted)");
    // Alert/incident/delivery, monitor list/detail and appearance renders go
    // through html`` (escaped by default) instead of manual esc()
    // concatenation. The only esc( left in the bundle is the helper itself.
    expect(js).toContain("incs.map((i) => html`");
    expect(js).not.toContain("esc(ch.name)");
    expect(js).not.toContain("esc(d.channel_name)");
    expect(js).not.toContain("esc(i.monitor_name)");
    expect(js).not.toContain("esc(m.name)");
    expect(js).not.toContain("esc(m.id)");
    expect(js).not.toContain("esc(m.url");
    expect(js).not.toContain("esc(t.name)");
    expect(js).not.toContain("esc(hex)");
    expect(js).not.toContain("esc(tip)");
    expect(js).not.toContain("esc(msgTxt)");
    expect(js.match(/esc\(/g)).toHaveLength(1);
  });

  it("prunes old check_logs and resolved incidents hourly at minute 0 while skipping off-hour ticks", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const hourMs = 60 * 60 * 1000;
    const now = Math.floor(1_766_900_000_000 / hourMs) * hourMs;
    const dayMs = 24 * hourMs;
    try {
      await db
        .prepare(
          "INSERT INTO monitors (id, name, type, url, is_paused, created_at, updated_at) VALUES ('m-ret', 'Ret', 'http', 'https://example.com', 1, ?, ?)",
        )
        .bind(now, now)
        .run();
      await db
        .prepare("INSERT INTO check_logs (monitor_id, status, latency_ms, checked_at) VALUES ('m-ret', 'up', 120, ?)")
        .bind(now - 31 * dayMs)
        .run();
      await db
        .prepare("INSERT INTO check_logs (monitor_id, status, latency_ms, checked_at) VALUES ('m-ret', 'up', 130, ?)")
        .bind(now - 2 * dayMs)
        .run();
      // Old resolved (40 days ago) -> should be pruned with INCIDENT_RETENTION_DAYS=30
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-ret', 'downtime', ?, ?, 'old')")
        .bind(now - 41 * dayMs, now - 40 * dayMs)
        .run();
      // Recent resolved (5 days ago) -> kept
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-ret', 'downtime', ?, ?, 'recent')")
        .bind(now - 6 * dayMs, now - 5 * dayMs)
        .run();
      // Old ongoing (50 days ago, unresolved) -> kept
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-ret', 'downtime', ?, NULL, 'ongoing')")
        .bind(now - 50 * dayMs)
        .run();
      const nowSec = Math.floor(now / 1000);
      await db
        .prepare("INSERT INTO login_attempts (key, failures, window_start) VALUES ('1.2.3.4', 5, ?)")
        .bind(nowSec - 3600)
        .run();
      await db
        .prepare("INSERT INTO login_attempts (key, failures, window_start) VALUES ('5.6.7.8', 2, ?)")
        .bind(nowSec - 60)
        .run();

      // Off-hour tick (minute 1) must skip pruning
      await runCronCycle({ DB: db, HISTORY_RETENTION_DAYS: "30", INCIDENT_RETENTION_DAYS: "30" }, now + 60_000);
      const beforePruneLogs = await db.prepare("SELECT COUNT(*) AS c FROM check_logs").first<number>("c");
      const beforePruneInc = await db.prepare("SELECT COUNT(*) AS c FROM incidents").first<number>("c");
      const beforePruneLogins = await db.prepare("SELECT COUNT(*) AS c FROM login_attempts").first<number>("c");
      expect(beforePruneLogs).toBe(2);
      expect(beforePruneInc).toBe(3);
      expect(beforePruneLogins).toBe(2);

      // Top-of-hour tick (minute 0) prunes expired rows
      await runCronCycle({ DB: db, HISTORY_RETENTION_DAYS: "30", INCIDENT_RETENTION_DAYS: "30" }, now);

      const remaining = await db.prepare("SELECT reason FROM incidents ORDER BY reason ASC").all<{ reason: string }>();
      expect(remaining.results.map((r) => r.reason)).toEqual(["ongoing", "recent"]);
      const remainingLogs = await db.prepare("SELECT latency_ms FROM check_logs ORDER BY checked_at ASC").all<{ latency_ms: number }>();
      expect(remainingLogs.results.map((r) => r.latency_ms)).toEqual([130]);
      const remainingLogins = await db.prepare("SELECT key FROM login_attempts ORDER BY key ASC").all<{ key: string }>();
      expect(remainingLogins.results.map((r) => r.key)).toEqual(["5.6.7.8"]);
    } finally {
      close();
    }
  });

  it("returns latest 45 check_logs per public monitor in chronological order on /api/status", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const now = 1_766_900_000_000;
    try {
      await db
        .prepare(
          "INSERT INTO monitors (id, name, type, url, status, is_public, is_paused, created_at, updated_at) VALUES ('m-hist', 'Hist', 'http', 'https://hist.example.com', 'up', 1, 0, ?, ?)",
        )
        .bind(now, now)
        .run();
      const inserts = Array.from({ length: 60 }, (_, i) =>
        db
          .prepare("INSERT INTO check_logs (monitor_id, status, latency_ms, checked_at) VALUES ('m-hist', 'up', ?, ?)")
          .bind(100 + i, now - (60 - i) * 60_000),
      );
      await db.batch(inserts);

      const res = await app.fetch(new Request("http://localhost/api/status"), { DB: db });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        monitors: Array<{ id: string; history: Array<{ latency_ms: number; checked_at: number }> }>;
      };
      const hist = data.monitors.find((m) => m.id === "m-hist")?.history ?? [];
      expect(hist).toHaveLength(45);
      expect(hist[0]?.latency_ms).toBe(115);
      expect(hist[44]?.latency_ms).toBe(159);
      expect(hist[0]!.checked_at).toBeLessThan(hist[44]!.checked_at);
    } finally {
      close();
    }
  });

  it("sanitizes internal diagnostic errors in public /api/status while preserving clean categories", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const now = Date.now();
    try {
      await db
        .prepare(
          "INSERT INTO monitors (id, name, type, url, status, last_error, is_public, is_paused, created_at, updated_at) VALUES ('m-pub', 'API', 'http', 'https://api.example.com', 'down', 'Response body did not contain expected keyword', 1, 0, ?, ?)",
        )
        .bind(now, now)
        .run();
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-pub', 'downtime', ?, NULL, 'Response body did not contain expected keyword')")
        .bind(now - 3000)
        .run();
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-pub', 'downtime', ?, ?, 'Timed out after 8000ms')")
        .bind(now - 2000, now - 1500)
        .run();
      await db
        .prepare("INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason) VALUES ('m-pub', 'ssl_expiring', ?, NULL, 'Certificate expires in 5 days')")
        .bind(now - 1000)
        .run();

      const res = await app.fetch(new Request("http://localhost/api/status"), { DB: db });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        monitors: Array<{ last_error: string | null }>;
        incidents: Array<{ reason: string }>;
      };

      expect(data.monitors[0]?.last_error).toBe("Service unavailable");
      expect(data.incidents.map((i) => i.reason)).toEqual([
        "SSL certificate expiring soon",
        "Service unresponsive",
        "Service unavailable",
      ]);
    } finally {
      close();
    }
  });
});

describe("admin detailed metrics, logs & single-monitor check-now", () => {
  const TOKEN = "metrics-test-secret-token";
  const authHeaders = { Authorization: `Bearer ${TOKEN}` };

  it("enriches /api/admin/monitors with uptime_24h and computes HTTP percentiles, MTTR, and conditional SSL (including private monitors)", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const now = Date.now();
    const hourMs = 60 * 60 * 1000;
    const dayMs = 24 * hourMs;
    try {
      await db
        .prepare(
          `INSERT INTO monitors (id, name, type, url, status, last_latency_ms, check_ssl, ssl_expires_at, ssl_last_checked_at, is_public, is_paused, created_at, updated_at)
           VALUES ('m-priv-ssl', 'Internal API', 'http', 'https://internal.example.com/health', 'up', 120, 1, ?, ?, 0, 0, ?, ?)`,
        )
        .bind(now + 45 * dayMs, now - hourMs, now - 5 * dayMs, now)
        .run();

      await db
        .prepare(
          `INSERT INTO monitors (id, name, type, url, status, last_latency_ms, check_ssl, is_public, is_paused, created_at, updated_at)
           VALUES ('m-no-ssl', 'Staging Edge', 'http', 'http://edge.example.com/ping', 'up', 35, 0, 0, 0, ?, ?)`,
        )
        .bind(now - 5 * dayMs, now)
        .run();

      const latencies = [50, 60, 70, 80, 90, 100, 110, 120, 400, 1000];
      for (let i = 0; i < latencies.length; i++) {
        const isDown = i >= 8;
        await db
          .prepare(
            `INSERT INTO check_logs (monitor_id, status, status_code, latency_ms, error, checked_at)
             VALUES ('m-priv-ssl', ?, ?, ?, ?, ?)`,
          )
          .bind(
            isDown ? "down" : "up",
            isDown ? 502 : 200,
            latencies[i],
            isDown ? "Expected HTTP 200, got 502" : null,
            now - (10 - i) * 10 * 60 * 1000,
          )
          .run();
      }

      await db
        .prepare(
          `INSERT INTO incidents (monitor_id, kind, started_at, resolved_at, reason)
           VALUES ('m-priv-ssl', 'downtime', ?, ?, 'Expected HTTP 200, got 502')`,
        )
        .bind(now - 2 * hourMs, now - 2 * hourMs + 240_000)
        .run();

      const listRes = await app.fetch(new Request("http://localhost/api/admin/monitors", { headers: authHeaders }), {
        DB: db,
        ADMIN_TOKEN: TOKEN,
      });
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as {
        monitors: Array<{ id: string; uptime_24h: number | null; checks_24h: number; is_public: number }>;
      };
      const privRow = listData.monitors.find((m) => m.id === "m-priv-ssl");
      expect(privRow?.is_public).toBe(0);
      expect(privRow?.uptime_24h).toBe(99.72);
      expect(privRow?.checks_24h).toBe(10);

      const metRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-priv-ssl/metrics?window=24h", { headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(metRes.status).toBe(200);
      const met = (await metRes.json()) as {
        window: { key: string; bucket_count: number };
        summary: { uptime_pct: number; total_checks: number; down_checks: number; incidents_count: number; mttr_ms: number | null; downtime_ms: number };
        latency: { avg_ms: number; p50_ms: number; p95_ms: number; p99_ms: number } | null;
        ssl: { days_left: number | null; status: string } | null;
        buckets: Array<{ status: string }>;
        incidents: Array<{ reason: string; duration_ms: number }>;
      };
      expect(met.window.key).toBe("24h");
      expect(met.window.bucket_count).toBe(48);
      expect(met.buckets).toHaveLength(48);
      expect(met.summary.uptime_pct).toBe(99.72);
      expect(met.summary.total_checks).toBe(10);
      expect(met.summary.down_checks).toBe(2);
      expect(met.summary.incidents_count).toBe(1);
      expect(met.summary.mttr_ms).toBe(240_000);
      expect(met.summary.downtime_ms).toBe(240_000);
      // Latency stats exclude failed/down checks (400ms, 1000ms) and only reflect the 8 successful samples [50..120]
      expect(met.latency).toEqual({ avg_ms: 85, p50_ms: 80, p95_ms: 120, p99_ms: 120 });
      expect(met.ssl?.status).toBe("ok");
      expect(met.ssl?.days_left).toBeGreaterThanOrEqual(44);
      expect(met.incidents[0]?.reason).toBe("Expected HTTP 200, got 502");

      const noSslRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-no-ssl/metrics?window=7d", { headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(noSslRes.status).toBe(200);
      const noSsl = (await noSslRes.json()) as {
        window: { key: string; bucket_count: number };
        ssl: unknown;
        buckets: unknown[];
      };
      expect(noSsl.window.key).toBe("7d");
      expect(noSsl.buckets).toHaveLength(42);
      expect(noSsl.ssl).toBeNull();

      const errLogsRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-priv-ssl/logs?filter=errors&page=1&limit=1", { headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(errLogsRes.status).toBe(200);
      const errLogs = (await errLogsRes.json()) as {
        total: number;
        total_all: number;
        total_errors: number;
        totalPages: number;
        logs: Array<{ status: string; status_code: number | null; error: string | null }>;
      };
      expect(errLogs.total_all).toBe(10);
      expect(errLogs.total_errors).toBe(2);
      expect(errLogs.total).toBe(2);
      expect(errLogs.totalPages).toBe(2);
      expect(errLogs.logs).toHaveLength(1);
      expect(errLogs.logs[0]?.status).toBe("down");
      expect(errLogs.logs[0]?.status_code).toBe(502);
      expect(errLogs.logs[0]?.error).toBe("Expected HTTP 200, got 502");
    } finally {
      close();
    }
  });

  it("returns Heartbeat cadence metrics without latency/SSL and supports single-monitor check-now", async () => {
    const { db, close } = createSqliteD1(":memory:", resolve(process.cwd(), "migrations"));
    const now = Date.now();
    try {
      await db
        .prepare(
          `INSERT INTO monitors (id, name, type, interval_sec, grace_sec, ping_token, check_ssl, is_public, is_paused, status, last_ping_at, created_at, updated_at)
           VALUES ('m-hb', 'Nightly Backup', 'heartbeat', 60, 30, 'tok-hb-1234', 0, 0, 0, 'up', ?, ?, ?)`,
        )
        .bind(now - 300_000, now - 600_000, now - 300_000)
        .run();

      await db
        .prepare("INSERT INTO check_logs (monitor_id, status, checked_at) VALUES ('m-hb', 'up', ?)")
        .bind(now - 300_000)
        .run();

      const checkRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-hb/check-now", { method: "POST", headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(checkRes.status).toBe(200);
      const checkData = (await checkRes.json()) as { ok: boolean; status: string; error: string | null };
      expect(checkData.ok).toBe(true);
      expect(checkData.status).toBe("down");
      expect(checkData.error).toContain("Missed expected heartbeat");

      const metRes = await app.fetch(
        new Request("http://localhost/api/admin/monitors/m-hb/metrics?window=30d", { headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(metRes.status).toBe(200);
      const met = (await metRes.json()) as {
        window: { key: string; bucket_count: number };
        latency: unknown;
        ssl: unknown;
        heartbeat: { interval_sec: number; grace_sec: number; deadline_sec: number; ping_token: string; on_time_checks: number; missed_checks: number } | null;
      };
      expect(met.window.key).toBe("30d");
      expect(met.window.bucket_count).toBe(30);
      expect(met.latency).toBeNull();
      expect(met.ssl).toBeNull();
      expect(met.heartbeat).toMatchObject({
        interval_sec: 60,
        grace_sec: 30,
        deadline_sec: 90,
        ping_token: "tok-hb-1234",
        on_time_checks: 1,
        missed_checks: 1,
      });

      const missing = await app.fetch(
        new Request("http://localhost/api/admin/monitors/does-not-exist/metrics", { headers: authHeaders }),
        { DB: db, ADMIN_TOKEN: TOKEN },
      );
      expect(missing.status).toBe(404);
    } finally {
      close();
    }
  });
});






