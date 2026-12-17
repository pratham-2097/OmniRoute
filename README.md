# OMNIROUTE

> A unified LLM API gateway — an OpenRouter clone built from scratch as a learning journey into modern TypeScript, Bun, Elysia, Turborepo, and Prisma.

---

## What Is This?

OMNIROUTE is a platform that lets developers access multiple AI model providers (OpenAI, Anthropic, Google, Mistral, etc.) through **a single API key**. Instead of integrating with each provider separately, you point your app at OMNIROUTE, and it:

- Routes your request to the right provider based on the model you ask for
- Bills you in credits per token consumed
- Lets you manage API keys and view your usage history through a dashboard
- Tracks every conversation and its cost

Think of it like a proxy that sits between your app and all the AI clouds.

```
Your App
   │
   │  one API key, one endpoint
   ▼
OMNIROUTE Gateway  ──────► OpenAI
                   ──────► Anthropic
                   ──────► Google Gemini
                   ──────► Mistral / others
```

---

## The Stack — And Why We Chose It

### Bun — Runtime + Package Manager + Bundler

Traditionally, a Node.js project requires separate tools for everything:

- `node` to run TypeScript (after compiling)
- `npm` or `pnpm` to install packages
- `webpack` or `esbuild` to bundle frontend code
- `jest` or `vitest` to run tests
- `dotenv` to load environment variables

**Bun collapses all of this into one binary.**

```
Node.js world                    Bun world
─────────────────────────        ──────────────────────
node (runtime)                   bun (runtime)
tsc (compiler)                   bun (runs TS natively)
npm / pnpm (package manager)     bun install
webpack / vite (bundler)         bun build / bun serve
jest / vitest (test runner)      bun test
dotenv (env loading)             built-in, auto-loads .env
```

**In practice this means:**

- We run `bun src/index.ts` directly — no compilation step, no `ts-node`
- We import `./index.html` directly into a TypeScript file and Bun handles the whole React bundling pipeline
- `process.env.JWT_SECRET` just works — no `require('dotenv/config')` needed in app code
- Password hashing (`Bun.password.hash`) is a built-in API, no `bcrypt` package needed

Bun is significantly faster at installing packages and running code than Node — benchmarks show 3–10x faster cold starts and installs.

---

### Turborepo — Monorepo Orchestration

The project is a **monorepo**: one git repository containing multiple apps and shared packages.

```
omniroute/
├── apps/
│   ├── primary-backend/     ← the API gateway server
│   ├── dashboard-frontend/  ← the React dashboard
│   └── api-backend/         ← (coming soon)
└── packages/
    ├── db/                  ← Prisma schema + client, shared
    ├── ui/                  ← shared React components
    ├── typescript-config/   ← shared tsconfig bases
    └── eslint-config/       ← shared ESLint rules
```

**Why monorepo?** `primary-backend` and `dashboard-frontend` are separate apps, but they both need to talk to the same database with the same schema. Without a monorepo, you'd have to publish `packages/db` as an npm package and keep versions in sync. With Turborepo + Bun workspaces, `primary-backend` can simply declare `"db": "*"` as a dependency and import directly:

```ts
import { prisma } from "db"; // resolves to packages/db/index.ts
```

Turborepo also caches build outputs intelligently — if `packages/db` hasn't changed, it won't rebuild it. The `bun run dev` command at the root starts all apps simultaneously with a clean TUI.

---

### Elysia — The HTTP Framework

Elysia is a **Bun-native HTTP framework** — think Express or Fastify, but built specifically for Bun with TypeScript at its core.

The key insight that makes Elysia different: **schemas drive everything**.

In a traditional Express app:

```ts
// Express — types and validation are separate concerns
app.post("/sign-in", (req, res) => {
  const email = req.body.email; // type: any. could be anything.
  const password = req.body.password; // no guarantee this exists
  // you have to manually validate and type-assert
});
```

In Elysia:

