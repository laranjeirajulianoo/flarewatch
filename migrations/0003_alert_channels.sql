-- Multiple alert channels (Discord, Slack, Generic JSON webhooks)

CREATE TABLE IF NOT EXISTS alert_channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('discord', 'slack', 'generic')),
  url TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alert_channels_enabled ON alert_channels(is_enabled, created_at DESC);
