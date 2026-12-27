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

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
