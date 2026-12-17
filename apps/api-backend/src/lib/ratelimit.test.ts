import { expect, test } from "bun:test";
import { prisma } from "db";
import { sharedRedis, hashApiKey } from "shared";
import { gatewayFixture } from "../../../../packages/testkit/src/gateway";
import { ApiKeyService } from "../../../primary-backend/src/modules/apiKeys/service";
const { app } = await import("../app");
test("cached auth is invalidated on disable and per-key RPM returns a bounded retry-after", async () => {
  const data = await gatewayFixture("https://example.com");
  const key = await prisma.apiKey.findFirstOrThrow({
    where: { userId: data.user.id },
  });
  await prisma.apiKey.update({ where: { id: key.id }, data: { rpmLimit: 2 } });
  const call = () =>
    app.handle(
      new Request("https://example.com/v1/models", {
        headers: { authorization: `Bearer ${data.key}` },
      }),
    );
  expect((await call()).status).toBe(200);
  expect(
    await sharedRedis().get(`apikey:${hashApiKey(data.key)}`),
  ).not.toBeNull();
  expect((await call()).status).toBe(200);
  const blocked = await call();
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get("retry-after"))).toBeWithin(1, 61);
  await ApiKeyService.updateApiKeyDisabled(key.id, data.user.id, true);
  expect((await call()).status).toBe(401);
  await ApiKeyService.delete(key.id, data.user.id);
  expect((await call()).status).toBe(401);
});
