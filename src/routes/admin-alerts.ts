import { Hono } from "hono";
import { type AlertChannelRow, type AlertChannelType, dispatchAlert, sendToChannel } from "../alerts.js";
import { generateToken, validateExternalUrl } from "../security.js";
import type { Env } from "../types.js";

export const adminAlertRoutes = new Hono<{ Bindings: Env }>();

adminAlertRoutes.get("/api/admin/alerts", async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      "SELECT * FROM alert_channels ORDER BY created_at DESC",
    ).all<AlertChannelRow>();
    return c.json({ channels: results });
  } catch {
    return c.json({ channels: [] });
  }
});

adminAlertRoutes.post("/api/admin/alerts", async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON" }, 400);

  const name = String(body.name ?? "").trim();
  if (!name || name.length > 80) return c.json({ error: "Name must be 1-80 characters." }, 400);

  const rawType = String(body.type ?? "discord").trim().toLowerCase();
  const allowedTypes: AlertChannelType[] = ["discord", "slack", "telegram", "ntfy", "generic"];
  const type: AlertChannelType = allowedTypes.includes(rawType as AlertChannelType)
    ? (rawType as AlertChannelType)
    : "discord";

  const check = validateExternalUrl(String(body.url ?? ""));
  if (!check.ok) return c.json({ error: check.error }, 400);
  if (type === "telegram" && !check.url.searchParams.get("chat_id")?.trim()) {
    return c.json(
      { error: "Telegram URL must include ?chat_id=... (e.g. https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<ID>)." },
      400,
    );
  }

  const id = generateToken(8);
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO alert_channels (id, name, type, url, is_enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
  )
    .bind(id, name, type, check.url.toString(), now, now)
    .run();

  return c.json({ ok: true, id }, 201);
});

adminAlertRoutes.patch("/api/admin/alerts/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: "Invalid JSON" }, 400);
  const enabled = body.is_enabled ? 1 : 0;
  await c.env.DB.prepare("UPDATE alert_channels SET is_enabled = ?, updated_at = ? WHERE id = ?")
    .bind(enabled, Date.now(), id)
    .run();
  return c.json({ ok: true });
});

adminAlertRoutes.delete("/api/admin/alerts/:id", async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM alert_channels WHERE id = ?").bind(id).run();
  return c.json({ ok: true });
});

adminAlertRoutes.post("/api/admin/alerts/:id/test", async (c) => {
  const id = c.req.param("id");
  const ch = await c.env.DB.prepare("SELECT * FROM alert_channels WHERE id = ?")
    .bind(id)
    .first<AlertChannelRow>();
  if (!ch) return c.json({ error: "Alert channel not found" }, 404);
  const sent = await sendToChannel(ch, {
    monitorName: `Test (${ch.name})`,
    monitorType: "http",
    target: c.req.url,
    event: "test",
    reason: "Test alert triggered from FlareWatch Admin.",
    timestampMs: Date.now(),
  });
  return c.json({ ok: sent, sent });
});

adminAlertRoutes.post("/api/admin/test-alert", async (c) => {
  const res = await dispatchAlert(c.env, {
    monitorName: "FlareWatch Test",
    monitorType: "http",
    target: c.req.url,
    event: "test",
    reason: "Webhook test triggered from FlareWatch Admin.",
    timestampMs: Date.now(),
  });
  return c.json({ ok: true, ...res });
});
