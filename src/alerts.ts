import { escapeHtml, validateExternalUrl } from "./security.js";
import type { AlertEvent, Env } from "./types.js";
import { TOUDAI_USER_AGENT } from "./version.js";

export type AlertChannelType = "discord" | "slack" | "telegram" | "ntfy" | "generic";

export interface AlertChannelRow {
  id: string;
  name: string;
  type: AlertChannelType;
  url: string;
  is_enabled: number;
  created_at: number;
  updated_at: number;
}

function buildDiscordPayload(evt: AlertEvent): Record<string, unknown> {
  const colorMap: Record<AlertEvent["event"], number> = {
    down: 0xc82829,
    still_down: 0xc82829,
    recovered: 0x15803d,
    ssl_expiring: 0xb45309,
    test: 0x14534b,
  };
  const titleMap: Record<AlertEvent["event"], string> = {
    down: `[DOWN] ${evt.monitorName}`,
    still_down: `[STILL DOWN] ${evt.monitorName}`,
    recovered: `[RECOVERED] ${evt.monitorName}`,
    ssl_expiring: `[SSL EXPIRING] ${evt.monitorName}`,
    test: `[TEST] Toudai Alert`,
  };
  const fields = [
    { name: "Type", value: evt.monitorType.toUpperCase(), inline: true },
    { name: "Target", value: evt.target || "Heartbeat", inline: true },
    { name: "Details", value: evt.reason.slice(0, 500), inline: false },
  ];
  if (evt.latencyMs != null) {
    fields.splice(2, 0, { name: "Latency", value: `${evt.latencyMs} ms`, inline: true });
  }
  return {
    username: "Toudai",
    embeds: [
      {
        title: titleMap[evt.event],
        color: colorMap[evt.event],
        fields,
        timestamp: new Date(evt.timestampMs).toISOString(),
        footer: { text: "Toudai • Cloudflare Workers" },
      },
    ],
  };
}

function buildSlackPayload(evt: AlertEvent): Record<string, unknown> {
  const colorMap: Record<AlertEvent["event"], string> = {
    down: "#c82829",
    still_down: "#c82829",
    recovered: "#15803d",
    ssl_expiring: "#b45309",
    test: "#14534b",
  };
  const labelMap: Record<AlertEvent["event"], string> = {
    down: "DOWN",
    still_down: "STILL DOWN",
    recovered: "RECOVERED",
    ssl_expiring: "SSL EXPIRING",
    test: "TEST ALERT",
  };
  return {
    text: `[${labelMap[evt.event]}] ${evt.monitorName}`,
    attachments: [
      {
        color: colorMap[evt.event],
        fields: [
          { title: "Type", value: evt.monitorType.toUpperCase(), short: true },
          { title: "Target", value: evt.target || "Heartbeat", short: true },
          ...(evt.latencyMs != null ? [{ title: "Latency", value: `${evt.latencyMs} ms`, short: true }] : []),
          { title: "Details", value: evt.reason.slice(0, 500), short: false },
        ],
        footer: "Toudai",
        ts: Math.floor(evt.timestampMs / 1000),
      },
    ],
  };
}

function formatEventTag(event: AlertEvent["event"]): string {
  if (event === "down") return "DOWN";
  if (event === "still_down") return "STILL DOWN";
  if (event === "recovered") return "RECOVERED";
  if (event === "ssl_expiring") return "SSL EXPIRING";
  return "TEST";
}

function buildTelegramText(evt: AlertEvent): string {
  const tag = formatEventTag(evt.event);
  const lines = [
    `<b>[${tag}] ${escapeHtml(evt.monitorName)}</b>`,
    `Type: <code>${escapeHtml(evt.monitorType.toUpperCase())}</code>`,
    `Target: <code>${escapeHtml(evt.target || "Heartbeat")}</code>`,
  ];
  if (evt.latencyMs != null) lines.push(`Latency: <code>${evt.latencyMs} ms</code>`);
  lines.push(`Details: ${escapeHtml(evt.reason.slice(0, 500))}`);
  return lines.join("\n");
}

