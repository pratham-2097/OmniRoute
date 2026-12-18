# OmniRoute technical spec

Status: build spec for the production version. Owner: Pratham Prabhu. Builder: OpenAI Codex, task by task from `docs/TASKS.md`.
Name: "OmniRoute" is a working name (a rename is undecided, see Open questions). Keep the product name in one constant (`packages/shared/src/brand.ts`) so a rename is a small change.

Conventions in this doc:
- **[verify]** means "check the current official docs or a recorded fixture before implementing". Do not guess; if the check fails, stop and record it in the task's notes.
- Numbers called **target** are goals to measure, not facts.
- Model IDs such as `anthropic/claude-opus-4.6` are examples taken from the repo's current seed (`packages/db/prisma/seed-models.ts`). Use whatever the catalog holds.

---

## 1. Goals and non-goals

Goals, in order:
1. Make every claim in the LinkedIn OmniRoute entry true (milestone M1, see `docs/LINKEDIN_PARITY.md`).
2. Be a drop-in base URL for Claude Code, Codex, pi and any OpenAI SDK without breaking caching or beta features.
3. Per-run budgets and a kill switch (Run Ledger), model switching by rule or command (Model Ladder), secret and tool-call guarding (Agent Guard), single-step replay (Replay & Compare).
4. Proof: tests, a conformance suite in CI, a k6 benchmark, traces, a Python SDK, signed images, a README with measured numbers.

Non-goals: reselling model access with a markup; pooling consumer subscriptions (Claude Pro/Max, ChatGPT plans); a full MCP gateway; an ML-trained router; routing Claude Code to non-Claude models; a rewrite in Go or Rust; Kafka (Redis Streams is enough).

---

## 2. Architecture

```
  Claude Code ──(Anthropic Messages; ANTHROPIC_BASE_URL)───────┐
  Codex CLI ────(OpenAI Responses; model_providers.base_url)───┤
  pi ───────────(openai-completions / anthropic-messages)──────┤
  OpenAI SDKs ──(Chat Completions)─────────────────────────────┤
                                                                ▼
 ┌──────────────────── apps/api-backend  (DATA PLANE, :4000) ─────────────────────┐
 │ key auth ─► protocol rules ─► run ledger check ─► guard (inspect) ─► router     │
 │   (hash lookup,  (client detect,   (Redis caps,      (alert/block,     (mapping  │
 │    Redis cache)   no-rewrite rule)  kill switch)      never edit         priority,│
 │                                                       Anthropic bodies)  breaker, │
 │                                                                          fallback)│
 │            ┌──────────── provider adapters ────────────┐                          │
 │            │ openai-compatible │ anthropic │ responses │ ──► upstream fetch        │
 │            └───────────────────────────────────────────┘                          │
 │ stream: upstream.body.tee() ─► client (bytes unchanged on passthrough)            │
 │                             └► meter/guard reader (usage, sliding-window scan)    │
 │ settle: Postgres txn (ledger + Conversation)  +  Redis INCRBY run counters        │
 │ hooks:  POST /hooks/claude/pre-tool-use  (Agent Guard tool policy)                │
 │ internal: POST /internal/replay (INTERNAL_API_TOKEN, called by admin API)         │
 └──────────────┬───────────────────────┬─────────────────────────┬─────────────────┘
                │ XADD events            │ SQL (billing, sync)     │ OTLP spans
                ▼                        ▼                         ▼
        Redis (Streams, counters,   Postgres (Prisma)          Jaeger / any OTLP
        rate limits, key cache,     users, keys, catalog,      collector
        pub/sub run events)         ledger, conversations,
                │                   runs, audit log
                ▼
        apps/worker ──► ClickHouse (request analytics)   + recording TTL purge,
                                                           orphan-reserve sweeper
 ┌──────── apps/primary-backend (CONTROL PLANE / admin API, :3000) ────────┐
 │ auth (JWT cookie), api-keys, credits, catalog admin, provider creds,     │
 │ usage, runs (+SSE feed), policies (YAML), audit, replays, reports        │
 └───────▲──────────────────────────▲──────────────────────▲───────────────┘
         │ Eden treaty (cookie)     │ Bearer API key        │ Bearer API key (stdio MCP)
 apps/dashboard-frontend (:3001)  apps/cli (Go: omniroute, TUI)  apps/mcp-server (request_upgrade)
                                  packages/python-sdk (admin client, replay batches, evals)
```

Rules that shape the architecture:
- The hot path is one Bun process (`apps/api-backend`). Anything slow (analytics, purge, ClickHouse) goes through a Redis Stream to `apps/worker`.
- Billing is synchronous and durable (Postgres transaction). Analytics is asynchronous and may lag.
- **Budgets fail closed** (Redis down → refuse with a retryable error). **Logging fails open** (queue and retry; never block a request because ClickHouse is down).
- The data plane never imports from `apps/primary-backend`. Shared code lives in `packages/*`.

### 2.1 Repo layout (target)

```
apps/
  api-backend/          data plane (Elysia, Bun)                     [exists as hello-world; becomes the gateway]
  primary-backend/      control plane / admin API (Elysia)           [exists; package name "app", exports type App]
  dashboard-frontend/   React 19 SPA (Bun HTML bundler, Eden, TanStack Query, Tailwind 4, shadcn)  [exists]
  worker/               Redis Stream consumer, purge + sweeper jobs  [new]
  mcp-server/           stdio MCP server exposing request_upgrade    [new, TypeScript]
  cli/                  Go CLI + Bubble Tea TUI ("omniroute")        [new, Go]
packages/
  db/                   Prisma schema, migrations, seeds, client     [exists]
  shared/               crypto, key hashing, pricing math, env, brand, error shapes  [new]
  testkit/              mock upstream server, fixtures loader, DB helpers            [new]
  python-sdk/           Python SDK + eval scripts                    [new]
  ui/, eslint-config/, typescript-config/   create-turbo leftovers (leave alone unless a task says so)
conformance/            fixtures + runner for Claude Code, Codex, pi, OpenAI SDK      [new]
bench/k6/               k6 scripts and published results              [new]
deploy/                 Dockerfiles, compose files, ClickHouse DDL, otel config      [new]
docs/                   SPEC.md, TASKS.md, CODEX_PROMPTS.md, LINKEDIN_PARITY.md, clients/*.md
```

### 2.2 Module pattern (keep it)

Every Elysia domain lives in `src/modules/<domain>/` with three files, exactly like the existing `apps/primary-backend/src/modules/apiKeys/`:
- `index.ts`: `export const app = new Elysia({ prefix: "<domain>" })` with routes; each route declares `body` and per-status `response` schemas.
- `models.ts`: `export namespace <Domain>Model { export const x = t.Object({...}); export type x = typeof x.static }`.
- `service.ts`: `export abstract class <Domain>Service { static async ... }` holding DB and business logic.

The gateway uses the same pattern for HTTP surfaces; pure logic (adapters, translation, routing, metering, ledger, guard) lives in plain modules under `apps/api-backend/src/<area>/` with unit tests next to them.

---

## 3. Target Prisma data model

File: `packages/db/prisma/schema.prisma`. This is the **end state**; each block says which task introduces it. Migrations are created with `bunx prisma migrate dev --name <name>` from `packages/db` and committed. Existing tables keep `Int` IDs to avoid churn; new tables use UUID strings.

Money: every amount is an **integer number of micro-dollars** (1 credit = 1 micro-dollar = $0.000001) in a Postgres `BIGINT` (`BigInt` in Prisma). Prices are **micro-dollars per million tokens** (`...MicrosPerMTok`), so a price of $0.05 per 1M tokens is `50000`. BigInt values cross JSON as **strings**.

