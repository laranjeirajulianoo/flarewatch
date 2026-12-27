import { Hono } from "hono";
import {
  exportConfigPayload,
  importConfigPayload,
  MAX_IMPORT_BYTES,
  readTextWithLimit,
} from "../application/config-transfer-service.js";
import { type AuditEntry, recordAudit } from "../audit.js";
import { invalidateStatusCache } from "../cache.js";
import { getMinIntervalSec } from "../checker.js";
import { parsePagination } from "../middleware/auth.js";
import { parseMaxLogoBytes, validateExternalUrl, validateLogoDataUri } from "../security.js";
import { slugifyThemeId, THEME_PRESETS, validateCustomThemeJson } from "../theme.js";
import type { Env } from "../types.js";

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

  const changedKeys = Object.keys(body).filter((k) =>
    [
      "discord_webhook_url",
      "generic_webhook_url",
      "brand_logo_url",
      "brand_logo_data",
      "site_title",
      "hide_admin_link",
      "theme_preset",
      "custom_theme_json",
    ].includes(k),
  );
  if (changedKeys.length > 0) {
    await recordAudit(c.env, "settings.update", "settings", null, changedKeys.join(","));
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

  await recordAudit(c.env, "theme.upsert", "custom_theme", id, check.theme.name);
  return c.json({ ok: true, id: `d1:${id}`, name: check.theme.name }, 201);
});

adminSettingsRoutes.delete("/api/admin/themes/:id", async (c) => {
  const id = c.req.param("id").replace(/^d1:/, "");
  await c.env.DB.prepare("DELETE FROM custom_themes WHERE id = ?").bind(id).run();
  await c.env.DB.prepare("UPDATE settings SET value = 'instrument' WHERE key = 'theme_preset' AND value = ?")
    .bind(`d1:${id}`)
    .run();
  await recordAudit(c.env, "theme.delete", "custom_theme", id);
  invalidateStatusCache(c.env.DB);
  return c.json({ ok: true });
});

adminSettingsRoutes.get("/api/admin/config/export", async (c) => {
  const includeSecrets = c.req.query("include_secrets") === "1";
  const download = c.req.query("download") === "1";
  const payload = await exportConfigPayload(c.env, includeSecrets);
  if (download) {
    c.header("Content-Disposition", 'attachment; filename="toudai-config.json"');
  }
  return c.json(payload);
});

adminSettingsRoutes.post("/api/admin/config/import", async (c) => {
  const bodyRead = await readTextWithLimit(c.req.raw, MAX_IMPORT_BYTES);
  if (!bodyRead.ok) return c.json({ error: bodyRead.error }, 413);
  const result = await importConfigPayload(c.env, bodyRead.text, c.req.query("format"));
  if (!result.ok) return c.json({ error: result.error }, 400);
  await recordAudit(c.env, "config.import", "config", null, c.req.query("format") || "native");
  return c.json(result);
});

adminSettingsRoutes.get("/api/admin/audit-log", async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"), 20);
  const [countRow, rows] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) AS total FROM audit_log").first<{ total: number }>(),
    c.env.DB.prepare(
      "SELECT id, ts, action, target_type, target_id, detail FROM audit_log ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?",
    )
      .bind(limit, offset)
      .all<AuditEntry>(),
  ]);
  const total = Number(countRow?.total ?? 0);
  return c.json({
    entries: rows.results,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});
