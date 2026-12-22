# OmniRoute task list

How to use this file (Codex):
- Pick the **first unchecked task whose dependencies are all checked**. Skip tasks marked **(optional)** or **(stretch)** unless Pratham asks for them.
- Work directly on `main`: no task branches or pull requests. One commit per task, titled `<type>(<scope>): <ID> <summary>`. Per task, run only the fastest focused tests (`bun test <changed-path>`); type-check only when types changed. Skip local full CI/full suites, lint and builds. Commit immediately after the check. Push `main` every two tasks and at batch end; do not wait for Actions. The owner watches Actions; if Pratham reports a failure, fix it first in a new commit and push before new work. Reuse dependencies, compare only when adding one, do not re-read unchanged files, and keep command output to the last 20 lines.
- When done, change `[ ]` to `[x]` in the task commit and list its short SHA in the batch report. If blocked, leave `[ ]` and add a line `BLOCKED: <reason>` under the task. If a **[verify]** item fails, add `VERIFY-FAILED: <what you found>` and stop.
- Acceptance commands assume the repo root, Bun 1.3.9, and `docker compose -f deploy/docker-compose.dev.yml up -d` running (after M0-03).
- Spec references like §9 point to `docs/SPEC.md`.
- Owner rule: acceptance criteria override conflicting speed rules. Note the exception in the task commit body and continue without asking.
- Speed mode overrides full-suite acceptance commands: no local `bun run ci`, full suites, lint or builds. Stop on push authentication errors; never change credentials or git config. No co-author trailers or watermark text. One short batch report; include a Conductor note only if truly needed.

Milestones:

| ID | Milestone | PRD weeks | Tasks |
|---|---|---|---|
| M0 | Harden the base: bugs, tooling, CI | week 0–1 | 9 |
| M1 | LinkedIn parity: proxy, 4 providers, routing, metering, logging, docs | weeks 1–2 | 13 |
| M2 | Production hardening: Redis, resilience, worker, Docker, free tiers, logs | week 3 | 13 |
| M3 | Full API + conformance (Claude Code, Codex, pi) | weeks 3–4 | 11 + 1 stretch |
| M4 | Run Ledger + Model Ladder (MCP, Go CLI/TUI, control agent, DX, pi) | weeks 4–5 | 16 + 1 optional |
| M5 | Agent Guard | week 6 | 12 + 1 optional |
| M6 | Replay & Compare | week 7 | 9 + 1 optional |
| M7 | Proof: ClickHouse, OTel, k6, Python SDK, signed images, README, demo | week 8 | 8 + 1 optional |
| M8 | (optional) Cache Keeper + Loop Breaker | after week 8 | 5 |

Gate after M1: every row of `docs/LINKEDIN_PARITY.md` has a passing test. Gate after M3: Pratham runs his own Claude Code and Codex sessions through the gateway daily.

---

### [x] C0 Development bootstrap and mock upstream
- Dev database guard, idempotent test grant, encrypted mock credential and private initial password file. Existing passwords are unchanged.

## M0: Harden the base

### [x] M0-01 Repo hygiene and pinned dependencies — 9a583d5
- Acceptance checks passed; full CI subsequently passed with M0-02 tooling.
- **Goal:** clean leftovers and make installs reproducible before any feature work.
- **Files:** `package.json` (root), `apps/primary-backend/package.json`, `apps/api-backend/package.json`, `packages/db/package.json`, `apps/dashboard-frontend/package.json`, delete `apps/index.ts`, `apps/package.json`, `apps/bun.lock`, `apps/README.md`, `apps/.gitignore`, `apps/.cursor/`; `CLAUDE.md`; `bun.lock`.
- **Notes:**
  - Root `name` "downloads" → "omniroute". Move `elysia` out of root devDependencies; keep `@elysiajs/eden` where the frontend needs it.
  - Pin `elysia` to the exact version resolved in `bun.lock` (1.4.27 per the audit) instead of `"latest"`; same for `bun-types`/`@types/bun` (`"latest"` → exact). Use exact versions (no `^`) for runtime deps of `apps/*`.
  - `apps/primary-backend` keeps package name `"app"` (the dashboard imports `type App` from it).
  - Add a line at the top of `CLAUDE.md`: "Agents: read AGENTS.md first." Keep its existing "never co-author" rule.
  - Do not touch `packages/ui`, `eslint-config`, `typescript-config` beyond what installs need.
- **Acceptance:**
  - `bun install --frozen-lockfile` succeeds after the lockfile is regenerated and committed.
  - `grep -rn '"latest"' --include=package.json apps packages` prints nothing.
  - `test ! -e apps/index.ts && test ! -e apps/package.json`.
- **Depends on:** none.

### [x] M0-02 Test, typecheck and lint tooling — 5e4173d
- **Goal:** every workspace has `test`, `check-types`, `lint` scripts that Turborepo runs.
- **Files:** `turbo.json`, root `package.json`, each `apps/*/package.json` and `packages/db/package.json`, `apps/*/tsconfig.json`, new `.prettierignore`, new `apps/primary-backend/src/modules/models/service.test.ts` (first real test).
- **Notes:**
  - Scripts per workspace: `"test": "bun test"`, `"check-types": "tsc --noEmit"`, `"lint": "prettier --check ."`. Root: `"test": "turbo run test"`, `"ci": "turbo run check-types lint test"`, keep `format`.
  - Add `test` to `turbo.json` tasks (`dependsOn: ["^check-types"]`, `cache: false` while tests hit a DB).
  - Fix existing type errors so `check-types` passes: `apiKeys/models.ts:34` references undefined `disableApiKeyResponseSchema`; remove unused `zstdCompress` import in `auth/models.ts` and `jwt` import in `auth/service.ts`.
  - First test: pure unit test of a mapping function (no DB), to prove the runner works.
- **Acceptance:** `bun run check-types && bun run lint && bun run test` exits 0.
- **Depends on:** M0-01.

