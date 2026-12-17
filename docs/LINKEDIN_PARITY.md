# LinkedIn parity

The LinkedIn Projects entry for OmniRoute (Feb 2026 – Mar 2026) makes the claims below. The repo audit (Dec 15, 2026) found most of them not built: no proxy, no routing, no per-token metering, no conversation logging, plaintext keys. Milestone M1 makes each one true. A claim counts as true only when its proof passes.

Status column: `done (local proof; CI pending)` means the implemented claim passes focused tests. Live-provider, conformance and later-milestone requirements remain explicitly pending. The owner checks Actions after each push.

M0-04: cookie/JWT expiry, signout, and revoked-token acceptance tests pass locally; parity remains pending full CI/protocol proof.

M0-07: keys are generated with CSPRNG, SHA-256 hashed in storage, revealed once and soft-deleted; local tests cover these guarantees. Usage-history proof remains pending M1.

M0-08: persisted roles, admin-only grants, signin limits and duplicate-email handling are covered by local tests. Production-grade claim remains pending the later milestones.

M1-01: five provider records and complete integer-price mappings are seeded and tested; routing and live provider calls remain pending.

M1-02: balances/consumed totals use BigInt micros, JSON money is string encoded, and grants/signup balances reconcile with ledger entries in tests. Request metering remains pending M1-09.

M1-03: AES-GCM tamper/rotation/IV tests and BigInt pricing-rounding/cache-price tests pass; billing on gateway requests is still pending.

M1-04/M1-05: encrypted provider credential management/rotation and gateway hashed-key authentication, health/readiness and enabled-model listing pass locally. Proxying, token metering, usage logging and full parity remain pending.

M1-06: OpenAI-compatible JSON/SSE proxying, tool-delta preservation, usage filtering and authenticated mock-route tests pass; real-provider proof and metering remain pending.

M1-07: golden text/tool conversation and SSE translation fixtures pass against the mock Anthropic upstream, including cache usage and sequential tool indices. Live-provider and full parity proof remain pending.

M1-08: mock tests cover priority/price ordering, disabled targets, credential failover, pre-first-byte fallback, interrupted streams without fallback, and catalog cache refresh. Circuit breakers and live-provider proof remain pending.

M1-09: mock tests verify reserve/settle, exact cost, insufficient-credit blocking, refunds and ledger/balance reconciliation.

M1-10: opt-in encrypted recording, TTL purge, and history retention pass mock integration tests. Stored copies are not yet redacted.

M1-11: generated OpenAPI specs from both apps include runtime request schemas; docs exposure is configurable.

## Claim → tasks → proof

