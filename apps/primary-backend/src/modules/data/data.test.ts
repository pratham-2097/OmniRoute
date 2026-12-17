import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import { DataService } from "./service";
useFixtureKeys();
test("exports stay owner scoped and password-confirmed deletion removes readable user data", async () => {
  const a = await gatewayFixture("https://example.com"),
    b = await gatewayFixture("https://example.com");
  await prisma.user.update({
    where: { id: a.user.id },
    data: { password: await Bun.password.hash("fixture-password") },
  });
  const exported = await DataService.export(a.user.id);
  expect(exported.ledger.every((r) => r.userId === a.user.id)).toBe(true);
  expect(exported.ledger.some((r) => r.userId === b.user.id)).toBe(false);
  expect(await DataService.delete(a.user.id, "wrong")).toBe(false);
  expect(await DataService.delete(a.user.id, "fixture-password")).toBe(true);
  expect(await prisma.user.findUnique({ where: { id: a.user.id } })).toBeNull();
  expect(
    await prisma.conversation.count({ where: { userId: a.user.id } }),
  ).toBe(0);
  expect(
    await prisma.requestRecording.count({
      where: { conversation: { userId: a.user.id } },
    }),
  ).toBe(0);
  expect(
    await prisma.user.findUnique({ where: { id: b.user.id } }),
  ).not.toBeNull();
});
