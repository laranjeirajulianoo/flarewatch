import { Hono } from "hono";
import type { AlertChannelRow, AlertChannelType } from "../alerts.js";
import { invalidateStatusCache } from "../cache.js";
import { getMinIntervalSec } from "../checker.js";
import { decryptMonitorHeaders, encryptMonitorHeaders } from "../crypto.js";
import { normalizeImportPayload } from "../importers.js";
import { parsePagination } from "../middleware/auth.js";
import {
  generateToken,
  parseMaxLogoBytes,
  parseStoredRequestHeaders,
  validateExpectedBody,
  validateExternalUrl,
  validateLogoDataUri,
  validateRequestHeaders,
} from "../security.js";
import { slugifyThemeId, THEME_PRESETS, validateCustomThemeJson } from "../theme.js";
import type { Env, MonitorRow } from "../types.js";

export const adminSettingsRoutes = new Hono<{ Bindings: Env }>();

adminSettingsRoutes.get("/api/admin/incidents", async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"), 15);
  const [countRow, ongoingRow, rows] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) AS total FROM incidents").first<{ total: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS ongoing FROM incidents WHERE resolved_at IS NULL").first<{ ongoing: number }>(),
    c.env.DB.prepare(
      `SELECT i.id, i.kind, i.started_at, i.resolved_at, i.reason, m.name AS monitor_name
       FROM incidents i
       JOIN monitors m ON m.id = i.monitor_id
       ORDER BY i.started_at DESC
       LIMIT ? OFFSET ?`,
    )
      .bind(limit, offset)
      .all(),
  ]);
  const total = Number(countRow?.total ?? 0);
  return c.json({
    incidents: rows.results,
    total,
    ongoing: Number(ongoingRow?.ongoing ?? 0),
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

adminSettingsRoutes.get("/api/admin/settings", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const settings: Record<string, string> = {};
  for (const row of results) {
    if (row.key === "brand_logo_data") {
      settings.has_uploaded_logo = "1";
    } else {
      settings[row.key] = row.value;
    }
  }
  return c.json({
    settings,
    maxLogoKb: Math.round(parseMaxLogoBytes(c.env.MAX_LOGO_KB) / 1024),
    minIntervalSec: getMinIntervalSec(c.env),
  });
});

adminSettingsRoutes.put("/api/admin/settings", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON" }, 400);

  const allowedUrls = ["discord_webhook_url", "generic_webhook_url", "brand_logo_url"] as const;
  const now = Date.now();
  const upsertSetting = async (key: string, value: string) => {
    await c.env.DB.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
      .bind(key, value, now)
      .run();
  };

  for (const key of allowedUrls) {
    if (key in body) {
      const val = String(body[key] ?? "").trim();
      if (val) {
        const check = validateExternalUrl(val);
        if (!check.ok) return c.json({ error: `${key}: ${check.error}` }, 400);
        await upsertSetting(key, check.url.toString());
        if (key === "brand_logo_url") {
          await c.env.DB.prepare("DELETE FROM settings WHERE key = 'brand_logo_data'").run();
        }
      } else {
        await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(key).run();
      }
    }
  }

  if ("brand_logo_data" in body) {
    const raw = String(body.brand_logo_data ?? "").trim();
    if (raw) {
      const check = validateLogoDataUri(raw, parseMaxLogoBytes(c.env.MAX_LOGO_KB));
      if (!check.ok) return c.json({ error: check.error }, 400);
      await upsertSetting("brand_logo_data", check.dataUri);
      await c.env.DB.prepare("DELETE FROM settings WHERE key = 'brand_logo_url'").run();
    } else {
      await c.env.DB.prepare("DELETE FROM settings WHERE key = 'brand_logo_data'").run();
    }
  }

  if ("site_title" in body) {
    const title = String(body.site_title ?? "").trim().slice(0, 60);
    if (title) {
      await upsertSetting("site_title", title);
    } else {
      await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind("site_title").run();
    }
  }

  if ("hide_admin_link" in body) {
    const hide = body.hide_admin_link === true || body.hide_admin_link === "1" || body.hide_admin_link === "true";
    if (hide) {
      await upsertSetting("hide_admin_link", "1");
    } else {
      await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind("hide_admin_link").run();
    }
  }

  if ("theme_preset" in body) {
    const preset = String(body.theme_preset ?? "instrument").trim();
    const isD1Theme = preset.startsWith("d1:") && preset.length > 3;
    if (preset !== "custom" && !isD1Theme && !(preset in THEME_PRESETS)) {
      return c.json({ error: `Unknown theme_preset '${preset}'.` }, 400);
    }
    if (isD1Theme) {
      const exists = await c.env.DB.prepare("SELECT id FROM custom_themes WHERE id = ?")
        .bind(preset.slice(3))
        .first<{ id: string }>();
      if (!exists) return c.json({ error: `Custom theme '${preset.slice(3)}' not found.` }, 404);
    }
    await upsertSetting("theme_preset", preset);
  }

  if ("custom_theme_json" in body) {
    const raw = String(body.custom_theme_json ?? "").trim();
    if (raw) {
      const check = validateCustomThemeJson(raw);
      if (!check.ok) return c.json({ error: check.error }, 400);
      await upsertSetting("custom_theme_json", raw);
    } else {
      await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind("custom_theme_json").run();
    }
  }

  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminSettingsRoutes.get("/api/admin/themes", async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      "SELECT id, name, mode, theme_json, updated_at FROM custom_themes ORDER BY updated_at DESC",
    ).all<{ id: string; name: string; mode: string; theme_json: string; updated_at: number }>();

    const imported = [];
    for (const row of results) {
      const check = validateCustomThemeJson(row.theme_json);
      if (check.ok) {
        imported.push({
          id: `d1:${row.id}`,
          rawId: row.id,
          name: check.theme.name,
          mode: check.theme.mode,
          swatches: check.theme.swatches,
        });
      }
    }
    return c.json({ themes: imported });
  } catch {
    return c.json({ themes: [] });
  }
});

