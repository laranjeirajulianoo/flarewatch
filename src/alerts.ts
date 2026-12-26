import { escapeHtml, validateExternalUrl } from "./security.js";
import type { AlertEvent, Env } from "./types.js";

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
    recovered: 0x15803d,
    ssl_expiring: 0xb45309,
    test: 0x14534b,
  };
  const titleMap: Record<AlertEvent["event"], string> = {
    down: `[DOWN] ${evt.monitorName}`,
    recovered: `[RECOVERED] ${evt.monitorName}`,
    ssl_expiring: `[SSL EXPIRING] ${evt.monitorName}`,
    test: `[TEST] FlareWatch Alert`,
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
    username: "FlareWatch",
    embeds: [
      {
        title: titleMap[evt.event],
        color: colorMap[evt.event],
        fields,
        timestamp: new Date(evt.timestampMs).toISOString(),
        footer: { text: "FlareWatch • Cloudflare Workers" },
      },
    ],
  };
}

function buildSlackPayload(evt: AlertEvent): Record<string, unknown> {
  const colorMap: Record<AlertEvent["event"], string> = {
    down: "#c82829",
    recovered: "#15803d",
    ssl_expiring: "#b45309",
    test: "#14534b",
  };
  const labelMap: Record<AlertEvent["event"], string> = {
    down: "DOWN",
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
        footer: "FlareWatch",
        ts: Math.floor(evt.timestampMs / 1000),
      },
    ],
  };
}

function formatEventTag(event: AlertEvent["event"]): string {
  if (event === "down") return "DOWN";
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
    source: "flarewatch",
    ...evt,
    timestamp: new Date(evt.timestampMs).toISOString(),
  };
}

async function postJson(url: string, body: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const check = validateExternalUrl(url);
  if (!check.ok) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(check.url.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "FlareWatch/0.2" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function postTelegram(url: string, evt: AlertEvent, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const check = validateExternalUrl(url);
  if (!check.ok) return false;
  const parsed = check.url;
  const chatId = parsed.searchParams.get("chat_id")?.trim();
  if (!chatId) return false;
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

async function postNtfy(url: string, evt: AlertEvent, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const check = validateExternalUrl(url);
  if (!check.ok) return false;
  const tag = formatEventTag(evt.event);
  const priority = evt.event === "down" ? "high" : evt.event === "test" ? "low" : "default";
  const ntfyTags =
    evt.event === "down"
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(check.url.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        Title: `[${tag}] ${evt.monitorName}`.slice(0, 120),
        Priority: priority,
        Tags: ntfyTags,
        "User-Agent": "FlareWatch/0.2",
      },
      body: lines.join("\n"),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendToChannel(
  channel: Pick<AlertChannelRow, "type" | "url">,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (channel.type === "telegram") return postTelegram(channel.url, evt, fetchImpl);
  if (channel.type === "ntfy") return postNtfy(channel.url, evt, fetchImpl);
  return postJson(channel.url, buildChannelPayload(channel.type, evt), fetchImpl);
}

export async function dispatchAlert(
  env: Env,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<{ sent: number; failed: number }> {
  const channels: Array<Pick<AlertChannelRow, "type" | "url">> = [];

  try {
    const { results } = await env.DB.prepare(
      "SELECT type, url FROM alert_channels WHERE is_enabled = 1 ORDER BY created_at ASC LIMIT 20",
    ).all<Pick<AlertChannelRow, "type" | "url">>();
    channels.push(...results);
  } catch {
    // Table may not exist yet before migration 0003; fall back to env vars
  }

  if (channels.length === 0) {
    if (env.DISCORD_WEBHOOK_URL?.trim()) {
      channels.push({ type: "discord", url: env.DISCORD_WEBHOOK_URL.trim() });
    }
    if (env.GENERIC_WEBHOOK_URL?.trim()) {
      channels.push({ type: "generic", url: env.GENERIC_WEBHOOK_URL.trim() });
    }
  }

  if (channels.length === 0) return { sent: 0, failed: 0 };

  const outcomes = await Promise.all(channels.map((ch) => sendToChannel(ch, evt, fetchImpl)));
  const sent = outcomes.filter(Boolean).length;
  return { sent, failed: outcomes.length - sent };
}
