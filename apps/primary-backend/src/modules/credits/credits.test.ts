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
          amount: 250,
          note: "fixture",
        }),
      }),
    );
  };
  expect((await grant(member.id)).status).toBe(403);
  expect((await grant(admin.id)).status).toBe(200);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: member.id } })).credits,
  ).toBe(1250);
  const rows = await prisma.onrampTransaction.findMany({
    where: { userId: member.id },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.status).toBe("completed");
  expect(
    (
      await app.handle(
        new Request("http://example.com/payments/onramp", { method: "POST" }),
      )
    ).status,
  ).toBe(404);
});