| #   | Claim (LinkedIn wording, shortened)                                                                                            | Tasks that make it true                                                                                                   | How to prove it                                                                                                                                                                                                                                                                                                                        | Status                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | "Production-grade LLM API gateway built from scratch"                                                                          | M0-01…M0-09 (tests, CI, bug fixes), M1-05, M2-01…M2-07                                                                    | CI green on `main`; `bun run ci`; `docker compose up` + `curl localhost:4000/readyz`; audit bugs closed (list in M0 PR descriptions). Honest bar: "production-grade" = tested, CI-checked, secured, containerized, with resilience. It has not served outside users.                                                                   | pending M2 hardening                                                              |
| 2   | "Unified proxy that routes AI requests across OpenAI, Anthropic, Google Gemini, Mistral through a single API key and endpoint" | M1-01 (Mistral + providers seeded), M1-05, M1-06, M1-07, M1-08                                                            | `tests/e2e/parity.test.ts`: one OmniRoute key calls `/v1/chat/completions` for a model on each of the 4 mock upstreams (stream + non-stream). Live proof: `bun run scripts/smoke-providers.ts` with real keys, output pasted in the M1-13 PR.                                                                                          | mock proof done; live keys pending                                                |
| 3   | "Multi-provider routing via a ModelProviderMapping table that selects the best provider per model"                             | M1-01 (priority, enabled, upstream id, prices), M1-08 (selection + fallback), M2-02 (breaker health), M2-05 (admin edits) | `apps/api-backend/src/routing/*.test.ts`: priority order, disabled mapping skipped, cheaper mapping wins a tie, 503 → fallback with `attempts=2`, open breaker skipped. "Best" is defined in the README as priority → health → price.                                                                                                  | priority/price/fallback and Redis breaker recovery proven with mocks; live health verification pending                                   |
| 4   | "Credit-based billing with per-token cost tracking, stored as integers to avoid floating-point bugs"                           | M1-02 (BIGINT micro-dollars + ledger), M1-03 (`costMicros`), M1-09 (reserve/settle), M2-07 (concurrency)                  | `packages/shared/src/pricing.test.ts` (integer math, rounding); `tests/billing/concurrency.test.ts` (100 parallel requests cannot overdraw; `credits == sum(ledger)`); `grep -rn "parseFloat\|toFixed" apps/api-backend/src/metering` prints nothing.                                                                                  | done (100-request concurrency and crash recovery pass five local runs; CI pending)                                      |
| 5   | "JWT authentication via secure httpOnly cookies (XSS-safe, no localStorage)"                                                   | M0-04 (exp, secure, sameSite, sign-out, /auth/me, route guard)                                                            | `apps/primary-backend/src/modules/auth/auth.test.ts` asserts `HttpOnly`, `Secure`, `SameSite=Lax`, JWT `exp`, expired → 401; `grep -rn "localStorage\|sessionStorage" apps/dashboard-frontend/src` prints nothing.                                                                                                                     | done (local auth tests; CI pending)                                               |
| 6   | "Soft-delete API key management preserving full usage/conversation history"                                                    | M0-05 (await + status fixes), M0-07 (hashed keys, `deletedAt`), M1-10, M1-12                                              | Parity e2e: create key → requests → delete → gateway returns 401 for that key → `GET /usage/conversations?apiKeyId=` still lists its rows and `creditsConsumed` is unchanged.                                                                                                                                                          | done (parity test; CI pending)                                                    |
| 7   | "Full conversation logging with input/output token counts and cost deduction"                                                  | M1-09 (cost deduction), M1-10 (Conversation row per request + opt-in encrypted transcript recording with TTL), M1-12 (UI) | Parity e2e: every request writes a `Conversation` row with input/output/cache tokens, `costMicros`, latency, status; with recording on for the key, the decrypted `RequestRecording` contains the prompt and response; with it off, no body is stored. Wording note: bodies are stored only when recording is on (privacy by default). | success/error metering and opt-in recording tested; full request coverage pending |
| 8   | "Stack: TypeScript, Bun, Elysia, Turborepo, Prisma ORM, Neon PostgreSQL"                                                       | already true for the code; M2-06 `docs/deploy.md` (Neon via `DATABASE_URL`)                                               | Repo files; a deployed instance on Neon is optional. If no Neon deployment exists, say "PostgreSQL (Neon-compatible)" or deploy one.                                                                                                                                                                                                   | PostgreSQL implemented; Neon deployment unverified                                |
| 9   | "Turborepo monorepo with separate apps for the API gateway backend and React dashboard, sharing a typed Prisma DB package"     | M1-05 (`apps/api-backend` becomes the gateway), M0-03 (`packages/shared`)                                                 | Repo layout; `apps/api-backend` and `apps/dashboard-frontend` both import from `db`; `bun run check-types` passes.                                                                                                                                                                                                                     | done (workspace types; CI pending)                                                |
| 10  | "Elysia's TypeBox schemas give runtime validation, TypeScript types and auto-generated OpenAPI docs"                           | M1-11                                                                                                                     | Test fetches the OpenAPI JSON from both apps and finds `/v1/chat/completions` and `/api-keys` with request schemas.                                                                                                                                                                                                                    | done (OpenAPI test; CI pending)                                                   |
| 11  | Landing page: "OpenAI-compatible API, drop-in replacement, just change the base URL" (`Landing.tsx:44,70`)                     | M1-06…M1-08, M1-13 (Landing copy checked), M3-10 (OpenAI SDK conformance)                                                 | OpenAI SDK fixture passes in `bun run conformance -- --client openai-sdk`; README shows a 3-line SDK example with only `baseURL` changed.                                                                                                                                                                                              | claim removed; M3 SDK conformance pending                                         |

Skills already tagged on the entry (TypeScript, REST APIs, Systems Design, PostgreSQL, Prisma ORM, Tailwind CSS) are all exercised by M1. After M2–M7 the build also supports tagging Redis, Docker, Go, Python, OpenTelemetry, ClickHouse, GitHub Actions and CI/CD, but tag each one only after its milestone ships.

Dates: the entry says Feb 2026 – Mar 2026, but this work happens after that. Change the range to "Feb 2026 – Present" while building, and set the end month when M1 (or M7) ships.

## Description to use once M1 ships

Use this only after every row above is `done`. Replace bracketed items with real values.

