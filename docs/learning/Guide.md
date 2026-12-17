# OmniRoute — Complete Build Guide

A full documentation of everything built, every decision made, and every concept learned while building OmniRoute from scratch. Use this to replicate the architecture in any other project.

---

## What Is OmniRoute?

OmniRoute is an **OpenRouter clone** — an LLM API gateway. Instead of integrating separately with OpenAI, Anthropic, Google, etc., a developer signs up for OmniRoute, gets a single API key, and hits one endpoint. OmniRoute handles:

- **Routing** — picks the cheapest or best provider for the requested model
- **Billing** — deducts credits from the user's balance per token used
- **History** — logs every conversation (input, output, token counts)
- **Key management** — users create multiple API keys per account, can disable or delete them

Think of it like a bank that accepts any currency — you deposit dollars (credits), and OmniRoute automatically handles converting and paying whichever AI provider you use.

---

## Tech Stack

| Tool | What It Is | Why We Used It |
|---|---|---|
| **Bun** | JavaScript runtime + package manager + bundler + test runner | Replaces Node, npm, npx, jest all at once. Faster, simpler. |
| **Turborepo** | Monorepo build orchestrator | Lets multiple apps share code (the `db` package) without copy-pasting |
| **Elysia** | HTTP framework built for Bun | Schema-first: define your request/response shape and get validation + TypeScript types automatically |
| **Prisma v7** | ORM (Object Relational Mapper) | Write TypeScript to talk to the database instead of raw SQL |
| **Neon** | Serverless PostgreSQL | Cloud-hosted Postgres database, no server to manage |
| **TypeBox** | Runtime type validation | Powers Elysia's `t.Object(...)` schema system |
| **JWT** | JSON Web Tokens | Stateless authentication — server signs a token, client stores and sends it back |

---

## Project Structure

```
omniroute/
├── apps/
│   ├── primary-backend/        ← The main API server (port 3000)
│   │   └── src/
│   │       ├── index.ts        ← Entry point: starts server, applies CORS
│   │       ├── app.ts          ← Mounts all route modules
│   │       └── modules/
│   │           ├── auth/       ← Sign up, sign in
│   │           ├── apiKeys/    ← Create, list, update, delete API keys
│   │           ├── models/     ← List AI models and providers
│   │           └── payments/   ← Top up credits (onramp)
│   └── dashboard-frontend/     ← React dashboard (not yet built)
└── packages/
    └── db/
        ├── prisma/
        │   └── schema.prisma   ← Database schema (source of truth)
        └── index.ts            ← Exports shared Prisma client
```

### Why This Structure?

The `packages/db` folder is a **shared package**. Both the backend app and any future apps can import the same Prisma client and database types by writing:

```ts
import { prisma } from "db"
```

Instead of duplicating database connection code in every app.

---

## The Database Schema

Located at `packages/db/prisma/schema.prisma`. This is the **single source of truth** for what gets stored in Postgres. Prisma reads this file and generates TypeScript types automatically.

### All 9 Models

```
User
 ├── ApiKey[]              (one user, many API keys)
 ├── OnrampTransaction[]   (one user, many credit top-ups)
 └── Conversation[]        (one user, many LLM calls)

ApiKey
 └── Conversation[]        (which key was used for each call)

Company
 └── Model[]               (OpenAI → gpt-4o, gpt-4o-mini, etc.)

Model
 └── ModelProviderMapping[] (gpt-4o can be served by multiple providers)

Provider
 └── ModelProviderMapping[] (Azure, OpenAI direct, etc.)

ModelProviderMapping        (routing table: model + provider + pricing)
 └── Conversation[]

Conversation                (log of every LLM call)
```

### Key Design Decisions in the Schema

**Credits stored as `Int` (not `Float`)**
```prisma
credits Int @default(1000)
```
Floating point numbers like `0.1 + 0.2 = 0.30000000000004` can cause billing bugs. We store credits as **micro-dollars** (integers). 1000 credits = $0.001 or whatever unit you define. Math on integers is always exact.

**Soft deletes on ApiKey**
```prisma
deleted Boolean @default(false)
```
We never actually DELETE an API key row from the database. We just flip `deleted = true`. Why? Because `Conversation` rows reference `ApiKey` by ID (foreign key). If you hard-deleted the key, all those conversation rows would break. Soft delete preserves history.

