import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../packages/testkit/src/gateway";
import { mockUpstream } from "../../../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "../routing/resolve-model";
useFixtureKeys();
const { app } = await import("../app");
for (const scenario of ["charge", "empty", "refund"] as const)
  test(`billing ${scenario}`, async () => {
    const mock = mockUpstream([
      scenario === "refund"
        ? new Response("failed", { status: 500 })
        : Response.json({
            choices: [{ message: { content: "hello" } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          }),
    ]);
    try {
      const fixture = await gatewayFixture(mock.url);
      if (scenario === "empty")
        await prisma.user.update({
          where: { id: fixture.user.id },
          data: { credits: 0n },
        });
      clearCatalogCache();
      const response = await app.handle(
        new Request("http://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer ${fixture.key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: fixture.model.slug,
            messages: [{ role: "user", content: "hello" }],
            max_tokens: 10,
          }),
        }),
      );
      expect(response.status).toBe(
        scenario === "empty" ? 402 : scenario === "refund" ? 500 : 200,
      );
      if (scenario === "empty") {
        expect(mock.requests).toHaveLength(0);
        return;
      }
      const rows = await prisma.creditLedger.findMany({
        where: { userId: fixture.user.id },
      });
      expect(rows.filter((row) => row.type === "RESERVE")).toHaveLength(1);
      expect(rows.filter((row) => row.type === "SETTLE")).toHaveLength(1);
      const balance = await prisma.user.findUniqueOrThrow({
        where: { id: fixture.user.id },
      });
      expect(rows.reduce((sum, row) => sum + row.amountMicros, 0n)).toBe(
        balance.credits,
      );
      expect(balance.credits).toBe(
        10000000n - (scenario === "charge" ? 1n : 0n),
      );
      if (scenario === "charge")
        expect(response.headers.get("x-omniroute-cost-micros")).toBe("1");
    } finally {
      mock.stop();
    }
  });
