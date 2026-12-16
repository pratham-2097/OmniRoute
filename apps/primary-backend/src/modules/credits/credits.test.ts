import { expect, test } from "bun:test";
import { testDatabaseUrl } from "../../../../../packages/testkit/src/db";
testDatabaseUrl();
const { app } = await import("../../app");
const { prisma } = await import("db");
const { jwtPlugin } = await import("../../middleware");
test("members cannot grant; admins grant atomically to an existing user", async () => {
  const member = await prisma.user.create({
    data: {
      email: `member-${crypto.randomUUID()}@example.com`,
      password: "fixture",
    },
  });
  const admin = await prisma.user.create({
    data: {
      email: `admin-${crypto.randomUUID()}@example.com`,
      password: "fixture",
      role: "ADMIN",
    },
  });
  const grant = async (id: number) => {
    const token = await jwtPlugin.decorator.jwt.sign({
      sub: String(id),
      tv: 0,
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    return app.handle(
      new Request("http://example.com/admin/credits/grant", {
        method: "POST",
        headers: {
          cookie: `auth=${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          userId: member.id,
          amount: "250",
          note: "fixture",
        }),
      }),
    );
  };
  expect((await grant(member.id)).status).toBe(403);
  expect((await grant(admin.id)).status).toBe(200);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).credits,
  ).toBe(250n);
  const rows = await prisma.creditLedger.findMany({
    where: { userId: member.id },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.type).toBe("GRANT");
  expect(
    (
      await app.handle(
        new Request("http://example.com/payments/onramp", { method: "POST" }),
      )
    ).status,
  ).toBe(404);
});

test("money JSON strings preserve values above Number precision and ledger ownership", async () => {
  const user = await prisma.user.create({
    data: {
      email: `money-${crypto.randomUUID()}@example.com`,
      password: "fixture",
      role: "ADMIN",
    },
  });
  const token = await jwtPlugin.decorator.jwt.sign({
    sub: String(user.id),
    tv: 0,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const headers = {
    cookie: `auth=${token}`,
    "content-type": "application/json",
  };
  const response = await app.handle(
    new Request("http://example.com/admin/credits/grant", {
      method: "POST",
      headers,
      body: JSON.stringify({
        userId: user.id,
        amount: "9007199254740993",
        note: "Fixture large integer",
      }),
    }),
  );
  expect(response.status).toBe(200);
  expect((await response.json()).credits).toBe("9007199254740993");
  const ledger = await app.handle(
    new Request("http://example.com/credits/ledger", { headers }),
  );
  const rows = await ledger.json();
  expect(rows.entries).toHaveLength(1);
  expect(rows.entries[0].amountMicros).toBe("9007199254740993");
  const sum = await prisma.creditLedger.aggregate({
    where: { userId: user.id },
    _sum: { amountMicros: true },
  });
  expect(sum._sum.amountMicros).toBe(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).credits,
  );
});
