import { expect, test } from "bun:test";
import { sharedRedis } from "shared";
import { prisma } from "db";
import {
  gatewayFixture,
  providerFixture,
  useFixtureKeys,
} from "../../../../packages/testkit/src/gateway";
import { mockUpstream } from "../../../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "./resolve-model";
useFixtureKeys();
const { app } = await import("../app");
test("free-first routing skips quota until expiry and settles free usage at zero", async () => {
  const ok = () =>
    Response.json({
      choices: [{ message: { content: "fixture" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
  const free = mockUpstream([
    new Response("quota", { status: 429, headers: { "retry-after": "3600" } }),
    ok(),
  ]);
  const paid = mockUpstream([ok(), ok()]);
  try {
    const f = await gatewayFixture(free.url);
    await prisma.modelProviderMapping.updateMany({
      where: { modelId: f.model.id },
      data: { isFree: true, priority: 200 },
    });
    await providerFixture(f.model.id, paid.url, "OPENAI_COMPATIBLE", 100);
    clearCatalogCache();
    const call = () =>
      app.handle(
        new Request("https://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: "Bearer " + f.key,
            "content-type": "application/json",
            "x-omniroute-prefer": "free",
          },
          body: JSON.stringify({
            model: f.model.slug,
            messages: [{ role: "user", content: "fixture" }],
            max_tokens: 10,
          }),
        }),
      );
    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(200);
    expect(free.requests.length).toBe(1);
    const credential = await prisma.providerCredential.findFirstOrThrow({
      where: { providerId: f.provider.id },
    });
    expect(
      await sharedRedis().send("TTL", ["free:" + credential.id + ":until"]),
    ).toBeGreaterThan(3500);
    await sharedRedis().send("EXPIRE", [
      "free:" + credential.id + ":until",
      "1",
    ]);
    await Bun.sleep(1050);
    const response = await call();
    expect(response.status).toBe(200);
    await response.text();
    expect(free.requests.length).toBe(2);
    const row = await prisma.conversation.findUniqueOrThrow({
      where: { id: response.headers.get("x-omniroute-request-id")! },
    });
    expect(row.costMicros).toBe(0n);
  } finally {
    free.stop();
    paid.stop();
  }
});
