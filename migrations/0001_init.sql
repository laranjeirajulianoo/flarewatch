-- FlareWatch D1 Schema (v1)

CREATE TABLE IF NOT EXISTS monitors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('http', 'heartbeat')),
  url TEXT,
  method TEXT NOT NULL DEFAULT 'GET',
  expected_status INTEGER NOT NULL DEFAULT 200,
  timeout_ms INTEGER NOT NULL DEFAULT 8000,
  interval_sec INTEGER NOT NULL DEFAULT 60,
  grace_sec INTEGER NOT NULL DEFAULT 60,
  ping_token TEXT UNIQUE,
  check_ssl INTEGER NOT NULL DEFAULT 1,
  ssl_expires_at INTEGER,
  ssl_last_checked_at INTEGER,
  ssl_alerted INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  is_paused INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'up', 'down')),
  last_checked_at INTEGER,
  last_ping_at INTEGER,
  last_latency_ms INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monitors_type_paused ON monitors(type, is_paused, last_checked_at);
CREATE INDEX IF NOT EXISTS idx_monitors_ping_token ON monitors(ping_token);

CREATE TABLE IF NOT EXISTS check_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('up', 'down')),
  status_code INTEGER,
  latency_ms INTEGER,
  error TEXT,
  checked_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_check_logs_monitor_time ON check_logs(monitor_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('downtime', 'ssl_expiring')),
  started_at INTEGER NOT NULL,
  resolved_at INTEGER,
  reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_incidents_monitor_open ON incidents(monitor_id, resolved_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
