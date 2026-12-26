-- Covering indexes for per-monitor admin metrics, filtered check_logs (Errors only), and monitor-scoped incidents

CREATE INDEX IF NOT EXISTS idx_check_logs_monitor_status_time
  ON check_logs(monitor_id, status, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_incidents_monitor_started
  ON incidents(monitor_id, started_at DESC);
