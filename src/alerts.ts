import { validateExternalUrl } from "./security.js";
import type { AlertEvent, Env } from "./types.js";

export type AlertChannelType = "discord" | "slack" | "generic";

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

export function buildChannelPayload(type: AlertChannelType, evt: AlertEvent): Record<string, unknown> {
  if (type === "discord") return buildDiscordPayload(evt);
  if (type === "slack") return buildSlackPayload(evt);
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

export async function sendToChannel(
  channel: Pick<AlertChannelRow, "type" | "url">,
  evt: AlertEvent,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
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
