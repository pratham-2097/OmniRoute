import { expect, test } from "bun:test";
import {
  mockUpstream,
  sseResponse,
} from "../../../../packages/testkit/src/mock-upstream";
import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { GatewayRequest, UpstreamTarget } from "./types";
const adapter = new OpenAICompatibleAdapter();
const timeouts = { firstByteMs: 1000, idleMs: 1000, totalMs: 5000 };
function fixture(
  url: string,
  stream = false,
  includeUsage = false,
): { req: GatewayRequest; target: UpstreamTarget } {
  const body = {
    model: "fixture-model",
    messages: [{ role: "user", content: "hello" }],
    stream,
    stream_options: { include_usage: includeUsage },
    extra_fixture: "preserved",
  };
  return {
    req: {
      requestId: "fixture-request",
      endpoint: "/v1/chat/completions",
      clientFormat: "OPENAI_CHAT",
      rawBody: new TextEncoder().encode(JSON.stringify(body)).buffer,
      json: body,
      headers: new Headers({
        authorization: "Bearer fixture-omni-key",
        cookie: "fixture-cookie",
        connection: "x-hop",
        "x-hop": "private",
        "x-omniroute-private": "private",
      }),
      stream,
      signal: new AbortController().signal,
    },
    target: {
      mappingId: 1,
      providerId: 1,
      providerSlug: "fixture",
      kind: "OPENAI_COMPATIBLE",
      baseUrl: url,
      upstreamModelId: "upstream-model",
      credential: { id: "fixture-credential", secret: "fixture-provider-key" },
      prices: {
        inputMicrosPerMTok: 50000n,
        outputMicrosPerMTok: 100000n,
        cacheReadMicrosPerMTok: null,
        cacheWriteMicrosPerMTok: null,
      },
    },
  };
}
test("JSON responses preserve body, request fields and swap only upstream auth", async () => {
  const json = {
    choices: [{ message: { content: "hello" } }],
    usage: {
      prompt_tokens: 10,
      completion_tokens: 4,
      prompt_tokens_details: { cached_tokens: 3 },
    },
  };
  const mock = mockUpstream([Response.json(json)]);
  try {
    const { req, target } = fixture(mock.url);
    const result = await adapter.send(req, target, timeouts);
    expect(result.kind).toBe("json");
    if (result.kind !== "json") throw new Error("Expected JSON");
    expect(result.body).toEqual(json);
    expect(result.usage.inputTokens).toBe(7);
    const received = mock.requests[0]!;
    expect(received.path).toBe("/chat/completions");
    expect(received.headers.get("authorization")).toBe(
      "Bearer fixture-provider-key",
    );
    expect(received.headers.get("accept-encoding")).toBe("identity");
    expect(received.headers.get("cookie")).toBeNull();
    expect(received.headers.get("x-hop")).toBeNull();
    expect(received.headers.get("x-omniroute-private")).toBeNull();
    expect(
      JSON.parse(new TextDecoder().decode(received.body)).extra_fixture,
    ).toBe("preserved");
  } finally {
    mock.stop();
  }
});
const choice =
  'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call-fixture","type":"function","function":{"name":"echo","arguments":"{\\"x\\":"}}]}}]}\r\n\r\n';
const usage =
  'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n\n';
test("stream choices/tool deltas stay unchanged while injected usage is hidden", async () => {
  const mock = mockUpstream([
    sseResponse(choice + usage + "data: [DONE]\n\n", 1),
  ]);
  try {
    const { req, target } = fixture(mock.url, true);
    const result = await adapter.send(req, target, timeouts);
    if (result.kind !== "translated") throw new Error("Expected stream");
    expect(await result.response.text()).toBe(choice + "data: [DONE]\n\n");
    expect(await result.usage).toMatchObject({
      inputTokens: 12,
      outputTokens: 3,
      estimated: false,
    });
    const sent = JSON.parse(new TextDecoder().decode(mock.requests[0]!.body));
    expect(sent.stream_options.include_usage).toBe(true);
  } finally {
    mock.stop();
  }
});
test("client-requested usage is retained and absent usage is marked estimated", async () => {
  const mock = mockUpstream([
    sseResponse(choice + usage + "data: [DONE]\n\n"),
    sseResponse(choice + "data: [DONE]\n\n"),
  ]);
  try {
    let input = fixture(mock.url, true, true);
    let result = await adapter.send(input.req, input.target, timeouts);
    if (result.kind !== "translated") throw new Error("Expected stream");
    expect(await result.response.text()).toContain(usage);
    input = fixture(mock.url, true);
    result = await adapter.send(input.req, input.target, timeouts);
    if (result.kind !== "translated") throw new Error("Expected stream");
    await result.response.text();
    expect((await result.usage).estimated).toBe(true);
  } finally {
    mock.stop();
  }
});
test("upstream errors preserve status, body and retry metadata", async () => {
  const mock = mockUpstream([
    new Response("fixture upstream error", {
      status: 429,
      headers: {
        "retry-after": "10",
        "request-id": "fixture-id",
        "set-cookie": "private",
      },
    }),
  ]);
  try {
    const { req, target } = fixture(mock.url);
    const result = await adapter.send(req, target, timeouts);
    if (result.kind !== "passthrough")
      throw new Error("Expected error passthrough");
    expect(result.response.status).toBe(429);
    expect(await result.response.text()).toBe("fixture upstream error");
    expect(result.response.headers.get("retry-after")).toBe("10");
    expect(result.response.headers.get("set-cookie")).toBeNull();
  } finally {
    mock.stop();
  }
});
