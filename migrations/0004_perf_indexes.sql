-- Performance covering indexes for hot read paths (/api/status & paginated admin lists)

-- Covering index lets SQLite/D1 satisfy /api/status window-function query from index-only scan
CREATE INDEX IF NOT EXISTS idx_check_logs_covering
  ON check_logs(monitor_id, checked_at DESC, status, latency_ms);

-- Speeds up public status page monitor listing
CREATE INDEX IF NOT EXISTS idx_monitors_public_paused
  ON monitors(is_public, is_paused, created_at ASC);

-- Eliminates temp B-tree sort on paginated /api/admin/incidents
CREATE INDEX IF NOT EXISTS idx_incidents_started_desc
  ON incidents(started_at DESC);