```prisma
generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "postgresql"
  // URL comes from prisma.config.ts (Prisma 7); do not add url here.
}

// ───────── enums ─────────
enum Role { // M0-08
  ADMIN
  MEMBER
}
enum ApiFormat { // M1-01
  OPENAI_CHAT
  ANTHROPIC_MESSAGES
  OPENAI_RESPONSES
}
enum ProviderKind { // M1-01
  OPENAI
  ANTHROPIC
  GEMINI
  MISTRAL
  OPENROUTER
  OPENAI_COMPATIBLE
}
enum LedgerType { // M1-02
  GRANT
  TOPUP
  RESERVE
  SETTLE
  REFUND
  ADJUST
}
enum RequestStatus { // M1-02
  OK
  UPSTREAM_ERROR
  GATEWAY_ERROR
  BLOCKED
  KILLED
  CLIENT_ABORT
  INSUFFICIENT_CREDITS
}
enum ClientKind { // M3-01
  CLAUDE_CODE
  CODEX
  PI
  SDK
  UNKNOWN
}
enum RunStatus { // M4-01
  ACTIVE
  KILLED
  ENDED
}
enum RunNodeKind { // M4-01
  PROMPT
  AGENT
}
enum PolicyKind { // M4-05
  LADDER
  GUARD
}
enum AuditKind { // M5-07
  GUARD_ALERT
  GUARD_BLOCK
  STREAM_ALERT
  STREAM_TERMINATED
  TOOL_DENY
  TOOL_ASK
  TOOL_FLAG
  RUN_KILL
  BUDGET_SET
  MODEL_PIN
  LADDER_SWITCH
  UPGRADE_REQUEST
  ADMIN_ACTION
}
enum ReplayStatus { // M6-02
  PENDING
  RUNNING
  DONE
  FAILED
}
enum OnrampStatus { // M7-07
  PENDING
  COMPLETED
  FAILED
}

// ───────── accounts ─────────
model User {
  id                 Int                 @id @default(autoincrement())
  email              String              @unique
  password           String              // Bun.password.hash (argon2id by default)
  role               Role                @default(MEMBER)              // M0-08
  credits            BigInt              @default(0)                   // M1-02: micro-dollars. Grants go through CreditLedger.
  tokenVersion       Int                 @default(0)                   // M0-04: bump to revoke all JWTs
  createdAt          DateTime            @default(now())               // M0-06
  updatedAt          DateTime            @updatedAt                    // M0-06
  apiKeys            ApiKey[]
  onrampTransactions OnrampTransaction[]
  conversations      Conversation[]
  ledger             CreditLedger[]
  runs               Run[]
  policies           Policy[]
  replayJobs         ReplayJob[]
}

model ApiKey {
  id                       Int            @id @default(autoincrement())
  userId                   Int
  name                     String
  keyPrefix                String         // M0-07: first 12 chars, shown in UI, e.g. "sk-omni-AbC1"
  keyHash                  String         @unique  // M0-07: hex SHA-256 of the full key; plaintext never stored
  disabled                 Boolean        @default(false)
  deleted                  Boolean        @default(false)   // soft delete: row and history are kept
  deletedAt                DateTime?
  lastUsed                 DateTime?
  creditsConsumed          BigInt         @default(0)       // micro-dollars, M1-02
  recordingEnabled         Boolean        @default(false)   // M1-10: opt-in transcript recording
  recordingTtlHours        Int            @default(72)      // M1-10
  rpmLimit                 Int?                             // M2-01
  defaultRunBudgetMicros   BigInt?                          // M4-02
  defaultAgentBudgetMicros BigInt?                          // M4-02
  defaultPromptBudgetMicros BigInt?                         // M4-02
  inflightRedaction        Boolean        @default(false)   // M5-04: only honoured on /v1/chat/completions for SDK clients
  createdAt                DateTime       @default(now())
  user                     User           @relation(fields: [userId], references: [id])
  conversations            Conversation[]
  runs                     Run[]
  @@index([userId])
}

model OnrampTransaction {
  id              Int          @id @default(autoincrement())
  userId          Int
  amount          BigInt       // micro-dollars (M7-07 migrates from Int)
  status          OnrampStatus @default(PENDING)   // String until M7-07 migrates it; M0-08 admin grants write "completed"
  stripeSessionId String?      @unique
  createdAt       DateTime     @default(now())
  user            User         @relation(fields: [userId], references: [id])
}

model CreditLedger {                                   // M1-02
  id             String     @id @default(uuid())
  userId         Int
  type           LedgerType
  amountMicros   BigInt     // signed: negative = money leaves the balance
  balanceAfter   BigInt
  conversationId String?
  idempotencyKey String?    @unique   // e.g. "settle:<conversationId>"
  note           String?
  createdAt      DateTime   @default(now())
  user           User       @relation(fields: [userId], references: [id])
  @@index([userId, createdAt])
  @@index([type, createdAt])
}

// ───────── catalog ─────────
model Company {
  id      Int     @id @default(autoincrement())
  name    String
  website String
  models  Model[]
}

model Model {
  id                    Int                    @id @default(autoincrement())
  name                  String
  slug                  String                 @unique   // M1-01 (was not unique)
  aliases               String[]               @default([])  // M1-01: IDs clients send, e.g. "claude-sonnet-..." [verify per client]
  companyId             Int
  contextWindow         Int?
  company               Company                @relation(fields: [companyId], references: [id])
  modelProviderMappings ModelProviderMapping[]
}

model Provider {
  id                    Int                    @id @default(autoincrement())
  name                  String
  slug                  String                 @unique        // M1-01: "openai", "anthropic", "gemini", "mistral", "openrouter"
  kind                  ProviderKind                          // M1-01
  apiFormat             ApiFormat                             // M1-01: native wire format of baseUrl
  baseUrl               String                                // M1-01
  website               String
  enabled               Boolean                @default(true)
  modelProviderMappings ModelProviderMapping[]
  credentials           ProviderCredential[]
}

model ModelProviderMapping {
  id                         Int            @id @default(autoincrement())
  modelId                    Int
  providerId                 Int
  upstreamModelId            String         // M1-01: the model name this provider expects
  priority                   Int            @default(100)   // lower = tried first
  enabled                    Boolean        @default(true)
  inputPriceMicrosPerMTok    BigInt         // M1-01 (replaces inputTokenCost Int)
  outputPriceMicrosPerMTok   BigInt         // M1-01 (replaces outputTokenCost Int)
  cacheReadPriceMicrosPerMTok  BigInt?
  cacheWritePriceMicrosPerMTok BigInt?
  supportsStreaming          Boolean        @default(true)
  supportsTools              Boolean        @default(true)
  model                      Model          @relation(fields: [modelId], references: [id])
  provider                   Provider       @relation(fields: [providerId], references: [id])
  conversations              Conversation[]
  @@unique([modelId, providerId])
}

model ProviderCredential {                              // M1-04 (BYOK, AES-256-GCM)
  id          String   @id @default(uuid())
  providerId  Int
  label       String
  ciphertext  Bytes
  iv          Bytes    // 12 bytes
  authTag     Bytes    // 16 bytes
  keyVersion  Int      // which OMNIROUTE_MASTER_KEY encrypted it
  last4       String
  priority    Int      @default(100)
  enabled     Boolean  @default(true)
  createdAt   DateTime @default(now())
  provider    Provider @relation(fields: [providerId], references: [id])
  @@index([providerId, enabled])
}

// ───────── request log ("conversation logging") ─────────
model Conversation {                                     // M1-02 reshapes the existing table (it has never been written)
  id                     String               @id @default(uuid())  // also returned as x-omniroute-request-id
  userId                 Int
  apiKeyId               Int
  modelProviderMappingId Int?                 // null if no mapping was reached
  providerCredentialId   String?
  endpoint               String               // "/v1/chat/completions" | "/v1/messages" | "/v1/responses"
  clientFormat           ApiFormat
  client                 ClientKind           @default(UNKNOWN)
  requestedModel         String
  servedModel            String?
  stream                 Boolean
  status                 RequestStatus
  httpStatus             Int
  inputTokenCount        Int                  @default(0)   // existing column name kept
  outputTokenCount       Int                  @default(0)   // existing column name kept
  cacheReadTokens        Int                  @default(0)
  cacheWriteTokens       Int                  @default(0)
  reasoningTokens        Int                  @default(0)
  usageEstimated         Boolean              @default(false)
  costMicros             BigInt               @default(0)
  latencyMs              Int
  ttftMs                 Int?
  attempts               Int                  @default(1)
  errorCode              String?
  runNodeId              String?              // M4-01
  replayOfId             String?              // M6-02
  createdAt              DateTime             @default(now())
  user                   User                 @relation(fields: [userId], references: [id])
  apiKey                 ApiKey               @relation(fields: [apiKeyId], references: [id])
  modelProviderMapping   ModelProviderMapping? @relation(fields: [modelProviderMappingId], references: [id])
  runNode                RunNode?             @relation(fields: [runNodeId], references: [id])
  recording              RequestRecording?
  @@index([userId, createdAt])
  @@index([apiKeyId, createdAt])
  @@index([runNodeId])
}
// The old raw `input`/`output` TEXT columns are dropped (M1-02). Bodies live only in RequestRecording, encrypted, opt-in, with a TTL.

model RequestRecording {                                 // M1-10, extended in M6-01
  id             String       @id @default(uuid())
  conversationId String       @unique
  ciphertext     Bytes        // AES-256-GCM of JSON { requestHeaders(allowlist), requestBody, responseBody | sseEvents }
  iv             Bytes
  authTag        Bytes
  keyVersion     Int
  redacted       Boolean      @default(true)   // stored copy passed through Agent Guard redaction
  expiresAt      DateTime
  createdAt      DateTime     @default(now())
  conversation   Conversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  @@index([expiresAt])
}

// ───────── Run Ledger + Model Ladder ─────────
model Run {                                              // M4-01
  id            String     @id @default(uuid())
  userId        Int
  apiKeyId      Int
  client        ClientKind
  externalId    String     // x-claude-code-session-id, x-omniroute-run-id, or synthetic
  status        RunStatus  @default(ACTIVE)
  budgetMicros  BigInt?
  budgetTokens  BigInt?
  spentMicros   BigInt     @default(0)   // persisted copy; live value is in Redis
  inputTokens   BigInt     @default(0)
  outputTokens  BigInt     @default(0)
  pinnedModel   String?    // model slug; ignored for Claude Code passthrough (see §9)
  pinTurnsLeft  Int?
  killedAt      DateTime?
  killReason    String?
  startedAt     DateTime   @default(now())
  lastSeenAt    DateTime   @default(now())
  user          User       @relation(fields: [userId], references: [id])
  apiKey        ApiKey     @relation(fields: [apiKeyId], references: [id])
  nodes         RunNode[]
  ladderEvents  LadderEvent[]
  @@unique([userId, externalId])
  @@index([userId, lastSeenAt])
}

model RunNode {                                          // M4-01
  id            String       @id @default(uuid())
  runId         String
  parentId      String?
  kind          RunNodeKind
  externalId    String       // prompt id, agent id, or "main"
  agentType     String?      // x-claude-code-agent-type (hint header)
  budgetMicros  BigInt?
  spentMicros   BigInt       @default(0)
  requestCount  Int          @default(0)
  createdAt     DateTime     @default(now())
  run           Run          @relation(fields: [runId], references: [id], onDelete: Cascade)
  parent        RunNode?     @relation("NodeTree", fields: [parentId], references: [id])
  children      RunNode[]    @relation("NodeTree")
  conversations Conversation[]
  @@unique([runId, kind, externalId])
  @@index([runId])
}

model LadderEvent {                                      // M4-05
  id         String   @id @default(uuid())
  runId      String
  fromModel  String
  toModel    String
  trigger    String   // "rule:<name>" | "pin" | "mcp" | "manual" | "upstream_429"
  reason     String
  applied    Boolean  // false = advisory only (Claude Code passthrough)
  createdAt  DateTime @default(now())
  run        Run      @relation(fields: [runId], references: [id], onDelete: Cascade)
  @@index([runId, createdAt])
}

model Policy {                                           // M4-05 (LADDER), M5-05 (GUARD)
  id        String     @id @default(uuid())
  userId    Int
  kind      PolicyKind
  yaml      String     // validated on write; parsed form cached in Redis
  version   Int
  active    Boolean    @default(true)
  createdAt DateTime   @default(now())
  user      User       @relation(fields: [userId], references: [id])
  @@index([userId, kind, active])
}

// ───────── Agent Guard audit log ─────────
model AuditLogEntry {                                    // M5-07, hash-chained
  id        BigInt    @id @default(autoincrement())
  userId    Int?
  runId     String?
  kind      AuditKind
  payload   Json      // never contains raw secrets: only detector id, location, hash of the match
  prevHash  String    // hex; "0"*64 for the first row
  hash      String    @unique  // hex SHA-256(prevHash || canonicalJson({id,userId,runId,kind,payload,createdAt}))
  createdAt DateTime  @default(now())
  @@index([userId, createdAt])
  @@index([runId])
}

// ───────── Replay & Compare ─────────
model ReplayJob {                                        // M6-02
  id                   String       @id @default(uuid())
  userId               Int
  sourceConversationId String
  targetModel          String
  status               ReplayStatus @default(PENDING)
  resultConversationId String?
  checks               Json?        // { jsonValid, toolExists, argsMatchSchema, errors[] }
  judgeScore           Int?         // 1-5, optional LLM judge
  error                String?
  batchId              String?
  createdAt            DateTime     @default(now())
  user                 User         @relation(fields: [userId], references: [id])
  @@index([userId, createdAt])
  @@index([batchId])
}
```