**`ModelProviderMapping` as the routing table**
```prisma
model ModelProviderMapping {
  modelId         Int
  providerId      Int
  inputTokenCost  Int    ← cost per input token (in micro-dollars)
  outputTokenCost Int    ← cost per output token
}
```
A single model (e.g. `gpt-4o`) can be served by multiple providers (OpenAI directly, Azure, AWS Bedrock). This table maps which providers serve which model and at what price. The router picks the cheapest one.

---

## How the Database Connection Works

`packages/db/index.ts`:
```ts
import { PrismaClient } from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

export const prisma = new PrismaClient({ adapter });
```

- `PrismaPg` is the Postgres driver adapter
- `process.env.DATABASE_URL!` — the `!` tells TypeScript "I guarantee this isn't undefined" (non-null assertion)
- `export const prisma` — exported so any module that does `import { prisma } from "db"` gets the same connected client

### Where .env files live

| File | Purpose |
|---|---|
| `packages/db/.env` | Only for Prisma CLI commands (`bunx prisma migrate dev`) |
| `apps/primary-backend/.env` | Runtime env vars — `JWT_SECRET` and `DATABASE_URL` |

Bun loads `.env` from the **current working directory** automatically. So the running app needs its own `.env` — it doesn't inherit from parent folders.

---

## Server Entry Point

`apps/primary-backend/src/index.ts`:
```ts
import { app } from "./app";
import { cors } from '@elysiajs/cors'

app.use(cors({
    origin: 'http://localhost:3001',
    credentials: true,
})).listen(3000);
```

`apps/primary-backend/src/app.ts`:
```ts
import { Elysia } from "elysia";
import { app as authApp } from "./modules/auth";
import { app as apiKeyApp } from "./modules/apiKeys";
import { app as modelsApp } from "./modules/models";
import { app as paymentsApp } from "./modules/payments";

export const app = new Elysia()
  .use(authApp)
  .use(apiKeyApp)
  .use(modelsApp)
  .use(paymentsApp)
```

**CORS** (`@elysiajs/cors`) — tells the browser "it's OK for `localhost:3001` (the frontend) to make requests to `localhost:3000` (the backend)". Without this, the browser blocks cross-origin requests by default. `credentials: true` is required when using cookies.

**Why two files (index.ts + app.ts)?** Separation of concerns. `app.ts` defines the application. `index.ts` starts the server and adds runtime config like CORS. This also makes testing easier — you can import `app` in tests without starting a server.

---

## Module Architecture Pattern

Every feature module follows the same 3-file pattern:

```
modules/
└── featureName/
    ├── index.ts    ← Route definitions (HTTP verbs, URLs, middleware)
    ├── models.ts   ← Schema definitions (what data looks like)
    └── service.ts  ← Business logic (database calls, hashing, etc.)
```

This is called **separation of concerns** — each file has one job and doesn't do the other's job.

---

## Module 1: Auth

**What it does:** Users create accounts and sign in. On sign-in, a JWT is placed in an httpOnly cookie that proves their identity on all future requests.

### models.ts — Defining the Shape of Data

```ts
import { t } from 'elysia'

export namespace AuthModel {
  export const signupSchema = t.Object({
    email: t.String(),
    password: t.String()
  })
  export type signupSchema = typeof signupSchema.static

  export const signinResponseSchema = t.Object({
    message: t.Literal("Signed in Successfully")
  })
}
```

**`namespace`** — a container that groups related things under one name. Like a folder for your schemas. You access them as `AuthModel.signupSchema`.

**`t.Object({...})`** — defines a JSON object shape. Elysia will reject any request that doesn't match.

**`t.Literal("Signed in Successfully")`** — the response message must be *exactly* this string, not just any string. TypeScript will error if you try to return something different.

**Type-value duality pattern:**
```ts
export const signupSchema = t.Object({ ... })        // runtime validator (a value)
export type signupSchema = typeof signupSchema.static // TypeScript type (derived from it)
```
Same name, two exports. One is a runtime object that validates requests. The other is a compile-time TypeScript type. `typeof x.static` is how TypeBox exposes the TypeScript type from a runtime schema.

### service.ts — Database Logic

