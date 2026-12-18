import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import {
  mockUpstream,
  sseResponse,
} from "../../../../../packages/testkit/src/mock-upstream";
import { clearCatalogCache } from "../../routing/resolve-model";
useFixtureKeys();
const { app } = await import("../../app");
test("native Messages preserves bytes, beta headers, error bodies and streams while billing cache usage", async () => {
  const json = {
    id: "fixture",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text: "hello" }],
    usage: {
      input_tokens: 10,
      output_tokens: 5,
      cache_read_input_tokens: 20,
      cache_creation_input_tokens: 30,
    },
  };
  const sse =
    "event: message_start\ndata: " +
    JSON.stringify({ type: "message_start", message: { usage: json.usage } }) +
    '\n\nevent: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":5}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n';
  const error =
    '{ "type": "error", "error": {"type":"invalid_request_error","message":"fixture"} }';
  const mock = mockUpstream([
    Response.json(json),
    sseResponse(sse),
    new Response(error, {
      status: 400,
      headers: { "retry-after": "60", "request-id": "fixture-error" },
    }),
  ]);
  try {
    const f = await gatewayFixture(mock.url, "ANTHROPIC");
    await prisma.modelProviderMapping.updateMany({
      where: { modelId: f.model.id },
      data: {
        upstreamModelId: f.model.slug,
        cacheReadPriceMicrosPerMTok: 1000000n,
        cacheWritePriceMicrosPerMTok: 1000000n,
      },
    });
    clearCatalogCache();
    const call = (stream: boolean) => {
      const bytes =
        '{ "model": "' +
        f.model.slug +
        '", "system": [{"type":"text","text":"fixture","cache_control":{"type":"ephemeral"}}], "messages": [{"role":"user","content":"hello"}], "max_tokens":32, "stream":' +
        stream +
        " }";
      return {
        bytes,
        response: app.handle(
          new Request("https://example.com/v1/messages", {
            method: "POST",
            headers: {
              "x-api-key": f.key,
              "anthropic-beta": "a,b",
              "anthropic-version": "2023-06-01",
              "x-claude-code-session-id": "fixture",
            },
            body: bytes,
          }),
        ),
      };
    };
    const first = call(false),
      response = await first.response;
    expect(response.status).toBe(200);
    await response.text();
    expect(Buffer.from(mock.requests[0]!.body).toString()).toBe(first.bytes);
    expect(mock.requests[0]!.headers.get("anthropic-beta")).toBe("a,b");
    expect(mock.requests[0]!.headers.get("anthropic-version")).toBe(
      "2023-06-01",
    );
    expect(mock.requests[0]!.headers.get("x-api-key")).toBe(f.secret);
    const row = await prisma.conversation.findUniqueOrThrow({
      where: { id: response.headers.get("x-omniroute-request-id")! },
    });
    expect(row.cacheReadTokens).toBe(20);
    expect(row.cacheWriteTokens).toBe(30);
    expect(row.costMicros).toBe(51n);
    const streaming = await call(true).response;
    expect(streaming.status).toBe(200);
    expect(await streaming.text()).toBe(sse);
    const failed = await call(false).response;
    expect(failed.status).toBe(400);
    expect(await failed.text()).toBe(error);
    expect(failed.headers.get("retry-after")).toBe("60");
    expect(failed.headers.get("request-id")).toBe("fixture-error");
  } finally {
    mock.stop();
  }
});
