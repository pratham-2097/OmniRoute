# AGENTS.md

Instructions for coding agents (OpenAI Codex first) working in this repo. Read this file at batch start; do not re-read unchanged files during the batch. It is a map; details live in `docs/SPEC.md` and `docs/TASKS.md`.

## 1. What this project is

OmniRoute (working name, rename undecided) is a self-hosted LLM gateway for coding agents.
- One API key and one endpoint in front of OpenAI, Anthropic, Google Gemini, Mistral, OpenRouter and OpenAI-compatible servers.
- Integer micro-dollar credit metering, encrypted provider keys, request logging.
- On top: Run Ledger (per-run budgets + kill switch), Model Ladder (rule-based and manual model switching), Agent Guard (secret/PII scanning + tool-call policy), Replay & Compare (single-step).
- First users: Pratham's own Claude Code, Codex and pi sessions.

Goal of milestone M1: every claim in `docs/LINKEDIN_PARITY.md` is true and has a passing test. Do not add features beyond the current task.

## 2. Repo map

```
apps/
  api-backend/          DATA PLANE (Elysia on Bun, port 4000): /v1/chat/completions, /v1/messages,
                        /v1/messages/count_tokens, /v1/responses, /v1/models, hooks, /internal/replay
  primary-backend/      CONTROL PLANE / admin API (Elysia, port 3000). Package name "app"; exports `type App`
                        for Eden. Modules in src/modules/<domain>/{index,models,service}.ts
  dashboard-frontend/   React 19 SPA, Bun HTML bundler (no Vite), Eden treaty, TanStack Query,
                        Tailwind 4, shadcn/ui (src/components/ui), alias @/* -> src/*  (port 3001)
  worker/               Redis Stream consumer, recording purge, orphan-reserve sweeper, ClickHouse sink
  mcp-server/           stdio MCP server with the request_upgrade tool (TypeScript)
  cli/                  Go CLI + Bubble Tea TUI, binary "omniroute"
packages/
  db/                   Prisma 7 schema, migrations, seeds, client (import { prisma } from "db")
  shared/               env loading, crypto (AES-256-GCM), API key hashing, pricing math, error shapes, logger
  testkit/              mock upstream server, fixtures, DB reset helpers for tests
  python-sdk/           Python admin client, replay batches, model report
  ui/, eslint-config/, typescript-config/   create-turbo leftovers; do not edit unless a task says so
conformance/            protocol conformance fixtures + runner
bench/                  k6 scripts and published results
deploy/                 Dockerfiles, dev compose, ClickHouse DDL
docs/                   SPEC.md (how), TASKS.md (what, in order), CODEX_PROMPTS.md, LINKEDIN_PARITY.md, clients/
```

Some of these folders do not exist yet; the task that creates them says so.

## 3. Commands

Toolchain: Bun 1.3.9 only. Never use node, npm, npx, pnpm, yarn, vite or jest. Use `bun`, `bunx`, `bun test`.

```bash
bun install --frozen-lockfile                          # install (commit bun.lock when deps change)
docker compose -f deploy/docker-compose.dev.yml up -d  # Postgres + Redis for dev and tests
bun run db:generate                                    # prisma generate
bun run db:migrate                                     # prisma migrate dev (creates + applies migrations)
bun run db:seed                                        # seed catalog (prices from packages/db/prisma/pricing.json)
bun run db:drift                                       # fails if migrations and schema.prisma differ
bun run dev                                            # all apps via Turborepo
bun run --cwd apps/api-backend dev                     # one app
bun run test                                           # all tests (turbo run test)
bun test path/to/file.test.ts                          # one test file
bun run check-types                                    # tsc --noEmit everywhere
bun run lint                                           # prettier --check (and go vet for apps/cli)
bun run format                                         # prettier --write
bun run ci                                             # check-types + lint + test (what CI runs)
bun run conformance                                    # protocol conformance suite (from M3)
cd apps/cli && go vet ./... && go test ./...           # Go CLI/TUI (from M4)
cd packages/python-sdk && python -m pytest             # Python SDK (from M7)
docker compose up -d --build                           # full stack (from M2-06)
```

Speed mode: do not run full suites locally, including language-exclusion variants. Report unavailable runtimes only when a task needs them.
Tests that need a database use `DATABASE_URL_TEST` and refuse to run against `DATABASE_URL`.

## 4. Coding conventions (follow the existing code)