Migration notes:
- M0-06 fixes the drift: `ALTER TABLE "User" ALTER COLUMN "credits" SET DEFAULT 1000;` so a fresh `migrate deploy` matches the schema. M1-02 later changes the unit to micro-dollars (`BIGINT`, default 0, signup grant through `CreditLedger`), converting existing balances with `credits * CREDIT_TO_MICROS` (decide the factor in M1-02; the existing column has no defined unit, see Open questions).
- M0-07 replaces `ApiKey.apiKey` with `keyPrefix` + `keyHash`. Existing plaintext keys are hashed in the migration's data step (`encode(sha256(convert_to("apiKey",'UTF8')),'hex')`) and their prefix copied, then the plaintext column is dropped. [verify `sha256()` exists in the Postgres version you run; it is built in from Postgres 11]
- M1-01 renames `inputTokenCost`/`outputTokenCost` to the `...MicrosPerMTok` BigInt columns. All seeded prices are 0 today, so no conversion is needed; real prices come from `packages/db/prisma/pricing.json`, which Pratham fills from the providers' official pricing pages. **Codex must not invent prices.** Tests use fixture prices.

---

## 4. API surface

### 4.1 Data plane (`apps/api-backend`, port `GATEWAY_PORT`, default 4000)

| Method + path | Client format | Upstreams | Notes |
|---|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat | OpenAI, Mistral, Gemini (OpenAI-compatible endpoint [verify]), OpenRouter, any OpenAI-compatible; Anthropic via translation | M1. Streaming and tools. The LinkedIn "single endpoint". |
| `POST /v1/messages` | Anthropic Messages | Anthropic: **byte-for-byte passthrough**. Non-Anthropic models: translation, only for non-Claude-Code clients (M3-06) | M3. Claude Code's endpoint. |
| `POST /v1/messages/count_tokens` | Anthropic | Anthropic passthrough | M3. Not billed. |
| `POST /v1/responses` | OpenAI Responses | OpenAI: passthrough (model field may be changed by the Ladder for non-Anthropic traffic). Others: stretch (M3-12) | M3. Codex's endpoint (`wire_api = "responses"`). |
| `GET /v1/models` | OpenAI list, or Anthropic list when `anthropic-version` header is present [verify Claude Code's discovery format] | catalog | M1 (OpenAI format), M3 (both) |
| `GET /healthz`, `GET /readyz` | – | – | readyz checks Postgres + Redis |
| `POST /hooks/claude/pre-tool-use` | Claude Code HTTP hook | – | M5. Agent Guard tool policy. |
| `POST /internal/replay` | internal JSON | any | M6. Requires `Authorization: Bearer $INTERNAL_API_TOKEN`; never exposed publicly (compose network only). |
| `GET /openapi`, `GET /openapi/json` | – | – | M1-11 [verify plugin name and default paths] |

Gateway auth: OmniRoute API key in `Authorization: Bearer <key>` **or** `x-api-key: <key>` (Claude Code sends one of these depending on whether `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_API_KEY` is set [verify]). Lookup by SHA-256 hash; disabled or deleted keys get 401 in the client's format.

Response headers added on every gateway response (headers only, never the body):
`x-omniroute-request-id`, `x-omniroute-model` (served model), `x-omniroute-provider`, and on non-streaming responses `x-omniroute-cost-micros`. From M4: `x-omniroute-run-id`, `x-omniroute-run-spent-micros` (value before this request settles).

Error shapes generated by the gateway itself (provider errors are passed through unchanged):
- OpenAI-format endpoints: `{"error":{"message":"...","type":"<type>","code":"<code>"}}`
- Anthropic-format endpoints: `{"type":"error","error":{"type":"<anthropic_error_type>","message":"..."}}`

| Condition | HTTP | OpenAI `code` | Anthropic `error.type` | Extra headers |
|---|---|---|---|---|
| bad/disabled/deleted key | 401 | `invalid_api_key` | `authentication_error` | |
| insufficient credits | 402 | `insufficient_credits` | `billing_error` [verify type name] | |
| unknown model / no enabled mapping | 404 | `model_not_found` | `not_found_error` | |
| per-key RPM exceeded | 429 | `rate_limited` | `rate_limit_error` | `retry-after: <seconds until window resets, ≤ 60>` |
| **run killed / over budget** | 429 | `run_budget_exceeded` | `rate_limit_error` | `retry-after: KILL_RETRY_AFTER_SECONDS` (default 300; must be > 60 so Claude Code stops retrying) |
| guard block | 403 | `guard_blocked` | `permission_error` | |
| all upstreams failed before first byte | 502 / 503 / 504 | `upstream_unavailable` | `api_error` / `overloaded_error` | |
| budgets unavailable (Redis down) | 503 | `budget_unavailable` | `overloaded_error` | `retry-after: 5` |

### 4.2 Control plane (`apps/primary-backend`, port `ADMIN_API_PORT`, default 3000)

Auth: JWT in the `auth` httpOnly cookie (dashboard) **or** `Authorization: Bearer <OmniRoute API key>` (CLI, TUI, MCP server, Python SDK). One shared plugin in `src/middleware.ts` resolves `{ userId, role, via: "cookie" | "apiKey" }`. Admin-only routes check `role === "ADMIN"`.

| Area | Endpoints | Task |
|---|---|---|
| auth | `POST /auth/sign-up` (409 on duplicate email), `POST /auth/sign-in` (rate-limited), `POST /auth/sign-out`, `GET /auth/me` → `{id,email,role,credits}` | M0-04, M0-08 |
| api-keys | `POST /api-keys` (returns full key once), `GET /api-keys` (prefix only, `creditsConsumed` as string), `PUT /api-keys` (disable toggle), `PATCH /api-keys/:id` (recording, TTL, rpm, budgets, inflightRedaction), `DELETE /api-keys/:id` (soft) | M0-05, M0-07, M1-10 |
| credits | `GET /credits/ledger?cursor=`, `POST /admin/credits/grant` (admin) | M0-08, M1-09 |
| payments | `POST /payments/checkout`, `POST /payments/webhook` (Stripe **test mode**, labelled demo) | M7-07 |
| catalog (public) | `GET /models`, `GET /models/providers`, `GET /models/:id/providers` (existing) | – |
| catalog (admin) | `GET /admin/catalog`; `POST /admin/models`, `/admin/providers`, `/admin/mappings`; `PUT/DELETE` each at `/:id` | M2-05 |
| provider keys (admin) | `GET/POST/DELETE /admin/provider-credentials` (list shows `last4` only) | M1-04 |
| usage | `GET /usage/conversations?cursor=&apiKeyId=`, `GET /usage/conversations/:id` (+ decrypted recording if present and owned), `GET /usage/summary?from=&to=` | M1-12, M7-01 |
| health | `GET /health/providers` (breaker state per provider) | M2-02 |
| runs | `GET /runs`, `GET /runs/:id` (tree), `POST /runs/:id/kill`, `PUT /runs/:id/budget`, `POST /runs/:id/pin`, `DELETE /runs/:id/pin`, `GET /runs/:id/ladder-events`, `GET /runs/stream` (SSE), `POST /runs/:id/upgrade-requests` | M4-03, M4-09 |
| policies | `GET/PUT /policies/ladder`, `GET/PUT /policies/guard` (YAML in, validation errors out) | M4-05, M5-05 |
| audit | `GET /audit?runId=&kind=`, `GET /audit/verify` → `{ok, checked, firstBadId?}` | M5-07 |
| replay | `POST /replays`, `GET /replays/:id`, `POST /replays/batch`, `GET /reports/models?batchId=` | M6 |

---

## 5. Protocol rules (non-negotiable)

These come from Anthropic's Claude Code gateway docs (verified Dec 15, 2026) and the research report.

**Anthropic traffic (any request whose upstream is Anthropic, and all Claude Code traffic):**
1. **Never rewrite, redact, reorder or re-serialize the request body.** Forward the exact bytes received (`await request.arrayBuffer()` once; parse a *copy* for routing and inspection). This keeps `cache_control`, the `system` array (attribution block first) and beta-field pairings intact.
2. Forward `anthropic-beta` and `anthropic-version` **verbatim**. Forward other non-hop-by-hop headers by default.
3. Replace only the auth header with the upstream credential (`x-api-key`). Header changes are allowed; body changes are not.
4. Pass provider errors through unchanged: same status, same body, same relevant headers (including `retry-after`, `request-id`, `anthropic-ratelimit-*`).
5. Stream the upstream SSE bytes to the client unchanged. Inspect a `tee()` copy.
6. Claude Code stays on Claude models. The router only considers mappings whose provider kind is `ANTHROPIC` for Claude Code requests. (Bedrock/Vertex need a different body format, so they are out of scope while rule 1 holds.)
7. Hint headers (`x-claude-code-request-class`, `-agent-type`, `-compaction`, `-context-compacted`, `-prev-tool-durations`, `-prompt-id`) arrive **only** if the user sets `CLAUDE_CODE_GATEWAY_HINT_HEADERS=1`. `x-claude-code-session-id` is always sent; `x-claude-code-agent-id` for subagents; `x-claude-code-parent-agent-id` for nested agents. Code must work when hint headers are absent.
8. To stop Claude Code, return 429 with `retry-after` **> 60** seconds.
9. Blocking a tool call is done through Claude Code's **HTTP `PreToolUse` hook** returning `permissionDecision: "deny"` with a reason. Never by editing a response stream.
10. Through a gateway, Claude Code bills per token on API keys, not the Pro/Max plan. OmniRoute does not proxy subscription OAuth traffic.

Consequence for the Model Ladder: the gateway **cannot** change the model of an Anthropic request (that is a body edit). For Claude Code, the Ladder is advisory in the gateway plus launch-time model mapping in `omniroute claude` (see §9).

**OpenAI-format traffic (Chat Completions, Responses) from non-Claude clients:** the gateway may build a new upstream body (translation, `model` substitution by the Ladder, `stream_options.include_usage`). When it injects `include_usage` and the client did not ask for it, it drops the extra usage-only chunk before forwarding.

**Hop-by-hop and encoding headers:** strip `connection`, `keep-alive`, `proxy-*`, `te`, `trailer`, `transfer-encoding`, `upgrade`, `host`, `cookie` from requests; send `accept-encoding: identity` upstream so the body is never re-encoded; strip `content-encoding`, `content-length`, `transfer-encoding`, `set-cookie` from upstream responses before re-streaming. Strip all inbound `x-omniroute-*` headers except the documented run headers.

---

## 6. Streaming design

- Upstream calls use `fetch` with an `AbortController`. Timeouts (all env-configurable): connect + first byte `UPSTREAM_FIRST_BYTE_TIMEOUT_MS`, idle between chunks `UPSTREAM_IDLE_TIMEOUT_MS`, total `UPSTREAM_TOTAL_TIMEOUT_MS`.
- **Bun server idle timeout:** `Bun.serve` closes idle connections after a short default [verify current default and the max allowed value]. Set the server idle timeout high enough for slow first bytes (non-streaming Opus calls can take minutes), passing it through Elysia's `listen` options [verify that Elysia forwards `idleTimeout`].
- **Passthrough** (Anthropic → Anthropic, OpenAI → OpenAI, Responses → Responses): `const [toClient, toTap] = upstream.body.tee()`. Return `new Response(toClient, { status, headers })`. A background task reads `toTap` with the SSE parser to collect usage, feed Agent Guard's stream scanner, record (if enabled) and settle on end.
- **Translation** (OpenAI client ← Anthropic upstream, Anthropic client ← OpenAI-compatible upstream): a `TransformStream` parses upstream SSE events and emits client-format events. Usage is captured inside the transform.
- **SSE parser** (`apps/api-backend/src/stream/sse.ts`): incremental `TextDecoder` with `{stream:true}`; events split on blank lines (`\n\n` or `\r\n\r\n`); supports `event:`, multi-line `data:`, `id:`, comment lines (`:` keepalives); never assumes one event per chunk. Fuzz test: random chunk boundaries must give identical events.
- **Event order to assert in conformance tests:**
  - Anthropic: `message_start` → (`content_block_start` → `content_block_delta`* → `content_block_stop`)* → `message_delta` → `message_stop`; `ping` may appear anywhere; `error` may end the stream.
  - OpenAI Chat: `data: {chunk}`* → optional usage-only chunk (`choices: []`) → `data: [DONE]`.
  - OpenAI Responses: `response.created` → ... `response.output_text.delta` / `response.function_call_arguments.delta` ... → `response.completed` (or `response.failed` / `response.incomplete`). [verify the full event list against current OpenAI docs and recorded Codex fixtures]
- **Translation mapping** (Anthropic ↔ OpenAI Chat): `tool_use` content block ↔ `tool_calls[{index,id,type:"function",function:{name,arguments}}]`; `input_json_delta.partial_json` ↔ `function.arguments` deltas; `stop_reason` `end_turn|stop_sequence → stop`, `max_tokens → length`, `tool_use → tool_calls`; OpenAI `system` messages → Anthropic `system`; `role:"tool"` messages → `tool_result` blocks in a user turn; `tools[].function.parameters` → `input_schema`; `tool_choice` `auto → {type:"auto"}`, `required → {type:"any"}`, named → `{type:"tool",name}`, `none` → [verify Anthropic support]; missing `max_tokens` → `ANTHROPIC_DEFAULT_MAX_TOKENS`.
- **Fallback window:** retries and provider fallback are allowed only **before the first byte is sent to the client**. After that, an upstream failure is forwarded as-is (passthrough) or emitted as one error event in the client's format (translation), then the stream closes.
- **Client abort:** when the client disconnects (`request.signal` aborts [verify Bun behaviour]), abort the upstream fetch and settle with the usage seen so far plus `usageEstimated=true` if final usage never arrived; status `CLIENT_ABORT`.
- **Missing usage:** if a stream ends without usage, estimate with `ceil(bytes/4)` for output and the reserve estimate for input, set `usageEstimated=true`, and count it in a metric. Never silently charge 0.

---

## 7. Provider adapter interface

File: `apps/api-backend/src/providers/types.ts`

```ts
import type { ApiFormat, ProviderKind } from "db";

export interface UpstreamTarget {
  mappingId: number;
  providerId: number;
  providerSlug: string;
  kind: ProviderKind;
  baseUrl: string;
  upstreamModelId: string;
  credential: { id: string; secret: string }; // decrypted in memory only; never logged
  prices: Prices;
}

export interface Prices {
  inputMicrosPerMTok: bigint;
  outputMicrosPerMTok: bigint;
  cacheReadMicrosPerMTok: bigint | null;
  cacheWriteMicrosPerMTok: bigint | null;
}

export interface NormalizedUsage {
  inputTokens: number;        // uncached input (Anthropic: input_tokens; OpenAI: prompt_tokens - cached)
  outputTokens: number;       // includes reasoning tokens
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;    // informational; already inside outputTokens
  estimated: boolean;
}

export interface GatewayRequest {
  requestId: string;
  endpoint: "/v1/chat/completions" | "/v1/messages" | "/v1/messages/count_tokens" | "/v1/responses";
  clientFormat: ApiFormat;
  rawBody: ArrayBuffer;       // exact bytes from the client
  json: unknown;              // parsed copy, read-only
  headers: Headers;           // inbound, already stripped of hop-by-hop + auth
  stream: boolean;
  signal: AbortSignal;
}

export type AdapterResult =
  | { kind: "passthrough"; response: Response }                 // body bytes unchanged
  | { kind: "translated"; response: Response; usage: Promise<NormalizedUsage> }
  | { kind: "json"; status: number; headers: Headers; body: unknown; usage: NormalizedUsage };

export interface ProviderAdapter {
  readonly kind: ProviderKind;
  readonly nativeFormat: ApiFormat;
  /** Can this adapter serve a request in `clientFormat` (natively or by translation)? */
  supports(clientFormat: ApiFormat): boolean;
  /** Build and send the upstream request. Must not touch req.rawBody when clientFormat === nativeFormat === ANTHROPIC_MESSAGES. */
  send(req: GatewayRequest, target: UpstreamTarget, timeouts: Timeouts): Promise<AdapterResult>;
  /** Extract usage from a parsed upstream SSE event or JSON body in this adapter's native format. */
  usageFromEvent(event: { event?: string; data: string }): Partial<NormalizedUsage> | null;
  usageFromJson(body: unknown): NormalizedUsage | null;
  /** Classify an upstream failure for the router. */
  classify(status: number, headers: Headers): "retry_same" | "fallback" | "fatal";
}

export interface Timeouts { firstByteMs: number; idleMs: number; totalMs: number }
```

Adapters to ship: `openai-compatible.ts` (OpenAI, Mistral, Gemini via its OpenAI-compatible endpoint [verify streaming usage and tool calls there], OpenRouter, local servers), `anthropic.ts` (native passthrough + translation from OpenAI Chat), `openai-responses.ts` (Responses passthrough). A native Gemini adapter is out of scope unless the compatible endpoint fails conformance.

Usage fields per format:
- OpenAI Chat: `usage.prompt_tokens`, `usage.completion_tokens`, `usage.prompt_tokens_details.cached_tokens`, `usage.completion_tokens_details.reasoning_tokens`.
- OpenAI Responses: `response.usage.input_tokens`, `output_tokens`, `input_tokens_details.cached_tokens`, `output_tokens_details.reasoning_tokens` (from `response.completed`).
- Anthropic: `usage.input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`; streaming: input side in `message_start.message.usage`, cumulative `output_tokens` in `message_delta.usage`. If `usage.cache_creation` has a TTL breakdown [verify], price 1-hour writes with a separate price when one is configured; otherwise all writes use `cacheWritePriceMicrosPerMTok`.

---

## 8. Routing, fallback, circuit breaker

`apps/api-backend/src/routing/router.ts`:
1. Resolve the model: match `body.model` against `Model.slug`, then `Model.aliases`, then `ModelProviderMapping.upstreamModelId`. No match → 404.
2. Candidates = enabled mappings of that model whose provider is enabled, whose adapter `supports(clientFormat)`, and (Claude Code or Anthropic passthrough) whose provider kind is `ANTHROPIC` with `upstreamModelId === body.model` (no body edit possible).
3. Order: `priority` ascending → breaker state (closed before half-open; open excluded) → lower blended price (`input + output` per MTok) as tie-break. This ordering is what "selects the best provider per model" means; document it in the README.
4. For each candidate, pick a credential (enabled, lowest `priority`, skip credentials in cooldown after a 429).
5. Attempt. On `classify() === "retry_same"` (e.g. connection reset) retry the same target up to `RETRY_MAX_ATTEMPTS` with exponential backoff + full jitter (`base 200ms`, cap 2s); on `"fallback"` (429, 5xx, 529, timeout before first byte) move to the next credential, then the next candidate; on `"fatal"` (4xx other than 408/409/429) return the upstream error unchanged.
6. Retry/fallback never happens after the first byte reaches the client.
7. Claude-traffic fallback is header-only: same model, another Anthropic credential.

Circuit breaker (per provider credential, state in Redis so all gateway instances agree): `closed` → `open` after `CB_FAILURE_THRESHOLD` consecutive fallback-class failures; `open` for `CB_OPEN_SECONDS`; then `half_open` lets one probe through; success closes, failure re-opens. Keys: `cb:{credentialId}:state`, `cb:{credentialId}:fails`. If Redis is down the breaker is treated as closed (routing must not fail closed; budgets do).

---

## 9. Metering and atomic credit deduction

`apps/api-backend/src/metering/`:
- `cost(usage, prices) = ceilDiv(in*pIn + out*pOut + cacheRead*pCR + cacheWrite*pCW, 1_000_000n)` with BigInt. If a cache price is null, those tokens are priced at the input price. Unit tests with fixture prices, including a $0.05/MTok model and a 1-token request (cost rounds up to 1 micro).
- **Reserve** (before the upstream call), one Postgres transaction (`prisma.$transaction(async tx => ...)`):
  1. `estimate = ceilDiv(ceil(rawBodyBytes/3) * pIn + maxOutputTokens * pOut, 1e6)` (heuristic; `maxOutputTokens` = request `max_tokens`/`max_output_tokens`/`max_completion_tokens` or `DEFAULT_MAX_OUTPUT_TOKENS_FOR_RESERVE`), then `reserve = min(estimate, RESERVE_MAX_MICROS)`.
  2. `tx.user.updateMany({ where: { id, credits: { gte: reserve } }, data: { credits: { decrement: reserve } } })` → `count === 0` means 402. This conditional update is atomic in Postgres; no read-then-write race.
  3. Insert `CreditLedger { type: RESERVE, amountMicros: -reserve, balanceAfter }`.
- **Settle** (after usage is known), one transaction with `idempotencyKey = "settle:<conversationId>"`:
  1. `delta = reserve - actualCost`; `credits += delta` (may go negative by at most `actual - reserve`; the next reserve then fails with 402).
  2. Insert `CreditLedger { type: SETTLE, amountMicros: delta }`.
  3. Insert the `Conversation` row (tokens, cost, latency, status, mapping, credential, run node).
  4. `apiKey.creditsConsumed += actualCost`, `apiKey.lastUsed = now()`.
- Failed requests (no upstream usage) settle with `actualCost = 0`, i.e. a full refund, and still write a `Conversation` row with the error status.
- **Orphaned reserves** (process crash between reserve and settle): the worker's sweeper finds `RESERVE` rows older than `ORPHAN_RESERVE_AFTER_SECONDS` with no matching settle, settles them at the reserved amount (conservative, the provider may have billed) and writes an `ADMIN_ACTION` audit entry for review.
- **Invariant tested in CI (M2-07):** for every user, `credits == sum(CreditLedger.amountMicros)` (with GRANT/TOPUP entries for the starting balance), and 100 concurrent requests against a balance that covers 10 never drive the balance below `-(max single overage)`.

**Redis counters (Run Ledger, M4):** Postgres protects the account balance; Redis protects per-run caps.
- Keys: `run:{runId}:spent`, `node:{nodeId}:spent`, `run:{runId}:tokens`, `run:{runId}:killed`, `run:{runId}:budget`, `node:{nodeId}:budget`.
- Pre-request check (Lua, one round trip): if `killed` is set → refuse; if `spent >= budget` for the run, the agent node or the prompt node → set `killed`, refuse; else `INCR run:{runId}:inflight` and allow.
- Settle (Lua): `INCRBY` cost on run + node + prompt keys, `DECR inflight`, `PUBLISH run-events:{userId}` with the new totals.
- A run is therefore stopped **on the first request after its settled spend crosses the cap**. Concurrent in-flight requests can overshoot by their own cost; this matches the PRD target "stopped within one request after crossing its cap".
- The worker persists Redis totals to `Run.spentMicros` / `RunNode.spentMicros` every few seconds from the event stream.
- Redis unavailable → budget check fails closed with the 503 `budget_unavailable` error (short `retry-after`, so clients retry rather than stop).

---

## 10. Run Ledger: identification and headers

`apps/api-backend/src/ledger/identify.ts` returns `{ client, runExternalId, promptExternalId?, agentExternalId, parentAgentExternalId?, requestClass?, agentType? }`:

| Client | Detection | Run id | Agent id | Parent | Prompt |
|---|---|---|---|---|---|
| Claude Code | any `x-claude-code-*` header, or `user-agent` starting `claude-cli/` [verify] | `x-claude-code-session-id` | `x-claude-code-agent-id`, else `"main"` | `x-claude-code-parent-agent-id` | `x-claude-code-prompt-id` (hint header; else none) |
| Codex | `user-agent`/`originator` header from recorded fixtures [verify]; or `x-omniroute-client: codex` set by the launcher | `x-omniroute-run-id` (launcher sets it through Codex `env_http_headers` [verify]) or a session header if fixtures show one [verify] | `x-omniroute-agent-id` or `"main"` | `x-omniroute-parent-agent-id` | – |
| pi / SDK / other | `x-omniroute-client` or fallback `SDK`/`UNKNOWN` | `x-omniroute-run-id` | `x-omniroute-agent-id` or `"main"` | `x-omniroute-parent-agent-id` | `x-omniroute-prompt-id` |
| none of the above | – | synthetic: `auto:{apiKeyId}:{window}` where a window closes after `RUN_IDLE_WINDOW_SECONDS` of inactivity | `"main"` | – | – |

Tree: `Run (session)` → `PROMPT` node (if a prompt id exists) → `AGENT` node(s) (`main`, subagents linked by parent) → `Conversation` rows (requests). Nodes are upserted on `@@unique([runId, kind, externalId])`; upserts are cached in Redis (`runnode:{runId}:{kind}:{ext}` → id) so the hot path does not hit Postgres for known nodes.

Request headers OmniRoute reads (clients may send): `x-omniroute-run-id`, `x-omniroute-agent-id`, `x-omniroute-parent-agent-id`, `x-omniroute-prompt-id`, `x-omniroute-client`.
Response headers OmniRoute adds: `x-omniroute-request-id`, `x-omniroute-run-id`, `x-omniroute-model`, `x-omniroute-provider`, `x-omniroute-run-spent-micros`, `x-omniroute-ladder` (`applied:<from>-><to>` or `advice:<to>`), `x-omniroute-cost-micros` (non-streaming only).

---

## 11. Model Ladder

Engine: `apps/api-backend/src/ladder/`. Policy: YAML stored in `Policy(kind=LADDER)`, validated on `PUT /policies/ladder` against a TypeBox schema after parsing with the `yaml` package.

Where a decision is **applied**: OpenAI Chat and Responses traffic from non-Claude clients (Codex, pi, SDKs). The gateway substitutes the upstream `model` (OpenAI-format bodies only). For Codex, a mid-session switch between models may invalidate provider-side reasoning items in the input [verify by fixture]; the ladder only moves within one `ladders.<name>.steps` list, which should hold models of one provider, and on a 400 caused by the switch it retries once on the original model and disables switching for that run.

Where a decision is **advisory**: Claude Code and any Anthropic passthrough. The gateway records a `LadderEvent{applied:false}`, sets `x-omniroute-ladder: advice:<model>`, shows it in the TUI and dashboard, and can enforce only by refusing (kill/budget). Claude Code's model choice is set at launch: `omniroute claude` maps the policy's `claude_launch` section to Claude Code's model environment variables [verify the variable names in Claude Code's model-config docs] and sets `CLAUDE_CODE_GATEWAY_HINT_HEADERS=1` so request classes are visible.

