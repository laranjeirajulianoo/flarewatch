import type { AlertChannelRow, AlertChannelType } from "../alerts.js";
import { invalidateStatusCache } from "../cache.js";
import { decryptMonitorHeaders, encryptMonitorHeaders } from "../crypto.js";
import { clampThreshold, getMinIntervalSec } from "../domain/monitor-policy.js";
import { normalizeImportPayload } from "../importers.js";
import {
  generateToken,
  parseStoredRequestHeaders,
  validateExpectedBody,
  validateExternalUrl,
  validateRequestHeaders,
} from "../security.js";
import { slugifyThemeId, validateCustomThemeJson } from "../theme.js";
import type { Env, MonitorRow } from "../types.js";

const EXPORTABLE_SETTING_KEYS = new Set(["site_title", "theme_preset", "brand_logo_url", "hide_admin_link"]);
const ALLOWED_ALERT_TYPES: AlertChannelType[] = ["discord", "slack", "telegram", "ntfy", "generic"];
export const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB

export async function readTextWithLimit(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const clHeader = req.headers.get("content-length");
  if (clHeader) {
    const parsed = Number(clHeader);
    if (Number.isFinite(parsed) && parsed > maxBytes) {
      return { ok: false, error: `Import payload exceeds maximum size of ${Math.round(maxBytes / 1024)} KB.` };
    }
  }
  if (!req.body) return { ok: true, text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, error: `Import payload exceeds maximum size of ${Math.round(maxBytes / 1024)} KB.` };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

export async function exportConfigPayload(env: Env, includeSecrets: boolean) {
  const [settingsRes, monitorsRes, channelsRes, themesRes] = await Promise.all([
    env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>(),
    env.DB.prepare("SELECT * FROM monitors ORDER BY created_at ASC").all<MonitorRow>(),
    env.DB.prepare("SELECT * FROM alert_channels ORDER BY created_at ASC").all<AlertChannelRow>(),
    env.DB.prepare("SELECT id, name, mode, theme_json FROM custom_themes ORDER BY created_at ASC").all<{
      id: string;
      name: string;
      mode: string;
      theme_json: string;
    }>(),
  ]);

  const settings: Record<string, string> = {};
  for (const row of settingsRes.results) {
    if (EXPORTABLE_SETTING_KEYS.has(row.key)) settings[row.key] = row.value;
  }

  const monitors = await Promise.all(
    monitorsRes.results.map(async (m) => {
      const base: Record<string, unknown> = {
        id: m.id,
        name: m.name,
        type: m.type,
        url: m.url,
        method: m.method,
        expected_status: m.expected_status,
        expected_body: m.expected_body ?? null,
        timeout_ms: m.timeout_ms,
        interval_sec: m.interval_sec,
        grace_sec: m.grace_sec,
        failure_threshold: m.failure_threshold ?? 2,
        recovery_threshold: m.recovery_threshold ?? 1,
        check_ssl: m.check_ssl,
        is_public: m.is_public,
        is_paused: m.is_paused,
        has_custom_headers: Boolean(m.request_headers),
      };
      if (includeSecrets) {
        if (m.type === "heartbeat" && m.ping_token) base.ping_token = m.ping_token;
        if (m.request_headers) {
          const plain = await decryptMonitorHeaders(env, m.id, m.request_headers);
          const parsed = parseStoredRequestHeaders(plain);
          if (Object.keys(parsed).length > 0) base.request_headers = parsed;
        }
      }
      return base;
    }),
  );

  const alert_channels = channelsRes.results.map((ch) => ({
    id: ch.id,
    name: ch.name,
    type: ch.type,
    url: ch.url,
    is_enabled: ch.is_enabled,
  }));

  const custom_themes = themesRes.results.map((t) => {
    let theme: unknown = null;
    try {
      theme = JSON.parse(t.theme_json);
    } catch {
      theme = null;
    }
    return { id: t.id, name: t.name, mode: t.mode, theme };
  });

  return {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    includes_secrets: includeSecrets,
    settings,
    monitors,
    alert_channels,
    custom_themes,
  };
}

export type ImportConfigResult =
  | {
      ok: true;
      source_format: string;
      imported: { monitors: number; alert_channels: number; custom_themes: number; settings: number };
      skipped: string[];
    }
  | { ok: false; error: string };

export async function importConfigPayload(
  env: Env,
  rawText: string,
  format: string | undefined,
): Promise<ImportConfigResult> {
  const normalized = normalizeImportPayload(rawText, format);
  if (!normalized.ok) return { ok: false, error: normalized.error };

  const body = normalized.payload;
  const sourceFormat = normalized.source_format;
  const skipped = body.skipped;
  const now = Date.now();
  const minInterval = getMinIntervalSec(env);
  const imported = { monitors: 0, alert_channels: 0, custom_themes: 0, settings: 0 };

  if (body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)) {
    for (const [k, v] of Object.entries(body.settings as Record<string, unknown>)) {
      if (!EXPORTABLE_SETTING_KEYS.has(k)) continue;
      const val = String(v ?? "").trim();
      if (k === "brand_logo_url" && val) {
        const check = validateExternalUrl(val);
        if (!check.ok) return { ok: false, error: `Invalid brand_logo_url: ${check.error}` };
      }
      await env.DB.prepare(
        "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      )
        .bind(k, val, now)
        .run();
      imported.settings++;
    }
  }

  if (Array.isArray(body.custom_themes)) {
    for (const item of body.custom_themes.slice(0, 50)) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const rawJson = typeof rec.theme === "string" ? rec.theme : JSON.stringify(rec.theme ?? {});
      const check = validateCustomThemeJson(rawJson);
      if (!check.ok) return { ok: false, error: `Invalid custom theme: ${check.error}` };
      const id = (typeof rec.id === "string" && rec.id.trim()) || check.theme.id || slugifyThemeId(check.theme.name);
      await env.DB.prepare(
        `INSERT INTO custom_themes (id, name, mode, theme_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, mode = excluded.mode, theme_json = excluded.theme_json, updated_at = excluded.updated_at`,
      )
        .bind(id, check.theme.name, check.theme.mode, rawJson, now, now)
        .run();
      imported.custom_themes++;
    }
  }

  if (Array.isArray(body.alert_channels)) {
    for (const item of body.alert_channels.slice(0, 50)) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const name = String(rec.name ?? "").trim();
      if (!name || name.length > 80) return { ok: false, error: `Invalid alert channel name "${name}".` };
      const rawType = String(rec.type ?? "generic").toLowerCase();
      const type: AlertChannelType = ALLOWED_ALERT_TYPES.includes(rawType as AlertChannelType)
        ? (rawType as AlertChannelType)
        : "generic";
      const check = validateExternalUrl(String(rec.url ?? ""));
      if (!check.ok) return { ok: false, error: `Invalid alert channel URL for "${name}": ${check.error}` };
      if (type === "telegram" && !check.url.searchParams.get("chat_id")?.trim()) {
        return { ok: false, error: `Telegram channel "${name}" is missing ?chat_id=...` };
      }
      const id = typeof rec.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(rec.id) ? rec.id : generateToken(8);
      const isEnabled = rec.is_enabled === 0 || rec.is_enabled === false ? 0 : 1;
      await env.DB.prepare(
        `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, url = excluded.url, is_enabled = excluded.is_enabled, updated_at = excluded.updated_at`,
      )
        .bind(id, name, type, check.url.toString(), isEnabled, now, now)
        .run();
      imported.alert_channels++;
    }
  }

  if (Array.isArray(body.monitors)) {
    for (const item of body.monitors.slice(0, 200)) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const name = String(rec.name ?? "").trim();
      if (!name || name.length > 100) return { ok: false, error: `Invalid monitor name "${name}".` };
      const type = rec.type === "heartbeat" ? "heartbeat" : "http";
      const id = typeof rec.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(rec.id) ? rec.id : generateToken(8);

      let url: string | null = null;
      let expectedBody: string | null = null;
      let encryptedHeaders: string | null | undefined;
      if (type === "http") {
        const check = validateExternalUrl(String(rec.url ?? ""));
        if (!check.ok) return { ok: false, error: `Invalid monitor URL for "${name}": ${check.error}` };
        url = check.url.toString();
        const bodyCheck = validateExpectedBody(rec.expected_body);
        if (!bodyCheck.ok) return { ok: false, error: `Invalid expected_body for "${name}": ${bodyCheck.error}` };
        expectedBody = bodyCheck.value;
        if (rec.request_headers !== undefined && rec.request_headers !== null) {
          const hCheck = validateRequestHeaders(rec.request_headers);
          if (!hCheck.ok) return { ok: false, error: `Invalid headers for "${name}": ${hCheck.error}` };
          encryptedHeaders = await encryptMonitorHeaders(env, id, hCheck.json);
        }
      }

      const expectedStatus = Math.min(Math.max(Number(rec.expected_status ?? 200), 100), 599);
      const timeoutMs = Math.min(Math.max(Number(rec.timeout_ms ?? 8000), 1000), 25000);
      const intervalSec = Math.min(Math.max(Number(rec.interval_sec ?? 60), minInterval), 86400);
      const graceSec = Math.min(Math.max(Number(rec.grace_sec ?? 60), 0), 86400);
      const failureThreshold = clampThreshold(rec.failure_threshold, 2);
      const recoveryThreshold = clampThreshold(rec.recovery_threshold, 1);
      const checkSsl = type === "http" && rec.check_ssl !== 0 && rec.check_ssl !== false ? 1 : 0;
      const isPublic = rec.is_public === 0 || rec.is_public === false ? 0 : 1;
      const isPaused = rec.is_paused === 1 || rec.is_paused === true ? 1 : 0;
      const pingToken =
        type === "heartbeat"
          ? typeof rec.ping_token === "string" && rec.ping_token.trim()
            ? rec.ping_token.trim()
            : generateToken(16)
          : null;

      const existing = await env.DB.prepare("SELECT id FROM monitors WHERE id = ?").bind(id).first<{ id: string }>();
      if (existing) {
        const hdrSql = encryptedHeaders !== undefined ? ", request_headers = ?" : "";
        const params: unknown[] = [
          name, url, expectedStatus, expectedBody, timeoutMs, intervalSec, graceSec, failureThreshold,
          recoveryThreshold, checkSsl, isPublic, isPaused, now,
        ];
        if (encryptedHeaders !== undefined) params.push(encryptedHeaders);
        params.push(id);
        await env.DB.prepare(
          `UPDATE monitors SET name = ?, url = ?, expected_status = ?, expected_body = ?, timeout_ms = ?,
           interval_sec = ?, grace_sec = ?, failure_threshold = ?, recovery_threshold = ?, check_ssl = ?, is_public = ?, is_paused = ?,
           updated_at = ?${hdrSql} WHERE id = ?`,
        )
          .bind(...params)
          .run();
      } else {
        await env.DB.prepare(
          `INSERT INTO monitors
           (id, name, type, url, method, expected_status, expected_body, request_headers, timeout_ms, interval_sec,
            grace_sec, failure_threshold, consecutive_failures, recovery_threshold, consecutive_successes, ping_token, check_ssl, is_public, is_paused, status,
            created_at, updated_at)
           VALUES (?, ?, ?, ?, 'GET', ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, 'pending', ?, ?)`,
        )
          .bind(
            id, name, type, url, expectedStatus, expectedBody, encryptedHeaders ?? null, timeoutMs,
            intervalSec, graceSec, failureThreshold, recoveryThreshold, pingToken, checkSsl, isPublic, isPaused, now, now,
          )
          .run();
      }
      imported.monitors++;
    }
  }

  invalidateStatusCache(env.DB);
  return { ok: true, source_format: sourceFormat, imported, skipped };
}
