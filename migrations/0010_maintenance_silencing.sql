-- Temporary alert silencing / maintenance window per monitor (epoch ms).
-- While silenced_until > now, checks still run and log, but downtime alerts and
-- incidents are suppressed; if the monitor is still down when the window expires,
-- an incident and DOWN alert fire on the next cron cycle.

ALTER TABLE monitors ADD COLUMN silenced_until INTEGER;
