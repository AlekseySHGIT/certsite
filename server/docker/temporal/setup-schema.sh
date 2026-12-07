#!/bin/sh
# Creates / upgrades the Temporal schemas in PostgreSQL. Idempotent: safe on every start.
set -eu
: "${POSTGRES_SEEDS:?}" "${POSTGRES_USER:?}" "${SQL_PASSWORD:?}"
PORT="${DB_PORT:-5432}"

echo "Waiting for PostgreSQL at ${POSTGRES_SEEDS}:${PORT}..."
i=0
until nc -z -w 3 "$POSTGRES_SEEDS" "$PORT"; do
  i=$((i+1)); [ "$i" -ge 60 ] && { echo "PostgreSQL is not reachable"; exit 1; }
  sleep 2
done

for db in temporal temporal_visibility; do
  schema=temporal; [ "$db" = "temporal_visibility" ] && schema=visibility
  echo "== $db"
  temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" -p "$PORT" -u "$POSTGRES_USER" --db "$db" create || true
  temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" -p "$PORT" -u "$POSTGRES_USER" --db "$db" setup-schema -v 0.0
  temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" -p "$PORT" -u "$POSTGRES_USER" --db "$db" update-schema --schema-name "postgresql/v12/$schema"
done
echo "Temporal schema is up to date"
