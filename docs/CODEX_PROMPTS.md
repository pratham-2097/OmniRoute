# Prompts for OpenAI Codex

Codex reads `AGENTS.md` at the repo root automatically, so these prompts stay short and point at files. Paste them into the Codex CLI (`codex`), into `codex exec "<prompt>"` for non-interactive runs, or into a Codex cloud task. Replace `<…>` placeholders.

Setup once (Pratham, by hand):
1. Copy `AGENTS.md` to the repo root and the four files in `docs/` into `docs/`.
2. Commit them on `main` as `docs: add Codex build pack`.
3. Fill `packages/db/prisma/pricing.json` from official pricing pages before M1-01 is merged (Codex will create the file with zeros).
4. Have Docker running; Codex tasks need Postgres and Redis from `deploy/docker-compose.dev.yml` (after M0-03).

---

## 1. Kickoff prompt (first session only)

```text
You are working on the OmniRoute repo. Read AGENTS.md, then docs/SPEC.md sections 1, 2, 5 and 19, then docs/TASKS.md.

Do not write code yet. Reply with:
1. A 10-line summary of the architecture in your own words (data plane, control plane, worker, CLI).
2. The protocol rules from AGENTS.md section 5 that will affect M1 and M3, in one line each.
3. The repo's current state as you see it: list the files in apps/primary-backend/src/modules, the Prisma models in packages/db/prisma/schema.prisma, and anything that contradicts docs/SPEC.md.
4. The first task you would pick from docs/TASKS.md and why its dependencies are met.
5. Every item marked [verify] in M0 and M1 tasks, and how you plan to verify each one (docs page, installed package types, or fixture).

Then wait for my "go".
```

## 2. "Do task X" template

```text
Do task <TASK-ID> from docs/TASKS.md.

Rules:
- Follow AGENTS.md (conventions, protocol rules, security rules, definition of done).
- Read the SPEC sections the task references before editing.
- Stay inside the task's file list. If you must touch another file, explain why in the PR description.
- Resolve every [verify] item in the task by checking official docs, installed package type definitions, or recorded fixtures. If one cannot be confirmed, stop and add "VERIFY-FAILED: ..." under the task instead of guessing.
- Do not invent prices, model IDs, benchmark numbers, or library APIs.
- Work on branch task/<TASK-ID>-<slug>. Commit subjects: "<type>(<scope>): <TASK-ID> <summary>". No AI co-author trailers.

When finished:
1. Run every acceptance command in the task and `bun run ci`. Show the commands and their output.
2. Tick the task in docs/TASKS.md with the short SHA.
3. Write the PR description: summary, files changed, acceptance results, verify notes, follow-ups.
```

Optional add-ons to append when useful:
- `Start by writing the failing tests from the acceptance criteria, then implement.`
- `This task changes the Prisma schema: create the migration with bun run db:migrate --name <name>, commit it, and run bun run db:drift.`
- `This is a UI task: include before/after screenshots (or describe exactly what to click if you cannot capture them).`

## 3. Review prompt (run on a finished branch or PR)

```text
Review the changes on this branch against main as a strict senior reviewer. Do not edit code; report findings.

Check, in this order:
1. Task scope: does the diff match the task in docs/TASKS.md (<TASK-ID>)? Anything missing from its acceptance criteria? Anything out of scope?
2. Protocol rules (AGENTS.md section 5): any change that could alter Anthropic request bodies, drop or rewrite anthropic-beta / anthropic-version / cache_control, change provider errors, modify streamed bytes, or retry after the first byte? Any Claude Code traffic routed to a non-Claude model? Any model substitution on Anthropic traffic?
3. Money: any floating-point arithmetic on money; BigInt handling; reserve/settle atomicity and idempotency; ledger sum invariant.
4. Security: secrets in code, logs, fixtures or responses; plaintext keys; missing auth or ownership checks (another user's run/key/conversation); recording without opt-in or TTL; JWT/cookie flags.
5. Correctness: error paths, timeouts, client abort, Redis down (budgets fail closed, logging fails open), race conditions.
6. Tests: do they actually assert the acceptance criteria? Are there tests that would pass even if the feature were broken?
7. Conventions: module pattern (index/models/service), TypeBox schemas with per-status responses, env via loadEnv, no hardcoded localhost, exact dependency versions, no "latest".
8. Unverified APIs: any library call or client config key that is not confirmed by docs or types.

Output: a list of findings, each with severity (blocker / should-fix / nit), file:line, the problem, and the fix. End with "APPROVE" or "REQUEST CHANGES".
```

## 4. One prompt per milestone

Use these to start a milestone; then run the "Do task X" template for each task in order.

### M0: Harden the base
```text
Start milestone M0 in docs/TASKS.md (M0-01 to M0-09). Goal: a reproducible, tested, CI-checked base with the audit's bugs fixed: credits default drift, missing await in PUT /api-keys, the credisConsumed typo, Math.random API keys (switch to CSPRNG + SHA-256 hash + prefix, shown once), JWT without exp, cookie without secure/sameSite, the free /payments/onramp, no sign-in rate limit, and elysia pinned to an exact version. Do the tasks one per branch in order. After each task, report which audit bug it closed.
```