```ts
// Elysia — one schema, does three things at once
.post('/sign-in', ({ body }) => {
  // body.email is typed as string — TypeScript knows this
  // body.password is typed as string — TypeScript knows this
  // AND if the request comes in without these, Elysia rejects it automatically
}, {
  body: t.Object({
    email: t.String(),
    password: t.String()
  })
})
```

The same TypeBox schema simultaneously:

1. **Validates the incoming request at runtime** — bad data never reaches your handler
2. **Provides TypeScript types** — `body.email` is `string`, not `any`
3. **Generates OpenAPI documentation** — free API docs

This is the "end-to-end type safety" idea: one source of truth for both the shape of data and its TypeScript type.

#### Plugin System

Elysia uses a `.use()` plugin pattern for adding functionality:

```ts
const app = new Elysia()
  .use(jwt({ secret: process.env.JWT_SECRET })) // adds jwt.sign / jwt.verify to context
  .use(authApp) // mounts the /auth/* routes
  .listen(3000);
```

Each plugin injects typed context into every route handler — after `.use(jwt(...))`, every handler automatically has access to `jwt.sign()` and `jwt.verify()` with full TypeScript types. No middleware boilerplate, no manual type assertions.

---

### Prisma — Database ORM

Prisma lets you define your database schema in a human-readable format and generates a fully typed TypeScript client from it.

```prisma
model User {
  id       Int    @id @default(autoincrement())
  email    String @unique
  password String
  credits  Int    @default(0)
}
```

After running `bunx prisma generate`, you get:

```ts
// fully typed — no raw SQL, no guessing column names
const user = await prisma.user.create({
  data: { email, password },
});
// user.id is number, user.email is string — TypeScript knows
```

Prisma also handles **migrations** — when you change the schema, `bunx prisma migrate dev` generates and applies a SQL migration file, keeping your DB and code in sync.

We use **Neon** as the PostgreSQL host — a serverless Postgres provider that works well for dev with zero setup.

---

## Architecture

### High-Level System

```
┌─────────────────────────────────────────────────────────┐
│                     OMNIROUTE                           │
│                                                         │
│  ┌──────────────────┐      ┌────────────────────────┐  │
│  │ dashboard-        │      │  primary-backend        │  │
│  │ frontend          │      │  (Elysia, port 3000)   │  │
│  │ (React 19 + Bun)  │─────►│                        │  │
│  │                   │      │  /auth/*                │  │
│  │ API key mgmt      │      │  /api-key/*  (soon)    │  │
│  │ Usage history     │      │  /model/*    (soon)    │  │
│  │ Credit top-up     │      │  /payment/*  (soon)    │  │
│  └──────────────────┘      └──────────┬─────────────┘  │
│                                        │                 │
│                             ┌──────────▼─────────────┐  │
│                             │    packages/db           │  │
│                             │    (Prisma + Neon PG)   │  │
│                             └────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### Database Schema & Relationships

```
┌──────────────┐         ┌───────────────────┐
│    User      │         │     ApiKey         │
│──────────────│ 1       │───────────────────│
│ id           │────────►│ id                │
│ email        │  many   │ userId (FK)       │
│ password     │         │ name              │
│ credits      │         │ apiKey (unique)   │
└──────┬───────┘         │ disabled          │
       │                 │ deleted           │
       │ 1               └─────────┬─────────┘
       │                           │
       ▼ many                      │ 1
┌──────────────────┐               │
│ OnrampTransaction│               │ many
│──────────────────│               ▼
│ id               │     ┌──────────────────────────┐
│ userId (FK)      │     │       Conversation        │
│ amount           │     │──────────────────────────│
│ status           │     │ id                       │
└──────────────────┘     │ userId (FK)              │
                         │ apiKeyId (FK)            │
┌──────────┐             │ modelProviderMappingId   │
│ Company  │             │ input                    │
│──────────│ 1           │ output                   │
│ id       │────────►    │ inputTokenCount          │
│ name     │  many       │ outputTokenCount         │
│ website  │             └────────────┬─────────────┘
└──────────┘                          │
     │                                │ FK
     ▼ many                           ▼
