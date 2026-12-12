-- Keep deleted IDs reserved so a delayed POST cannot recreate them.
ALTER TABLE entries ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE entries ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN source_entry_id TEXT;