adminSettingsRoutes.post("/api/admin/themes", async (c) => {
  const body = await c.req.json<{ theme_json?: string }>().catch(() => null);
  const raw = String(body?.theme_json ?? "").trim();
  if (!raw) return c.json({ error: "theme_json is required." }, 400);

  const check = validateCustomThemeJson(raw);
  if (!check.ok) return c.json({ error: check.error }, 400);

  const id = check.theme.id || slugifyThemeId(check.theme.name);
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO custom_themes (id, name, mode, theme_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, mode = excluded.mode, theme_json = excluded.theme_json, updated_at = excluded.updated_at`,
  )
    .bind(id, check.theme.name, check.theme.mode, raw, now, now)
    .run();

  return c.json({ ok: true, id: `d1:${id}`, name: check.theme.name }, 201);
});

adminSettingsRoutes.delete("/api/admin/themes/:id", async (c) => {
  const id = c.req.param("id").replace(/^d1:/, "");
  await c.env.DB.prepare("DELETE FROM custom_themes WHERE id = ?").bind(id).run();
  await c.env.DB.prepare("UPDATE settings SET value = 'instrument' WHERE key = 'theme_preset' AND value = ?")
    .bind(`d1:${id}`)
    .run();
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

const EXPORTABLE_SETTING_KEYS = new Set(["site_title", "theme_preset", "brand_logo_url", "hide_admin_link"]);
const ALLOWED_ALERT_TYPES: AlertChannelType[] = ["discord", "slack", "telegram", "ntfy", "generic"];

adminSettingsRoutes.get("/api/admin/config/export", async (c) => {
  const includeSecrets = c.req.query("include_secrets") === "1";
  const download = c.req.query("download") === "1";

  const [settingsRes, monitorsRes, channelsRes, themesRes] = await Promise.all([
    c.env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>(),
    c.env.DB.prepare("SELECT * FROM monitors ORDER BY created_at ASC").all<MonitorRow>(),
    c.env.DB.prepare("SELECT * FROM alert_channels ORDER BY created_at ASC").all<AlertChannelRow>(),
    c.env.DB.prepare("SELECT id, name, mode, theme_json FROM custom_themes ORDER BY created_at ASC").all<{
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
        check_ssl: m.check_ssl,
        is_public: m.is_public,
        is_paused: m.is_paused,
        has_custom_headers: Boolean(m.request_headers),
      };
      if (includeSecrets) {
        if (m.type === "heartbeat" && m.ping_token) base.ping_token = m.ping_token;
        if (m.request_headers) {
          const plain = await decryptMonitorHeaders(c.env, m.id, m.request_headers);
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

  const payload = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    includes_secrets: includeSecrets,
    settings,
    monitors,
    alert_channels,
    custom_themes,
  };

  if (download) {
    c.header("Content-Disposition", 'attachment; filename="toudai-config.json"');
  }
  return c.json(payload);
});

const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB

async function readTextWithLimit(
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

adminSettingsRoutes.post("/api/admin/config/import", async (c) => {
  const bodyRead = await readTextWithLimit(c.req.raw, MAX_IMPORT_BYTES);
  if (!bodyRead.ok) {
    return c.json({ error: bodyRead.error }, 413);
  }
  const normalized = normalizeImportPayload(bodyRead.text, c.req.query("format"));
  if (!normalized.ok) {
    return c.json({ error: normalized.error }, 400);
  }
  const body = normalized.payload;
  const sourceFormat = normalized.source_format;
  const skipped = body.skipped;

  const now = Date.now();
  const minInterval = getMinIntervalSec(c.env);
  const imported = { monitors: 0, alert_channels: 0, custom_themes: 0, settings: 0 };

  if (body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)) {
    for (const [k, v] of Object.entries(body.settings as Record<string, unknown>)) {
      if (!EXPORTABLE_SETTING_KEYS.has(k)) continue;
      const val = String(v ?? "").trim();
      if (k === "brand_logo_url" && val) {
        const check = validateExternalUrl(val);
        if (!check.ok) return c.json({ error: `Invalid brand_logo_url: ${check.error}` }, 400);
      }
      await c.env.DB.prepare(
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
      if (!check.ok) return c.json({ error: `Invalid custom theme: ${check.error}` }, 400);
      const id = (typeof rec.id === "string" && rec.id.trim()) || check.theme.id || slugifyThemeId(check.theme.name);
      await c.env.DB.prepare(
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
      if (!name || name.length > 80) return c.json({ error: `Invalid alert channel name "${name}".` }, 400);
      const rawType = String(rec.type ?? "generic").toLowerCase();
      const type: AlertChannelType = ALLOWED_ALERT_TYPES.includes(rawType as AlertChannelType)
        ? (rawType as AlertChannelType)
        : "generic";
      const check = validateExternalUrl(String(rec.url ?? ""));
      if (!check.ok) return c.json({ error: `Invalid alert channel URL for "${name}": ${check.error}` }, 400);
      if (type === "telegram" && !check.url.searchParams.get("chat_id")?.trim()) {
        return c.json({ error: `Telegram channel "${name}" is missing ?chat_id=...` }, 400);
      }
      const id = typeof rec.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(rec.id) ? rec.id : generateToken(8);
      const isEnabled = rec.is_enabled === 0 || rec.is_enabled === false ? 0 : 1;
      await c.env.DB.prepare(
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
      if (!name || name.length > 100) return c.json({ error: `Invalid monitor name "${name}".` }, 400);
      const type = rec.type === "heartbeat" ? "heartbeat" : "http";
      const id = typeof rec.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(rec.id) ? rec.id : generateToken(8);

      let url: string | null = null;
      let expectedBody: string | null = null;
      let encryptedHeaders: string | null | undefined;
      if (type === "http") {
        const check = validateExternalUrl(String(rec.url ?? ""));
        if (!check.ok) return c.json({ error: `Invalid monitor URL for "${name}": ${check.error}` }, 400);
        url = check.url.toString();
        const bodyCheck = validateExpectedBody(rec.expected_body);
        if (!bodyCheck.ok) return c.json({ error: `Invalid expected_body for "${name}": ${bodyCheck.error}` }, 400);
        expectedBody = bodyCheck.value;
        if (rec.request_headers !== undefined && rec.request_headers !== null) {
          const hCheck = validateRequestHeaders(rec.request_headers);
          if (!hCheck.ok) return c.json({ error: `Invalid headers for "${name}": ${hCheck.error}` }, 400);
          encryptedHeaders = await encryptMonitorHeaders(c.env, id, hCheck.json);
        }
      }

      const expectedStatus = Math.min(Math.max(Number(rec.expected_status ?? 200), 100), 599);
      const timeoutMs = Math.min(Math.max(Number(rec.timeout_ms ?? 8000), 1000), 25000);
      const intervalSec = Math.min(Math.max(Number(rec.interval_sec ?? 60), minInterval), 86400);
      const graceSec = Math.min(Math.max(Number(rec.grace_sec ?? 60), 0), 86400);
      const failureThreshold = Math.min(Math.max(Math.round(Number(rec.failure_threshold ?? 2) || 2), 1), 10);
      const checkSsl = type === "http" && rec.check_ssl !== 0 && rec.check_ssl !== false ? 1 : 0;
      const isPublic = rec.is_public === 0 || rec.is_public === false ? 0 : 1;
      const isPaused = rec.is_paused === 1 || rec.is_paused === true ? 1 : 0;
      const pingToken =
        type === "heartbeat"
          ? typeof rec.ping_token === "string" && rec.ping_token.trim()
            ? rec.ping_token.trim()
            : generateToken(16)
          : null;

      const existing = await c.env.DB.prepare("SELECT id FROM monitors WHERE id = ?").bind(id).first<{ id: string }>();
      if (existing) {
        const hdrSql = encryptedHeaders !== undefined ? ", request_headers = ?" : "";
        const params: unknown[] = [
          name,
          url,
          expectedStatus,
          expectedBody,
          timeoutMs,
          intervalSec,
          graceSec,
          failureThreshold,
          checkSsl,
          isPublic,
          isPaused,
          now,
        ];
        if (encryptedHeaders !== undefined) params.push(encryptedHeaders);
        params.push(id);
        await c.env.DB.prepare(
          `UPDATE monitors SET name = ?, url = ?, expected_status = ?, expected_body = ?, timeout_ms = ?,
           interval_sec = ?, grace_sec = ?, failure_threshold = ?, check_ssl = ?, is_public = ?, is_paused = ?,
           updated_at = ?${hdrSql} WHERE id = ?`,
        )
          .bind(...params)
          .run();
      } else {
        await c.env.DB.prepare(
          `INSERT INTO monitors
           (id, name, type, url, method, expected_status, expected_body, request_headers, timeout_ms, interval_sec,
            grace_sec, failure_threshold, consecutive_failures, ping_token, check_ssl, is_public, is_paused, status,
            created_at, updated_at)
           VALUES (?, ?, ?, ?, 'GET', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'pending', ?, ?)`,
        )
          .bind(
            id,
            name,
            type,
            url,
            expectedStatus,
            expectedBody,
            encryptedHeaders ?? null,
            timeoutMs,
            intervalSec,
            graceSec,
            failureThreshold,
            pingToken,
            checkSsl,
            isPublic,
            isPaused,
            now,
            now,
          )
          .run();
      }
      imported.monitors++;
    }
  }

  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true, source_format: sourceFormat, imported, skipped });
});