┌──────────┐       ┌──────────────────────────────┐
│  Model   │       │     ModelProviderMapping      │
│──────────│ 1     │──────────────────────────────│
│ id       │──────►│ id                           │
│ name     │ many  │ modelId (FK)                 │
│ slug     │       │ providerId (FK)              │
└──────────┘       │ inputTokenCost  (micro-USD)  │
                   │ outputTokenCost (micro-USD)  │
┌──────────┐       └──────────────────────────────┘
│ Provider │                    ▲
│──────────│ 1                  │ FK
│ id       │────────────────────┘
│ name     │ many
│ website  │
└──────────┘
```

**The routing table** is `ModelProviderMapping`. When a user sends a request for `gemini-1.5-pro`, the gateway looks up which providers can serve that model and at what cost, picks the best one, and routes the request there. Every call is logged as a `Conversation` which is used to deduct credits.

---

### Auth Flow

```
POST /auth/sign-up
{ email, password }
        │
        ▼
  [Elysia validates body shape]
        │
        ▼
  AuthService.signup()
        │
        ├── Bun.password.hash(password)  ← argon2id by default, built into Bun
        │
        └── prisma.user.create({ email, hashedPassword })
                │
                ▼
        returns { id: "42" }


POST /auth/sign-in
{ email, password }
        │
        ▼
  [Elysia validates body shape]
        │
        ▼
  AuthService.signin()
        │
        ├── prisma.user.findFirst({ where: { email } })
        │
        ├── Bun.password.verify(submitted, stored)
        │         │
        │    false ──► return { correctCredentials: false }
        │         │
        │    true  ──► return { correctCredentials: true, userId }
        │
        ▼
  [if correct] jwt.sign({ userId })
        │
        ▼
  Set httpOnly cookie "auth" (7 days)
        │
        ▼
  return { message: "Signed in Successfully" }
```

---

## Key Design Decisions & Thinking

### 1. Three-File Module Pattern

Every domain (auth, api-key, model, payment) lives in `src/modules/<domain>/` with three files:

```
src/modules/auth/
├── index.ts    ← routes only. wires body → service → response
├── models.ts   ← TypeBox schemas. single source of truth for types + validation
└── service.ts  ← business logic. DB calls, hashing, token generation
```

This separation means:

- **routes never touch the DB directly** — all DB logic is in service.ts
- **schemas are never inline in routes** — models.ts is importable and testable alone
- **service has no HTTP knowledge** — it takes plain values, returns plain values

The `service.ts` uses an `abstract class` with `static` methods purely as a namespace pattern — it can never be instantiated, you only call `AuthService.signup(...)`. This keeps the service as a pure collection of functions while giving it a clear namespace.

### 2. Cookies Over Response-Body Tokens

A common pattern in tutorials is to return the JWT in the response body:

```json
{ "token": "eyJhbG..." }
```

...and then store it in `localStorage` on the frontend.

We chose **httpOnly cookies** instead. Here's why:

| Response Body Token                                          | httpOnly Cookie                |
| ------------------------------------------------------------ | ------------------------------ |
| Stored in localStorage                                       | Never accessible to JavaScript |
| Vulnerable to XSS attacks                                    | XSS cannot steal it            |
| Frontend must manually attach `Authorization: Bearer` header | Browser attaches automatically |
| Has to be manually cleared on logout                         | Cleared by server              |

```ts
auth.set({
  value: token,
  httpOnly: true, // JS cannot read this cookie
  maxAge: 7 * 86400, // 7 days in seconds
});
```

### 3. Credits as an Int, not Decimal

Token costs are stored as `Int` (whole numbers representing micro-dollars) rather than `Float`. This avoids floating point precision bugs when doing math on costs:

```
0.1 + 0.2 = 0.30000000000000004  ← floating point bug
100 + 200 = 300                  ← exact integer math
```

If 1 token costs `$0.000001`, store `1` (1 micro-dollar). Deduct integers, display as dollars only when rendering in the UI.

### 4. Soft Deletes on ApiKey

API keys have both `disabled` and `deleted` flags rather than actual row deletion:

```prisma
disabled Boolean @default(false)
deleted  Boolean @default(false)
```

Why? Because `Conversation` records reference `apiKeyId`. If you hard-deleted a key, those conversation rows would have a dangling foreign key — you'd lose your usage history. Soft deletes preserve data integrity while hiding the key from the user's view.

---

## Module Structure (What's Built vs. Coming)

```
apps/primary-backend/src/
└── modules/
    ├── auth/          ✅ DONE
    │   ├── POST /auth/sign-up
    │   └── POST /auth/sign-in
    │
    ├── api-key/       🔜 NEXT
    │   ├── POST   /api-key        create a new key
    │   ├── GET    /api-key        list all keys for user
    │   ├── DELETE /api-key/:id    soft-delete a key
    │   └── PATCH  /api-key/:id    disable/enable a key
    │
    ├── model/         🔜 PLANNED
    │   └── GET    /model          list all models, providers, pricing
    │
    └── payment/       🔜 PLANNED
        └── POST   /payment        Stripe webhook → credit top-up
