-- Additive migration: E2EE key bundles, revision history, sync idempotency,
-- encrypted R2 blob/backup tracking, email OTP, webhook idempotency, rate limits.
-- Does NOT modify or drop existing users, sessions, entries, documents,
-- annotations, preferences, or entitlements rows.

ALTER TABLE entries ADD COLUMN encrypted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN iv TEXT;

CREATE TABLE IF NOT EXISTS user_key_bundles (
    user_id TEXT PRIMARY KEY,
    kdf_algo TEXT NOT NULL DEFAULT 'PBKDF2-SHA256',
    kdf_iterations INTEGER NOT NULL CHECK (kdf_iterations >= 600000),
    kdf_salt TEXT NOT NULL,
    wrapped_dek TEXT NOT NULL,
    wrapped_dek_iv TEXT NOT NULL,
    recovery_wrapped_dek TEXT,
    recovery_wrapped_dek_iv TEXT,
    key_version INTEGER NOT NULL DEFAULT 1 CHECK (key_version > 0),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entry_revisions (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    encrypted INTEGER NOT NULL DEFAULT 0 CHECK (encrypted IN (0, 1)),
    payload TEXT NOT NULL,
    iv TEXT,
    reason TEXT NOT NULL DEFAULT 'edit' CHECK (reason IN ('edit', 'conflict', 'restore')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_entry_revisions_entry ON entry_revisions(user_id, entry_id, version DESC);

CREATE TABLE IF NOT EXISTS sync_mutations (
    idempotency_key TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    applied_version INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sync_mutations_user ON sync_mutations(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS encrypted_blobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    r2_key TEXT NOT NULL UNIQUE,
    size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 67108864),
    sha256 TEXT NOT NULL,
    iv TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'pdf' CHECK (kind IN ('pdf', 'attachment')),
    deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_encrypted_blobs_user ON encrypted_blobs(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS backup_snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    r2_key TEXT NOT NULL UNIQUE,
    record_count INTEGER NOT NULL CHECK (record_count >= 0),
    size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
    sha256 TEXT NOT NULL,
    iv TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_backup_snapshots_user ON backup_snapshots(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_otps (
    id TEXT PRIMARY KEY,
    email_hash TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    expires_at INTEGER NOT NULL,
    consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email_hash, expires_at DESC);

CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'polar',
    event_type TEXT NOT NULL,
    payload_sha256 TEXT NOT NULL,
    processed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL DEFAULT 1 CHECK (count >= 0)
);
