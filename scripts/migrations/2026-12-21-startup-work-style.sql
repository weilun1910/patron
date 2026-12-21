-- Matches the optional workStyle field in src/db/schema/matching.ts.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog;

-- Wait for any schema push in src/db/push.ts to finish.
SELECT pg_catalog.pg_advisory_xact_lock(424242);

ALTER TABLE public.startups ADD COLUMN IF NOT EXISTS work_style jsonb;

COMMIT;
