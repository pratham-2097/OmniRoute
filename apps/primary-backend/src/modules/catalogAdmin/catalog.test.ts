import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import { mockUpstream } from "../../../../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "../../../../api-backend/src/routing/resolve-model";
import { dollarMicros } from "./service";
useFixtureKeys();
const { app: admin } = await import("../../app");
const { app: gateway } = await import("../../../../api-backend/src/app");
const { jwtPlugin } = await import("../../middleware");
test("catalog is admin-only, prices use integer math and version bumps refresh the next gateway request", async () => {
  const mock = mockUpstream([
    Response.json({
      choices: [{ message: { content: "fixture" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
  ]);
  try {
    const fixture = await gatewayFixture(mock.url);
    const token = await jwtPlugin.decorator.jwt.sign({
      sub: String(fixture.user.id),
      tv: 0,
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const call = (path: string, method = "GET", body?: unknown) =>
      admin.handle(
        new Request(`https://example.com/admin${path}`, {
          method,
          headers: {
            cookie: `auth=${token}`,
            "content-type": "application/json",
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      );
    const body = {
      name: "Catalog fixture",
      slug: `catalog/${crypto.randomUUID()}`,
      companyId: fixture.model.companyId,
      aliases: [],
      contextWindow: 1024,
    };
    expect((await call("/models", "POST", body)).status).toBe(403);
    await prisma.user.update({
      where: { id: fixture.user.id },
      data: { role: "ADMIN" },
    });
    const created = await call("/models", "POST", body);
    expect(created.status).toBe(200);
    const modelId = Number((await created.json()).id);
    const chat = () =>
      gateway.handle(
        new Request("https://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer ${fixture.key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: body.slug,
            messages: [{ role: "user", content: "fixture" }],
            max_tokens: 10,
          }),
        }),
      );
    clearCatalogCache();
    expect((await chat()).status).toBe(404);
    const mapping = await call("/mappings", "POST", {
      modelId,
      providerId: fixture.provider.id,
      upstreamModelId: "fixture-catalog",
      priority: 100,
      enabled: true,
      inputPrice: "0.05",
      outputPrice: "0.1",
      cacheReadPrice: null,
      cacheWritePrice: null,
      supportsStreaming: true,
      supportsTools: true,
    });
    expect(mapping.status).toBe(200);
    const mappingId = Number((await mapping.json()).id);
    expect(
      (
        await prisma.modelProviderMapping.findUniqueOrThrow({
          where: { id: mappingId },
        })
      ).inputPriceMicrosPerMTok,
    ).toBe(50000n);
    expect((await chat()).status).toBe(200);
    expect((await call("/catalog")).status).toBe(200);
    expect(dollarMicros("0.000001")).toBe(1n);
    expect(() => dollarMicros("0.0000001")).toThrow();
    expect((await call(`/mappings/${mappingId}`, "DELETE")).status).toBe(409);
  } finally {
    mock.stop();
  }
});
