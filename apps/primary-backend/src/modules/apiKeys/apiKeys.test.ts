import { expect, test } from "bun:test";
import { testDatabaseUrl } from "../../../../../packages/testkit/src/db";
testDatabaseUrl();
const { app } = await import("../../app");
const { prisma } = await import("db");
const { jwtPlugin } = await import("../../middleware");
test("key updates enforce ownership and await the database write", async () => {
  const user = await prisma.user.create({
    data: {
      email: `keys-${crypto.randomUUID()}@example.com`,
      password: "fixture",
    },
  });
  const other = await prisma.user.create({
    data: {
      email: `other-${crypto.randomUUID()}@example.com`,
      password: "fixture",
    },
  });
  const { ApiKeyService } = await import("./service");
  const own = await ApiKeyService.createApiKey("own", user.id);
  const foreign = await ApiKeyService.createApiKey("other", other.id);
  const token = await jwtPlugin.decorator.jwt.sign({
    sub: String(user.id),
    tv: 0,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const update = (id: string) =>
    app.handle(
      new Request("http://example.com/api-keys/", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          cookie: `auth=${token}`,
        },
        body: JSON.stringify({ id, disabled: true }),
      }),
    );
  expect((await update(foreign.id)).status).toBe(404);
  expect((await update(own.id)).status).toBe(200);
  expect(
    (await prisma.apiKey.findUniqueOrThrow({ where: { id: Number(own.id) } }))
      .disabled,
  ).toBe(true);
});

test("full keys are revealed once, stored hashed, and soft-deleted", async () => {
  const user = await prisma.user.create({
    data: {
      email: `reveal-${crypto.randomUUID()}@example.com`,
      password: "fixture",
    },
  });
  const token = await jwtPlugin.decorator.jwt.sign({
    sub: String(user.id),
    tv: 0,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const headers = {
    "content-type": "application/json",
    cookie: `auth=${token}`,
  };
  const created = await app.handle(
    new Request("http://example.com/api-keys/", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "fixture" }),
    }),
  );
  expect(created.status).toBe(200);
  const body = await created.json();
  const row = await prisma.apiKey.findUniqueOrThrow({
    where: { id: Number(body.id) },
  });
  expect(Object.hasOwn(row, "apiKey")).toBe(false);
  expect(row.keyHash).toMatch(/^[a-f0-9]{64}$/);
  const listed = await app.handle(
    new Request("http://example.com/api-keys/", { headers }),
  );
  expect(await listed.text()).not.toContain(body.apiKey);
  expect(
    (
      await app.handle(
        new Request(`http://example.com/api-keys/${body.id}`, {
          method: "DELETE",
          headers,
        }),
      )
    ).status,
  ).toBe(200);
  const deleted = await prisma.apiKey.findUniqueOrThrow({
    where: { id: Number(body.id) },
  });
  expect(deleted.deleted).toBe(true);
  expect(deleted.deletedAt).not.toBeNull();
});