### [x] M0-03 Local infra, env config and no hardcoded URLs — b3893e0
- Verified: Bun 1.3.9 dev `serve.static.env` and `Bun.build({ env: "BUN_PUBLIC_*" })` both embed the configured public URL (https://bun.sh/docs/bundler#env).
- Acceptance passed: Compose services healthy; no localhost in app source; missing JWT_SECRET exits nonzero; `bun run ci` passes (20 tasks). Existing migrations and testkit reset verified against omniroute_test.
- **Goal:** one command brings up Postgres + Redis; every service reads validated env; no `localhost` literals in app code.
- **Files:** new `deploy/docker-compose.dev.yml`, new `packages/shared/` (package `shared`: `src/env.ts`, `src/brand.ts`, `src/index.ts`, `package.json`, `tsconfig.json`), new `.env.example` at root and per app, `apps/primary-backend/src/index.ts`, `apps/dashboard-frontend/src/App.tsx`, `apps/dashboard-frontend/src/providers/Eden.tsx`, `apps/dashboard-frontend/bunfig.toml`, `apps/dashboard-frontend/build.ts`, new `packages/testkit/` (package `testkit`: `src/db.ts` with `resetDb()` that TRUNCATEs all tables `RESTART IDENTITY CASCADE`).
- **Notes:**
  - Compose services `postgres` (two databases: `omniroute`, `omniroute_test`, created by an init SQL file) and `redis`; healthchecks; pinned tags.
  - `env.ts`: parse `process.env` with a TypeBox schema per app (`loadEnv(schema)`), fail fast with a list of missing names. Never print values.
  - CORS origin from `CORS_ORIGINS`; listen port from `ADMIN_API_PORT`.
  - Dashboard: one Eden client created from `process.env.BUN_PUBLIC_ADMIN_API_URL` in `providers/Eden.tsx`; remove the duplicate client in `App.tsx`. [verify how Bun inlines `BUN_PUBLIC_*` in the dev server (`bunfig.toml`) and in `Bun.build` (`env` option)]
  - Tests use `DATABASE_URL_TEST`; `testkit` refuses to run if it equals `DATABASE_URL`.
- **Acceptance:**
  - `docker compose -f deploy/docker-compose.dev.yml up -d && docker compose -f deploy/docker-compose.dev.yml ps` shows both healthy.
  - `grep -rn "localhost" apps/*/src` prints nothing.
  - Starting the admin API without `JWT_SECRET` exits non-zero with a message naming `JWT_SECRET`.
- **Depends on:** M0-02.

### [x] M0-04 Shared auth middleware, JWT expiry, cookie flags, sign-out, /auth/me — 8198528
- Verified: installed @elysiajs/jwt 1.4 types support numeric exp in the payload; auth acceptance tests pass. Turbo test passThroughEnv now explicitly passes isolated DB and auth configuration.
- **Goal:** one auth plugin; JWTs expire; cookies are `secure` + `sameSite`; users can sign out.
- **Files:** `apps/primary-backend/src/middleware.ts` (currently empty), `apps/primary-backend/src/modules/auth/{index,models,service}.ts`, `apps/primary-backend/src/modules/apiKeys/index.ts`, `apps/primary-backend/src/modules/payments/index.ts`, `packages/db/prisma/schema.prisma` (+ migration: `User.tokenVersion`), `apps/dashboard-frontend/src/components/DashboardLayout.tsx`, new `apps/dashboard-frontend/src/components/RequireAuth.tsx`, `apps/dashboard-frontend/src/App.tsx`, new `apps/primary-backend/src/modules/auth/auth.test.ts`.
- **Notes:**
  - `middleware.ts` exports an Elysia plugin (`authPlugin`) that registers `@elysiajs/jwt` once and a `resolve` returning `{ userId: number, role }`, replacing the duplicated resolvers in `apiKeys` and `payments`. Use Elysia's plugin dedup (`name`) so it is applied once.
  - Sign with `{ sub, tv, exp }` (§15). [verify whether `@elysiajs/jwt` 1.4 sets `exp` from a plugin option or requires it in the payload; either way `exp` must be present]. Reject tokens whose `tv` ≠ `User.tokenVersion`.
  - Cookie: `httpOnly: true, secure: env.COOKIE_SECURE, sameSite: "lax", path: "/", maxAge: JWT_TTL_SECONDS`.
  - `POST /auth/sign-out` clears the cookie. `GET /auth/me` returns `{ id, email, role, credits }`.
  - Frontend: `RequireAuth` calls `/auth/me` and redirects to `/signin` on 401; wrap dashboard routes; wire the sign-out button (comment at `DashboardLayout.tsx:24-26`).
- **Acceptance:**
  - `bun test apps/primary-backend/src/modules/auth` covers: Set-Cookie contains `HttpOnly`, `Secure`, `SameSite=Lax`; decoded JWT has `exp`; expired token → 401; sign-out clears cookie; `/auth/me` without cookie → 401.
  - `grep -rn "localStorage\|sessionStorage" apps/dashboard-frontend/src` prints nothing.
- **Depends on:** M0-03.

### [x] M0-05 API key route fixes: missing await, status codes, `credisConsumed` typo — bc2694f
- Regression reproduced: foreign-key update returned 200 before the fix; acceptance now checks 404 and persisted owned-key updates.
- **Goal:** fix the known contract bugs in the api-keys module and its UI.
- **Files:** `apps/primary-backend/src/modules/apiKeys/{index,models,service}.ts`, `apps/primary-backend/src/modules/payments/{index,models}.ts`, `apps/dashboard-frontend/src/pages/{ApiKeys,Credits,Dashboard}.tsx`, new `apps/primary-backend/src/modules/apiKeys/apiKeys.test.ts`.
- **Notes:**
  - `PUT /api-keys` must `await ApiKeyService.updateApiKeyDisabled(...)` (`apiKeys/index.ts:52`); map Prisma "record not found" to 404.
  - Replace every `411` with correct codes (404 not found, 400 validation, 500 unexpected) and typed error schemas.
  - Rename `credisConsumed` → `creditsConsumed` in `models.ts:41`, `service.ts:48` and all three pages.
- **Acceptance:**
  - `grep -rn "credisConsumed\|status(411" apps` prints nothing.
  - Test: `PUT /api-keys` for another user's key returns 404 (not 200); for own key returns 200 and the DB row changed.
  - `bun run check-types` passes (frontend uses the renamed field through Eden types).
- **Depends on:** M0-04.

### [x] M0-06 Migration drift fix, timestamps, indexes, drift check — b14a686
- Verified against installed Prisma 7.4 CLI: --from-migrations, --to-schema, --exit-code, and config datasource.shadowDatabaseUrl. Drift: no difference; migrated signup default test and full CI pass.
- **Goal:** a fresh `migrate deploy` matches `schema.prisma`; core tables get timestamps and indexes.
- **Files:** `packages/db/prisma/schema.prisma`, new migration under `packages/db/prisma/migrations/`, new `packages/db/scripts/check-drift.sh`, `packages/db/package.json`, root `package.json` (`db:migrate`, `db:generate`, `db:seed`, `db:drift`).
- **Notes:**
  - Migration: `ALTER TABLE "User" ALTER COLUMN "credits" SET DEFAULT 1000;` (matches the schema's `@default(1000)`, the audit's drift bug). Add `createdAt`/`updatedAt` to `User`, `createdAt` to `ApiKey`, `OnrampTransaction`; index `ApiKey(userId)`.
  - `check-drift.sh` runs `prisma migrate diff` from the migrations folder to the schema and exits non-zero on differences [verify the exact flag names for Prisma 7: older versions use `--from-migrations ... --to-schema-datamodel ... --shadow-database-url ... --exit-code`].
  - Do not change `Model.slug` uniqueness yet (M1-01).
- **Acceptance:**
  - `bun run db:drift` exits 0.
  - Test: sign up a user on a freshly migrated test DB → `credits === 1000`.
- **Depends on:** M0-03.

### [x] M0-07 Secure API keys: CSPRNG, SHA-256 hash, prefix, show once — e564a89
- Verified PostgreSQL 16 SHA-256 with fixture input; migration drift, 10,000-key uniqueness, hashed storage, reveal-once, soft-delete tests, and full CI pass.
- **Goal:** keys are unguessable and never stored or returned in plaintext after creation.
- **Files:** `packages/shared/src/keys.ts` (+ `keys.test.ts`), `apps/primary-backend/src/modules/apiKeys/{index,models,service}.ts`, `packages/db/prisma/schema.prisma` + migration, `apps/dashboard-frontend/src/pages/{ApiKeys,Dashboard}.tsx`.
- **Notes:**
  - `generateApiKey()` → `sk-omni-` + base64url(32 random bytes) via `crypto.getRandomValues`; `hashApiKey(k)` → hex SHA-256 (`new Bun.CryptoHasher("sha256")` or `node:crypto`); `keyPrefix = k.slice(0, 12)`.
  - Migration: add `keyPrefix`, `keyHash @unique`, `deletedAt`; data step hashes existing rows (§3 migration notes); drop `apiKey`.
  - `POST /api-keys` returns the full key once; `GET /api-keys` returns `keyPrefix` only. UI: the "copy" button exists only in the one-time reveal dialog; list shows `sk-omni-AbC1••••`.
  - Soft delete sets `deleted=true, deletedAt=now()`; rows are never hard-deleted.
- **Acceptance:**
  - `grep -rn "Math.random" apps packages --include=*.ts` prints nothing.
  - Unit tests: 10,000 generated keys are unique and match `/^sk-omni-[A-Za-z0-9_-]{43}$/`; hash is 64 hex chars.
  - Integration test: after create, the DB has no column holding the plaintext; `GET /api-keys` JSON does not contain the created key string.
- **Depends on:** M0-05, M0-06.

### [x] M0-08 Roles, remove the free onramp, sign-in rate limit, duplicate email 409 — 95e334c
- Verified Bun 1.3.9 RedisClient.send against Redis 7 (atomic INCR/EXPIRE in Lua); existing built-in client selected over adding ioredis.
- Acceptance grep clarification: the removed endpoint is tested as 404; the required legacy Prisma transaction accessor remains in the new grant service.
- **Goal:** close the "mint unlimited credits" hole and brute-force exposure.
- **Files:** `packages/db/prisma/schema.prisma` + migration (`Role` enum, `User.role`), `apps/primary-backend/src/middleware.ts` (`requireAdmin`), `apps/primary-backend/src/modules/payments/*` (replace onramp), new `apps/primary-backend/src/modules/credits/{index,models,service}.ts`, `apps/primary-backend/src/modules/auth/*`, `packages/shared/src/redis.ts`, new `packages/db/scripts/make-admin.ts`, `apps/dashboard-frontend/src/pages/Credits.tsx`.
- **Notes:**
  - Delete `POST /payments/onramp`. Add `POST /admin/credits/grant { userId, amount, note }` (admin only) that writes an `OnrampTransaction` with status `completed` (ledger arrives in M1-02).
  - Redis client: `ioredis` [verify it runs under Bun 1.3.9 in CI; fallback is Bun's built-in Redis client with raw `send()`]. Fixed-window limiter: `INCR` + `EXPIRE` on `rl:signin:ip:<ip>` and `rl:signin:email:<sha256(email)>`.
  - Sign-up: Prisma unique violation → 409 `{ message: "Email already registered" }`; other errors → 400/500.
  - `bun run --cwd packages/db make-admin <email>` promotes a user.
  - Credits page: show balance from `/auth/me`; remove the "Add credits" button for members; admins see a grant form.
- **Acceptance:**
  - Tests: member calling grant → 403; admin → 200 and balance increases; 11th failed sign-in in the window → 429 with `retry-after`; duplicate sign-up → 409.
  - `grep -rn "onramp" apps/primary-backend/src` prints nothing.
- **Depends on:** M0-04, M0-06.

### [x] M0-09 CI workflow — #1
- Local implementation verified: YAML parse/format, frozen install, generated client, all migrations on a fresh isolated database, drift (no difference), and full CI (20 tasks) pass. actionlint is not installed.
- Verified official action docs: oven-sh/setup-bun@v2 (https://github.com/oven-sh/setup-bun) and actions/checkout@v7 (https://github.com/actions/checkout).
- Hosted acceptance passed: https://github.com/pratham-2097/OmniRoute/actions/runs/49903906167 (public ECR service-image mirrors avoid Docker Hub authentication failures).
- **Goal:** every PR runs typecheck, lint, tests and the drift check against real Postgres + Redis.
- **Files:** new `.github/workflows/ci.yml`.
- **Notes:** jobs on `ubuntu-latest`; services `postgres:16` and `redis:7` with healthchecks; `oven-sh/setup-bun` with `bun-version: 1.3.9` [verify action major]; steps: `bun install --frozen-lockfile`, `bun run db:generate`, `prisma migrate deploy` on the test DB, `bun run db:drift`, `bun run ci`. Concurrency group per branch. No secrets needed.
- **Acceptance:** the workflow file passes `actionlint` if available (`actionlint .github/workflows/ci.yml`), and the PR for this task shows a green CI run.
- **Depends on:** M0-08.

---

## M1: LinkedIn parity (every claim true and tested)

### [x] M1-01 Catalog schema: unique slugs, aliases, provider kinds, routing and price columns — 5cb9165
- Verify sources: Google compatibility https://ai.google.dev/gemini-api/docs/openai and model catalog https://ai.google.dev/gemini-api/docs/models; Anthropic IDs/deprecations https://platform.claude.com/docs/en/about-claude/model-deprecations; OpenAI https://developers.openai.com/api/docs/deprecations and https://developers.openai.com/api/docs/models/gpt-5-nano; Mistral https://docs.mistral.ai/models/mistral-small-4-0-26-03. Retired models and Gemini automatic-reroute mapping are disabled, not replaced.
- Required scope extension: admin model/provider schemas and service serialize the renamed BigInt price fields as strings.
- **Goal:** `ModelProviderMapping` can drive real routing and integer pricing.
- **Files:** `packages/db/prisma/schema.prisma` + migration, `packages/db/prisma/seed*.ts`, new `packages/db/prisma/pricing.json`, new `packages/db/prisma/pricing.example.json`, new `packages/db/prisma/catalog.test.ts`.
- **Notes:**
  - Apply §3 catalog blocks: `Model.slug @unique`, `Model.aliases`, `Provider.{slug,kind,apiFormat,baseUrl,enabled}`, `ApiFormat`, `ProviderKind`, mapping `{upstreamModelId, priority, enabled, *PriceMicrosPerMTok, supports*}`, `@@unique([modelId, providerId])`.
  - Seed providers: OpenAI (`OPENAI_CHAT`, `https://api.openai.com/v1`), Anthropic (`ANTHROPIC_MESSAGES`, `https://api.anthropic.com`), Gemini (`OPENAI_CHAT`, Google's OpenAI-compatible base URL [verify]), Mistral (`OPENAI_CHAT`, `https://api.mistral.ai/v1`), OpenRouter (`OPENAI_CHAT`, `https://openrouter.ai/api/v1`). Add Mistral as a company and at least one Mistral model (the LinkedIn entry lists Mistral; the current seed has none).
  - Seeds merge `seed-models.ts` into `seed.ts` (today `seed.ts` does not seed models).
  - **Prices:** seeds read `pricing.json`; commit `pricing.example.json` with all prices `"0"` and a README note. Pratham fills real values from official pricing pages. Never invent prices. Upstream model ids for current models must also be checked against provider docs [verify].
- **Acceptance:** `bun run db:migrate && bun run db:seed` on an empty DB succeeds; test asserts 5 providers, Mistral present, every mapping has `upstreamModelId` and non-null prices; `bun run db:drift` exits 0.
- **Depends on:** M0-09.

### [x] M1-02 Billing and logging schema: micro-dollar credits, ledger, Conversation reshape — 6fb30f2
- Uses the documented default: reset undefined-unit legacy balances/consumed totals to zero; record zero migration grants. New signup grants use SIGNUP_GRANT_MICROS. Conversation reshape assumes the previously unused table, as specified.
- **Goal:** integer micro-dollar money everywhere and a request log that can hold cost and tokens.
- **Files:** `packages/db/prisma/schema.prisma` + migration, `apps/primary-backend/src/modules/{auth,credits,apiKeys}/*`, `apps/dashboard-frontend/src/pages/{Credits,Dashboard,ApiKeys}.tsx`, `packages/shared/src/money.ts` (+ test).
- **Notes:**
  - `User.credits` → `BIGINT` micro-dollars, default 0; `ApiKey.creditsConsumed` → `BIGINT`; add `CreditLedger`, `LedgerType`, `RequestStatus`; reshape `Conversation` per §3 (UUID id, drop raw `input`/`output`, add cost/latency/status/etc.); add `RequestRecording`, `ProviderCredential` tables now (used in M1-04, M1-10).
  - Existing balances: decide per SPEC Open question 2; default implementation resets to 0 and writes a `GRANT` ledger row equal to `SIGNUP_GRANT_MICROS` for each existing user.
  - Admin grant (M0-08) now writes `CreditLedger{GRANT}` in the same transaction as the balance change.
  - API returns money as strings (`"credits": "1500000"`); `money.ts` has `formatUsd(micros: bigint)`; UI shows dollars.
- **Acceptance:** `bun run db:drift` exits 0; test: grant then `GET /credits/ledger` shows the row and `sum(ledger) == credits`; `bun run check-types` passes.
- **Depends on:** M1-01.

### [x] M1-03 `packages/shared`: AES-256-GCM, pricing math, error shapes — 1a2c230
- **Goal:** one tested home for crypto and money math used by gateway, admin and worker.
- **Files:** `packages/shared/src/{crypto,pricing,errors,log}.ts` + `*.test.ts`.
- **Notes:**
  - `encrypt(plaintext: Uint8Array) → {ciphertext, iv, authTag, keyVersion}` and `decrypt(...)` with AES-256-GCM, random 12-byte IV, keys from `OMNIROUTE_MASTER_KEY[_PREVIOUS]` (base64, must decode to 32 bytes).
  - `costMicros(usage, prices)` per §9 with BigInt `ceilDiv`.
  - `openAiError(status, code, message)` and `anthropicError(status, type, message)` return `Response`s with the shapes in §4.1.
  - `log.ts`: JSON logger (§14).
- **Acceptance:** tests: round trip; tampered tag throws; wrong key version throws; IV unique across 1,000 calls; `costMicros` cases (zero, 1 token at $0.05/MTok → 1, cache read/write, null cache price falls back to input price); `bun test packages/shared` passes.
- **Depends on:** M0-03.

### [x] M1-04 Encrypted provider credentials + admin endpoints + env import — 90b7475
- Required scope extensions: shared crypto output byte arrays explicitly use ArrayBuffer for Prisma 7 compatibility; admin startup validates the master key; DB script workspace declares shared.
- **Goal:** provider keys are stored encrypted (BYOK) and managed through the admin API.
- **Files:** new `apps/primary-backend/src/modules/providerCredentials/{index,models,service}.ts`, `apps/primary-backend/src/app.ts`, new `packages/db/scripts/import-provider-keys.ts`, root `package.json` (`providers:import-env`), new `packages/db/scripts/rotate-master-key.ts` (`keys:rotate`).
- **Notes:** admin-only `GET/POST/DELETE /admin/provider-credentials`; list shows `label`, `provider`, `last4`, `enabled`, `priority`, never the secret. Import script reads `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` if set and upserts one credential each. Rotation re-encrypts all rows with the current key version.
- **Acceptance:** tests: created credential's DB `ciphertext` does not contain the plaintext bytes; `GET` response does not contain it; member → 403; rotation test decrypts old rows with `_PREVIOUS` and re-encrypts with the new version.
- **Depends on:** M1-02, M1-03.

### [x] M1-05 Gateway app skeleton: key auth, health, `/v1/models`
- Verified installed Elysia 1.4.27 Bun adapter spreads listen options into Bun.serve; Bun 1.3.9 accepts idleTimeout 255 in the actual dev-server smoke check.
- Required scope extension: shared/money is a dedicated browser-safe export so the dashboard does not bundle the Bun-only Redis client. Dashboard production build passes.
- **Goal:** `apps/api-backend` becomes the data-plane service, separate from the dashboard API.
- **Files:** `apps/api-backend/package.json` (deps: elysia exact, `db`, `shared`), `apps/api-backend/src/{index,app}.ts`, `apps/api-backend/src/lib/{auth,context}.ts`, `apps/api-backend/src/modules/models/{index,models,service}.ts`, remove `apps/api-backend/index.ts`, tests.
- **Notes:**
  - Listen on `GATEWAY_PORT`; set a long server idle timeout (§6) [verify Elysia/Bun option].
  - Auth plugin: read `Authorization: Bearer` or `x-api-key`; hash; load key + user; reject disabled/deleted → 401 in the endpoint's format; attach `{ apiKey, user, requestId }`.
  - `GET /v1/models` (OpenAI list format) from enabled models with ≥1 enabled mapping; `GET /healthz`, `GET /readyz` (DB ping).
- **Acceptance:** tests via `app.handle(new Request(...))`: no key → 401 OpenAI shape; deleted key → 401; valid key → `/v1/models` lists seeded models; `bun run --cwd apps/api-backend dev` serves `/healthz` 200.
- **Depends on:** M1-02, M1-03.

### [x] M1-06 Adapter interface + OpenAI-compatible adapter (OpenAI, Mistral, Gemini, OpenRouter)
- Verified: Google compatibility docs demonstrate stream_options.include_usage and tool calls (https://ai.google.dev/gemini-api/docs/openai); Mistral documents optional usage on CompletionChunk (https://docs.mistral.ai/api/endpoint/chat). Missing stream usage is estimated and marked; live calls remain untested without provider keys.
- Scope extensions: shared gateway timeout configuration, DB enum type exports, and reusable testkit DB/credential fixtures support the adapter contract and authenticated mock tests.
- **Goal:** `/v1/chat/completions` works, streaming and non-streaming, against any OpenAI-compatible upstream.
- **Files:** `apps/api-backend/src/providers/{types,registry,openai-compatible}.ts`, `apps/api-backend/src/stream/sse.ts` (+ fuzz test), `apps/api-backend/src/modules/chat/{index,models,service}.ts`, `packages/testkit/src/mock-upstream.ts`, tests.
- **Notes:**
  - Interface exactly as §7. The chat module validates only what it needs (`model`, `messages`, `stream`) and passes unknown fields through.
  - For streaming, set `stream_options.include_usage = true` upstream; if the client did not request it, drop the usage-only chunk before forwarding (§5). [verify Gemini's compatible endpoint and Mistral return usage on streams; if not, mark `usageEstimated`]
  - Headers per §5 (hop-by-hop strip, `accept-encoding: identity`). `testkit` mock upstream: `Bun.serve({ port: 0 })` with scripted JSON/SSE responses and a record of received requests.
  - In this task, pick the first enabled mapping (router comes in M1-08) and skip billing (M1-09).
- **Acceptance:** tests against the mock: non-stream JSON returned; stream yields identical `choices` deltas then `[DONE]`; tool-call deltas preserved; SSE parser fuzz test with random chunk splits passes; upstream got `Authorization: Bearer <provider secret>` and never the OmniRoute key.
- **Depends on:** M1-04, M1-05.

### [x] M1-07 Anthropic adapter: OpenAI Chat ↔ Anthropic Messages translation
- Verified current Anthropic Messages/streaming docs and ToolChoiceNone: https://platform.claude.com/docs/en/api/messages and https://platform.claude.com/docs/en/build-with-claude/streaming. This is a new request translated from non-Claude OpenAI chat; native Anthropic/Claude Code bodies are not rewritten.
- **Goal:** Claude models are reachable through the same `/v1/chat/completions` endpoint.
- **Files:** `apps/api-backend/src/providers/anthropic.ts`, `apps/api-backend/src/translate/{openai-to-anthropic,anthropic-to-openai}.ts` + tests, fixtures under `packages/testkit/fixtures/anthropic/`.
- **Notes:** request and stream mapping per §6 (system, tools, tool results, tool_choice, stop, max_tokens default); usage from `message_start` + `message_delta`; upstream headers `x-api-key`, `anthropic-version: 2023-06-01` (this is OmniRoute's own request, not passthrough). Unsupported inputs (e.g. audio) → 400 with a clear message.
- **Acceptance:** golden tests: a 2-turn tool-use conversation translates both ways; a recorded Anthropic SSE fixture becomes OpenAI chunks with correct `tool_calls` indices and `finish_reason`; usage = fixture usage.
- **Depends on:** M1-06.

### [x] M1-08 Router: ModelProviderMapping selection and pre-first-byte fallback
- **Goal:** "selects the best provider per model" is real and documented.
- **Files:** `apps/api-backend/src/routing/{router,resolve-model,credentials}.ts` + tests, `apps/api-backend/src/modules/chat/service.ts`.
- **Notes:** §8 steps 1–6 without the breaker (M2-02): resolve slug/alias/upstream id; filter enabled + supported; order by priority then blended price; credential selection; fallback on 429/5xx/timeout **before first byte**; `x-omniroute-model` and `x-omniroute-provider` headers. Cache the catalog in memory with a 30 s TTL.
- **Acceptance:** tests with two mock upstreams: priority respected; disabled mapping skipped; first returns 503 → second serves and `attempts=2`; first stream fails after first byte → client sees the failure (no fallback); unknown model → 404 `model_not_found`.
- **Depends on:** M1-07.

### [x] M1-09 Metering and atomic credit reserve/settle
- **Goal:** every request is priced per token in integer micro-dollars and deducted atomically.
- **Files:** `apps/api-backend/src/metering/{reserve,settle,usage}.ts` + tests, `apps/api-backend/src/modules/chat/service.ts`, `apps/primary-backend/src/modules/credits/*` (`GET /credits/ledger`).
- **Notes:** §9 reserve/settle exactly; 402 `insufficient_credits` when the conditional update matches 0 rows; settle idempotent on `settle:<conversationId>`; settle runs after the stream tap finishes (non-blocking for the client); failed requests refund fully. `x-omniroute-cost-micros` on non-streaming responses.
- **Acceptance:** tests: balance 0 → 402 and upstream never called; a request with fixture usage charges exactly `costMicros(...)`; ledger RESERVE + SETTLE sum to `-cost`; `ApiKey.creditsConsumed` and `lastUsed` updated; upstream 500 → net charge 0.
- **Depends on:** M1-08.

### [x] M1-10 Conversation logging + opt-in encrypted recording with TTL
- **Goal:** "full conversation logging with token counts and cost" with privacy built in.
- **Files:** `apps/api-backend/src/metering/settle.ts`, new `apps/api-backend/src/recording/record.ts` + test, `apps/primary-backend/src/modules/apiKeys/*` (`PATCH /api-keys/:id` for `recordingEnabled`, `recordingTtlHours`), new `apps/worker/` (package `worker`: `src/index.ts`, `src/jobs/purge-recordings.ts`), root `turbo.json`.
- **Notes:** every request writes a `Conversation` row inside the settle transaction (status, tokens, cost, latency, ttft, mapping, credential, attempts, error code). If the key has recording on, also write `RequestRecording` (encrypted JSON of request body + response body or SSE event list; `expiresAt = now + ttl`). Redaction is added in M5-04; until then set `redacted=false`. Worker job deletes expired recordings every minute.
- **Acceptance:** tests: recording off → no `RequestRecording` row; on → row exists, ciphertext does not contain a known prompt string, decrypt returns it; expired row removed by the purge job; deleted key's conversations remain queryable.
- **Depends on:** M1-09.

### [x] M1-11 OpenAPI docs from TypeBox schemas
- CI follow-up: OpenAPI tests instantiate explicitly enabled apps instead of mutating env after cached imports; regression passes with admin app preloaded and covers enabled/disabled isolation.
- Verified @elysiajs/openapi 1.4.15 peer range >=1.4.0 and installed types/default endpoints /openapi and /openapi/json. Official Swagger plugin is deprecated; OpenAPI selected (https://elysiajs.com/plugins/openapi).
- **Goal:** "one schema handles runtime validation, TypeScript types and auto-generated OpenAPI docs" is demonstrable.
- **Files:** `apps/primary-backend/src/app.ts`, `apps/api-backend/src/app.ts`, both `package.json`s.
- **Notes:** add Elysia's OpenAPI plugin [verify whether the current package is `@elysiajs/openapi` or `@elysiajs/swagger`, and its default paths]; tag routes by module; hide `/internal/*` and `/hooks/*`. Docs enabled in production behind an env flag `OPENAPI_PUBLIC` (default on for the gateway, off for admin).
- **Acceptance:** test fetches the JSON spec from each app and asserts paths `/v1/chat/completions` (gateway) and `/api-keys` (admin) exist with request schemas.
- **Depends on:** M1-09.

### [x] M1-12 Dashboard: balance, usage log, request detail, keys settings
- **Goal:** the dashboard shows real spend, tokens and conversations.
- **Files:** new `apps/primary-backend/src/modules/usage/{index,models,service}.ts`, `apps/dashboard-frontend/src/pages/{Dashboard,Credits,ApiKeys}.tsx`, new `apps/dashboard-frontend/src/pages/Usage.tsx`, `apps/dashboard-frontend/src/App.tsx`, `apps/dashboard-frontend/src/components/DashboardLayout.tsx`.
- **Notes:** `GET /usage/conversations` (cursor pagination, filter by key), `GET /usage/conversations/:id` (recording decrypted server-side, owner only), `GET /usage/summary` (Postgres aggregates for now). Pages use `useElysiaClient()` + React Query like the existing pages; shadcn components; money via `formatUsd`. Keys page: toggles for recording + TTL. Keep the existing visual style.
- **Acceptance:** `bun run check-types` passes; admin API tests for the three endpoints (ownership enforced: another user's conversation → 404); manual check listed in the PR: sign in, make a request with `curl`, see it on Usage.
- **Depends on:** M1-10.

### [x] M1-13 Parity end-to-end test and README quickstart
- **Goal:** one test file proves every LinkedIn claim; README tells the truth.
- **Files:** new `tests/e2e/parity.test.ts` (root, uses testkit), new `scripts/smoke-providers.ts`, `README.md` (replace "OpenRouter clone ... learning journey" framing with a product README; keep the learning notes in `docs/learning/` by moving `Guide.md`, `README_TRACEBACK.md`), `docs/LINKEDIN_PARITY.md` (mark rows done), `apps/dashboard-frontend/src/pages/Landing.tsx` (claims must match reality).
- **Notes:** the e2e test boots admin + gateway in-process against the test DB and four mock upstreams (OpenAI, Anthropic, Gemini-compatible, Mistral) and walks the parity table: sign up → cookie flags → create key → chat on each provider with one key → priority + fallback → cost charged in integer micros → conversation rows → soft delete → 401 on gateway and history still listed → OpenAPI JSON present. `smoke-providers.ts` does one real call per provider with real keys (manual, never in CI).
- **Acceptance:** `bun test tests/e2e/parity.test.ts` passes in CI; `bun run scripts/smoke-providers.ts` documented in README (Pratham runs it with real keys and pastes the output into the PR).
- **Depends on:** M1-11, M1-12.
- **Evidence:** local mock parity test passes; wired into CI. Live smoke awaits owner keys. LinkedIn rows requiring M2/M3 remain pending rather than claiming unimplemented hardening or SDK conformance.

---

## M2: Production hardening

### [x] M2-01 Redis key cache and per-key rate limits
- **Goal:** keep Postgres off the hot path for auth; protect upstream quotas.
- **Files:** `apps/api-backend/src/lib/auth.ts`, new `apps/api-backend/src/lib/ratelimit.ts` + tests, `apps/primary-backend/src/modules/apiKeys/service.ts` (invalidate on disable/delete/patch), migration for `ApiKey.rpmLimit`.
- **Notes:** cache `apikey:{hash}` → JSON (60 s TTL), delete on change and publish an invalidation message; sliding or fixed window per key; 429 with `retry-after` ≤ 60 in the endpoint's format.
- **Acceptance:** tests: disabling a key takes effect on the next request (no stale cache); `rpmLimit=2` → third request in the minute gets 429 with `retry-after`.
- **Depends on:** M1-13.

### [x] M2-02 Retries, timeouts, circuit breaker, provider health
- **Goal:** resilient routing as in §8.
- **Files:** `apps/api-backend/src/routing/{retry,breaker,timeouts}.ts` + tests, `apps/api-backend/src/routing/router.ts`, new `apps/primary-backend/src/modules/health/*`, dashboard provider-health widget on `Dashboard.tsx`.
- **Notes:** exponential backoff with full jitter; three timeouts with `AbortController`; Redis-backed breaker per credential; credential cooldown after 429 using upstream `retry-after`; breaker state exposed at `GET /health/providers`.
- **Acceptance:** tests with mock upstreams: 5 consecutive 503s open the breaker and the next request skips that credential without calling it; after `CB_OPEN_SECONDS` one probe is sent; a hung upstream hits the first-byte timeout and falls back.
- **Depends on:** M2-01.

### [x] M2-03 Request IDs, structured logs, security headers, limits, graceful shutdown
- **Goal:** operable services.
- **Files:** `apps/api-backend/src/app.ts`, `apps/primary-backend/src/app.ts`, `apps/primary-backend/src/index.ts`, `apps/api-backend/src/index.ts`, `packages/shared/src/log.ts`.
- **Notes:** `x-omniroute-request-id` = `Conversation.id`; JSON access log line per request without bodies; admin security headers (§15); `MAX_BODY_BYTES` → 413; on SIGTERM stop accepting, wait for in-flight streams up to 30 s, close Prisma/Redis.
- **Acceptance:** tests: oversized body → 413; admin responses carry the security headers; a log line for a request contains `request_id` and no `messages` field.
- **Depends on:** M2-01.

### [x] M2-04 Event stream and worker
- **Goal:** move non-billing side effects off the hot path (logging fails open).
- **Files:** new `packages/shared/src/events.ts` (event types + `publish()` via `XADD omniroute:events`), `apps/api-backend/src/metering/settle.ts`, `apps/worker/src/{index,consumer}.ts`, `apps/worker/src/jobs/orphan-reserves.ts` + tests.
- **Notes:** consumer group `workers`, `XREADGROUP` with block, `XACK` after handling, retry pending entries with `XAUTOCLAIM` [verify ioredis method names]. Events now: `request.completed`. Jobs: purge recordings (from M1-10), orphan-reserve sweeper (§9). If Redis is down at publish time, log and drop analytics events (billing already committed in Postgres).
- **Acceptance:** tests: an event published is consumed once and acked; a consumer crash leaves it pending and a second consumer claims it; orphan RESERVE older than the threshold gets settled and an audit-style log line written.
- **Depends on:** M2-03.
- **Verified:** reused Bun 1.3.9 RedisClient.send (installed bun-types/redis.d.ts), not ioredis. Integration tests confirm XREADGROUP returns a stream-name object and XAUTOCLAIM returns an array. Orphan review is recorded in ledger notes and an ADMIN_ACTION log; hash-chained audit storage belongs to M5-07.

### [x] M2-05 Admin catalog API and admin page
- [x] API part: admin CRUD and catalog listing, exact dollar-string price conversion, Redis version invalidation on next gateway request; history-bearing mappings reject deletion. UI part uses the original dashboard components; catalog acceptance test passes.
- **Goal:** models, providers, mappings and prices are editable without seeds.
- **Files:** new `apps/primary-backend/src/modules/catalogAdmin/{index,models,service}.ts`, new `apps/dashboard-frontend/src/pages/Admin.tsx`, `App.tsx`.
- **Notes:** admin-only CRUD per §4.2; price inputs in dollars per million tokens converted to micros server-side with string math (no floats); changes bump a `catalog:version` key in Redis so gateways reload the catalog cache.
- **Acceptance:** tests: member → 403; admin creates a mapping and the gateway routes to it within one request after the version bump; `"0.05"` $/MTok stores `50000`.
- **Depends on:** M2-01.

### [x] M2-06 Dockerfiles and one-command Compose
- Evidence: full Compose build/start, readiness/admin/dashboard/assets HTTP 200, application UID 1000 and mock JSON/SSE checks pass. Accepted speed-mode exception: Docker build/runtime proof.
- **Goal:** `docker compose up` runs the whole stack locally (and the same images deploy to a VM with Neon as `DATABASE_URL`).
- **Files:** new `deploy/Dockerfile.bun` (multi-stage, targets `gateway`, `admin`, `dashboard`, `worker`, `migrate`, `mock-upstream`), new `docker-compose.yml`, new `.dockerignore`, new `docs/deploy.md`.
- **Notes:** base image `oven/bun:1.3.9` [verify tag exists]; non-root user; `bun install --frozen-lockfile --production` in the runtime stage; healthchecks; compose per §17 (postgres, redis, migrate, gateway, admin, dashboard, worker; ClickHouse/Jaeger added in M7). `docs/deploy.md` covers Neon (`DATABASE_URL` with `sslmode=require`) and secrets via env.
- **Acceptance:** `docker compose up -d --build && sleep 20 && curl -fsS localhost:4000/readyz && curl -fsS localhost:3000/models` succeeds; images run as non-root (`docker compose exec gateway id -u` ≠ 0).
- **Depends on:** M2-04.

### [x] M2-07 Billing correctness under concurrency
- **Goal:** prove the atomic deduction claim.
- **Files:** new `tests/billing/concurrency.test.ts`, maybe `apps/api-backend/src/metering/*` fixes.
- **Notes:** user balance covers exactly 10 requests at the mock's fixed usage; fire 100 concurrent requests; assert ≤ 10 succeed (or at most 11 if overage rules allow), the rest get 402, final balance ≥ `-(max single overage)`, and `credits == sum(ledger)`. Also kill the gateway mid-request in a second test and verify the sweeper settles the orphan.
- **Acceptance:** `bun test tests/billing` passes 5 times in a row (`for i in 1 2 3 4 5; do bun test tests/billing || exit 1; done`).
- **Depends on:** M2-04.

### [x] M2-08 Provider presets and free-tier catalog
- **Goal:** adding a provider is one preset entry plus an API key, no new code, and free-tier models are first-class.
- **Files:** new `packages/db/prisma/provider-presets.json`, `packages/db/prisma/seed-presets.ts`, `scripts/providers-import-env.ts` (extend), `apps/dashboard-frontend/src/pages/Providers.tsx` (list, add key, "free" badge), tests. Prisma: `Provider.freeTier Json?` and `ModelProviderMapping.isFree Boolean @default(false)` (migration + `db:drift` clean).
- **Notes:**
  - Every preset is an `OPENAI_COMPATIBLE` provider (or the existing kind) with: `slug`, `baseUrl`, `envKey`, `freeTier: { kind: "quota" | "trial" | "local" | "none", limitsNote, sourceUrl, checkedAt }`, and a short model list (`upstreamModelId`, context, `isFree`).
  - Seed these presets **disabled and without credentials**; a provider turns on only when the user adds a key (dashboard or `providers:import-env`). Env keys: `GROQ_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`, GitHub Models retired; no active token configuration.
  - Starting presets (Codex must confirm each base URL and model ID against the provider's official docs before committing; anything not confirmed gets `[unverified]` in `limitsNote` and stays disabled):
    - Groq: `https://api.groq.com/openai/v1` [verify]. Free models, e.g. `openai/gpt-oss-120b`.
    - Google Gemini: `https://generativelanguage.googleapis.com/v1beta/openai/` (already in M1-06). Free tier models, e.g. a Flash and a Flash-Lite model; exact limits are only visible in AI Studio, so do not hardcode numbers.
    - OpenRouter: `https://openrouter.ai/api/v1`. Models whose ID ends in `:free`.
    - Mistral: `https://api.mistral.ai/v1`. Free availability changes (sources disagree); mark `[unverified]`.
    - Cerebras: `https://api.cerebras.ai/v1` [verify]. Sources disagree on whether there is a permanent free tier; mark `[unverified]`.
    - GitHub Models [verify base URL].
  - **Do not invent limits.** `limitsNote` is free text with a `checkedAt` date and a source URL; the gateway never enforces a number taken from it (M2-09 learns limits from real 429s). Free-tier prices are 0 only for mappings marked `isFree`; paid mappings use `pricing.json` (M1-01 rule: no invented prices).
  - Rules: users bring their own key; no pooling or sharing free keys across users, no key resale. Say so in the Providers page and `docs/providers.md`.
  - `GET /v1/models` marks free models (`omniroute: { free: true }`).
- **Acceptance:** update the M1-01 seed test to assert "at least the 5 core providers" (presets add more, disabled). `bun run db:seed` creates the presets disabled; tests: adding a key via the admin endpoint enables the provider and its models appear in `/v1/models` with `free: true`; a provider with no key never appears; `bun run db:drift` exits 0; a unit test fails if any preset lacks `sourceUrl` or `checkedAt`.
- **Depends on:** M1-06, M2-05.

### [x] M2-09 Free-tier quota handling and free-first routing
- **Goal:** free models are used first when asked, and hitting a free quota falls through cleanly instead of failing.
- **Files:** `apps/api-backend/src/router/{select,free-quota}.ts`, `apps/api-backend/src/lua/free-quota.lua` (if needed), tests, `docs/providers.md`.
- **Notes:**
  - Classify a free-tier 429 or quota error as fallback-class (reuse M2-02 breaker) and store `free:{credentialId}:until` in Redis from `retry-after` (or until the next UTC midnight when no header is present). While set, skip that mapping instead of retrying it.
  - New routing option `prefer: "free"` per key or per request header `x-omniroute-prefer: free`: order candidates by `isFree` first, then priority. Default stays unchanged (priority, then price).
  - Per-request cost for a free mapping is 0 micros; the ledger still records the request and token counts so usage and cost-saved numbers are real.
  - If Redis is down, ignore the skip list (never fail routing because of it).
- **Acceptance:** tests with mock upstreams: free mapping returns 429 with `retry-after: 3600` → next request skips it with no extra upstream call and is served by the paid mapping; after the TTL the free mapping is tried again; `prefer: free` serves from the free mapping when healthy; cost charged is 0 and the Conversation row has `costMicros = 0`.
- **Depends on:** M2-02, M2-08.

### [x] M2-10 Local models (Ollama and other local OpenAI-compatible servers)
- **Goal:** run completely free with a local model, with no keys.
- **Files:** `apps/api-backend/src/providers/openai-compatible.ts` (small change), `provider-presets.json` entry, `docs/providers.md`, tests.
- **Notes:**
  - Preset `ollama`: base URL `http://localhost:11434/v1` [verify], no auth header. Models are listed from the user's installed models via the admin "Refresh models" action (calls the local server's model list), not hardcoded.
  - SSRF rule: private and loopback base URLs are rejected for every provider **except** presets with `kind: "local"` and only when an admin sets them. Test that a user-created provider pointing at `169.254.169.254` or `http://localhost` is rejected.
  - Local models are `isFree = true` and `supportsTools` must come from the model list, not assumed.
  - Inside Docker, the base URL needs `host.docker.internal`; document it.
- **Acceptance:** tests with a mock "local" server: provider created via preset serves a chat; metadata endpoint address rejected; manual: with Ollama running, one chat completes through the gateway (note in PR).
- **Depends on:** M2-08.

### [x] M2-11 Data export, backup and delete
- **Goal:** the user owns their data.
- **Files:** `apps/primary-backend/src/modules/data/{index,service}.ts`, `scripts/backup.ts`, Settings page section, tests, `docs/data.md`.
- **Notes:** `GET /me/export` (JSON or NDJSON stream of conversations and ledger, recordings only if recording was on, no provider secrets); `omniroute backup` command wrapper later in M4; "Delete my data" requires re-entering the password and writes an audit-style log line; deletion is a hard delete of the user's rows by an explicit action (this is the one hard-delete path, documented).
- **Acceptance:** tests: export contains only the caller's rows; another user's export never includes them; delete removes conversations and recordings and keeps nothing readable; wrong password → 403.
- **Depends on:** M1-10.

### [x] M2-12 Logs explorer (Requests, Attempts, Sessions)
- **Goal:** debugging a request takes one click.
- **Files:** `apps/dashboard-frontend/src/pages/Logs.tsx` (+ components), `apps/primary-backend/src/modules/logs/*`, tests.
- **Notes:** three tabs: Requests, Attempts (one row per upstream call, with fallback reason) and Sessions (grouped by run id from M4 or by key until then). Histogram of requests over time above the table, filters (model, provider, status, free/paid), and a side sheet per row showing the provider waterfall, tokens, cost, latency, ttft and the `x-omniroute-*` headers. Keep the layout inspired by the OpenRouter logs page, not copied.
- **Acceptance:** `bun run check-types` passes; tests for the filter query builder; PR has screenshots.
- **Depends on:** M1-12, M2-04.

### [x] M2-13 Error catalog
- **Goal:** every gateway-generated error is documented and actionable.
- **Files:** `packages/shared/src/errors.ts` (code → status, message, fix), `docs/errors.md` (generated), tests.
- **Notes:** each code (`budget_exceeded`, `run_killed`, `model_not_found`, `provider_unavailable`, `budget_unavailable`, `guard_blocked`, ...) has a one-line fix; error bodies include `omniroute.docs` link text (not a live URL until docs are hosted). Provider errors still pass through unchanged.
- **Acceptance:** test fails if a code is thrown anywhere but is missing from the catalog; `docs/errors.md` is up to date (`bun run docs:errors` produces no diff).
- **Depends on:** M2-03.

---

## M3: Full API and conformance (Claude Code, Codex, pi)

### [x] M3-01 Protocol module: client detection and header rules
- **Goal:** one place enforces §5.
- **Files:** new `apps/api-backend/src/protocol/{detect-client,headers,rules}.ts` + tests, migration for `ClientKind` and `Conversation.client`.
- **Notes:** `detectClient(headers)` per §10 table; `upstreamHeaders(inbound, target)` and `clientHeaders(upstream)` implement strip/forward lists; `isAnthropicPassthrough(endpoint, target)`; a `assertNoBodyMutation()` dev-mode guard comparing SHA-256 of received vs sent bytes for Anthropic passthrough (throws in tests, logs in prod).
- **Acceptance:** unit tests for every header rule (anthropic-beta multi-value preserved exactly, `x-omniroute-*` stripped, `content-encoding` removed downstream) and client detection cases.
- **Depends on:** M2-07.
- **Verified:** Anthropic gateway protocol reference https://code.claude.com/docs/en/llm-gateway-protocol; claude-cli/ prefix confirmed in the installed Claude Code binary. Codex originator codex_cli_rs confirmed in https://github.com/openai/codex/blob/main/codex-rs/login/src/auth/default_client.rs. Explicit launcher hints work without native identity headers. Client migration applied to dev and test; header and adapter tests pass.

### [x] M3-02 `/v1/messages` byte-for-byte Anthropic passthrough
- **Goal:** Claude Code works through OmniRoute without losing caching or beta features.
- **Files:** new `apps/api-backend/src/modules/messages/{index,models,service}.ts`, `apps/api-backend/src/providers/anthropic.ts` (passthrough path), `apps/api-backend/src/stream/tap.ts` + tests.
- **Notes:** read `arrayBuffer()` once; parse a copy for `model`/`stream`/`max_tokens`; route to Anthropic mappings with `upstreamModelId === model`; forward bytes; `tee()` the response; tap collects usage (incl. cache tokens) and settles; provider errors returned unchanged (status, body, `retry-after`, `request-id`, `anthropic-ratelimit-*`); gateway-generated errors in Anthropic shape. No Ajv/TypeBox body validation that could reject unknown fields.
- **Acceptance:** tests with the mock upstream: SHA-256 of body received upstream == body sent by client (including `cache_control` and a `system` array); `anthropic-beta: a,b` and `anthropic-version` arrive verbatim; SSE bytes to the client equal mock bytes; upstream 400 body returned unchanged; cache tokens billed at cache prices.
- **Depends on:** M3-01.

### [x] M3-03 `/v1/messages/count_tokens` and dual-format `/v1/models`
- **Goal:** complete Claude Code's optional endpoints.
- **Files:** `apps/api-backend/src/modules/messages/*`, `apps/api-backend/src/modules/models/*`.
- **Notes:** count_tokens passthrough, key-authenticated, not billed, logged with `costMicros=0`; `/v1/models` returns Anthropic-style list when `anthropic-version` is present [verify what Claude Code's discovery expects], OpenAI list otherwise.
- **Acceptance:** tests for both formats and that count_tokens does not change the balance.
- **Depends on:** M3-02.
- **Verified:** official anthropic-sdk-typescript src/resources/models.ts and src/core/pagination.ts define model type/display_name/created_at and has_more/first_id/last_id. The SDK explicitly permits epoch when model release date is unknown. Both discovery formats and unchanged count-token balance pass acceptance tests.

### [x] M3-04 Claude upstream credential failover and Claude-only guard
- **Goal:** resilience for Claude traffic without touching the body.
- **Files:** `apps/api-backend/src/routing/router.ts`, `apps/api-backend/src/modules/messages/service.ts`, tests.
- **Notes:** for Claude Code requests, only `ANTHROPIC` providers are candidates (§5.6); on 429/529/5xx before the first byte, retry the same bytes with the next Anthropic credential; if none left, return the last upstream error unchanged.
- **Acceptance:** tests: two Anthropic credentials, first returns 429 → second serves with identical body hash; a Claude Code request for a model whose only mapping is non-Anthropic → 404 with a message saying Claude Code is Claude-only.
- **Depends on:** M3-02.

### [x] M3-05 `/v1/responses` passthrough for Codex
- **Goal:** Codex works with `wire_api = "responses"`.
- **Files:** new `apps/api-backend/src/modules/responses/{index,models,service}.ts`, new `apps/api-backend/src/providers/openai-responses.ts` + tests, fixtures `packages/testkit/fixtures/responses/`.
- **Notes:** forward to OpenAI `POST /v1/responses`; stream passthrough with tap; usage from `response.completed`; errors unchanged; tool/function-call events untouched. Only OpenAI (or OpenAI-compatible providers that implement Responses [verify per provider]) are candidates. Do not depend on `previous_response_id` server state [verify whether Codex sends `store: false` and full input each turn; if it relies on stored responses, document that the same upstream credential must be used for a run].
- **Acceptance:** tests with a recorded-style Responses SSE fixture: event order unchanged; usage billed from `response.completed`; function-call argument deltas pass through.
- **Depends on:** M3-01.

### [x] M3-06 `/v1/messages` translation for non-Claude-Code clients
- **Goal:** pi and SDKs using the Anthropic format can reach non-Anthropic models.
- **Files:** `apps/api-backend/src/translate/{anthropic-request-to-openai,openai-stream-to-anthropic}.ts` + tests, `apps/api-backend/src/modules/messages/service.ts`.
- **Notes:** only when the client is **not** Claude Code and the resolved provider is not Anthropic. Emit valid Anthropic SSE event order (§6). Claude Code requests never take this path.
- **Acceptance:** golden tests: Anthropic-format tool-use request → OpenAI upstream → Anthropic SSE with correct `content_block_*` and `message_delta.usage`; a request with `x-claude-code-session-id` for a non-Anthropic model → 404 (never translated).
- **Depends on:** M3-04.

### [x] M3-07 Conformance harness and fixture recorder
- **Goal:** a published, repeatable suite (harness engineering for the gateway itself).
- **Files:** new `conformance/README.md`, `conformance/fixture.schema.json`, `conformance/runner.ts`, `conformance/recorder.ts`, root `package.json` (`conformance`), `packages/testkit/src/mock-upstream.ts` (replay mode).
- **Notes:** fixture = `{ name, client, endpoint, request: {headers, bodyBase64}, upstream: {status, headers, bodyBase64 | sseEvents[]}, expect: {...} }`. Runner boots the gateway against a mock upstream that replays the fixture and checks: body hash equality (Anthropic), header equality for listed headers, client-received SSE equals upstream SSE (passthrough) or matches expected events (translation), status/body pass-through for errors, billed usage. Recorder: a dev-only flag `CONFORMANCE_RECORD_DIR` that writes fixtures from real traffic with **secrets scrubbed** (auth headers removed; Agent Guard detectors once M5 lands; until then a key-pattern scrubber) — off by default, refuses to start when `NODE_ENV=production`.
- **Acceptance:** `bun run conformance` runs and reports `N passed`; recorder unit test shows auth headers absent from a written fixture.
- **Depends on:** M3-02, M3-05.

### [x] M3-08 Claude Code conformance fixtures
- **Goal:** prove the protocol rules for Claude Code.
- **Files:** `conformance/fixtures/claude-code/*.json` (≥ 8), `docs/clients/claude-code.md`.
- **Notes:** cases: non-stream; stream with thinking + tool_use; `cache_control` on system and messages; multiple `anthropic-beta` values; subagent headers present; hint headers present and absent; upstream 400 pass-through; upstream 429 with `retry-after` pass-through; gateway kill (added in M4, mark `pending` until then); count_tokens. Hand-built from the documented shapes first; replace with recorded ones from Pratham's real sessions via the recorder (scrubbed) when available.
- **Acceptance:** `bun run conformance -- --client claude-code` all pass (pending ones reported as skipped).
- **Depends on:** M3-07.

### [ ] M3-09 Codex conformance fixtures and client guide
- **Goal:** prove Codex works; document the config.
- **Files:** `conformance/fixtures/codex/*.json` (≥ 5), `docs/clients/codex.md`.
- **Notes:** cases: streaming text; function call with argument deltas; reasoning items present; upstream error pass-through; usage billing. `docs/clients/codex.md` uses the §18 config; it lists every **[verify]** item (`env_http_headers`, `wire_api = "chat"` status, headers Codex sends) and how Pratham checked it. Pratham records at least two real Codex sessions with the recorder and commits scrubbed fixtures.
- **Acceptance:** `bun run conformance -- --client codex` all pass; the guide's config block is copy-pasteable.
- **Depends on:** M3-07.
- **Held by owner:** Real Codex session recordings are deferred. Five hand-built fixtures and verified configuration remain available. M3-09 stays unchecked pending two recorded and reviewed live sessions. The owner explicitly authorized proceeding to M3-10 using mock fixtures.

### [x] M3-10 pi + OpenAI SDK conformance, CI job
- **Goal:** cover the remaining clients and run everything on every PR.
- **Files:** `conformance/fixtures/{pi,openai-sdk}/*.json`, `docs/clients/pi.md`, `.github/workflows/ci.yml` (new `conformance` job), new `.github/actions/conformance/action.yml` (composite action others can reuse).
- **Notes:** pi via `openai-completions` and `anthropic-messages` [verify pi's provider config]; OpenAI SDK chat stream with `include_usage` requested and not requested.
- **Acceptance:** CI shows a green `conformance` job; `bun run conformance` total ≥ 20 fixtures passing.
- **Depends on:** M3-08, M3-09.
- **Owner exception:** M3-09 live evidence is held by request. Mock conformance passes 20 fixtures with one pending M4 kill-switch case; the dedicated CI job enforces this minimum. pi config verified against official pi-mono docs/models.md and packages/ai/src/types.ts.

### [ ] M3-11 Live smoke checklist and daily-use setup
- **Goal:** Pratham can run his own Claude Code, Codex and pi traffic through OmniRoute (PRD gate).
- **Files:** new `docs/clients/smoke-checklist.md`, new `scripts/smoke-agents.sh`.
- **Notes:** the script prints the env/config for each agent, sends one request per agent endpoint with `curl`, and checks the resulting `Conversation` rows via the admin API. Manual part: run each real agent for one task and tick the checklist (cache read tokens > 0 on the second Claude Code turn; Codex completes a tool call; pi completes one turn).
- **Acceptance:** `bash scripts/smoke-agents.sh` exits 0 against the compose stack with mock upstreams (`SMOKE_MOCK=1`); the checklist is filled in by Pratham in the PR description.
- **Depends on:** M3-10.

### [ ] M3-12 (stretch) Responses → Chat translation for non-OpenAI upstreams
- **Goal:** Codex can use non-OpenAI models.
- **Files:** `apps/api-backend/src/translate/responses-*.ts` + tests.
- **Notes:** only text + function calls; reasoning items dropped with a warning header; mark unsupported features clearly. Skip unless Pratham asks.
- **Acceptance:** golden tests for a text turn and a function-call turn.
- **Depends on:** M3-10.

---

## M4: Run Ledger + Model Ladder

### [ ] M4-01 Run Ledger schema and run identification
- **Goal:** every request belongs to a run tree node.
- **Files:** `packages/db/prisma/schema.prisma` + migration (`Run`, `RunNode`, `RunStatus`, `RunNodeKind`, `Conversation.runNodeId`, `ApiKey.default*BudgetMicros`), new `apps/api-backend/src/ledger/{identify,tree}.ts` + tests.
- **Notes:** §10 table and tree rules; Redis cache of node ids; synthetic runs for header-less clients; `x-omniroute-run-id` response header.
- **Acceptance:** tests: Claude Code headers with a subagent and a nested agent create Run → AGENT(main) and AGENT(sub) with correct parent; same headers again do not create duplicates; no headers → synthetic run reused within the idle window, new one after it.
- **Depends on:** M3-10.

### [ ] M4-02 Live counters, caps and kill switch
- **Goal:** per-run, per-agent and per-prompt caps that actually stop the agent.
- **Files:** new `apps/api-backend/src/ledger/{counters,caps,kill}.ts`, `apps/api-backend/src/ledger/lua/{check.lua,settle.lua}`, tests, `conformance/fixtures/claude-code/kill-switch.json` (un-pend), new `tests/e2e/looping-agent.test.ts`.
- **Notes:** §9 Redis section exactly; budgets from the run or key defaults; kill response §4.1 with `retry-after: KILL_RETRY_AFTER_SECONDS`; fail closed with 503 when Redis is unavailable; `RUN_KILL` audit-style log (audit table arrives in M5-07; until then a log line + `Run.killReason`). The looping-agent test is a fake client that repeats the same request; set a cap of 5× one request's cost.
- **Acceptance:** looping test: the run is refused on the first request after settled spend ≥ cap, response is 429 with `retry-after` > 60 in Anthropic shape for a Claude Code fixture and OpenAI shape for an SDK client; with Redis stopped (testkit helper), requests get 503 `budget_unavailable`.
- **Depends on:** M4-01.

### [ ] M4-03 Runs admin API and live event feed
- **Goal:** CLI, TUI and dashboard can see and control runs.
- **Files:** new `apps/primary-backend/src/modules/runs/{index,models,service}.ts`, `apps/primary-backend/src/middleware.ts` (accept Bearer API keys), worker job persisting Redis totals to Postgres.
- **Notes:** endpoints per §4.2 (`kill`, `budget`, `pin`, list, tree, ladder-events); `GET /runs/stream` is SSE built from a `ReadableStream` that subscribes to `run-events:{userId}` (Redis pub/sub; one subscriber connection per process); heartbeat comment every 15 s on this admin stream (this is OmniRoute's own stream, not a proxied one). Kill sets Redis `killed` and Postgres status.
- **Acceptance:** tests: kill via API → next gateway request for that run gets 429; budget update takes effect on the next request; SSE client receives an event within 1 s of a settle (test with a short timeout); another user's run → 404.
- **Depends on:** M4-02.

### [ ] M4-04 Dashboard live run tree
- **Goal:** watch spend per run and subagent as it happens; stop runs from the UI.
- **Files:** new `apps/dashboard-frontend/src/pages/{Runs,RunDetail}.tsx`, new `apps/dashboard-frontend/src/hooks/useRunEvents.ts`, `App.tsx`, `DashboardLayout.tsx`.
- **Notes:** `EventSource` with `withCredentials: true` to `/runs/stream`; tree view with spend bars; node turns red when killed or over budget; "Stop run", "Set budget", "Pin model" actions; show `x-omniroute-model` switches from ladder events.
- **Acceptance:** `bun run check-types` passes; PR includes a short screen recording or screenshots of a fake looping run turning red.
- **Depends on:** M4-03.

### [ ] M4-05 Model Ladder engine (applied for OpenAI-format clients, advisory for Claude)
- **Goal:** downgrade on limits/budget, upgrade on struggle, pins, request-class rules, with visible switching.
- **Files:** migration (`Policy`, `PolicyKind`, `LadderEvent`), new `apps/api-backend/src/ladder/{policy,engine,signals}.ts` + tests, new `apps/primary-backend/src/modules/policies/{index,models,service}.ts`, `apps/api-backend/src/modules/{chat,responses,messages}/service.ts`.
- **Notes:** YAML format and precedence per §11; validate with TypeBox after `yaml` parse; signals: upstream 429/529 (with reset time), budget %, repeated identical tool errors (hash of tool name + error text from `tool_result`/`function_call_output` items in the request), request class header. Apply only to OpenAI Chat/Responses bodies from non-Claude clients by setting the upstream `model`; for Anthropic traffic record `applied:false` and set `x-omniroute-ladder: advice:<model>`. Enforce `min_turns_between_switches` and `max_switches_per_run`. Codex: on a 400 right after a switch, retry once on the original model and disable switching for that run.
- **Acceptance:** tests: 429 from model A → next request served by B with `x-omniroute-ladder: applied:A->B`; 80% budget → downgrade; 3 identical tool errors → upgrade for 3 turns then back; pin overrides rules; Claude Code request → upstream body hash unchanged and advice header present; invalid YAML → 400 with the line number.
- **Depends on:** M4-03.

### [ ] M4-06 Go CLI skeleton (`omniroute`)
- **Goal:** a single-binary CLI for runs.
- **Files:** new `apps/cli/` (`go.mod` module `github.com/pratham-2097/OmniRoute/apps/cli`, `main.go`, `cmd/{root,login,runs,kill,budget,pin}.go`, `internal/api/client.go`, `internal/config/config.go`, tests), `apps/cli/package.json` (scripts `test: go test ./...`, `lint: go vet ./...`, `check-types: go build ./...`), CI Go setup.
- **Notes:** Cobra for commands [verify current module path/version]; config in `~/.config/omniroute/config.json` (admin URL, gateway URL, API key read from `OMNIROUTE_API_KEY` env first); commands: `runs [--active]`, `kill <run>`, `budget <run> <usd>`, `pin <run> <model> [--turns N]`, `unpin <run>`. Money parsed as decimal strings → micros without floats.
- **Acceptance:** `cd apps/cli && go vet ./... && go test ./...` passes; tests use `httptest.Server` to assert request paths and bodies; `go build -o bin/omniroute .` produces a binary that prints help.
- **Depends on:** M4-03.

### [ ] M4-07 Launchers: `omniroute claude` and `omniroute codex`
- **Goal:** one command starts an agent wired to the gateway with run ids, hint headers and launch-time model mapping.
- **Files:** `apps/cli/cmd/{claude,codex}.go`, `apps/cli/internal/launch/*.go` + tests, `docs/clients/{claude-code,codex}.md`.
- **Notes:** `omniroute claude [-- args]`: generate a run id, set `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN` (or `ANTHROPIC_API_KEY` [verify]), `CLAUDE_CODE_GATEWAY_HINT_HEADERS=1`, `OMNIROUTE_RUN_ID`, model env vars from the ladder policy's `claude_launch` [verify Claude Code's env var names], optionally `--budget 0.50` (calls the admin API to pre-create the run budget keyed by session id once the first request arrives, or by `x-omniroute-run-id` via `ANTHROPIC_CUSTOM_HEADERS` [verify]); then `exec` `claude`. `omniroute codex`: generate `OMNIROUTE_RUN_ID`, pass Codex config overrides for the `omniroute` provider [verify Codex's `-c key=value` override support and `env_http_headers`], then `exec` `codex`.
- **Acceptance:** unit tests assert the produced env/args (no real agents launched); `omniroute claude --dry-run` prints the env without secrets (key masked).
- **Depends on:** M4-05, M4-06.

### [ ] M4-08 Bubble Tea TUI
- **Goal:** live run tree in the terminal with keyboard control.
- **Files:** `apps/cli/cmd/tui.go`, `apps/cli/internal/tui/{model,view,keys,stream}.go` + tests.
- **Notes:** Bubble Tea + Lip Gloss [verify which major you install; v1 and v2 differ; this spec assumes the `Init/Update/View` model]; consume `/runs/stream` (SSE) in a goroutine and send messages into the program; keys: `↑/↓` select, `u`/`d` move the selected run up/down the ladder (creates a pin to the next/previous step), `k` kill (confirm), `b` set budget (text input), `q` quit. Show spend, budget %, model, last ladder event, red when killed.
- **Acceptance:** `go test ./internal/tui/...` covers `Update` for each key with a fake API; manual: `omniroute tui` against the compose stack shows a run from `scripts/smoke-agents.sh`.
- **Depends on:** M4-07.

### [ ] M4-09 MCP server with `request_upgrade`
- **Goal:** the agent can ask for a stronger model; OmniRoute approves or refuses by policy.
- **Files:** new `apps/mcp-server/` (`package.json`, `src/index.ts`, tests), `apps/primary-backend/src/modules/runs/*` (`POST /runs/:id/upgrade-requests`), docs.
- **Notes:** stdio transport with `@modelcontextprotocol/sdk` [verify current tool-registration API and zod requirement]; tool `request_upgrade({tier: "up" | modelSlug, reason, turns})`; run id from `OMNIROUTE_RUN_ID` else most recent active run of the key; admin API evaluates `mcp_request_upgrade` policy + budget headroom, creates a time-boxed pin on approval, logs the request; the tool returns `approved/refused` with a reason the model can read. For Claude Code runs the approval is advisory (§11) and the tool result says so.
- **Acceptance:** tests: policy allows → pin created for `turns`; no headroom → refused with reason; unit test of the MCP handler with a fake API; docs show the config snippet for Claude Code and Codex [verify both clients' MCP config syntax].
- **Depends on:** M4-05.

### [ ] M4-10 Terminal control agent (`omniroute ask`)
- **Goal:** plain-language control: "use the strongest model for 3 turns and cap this run at $2".
- **Files:** `apps/cli/cmd/ask.go`, `apps/cli/internal/agent/{tools,loop}.go` + tests.
- **Notes:** calls the gateway's `/v1/chat/completions` with the user's key and a small tool set (`list_runs`, `pin_model`, `unpin`, `set_budget`, `kill_run`); model from `OMNIROUTE_CONTROL_MODEL`; prints the planned actions and asks `y/N` before executing (skip with `--yes`); max 3 tool rounds; never executes anything except these admin API calls.
- **Acceptance:** tests with a fake gateway returning scripted `tool_calls`: actions map to the right admin API calls; declining the confirmation executes nothing.
- **Depends on:** M4-06.

### [ ] M4-11 Run Ledger demo script
- **Goal:** the PRD demo works end to end.
- **Files:** new `scripts/demo-run-ledger.sh`, `docs/demo.md` (start).
- **Notes:** starts the stack with mock upstreams, launches a fake looping "subagent" client with Claude Code headers and a $0.50 cap, shows the TUI/dashboard turning red, prints the 429 + `retry-after`. Real Claude Code variant documented for Pratham to record.
- **Acceptance:** `bash scripts/demo-run-ledger.sh` exits 0 and its output contains `429` and `retry-after: 300`.
- **Depends on:** M4-04, M4-08.

### [ ] M4-12 `omniroute init` and `omniroute doctor`
- **Goal:** first-run setup with no manual config, and a command that explains what is broken.
- **Files:** `apps/cli/cmd/{init,doctor}.go`, `apps/cli/internal/checks/*.go`, tests.
- **Notes:** `init` asks for the gateway URL and API key (or reads env), writes `~/.config/omniroute/config.json`, and prints the exact client setup (Claude Code env vars, Codex `config.toml` block). `doctor` checks: gateway reachable, key valid, Redis and DB readiness via `/readyz`, at least one provider key present, which clients are detected, and whether hint headers are set for Claude Code. Output is pass/fail lines with a fix for each failure.
- **Acceptance:** Go tests with a fake server for each failing check; `omniroute doctor` exits non-zero when a check fails.
- **Depends on:** M4-06.

### [ ] M4-13 `.omniroute.yaml` profiles, defaults and soft/hard kill with Resume
- **Goal:** sensible defaults per project, and a stop that does not lose work.
- **Files:** `packages/shared/src/project-config.ts` (schema), `apps/api-backend/src/ledger/{kill,resume}.ts`, `apps/cli/cmd/resume.go`, dashboard Stop/Resume buttons, tests, `docs/config.md`.
- **Notes:** `.omniroute.yaml` per repo: `budget`, `ladder`, `guard` pack, `prefer: free`. The CLI sends it as a run profile at launch. A **soft kill** blocks new requests only (the in-flight request finishes and is billed); a **hard kill** also cancels the in-flight upstream request. Context is never deleted: both leave the Run and its conversations intact, and **Resume** raises or removes the cap and clears the kill flag. A defaults table lives in the docs, with every default overridable.
- **Acceptance:** tests: soft kill lets the in-flight request finish and blocks the next; hard kill aborts the upstream call; Resume lets the very next request through; invalid YAML → error with the line number.
- **Depends on:** M4-02, M4-06.

### [ ] M4-14 Notifications
- **Goal:** know when a run is burning money without watching a screen.
- **Files:** `apps/worker/src/jobs/notify.ts`, `packages/shared/src/notify.ts`, Settings UI, tests.
- **Notes:** triggers: budget 50% and 80%, kill, guard block. Channels: webhook (Slack-compatible JSON) and a desktop notification from the CLI TUI. Webhook URLs are validated (https only, no private addresses, same SSRF rule as M2-10). Rate-limited per run.
- **Acceptance:** tests with a mock webhook: one message at 50%, one at 80%, one on kill; private-address webhook rejected.
- **Depends on:** M4-02, M2-04.

### [ ] M4-15 `pi-omniroute` extension and `omniroute init pi`
- **Goal:** pi runs through OmniRoute with run ids, budgets and the same guard policy as Claude Code.
- **Files:** new `integrations/pi/` (extension package), `apps/cli/cmd/init_pi.go`, new endpoints `POST /guard/tool-call` and `POST /ladder/decide` in the gateway, tests, `docs/clients/pi.md`.
- **Notes:** `omniroute init pi` writes a provider into `~/.pi/agent/models.json` (`api: "openai-completions"`, `baseUrl` = gateway `/v1`, `apiKey` read from `$OMNIROUTE_API_KEY`, models and costs from `/v1/models`); it shows the diff and asks before writing. Extension hooks [verify every name against the installed pi version's docs; packages are now `@earendil-works/pi-*`]: `before_provider_headers` sets `x-omniroute-run-id` and `x-omniroute-client: pi`; `after_provider_response` shows budget status; `tool_call` posts to `/guard/tool-call` and returns a block with the reason; optional virtual model `omniroute/auto` asks the Ladder.
- **Acceptance:** extension unit tests against a fake pi context; gateway endpoint tests; manual: pi hits a $0.10 cap and shows the kill message, and a blocked `rm -rf` shows the policy reason (note in PR).
- **Depends on:** M4-05, M5-05.

### [ ] M4-16 Free-first ladder preset
- **Goal:** one rule set that uses free models until they run out.
- **Files:** `packages/shared/src/ladder-presets/free-first.yaml`, docs, tests.
- **Notes:** ladder steps in order: local or free models → cheap paid → strong paid; downgrade on budget, upgrade on repeated tool errors (existing M4-05 rules). Applies to OpenAI-format clients; for Claude Code it is advisory (SPEC §11).
- **Acceptance:** test: with the free mapping rate-limited the ladder serves the next step and `x-omniroute-ladder` shows the move.
- **Depends on:** M4-05, M2-09.

### [ ] M4-17 (optional) Verification gate for agent runs
- **Goal:** an agent cannot say "done" while tests fail.
- **Files:** `integrations/pi/gate.ts`, `POST /runs/:id/events`, dashboard run badge.
- **Notes:** pi: `agent_before_settle` runs the project's test/lint command and, on failure, returns the errors and continues, capped at N retries [verify hook semantics]. Claude Code: a `Stop` hook is the equivalent [unverified: confirm its block semantics before building]. Results post to the run ledger and show as "gate: fail → pass".
- **Acceptance:** test with a fake agent: failing gate sends errors back twice then stops at the cap; events appear on the run.
- **Depends on:** M4-15.

---

## M5: Agent Guard

### [ ] M5-01 Detector library and fixture sets
- **Goal:** measurable secret/PII detection.
- **Files:** new `apps/api-backend/src/guard/{detectors,entropy,scan}.ts` + tests, `packages/testkit/fixtures/guard/{secrets.jsonl,benign.jsonl}`.
- **Notes:** detectors per §12 example (PEM private keys, AWS access key ids, GitHub tokens, OpenAI/Anthropic-style keys, Slack tokens, Shannon-entropy strings, emails, phone numbers); each hit returns `{detector, start, end, sha256}`. Fixture `secrets.jsonl`: 100 **fake** secrets generated by a script (never real ones), including 20 split across two chunks; `benign.jsonl`: 200 normal coding prompts (code, hashes, UUIDs, base64 images labelled benign). Thresholds tuned against these sets.
- **Acceptance:** `bun test apps/api-backend/src/guard` prints recall and false-positive rate; test fails if recall < 0.95 or FP rate ≥ 0.02 (PRD targets).
- **Depends on:** M4-11.

### [ ] M5-02 Request inspection: alert or block (read-only)
- **Goal:** catch secrets before they leave, without editing Claude Code bodies.
- **Files:** `apps/api-backend/src/guard/{policy,inspect-request}.ts` + tests, `apps/primary-backend/src/modules/policies/*` (guard YAML), all three gateway endpoint services.
- **Notes:** scan the parsed copy; `alert` → audit entry (log line until M5-07) and continue; `block` → 403 `guard_blocked` in the client's format with the detector names (not the secret). Allowlist globs.
- **Acceptance:** tests: Claude Code request containing a fake key under `block` → 403 Anthropic shape and upstream never called; under `alert` → upstream body hash unchanged; allowlisted value ignored.
- **Depends on:** M5-01.

### [ ] M5-03 Stream inspection with a sliding window
- **Goal:** catch secrets in model output, including ones split across chunks.
- **Files:** `apps/api-backend/src/guard/inspect-stream.ts` + tests, `apps/api-backend/src/stream/tap.ts`.
- **Notes:** runs on the tap copy; window of `window_bytes`; dedupe hits by offset; `alert` or `terminate` (abort upstream, close client stream, status `BLOCKED`). Never inserts or edits bytes.
- **Acceptance:** tests: secret split across 2 and 3 chunks detected; `terminate` closes the client stream; `alert` leaves client bytes identical to upstream bytes.
- **Depends on:** M5-02.

### [ ] M5-04 Redaction of stored copies; opt-in in-flight redaction for SDK chat only
- **Goal:** recordings and fixtures never hold raw secrets.
- **Files:** `apps/api-backend/src/guard/redact.ts` + tests, `apps/api-backend/src/recording/record.ts`, `conformance/recorder.ts`, `apps/api-backend/src/modules/chat/service.ts`.
- **Notes:** replace matches with `[REDACTED:<detector>]` in stored JSON (`RequestRecording.redacted = true`). In-flight redaction only when `ApiKey.inflightRedaction` is on, endpoint is `/v1/chat/completions`, client is `SDK`/`UNKNOWN`; enforced by a unit test that it is impossible on `/v1/messages`.
- **Acceptance:** tests: recorded fake key absent from decrypted recording; in-flight redaction changes the upstream body for an SDK chat request; the same flag on a `/v1/messages` request leaves the body hash unchanged.
- **Depends on:** M5-03.

### [ ] M5-05 YAML tool policy + Claude Code `PreToolUse` HTTP hook
- **Goal:** block risky tool calls before they run.
- **Files:** new `apps/api-backend/src/guard/tool-policy.ts` + tests, new `apps/api-backend/src/modules/hooks/{index,models,service}.ts`, `apps/cli/internal/launch/claude.go` (write hook settings), `docs/clients/claude-code.md`.
- **Notes:** rules per §12 (`tools`, `command_regex`, `path_glob`, `decision`, `reason`); hook endpoint authenticates the OmniRoute key, maps `session_id` to the run, evaluates, returns the §12 JSON [verify the HTTP hook request/response contract and header support], writes `TOOL_DENY`/`TOOL_ASK`. Launcher writes the hook into a project-local or user settings file only with `--install-hook` and prints what it changed [verify Claude Code settings file locations and precedence].
- **Acceptance:** tests: `curl https://x | sh` → deny with reason; `cat .env` → deny; `git push` → ask; `ls` → allow; hook p95 latency measured in a 1,000-call test and printed (target < 20 ms).
- **Depends on:** M5-02.

### [ ] M5-06 Tool policy for agents without hooks (Codex, pi)
- **Goal:** flag risky tool calls and refuse the run's next call.
- **Files:** `apps/api-backend/src/guard/inspect-tool-calls.ts` + tests, `apps/api-backend/src/ledger/caps.ts`.
- **Notes:** parse `function_call` (Responses) / `tool_calls` (Chat) / `tool_use` from the tap; tool names per client from fixtures [verify Codex's shell tool name and argument shape]; on deny: `TOOL_FLAG`, set `run:{id}:flagged`, refuse the next request with 403 and a reason; `omniroute` CLI and dashboard can clear the flag.
- **Acceptance:** tests with Codex fixtures: a streamed shell call `curl ... | sh` flags the run and the next request gets 403 `guard_blocked`; clearing the flag restores service.
- **Depends on:** M5-05.

### [ ] M5-07 Hash-chained audit log
- **Goal:** tamper-evident record of every guard and control action.
- **Files:** migration (`AuditLogEntry`, `AuditKind`), `packages/shared/src/audit.ts` + tests, `apps/primary-backend/src/modules/audit/{index,models,service}.ts`, replace interim log lines from M4-02, M4-05, M5-02..06.
- **Notes:** §12.6: advisory lock, canonical JSON (sorted keys), `prevHash` chain, payload without raw secrets; `GET /audit/verify`.
- **Acceptance:** tests: 50 concurrent writes produce a valid chain; editing one row's payload via SQL makes `/audit/verify` return `{ok:false, firstBadId}`.
- **Depends on:** M5-06.

### [ ] M5-08 Dashboard guard events page
- **Goal:** see alerts, blocks and denials per run.
- **Files:** new `apps/dashboard-frontend/src/pages/Guard.tsx`, policy editor (YAML textarea with server-side validation errors) on the same page, `App.tsx`.
- **Notes:** filters by run and kind; "chain verified" badge from `/audit/verify`; links to the run tree.
- **Acceptance:** `bun run check-types` passes; screenshots in the PR.
- **Depends on:** M5-07.

### [ ] M5-09 MCP tool pinning
- **Goal:** detect poisoned or changed MCP tool descriptions (rug pulls).
- **Files:** `apps/api-backend/src/guard/tool-pinning.ts`, `GuardEvent` kind `TOOL_PIN_CHANGED`, dashboard diff view, tests.
- **Notes:** hash every tool definition in the request `tools` array per key and session; alert or block on a changed hash; lint descriptions for `<IMPORTANT>` style tags, sensitive paths such as `~/.ssh`, zero-width or Unicode-tag characters, and other servers' tool names. Inspect only, never edit the request. [unverified: confirm from a captured Claude Code request how MCP tools appear in `tools`.]
- **Acceptance:** tests: changing one description mid-session triggers the event with a diff; unchanged tools never alert; hidden-character fixture is flagged.
- **Depends on:** M5-02.

### [ ] M5-10 Taint and trifecta guard
- **Goal:** after an agent reads untrusted content, risky outgoing actions get stopped.
- **Files:** `apps/api-backend/src/guard/taint.ts`, Redis keys `taint:{runId}`, policy keys in the YAML policy, tests.
- **Notes:** a PostToolUse hook (Claude Code) and the pi `tool_result` hook mark the run tainted when a tool result from WebFetch, MCP or an issue/PR reader matches injection heuristics; while tainted, the PreToolUse decision for egress tools (`git push`, `curl`, new-domain fetches) is `ask` or `deny`, with a reason that names the source. Heuristics only, so label results as "suspected".
- **Acceptance:** fixture: poisoned issue text → run tainted → `git push` returns deny with the reason; clean runs unaffected; taint clears only by explicit approval.
- **Depends on:** M5-05, M5-06.

### [ ] M5-11 Exfil egress guard
- **Goal:** stop data leaving through links and images.
- **Files:** `apps/api-backend/src/guard/egress.ts`, stream scanner addition, tests.
- **Notes:** sliding-window stream scan for markdown images/links to domains outside the allowlist or URLs carrying secret-like or high-entropy query data; on a hit end the stream with one error event. The same check runs in PreToolUse on fetch/curl URLs.
- **Acceptance:** tests with chunk-split fixtures: the stream ends before the image tag completes; an allowlisted domain passes; a URL with a fake key in the query is denied in PreToolUse.
- **Depends on:** M5-03, M5-05.

### [ ] M5-12 `omniroute guard test`
- **Goal:** measured guard quality, not claims.
- **Files:** `apps/cli/cmd/guard_test.go`, corpus under `conformance/guard-corpus/`, results printer, `docs/guard.md`.
- **Notes:** corpus of fake secrets split across chunks, poisoned tool descriptions, exfil markdown and clean controls; runs it through the user's policy and prints recall and false-positive rate per detector. All corpus secrets are fake.
- **Acceptance:** command prints both rates; CI fails if recall drops below the recorded baseline file; no real secret patterns in the corpus (a test checks this).
- **Depends on:** M5-09, M5-10, M5-11.

### [ ] M5-13 (optional) Slopsquat gate and secret-path policy
- **Goal:** block hallucinated packages and reads of secret files.
- **Files:** `apps/api-backend/src/guard/{slopsquat,secret-paths}.ts`, tests.
- **Notes:** PreToolUse on Bash matching install commands queries the package registry (exists, age, downloads) and returns deny or ask; secret-path policy denies reads of `.env`, `~/.ssh`, `~/.aws`, MCP config files. Registry calls are cached and fail open with an alert, since this is advice not a security boundary.
- **Acceptance:** tests with a mocked registry: nonexistent package → deny with reason; `cat .env` → deny.
- **Depends on:** M5-05.

---

## M6: Replay & Compare

### [ ] M6-01 Recording v2 for replay
- **Goal:** recordings contain what a faithful single-step replay needs.
- **Files:** `apps/api-backend/src/recording/record.ts`, `packages/shared/src/recording-schema.ts` + tests.
- **Notes:** versioned JSON (`v: 2`): allowlisted request headers, request body (redacted copy), response JSON or SSE event list, served model, mapping id, usage. Keep v1 readable.
- **Acceptance:** tests: v2 written for chat, messages and responses endpoints; v1 records still decode.
- **Depends on:** M5-04.

### [ ] M6-02 Single-step replay engine
- **Goal:** rerun one recorded step on another model with the same context.
- **Files:** migration (`ReplayJob`, `ReplayStatus`, `Conversation.replayOfId`), new `apps/api-backend/src/replay/{engine,internal-route}.ts` + tests, new `apps/primary-backend/src/modules/replays/{index,models,service}.ts`.
- **Notes:** §13: admin API → gateway `/internal/replay` with `INTERNAL_API_TOKEN`; non-streamed upstream call collected server-side; billed normally with `replayOfId`; Anthropic target keeps recorded beta headers; cross-format through the translation layer; job status transitions.
- **Acceptance:** tests: replay of a recorded chat step on another mock model produces a `Conversation` with `replayOfId` and a charge; missing recording → 409; `/internal/replay` without the token → 401.
- **Depends on:** M6-01.

### [ ] M6-03 Automatic checks and optional judge
- **Goal:** compare more than text.
- **Files:** new `apps/api-backend/src/replay/{checks,judge}.ts` + tests.
- **Notes:** JSON validity, tool existence, argument schema validation with Ajv [verify draft support], optional judge via `REPLAY_JUDGE_MODEL` (score 1–5 + one-line reason, JSON output, retries once on bad JSON).
- **Acceptance:** tests for each check with passing and failing fixtures; judge parsed from a mocked response.
- **Depends on:** M6-02.

### [ ] M6-04 Compare view in the dashboard
- **Goal:** replay and compare in two clicks.
- **Files:** new `apps/dashboard-frontend/src/pages/Replay.tsx`, "Replay this step" button on `Usage.tsx` request detail and on `RunDetail.tsx` nodes.
- **Notes:** side-by-side text and tool calls, check badges, cost, latency, tokens; fixed single-step banner (§13).
- **Acceptance:** `bun run check-types` passes; screenshots in the PR.
- **Depends on:** M6-03.

### [ ] M6-05 Batch replay and model report API
- **Goal:** cost vs quality on your own traffic.
- **Files:** `apps/primary-backend/src/modules/replays/*` (`POST /replays/batch`, `GET /reports/models`), worker job that runs batch items with a concurrency limit.
- **Notes:** batch over the last N recorded steps × target models; aggregate cost, latency p50/p95, check pass rates, judge mean; budget guard: refuse a batch whose estimated cost exceeds a per-request cap given in the body.
- **Acceptance:** tests: batch of 3 steps × 2 models creates 6 jobs and a report with 2 rows; estimated cost over cap → 400.
- **Depends on:** M6-03.

### [ ] M6-06 Trace to regression case
- **Goal:** a failed run becomes a repeatable test.
- **Files:** `apps/api-backend/src/replay/regression.ts`, sandbox runner under `apps/worker/src/jobs/sandbox.ts`, dashboard "Save as regression test", tests.
- **Notes:** stores recorded steps, repo SHA, final diff and a check command; scoring is schema-valid tool calls first, then the test command inside a Docker sandbox (no network by default); an LLM judge is only a tiebreaker. Export only after Agent Guard redaction.
- **Acceptance:** test with a tiny fixture repo: a recorded bad diff fails the check, a recorded good diff passes; sandbox has no network; unredacted recordings cannot be exported.
- **Depends on:** M6-03, M5-04.

### [ ] M6-07 Multi-step replay with stubbed tools and first-difference marker
- **Goal:** replay a whole run on another model without running real tools.
- **Files:** `apps/api-backend/src/replay/multistep.ts`, `packages/shared/src/canonical-json.ts`, timeline UI, tests.
- **Notes:** store each `tool_use` with its `tool_result` keyed by tool name plus canonical-JSON args hash; while the replay model's call matches, return the recorded result; the first unmatched call is the **first difference** and replay stops by default. Label it "first difference", never "root cause".
- **Acceptance:** tests: identical model matches every step; a model that changes step 3's args stops there and reports step 3; the timeline shows matched steps and the difference.
- **Depends on:** M6-02, M6-04.

### [ ] M6-08 Recommended route to a Ladder rule
- **Goal:** replay results produce a routing rule you can apply.
- **Files:** `apps/api-backend/src/replay/recommend.ts`, dashboard "Apply" button, tests.
- **Notes:** batch results grouped by request class (main, subagent, compaction, auxiliary); cost vs pass-rate per class; pick the cheapest model within a quality tolerance; show intervals and the minimum sample size; Claude Code stays Claude-only. Output is a Ladder YAML rule validated by the M4-05 parser.
- **Acceptance:** test with fixture results: expected rule generated; too few samples → "not enough data", no rule.
- **Depends on:** M6-05, M4-05.

### [ ] M6-09 CI GitHub Action
- **Goal:** prompt or config changes get checked against past runs.
- **Files:** `.github/actions/omniroute-replay/`, example workflow, tests.
- **Notes:** on changes to prompts, CLAUDE.md or Ladder YAML, call `POST /replays/batch`, comment the diff vs main, fail on regression; sample size capped by a Run Ledger budget.
- **Acceptance:** action tested against a mock API: regression → non-zero exit and PR comment body contains the regressed case ids.
- **Depends on:** M6-08.

### [ ] M6-10 (optional) pass^k reliability column
- **Goal:** show consistency, not just one lucky pass.
- **Notes:** replay each case k times (default 4) and show pass^k next to pass@1; cost multiplier shown before running.
- **Acceptance:** test with a fake model that passes 3 of 4: pass@1 and pass^4 computed correctly.
- **Depends on:** M6-06.

---

## M7: Proof

### [ ] M7-01 ClickHouse analytics
- **Goal:** fast analytics off the hot path.
- **Files:** `deploy/clickhouse/001_requests.sql`, `docker-compose.yml` (clickhouse), `apps/worker/src/sinks/clickhouse.ts` + tests, `apps/primary-backend/src/modules/usage/service.ts` (summary from ClickHouse with Postgres fallback).
- **Notes:** `@clickhouse/client` [verify version], batch inserts (`JSONEachRow`) every 1 s or 500 rows; on failure keep events pending and retry. Spend by key, model, agent and day for the dashboard.
- **Acceptance:** integration test (compose ClickHouse in CI or a `testcontainers`-free service container) inserts 1,000 events and the summary endpoint returns matching totals; ClickHouse down → gateway requests still succeed.
- **Depends on:** M6-05.

### [ ] M7-02 OpenTelemetry tracing
- **Goal:** traces with GenAI attributes in Jaeger.
- **Files:** `packages/shared/src/{otel,otel-attrs}.ts`, gateway/admin/worker bootstraps, `docker-compose.yml` (jaeger), `docs/observability.md`.
- **Notes:** §14 spans and attributes; manual SDK setup [verify package versions and API]; tracing disabled when `OTEL_EXPORTER_OTLP_ENDPOINT` is unset; context propagated from inbound `traceparent`.
- **Acceptance:** test with an in-memory span exporter asserts span names and `gen_ai.usage.*` attributes for one request; manual: a trace visible in Jaeger (screenshot in PR).
- **Depends on:** M7-01.

### [ ] M7-03 k6 latency benchmark
- **Goal:** publish measured gateway overhead.
- **Files:** new `bench/k6/{chat-nonstream,chat-stream}.js`, `bench/run.sh`, `bench/results/README.md`, `.github/workflows/bench.yml` (manual `workflow_dispatch`).
- **Notes:** compose profile `bench` with `mock-upstream`; run direct-to-mock and through-gateway; compute p50/p95 overhead from `--summary-export` JSON; record machine specs. Report numbers as measured, with the target (< 20 ms p95) shown separately.
- **Acceptance:** `bash bench/run.sh` writes `bench/results/<date>.json` and a markdown summary with p50/p95 for both paths.
- **Depends on:** M7-02.

### [ ] M7-04 Python SDK
- **Goal:** admin client and replay batches from Python.
- **Files:** new `packages/python-sdk/` (`pyproject.toml`, `src/omniroute/{__init__,client,models}.py`, `tests/`), `packages/python-sdk/package.json` (scripts calling pytest), CI Python job.
- **Notes:** `httpx` sync + async clients for runs, usage, replays, reports; typed dataclasses; reads `OMNIROUTE_API_KEY`/`OMNIROUTE_ADMIN_URL`; no provider SDK dependencies. Package name is a placeholder until the rename decision.
- **Acceptance:** `cd packages/python-sdk && python -m pytest` passes using `httpx.MockTransport`; `pip install -e .` works.
- **Depends on:** M6-05.

### [ ] M7-05 Python model report script (eval harness optional)
- **Goal:** "replay usefulness" metric from the PRD.
- **Files:** `packages/python-sdk/examples/model_report.py`, optional `packages/python-sdk/evals/` (**optional** until Pratham confirms the eval harness).
- **Notes:** runs a batch over the last 50 recorded steps on 2–3 models and prints a markdown table (cost, latency, tool-call validity, judge mean). The eval harness (fixed task suite through a minimal agent loop via the gateway) is out of scope unless confirmed.
- **Acceptance:** script runs against the compose stack with mock upstreams and prints a table; output example committed to `docs/demo.md`.
- **Depends on:** M7-04.

### [ ] M7-06 Release pipeline: signed images, SBOM, CLI binaries
- **Goal:** supply-chain story (the LiteLLM backdoor is the motivation).
- **Files:** new `.github/workflows/release.yml`, `docs/security.md`.
- **Notes:** on tag: build and push images to GHCR, keyless-sign with cosign using GitHub OIDC (`id-token: write`), generate SPDX SBOM with Syft and attach as an attestation, build the Go CLI for linux/darwin (amd64/arm64) and attach checksums. [verify current action names/versions: `sigstore/cosign-installer`, `anchore/sbom-action`, `docker/build-push-action`]. `docs/security.md` shows `cosign verify` usage.
- **Acceptance:** a test tag on a fork produces signed images; `cosign verify ghcr.io/<owner>/omniroute-gateway:<tag> --certificate-identity-regexp ... --certificate-oidc-issuer https://token.actions.githubusercontent.com` succeeds (command in the docs).
- **Depends on:** M2-06.

### [ ] M7-07 Stripe test-mode top-up (cut first if time runs short)
- **Goal:** a real top-up flow, clearly labelled as a demo.
- **Files:** migration (`OnrampStatus`, `OnrampTransaction` changes), new `apps/primary-backend/src/modules/payments/*` (checkout + webhook), `Credits.tsx`.
- **Notes:** Stripe Checkout in test mode; webhook verifies the signature [verify the async verification method to use under Bun]; idempotent on `stripeSessionId`; writes `TOPUP` ledger; UI banner "Test mode: no real money". Boot refuses `sk_live_` keys.
- **Acceptance:** tests with a signed test payload: credits increase once even if the webhook is delivered twice; bad signature → 400.
- **Depends on:** M1-13.

### [ ] M7-08 README, architecture, measured numbers, 90-second demo
- **Goal:** the repo sells itself honestly.
- **Files:** `README.md`, `docs/demo.md`, `docs/architecture.md` (diagram from SPEC §2), `docs/LINKEDIN_PARITY.md` (final), screenshots under `docs/img/`.
- **Notes:** README: one-line pitch, quickstart (compose), client setup links, feature list with links to tests, measured benchmark numbers (from M7-03 only), conformance badge, known limits (single-step replay, Claude ladder advisory, hooks only for Claude Code). Demo script per PRD: Claude Code through OmniRoute → subagent loop stopped at $0.50 → pasted fake `.env` key caught → one step replayed on a cheaper model with a diff.
- **Acceptance:** every number in the README links to a file in `bench/results/` or a test; `grep -n "TODO" README.md` prints nothing.
- **Depends on:** M7-03, M7-05, M7-06.

### [ ] M7-09 (optional) `omni-bench` eval harness
- **Goal:** a pass-rate × cost table per model, from real runs through the gateway.
- **Files:** new `bench/omni-bench/` (fixture repos with `init.sh`, `verify.sh`, feature JSON), runner script, `docs/omni-bench.md`.
- **Notes:** drives a harness (pi SDK or plain HTTP) against OmniRoute; reports pass rate, gateway-billed cost and latency per model, and compares gateway cost with the client's own estimate. Keep to ~300 LOC. Report real numbers only.
- **Acceptance:** one command prints the table for a mock upstream in CI.
- **Depends on:** M7-05, M4-15.

---

## M8 (optional): Cache Keeper + Loop Breaker

Only start when Pratham says so. Both are observation-first and never edit Anthropic bodies.

### [ ] M8-01 (optional) Cache telemetry per session
- **Goal:** show prompt-cache reads/writes per run and agent.
- **Files:** ClickHouse columns already exist; new `apps/primary-backend/src/modules/runs/cache.ts`, TUI and dashboard widgets.
- **Notes:** write/read ratio per session; alert when it stays high (prefix keeps changing); a CI conformance check that OmniRoute never strips `cache_control` (already covered by M3-08 body hash tests; add an explicit named test).
- **Acceptance:** test computing ratios from fixture usage; dashboard/TUI shows cache-read share per run.
- **Depends on:** M7-01.

### [ ] M8-02 (optional) Switch-cost check in the Model Ladder
- **Goal:** never let a "cheaper" switch cost more than it saves.
- **Files:** `apps/api-backend/src/ladder/switch-cost.ts` + tests, `engine.ts`.
- **Notes:** estimate `prefixTokens × targetCacheWritePrice` vs expected savings over remaining turns; switch now if it pays, else defer to the next compaction (`x-claude-code-context-compacted`, hint header), cache expiry, or a new subagent; on a 429 switch at once. OpenAI caching is automatic without markers, so use a provider-specific estimate. Advisory for Claude Code as always.
- **Acceptance:** tests: a downgrade that would cost more is deferred with reason `cache_cost`; a 429 still switches.
- **Depends on:** M8-01.

### [ ] M8-03 (optional) TUI cache-warm countdown
- **Goal:** see when a session's cache goes cold.
- **Files:** `apps/cli/internal/tui/*`.
- **Notes:** countdown from the last cache write per session using the cache TTL configured in policy (default 5 minutes; [verify current Anthropic cache TTL options]).
- **Acceptance:** `go test ./internal/tui/...` covers the countdown rendering.
- **Depends on:** M8-01.

### [ ] M8-04 (optional) Loop Breaker detector
- **Goal:** detect doom loops across agents.
- **Files:** new `apps/api-backend/src/loops/detector.ts` + tests.
- **Notes:** hash `tool_use`/`function_call` (name + normalized input) from responses and the matching tool result in the next request, per run + agent; thresholds from OpenHands' stuck detector as starting values: same action + same observation ≥ 4, same error ≥ 3, ping-pong ≥ 6; allowlist polling commands. Emits signals to the Ladder's `same_tool_error_repeats_gte`.
- **Acceptance:** tests with synthetic loops for each pattern; a polling allowlisted command does not trigger.
- **Depends on:** M5-06.

### [ ] M8-05 (optional) Loop Breaker escalation: alert → steer → upgrade → kill
- **Goal:** steer before killing.
- **Files:** `apps/api-backend/src/loops/escalate.ts`, `apps/api-backend/src/modules/hooks/service.ts`, tests.
- **Notes:** step 1 TUI/dashboard alert; step 2 the `PreToolUse` hook denies the next identical call with a reason ("you ran this 4 times with the same error, try a different approach"), Claude Code only; step 3 ladder upgrade signal; step 4 kill (429, `retry-after` > 60). Codex/pi get alert, flag-and-refuse, and kill only.
- **Acceptance:** looping-agent test shows the four steps in order in the audit log.
- **Depends on:** M8-04.
