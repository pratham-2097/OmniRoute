# Building OmniRoute with Conductor

Conductor (conductor.build, macOS) runs several Codex or Claude Code agents at once, each in its own git worktree. This file explains how to use it for the tasks in `docs/TASKS.md`.

## One-time setup (on your Mac)
1. Install Conductor and add the OmniRoute repo.
2. Copy this build pack into the repo root and commit it:
   - `AGENTS.md`
   - `docs/`
   - `.conductor/settings.toml`
   - `scripts/conductor-*.sh`
3. Add `CLAUDE.md` containing one line, `See AGENTS.md`, so Claude Code reads the same rules.
4. Create `.env` in the main checkout (Conductor copies it into every workspace).
   - Use the env table in `docs/SPEC.md`.
   - `DATABASE_URL` must point at the dev compose Postgres, e.g. `postgresql://postgres:postgres@localhost:5432/omniroute`.
5. Install Docker Desktop, Bun 1.3.9 and Go. Python is optional and only needed for the Python SDK.
6. Check `deploy/docker-compose.dev.yml` after M0. `scripts/conductor-setup.sh` assumes a service named `postgres` with user `postgres`; edit it if yours differs.
7. In Conductor settings:
   - Default model: Codex. It builds each task.
   - Review model: Claude. It reviews each diff.
   - Turn plan mode on.

## What each workspace gets automatically
- **Database:** its own Postgres DB (`omniroute_<workspace>`) plus a `_test` DB, migrated and seeded.
- **Redis:** its own logical DB (1–15).
- **Ports:** the gateway runs on `$CONDUCTOR_PORT`, the admin API on +1 and the dashboard on +2. Press Run to start them.
- **Cleanup:** archiving the workspace drops its databases.

## The loop for every task
1. Create a workspace from `main`, named after the task ID (e.g. `M1-05`).
2. Paste the "do task X" prompt from `docs/CODEX_PROMPTS.md`.
3. When Codex finishes, have Claude review the diff with the review prompt.
4. Run `bun run ci` (and `bun run conformance` from M3 on). Merge only when both pass.
5. Merge the PR, archive the workspace, and pull `main` before starting the next batch.

## What can run in parallel
Run at most 3–4 workspaces at once. Two rules:
- **Schema changes run alone.** A task that edits `packages/db/prisma/schema.prisma` or adds a migration runs by itself, and the others wait for its merge.
- **One task per folder at a time.** Two tasks that touch the same app folder never run together.

| Phase | Run in series | Safe in parallel lanes |
|---|---|---|
| M0 | Everything (small fixes touching auth, keys, schema) | – |
| M1 | Schema and provider adapters first | Dashboard pages (`apps/dashboard-frontend`) beside gateway work (`apps/api-backend`) once the schema is merged |
| M2 | Docker/CI tasks | Hardening in admin (`apps/primary-backend`) beside gateway |
| M3 | Endpoint translation core | Conformance fixtures (`packages/testkit`) · pi/Codex quickstart docs |
| M4 | Run Ledger schema + hot path | Go CLI/TUI (`apps/cli`) · MCP server (`apps/mcp-server`) · dashboard run tree |
| M5 | Guard core in the gateway | Hook endpoint + YAML policy · `guard test` corpus · audit log UI |
| M6 | Recording + replay worker | Diff UI · model report |
| M7 | – | ClickHouse worker · OTel · k6 benchmark · Python SDK (`packages/python-sdk`) · README/demo |

## Saving money
- Use Codex for building and Claude only for review. Review diffs are short, so reviews cost little.
- Once M1 and M3 work, point Conductor's Codex and Claude Code sessions at your local OmniRoute. Your own build traffic becomes the test data for the Run Ledger, Loop Breaker and Replay. [verify: how Conductor passes env such as `ANTHROPIC_BASE_URL` to its agents]
- Long jobs (the conformance suite, the k6 benchmark) can run in Conductor Cloud. You can watch them from the iOS app.
