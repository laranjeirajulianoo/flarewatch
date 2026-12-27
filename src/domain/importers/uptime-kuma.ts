import { asRecord, type ToudaiConfigPayload } from "./types.js";

function parseKumaNotificationConfig(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      return asRecord(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  return asRecord(raw);
}

/**
 * Converts an Uptime Kuma exported JSON backup (`{ monitorList, notificationList }`)
 * into a Toudai schema_version: 1 config payload.
 */
export function convertUptimeKumaBackup(raw: unknown): ToudaiConfigPayload {
  const root = asRecord(raw);
  const monitorList = Array.isArray(root?.monitorList) ? root.monitorList : [];
  const notificationList = Array.isArray(root?.notificationList) ? root.notificationList : [];

  const monitors: Array<Record<string, unknown>> = [];
  const alert_channels: Array<Record<string, unknown>> = [];
  const skipped: string[] = [];

  for (const item of monitorList) {
    const m = asRecord(item);
    if (!m) continue;
    const name = String(m.name ?? "").trim();
    const type = String(m.type ?? "").trim().toLowerCase();
    if (!name) {
      skipped.push(`monitor (missing name, type=${type || "unknown"})`);
      continue;
    }

    const intervalRaw = Number(m.interval ?? 60);
    const interval_sec = Number.isFinite(intervalRaw) && intervalRaw > 0 ? Math.round(intervalRaw) : 60;
    const maxRetries = Number(m.maxretries ?? 1);
    const failure_threshold = Math.min(Math.max(Number.isFinite(maxRetries) ? Math.round(maxRetries) + 1 : 2, 1), 10);
    const is_paused = m.active === false || m.active === 0 ? 1 : 0;

    if (type === "http" || type === "keyword" || type === "json-query") {
      const url = String(m.url ?? "").trim();
      if (!url) {
        skipped.push(`monitor "${name}" (missing URL)`);
        continue;
      }
      const method = String(m.method ?? "GET").trim().toUpperCase() || "GET";
      const keyword = type === "keyword" ? String(m.keyword ?? "").trim() : "";
      const ignoreTls = m.ignoreTls === true || m.ignoreTls === 1;
      const mon: Record<string, unknown> = {
        name: name.slice(0, 100),
        type: "http",
        url,
        method,
        expected_status: 200,
        expected_body: keyword ? keyword.slice(0, 256) : null,
        interval_sec,
        grace_sec: 60,
        failure_threshold,
        check_ssl: ignoreTls ? 0 : 1,
        is_public: 1,
        is_paused,
      };
      if (typeof m.timeout === "number" && Number.isFinite(m.timeout) && m.timeout > 0) {
        mon.timeout_ms = Math.min(Math.max(Math.round(m.timeout * 1000), 1000), 25000);
      }
      monitors.push(mon);
    } else if (type === "push") {
      monitors.push({
        name: name.slice(0, 100),
        type: "heartbeat",
        interval_sec,
        grace_sec: 60,
        failure_threshold,
        is_public: 1,
        is_paused,
      });
    } else {
      skipped.push(`monitor "${name}" (unsupported type: ${type || "unknown"})`);
    }
  }

  for (const item of notificationList) {
    const n = asRecord(item);
    if (!n) continue;
    const label = String(n.name ?? "Imported alert").trim().slice(0, 80) || "Imported alert";
    const cfg = parseKumaNotificationConfig(n.config) ?? n;
    const notifType = String(cfg.type ?? n.type ?? "").trim().toLowerCase();
    const is_enabled = n.active === false || n.active === 0 ? 0 : 1;

    if (notifType === "discord" && typeof cfg.discordWebhookUrl === "string" && cfg.discordWebhookUrl.trim()) {
      alert_channels.push({ name: label, type: "discord", url: cfg.discordWebhookUrl.trim(), is_enabled });
    } else if (notifType === "slack" && typeof cfg.slackwebhookURL === "string" && cfg.slackwebhookURL.trim()) {
      alert_channels.push({ name: label, type: "slack", url: cfg.slackwebhookURL.trim(), is_enabled });
    } else if (
      notifType === "telegram" &&
      typeof cfg.telegramBotToken === "string" &&
      cfg.telegramBotToken.trim() &&
      cfg.telegramChatID != null &&
      String(cfg.telegramChatID).trim()
    ) {
      const token = cfg.telegramBotToken.trim();
      const chatId = encodeURIComponent(String(cfg.telegramChatID).trim());
      alert_channels.push({
        name: label,
        type: "telegram",
        url: `https://api.telegram.org/bot${token}/sendMessage?chat_id=${chatId}`,
        is_enabled,
      });
    } else if (
      notifType === "ntfy" &&
      typeof cfg.ntfyserverurl === "string" &&
      cfg.ntfyserverurl.trim() &&
      typeof cfg.ntfytopic === "string" &&
      cfg.ntfytopic.trim()
    ) {
      const base = cfg.ntfyserverurl.trim().replace(/\/+$/, "");
      const topic = cfg.ntfytopic.trim().replace(/^\/+/, "");
      alert_channels.push({ name: label, type: "ntfy", url: `${base}/${topic}`, is_enabled });
    } else if (notifType === "webhook" && typeof cfg.webhookURL === "string" && cfg.webhookURL.trim()) {
      alert_channels.push({ name: label, type: "generic", url: cfg.webhookURL.trim(), is_enabled });
    } else {
      skipped.push(`notification "${label}" (unsupported provider: ${notifType || "unknown"})`);
    }
  }

  return {
    schema_version: 1,
    settings: {},
    monitors,
    alert_channels,
    custom_themes: [],
    skipped,
  };
}
