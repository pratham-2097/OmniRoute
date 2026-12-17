import { expect, test } from "bun:test";
import { prisma } from "db";
import { mockUpstream } from "../../../../../packages/testkit/src/mock-upstream";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import { clearCatalogCache } from "../../../../api-backend/src/routing/resolve-model";
useFixtureKeys();
const { app: admin } = await import("../../app");
const { app: gateway } = await import("../../../../api-backend/src/app");
const { jwtPlugin } = await import("../../middleware");
test("usage list, summary and decrypted detail are owner-scoped and survive key deletion", async () => {
  const mock = mockUpstream([
    Response.json({
      choices: [{ message: { content: "fixture answer" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
  ]);
  try {
    const data = await gatewayFixture(mock.url);
    const key = await prisma.apiKey.findFirstOrThrow({
      where: { userId: data.user.id },
    });
    await prisma.apiKey.update({
      where: { id: key.id },
      data: { recordingEnabled: true },
    });
    clearCatalogCache();
    const response = await gateway.handle(
      new Request("http://example.com/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${data.key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: data.model.slug,
          messages: [{ role: "user", content: "fixture usage prompt" }],
          max_tokens: 10,
        }),
      }),
    );
    expect(response.status).toBe(200);
    const id = response.headers.get("x-omniroute-request-id")!;
    const token = await jwtPlugin.decorator.jwt.sign({
      sub: String(data.user.id),
      tv: 0,
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const headers = { cookie: `auth=${token}` };
    const list = await admin.handle(
      new Request(`http://example.com/usage/conversations?apiKeyId=${key.id}`, {
        headers,
      }),
    );
    expect(list.status).toBe(200);
    expect((await list.json()).conversations).toHaveLength(1);
    const detail = await admin.handle(
      new Request(`http://example.com/usage/conversations/${id}`, { headers }),
    );
    expect(detail.status).toBe(200);
    expect(JSON.stringify(await detail.json())).toContain(
      "fixture usage prompt",
    );
    const summary = await admin.handle(
      new Request("http://example.com/usage/summary", { headers }),
    );
    expect(await summary.json()).toMatchObject({
      requests: 1,
      costMicros: "1",
    });
    const other = await prisma.user.create({
      data: {
        email: `usage-other-${crypto.randomUUID()}@example.com`,
        password: "fixture",
      },
    });
    const otherToken = await jwtPlugin.decorator.jwt.sign({
      sub: String(other.id),
      tv: 0,
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    expect(
      (
        await admin.handle(
          new Request(`http://example.com/usage/conversations/${id}`, {
            headers: { cookie: `auth=${otherToken}` },
          }),
        )
      ).status,
    ).toBe(404);
    await prisma.apiKey.update({
      where: { id: key.id },
      data: { deleted: true },
    });
    expect(
      (
        await admin.handle(
          new Request(`http://example.com/usage/conversations/${id}`, {
            headers,
          }),
        )
      ).status,
    ).toBe(200);
  } finally {
    mock.stop();
  }
});