```

---

## Running the Project Locally

### Prerequisites

- [Bun](https://bun.sh) v1.3.9+
- A PostgreSQL database (we use [Neon](https://neon.tech) — free tier works)

### Setup

```bash
# Clone and install
git clone https://github.com/pratham-2097/OmniRoute.git
cd omniroute
bun install

# Set up environment variables
# Create apps/primary-backend/.env:
JWT_SECRET="your-secret-here"
DATABASE_URL="postgresql://..."

# Create packages/db/.env (for Prisma CLI only):
DATABASE_URL="postgresql://..."

# Run migrations
cd packages/db
bunx prisma migrate dev

# Run everything
cd ../..
bun run dev
```

### Individual Apps

```bash
# Backend only (port 3000)
cd apps/primary-backend
bun run dev

# Frontend only
cd apps/dashboard-frontend
bun run dev

# Prisma Studio (DB GUI)
cd packages/db
bunx prisma studio
```

---

## Environment Variables

| Variable       | Where                       | Purpose                         |
| -------------- | --------------------------- | ------------------------------- |
| `JWT_SECRET`   | `apps/primary-backend/.env` | Signs JWTs for auth cookies     |
| `DATABASE_URL` | `apps/primary-backend/.env` | Prisma runtime DB connection    |
| `DATABASE_URL` | `packages/db/.env`          | Prisma CLI (migrations, studio) |

> Neither `.env` file is committed to git.

## Local development configuration (M0-03)

Use Bun 1.3.9 and Docker Desktop. Copy `.env.example` to a gitignored
`.env`, fill the empty values, and export them before running root commands
(`set -a; source .env; set +a` in your shell).

- Set `POSTGRES_PASSWORD` to a local password. Use it in `DATABASE_URL`
  (`postgresql://postgres:<password>@localhost:5432/omniroute`) and
  `DATABASE_URL_TEST` (same server, database `omniroute_test`). URL-encode special
  characters in credentials.
- Set `REDIS_URL=redis://localhost:6379`, `JWT_SECRET` to at least 32 characters,
  `CORS_ORIGINS=http://localhost:3001`, and
  `BUN_PUBLIC_ADMIN_API_URL=http://localhost:3000`.
- Ports default to admin 3000 and dashboard 3001 when unset. The gateway remains
  a placeholder until M1-05.

