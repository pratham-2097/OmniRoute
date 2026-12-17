# Compose deployment

Use Docker Compose v2. Export POSTGRES_PASSWORD, JWT_SECRET (at least 32 characters) and OMNIROUTE_MASTER_KEY (base64 of 32 random bytes). Keep them in an ignored local env file or a deployment secret manager. Never check them in.

Stop local Bun servers first to free ports 3000/3001/4000. Run `docker compose up -d --build`. The migration job completes before the services start. Check gateway `/readyz`, admin `/models`, and dashboard at localhost:3001. Verify non-root execution with `docker compose exec gateway id -u` (must not be 0). `oven/bun:1.3.9` tag was verified using its registry manifest. All application targets use the image's `bun` user; runtime installation excludes dev dependencies. The migrate target includes the Prisma CLI.

For HTTPS deployment set COOKIE_SECURE=true, set CORS_ORIGINS and BUN_PUBLIC_ADMIN_API_URL to your actual origins, and put the services behind a TLS reverse proxy. The defaults are for local HTTP only. Provider keys are not baked into images. All services decrypt credentials with the same master key and key version; retain the previous key during rotation.

For Neon, replace DATABASE_URL for migrate/admin/gateway/worker with your Neon URL including `sslmode=require`; do not disable certificate verification. The local postgres service is then optional. Keep a separate isolated database for tests. Back up the database and master key separately. No cloud deployment is implied by Compose support.

The mock-upstream target is development only and is enabled via the `test` or `bench` profile. Docker providers must use `http://mock-upstream:4010/v1`, not the host's localhost. Local Ollama requires `host.docker.internal` on Docker Desktop.

Validation: full image build and Compose startup pass; gateway readiness, admin models, dashboard HTML/JS/CSS return HTTP 200; gateway/admin/dashboard/worker run as UID 1000. The optional mock image passes JSON and SSE checks. This used the owner-approved M2-06 build exception.

After first startup, populate the catalog with `docker compose run --rm migrate bun run --cwd packages/db seed`. Prices still require owner verification before real traffic. Dashboard public API URL is a build argument; rebuild its image when changing BUN_PUBLIC_ADMIN_API_URL.