Backend (Elysia):
- One folder per domain: `src/modules/<domain>/index.ts` (routes), `models.ts` (TypeBox schemas), `service.ts` (logic).
- Routes: `export const app = new Elysia({ prefix: "<domain>" })`, registered in `src/app.ts` with `.use(app)`.
- Every route declares `body` and per-status `response` schemas; return typed errors with `status(code, {...})`.
- Schemas: `export namespace <Domain>Model { export const x = t.Object({...}); export type x = typeof x.static }`. Use Elysia `t` (TypeBox). No Zod in apps, except where an external SDK requires it (MCP server).
- Services: `export abstract class <Domain>Service { static async method() {} }`; DB access only through `prisma` from `"db"`; no raw SQL except where SPEC asks for it (advisory locks, `TRUNCATE` in tests).
- IDs: existing tables use `Int` and return `id.toString()`; new tables use UUID strings.
- Money: `bigint` micro-dollars everywhere; JSON carries money as strings; prices are micro-dollars per million tokens. Never use floating point for money. Use `costMicros()` from `shared`.
- Status codes: 400 validation, 401 auth, 402 credits, 403 forbidden/guard, 404 not found, 409 conflict, 429 rate/budget, 5xx upstream/gateway. Never 411.
- Auth in the admin API: the shared plugin in `apps/primary-backend/src/middleware.ts`. Do not copy JWT resolvers into modules.
- Gateway logic outside HTTP lives in `apps/api-backend/src/<area>/` (providers, translate, stream, routing, metering, ledger, ladder, guard, replay, protocol) with tests next to the code (`*.test.ts`).
- Config comes from `loadEnv()` in `packages/shared/src/env.ts`. No hardcoded hosts, ports or `localhost` in app code.
- Logging through `shared/log.ts` (JSON). Never log request bodies, API keys, provider keys or secrets.

Frontend:
- Pages in `src/pages/*.tsx`; data via `useElysiaClient()` from `src/providers/Eden.tsx` plus React Query (`useQuery`/`useMutation`, invalidate on success).
- UI from shadcn components in `src/components/ui`; Tailwind 4 utility classes; keep the existing visual style.
- Never store tokens in `localStorage`/`sessionStorage`. Auth is the httpOnly cookie only.

General:
- TypeScript `strict`; no `any` unless commented why; no `// @ts-ignore`.
- Prettier formatting; small functions; no dead code or commented-out code.
- Pin exact dependency versions for apps; never `"latest"`. Add a dependency only when the task needs it, and name it in the PR.
- Go: standard layout `cmd/` + `internal/`, `go vet` clean, table-driven tests.
- Python: `src/` layout, type hints, pytest.

## 5. Protocol rules (non-negotiable)

These come from Anthropic's Claude Code gateway docs. Breaking them breaks real users silently.

1. Never rewrite, redact, reorder or re-serialize the request body of Anthropic traffic (`/v1/messages` to an Anthropic upstream, and anything from Claude Code). Forward the exact bytes received. Parse a copy only to read fields.
2. Forward `anthropic-beta` and `anthropic-version` verbatim. Keep `cache_control` (guaranteed by rule 1).
3. Only the auth header may be swapped for the upstream credential. Strip hop-by-hop headers; send `accept-encoding: identity` upstream.
4. Pass provider errors through unchanged: status, body, `retry-after`, `request-id`, `anthropic-ratelimit-*`.
5. Stream upstream SSE bytes to the client unchanged; inspect a `tee()` copy. Fallback/retry only before the first byte reaches the client.
6. Claude Code is routed only to Claude models on Anthropic upstreams. Never to another vendor.
7. Hint headers (`x-claude-code-request-class`, `-agent-type`, `-compaction`, `-context-compacted`, `-prev-tool-durations`, `-prompt-id`) only exist when `CLAUDE_CODE_GATEWAY_HINT_HEADERS=1`. Code must work without them. `x-claude-code-session-id` is always sent; `x-claude-code-agent-id` / `-parent-agent-id` for subagents.
8. To stop Claude Code: HTTP 429 with `retry-after` greater than 60 seconds.
9. To block a Claude Code tool call: the HTTP `PreToolUse` hook returns `permissionDecision: "deny"` with a reason. Never edit a response stream.
10. The Model Ladder never changes the model of an Anthropic request. For Claude Code it is advisory in the gateway plus launch-time model mapping in `omniroute claude`.
11. OpenAI-format bodies from non-Claude clients may be rebuilt (translation, Ladder model substitution, `stream_options.include_usage`).
12. Codex connects with `wire_api = "responses"` to `/v1/responses`. Whether Codex still accepts `wire_api = "chat"` is unverified; do not depend on it.
13. No subscription pooling: OmniRoute does not proxy Claude Pro/Max or ChatGPT plan OAuth traffic.

Conformance tests in `conformance/` encode these rules. A change that makes them fail is wrong, not the test.

## 6. Security rules

