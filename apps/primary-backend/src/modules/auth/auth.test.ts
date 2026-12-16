import { beforeAll, expect, test } from "bun:test";
import { testDatabaseUrl } from "../../../../../packages/testkit/src/db";

// Validate the isolated database before importing the application's database client.
testDatabaseUrl();
process.env.JWT_SECRET = "fixture-jwt-secret-at-least-32-characters";
process.env.REDIS_URL ??= "redis://127.0.0.1:6379";
process.env.CORS_ORIGINS = "https://example.com";
const { app } = await import("../../app");
const { prisma } = await import("db");
const { jwt } = await import("@elysiajs/jwt");
const email = `auth-${crypto.randomUUID()}@example.com`;
let cookie = "";
beforeAll(async () => {
  await app.handle(
    new Request("http://example.com/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "fixture-password" }),
    }),
  );
});
test("signin issues secure cookie and expiring JWT; signout clears it", async () => {
  const response = await app.handle(
    new Request("http://example.com/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "fixture-password" }),
    }),
  );
  expect(response.status).toBe(200);
  const header = response.headers.get("set-cookie")!;
  expect(header).toContain("HttpOnly");
  expect(header).toContain("Secure");
  expect(header).toContain("SameSite=Lax");
  cookie = header.split(";")[0]!;
  const token = cookie.slice(cookie.indexOf("=") + 1);
  expect(
    JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()).exp,
  ).toBeGreaterThan(Date.now() / 1000);
  expect(
    (
      await app.handle(
        new Request("http://example.com/auth/me", { headers: { cookie } }),
      )
    ).status,
  ).toBe(200);
  const out = await app.handle(
    new Request("http://example.com/auth/sign-out", { method: "POST" }),
  );
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
});
test("missing, expired and revoked tokens are rejected", async () => {
  expect(
    (await app.handle(new Request("http://example.com/auth/me"))).status,
  ).toBe(401);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const signer = jwt({ secret: process.env.JWT_SECRET! }).decorator.jwt;
  const expired = await signer.sign({ sub: String(user.id), tv: 0, exp: 1 });
  expect(
    (
      await app.handle(
        new Request("http://example.com/auth/me", {
          headers: { cookie: `auth=${expired}` },
        }),
      )
    ).status,
  ).toBe(401);
  const revoked = await signer.sign({
    sub: String(user.id),
    tv: 99,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  expect(
    (
      await app.handle(
        new Request("http://example.com/auth/me", {
          headers: { cookie: `auth=${revoked}` },
        }),
      )
    ).status,
  ).toBe(401);
});

test("new signups receive a matching integer signup ledger grant", async () => {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  expect(user.credits).toBe(0n);
  const ledger = await prisma.creditLedger.aggregate({
    where: { userId: user.id },
    _sum: { amountMicros: true },
  });
  expect(ledger._sum.amountMicros).toBe(user.credits);
});

test("duplicate signup returns 409", async () => {
  const result = await app.handle(
    new Request("http://example.com/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "fixture-password" }),
    }),
  );
  expect(result.status).toBe(409);
});
test("eleventh failed signin is rate limited with retry-after", async () => {
  const { createRedis, hashApiKey } = await import("shared");
  const redis = createRedis(process.env.REDIS_URL!);
  await redis.send("DEL", [`rl:signin:ip:${hashApiKey("unknown")}`]);
  const unknownEmail = `rate-${crypto.randomUUID()}@example.com`;
  for (let i = 0; i < 11; i++) {
    const response = await app.handle(
      new Request("http://example.com/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: unknownEmail, password: "wrong" }),
      }),
    );
    expect(response.status).toBe(i === 10 ? 429 : 403);
    if (i === 10)
      expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  }
  await redis.send("DEL", [
    `rl:signin:ip:${hashApiKey("unknown")}`,
    `rl:signin:email:${hashApiKey(unknownEmail)}`,
  ]);
  redis.close();
});