Run `docker compose -f deploy/docker-compose.dev.yml up -d --wait`; both services
should be healthy. The first Postgres initialization creates both databases.
Then run `bun run --cwd packages/db prisma generate` and apply existing migrations
with `bun run --cwd packages/db prisma migrate deploy`. Run `bun run dev`.
App-local `.env.example` files list the variables needed when starting apps
individually. Never put secrets in `BUN_PUBLIC_*`: Bun embeds these values in
browser JavaScript. The dev server uses `bunfig.toml`; the production build uses
`Bun.build({ env: "BUN_PUBLIC_*" })`.

`testkit.resetDb()` truncates only the configured test database. It requires
`DATABASE_URL_TEST`, rejects production, and rejects the application's database
even when credentials or query parameters differ. Generate Prisma before running
`bun run ci`; no database connection is required for the current unit tests.

Admin sessions expire after `JWT_TTL_SECONDS` (default 604800). Cookies default to Secure; set `COOKIE_SECURE=false` only for local HTTP development. Signout clears the cookie; protected dashboard pages check `/auth/me`. Test commands require the separate `DATABASE_URL_TEST`; Turborepo passes this configuration explicitly.

For `bun run db:drift`, create a separate disposable PostgreSQL database and set `SHADOW_DATABASE_URL` to it. Prisma replays migrations there; never use the application or test database as the shadow.

API keys use the `sk-omni-` prefix and are shown only when created. Copy the new key then; lists show only a display prefix. Existing keys retain their value through the hash migration, but cannot be retrieved again. Deletion preserves the database row.

Members cannot mint credits. Promote an existing account with
`bun run --cwd packages/db make-admin <email>` using the intended development
`DATABASE_URL`. Admins see a grant form on Credits; grants update the balance and
write a transaction together. Signin is limited by IP and hashed email via Redis
(`SIGNIN_MAX_ATTEMPTS=10`, `SIGNIN_WINDOW_SECONDS=900` by default). A duplicate
signup returns 409; exceeding the signin limit returns 429 with `retry-after`.
Use a separate Redis logical database for tests (for example `/15` in `REDIS_URL`).

The CI workflow runs on pull requests and pushes to main with Bun 1.3.9, PostgreSQL, and Redis. It creates separate test/shadow databases, applies migrations, checks drift, and runs `bun run ci`; it needs no repository secrets.

Catalog prices in `packages/db/prisma/pricing.json` are micro-dollars per million
tokens, encoded as integer strings. They ship as zero placeholders matching
`pricing.example.json`; fill them from official provider pricing before live use.
Run `bun run db:seed` after editing. Zero is not a claim that upstream service is
free. Retired GPT-3.5 Turbo, GPT-4o May 2024, and Claude 3.7 mappings are disabled;
Gemini 2.5 Pro is disabled because Google documents automatic rerouting to another
model. Existing catalog entries are retained for history. Public model-provider
responses now expose `inputPriceMicrosPerMTok` and `outputPriceMicrosPerMTok` as
strings.

Billing amounts are now BigInt micro-dollars (one dollar = 1,000,000 micros).
JSON balances, consumed totals, grants and ledger amounts are decimal strings.
`GET /credits/ledger` is owner-scoped with cursor pagination. Migration M1-02
resets legacy balances and consumed totals, whose units were undefined, to zero
and inserts a zero GRANT for each existing user. New accounts receive
`SIGNUP_GRANT_MICROS` (default zero) through the ledger. Admin grants also write
the ledger atomically; the old grant transaction rows remain historical only.

Provider credentials require `OMNIROUTE_MASTER_KEY`, the base64 encoding of 32
random bytes; admin startup validates it. Admin-only `/admin/provider-credentials`
GET/POST/DELETE endpoints show metadata and last-four characters, never the key.
POST accepts `{providerId, label, secret, priority?}`. Provider API keys are stored
only as AES-256-GCM ciphertext.

After seeding, set provider key environment variables and run
`bun run providers:import-env`; repeated imports update one `env-import` credential
per provider. These variables are read only by the import script. For rotation,
set the new `OMNIROUTE_MASTER_KEY`, increment `OMNIROUTE_MASTER_KEY_VERSION`, set
`OMNIROUTE_MASTER_KEY_PREVIOUS` to the old key, then run `bun run keys:rotate`.
The previous key is interpreted as version current minus one. Keep the old key
until rotation succeeds; the script updates credentials in one transaction.