Example policy (model slugs are examples from the current seed; replace them):

```yaml
version: 1
ladders:
  openai:
    applies_to: { clients: [codex, sdk, pi] }
    steps:                      # strongest first
      - openai/gpt-4o-2024-05-13
      - openai/gpt-5-nano
  gemini:
    applies_to: { clients: [sdk, pi] }
    steps:
      - google/gemini-2.5-pro
      - google/gemini-3-flash-preview

rules:
  - name: downgrade-on-rate-limit
    when: { upstream_status_in: [429, 529] }
    then: { move: down, steps: 1, until: limit_reset }    # uses retry-after from the provider
  - name: downgrade-near-budget
    when: { run_budget_used_pct_gte: 80 }
    then: { move: down, steps: 1 }
  - name: upgrade-on-struggle
    when: { same_tool_error_repeats_gte: 3 }               # needs tool_result inspection (M4-05)
    then: { move: up, steps: 1, for_turns: 3 }
  - name: cheap-housekeeping
    when: { request_class_in: [compaction, auxiliary] }    # Claude Code hint header; advisory for Claude Code
    then: { use_step: last }

limits:
  min_turns_between_switches: 3
  max_switches_per_run: 10

pins:
  allow: true                   # omniroute pin <run> <model> [--turns N]

mcp_request_upgrade:
  enabled: true
  max_steps_up: 1
  max_turns: 5
  require_budget_headroom_pct: 30   # refuse if less than 30% of the run budget is left

claude_launch:                  # used only by `omniroute claude`; the gateway never edits Claude bodies
  main: anthropic/claude-opus-4.6
  subagent: anthropic/claude-3.7-sonnet
  small_fast: anthropic/claude-3.7-sonnet
```