export function buildChannelPayload(type: AlertChannelType, evt: AlertEvent): Record<string, unknown> {
  if (type === "discord") return buildDiscordPayload(evt);
  if (type === "slack") return buildSlackPayload(evt);
  if (type === "telegram") {
    return {
      text: buildTelegramText(evt),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
  }
  return {
    source: "toudai",
    ...evt,
    timestamp: new Date(evt.timestampMs).toISOString(),
  };
}

export interface DeliveryResult {
  ok: boolean;
  /** Short, log-safe failure reason (never contains the webhook URL). */
  error: string | null;
}

const DELIVERY_TIMEOUT_MS = 5000;

async function postWithTimeout(url: string, init: RequestInit, fetchImpl: typeof fetch): Promise<DeliveryResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { ...init, redirect: "manual", signal: controller.signal });
    if (res.ok) return { ok: true, error: null };
    return { ok: false, error: `Provider responded HTTP ${res.status}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network request failed";
    return {
      ok: false,
      error: msg.toLowerCase().includes("abort") ? `Timed out after ${DELIVERY_TIMEOUT_MS}ms` : msg.slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function postJson(url: string, body: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<DeliveryResult> {
  const check = validateExternalUrl(url);
  if (!check.ok) return { ok: false, error: check.error };
  return postWithTimeout(
    check.url.toString(),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": TOUDAI_USER_AGENT },
      body: JSON.stringify(body),
    },
    fetchImpl,
  );
}

async function postTelegram(url: string, evt: AlertEvent, fetchImpl: typeof fetch = fetch): Promise<DeliveryResult> {
  const check = validateExternalUrl(url);
  if (!check.ok) return { ok: false, error: check.error };
  const parsed = check.url;
  const chatId = parsed.searchParams.get("chat_id")?.trim();
  if (!chatId) return { ok: false, error: "Telegram URL is missing chat_id" };
  parsed.searchParams.delete("chat_id");
  return postJson(
    parsed.toString(),
    {
      chat_id: chatId,
      ...buildChannelPayload("telegram", evt),
    },
    fetchImpl,
  );
}

async function postNtfy(url: string, evt: AlertEvent, fetchImpl: typeof fetch = fetch): Promise<DeliveryResult> {
  const check = validateExternalUrl(url);
  if (!check.ok) return { ok: false, error: check.error };
  const tag = formatEventTag(evt.event);
  const isDown = evt.event === "down" || evt.event === "still_down";
  const priority = isDown ? "high" : evt.event === "test" ? "low" : "default";
  const ntfyTags = isDown
    ? "rotating_light"
    : evt.event === "recovered"
      ? "white_check_mark"
      : evt.event === "ssl_expiring"
        ? "warning"
        : "bell";
  const lines = [
    `Type: ${evt.monitorType.toUpperCase()}`,
    `Target: ${evt.target || "Heartbeat"}`,
    ...(evt.latencyMs != null ? [`Latency: ${evt.latencyMs} ms`] : []),
    `Details: ${evt.reason.slice(0, 500)}`,
  ];
  return postWithTimeout(
    check.url.toString(),
    {
      method: "POST",
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        Title: `[${tag}] ${evt.monitorName}`.slice(0, 120),
        Priority: priority,
        Tags: ntfyTags,
        "User-Agent": TOUDAI_USER_AGENT,
      },
      body: lines.join("\n"),
    },
    fetchImpl,
  );
}

/** Delivers one alert to one channel and reports why it failed, so the queue can retry. */
export async function deliverToChannel(
  channel: Pick<AlertChannelRow, "type" | "url">,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<DeliveryResult> {
  if (channel.type === "telegram") return postTelegram(channel.url, evt, fetchImpl);
  if (channel.type === "ntfy") return postNtfy(channel.url, evt, fetchImpl);
  return postJson(channel.url, buildChannelPayload(channel.type, evt), fetchImpl);
}

export async function sendToChannel(
  channel: Pick<AlertChannelRow, "type" | "url">,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  return (await deliverToChannel(channel, evt, fetchImpl)).ok;
}

/** A channel reference that can be re-resolved at retry time (DB row id or `env:<type>`). */
export interface ResolvedChannel {
  ref: string;
  type: AlertChannelType;
  url: string;
}

const ENV_CHANNEL_PREFIX = "env:";

function envFallbackChannels(env: Pick<Env, "DISCORD_WEBHOOK_URL" | "GENERIC_WEBHOOK_URL">): ResolvedChannel[] {
  const out: ResolvedChannel[] = [];
  if (env.DISCORD_WEBHOOK_URL?.trim()) {
    out.push({ ref: `${ENV_CHANNEL_PREFIX}discord`, type: "discord", url: env.DISCORD_WEBHOOK_URL.trim() });
  }
  if (env.GENERIC_WEBHOOK_URL?.trim()) {
    out.push({ ref: `${ENV_CHANNEL_PREFIX}generic`, type: "generic", url: env.GENERIC_WEBHOOK_URL.trim() });
  }
  return out;
}

/** Enabled DB channels, or the env-var webhooks when no DB channel exists. */
export async function listActiveChannels(env: Env): Promise<ResolvedChannel[]> {
  let rows: Array<Pick<AlertChannelRow, "id" | "type" | "url">> = [];
  try {
    const { results } = await env.DB.prepare(
      "SELECT id, type, url FROM alert_channels WHERE is_enabled = 1 ORDER BY created_at ASC LIMIT 20",
    ).all<Pick<AlertChannelRow, "id" | "type" | "url">>();
    rows = results;
  } catch {
    // Table may not exist yet before migration 0003; fall back to env vars
  }
  if (rows.length > 0) return rows.map((r) => ({ ref: r.id, type: r.type, url: r.url }));
  return envFallbackChannels(env);
}

/** Re-resolves a channel reference at delivery time; null when it was deleted or disabled. */
export async function resolveChannelRef(env: Env, ref: string): Promise<ResolvedChannel | null> {
  if (ref.startsWith(ENV_CHANNEL_PREFIX)) {
    return envFallbackChannels(env).find((c) => c.ref === ref) ?? null;
  }
  const row = await env.DB.prepare("SELECT id, type, url, is_enabled FROM alert_channels WHERE id = ?")
    .bind(ref)
    .first<Pick<AlertChannelRow, "id" | "type" | "url" | "is_enabled">>();
  if (row?.is_enabled !== 1) return null;
  return { ref: row.id, type: row.type, url: row.url };
}

/**
 * Fire-and-report delivery without persistence. Only used for manual test alerts;
 * monitor alerts go through the persisted queue in alert-queue.ts.
 */
export async function dispatchAlert(
  env: Env,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: number; failed: number }> {
  const channels = await listActiveChannels(env);
  if (channels.length === 0) return { sent: 0, failed: 0 };
  const outcomes = await Promise.all(channels.map((ch) => deliverToChannel(ch, evt, fetchImpl)));
  const sent = outcomes.filter((o) => o.ok).length;
  return { sent, failed: outcomes.length - sent };
}
