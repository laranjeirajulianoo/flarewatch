-- Retention pruning indexes so periodic DELETEs stay O(expired rows) instead of full table scans on D1/SQLite.

-- Prevents full scan of check_logs on DELETE FROM check_logs WHERE checked_at < ?
CREATE INDEX IF NOT EXISTS idx_check_logs_checked_at
  ON check_logs(checked_at);

-- Partial index covers only resolved incidents for retention pruning
CREATE INDEX IF NOT EXISTS idx_incidents_resolved_at
  ON incidents(resolved_at) WHERE resolved_at IS NOT NULL;

-- Partial index covers only finished alert deliveries for retention pruning
CREATE INDEX IF NOT EXISTS idx_alert_deliveries_prune
  ON alert_deliveries(updated_at) WHERE status != 'pending';
