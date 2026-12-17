# OmniRoute

Self-hosted LLM gateway with an admin API and React dashboard. One OmniRoute key calls `/v1/chat/completions` across configured OpenAI, Anthropic, Gemini-compatible and Mistral upstreams. JSON and SSE responses, tool-call translation, integer micro-dollar metering, encrypted provider credentials and owner-scoped usage history are implemented.

Routing orders enabled mappings by priority, then input/output price. Rate limits, server failures and timeouts can fall back before the first response byte. Deployment hardening, native Anthropic passthrough and Codex Responses support are later milestones. This is not yet a production-grade gateway or a drop-in endpoint for Claude Code or Codex.

## Local setup

Use Bun **1.3.9** and Docker. From the repository root:

1. Run `bun install --frozen-lockfile` and `docker compose -f deploy/docker-compose.dev.yml up -d`.
2. Copy each app's `.env.example` to its local `.env` and supply database, Redis, JWT, CORS and master-key values. Never commit these files. Use a separate database for `DATABASE_URL_TEST` and a separate shadow database. Master keys are base64-encoded 32 random bytes; share the same key/version across services. `.env.example` files list the exact settings.
3. Run `bun run db:generate`, `bun run db:migrate`, and `bun run db:seed`. Fill `packages/db/prisma/pricing.json` from official provider documentation before enabling real models; do not use fixture prices for live traffic. Run `bun run db:drift` after schema changes.
4. Run `bun run dev`. Dashboard: port 3001; admin: 3000; gateway: 4000. Configure origins/URLs through env. For plain HTTP development set `COOKIE_SECURE=false`; production cookies must be secure.
5. Sign up and sign in. The first admin must be promoted deliberately in the database (`User.role=ADMIN`); there is no public promotion endpoint. An admin can grant test credits through the dashboard.
6. Add provider credentials in the dashboard, and create an OmniRoute API key. Provider mappings need enabled credentials and complete prices. Secrets are shown only when required and never logged.

`OPENAPI_PUBLIC` defaults to false for the admin API and true for the gateway. When enabled, `/openapi/json` exposes schemas and `/openapi` shows the reference UI. Internal and hook paths are excluded.

## One real call with a GUI client

1. Add your provider key in **Providers**, enable its model mapping with verified prices, and grant your account credits in the dashboard.
2. Create a key in **API Keys** and copy its one-time value.
3. In Postman, Insomnia or another GUI HTTP client, POST to your gateway's `/v1/chat/completions`. Set `Authorization: Bearer <your OmniRoute key>` and `Content-Type: application/json`.
4. Send `{"model":"<enabled model slug>","messages":[{"role":"user","content":"Say hello"}],"max_tokens":32}`. Expect HTTP 200, a chat completion, and `x-omniroute-cost-micros` for JSON responses. Set `stream:true` for SSE; the final charge appears in Usage after completion.
5. Open **Usage**: expect tokens, status and cost. Enable recording and set its TTL on **API Keys**, make another call, then open **Details** to view the decrypted transcript. Recording is off by default, encrypted at rest and expires after its TTL. Redaction is not implemented yet; do not record sensitive prompts. The worker purges expired recordings every minute.
6. Delete the key. Repeating the call must return 401, and previous Usage rows must remain visible.

## Fast local proof

With the isolated test database migrated and test env configured, run `bun run test:parity`. It boots both APIs in process and four local mock upstreams: signup/signin, cookie flags, one key across all providers in JSON/SSE, priority/fallback, exact micro-dollar charges and ledger reconciliation, encrypted recordings, soft deletion with retained history, and OpenAPI. Other focused tests live beside their code. CI runs types, formatting, workspace tests and this parity test; it never calls paid providers.

For manual live verification only, set `OMNIROUTE_SMOKE_URL` to your gateway origin, `OMNIROUTE_SMOKE_API_KEY` to your key, and `OMNIROUTE_SMOKE_MODELS` to a JSON object mapping `openai`, `anthropic`, `gemini`, `mistral` to enabled catalog slugs. Then run `bun run scripts/smoke-providers.ts`. Provider credentials stay in the gateway; this script makes one short billable request per provider and prints only status, request ID and cost. It is never run by CI. No live provider verification has been performed for this batch.

Current scope and evidence: [task list](docs/TASKS.md), [specification](docs/SPEC.md), [claim status](docs/LINKEDIN_PARITY.md). Historical learning notes are in [docs/learning](docs/learning/).

Per-key RPM limits can be set with `PATCH /api-keys/:id` (`rpmLimit`: positive integer or null). A 60-second auth cache is invalidated on admin key changes; rate-limit responses include `retry-after` up to 60 seconds. Redis outages fall back to database authentication and bypass RPM protection; account credit checks remain atomic in Postgres.

Routing uses priority → breaker health → price; open credentials are skipped and one probe can recover after `CB_OPEN_SECONDS` (30 by default). `CB_FAILURE_THRESHOLD` defaults to 5. A 429 honors upstream cooldown; transient connection resets retry with bounded full jitter (`RETRY_MAX_ATTEMPTS`, default 2). Redis failure treats breakers as closed. Admins can inspect `/health/providers` or the dashboard health card.

Both APIs enforce `MAX_BODY_BYTES` (32 MiB default), generate `x-omniroute-request-id`, and write metadata-only JSON access logs. The admin API sends nosniff, no-referrer and frame-denial headers. SIGTERM/SIGINT stops new requests and drains active streams and tracked settlements for up to 30 seconds before closing Redis and Prisma.

The worker consumes `request.completed` events from `omniroute:events` using the `workers` group, acknowledges after handling and reclaims abandoned pending entries. Delivery is at least once; future analytics sinks must deduplicate by request ID. Redis publication failure drops analytics with a warning after billing commits. Every minute, old un-settled reserves are conservatively charged with no refund and flagged `ADMIN_ACTION` in ledger notes/logs for review (`ORPHAN_RESERVE_AFTER_SECONDS`, default 1800). The hash-chained audit store arrives in M5. Start the worker through `bun run dev`; its env requires database and Redis URLs.