```ts
import { prisma } from "db"

export abstract class AuthService {
  static async signup(email: string, password: string): Promise<string> {
    const user = await prisma.user.create({
      data: {
        email,
        password: await Bun.password.hash(password)
      }
    });
    return user.id.toString();
  }

  static async signin(email: string, password: string): Promise<{correctCredentials: boolean, userId?: string}> {
    const user = await prisma.user.findFirst({ where: { email } })
    if (!user) return { correctCredentials: false };
    if (!(await Bun.password.verify(password, user.password))) return { correctCredentials: false };
    return { correctCredentials: true, userId: user.id.toString() };
  }
}
```

**`abstract class` used as a namespace** — `abstract` means you can never do `new AuthService()`. It's just a container for static methods. Cleaner than exporting individual functions.

**`static`** — belongs to the class itself, not an instance. Called as `AuthService.signup(...)` directly.

**`async` / `await`** — database calls take time (network round-trip). `async` marks the function as returning a `Promise`. `await` pauses execution until the Promise resolves.

**`Promise<string>`** — explicit return type. "This function eventually gives back a string."

**`Bun.password.hash(password)`** — Bun's built-in argon2id password hasher. Never store plain-text passwords. The hash is a scrambled version that can be verified but never reversed.

**`Bun.password.verify(plain, hash)`** — checks if the plain password matches the stored hash. Returns `true` or `false`.

**Why return `{ correctCredentials: false }` instead of throwing?** Throwing errors for expected cases (wrong password) is messy. Returning a typed object lets the caller cleanly check the result.

### index.ts — The Routes

```ts
export const app = new Elysia({ prefix: "auth" })
  .use(jwt({ name: 'jwt', secret: process.env.JWT_SECRET! }))

  .post("/sign-up", async ({ body, status }) => {
    try {
      const userId = await AuthService.signup(body.email, body.password);
      return { id: userId };
    } catch (e) {
      return status(400, { message: "Error while signing up" });
    }
  }, {
    body: AuthModel.signupSchema,
    response: { 200: AuthModel.signupResponseSchema, 400: AuthModel.signupFailedResponseSchema }
  })

  .post("/sign-in", async ({ jwt, body, status, cookie: { auth } }) => {
    const { correctCredentials, userId } = await AuthService.signin(body.email, body.password);
    if (correctCredentials && userId) {
      const token = await jwt.sign({ userId })
      auth.set({ value: token, httpOnly: true, maxAge: 7 * 86400 });
      return { message: "Signed in Successfully" };
    }
    return status(403, { message: "Incorrect credentials" });
  }, {
    body: AuthModel.signinSchema,
    response: { 200: AuthModel.signinResponseSchema, 403: AuthModel.signinFailureSchema }
  })
```

**`{ prefix: "auth" }`** — all routes in this module are automatically prefixed. `/sign-in` becomes `/auth/sign-in`.

**`.use(jwt(...))`** — installs the JWT plugin. Injects `jwt.sign()` and `jwt.verify()` into every route handler in this chain.

**`jwt.sign({ userId })`** — creates a signed token that encodes `{ userId }`. Anyone with the secret key can verify it. The token is tamper-proof.

