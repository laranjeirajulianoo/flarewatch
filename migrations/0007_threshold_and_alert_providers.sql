-- Add anti-flapping failure threshold tracking to monitors and Telegram/ntfy providers to alert_channels

ALTER TABLE monitors ADD COLUMN failure_threshold INTEGER NOT NULL DEFAULT 2;
ALTER TABLE monitors ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0;

CREATE TABLE alert_channels_v2 (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('discord', 'slack', 'telegram', 'ntfy', 'generic')),
  url TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO alert_channels_v2 (id, name, type, url, is_enabled, created_at, updated_at)
SELECT id, name, type, url, is_enabled, created_at, updated_at FROM alert_channels;

DROP TABLE alert_channels;
ALTER TABLE alert_channels_v2 RENAME TO alert_channels;
CREATE INDEX IF NOT EXISTS idx_alert_channels_enabled ON alert_channels(is_enabled, created_at DESC);
