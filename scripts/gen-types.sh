#!/usr/bin/env bash
# Regenerates packages/types/src/database.ts from the migrations (audit M4).
#
#   pnpm gen:types
#
# Builds a throwaway Postgres in Docker the way supabase/tests/run.sh does (shims,
# then every migration), runs `supabase gen types typescript` against it, and
# formats the result. No hosted project and no secret is involved. Needs Docker.
set -euo pipefail
cd "$(dirname "$0")/.."

SUPABASE_CLI="supabase@3.7.0"
PG_IMAGE="${PG_IMAGE:-postgres:15.19}"
out="packages/types/src/database.ts"
tests="supabase/tests"

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

name="alarsio-gentypes-$$"
# Port 0 lets Docker pick a free host port; read it back below.
docker run -d --rm --name "$name" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=test "$PG_IMAGE" >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT

for _ in $(seq 1 60); do
  docker exec "$name" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$name" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 \
  || { echo "Postgres did not start in 60 seconds." >&2; exit 1; }
sleep 1

psql_run() { docker exec -i "$name" psql -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 -q -f -; }
psql_run < "$tests/support/auth_shim.sql"
psql_run < "$tests/support/storage_shim.sql"
for m in supabase/migrations/*.sql; do
  psql_run < "$m" || { echo "Migration $(basename "$m") failed." >&2; exit 1; }
done

port="$(docker port "$name" 5432/tcp | head -n 1 | sed 's/.*://')"
npx --yes "$SUPABASE_CLI" gen types typescript \
  --db-url "postgresql://postgres:test@127.0.0.1:${port}/postgres" \
  --schema public > "$out.tmp"
mv "$out.tmp" "$out"
npx prettier --write "$out" >/dev/null
echo "Wrote $out"
