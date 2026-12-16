#!/usr/bin/env bash
# Conductor archive: drops this workspace's databases so they don't pile up.
set -euo pipefail
ROOT="${CONDUCTOR_ROOT_PATH:?run inside Conductor}"
NAME="$(basename "${CONDUCTOR_WORKSPACE_PATH:-$PWD}" | tr -c 'a-zA-Z0-9\n' '_' | tr 'A-Z' 'a-z')"
DB="omniroute_${NAME}"
PSQL=(docker compose -f "$ROOT/deploy/docker-compose.dev.yml" exec -T postgres psql -U postgres)
for d in "$DB" "${DB}_test"; do "${PSQL[@]}" -c "DROP DATABASE IF EXISTS \"$d\"" || true; done
echo "Dropped $DB"
