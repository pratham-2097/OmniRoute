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
  const { encrypt } = await import("shared");
  const conversation = await prisma.conversation.create({
    data: {
      userId: a.user.id,
      apiKeyId: (
        await prisma.apiKey.findFirstOrThrow({ where: { userId: a.user.id } })
      ).id,
      endpoint: "/v1/chat/completions",
      clientFormat: "OPENAI_CHAT",
      requestedModel: a.model.slug,
      stream: false,
      status: "OK",
      httpStatus: 200,
      latencyMs: 1,
      recording: {
        create: {
          ...(await encrypt(
            new TextEncoder().encode(
              JSON.stringify({ message: "fixture-private-recording" }),
            ),
          )),
          redacted: true,
          expiresAt: new Date(Date.now() + 60000),
        },
      },
    },
  });
  const exported = await DataService.export(a.user.id);
  expect(
    exported.conversations.some(
      (r) => r.id === conversation.id && r.recording !== null,
    ),
  ).toBe(true);
  expect(JSON.stringify(await DataService.export(b.user.id))).not.toContain(
    "fixture-private-recording",
  );
  expect(exported.ledger.every((r) => r.userId === a.user.id)).toBe(true);
  expect(exported.ledger.some((r) => r.userId === b.user.id)).toBe(false);
  const { app } = await import("../../app");
  const { jwtPlugin } = await import("../../middleware");
  const token = await jwtPlugin.decorator.jwt.sign({
    sub: String(a.user.id),
    tv: 0,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const denied = await app.handle(
    new Request("https://example.com/me/data", {
      method: "DELETE",
      headers: { cookie: "auth=" + token, "content-type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    }),
  );
  expect(denied.status).toBe(403);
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
