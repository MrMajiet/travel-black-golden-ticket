-- Phase 6: publishing, snapshots and reverts
-- ============================================================
-- 1. Snapshots now point back at the source import (audit provenance).
-- 2. A revert creates a new immutable snapshot cloned from the selected
--    historical snapshot; restored_from_snapshot_id records which one.
-- 3. Exactly one live snapshot is enforced by a partial unique index.

ALTER TABLE snapshots ADD COLUMN IF NOT EXISTS import_id integer REFERENCES imports(id) ON DELETE SET NULL;

ALTER TABLE snapshots ADD COLUMN IF NOT EXISTS restored_from_snapshot_id integer REFERENCES snapshots(id) ON DELETE SET NULL;

-- Backfill provenance for snapshots already linked to an import.
UPDATE snapshots AS s
SET import_id = src.id
FROM (SELECT id, published_snapshot_id FROM imports WHERE published_snapshot_id IS NOT NULL) AS src
WHERE s.id = src.published_snapshot_id
  AND s.import_id IS NULL;

-- Exactly one live snapshot, enforced by the database.
CREATE UNIQUE INDEX IF NOT EXISTS snapshots_live_once ON snapshots (is_live) WHERE is_live;