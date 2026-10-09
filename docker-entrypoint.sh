#!/bin/sh
set -e

# Sync the database schema before starting the server. This is idempotent:
# with no schema changes `drizzle-kit push` is effectively a no-op. It retries
# so that a database still coming up on a fresh environment does not fail the
# first boot.
cd /app/lib/db

attempt=1
until ./node_modules/.bin/drizzle-kit push --force --config ./drizzle.config.ts; do
  if [ "$attempt" -ge 10 ]; then
    echo "[entrypoint] schema push failed after $attempt attempts" >&2
    exit 1
  fi
  echo "[entrypoint] schema push failed, retrying in 3s (attempt $attempt)" >&2
  attempt=$((attempt + 1))
  sleep 3
done

cd /app/artifacts/api-server
exec node --enable-source-maps ./dist/index.mjs