Precedence: kill > pin > MCP-approved upgrade (for its turns) > rules in file order > requested model. Every applied or advised switch writes a `LadderEvent`, publishes a run event, and sets `x-omniroute-model`/`x-omniroute-ladder` so no switch is silent. A switch loses the provider's prompt cache; the optional Cache Keeper (M8) adds switch-cost checks.

MCP `request_upgrade(tier: "up" | <model slug>, reason: string, turns: int)`: served by `apps/mcp-server` (stdio, `@modelcontextprotocol/sdk` [verify current API: `registerTool` vs `tool`]); calls `POST /runs/:id/upgrade-requests`; the admin API approves or refuses against `mcp_request_upgrade` and the run's budget and logs `AuditKind.UPGRADE_REQUEST`. The run id comes from `OMNIROUTE_RUN_ID` in the MCP server's environment (set by the launchers [verify that the agent passes its env to stdio MCP servers]); fallback: the caller key's most recently active run.

---

## 12. Agent Guard

Engine: `apps/api-backend/src/guard/`. Policy: YAML in `Policy(kind=GUARD)`.

1. **Request inspection (read-only).** Scan the parsed copy of the request (message text, tool results, system) with detectors. Action per key/policy: `alert` (audit entry, request continues) or `block` (403 in the client's format; body never edited, so it is safe for Claude Code).
2. **Stream inspection.** On the `tee()` copy, keep a sliding window of the last `window_bytes` of decoded text across chunks so a secret split over chunk boundaries is still caught. Action: `alert`, or `terminate` (abort the upstream and close the client stream). Never edit the stream.
3. **Redaction of stored copies only.** Recordings and any logged snippets pass through the redactor (`[REDACTED:<detector>]`). In-flight redaction is opt-in (`ApiKey.inflightRedaction`) and only for `/v1/chat/completions` from SDK clients; it is never applied to `/v1/messages`, Anthropic upstreams or Claude Code.
4. **Tool policy via Claude Code HTTP hook.** `POST /hooks/claude/pre-tool-use` receives the hook input (`session_id`, `tool_name`, `tool_input`, `cwd`, ... [verify the exact input fields]) and returns:
   ```json
   {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Piping a download into a shell is blocked by OmniRoute policy no-pipe-to-shell."}}
   ```
   [verify the response shape for `type: "http"` hooks; it is documented for command hooks]. Decisions: `allow`, `deny`, `ask`. Auth: OmniRoute API key in a header configured in the hook [verify header/env interpolation support]. Hook latency target: p95 < 20 ms (target).
5. **Agents without hooks (Codex, pi).** Inspect `tool_use`/`function_call` items in the tapped response stream. On a `deny` match: audit `TOOL_FLAG`, mark the run flagged in Redis, and refuse the **next** model call of that run with 403 `guard_blocked` and a reason. The tool may already have run; the docs and UI say so.
6. **Hash-chained audit log.** Every alert/block/deny/kill/pin/switch is an `AuditLogEntry`. Writes take `pg_advisory_xact_lock(<constant>)` inside the transaction so the chain is linear; `hash = sha256(prevHash || canonicalJson(row))` with sorted keys. `GET /audit/verify` recomputes the chain. Payloads never store the secret itself: detector id, field path, offset, and a SHA-256 of the match.

Example policy:

```yaml
version: 1
secrets:
  mode: alert                     # alert | block
  detectors: [private_key_pem, aws_access_key_id, github_token, openai_key, anthropic_key, slack_token, generic_high_entropy, email, phone]
  high_entropy:                   # starting values; tune against the fixture set in M5-01
    min_length: 24
    min_bits_per_char: 4.0
  allowlist:
    - "sk-omni-test-*"
stream:
  mode: alert                     # alert | terminate
  window_bytes: 512
tools:
  default: allow
  rules:
    - id: no-pipe-to-shell
      tools: [Bash]
      match: { command_regex: "(curl|wget)[^|]*\\|\\s*(ba|z)?sh\\b" }
      decision: deny
      reason: "Piping a download into a shell is blocked by policy."
    - id: no-dotenv
      tools: [Read, Bash, Grep]
      match:
        path_glob: ["**/.env", "**/.env.*"]
        command_regex: "\\.env(\\.|\\b)"
      decision: deny
      reason: "Reading .env files is blocked. Ask the user for the value instead."
    - id: confirm-push
      tools: [Bash]
      match: { command_regex: "\\bgit\\s+push\\b" }
      decision: ask
      reason: "git push needs a human confirmation."
```

Tool names (`Bash`, `Read`, `Grep`) are Claude Code's; Codex/pi tool names differ [verify from recorded fixtures] and get their own rules.

---

## 13. Replay & Compare (single-step)

- **Recording** is opt-in per key (`recordingEnabled`), encrypted (AES-256-GCM, `OMNIROUTE_MASTER_KEY`), redacted (§12.3) and deleted at `expiresAt` by the worker. Stored: allowlisted request headers (`anthropic-version`, `anthropic-beta`, content-type, OmniRoute run headers), the request body, and the response (JSON body, or the ordered list of SSE events).
- **Replay** (`POST /replays {conversationId, targetModel}`): the admin API checks ownership and that a recording exists, then calls the gateway `POST /internal/replay`. The gateway decrypts the recording and sends **the same context** (the recorded request already contains every earlier tool result) to `targetModel`:
  - Same format, Anthropic target: the replay is a **new request originated by OmniRoute**, not client traffic, so changing `model` is allowed here; recorded `anthropic-beta` headers are kept. If the target rejects a beta, the job fails with the upstream error shown in the UI.
  - Cross-format targets use the translation layer.
  - Replays are billed to the user like normal requests, with `Conversation.replayOfId` set, and never streamed to a client (collected server-side).
- **Checks** (`apps/api-backend/src/replay/checks.ts`): output JSON-parseable where JSON was requested; each tool call names a tool from the request's `tools`; tool arguments validate against that tool's JSON Schema (Ajv [verify draft support for the schemas clients send]); optional LLM judge (1–5 with a short rubric, model from `REPLAY_JUDGE_MODEL`, off by default).
- **Compare UI:** original vs replay side by side: text, tool calls, check results, cost, latency, tokens. A fixed banner: "Single-step replay: later steps of the run are not re-executed."
- **Model report** (`POST /replays/batch {lastN, targetModels[]}` → `GET /reports/models?batchId=`): per model, cost, latency p50/p95, check pass rates, judge mean.
- **Honest limit:** a whole run replayed on another model diverges after the first different tool call, so v1 replays single steps only.

---

## 14. Observability

- **Logs:** JSON lines to stdout from a tiny logger in `packages/shared/src/log.ts` (`level`, `ts`, `msg`, `request_id`, `trace_id`, `user_id`, `run_id`). Never log bodies, keys or secrets. `LOG_LEVEL` env.
- **Traces:** OpenTelemetry JS API + SDK with an OTLP/HTTP trace exporter and a batch span processor, set up manually in `packages/shared/src/otel.ts` (Node auto-instrumentation is not assumed to work under Bun) [verify package names and the provider/processor constructor API for the SDK major you install; it changed between 1.x and 2.x]. Spans: `gateway.request` (root) → `auth`, `ledger.check`, `guard.inspect`, `router.select`, `upstream.call` (one per attempt), `billing.settle`. GenAI attributes on `upstream.call`: `gen_ai.operation.name`, `gen_ai.provider.name` (older semconv: `gen_ai.system`), `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.response.id`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`. Keep all attribute names in one constants file because the GenAI conventions' stability is unverified. OmniRoute attributes: `omniroute.run_id`, `omniroute.cost_micros`, `omniroute.attempt`, `omniroute.fallback`.
- **Analytics:** the gateway `XADD`s a `request.completed` event to `omniroute:events`; the worker consumes with a consumer group (`XREADGROUP` / `XACK`), batches inserts into ClickHouse (`@clickhouse/client`, `JSONEachRow`), and retries with backoff. Dashboard spend charts read ClickHouse through the admin API; billing truth stays in Postgres.

ClickHouse DDL (`deploy/clickhouse/001_requests.sql`):

```sql
CREATE TABLE IF NOT EXISTS omniroute.requests
(
  ts                 DateTime64(3),
  request_id         String,
  user_id            UInt32,
  api_key_id         UInt32,
  run_id             String,
  node_id            String,
  client             LowCardinality(String),
  endpoint           LowCardinality(String),
  requested_model    LowCardinality(String),
  served_model       LowCardinality(String),
  provider           LowCardinality(String),
  status             LowCardinality(String),
  http_status        UInt16,
  input_tokens       UInt32,
  output_tokens      UInt32,
  cache_read_tokens  UInt32,
  cache_write_tokens UInt32,
  reasoning_tokens   UInt32,
  cost_micros        UInt64,
  latency_ms         UInt32,
  ttft_ms            Nullable(UInt32),
  attempts           UInt8,
  fallback_used      UInt8
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(ts)
ORDER BY (user_id, ts)
TTL toDateTime(ts) + INTERVAL 180 DAY;
```

- **Benchmark:** k6 against the gateway with a mock upstream that answers instantly, compared with k6 hitting the mock directly. Overhead = gateway p95 − direct p95. Target: p95 overhead < 20 ms (target, PRD). Publish the raw `--summary-export` JSON in `bench/results/`.

---

## 15. Security

- Secrets only via environment variables. `.env` files are gitignored; `.env.example` files list names with empty or obviously fake values. Boot fails if a required secret is missing or too short.
- Provider keys: AES-256-GCM with a random 12-byte IV per record, 16-byte tag, `keyVersion` for rotation (`OMNIROUTE_MASTER_KEY` current, `OMNIROUTE_MASTER_KEY_PREVIOUS` for decrypting old rows; `bun run keys:rotate` re-encrypts). Decrypted values live only in memory, in a short-TTL in-process cache.
- OmniRoute API keys: `sk-omni-` + base64url of 32 bytes from `crypto.getRandomValues`; store `keyHash = sha256hex(fullKey)` and `keyPrefix = fullKey.slice(0, 12)`; show the full key once. (The current `sk-or-v1-` prefix is OpenRouter's format; do not reuse it.)
- JWT: HS256 with `JWT_SECRET` (≥ 32 bytes), claims `{ sub: userId, tv: tokenVersion, exp }`, `exp = now + JWT_TTL_SECONDS`. Cookie: `httpOnly`, `secure` (true unless `COOKIE_SECURE=false` in local dev), `sameSite: "lax"`, `path: "/"`, `maxAge = JWT_TTL_SECONDS`. No tokens in `localStorage`.
- Sign-in rate limit: Redis fixed window per IP and per email (`SIGNIN_MAX_ATTEMPTS` per `SIGNIN_WINDOW_SECONDS`), 429 with `retry-after`. Same generic error for unknown email and wrong password.
- Recording: off by default, opt-in per key, encrypted, redacted, TTL-deleted.
- CORS: allowlist from `CORS_ORIGINS`; credentials only for listed origins. Security headers on the admin API (`x-content-type-options`, `referrer-policy`, `x-frame-options`).
- Request body size limit (`MAX_BODY_BYTES`).
- Dependency pinning: exact versions for runtime dependencies (no `latest`), lockfile committed. Release images signed and shipped with an SBOM (M7-06).
- Stripe runs in test mode only; boot refuses a `STRIPE_SECRET_KEY` that starts with `sk_live_`.

---

## 16. Environment variables

| Name | Used by | Required | Default | Notes |
|---|---|---|---|---|
| `NODE_ENV` | all | no | `development` | `production` turns on secure cookies, JSON logs only |
| `POSTGRES_PASSWORD` | dev compose | local infra | – | local PostgreSQL password; also use in database URLs |
| `DATABASE_URL` | admin, gateway, worker, db CLI | yes | – | Postgres (local compose or Neon) |
| `SHADOW_DATABASE_URL` | db drift CLI | drift check | – | separate disposable database for replaying migrations |
| `DATABASE_URL_TEST` | tests | tests only | – | separate database; tests refuse to run against `DATABASE_URL` |
| `REDIS_URL` | admin, gateway, worker | yes | – | `redis://localhost:6379` locally |
| `ADMIN_API_PORT` | admin | no | `3000` | |
| `GATEWAY_PORT` | gateway | no | `4000` | |
| `DASHBOARD_PORT` | dashboard | no | `3001` | |
| `CORS_ORIGINS` | admin | yes | – | comma-separated, e.g. `http://localhost:3001` |
| `BUN_PUBLIC_ADMIN_API_URL` | dashboard (build-time) | yes | – | inlined by Bun's bundler for `BUN_PUBLIC_*` [verify config for dev server and `build.ts`] |
| `JWT_SECRET` | admin | yes | – | ≥ 32 bytes |
| `JWT_TTL_SECONDS` | admin | no | `604800` | |
| `COOKIE_SECURE` | admin | no | `true` | set `false` only for local http |
| `SIGNIN_MAX_ATTEMPTS` / `SIGNIN_WINDOW_SECONDS` | admin | no | `10` / `900` | |
| `SIGNUP_GRANT_MICROS` | admin | no | `0` | written as a `GRANT` ledger entry |
| `OMNIROUTE_MASTER_KEY` | admin, gateway, worker | yes | – | base64 of 32 random bytes |
| `OMNIROUTE_MASTER_KEY_VERSION` | same | no | `1` | |
| `OMNIROUTE_MASTER_KEY_PREVIOUS` | same | no | – | for rotation |
| `INTERNAL_API_TOKEN` | admin, gateway | yes (M6) | – | admin → gateway `/internal/*` |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CEREBRAS_API_KEY` (presets from M2-08) | `bun run providers:import-env` only | no | – | imported once into encrypted `ProviderCredential` rows; never read on the request path |
| `UPSTREAM_FIRST_BYTE_TIMEOUT_MS` / `UPSTREAM_IDLE_TIMEOUT_MS` / `UPSTREAM_TOTAL_TIMEOUT_MS` | gateway | no | `120000` / `60000` / `900000` | starting values; tune |
| `RETRY_MAX_ATTEMPTS` | gateway | no | `2` | per target |
| `CB_FAILURE_THRESHOLD` / `CB_OPEN_SECONDS` | gateway | no | `5` / `30` | |
| `RESERVE_MAX_MICROS` | gateway | no | `2000000` | caps a single reservation ($2) |
| `DEFAULT_MAX_OUTPUT_TOKENS_FOR_RESERVE` | gateway | no | `4096` | |
| `ANTHROPIC_DEFAULT_MAX_TOKENS` | gateway | no | `4096` | translation only |
| `MAX_BODY_BYTES` | gateway, admin | no | `33554432` | |
| `KILL_RETRY_AFTER_SECONDS` | gateway | no | `300` | boot fails if ≤ 60 |
| `RUN_IDLE_WINDOW_SECONDS` | gateway | no | `1800` | synthetic runs |
| `RECORDING_DEFAULT_TTL_HOURS` | admin | no | `72` | |
| `ORPHAN_RESERVE_AFTER_SECONDS` | worker | no | `1800` | |
| `CLICKHOUSE_URL` / `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` / `CLICKHOUSE_DB` | worker, admin | M7 | – / `default` / – / `omniroute` | |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | gateway, admin, worker | no | – | tracing off when unset |
| `OTEL_SERVICE_NAME` | same | no | per app | |
| `LOG_LEVEL` | all | no | `info` | |
| `CONFORMANCE_RECORD_DIR` | gateway | no | unset | Dev-only scrubbed protocol fixture recording; refuses production |
| `OPENAPI_PUBLIC` | gateway, admin | no | gateway `true`, admin `false` | serve OpenAPI docs (M1-11) |
| `CONFORMANCE_RECORD_DIR` | gateway (dev only) | no | – | enables the fixture recorder; refused when `NODE_ENV=production` (M3-07) |
| `OMNIROUTE_CONTROL_MODEL` | CLI | no | – | model used by `omniroute ask` (M4-10) |
| `REPLAY_JUDGE_MODEL` | gateway | no | – | judge off when unset |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | admin | M7-07 | – | test mode only |
| `OMNIROUTE_API_KEY` | CLI, MCP server, SDK, hook config | client side | – | an OmniRoute key, not a provider key |
| `OMNIROUTE_ADMIN_URL` / `OMNIROUTE_GATEWAY_URL` | CLI, MCP, SDK | client side | `http://localhost:3000` / `http://localhost:4000` | |
| `OMNIROUTE_RUN_ID` | MCP server | client side | – | set by launchers |

---

## 17. Docker Compose

`deploy/docker-compose.dev.yml` (M0-03): `postgres`, `redis` only, for local development and tests.
`docker-compose.yml` at the repo root (M2-06, extended in M7): one-command self-hosting.

| Service | Image / build | Ports | Depends on | Notes |
|---|---|---|---|---|
| `postgres` | `postgres:16` (switch to a pgvector image only if the stretch cache is built) | 5432 | – | volume `pgdata`; healthcheck `pg_isready` |
| `redis` | `redis:7` | 6379 | – | `appendonly yes`; healthcheck `redis-cli ping` |
| `migrate` | build `deploy/Dockerfile.bun` target `migrate` | – | postgres healthy | runs `prisma migrate deploy` then exits |
| `gateway` | build target `gateway` | 4000 | migrate completed, redis healthy | `/readyz` healthcheck |
| `admin` | build target `admin` | 3000 | migrate completed, redis healthy | |
| `dashboard` | build target `dashboard` | 3001 | admin | static build served by Bun |
| `worker` | build target `worker` | – | migrate, redis | |
| `clickhouse` | `clickhouse/clickhouse-server` | 8123 | – | M7-01; DDL mounted from `deploy/clickhouse/` |
| `jaeger` | Jaeger all-in-one image with OTLP enabled | 16686, 4318 | – | M7-02 [verify image name/tag and OTLP env for the Jaeger major you pick] |
| `mock-upstream` | build target `mock-upstream` | 4100 | – | profile `test` / `bench` only |

Pin image tags to a specific version when you write the file (check the current tags; do not use `latest`).

---

## 18. Clients (how they connect)

Claude Code (M3):
```bash
export ANTHROPIC_BASE_URL=http://localhost:4000          # Claude Code appends /v1/messages
export ANTHROPIC_AUTH_TOKEN=<OmniRoute API key>           # or ANTHROPIC_API_KEY [verify which header each sends]
export CLAUDE_CODE_GATEWAY_HINT_HEADERS=1                 # optional; enables request-class routing info
```

Codex (M3), in `~/.codex/config.toml`:
```toml
model = "<a model id from your OmniRoute catalog that maps to an OpenAI Responses upstream>"
model_provider = "omniroute"

[model_providers.omniroute]
name = "OmniRoute"
base_url = "http://localhost:4000/v1"
env_key = "OMNIROUTE_API_KEY"
wire_api = "responses"
# Optional, used by `omniroute codex` to send a run id [verify that env_http_headers exists in current Codex]:
# env_http_headers = { "x-omniroute-run-id" = "OMNIROUTE_RUN_ID" }
```
Whether Codex still accepts `wire_api = "chat"` is **unverified**; OmniRoute targets `responses` only for Codex.

pi (M3): custom provider with a `baseUrl` pointing at OmniRoute and API type `openai-completions` or `anthropic-messages` [verify pi's current custom-provider config format].

---

## 19. Open questions (for Pratham)

1. Rename? Code keeps the name in `packages/shared/src/brand.ts`, env prefix `OMNIROUTE_`, CLI binary `omniroute`.
2. The current `User.credits` has no defined unit. Choose the conversion factor to micro-dollars in M1-02 (recommended: treat existing values as test data and reset to 0).
3. Claude Code model switching: by rule the gateway never edits Anthropic bodies, so the Ladder is advisory for Claude Code plus launch-time mapping. A "model-field-only swap" experiment was **not** designed; decide whether you want it tested separately against the conformance suite.
4. Eval harness (small task suite through a minimal agent loop) is optional in M7-05 until you confirm it.
5. Rust/WASM for the guard scanner is not planned; TypeScript first.
6. Deployment target for the "production" instance (Neon + a VM, Fly.io, Railway, AWS?). M2-06 ships Compose; a cloud deploy task can be added.
