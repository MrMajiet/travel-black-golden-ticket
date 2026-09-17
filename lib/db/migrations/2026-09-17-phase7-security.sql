-- Phase 7: authentication and security hardening
-- ============================================================
-- Persistent login rate-limiter backed by Postgres instead of
-- an in-memory Map that vanishes on restart or across replicas.

CREATE TABLE IF NOT EXISTS login_attempts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip text NOT NULL,
  failed_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_attempts_ip_failed_at_idx
  ON login_attempts (ip, failed_at);
