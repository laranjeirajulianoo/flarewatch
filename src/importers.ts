/**
 * Pure-TypeScript config importers for migrating from Uptime Kuma (JSON backup)
 * and Upptime (.upptimerc.yml) into Toudai's native schema_version: 1 format.
 */

type ImportSourceFormat = "toudai" | "uptime-kuma" | "upptime";

export interface ToudaiConfigPayload {
  schema_version: 1;
  settings: Record<string, string>;
  monitors: Array<Record<string, unknown>>;
  alert_channels: Array<Record<string, unknown>>;
  custom_themes: Array<Record<string, unknown>>;
  skipped: string[];
}

export interface NormalizedImport {
  ok: true;
  source_format: ImportSourceFormat;
  payload: ToudaiConfigPayload;
}

export interface NormalizedImportError {
  ok: false;
  error: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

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

function unquoteYaml(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function stripYamlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseFirstStatusCode(raw: string): number {
  const cleaned = unquoteYaml(raw).replace(/^\[|\]$/g, "");
  const first = cleaned.split(",")[0]?.trim() ?? "";
  const num = Number.parseInt(first, 10);
  if (Number.isFinite(num) && num >= 100 && num <= 599) return num;
  return 200;
}

interface UpptimeSiteDraft {
  name?: string;
  url?: string;
  method?: string;
  expectedStatusCodes?: number[];
  maxResponseTime?: number;
  check?: string;
}

/**
 * Converts an Upptime `.upptimerc.yml` config into a Toudai schema_version: 1 payload.
 * Uses a focused line-based parser so zero runtime YAML dependencies are required.
 */
export function convertUpptimeConfig(yamlText: string): ToudaiConfigPayload {
  const settings: Record<string, string> = {};
  const monitors: Array<Record<string, unknown>> = [];
  const skipped: string[] = [];
  const sites: UpptimeSiteDraft[] = [];

  let section: "none" | "sites" | "status-website" = "none";
  let currentSite: UpptimeSiteDraft | null = null;
  let inExpectedStatusList = false;

  const commitSite = () => {
    if (currentSite) {
      sites.push(currentSite);
      currentSite = null;
    }
    inExpectedStatusList = false;
  };

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const line = stripYamlComment(rawLine).trimEnd();
    if (!line.trim()) continue;

    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (indent === 0 && !trimmed.startsWith("-")) {
      commitSite();
      if (trimmed.startsWith("sites:")) section = "sites";
      else if (trimmed.startsWith("status-website:")) section = "status-website";
      else section = "none";
      continue;
    }

    if (section === "status-website") {
      if (trimmed.startsWith("name:")) {
        const title = unquoteYaml(trimmed.slice("name:".length));
        if (title) settings.site_title = title.slice(0, 60);
      }
      continue;
    }

    if (section !== "sites") continue;

    if (trimmed.startsWith("- ")) {
      const rest = trimmed.slice(2).trim();
      if (inExpectedStatusList && currentSite && !rest.includes(":")) {
        const code = Number.parseInt(unquoteYaml(rest), 10);
        if (Number.isFinite(code) && code >= 100 && code <= 599) {
          currentSite.expectedStatusCodes = currentSite.expectedStatusCodes ?? [];
          currentSite.expectedStatusCodes.push(code);
        }
        continue;
      }
      commitSite();
      currentSite = {};
      if (rest.startsWith("name:")) currentSite.name = unquoteYaml(rest.slice("name:".length));
      else if (rest.startsWith("url:")) currentSite.url = unquoteYaml(rest.slice("url:".length));
      else if (rest.startsWith("method:")) currentSite.method = unquoteYaml(rest.slice("method:".length)).toUpperCase();
      else if (rest.startsWith("check:")) currentSite.check = unquoteYaml(rest.slice("check:".length)).toLowerCase();
      continue;
    }

    if (!currentSite) continue;

    if (trimmed.startsWith("name:")) {
      inExpectedStatusList = false;
      currentSite.name = unquoteYaml(trimmed.slice("name:".length));
    } else if (trimmed.startsWith("url:")) {
      inExpectedStatusList = false;
      currentSite.url = unquoteYaml(trimmed.slice("url:".length));
    } else if (trimmed.startsWith("method:")) {
      inExpectedStatusList = false;
      currentSite.method = unquoteYaml(trimmed.slice("method:".length)).toUpperCase();
    } else if (trimmed.startsWith("check:")) {
      inExpectedStatusList = false;
      currentSite.check = unquoteYaml(trimmed.slice("check:".length)).toLowerCase();
    } else if (trimmed.startsWith("maxResponseTime:")) {
      inExpectedStatusList = false;
      const val = Number(unquoteYaml(trimmed.slice("maxResponseTime:".length)));
      if (Number.isFinite(val) && val > 0) currentSite.maxResponseTime = Math.round(val);
    } else if (trimmed.startsWith("expectedStatusCodes:")) {
      const rest = trimmed.slice("expectedStatusCodes:".length).trim();
      if (rest) {
        inExpectedStatusList = false;
        currentSite.expectedStatusCodes = [parseFirstStatusCode(rest)];
      } else {
        inExpectedStatusList = true;
      }
    }
  }
  commitSite();

  for (const s of sites) {
    const name = (s.name ?? "").trim();
    if (!name) {
      skipped.push("site (missing name)");
      continue;
    }
    if (s.check && s.check !== "http" && s.check !== "https") {
      skipped.push(`site "${name}" (unsupported check: ${s.check})`);
      continue;
    }
    const url = (s.url ?? "").trim();
    if (!url) {
      skipped.push(`site "${name}" (missing url)`);
      continue;
    }
    const mon: Record<string, unknown> = {
      name: name.slice(0, 100),
      type: "http",
      url,
      method: s.method || "GET",
      expected_status: s.expectedStatusCodes?.[0] ?? 200,
      expected_body: null,
      interval_sec: 60,
      grace_sec: 60,
      failure_threshold: 2,
      check_ssl: url.startsWith("https://") ? 1 : 0,
      is_public: 1,
      is_paused: 0,
    };
    if (s.maxResponseTime) {
      mon.timeout_ms = Math.min(Math.max(s.maxResponseTime, 1000), 25000);
    }
    monitors.push(mon);
  }

  return {
    schema_version: 1,
    settings,
    monitors,
    alert_channels: [],
    custom_themes: [],
    skipped,
  };
}

/**
 * Auto-detects native Toudai JSON (schema_version: 1), Uptime Kuma JSON backup
 * (`monitorList`), or Upptime `.upptimerc.yml` (`sites:`), and normalizes it.
 */
export function normalizeImportPayload(rawBody: string, format?: string): NormalizedImport | NormalizedImportError {
  const trimmed = rawBody.trim();
  if (!trimmed) return { ok: false, error: "Import payload is empty." };

  const hint = (format ?? "").trim().toLowerCase();
  if (hint === "upptime") {
    const payload = convertUpptimeConfig(trimmed);
    if (payload.monitors.length === 0 && payload.skipped.length === 0) {
      return { ok: false, error: "No sites found in Upptime YAML config." };
    }
    return { ok: true, source_format: "upptime", payload };
  }

  let parsed: unknown = null;
  let isJson = false;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      parsed = JSON.parse(trimmed);
      isJson = true;
    } catch {
      return { ok: false, error: "Invalid JSON payload." };
    }
  }

  if (isJson) {
    const obj = asRecord(parsed);
    if (!obj) return { ok: false, error: "Import JSON must be an object." };

    if (obj.format === "upptime" && typeof obj.content === "string") {
      const payload = convertUpptimeConfig(obj.content);
      if (payload.monitors.length === 0 && payload.skipped.length === 0) {
        return { ok: false, error: "No sites found in Upptime YAML config." };
      }
      return { ok: true, source_format: "upptime", payload };
    }

    if (hint === "uptime-kuma" || Array.isArray(obj.monitorList)) {
      if (!Array.isArray(obj.monitorList)) {
        return { ok: false, error: "Uptime Kuma backup JSON must include a monitorList array." };
      }
      return { ok: true, source_format: "uptime-kuma", payload: convertUptimeKumaBackup(obj) };
    }

    if (obj.schema_version === 1) {
      return {
        ok: true,
        source_format: "toudai",
        payload: {
          schema_version: 1,
          settings: (asRecord(obj.settings) as Record<string, string>) ?? {},
          monitors: Array.isArray(obj.monitors) ? (obj.monitors as Array<Record<string, unknown>>) : [],
          alert_channels: Array.isArray(obj.alert_channels)
            ? (obj.alert_channels as Array<Record<string, unknown>>)
            : [],
          custom_themes: Array.isArray(obj.custom_themes) ? (obj.custom_themes as Array<Record<string, unknown>>) : [],
          skipped: [],
        },
      };
    }

    return {
      ok: false,
      error: "Unrecognized JSON format. Expected Toudai (schema_version: 1), Uptime Kuma backup (monitorList), or Upptime YAML.",
    };
  }

  if (/^sites\s*:/m.test(trimmed)) {
    return { ok: true, source_format: "upptime", payload: convertUpptimeConfig(trimmed) };
  }

  return {
    ok: false,
    error: "Invalid config payload. Expected Toudai JSON (schema_version: 1), Uptime Kuma backup JSON, or Upptime .upptimerc.yml.",
  };
}
