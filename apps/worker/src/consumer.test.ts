import { expect, test, spyOn } from "bun:test";
import { createRedis, publish, sharedRedis } from "shared";
import { prisma } from "db";
import { testDatabaseUrl } from "../../../packages/testkit/src/db";
import { ensureGroup, consumeOnce } from "./consumer";
import { sweepOrphanReserves } from "./jobs/orphan-reserves";
testDatabaseUrl();
test("stream completion is acked, crashes remain pending and a replacement claims them", async () => {
  const redis = createRedis(process.env.REDIS_URL!);
  const stream = `fixture:events:${crypto.randomUUID()}`;
  const event = {
    type: "request.completed" as const,
    requestId: crypto.randomUUID(),
    userId: 1,
    apiKeyId: 1,
    costMicros: "1",
    httpStatus: 200,
  };
  try {
    await ensureGroup(redis, stream);
    expect(await publish(event, stream)).not.toBeNull();
    const received: string[] = [];
    expect(
      await consumeOnce(
        redis,
        "first",
        async (value) => {
          received.push(value.requestId);
        },
        { stream, blockMs: 1 },
      ),
    ).toBe(1);
    expect(received).toEqual([event.requestId]);
    const pending: unknown = await redis.send("XPENDING", [stream, "workers"]);
    expect(Array.isArray(pending) && pending[0]).toBe(0);
    await publish(event, stream);
    await expect(
      consumeOnce(
        redis,
        "crashed",
        async () => {
          throw new Error("fixture crash");
        },
        { stream, blockMs: 1 },
      ),
    ).rejects.toThrow("fixture crash");
    expect(
      await consumeOnce(
        redis,
        "replacement",
        async (value) => {
          received.push(value.requestId);
        },
        { stream, idleMs: 0, blockMs: 1 },
      ),
    ).toBe(1);
    expect(received).toHaveLength(2);
    expect(
      await consumeOnce(
        redis,
        "replacement",
        async () => {
          throw new Error("Already acked");
        },
        { stream, idleMs: 0, blockMs: 1 },
      ),
    ).toBe(0);
  } finally {
    await redis.send("DEL", [stream]);
    redis.close();
  }
});
test("old orphan reserves are conservatively settled once with an audit-style log", async () => {
  const user = await prisma.user.create({
    data: {
      email: `orphan-${crypto.randomUUID()}@example.com`,
      password: "fixture",
      credits: 90n,
    },
  });
  await prisma.creditLedger.create({
    data: {
      userId: user.id,
      type: "GRANT",
      amountMicros: 100n,
      balanceAfter: 100n,
    },
  });
  const requestId = crypto.randomUUID();
  await prisma.creditLedger.create({
    data: {
      userId: user.id,
      type: "RESERVE",
      amountMicros: -10n,
      balanceAfter: 90n,
      conversationId: requestId,
      createdAt: new Date(0),
    },
  });
  const write = spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    await Promise.all([sweepOrphanReserves(1800), sweepOrphanReserves(1800)]);
    const rows = await prisma.creditLedger.findMany({
      where: { userId: user.id, type: "SETTLE" },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.amountMicros).toBe(0n);
    expect(rows[0]!.note).toContain("ADMIN_ACTION");
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).credits,
    ).toBe(90n);
    expect(
      write.mock.calls.some((call) => String(call[0]).includes(requestId)),
    ).toBe(true);
  } finally {
    write.mockRestore();
  }
});

test("analytics publication failure cannot roll back committed billing", async () => {
  const { gatewayFixture } =
    await import("../../../packages/testkit/src/gateway");
  const { mockUpstream } =
    await import("../../../packages/testkit/src/mock-upstream");
  const { clearCatalogCache } =
    await import("../../api-backend/src/routing/resolve-model");
  const { app } = await import("../../api-backend/src/app");
  const mock = mockUpstream([
    Response.json({
      choices: [{ message: { content: "fixture" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
  ]);
  const send = spyOn(sharedRedis(), "send").mockRejectedValue(
    new Error("fixture redis unavailable"),
  );
  const write = spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    const fixture = await gatewayFixture(mock.url);
    clearCatalogCache();
    const result = await app.handle(
      new Request("https://example.com/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${fixture.key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: fixture.model.slug,
          max_tokens: 10,
          messages: [{ role: "user", content: "fixture" }],
        }),
      }),
    );
    expect(result.status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: fixture.user.id } }))
        .credits,
    ).toBe(9999999n);
    expect(
      write.mock.calls.some((call) =>
        String(call[0]).includes("Analytics event dropped"),
      ),
    ).toBe(true);
  } finally {
    send.mockRestore();
    write.mockRestore();
    mock.stop();
  }
});
