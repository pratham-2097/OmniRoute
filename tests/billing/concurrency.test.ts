import { expect, test } from "bun:test";
import { prisma } from "../../packages/db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../packages/testkit/src/gateway";
import { mockUpstream } from "../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "../../apps/api-backend/src/routing/resolve-model";
import { sweepOrphanReserves } from "../../apps/worker/src/jobs/orphan-reserves";
useFixtureKeys();
process.env.RESERVE_MAX_MICROS = "1";
const { app } = await import("../../apps/api-backend/src/app");
const answer = () =>
  Response.json({
    choices: [{ message: { content: "fixture" } }],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  });
function chat(model: string, key: string, origin = "http://example.com") {
  return new Request(`${origin}/v1/chat/completions`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 10,
      messages: [{ role: "user", content: "fixture" }],
    }),
  });
}
test("100 concurrent requests cannot spend beyond ten fixed-price requests", async () => {
  const mock = mockUpstream(Array.from({ length: 100 }, answer));
  try {
    const fixture = await gatewayFixture(mock.url);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: fixture.user.id },
        data: { credits: 10n },
      });
      await tx.creditLedger.create({
        data: {
          userId: fixture.user.id,
          type: "GRANT",
          amountMicros: -9999990n,
          balanceAfter: 10n,
          note: "Fixture balance adjustment",
        },
      });
    });
    clearCatalogCache();
    const responses = await Promise.all(
      Array.from({ length: 100 }, () =>
        app.handle(chat(fixture.model.slug, fixture.key)),
      ),
    );
    const success = responses.filter((row) => row.status === 200).length;
    expect(success).toBeGreaterThan(0);
    expect(success).toBeLessThanOrEqual(10);
    expect(
      responses.every((row) => row.status === 200 || row.status === 402),
    ).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: fixture.user.id },
    });
    expect(user.credits).toBeGreaterThanOrEqual(0n);
    expect(user.credits).toBe(10n - BigInt(success));
    const ledger = await prisma.creditLedger.findMany({
      where: { userId: user.id },
    });
    expect(ledger.reduce((sum, row) => sum + row.amountMicros, 0n)).toBe(
      user.credits,
    );
    expect(ledger.filter((row) => row.type === "SETTLE")).toHaveLength(success);
  } finally {
    mock.stop();
  }
}, 20000);
test("killing a gateway after reserve leaves an orphan that the worker settles", async () => {
  const mock = mockUpstream([
    () => new Promise((resolve) => setTimeout(() => resolve(answer()), 10000)),
  ]);
  const fixture = await gatewayFixture(mock.url);
  const child = Bun.spawn(
    [
      process.execPath,
      "-e",
      'const {app}=await import("./apps/api-backend/src/app");const server=Bun.serve({port:0,hostname:"127.0.0.1",fetch:app.fetch});process.stdout.write(String(server.port)+"\\n");',
    ],
    {
      env: { ...process.env, NODE_ENV: "test" },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  try {
    const reader = child.stdout.getReader();
    const line = await reader.read();
    const port = Number(new TextDecoder().decode(line.value).trim());
    expect(port).toBeGreaterThan(0);
    const pending = fetch(
      chat(fixture.model.slug, fixture.key, `http://127.0.0.1:${port}`),
    ).catch(() => undefined);
    let reserved = false;
    for (let tries = 0; tries < 200; tries++) {
      if (
        await prisma.creditLedger.count({
          where: { userId: fixture.user.id, type: "RESERVE" },
        })
      ) {
        reserved = true;
        break;
      }
      await Bun.sleep(10);
    }
    expect(reserved).toBe(true);
    child.kill("SIGKILL");
    await child.exited;
    await pending;
    await sweepOrphanReserves(1, new Date(Date.now() + 2000));
    const settled = await prisma.creditLedger.findMany({
      where: { userId: fixture.user.id, type: "SETTLE" },
    });
    expect(settled).toHaveLength(1);
    expect(settled[0]!.note).toContain("conservatively");
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: fixture.user.id } }))
        .credits,
    ).toBe(9999999n);
  } finally {
    child.kill();
    mock.stop();
  }
}, 20000);