**`auth.set({ httpOnly: true })`** — sets the JWT as an httpOnly cookie. `httpOnly` means JavaScript on the page cannot read it (`document.cookie` won't show it). This protects against XSS attacks stealing the token.

**`maxAge: 7 * 86400`** — cookie expires in 7 days. `86400` = seconds in a day.

**`status(403, {...})`** — returns HTTP 403 Forbidden with a body. `status` is Elysia's way to set a non-200 response code.

**Routes created:**
- `POST /auth/sign-up` — create account
- `POST /auth/sign-in` — get JWT cookie

---

## Module 2: API Keys

**What it does:** Authenticated users can create multiple API keys, list them, enable/disable them, and soft-delete them.

### The `.resolve()` Auth Middleware

This is the most important pattern in this module:

```ts
.resolve(async ({ cookie: { auth }, status, jwt }) => {
    if (!auth) return status(401)

    const decoded = await jwt.verify(auth.value as string);
    if (!decoded || !decoded.userId) return status(401)

    return { userId: decoded.userId as string }
})
```

**`.resolve()`** runs before every route in the chain. It:
1. Reads the `auth` cookie
2. Verifies the JWT
3. **Injects `userId`** into every downstream route handler

Without `.resolve()`, you'd have to copy-paste the JWT check into every single route. With it, you write it once. Every route below automatically has `{ userId }` available as if it was always there.

**`auth.value as string`** — `as string` is a TypeScript type assertion. Elysia types `auth.value` as `string | undefined`, but we've already checked `if (!auth)` above, so we know it's a string. We assert this to TypeScript.

**`decoded.userId as string`** — same pattern. JWT's `verify()` returns `Record<string, unknown>`, so we assert the type.

### service.ts

```ts
const API_KEY_LENGTH = 20;
const ALPHABET_SET = "zxcvbnmasdfghjklqwertyuiopZXCVBNMASDFGHJKLQWERTYUIOP1234567890";

export abstract class ApiKeyService {

    static createRandomApiKey() {
        let suffixKey = "";
        for (let i = 0; i < API_KEY_LENGTH; i++) {
            suffixKey += ALPHABET_SET[Math.floor(Math.random() * ALPHABET_SET.length)]
        }
        return `sk-or-v1-${suffixKey}`
    }
```

**Key format:** `sk-or-v1-<20 random chars>`. Recognizable prefix (like OpenAI's `sk-...`), random suffix.

```ts
    static async updateApiKeyDisabled(apiKeyId: number, userId: number, disabled: boolean) {
        await prisma.apiKey.update({
            where: {
                id: apiKeyId,
                userId          // ← SECURITY: both must match
            },
            data: { disabled }
        })
    }
```

**Ownership check baked into the query.** Prisma's `where` clause requires both `id` AND `userId` to match. If user A (userId=1) tries to disable user B's key (apiKeyId=5, userId=2), Prisma finds no record matching both — the update silently does nothing. User A cannot touch User B's keys.

```ts
    static async delete(id: number, userId: number) {
        await prisma.apiKey.update({  // ← update, not delete!
            where: { id, userId },
            data: { deleted: true }   // ← soft delete
        })
    }
```

**Soft delete** — sets `deleted = true` instead of removing the row. Conversations reference this API key by ID; hard-deleting would break those foreign key references.

**Routes created:**
- `POST /api-keys` — create a new key (name in body)
- `GET /api-keys` — list all non-deleted keys for logged-in user
- `PUT /api-keys` — enable or disable a key (id + disabled in body)
- `DELETE /api-keys/:id` — soft delete a key

---

## Module 3: Models

**What it does:** Read-only endpoints to browse available AI models, providers, and pricing. No auth required — anyone can see what models are available.

```ts
export const app = new Elysia({ prefix: "models" })
    .get("/", async () => {
        const models = await ModelsService.getModels();
        return { models }
    })
    .get("/providers", async () => {
        const providers = await ModelsService.getProviders();
        return { providers }
    })
    .get("/:id/providers", async ({ params: { id } }) => {
        const providers = await ModelsService.getModelProviders(Number(id));
        return { providers }
    })
```

**`/:id/providers`** — `:id` is a URL parameter. If you hit `/models/3/providers`, Elysia extracts `id = "3"`. `Number(id)` converts the string to a number for the DB query.

**`include: { company: true }`** in the service — Prisma's way of doing a JOIN. Instead of doing two queries, Prisma fetches the `Model` and its related `Company` in one shot.

**Routes created:**
- `GET /models` — all models with company info
- `GET /models/providers` — all providers
- `GET /models/:id/providers` — providers for a specific model with pricing

---

## Module 4: Payments (Onramp)

**What it does:** Adds credits to a user's account. Currently a stub — it just increments credits by a fixed amount without real payment processing.

```ts
const ONRAMP_AMOUNT = 1000;

export abstract class PaymentsService {
    static async onramp(userId: number) {
        const [user] = await prisma.$transaction([
            prisma.user.update({
                where: { id: userId },
                data: { credits: { increment: ONRAMP_AMOUNT } }
            }),
            prisma.onrampTransaction.create({
                data: { userId, amount: ONRAMP_AMOUNT, status: "completed" }
            })
        ])
        return user.credits;
    }
}
```

**`prisma.$transaction([...])`** — runs multiple DB operations atomically. Either both succeed or both fail together. This guarantees that if the credit increment succeeds, the transaction log is also written — and vice versa. No partial states.

**`credits: { increment: ONRAMP_AMOUNT }`** — Prisma's atomic increment. Instead of read → add → write (three operations, race condition risk), Prisma does it as a single SQL `UPDATE SET credits = credits + 1000`.

**`const [user] = await prisma.$transaction([...])`** — array destructuring. `$transaction` returns an array of results in the same order as the operations. `[user]` pulls out just the first result (the updated user).

**Routes created:**
- `POST /payments/onramp` — add credits to logged-in user's account

---

## Complete API Reference

All routes at `http://localhost:3000`:

### Auth (no cookie required)
```
POST /auth/sign-up     body: { email, password }        → { id }
POST /auth/sign-in     body: { email, password }        → { message } + sets auth cookie
```

### API Keys (auth cookie required)
```
POST   /api-keys       body: { name }                  → { id, apiKey }
GET    /api-keys                                        → { apiKeys: [...] }
PUT    /api-keys       body: { id, disabled }           → { message }
DELETE /api-keys/:id                                    → { message }
```

### Models (no auth required)
```
GET /models                    → { models: [{ id, name, slug, company }] }
GET /models/providers          → { providers: [{ id, name, website }] }
GET /models/:id/providers      → { providers: [{ id, inputTokenCost, outputTokenCost, ... }] }
```

### Payments (auth cookie required)
```
POST /payments/onramp          → { message, credits }
```

---

## TypeScript Concepts Used in This Codebase

### 1. `static` keyword
Methods that belong to the class, not an instance. Call directly: `AuthService.signup()`.

### 2. `abstract` class
Can never be instantiated with `new`. Used here as a namespace for static methods.

### 3. `async` / `await`
`async` functions return a `Promise`. `await` unwraps the Promise (waits for it). Required for any database or network call.

### 4. `Promise<T>` return types
```ts
static async signup(...): Promise<string>
static async signin(...): Promise<{ correctCredentials: boolean, userId?: string }>
```
Explicitly documents what an async function gives back.

### 5. `?` (optional property)
```ts
userId?: string
```
`?` means the property might not exist. TypeScript forces you to check before using it.

### 6. Non-null assertion `!`
```ts
process.env.JWT_SECRET!
```
Tells TypeScript "I know this isn't null/undefined, trust me." Use carefully — if it actually is undefined, you get a runtime error.

### 7. Type assertion `as`
```ts
auth.value as string
decoded.userId as string
```
Forces TypeScript to treat a value as a specific type. Use when you have contextual knowledge TypeScript doesn't.

### 8. `typeof x.static`
```ts
export type signupSchema = typeof signupSchema.static
```
TypeBox's magic — derives a TypeScript type from a runtime schema. `signupSchema` is a runtime validator; `.static` exposes its equivalent TypeScript type.

### 9. Destructuring
```ts
const { correctCredentials, userId } = await AuthService.signin(...)
const [user] = await prisma.$transaction([...])
```
Pulls specific values out of objects or arrays directly.

### 10. Template literals
```ts
return `sk-or-v1-${suffixKey}`
```
Backtick strings that can embed expressions with `${}`.

---

## Running the Project

```bash
# Install all dependencies
bun install

# Run the backend
cd apps/primary-backend
bun run dev

# Database commands (from packages/db/)
cd packages/db
bunx prisma migrate dev       # create + apply a new migration
bunx prisma generate          # regenerate TypeScript types after schema change
bunx prisma studio            # visual database browser
```

### Required .env for the backend (`apps/primary-backend/.env`)
```
JWT_SECRET="your-secret-key-here"
DATABASE_URL="postgresql://user:password@host/dbname?sslmode=require"
```

---

## What's Left to Build

| Feature | Status | What's Needed |
|---|---|---|
| LLM Request Proxy | Not started | Route `/v1/chat/completions` to the cheapest provider, deduct credits, log Conversation |
| Real Payments | Stub only | Integrate Stripe, replace the hardcoded `ONRAMP_AMOUNT = 1000` |
| Dashboard Frontend | Not started | React SPA at `localhost:3001` to manage keys, view usage, top up credits |
| Model Seeding | Not started | Populate Company, Model, Provider, ModelProviderMapping tables with real data |
| Credit Deduction | Not started | After each LLM call, calculate `inputTokens * inputTokenCost + outputTokens * outputTokenCost` and subtract from `user.credits` |
