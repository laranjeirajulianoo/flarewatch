-- Persisted alert delivery queue: every monitor alert is stored per channel and retried
-- with exponential backoff until the provider accepts it (or max attempts is reached).

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- alert_channels.id, or 'env:discord' / 'env:generic' for env-var fallback webhooks.
  -- Resolved again on every attempt so URL edits/disables apply and secrets are not duplicated.
  channel_ref TEXT NOT NULL,
  monitor_id TEXT,
  event TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'superseded')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  delivered_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_alert_deliveries_due ON alert_deliveries(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_alert_deliveries_monitor ON alert_deliveries(monitor_id, status);
CREATE INDEX IF NOT EXISTS idx_alert_deliveries_created ON alert_deliveries(created_at DESC);

-- Last time a DOWN / STILL DOWN alert was queued for the monitor (drives periodic re-alerts).
ALTER TABLE monitors ADD COLUMN last_down_alert_at INTEGER;
