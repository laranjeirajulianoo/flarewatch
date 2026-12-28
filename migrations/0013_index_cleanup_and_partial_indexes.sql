-- Index cleanup and partial indexes to cut D1 rows_written and eliminate per-minute full table scans.

-- Redundant prefix of idx_check_logs_covering (monitor_id, checked_at DESC, status, latency_ms)
DROP INDEX IF EXISTS idx_check_logs_monitor_time;

-- Duplicate of sqlite_autoindex_monitors_2 created by monitors.ping_token UNIQUE constraint
DROP INDEX IF EXISTS idx_monitors_ping_token;

-- Partial indexes eliminate per-minute full scans of monitors during cron housekeeping
CREATE INDEX IF NOT EXISTS idx_monitors_silenced_until
  ON monitors(silenced_until) WHERE silenced_until IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_monitors_down_alert
  ON monitors(last_down_alert_at)
  WHERE status = 'down' AND is_paused = 0 AND last_down_alert_at IS NOT NULL;

-- Partial index covers only open incidents for lookup and ongoing counts
CREATE INDEX IF NOT EXISTS idx_incidents_open
  ON incidents(monitor_id, kind) WHERE resolved_at IS NULL;

-- Supports hourly retention pruning of expired login_attempts entries
CREATE INDEX IF NOT EXISTS idx_login_attempts_window
  ON login_attempts(window_start);