> Self-hosted LLM API gateway built from scratch in TypeScript. One OmniRoute API key and one OpenAI-compatible endpoint (/v1/chat/completions) route requests to OpenAI, Anthropic, Google Gemini and Mistral, with streaming and tool calls translated between the OpenAI and Anthropic formats.
>
> - Provider routing from a ModelProviderMapping table: per-model priority, health and price ordering, with automatic fallback on rate limits, 5xx errors and timeouts before the first byte.
> - Per-token billing in integer micro-dollars: an atomic Postgres reserve-and-settle flow and a credit ledger, tested so 100 concurrent requests cannot overdraw a balance.
> - Security: API keys generated with a CSPRNG and stored as SHA-256 hashes, provider keys encrypted with AES-256-GCM, JWTs with expiry in httpOnly Secure SameSite cookies, rate-limited sign-in.
> - Soft-deleted keys keep their full usage history. Every request is logged with input, output and cache token counts, cost and latency. Transcript recording is opt-in, encrypted and expires on a TTL.
> - Turborepo monorepo: separate gateway and admin services plus a React 19 dashboard, sharing a typed Prisma package. Elysia TypeBox schemas drive validation, end-to-end types (Eden) and OpenAPI docs.
>
> Stack: TypeScript, Bun, Elysia, Prisma, PostgreSQL [(Neon) only if deployed there], Redis, React, Tailwind, Docker, GitHub Actions.

## Description to use once everything ships (M0–M7)

Only keep a sentence if its feature is merged and demoed. Fill numbers only from `bench/results/` and the test outputs; delete any sentence whose number you do not have.

> Self-hosted gateway for coding agents. Claude Code, Codex and pi point their base URL at it and every agent run becomes budgeted, traced, guarded and replayable. Built from scratch in TypeScript (Bun, Elysia, Prisma), with a Go CLI/TUI and a Python SDK.
>
> - One API across OpenAI, Anthropic, Gemini, Mistral and OpenRouter: /v1/chat/completions, /v1/messages and /v1/responses, with routing, fallback and a circuit breaker. Anthropic traffic is passed through byte-for-byte so prompt caching and beta features keep working, checked by a published conformance suite of [N] fixtures that runs in CI.
> - Run Ledger: per-session and per-subagent budgets from Claude Code's session headers, live Redis counters, and a kill switch that stops a looping agent on its next request after the cap.
> - Model Ladder: rule-based downgrades on rate limits or budget, upgrades after repeated tool errors, manual pins from the CLI, a Bubble Tea TUI or the dashboard, and an MCP request_upgrade tool the agent can call. For Claude Code the ladder is advisory plus launch-time model mapping, because the gateway never edits Anthropic request bodies.
> - Agent Guard: secret and PII detection in requests and streamed responses ([recall]% recall, [FP]% false positives on a seeded fixture set), a YAML tool policy enforced through Claude Code's PreToolUse HTTP hook, and a hash-chained audit log.
> - Replay & Compare: rerun one recorded step on another model and compare output, cost, latency and tool-call validity side by side, plus batch model reports from the Python SDK.
> - Proof: integer micro-dollar billing with an atomic Postgres ledger, ClickHouse analytics, OpenTelemetry traces, a k6 benchmark ([p95] ms p95 overhead against a mock upstream), and signed container images with an SBOM.
>
> Stack: TypeScript, Bun, Elysia, Prisma, PostgreSQL, Redis, ClickHouse, OpenTelemetry, React, Go (Bubble Tea), Python, Docker, GitHub Actions.

Things not to claim, even after M7:

- That Claude Code can be routed to non-Claude models (unsupported by Anthropic; OmniRoute does not do it).
- Full-run replay (v1 is single-step only).
- Tool-call blocking for Codex or pi before execution (they are flagged and their next call is refused; only Claude Code is blocked before the tool runs).
- Real payments (Stripe is test mode).
- Users or traffic beyond Pratham's own unless that is true.
- Any benchmark or accuracy number that is a target rather than a measurement.

M1-12: owner-scoped usage list, summary and decrypted recording detail pass API tests, including history after key deletion. Dashboard spend and Usage pages use these APIs; browser walkthrough remains manual.

M1-13: `tests/e2e/parity.test.ts` proves one key across four mock upstreams (JSON/SSE), cookie flags, exact charges and reconciled ledger, priority/fallback, owner recording retrieval, deleted-key 401 with retained history, and both OpenAPI documents. Live smoke is manual and has not been run. Production, circuit-breaker, concurrency and SDK conformance claims remain pending their listed milestones.

M2-01–M2-04: focused tests prove key-cache invalidation/RPM, breaker opening and probe recovery, timeout fallback, safe request logs/body limits/admin headers/draining, stream acknowledgement/reclaim and conservative orphan settlement. M2-06 local Docker smoke checks pass with UID 1000 applications. M2-07 concurrency and orphan-recovery tests pass five consecutive runs. Hosted CI is checked before reporting the batch complete.