### M1: LinkedIn parity
```text
Start milestone M1 (M1-01 to M1-13). Goal: every row in docs/LINKEDIN_PARITY.md becomes true and tested: unified proxy across OpenAI, Anthropic, Gemini and Mistral through one OmniRoute key and /v1/chat/completions; ModelProviderMapping-based provider selection with fallback; per-token integer micro-dollar billing with atomic reserve/settle; JWT httpOnly cookie auth; soft-delete keys that keep history; conversation logging with tokens and cost; separate gateway and dashboard apps sharing the Prisma package; OpenAPI docs from TypeBox. Pass-through first, translation second. Never invent prices: seeds read packages/db/prisma/pricing.json. Finish with M1-13's parity e2e test green in CI.
```

### M2: Production hardening
```text
Start milestone M2 (M2-01 to M2-07). Goal: production behaviour: Redis key cache and per-key rate limits, retries with backoff, timeouts, a Redis-backed circuit breaker, request IDs and JSON logs, graceful shutdown, the Redis Stream event pipeline with the worker, admin catalog CRUD, Dockerfiles with one-command compose, and a concurrency test proving credits cannot be overdrawn. Budgets fail closed, logging fails open.
```

### M3: Full API and conformance
```text
Start milestone M3 (M3-01 to M3-11; M3-12 is stretch, skip it). Goal: Claude Code, Codex and pi work through OmniRoute and a published conformance suite proves it in CI. /v1/messages is byte-for-byte passthrough to Anthropic (hash-checked), with anthropic-beta/version verbatim, cache_control intact, errors unchanged and SSE bytes unchanged. /v1/responses is passthrough for Codex (wire_api = "responses"). Re-read AGENTS.md section 5 before every task in this milestone. Every [verify] about client headers or config keys must be confirmed from docs or a recorded, scrubbed fixture.
```

### M4: Run Ledger + Model Ladder
```text
Start milestone M4 (M4-01 to M4-11). Goal: every request belongs to a run tree (session -> prompt -> agent -> request); Redis counters enforce run/agent/prompt caps; the kill switch returns 429 with retry-after > 60 in the client's error format; the Model Ladder applies switches only to OpenAI-format traffic from non-Claude clients and is advisory for Claude Code (no Anthropic body edits, ever); Go CLI with launchers, a Bubble Tea TUI, an MCP request_upgrade tool, and a terminal control agent that always asks before acting. Finish with the demo script from M4-11.
```

### M5: Agent Guard
```text
Start milestone M5 (M5-01 to M5-08). Goal: secret/PII detection with measured recall >= 0.95 and false-positive rate < 0.02 on the fixture sets (these are targets the tests enforce); request inspection that alerts or blocks without editing bodies; sliding-window stream inspection; redaction of stored copies only; YAML tool policy served through Claude Code's HTTP PreToolUse hook; flag-and-refuse for Codex and pi; a hash-chained audit log with a verify endpoint. Fixtures contain only generated fake secrets.
```

### M6: Replay & Compare
```text
Start milestone M6 (M6-01 to M6-05). Goal: single-step replay of a recorded step on another model with the same context, automatic checks (JSON valid, tool exists, args match schema), optional judge, a side-by-side compare view with the single-step banner, and batch model reports. Replays are new requests originated by OmniRoute, billed normally, called from the admin API through /internal/replay with INTERNAL_API_TOKEN.
```

### M7: Proof
```text
Start milestone M7 (M7-01 to M7-08). Goal: ClickHouse analytics through the worker, OpenTelemetry traces with GenAI attributes, a k6 benchmark with published measured numbers (the < 20 ms p95 overhead is a target, report what you measure), the Python SDK and model report script, signed images + SBOM + CLI binaries on release, Stripe test-mode top-up (cut first if short on time), and a README where every number links to a result file or test. The eval harness in M7-05 stays optional unless I confirm it.
```

### M8 (optional): Cache Keeper + Loop Breaker
```text
Only if I ask: start milestone M8 (M8-01 to M8-05). Cache Keeper adds cache telemetry and a switch-cost check to the Ladder; Loop Breaker detects repeated tool calls/errors and escalates alert -> hook steer (Claude Code only) -> ladder upgrade -> kill. Both observe only; neither edits Anthropic bodies.
```

## 5. Useful one-liners

- Status: `Read docs/TASKS.md and list, per milestone, done / remaining / blocked tasks, then name the next task whose dependencies are met.`
- Fix CI: `CI failed on this branch. Read the failing job log, reproduce locally with the same command, fix the cause (not the test), and explain the root cause in two lines.`
- Verify item: `Resolve the [verify] item "<text>" in <TASK-ID>: find the official doc or installed type definition, quote the relevant line (under 15 words) with its source, and update the task notes. Do not change code.`
- Parity check: `Run the tests listed in docs/LINKEDIN_PARITY.md one by one and report which claims are proven, which fail, and which have no test yet.`
