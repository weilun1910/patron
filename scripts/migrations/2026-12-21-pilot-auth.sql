-- Matches src/db/schema/pilot-auth.ts. Run this file in one session.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog;

-- Wait for any schema push in src/db/push.ts to finish.
SELECT pg_catalog.pg_advisory_xact_lock(424242);

CREATE TABLE IF NOT EXISTS public.pilot_challenges (
    token_hash text PRIMARY KEY,
    email text NOT NULL,
    role text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz
);

CREATE INDEX IF NOT EXISTS pilot_challenges_email_created_idx
    ON public.pilot_challenges (email, created_at);

CREATE TABLE IF NOT EXISTS public.pilot_sessions (
    token_hash text PRIMARY KEY,
    email text NOT NULL,
    role text NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS public.pilot_startup_accounts (
    email text PRIMARY KEY,
    startup_id text NOT NULL,
    CONSTRAINT pilot_startup_accounts_startup_id_unique UNIQUE (startup_id)
);

CREATE TABLE IF NOT EXISTS public.pilot_passwords (
    email text NOT NULL,
    role text NOT NULL,
    password_hash text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS pilot_passwords_email_role_idx
    ON public.pilot_passwords (email, role);

CREATE TABLE IF NOT EXISTS public.pilot_login_limits (
    key text PRIMARY KEY,
    count integer NOT NULL,
    window_start timestamptz NOT NULL
);

COMMIT;
