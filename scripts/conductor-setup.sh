#!/usr/bin/env bash
# Conductor setup: runs once in each new workspace (a git worktree).
# Gives every workspace its own Postgres database and Redis logical database so parallel agents never collide.
set -euo pipefail

ROOT="${CONDUCTOR_ROOT_PATH:?run inside Conductor}"
WS="${CONDUCTOR_WORKSPACE_PATH:-$PWD}"
NAME="$(basename "$WS" | tr -c 'a-zA-Z0-9\n' '_' | tr 'A-Z' 'a-z')"
DB="omniroute_${NAME}"

# 1. Secrets and local config are gitignored, so copy them from the main checkout.
cp "$ROOT/.env" .env
[ -f "$ROOT/.env.test" ] && cp "$ROOT/.env.test" .env.test || true

# 2. Shared dev services (one Postgres + one Redis for all workspaces). Starts them if not running.
docker compose -f "$ROOT/deploy/docker-compose.dev.yml" up -d

# 3. Per-workspace databases. Assumes the dev compose service is "postgres" with user "postgres".
#    Adjust if deploy/docker-compose.dev.yml uses other names. [verify]
PSQL=(docker compose -f "$ROOT/deploy/docker-compose.dev.yml" exec -T postgres psql -U postgres -v ON_ERROR_STOP=1)
for d in "$DB" "${DB}_test"; do
  "${PSQL[@]}" -tc "SELECT 1 FROM pg_database WHERE datname='$d'" | grep -q 1 || "${PSQL[@]}" -c "CREATE DATABASE \"$d\""
done

# 4. Point this workspace at its own Postgres DB and a Redis logical DB (1-15; 0 stays for main).
BASE="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"' | sed -E 's#/[^/?]+(\?|$)#/__DB__\1#')"
{
  echo "DATABASE_URL=\"${BASE/__DB__/$DB}\""
  echo "DATABASE_URL_TEST=\"${BASE/__DB__/${DB}_test}\""
  echo "REDIS_URL=\"redis://localhost:6379/$(( $(printf '%s' "$NAME" | cksum | cut -d' ' -f1) % 15 + 1 ))\""
} >> .env

# 5. Install and prepare.
bun install --frozen-lockfile
bun run db:generate
bun run db:migrate
bun run db:seed

echo "Workspace $NAME ready: DB $DB"
