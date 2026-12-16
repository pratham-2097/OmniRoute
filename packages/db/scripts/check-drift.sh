#!/usr/bin/env sh
set -eu
: "${SHADOW_DATABASE_URL:?Set SHADOW_DATABASE_URL to a separate disposable database}"
if [ "$SHADOW_DATABASE_URL" = "${DATABASE_URL:-}" ] || [ "$SHADOW_DATABASE_URL" = "${DATABASE_URL_TEST:-}" ]; then
  echo "Shadow database must differ from application and test databases" >&2
  exit 1
fi
bun run prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --exit-code
