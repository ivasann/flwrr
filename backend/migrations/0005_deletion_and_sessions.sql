-- Additive migration 0005: resumable account deletion tracking and absolute session lifetime.
-- Does NOT modify, drop, or delete any existing user or journal data.

ALTER TABLE sessions ADD COLUMN created_at INTEGER;

-- Intentionally has no FK to users and stores no PII so completion state survives deletion.
CREATE TABLE IF NOT EXISTS account_deletions (
    user_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'purging_blobs', 'completed')),
    pending_r2_keys TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(pending_r2_keys)),
    requested_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
);
