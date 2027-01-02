export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  ENCRYPTION_KEY?: string;
  ENCRYPTION_KEY_PREVIOUS?: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  HIDE_ADMIN_LINK?: string;
  BRAND_LOGO_URL?: string;
  MAX_LOGO_KB?: string;
  DISCORD_WEBHOOK_URL?: string;
  GENERIC_WEBHOOK_URL?: string;
  SITE_TITLE?: string;
  MAX_CHECKS_PER_CRON?: string;
  SSL_WARN_DAYS?: string;
  HISTORY_RETENTION_DAYS?: string;
  INCIDENT_RETENTION_DAYS?: string;
  ALERT_REPEAT_MINUTES?: string;
  MIN_INTERVAL_SEC?: string;
  PEER_HEARTBEAT_URL?: string;
  PEER_VERIFY_URL?: string;
  PEER_VERIFY_TOKEN?: string;
  PEER_ALLOWLIST_HOSTS?: string;
  COMPACT_LOG_INTERVAL_SEC?: string;
  /** "1"/"true": reject GET/HEAD heartbeat pings (405); POST only. Default allows GET for compatibility. */
  HEARTBEAT_REQUIRE_POST?: string;
  /** UI locale code from the i18n registry ("en" default, "pt-BR", "es", ...). Unknown values fall back to English. */
  LOCALE?: string;
  /** Runtime-injected TLS peer cert expiry lookup (Node/Docker). Workers omit this and fall back to CT logs. */
  sslLookup?: (hostname: string, port?: number) => Promise<number | null>;
}

type MonitorType = "http" | "heartbeat";
type MonitorStatus = "pending" | "up" | "down";

export interface MonitorRow {
  id: string;
  name: string;
  type: MonitorType;
  url: string | null;
  method: string;
  expected_status: number;
  expected_body?: string | null;
  request_headers?: string | null;
  timeout_ms: number;
  interval_sec: number;
  grace_sec: number;
  failure_threshold?: number;
  consecutive_failures?: number;
  recovery_threshold?: number;
  consecutive_successes?: number;
  last_down_alert_at?: number | null;
  silenced_until?: number | null;
  ping_token: string | null;
  check_ssl: number;
  ssl_expires_at: number | null;
  ssl_last_checked_at: number | null;
  ssl_alerted: number;
  is_public: number;
  is_paused: number;
  status: MonitorStatus;
  last_checked_at: number | null;
  last_ping_at: number | null;
  last_latency_ms: number | null;
  last_error: string | null;
  cf_proxied?: number;
  created_at: number;
  updated_at: number;
}

export interface CheckLogRow {
  id: number;
  monitor_id: string;
  status: "up" | "down";
  status_code: number | null;
  latency_ms: number | null;
  error: string | null;
  checked_at: number;
}

export interface AlertEvent {
  monitorName: string;
  monitorType: MonitorType;
  target: string;
  event: "down" | "still_down" | "recovered" | "ssl_expiring" | "test";
  reason: string;
  latencyMs?: number | null;
  timestampMs: number;
}

export interface ThemeTokens {
  bg: string;
  surface: string;
  surface_subtle: string;
  border: string;
  text: string;
  text_secondary: string;
  accent: string;
  teal: string;
  up: string;
  down: string;
  warn: string;
  radius?: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  mode: "adaptive" | "dark" | "light";
  swatches: [string, string, string, string];
  light?: ThemeTokens;
  dark: ThemeTokens;
}
