import { asRecord, type NormalizedImport, type NormalizedImportError } from "./domain/importers/types.js";
import { convertUpptimeConfig } from "./domain/importers/upptime.js";
import { convertUptimeKumaBackup } from "./domain/importers/uptime-kuma.js";

export { convertUpptimeConfig, convertUptimeKumaBackup };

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
