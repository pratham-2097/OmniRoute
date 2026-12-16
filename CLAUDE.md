Agents: read AGENTS.md first.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What We're Building

**OMNIROUTE** — an OpenRouter clone. A unified LLM API gateway that lets users access multiple AI providers (OpenAI, Anthropic, Google, etc.) through a single API key. Users manage keys, top up credits, and view conversation history through a dashboard. The backend routes requests to the cheapest/best provider and bills credits per token.

## Runtime & Tooling Rules

**Always use Bun — never Node, npm, npx, pnpm, vite, or jest.**

- `bun <file>` not `node <file>`
- `bun install` not `npm install`
- `bunx <pkg>` not `npx <pkg>`
- `bun test` for tests
- Bun auto-loads `.env` — no need for `dotenv` in app code (only needed in `packages/db/prisma.config.ts` for the Prisma CLI)

## Monorepo Structure

Turborepo workspace with Bun. Root `package.json` has `"workspaces": ["apps/*", "packages/*"]`.

```
apps/
  primary-backend/     ← Elysia HTTP server (port 3000), the main API gateway
  dashboard-frontend/  ← Bun + React 19 SPA (no Vite — uses Bun's native HTML bundler)
  api-backend/         ← Placeholder, not yet built
packages/
  db/                  ← Prisma client + schema, shared across apps
  ui/                  ← Shared React component stubs (minimal, mostly unused)
  typescript-config/   ← Shared tsconfig bases
  eslint-config/       ← Shared ESLint configs
```

## Dev Commands

```bash
# Run everything via Turborepo
bun run dev

# Run individual apps
cd apps/primary-backend && bun run dev       # bun --watch src/index.ts
cd apps/dashboard-frontend && bun run dev    # bun --hot src/index.ts

# Database (run from packages/db/)
cd packages/db
bunx prisma migrate dev     # create + apply a migration
bunx prisma generate        # regenerate Prisma client after schema changes
bunx prisma studio          # GUI to inspect the DB
```

## Architecture

### `apps/primary-backend`

Elysia (Bun-native HTTP framework) server. Entry point is `src/index.ts` which mounts route modules using `.use()`.

Module structure under `src/modules/<domain>/`:
- `index.ts` — Elysia router with route definitions, body/response schema references
- `models.ts` — TypeBox schemas via Elysia's `t` (drives both runtime validation and TS types). Grouped in a `namespace`.
- `service.ts` — `abstract class` used as a namespace for static business logic methods (DB calls, hashing, token generation)

Planned modules (from comments in `src/index.ts`): `auth`, `api-key`, `model`, `payment`.

### `apps/dashboard-frontend`

Bun's native HTML bundler — `src/index.html` is the entry point imported directly into `src/index.ts` as `import index from "./index.html"`. No Vite, no webpack. Tailwind CSS v4 via `bun-plugin-tailwind`. shadcn/ui components (new-york style) in `src/components/ui/`. Path alias `@/*` → `src/*`.

### `packages/db`

Prisma v7 with PostgreSQL (Neon). Client output goes to `packages/db/generated/prisma`. Import the client from there in any app that needs DB access.

Key schema relationships:
- `User` owns `ApiKey[]`, `OnrampTransaction[]`, `Conversation[]` and has an inline `credits: Int` balance
- `ModelProviderMapping` is the routing table — links a `Model` to a `Provider` with per-token costs (`inputTokenCost`, `outputTokenCost` stored as `Int`, i.e. micro-dollars)
- `Conversation` logs every LLM call: links `User` + `ApiKey` + `ModelProviderMapping`, stores raw `input`/`output` and token counts for billing

`.env` in `packages/db/` is only for Prisma CLI commands. Apps that connect to the DB at runtime need their own `.env` with `DATABASE_URL`.

Please NEVER CO-AUTHOR claude in any github commits

## Build rules
See AGENTS.md (canonical rules for Codex and Claude Code) and docs/TASKS.md.
