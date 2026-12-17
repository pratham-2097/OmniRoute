import { expect, test } from "bun:test";
import { prisma } from "../../packages/db";
import {
  gatewayFixture,
  providerFixture,
  useFixtureKeys,
} from "../../packages/testkit/src/gateway";
import {
  mockUpstream,
  sseResponse,
} from "../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "../../apps/api-backend/src/routing/resolve-model";
useFixtureKeys();
process.env.OPENAPI_PUBLIC = "true";
process.env.COOKIE_SECURE = "true";
const { app: admin } = await import("../../apps/primary-backend/src/app");
const { app: gateway } = await import("../../apps/api-backend/src/app");
const jsonReply = () =>
  Response.json({
    id: "fixture",
    choices: [
      {
        message: { role: "assistant", content: "fixture answer" },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5 },
  });
const streamReply = () =>
  sseResponse(
    'data: {"choices":[{"delta":{"content":"fixture answer"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":5}}\n\ndata: [DONE]\n\n',
  );

test("one key spans four providers, streaming, fallback, billing, recordings and retained history", async () => {
  const mocks = [
    mockUpstream([jsonReply(), streamReply()]),
    mockUpstream([
      Response.json({
        id: "fixture",
        type: "message",
        content: [{ type: "text", text: "fixture answer" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 5 },
      }),
      sseResponse(
        'event: message_start\ndata: {"type":"message_start","message":{"id":"fixture","model":"fixture","usage":{"input_tokens":10,"output_tokens":0}}}\n\nevent: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\nevent: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"fixture answer"}}\n\nevent: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n',
      ),
    ]),
    mockUpstream([jsonReply(), streamReply()]),
    mockUpstream([jsonReply(), streamReply()]),
  ];
  const failing = mockUpstream([
    new Response("fixture unavailable", { status: 503 }),
    new Response("fixture unavailable", { status: 503 }),
  ]);
  try {
    const email = `parity-${crypto.randomUUID()}@example.com`;
    const password = "fixture-parity-password";
    let cookie = "";
    const callAdmin = (path: string, method = "GET", body?: unknown) =>
      admin.handle(
        new Request(`https://example.com${path}`, {
          method,
          headers: { cookie, "content-type": "application/json" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      );
    const signup = await callAdmin("/auth/sign-up", "POST", {
      email,
      password,
    });
    expect(signup.status).toBe(200);
    const userId = Number((await signup.json()).id);
    const signin = await callAdmin("/auth/sign-in", "POST", {
      email,
      password,
    });
    expect(signin.status).toBe(200);
    const setCookie = signin.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Secure/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    cookie = setCookie.split(";")[0]!;
    await prisma.user.update({
      where: { id: userId },
      data: { role: "ADMIN" },
    });
    expect(
      (
        await callAdmin("/admin/credits/grant", "POST", {
          userId,
          amount: "10000000",
          note: "Parity fixture funding",
        })
      ).status,
    ).toBe(200);
    const created = await callAdmin("/api-keys/", "POST", { name: "parity" });
    expect(created.status).toBe(200);
    const { id, apiKey } = await created.json();
    const keyId = Number(id);
    expect(
      (
        await callAdmin(`/api-keys/${id}`, "PATCH", {
          recordingEnabled: true,
          recordingTtlHours: 1,
        })
      ).status,
    ).toBe(200);
    const fixtures = [];
    const kinds = ["OPENAI", "ANTHROPIC", "GEMINI", "MISTRAL"] as const;
    for (let i = 0; i < mocks.length; i++)
      fixtures.push(await gatewayFixture(mocks[i]!.url, kinds[i]!));
    await providerFixture(
      fixtures[0]!.model.id,
      failing.url,
      "OPENAI_COMPATIBLE",
      0,
    );
    clearCatalogCache();
    const chat = (model: string, stream: boolean) =>
      gateway.handle(
        new Request("https://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model,
            stream,
            max_tokens: 10,
            messages: [{ role: "user", content: "fixture parity prompt" }],
          }),
        }),
      );
    for (const fixture of fixtures) {
      for (const stream of [false, true]) {
        const result = await chat(fixture.model.slug, stream);
        expect(result.status).toBe(200);
        expect(await result.text()).toContain("fixture answer");
        const requestId = result.headers.get("x-omniroute-request-id")!;
        for (let tries = 0; tries < 100; tries++) {
          if (
            await prisma.conversation.findUnique({ where: { id: requestId } })
          )
            break;
          await Bun.sleep(10);
        }
        const row = await prisma.conversation.findUniqueOrThrow({
          where: { id: requestId },
        });
        expect(row).toMatchObject({
          inputTokenCount: 10,
          outputTokenCount: 5,
          costMicros: 1n,
          status: "OK",
          stream,
        });
        expect(
          (await callAdmin(`/usage/conversations/${requestId}`)).status,
        ).toBe(200);
        expect(
          JSON.stringify(
            await (await callAdmin(`/usage/conversations/${requestId}`)).json(),
          ),
        ).toContain("fixture parity prompt");
      }
    }
    expect(failing.requests).toHaveLength(2);
    expect(
      await prisma.conversation.count({
        where: { apiKeyId: keyId, attempts: 2 },
      }),
    ).toBe(2);
    for (const mock of mocks) expect(mock.requests).toHaveLength(2);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    expect(owner.credits).toBe(9999992n);
    const ledger = await prisma.creditLedger.findMany({ where: { userId } });
    expect(ledger.reduce((sum, row) => sum + row.amountMicros, 0n)).toBe(
      owner.credits,
    );
    expect(
      (await prisma.apiKey.findUniqueOrThrow({ where: { id: keyId } }))
        .creditsConsumed,
    ).toBe(8n);
    expect((await callAdmin(`/api-keys/${id}`, "DELETE")).status).toBe(200);
    expect((await chat(fixtures[0]!.model.slug, false)).status).toBe(401);
    const history = await (
      await callAdmin(`/usage/conversations?apiKeyId=${id}`)
    ).json();
    expect(history.conversations).toHaveLength(8);
    expect(
      (await prisma.apiKey.findUniqueOrThrow({ where: { id: keyId } }))
        .creditsConsumed,
    ).toBe(8n);
    for (const app of [admin, gateway]) {
      const schema = await app.handle(
        new Request("https://example.com/openapi/json"),
      );
      expect(schema.status).toBe(200);
      expect(Object.keys((await schema.json()).paths).length).toBeGreaterThan(
        0,
      );
    }
  } finally {
    for (const mock of [...mocks, failing]) mock.stop();
  }
}, 15000);
