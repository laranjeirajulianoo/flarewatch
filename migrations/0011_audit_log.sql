-- Admin audit log: who changed what (single shared admin token, so this records
-- the action, not a user identity). Detail is minimal and secret-free by
-- construction: callers pass names/ids/flags only, never tokens or webhook URLs.

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  detail TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log(ts DESC, id DESC);
