#!/usr/bin/env bash
# Conductor run button: starts the gateway and admin API on this workspace's ports.
# Uses $CONDUCTOR_PORT for the gateway and the next two ports for the admin API and dashboard. [verify Conductor reserves a port range]
set -euo pipefail
P="${CONDUCTOR_PORT:-4000}"
export GATEWAY_PORT="$P"
export ADMIN_API_PORT="$((P + 1))"
export DASHBOARD_PORT="$((P + 2))"
export CORS_ORIGINS="http://localhost:$DASHBOARD_PORT"
export BUN_PUBLIC_ADMIN_API_URL="http://localhost:$ADMIN_API_PORT"
echo "gateway    http://localhost:$GATEWAY_PORT"
echo "admin API  http://localhost:$ADMIN_API_PORT"
echo "dashboard  http://localhost:$DASHBOARD_PORT"
bun run dev