The gateway skeleton runs with `bun run --cwd apps/api-backend dev` on
`GATEWAY_PORT` (default 4000). `/healthz` is public; `/readyz` checks PostgreSQL.
`/v1/models` requires an enabled, undeleted OmniRoute key via Bearer authorization
or `x-api-key`, and lists models with an enabled provider mapping. Model `created`
is zero because the catalog does not store release timestamps. The server idle
timeout is 255 seconds. Chat proxying and request metering are not implemented yet.

`POST /v1/chat/completions` now forwards OpenAI-format JSON and SSE requests to
enabled OpenAI-compatible mappings. Native provider errors are passed through;
usage-only SSE frames injected by the gateway are hidden unless requested by the
client. Missing usage is marked estimated. Billing/reserve/settle is still pending
M1-09. Tests use in-process mock upstreams and fake encrypted provider credentials;
no live provider keys or external calls are needed.

OpenAI chat can now target Anthropic mappings. Translation supports text, system
prompts, function tool calls/results, stop sequences and tool choice; unsupported
content/parameters return 400 before upstream contact. Native Anthropic Messages
and Claude Code are still deferred to M3 and never take this translation path.
Anthropic-originated SSE errors become one OpenAI error event and close the stream.

Routing resolves catalog slugs, then aliases, then upstream IDs. Enabled mappings
are ordered by priority and then input-plus-output price; credentials are tried in
priority order. 429/5xx/connection/first-byte failures try the next credential or
provider before any client bytes. After a response starts, interruption is exposed
to the client (transport error or EOF without DONE); another provider is never
silently substituted. Catalog metadata is cached for 30 seconds.

### Try chat without real keys

With the test database configured, run:
`bun test apps/api-backend/src/routing/router.test.ts`.
These tests start local mock upstreams and use only fake encrypted credentials.
They cover ordering, credential failover, timeout fallback, and interrupted SSE.

### One real call with a GUI client

After adding a real key, use Postman (or another HTTP GUI client):

1. POST `/auth/sign-in` on the admin URL with your email/password; let the client
   retain the response cookie. The account must be an admin.
2. GET `/models/providers` on the admin URL to find the provider's numeric ID.
3. POST `/admin/provider-credentials/` with JSON
   `{"providerId":123,"label":"My provider","secret":"YOUR_PROVIDER_KEY"}`,
   replacing the ID and secret. Expect last-four metadata, never the full key.
4. Create an OmniRoute key in the dashboard. In the GUI client, POST to the gateway's
   `/v1/chat/completions`, set Bearer auth to that key and Content-Type to
   application/json, then send
   `{"model":"openai/gpt-5-nano","messages":[{"role":"user","content":"Say hello"}],"stream":false}`
   using an enabled catalog model mapped to your provider. Expect an assistant
   response and x-omniroute-model/provider headers. Set stream true to try SSE.

Apply migrations and seed the development database first. Master-key configuration
is required to store/decrypt provider credentials. Fill catalog prices from official
provider docs before live use. Gateway billing is not implemented until M1-09;
the upstream provider can still charge for real calls.

Chat requests now reserve and settle integer micro-dollar credits. Insufficient balances return 402 before contacting an upstream; failed requests refund reserves. Non-streaming responses include x-omniroute-cost-micros.

Opt-in recording: PATCH /api-keys/:id with recordingEnabled and recordingTtlHours. Bodies are encrypted and currently marked redacted=false; automatic redaction arrives in M5-04. Run the worker to delete expired recordings every minute. Recording is off by default.

OpenAPI: gateway /openapi and /openapi/json are enabled by default; admin docs require OPENAPI_PUBLIC=true. Internal and hook paths are excluded.
