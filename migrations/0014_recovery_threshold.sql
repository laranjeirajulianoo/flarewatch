-- Add symmetric recovery debounce threshold and streak counter for anti-flapping.
-- Default recovery_threshold = 1 preserves existing immediate-recovery behavior while allowing 1..10 per monitor.
ALTER TABLE monitors ADD COLUMN recovery_threshold INTEGER NOT NULL DEFAULT 1;
ALTER TABLE monitors ADD COLUMN consecutive_successes INTEGER NOT NULL DEFAULT 0;
