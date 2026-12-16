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
