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

test("count_tokens is key protected, forwards unchanged and leaves balance unchanged; discovery supports both formats", async () => {
  const mock = mockUpstream([Response.json({ input_tokens: 123 })]);
  try {
    const f = await gatewayFixture(mock.url, "ANTHROPIC");
    await prisma.modelProviderMapping.updateMany({
      where: { modelId: f.model.id },
      data: { upstreamModelId: f.model.slug },
    });
    clearCatalogCache();
    const body = JSON.stringify({
      model: f.model.slug,
      messages: [{ role: "user", content: "fixture" }],
    });
    const call = (key?: string) =>
      app.handle(
        new Request("https://example.com/v1/messages/count_tokens", {
          method: "POST",
          headers: key ? { "x-api-key": key } : {},
          body,
        }),
      );
    expect((await call()).status).toBe(401);
    const balance = (
      await prisma.user.findUniqueOrThrow({ where: { id: f.user.id } })
    ).credits;
    const response = await call(f.key);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ input_tokens: 123 });
    expect(mock.requests[0]!.path).toBe("/v1/messages/count_tokens");
    expect(Buffer.from(mock.requests[0]!.body).toString()).toBe(body);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: f.user.id } }))
        .credits,
    ).toBe(balance);
    const get = (native: boolean) =>
      app.handle(
        new Request("https://example.com/v1/models", {
          headers: {
            "x-api-key": f.key,
            ...(native ? { "anthropic-version": "2023-06-01" } : {}),
          },
        }),
      );
    expect(await (await get(false)).json()).toMatchObject({ object: "list" });
    const models = (await (await get(true)).json()) as {
      has_more: boolean;
      data: { id: string; type: string }[];
    };
    expect(models.has_more).toBe(false);
    expect(
      models.data.some((m) => m.id === f.model.slug && m.type === "model"),
    ).toBe(true);
  } finally {
    mock.stop();
  }
});

test("Claude retries identical bytes with the next Anthropic credential and rejects non-Anthropic models", async () => {
  const { encrypt } = await import("shared");
  const mock = mockUpstream([
    new Response('{"error":{"type":"rate_limit_error","message":"fixture"}}', {
      status: 429,
    }),
    Response.json({
      type: "message",
      content: [],
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
  ]);
  try {
    const f = await gatewayFixture(mock.url, "ANTHROPIC");
    await prisma.modelProviderMapping.updateMany({
      where: { modelId: f.model.id },
      data: { upstreamModelId: f.model.slug },
    });
    await prisma.providerCredential.create({
      data: {
        providerId: f.provider.id,
        label: "second fixture",
        priority: 200,
        last4: "ture",
        ...(await encrypt(new TextEncoder().encode("second-fixture"))),
      },
    });
    clearCatalogCache();
    const bytes = JSON.stringify({
      model: f.model.slug,
      messages: [{ role: "user", content: "fixture" }],
      system: [
        { type: "text", text: "fixture", cache_control: { type: "ephemeral" } },
      ],
      max_tokens: 10,
    });
    const call = (body: string, key: string) =>
      app.handle(
        new Request("https://example.com/v1/messages", {
          method: "POST",
          headers: { "x-api-key": key, "x-claude-code-session-id": "fixture" },
          body,
        }),
      );
    const response = await call(bytes, f.key);
    expect(response.status).toBe(200);
    await response.text();
    expect(mock.requests).toHaveLength(2);
    expect(Buffer.from(mock.requests[0]!.body).toString()).toBe(bytes);
    expect(Buffer.from(mock.requests[1]!.body).toString()).toBe(bytes);
    expect(mock.requests[1]!.headers.get("x-api-key")).toBe("second-fixture");
    const other = await gatewayFixture(mock.url, "OPENAI_COMPATIBLE");
    clearCatalogCache();
    const denied = await call(
      JSON.stringify({ model: other.model.slug, messages: [] }),
      other.key,
    );
    expect(denied.status).toBe(404);
    expect(await denied.text()).toContain("Claude-only");
    expect(mock.requests).toHaveLength(2);
  } finally {
    mock.stop();
  }
});

test("SDK Anthropic tool history translates to OpenAI and back to valid Anthropic SSE", async () => {
  const frames = [
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_fixture",
                type: "function",
                function: { name: "lookup", arguments: '{"q":' },
              },
            ],
          },
        },
      ],
    },
    {
      choices: [
        {
          delta: {
            tool_calls: [{ index: 0, function: { arguments: '"fixture"}' } }],
          },
          finish_reason: "tool_calls",
        },
      ],
    },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } },
  ];
  const sse =
    frames.map((frame) => "data: " + JSON.stringify(frame) + "\n\n").join("") +
    "data: [DONE]\n\n";
  const mock = mockUpstream([sseResponse(sse)]);
  try {
    const f = await gatewayFixture(mock.url, "OPENAI_COMPATIBLE");
    clearCatalogCache();
    const response = await app.handle(
      new Request("https://example.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": f.key, "x-omniroute-client": "sdk" },
        body: JSON.stringify({
          model: f.model.slug,
          stream: true,
          max_tokens: 32,
          tools: [{ name: "lookup", input_schema: { type: "object" } }],
          messages: [
            {
              role: "assistant",
              content: [
                {
                  type: "tool_use",
                  id: "previous",
                  name: "lookup",
                  input: { q: "old" },
                },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "previous",
                  content: "old result",
                },
              ],
            },
          ],
        }),
      }),
    );
    expect(response.status).toBe(200);
    const output = await response.text();
    const events = output
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)));
    expect(events.map((e) => e.type)).toEqual([
      "message_start",
      "content_block_start",
      "content_block_delta",
      "content_block_stop",
      "message_delta",
      "message_stop",
    ]);
    expect(events[1].content_block).toEqual({
      type: "tool_use",
      id: "call_fixture",
      name: "lookup",
      input: {},
    });
    expect(events[2].delta).toEqual({
      type: "input_json_delta",
      partial_json: '{"q":"fixture"}',
    });
    expect(events[4].usage.output_tokens).toBe(5);
    const upstream = JSON.parse(Buffer.from(mock.requests[0]!.body).toString());
    expect(upstream.messages[0].tool_calls[0].function.arguments).toBe(
      '{"q":"old"}',
    );
    expect(upstream.messages[1]).toMatchObject({
      role: "tool",
      tool_call_id: "previous",
      content: "old result",
    });
  } finally {
    mock.stop();
  }
});
