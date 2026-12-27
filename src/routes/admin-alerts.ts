import { Hono } from "hono";
import { MAX_DELIVERY_ATTEMPTS, processAlertQueue } from "../alert-queue.js";
import { type AlertChannelRow, type AlertChannelType, dispatchAlert, sendToChannel } from "../alerts.js";
import { recordAudit } from "../audit.js";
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

  await recordAudit(c.env, "channel.create", "alert_channel", id, `${name} (${type})`);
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
  await recordAudit(c.env, enabled ? "channel.enable" : "channel.disable", "alert_channel", id);
  return c.json({ ok: true });
});

adminAlertRoutes.delete("/api/admin/alerts/:id", async (c) => {
  const id = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT name FROM alert_channels WHERE id = ?")
    .bind(id)
    .first<{ name: string }>();
  await c.env.DB.prepare("DELETE FROM alert_channels WHERE id = ?").bind(id).run();
  await recordAudit(c.env, "channel.delete", "alert_channel", id, existing?.name);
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
    reason: "Test alert triggered from Toudai Admin.",
    timestampMs: Date.now(),
  });
  return c.json({ ok: sent, sent });
});

adminAlertRoutes.post("/api/admin/test-alert", async (c) => {
  const res = await dispatchAlert(c.env, {
    monitorName: "Toudai Test",
    monitorType: "http",
    target: c.req.url,
    event: "test",
    reason: "Webhook test triggered from Toudai Admin.",
    timestampMs: Date.now(),
  });
  return c.json({ ok: true, ...res });
});

adminAlertRoutes.get("/api/admin/alert-deliveries", async (c) => {
  const status = (c.req.query("status") || "all").toLowerCase();
  const allowed = new Set(["pending", "sent", "failed", "superseded"]);
  const where = allowed.has(status) ? "WHERE d.status = ?" : "";
  const params = allowed.has(status) ? [status] : [];
  const [rows, counts] = await Promise.all([
    c.env.DB.prepare(
      `SELECT d.id, d.channel_ref, d.monitor_id, d.event, d.status, d.attempts, d.next_attempt_at,
              d.last_error, d.created_at, d.updated_at, d.delivered_at,
              COALESCE(ch.name, d.channel_ref) AS channel_name, m.name AS monitor_name
       FROM alert_deliveries d
       LEFT JOIN alert_channels ch ON ch.id = d.channel_ref
       LEFT JOIN monitors m ON m.id = d.monitor_id
       ${where}
       ORDER BY d.created_at DESC, d.id DESC
       LIMIT 50`,
    )
      .bind(...params)
      .all(),
    c.env.DB.prepare("SELECT status, COUNT(*) AS n FROM alert_deliveries GROUP BY status").all<{
      status: string;
      n: number;
    }>(),
  ]);
  const summary: Record<string, number> = { pending: 0, sent: 0, failed: 0, superseded: 0 };
  for (const r of counts.results) summary[r.status] = Number(r.n);
  return c.json({ deliveries: rows.results, summary, max_attempts: MAX_DELIVERY_ATTEMPTS });
});

adminAlertRoutes.post("/api/admin/alert-deliveries/:id/retry", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid delivery id" }, 400);
  const now = Date.now();
  const res = await c.env.DB.prepare(
    `UPDATE alert_deliveries SET status = 'pending', attempts = 0, next_attempt_at = ?, updated_at = ?
     WHERE id = ? AND status = 'failed'`,
  )
    .bind(now, now, id)
    .run();
  if (Number(res.meta?.changes ?? 0) !== 1) return c.json({ error: "Only failed deliveries can be retried" }, 409);
  await recordAudit(c.env, "delivery.retry", "alert_delivery", String(id));
  const run = await processAlertQueue(c.env, now);
  return c.json({ ok: true, ...run });
});