- Secrets only via environment variables. Never commit `.env`, keys, tokens or real customer data. `.env.example` lists names with empty values.
- Provider keys are stored only as AES-256-GCM ciphertext (`ProviderCredential`), key from `OMNIROUTE_MASTER_KEY`. Decrypted values stay in memory and are never logged or returned.
- OmniRoute API keys: CSPRNG, stored as SHA-256 hash + display prefix, shown once.
- JWT with `exp`; cookie `httpOnly`, `secure`, `sameSite=lax`.
- Recording of request/response bodies is opt-in per key, encrypted, redacted, and deleted at its TTL. Default off.
- Agent Guard redacts stored copies only. In-flight redaction only on `/v1/chat/completions` for SDK clients with the key flag on.
- Budgets fail closed (Redis down → 503). Logging and analytics fail open.
- Test fixtures contain only fake secrets. The conformance recorder scrubs auth headers and detected secrets and refuses to run in production.
- Stripe test mode only; refuse `sk_live_` keys.
- Do not disable TLS verification, weaken auth, or add network calls to services not named in the task.
- Prices and model IDs come from official provider docs, filled in by Pratham. Never invent prices, benchmark numbers or library APIs.

## 7. Unverified items

SPEC and TASKS mark some facts **[verify]** (library APIs, client config keys, header names). Before implementing one:
1. Check the official docs or the installed package's types, or a recorded fixture.
2. If confirmed, implement and note the source in the task notes and batch report.
3. If not confirmed, stop, add `VERIFY-FAILED: <what you found>` under the task in `docs/TASKS.md`, and report it. Do not guess.

## 8. Definition of done (every task)

- [ ] Only the task's scope was changed; files outside its list are touched only when required, and the batch report says why.
- [ ] Use the single fastest focused acceptance check per task; type-check only when types changed. Full CI, full suites, lint and builds are owner-watched in Actions.
- [ ] Focused tests for changed files pass; type-check only if types changed. The owner watches full CI in Actions.
- [ ] New logic has tests next to it; bug fixes have a test that failed before the fix.
- [ ] Schema changes have a committed migration and `bun run db:drift` passes.
- [ ] No secrets, no `console.log` debugging, no `TODO` without a task ID.
- [ ] Protocol rules (section 5) and conformance tests still pass.
- [ ] Docs updated when behaviour, env vars or commands changed (`docs/SPEC.md` env table, README, `.env.example`).
- [ ] `docs/TASKS.md` checkbox ticked in the task commit; short SHA listed in the batch report.
- [ ] If the task touches a LinkedIn claim, `docs/LINKEDIN_PARITY.md` updated.

## 9. Picking and finishing tasks

1. Work directly on `main`. Do not create task branches or pull requests.
2. Open `docs/TASKS.md`. Take the first unchecked task whose dependencies are checked. Skip optional/stretch tasks unless asked.
3. Read the task, its referenced SPEC sections, and the files needed for it. Do not re-read unchanged files already understood in this batch.
4. Implement the least code that meets the task. Reuse existing dependencies; compare options only when a new dependency is necessary. Do not re-read unchanged files. Keep command output to the last 20 lines. One commit per task. Commit subject: `<type>(<scope>): <ID> <summary>`; types: feat, fix, refactor, test, docs, chore, ci.
5. Use the single fastest focused check for the task: `bun test <changed-path>`; type-check only when types changed. Do not run local `bun run ci`, the full suite, lint, or builds. Commit immediately after the focused check passes.
6. Tick the checkbox in `docs/TASKS.md` in the task commit. Record the short SHA in the batch report. Add discovered follow-ups as notes under the task, not speculative code.
7. Push `main` every two completed tasks and at the end of the batch. Do not wait for GitHub Actions.

If blocked: leave the task unchecked, add `BLOCKED: <reason>` under it, and report. Never mark a task done with failing acceptance checks.

Commit rules (repo owner's rule, also in CLAUDE.md): never add assistant `Co-authored-by:` trailers or watermark text such as "Generated with", "Created by Codex/Claude", robot emoji, or AI tool attribution to commits or code comments. Commit as the configured git user only. Keep messages plain: `<type>(<scope>): <ID> <summary>`.

## Acceptance exceptions

The owner authorizes task acceptance criteria to override conflicting speed-mode rules. Run the required check, record the exception in the commit body, and continue without asking.

## Batch mode

When Pratham gives a task range:
- Work in order directly on `main`, one commit per task, without waiting for "next" between tasks. No task branches or pull requests.
- Run only the fastest focused tests for changed files; type-check only when types changed. Skip local full CI, full test suites, lint and builds. Commit each task immediately after its focused check passes.
- Push `main` every two tasks and at batch end. Note that GitHub Actions was triggered; do not wait for it.
- The owner watches Actions. If Pratham reports a failure, fix it first with a new commit and push before starting new work. Do not wait for Actions.
- Stop early for BLOCKED, VERIFY-FAILED, a decision only Pratham can make, a missing secret, authentication errors, or merge conflicts. Do not change credentials or git config.
- End with one short batch report: tasks done with SHAs, what to test manually, and anything Pratham must do himself. No per-task reports.
- Include a "Conductor note" only when a step truly needs it. Do not set Conductor up automatically.
