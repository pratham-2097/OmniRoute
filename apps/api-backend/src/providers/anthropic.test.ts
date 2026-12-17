import { clearCatalogCache } from "../routing/resolve-model";
import { expect, test } from "bun:test";
import input from "../../../../packages/testkit/fixtures/anthropic/request-openai.json";
import expected from "../../../../packages/testkit/fixtures/anthropic/request-anthropic.json";
import output from "../../../../packages/testkit/fixtures/anthropic/response.json";
import {
  mockUpstream,
  sseResponse,
} from "../../../../packages/testkit/src/mock-upstream";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../packages/testkit/src/gateway";
import { toAnthropic } from "../translate/openai-to-anthropic";
import { SSEParser } from "../stream/sse";
import { AnthropicAdapter } from "./anthropic";
import type { GatewayRequest, UpstreamTarget } from "./types";
useFixtureKeys();
const adapter = new AnthropicAdapter();
const timeouts = { firstByteMs: 1000, idleMs: 1000, totalMs: 5000 };
function fixture(url: string, stream = false) {
  const json = {
    ...input,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
  };
  const req: GatewayRequest = {
    requestId: "fixture",
    endpoint: "/v1/chat/completions",
    clientFormat: "OPENAI_CHAT",
    rawBody: new TextEncoder().encode(JSON.stringify(json)).buffer,
    json,
    headers: new Headers({ authorization: "Bearer fixture-omni" }),
    stream,
    signal: new AbortController().signal,
  };
  const target: UpstreamTarget = {
    mappingId: 1,
    providerId: 1,
    providerSlug: "fixture",
    kind: "ANTHROPIC",
    baseUrl: url,
    upstreamModelId: "claude-fixture",
    credential: { id: "fixture", secret: "fixture-anthropic-key" },
    prices: {
      inputMicrosPerMTok: 50000n,
      outputMicrosPerMTok: 100000n,
      cacheReadMicrosPerMTok: 10000n,
      cacheWriteMicrosPerMTok: 75000n,
    },
  };
  return { req, target };
}
test("golden tool conversation translates without changing the source object", () => {
  const before = JSON.stringify(input);
  expect(toAnthropic(input, "claude-fixture", 4096)).toEqual(expected);
  expect(JSON.stringify(input)).toBe(before);
  expect(
    toAnthropic({ ...input, tool_choice: "required" }, "fixture", 42)
      .tool_choice,
  ).toEqual({ type: "any" });
  expect(
    toAnthropic({ ...input, tool_choice: "none" }, "fixture", 42).tool_choice,
  ).toEqual({ type: "none" });
  expect(
    toAnthropic(
      {
        ...input,
        tool_choice: { type: "function", function: { name: "weather" } },
        parallel_tool_calls: false,
      },
      "fixture",
      42,
    ).tool_choice,
  ).toEqual({ type: "tool", name: "weather", disable_parallel_tool_use: true });
  expect(
    toAnthropic({ ...input, max_tokens: 12 }, "fixture", 42).max_tokens,
  ).toBe(12);
});
test("Anthropic JSON response becomes OpenAI tools/text with normalized cache usage", async () => {
  const mock = mockUpstream([Response.json(output)]);
  try {
    const { req, target } = fixture(mock.url);
    const result = await adapter.send(req, target, timeouts);
    if (result.kind !== "json") throw new Error("Expected JSON");
    expect(result.usage).toEqual({
      inputTokens: 5,
      outputTokens: 7,
      cacheReadTokens: 3,
      cacheWriteTokens: 2,
      reasoningTokens: 0,
      estimated: false,
    });
    expect(result.body).toMatchObject({
      choices: [
        {
          message: {
            role: "assistant",
            content: "Checking.",
            tool_calls: [
              {
                id: "call-weather",
                function: { name: "weather", arguments: '{"city":"Paris"}' },
              },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 7, total_tokens: 17 },
    });
    expect(mock.requests[0]?.path).toBe("/v1/messages");
    expect(mock.requests[0]?.headers.get("x-api-key")).toBe(
      "fixture-anthropic-key",
    );
    expect(mock.requests[0]?.headers.get("authorization")).toBeNull();
    expect(mock.requests[0]?.headers.get("anthropic-version")).toBe(
      "2023-06-01",
    );
    expect(
      JSON.parse(new TextDecoder().decode(mock.requests[0]!.body)),
    ).toEqual(expected);
  } finally {
    mock.stop();
  }
});
test("golden SSE maps sparse content blocks to sequential tool indices and correct usage", async () => {
  const text = await Bun.file(
    new URL(
      "../../../../packages/testkit/fixtures/anthropic/tool-stream.sse",
      import.meta.url,
    ),
  ).text();
  const mock = mockUpstream([sseResponse(text, 1)]);
  try {
    const { req, target } = fixture(mock.url, true);
    const result = await adapter.send(req, target, timeouts);
    if (result.kind !== "translated") throw new Error("Expected stream");
    const response = await result.response.text();
    const frames = new SSEParser().push(
      new TextEncoder().encode(response),
      true,
    );
    const chunks = frames
      .filter((frame) => frame.data && frame.data !== "[DONE]")
      .map(
        (frame) =>
          JSON.parse(frame.data) as {
            choices: {
              delta: {
                content?: string;
                tool_calls?: {
                  index: number;
                  function: { name?: string; arguments: string };
                }[];
              };
              finish_reason: string | null;
            }[];
            usage?: unknown;
          },
      );
    const calls = chunks.flatMap((chunk) =>
      chunk.choices.flatMap((choice) => choice.delta.tool_calls ?? []),
    );
    expect(
      calls.filter((call) => call.function.name).map((call) => call.index),
    ).toEqual([0, 1]);
    expect(
      calls
        .filter((call) => call.index === 0)
        .map((call) => call.function.arguments)
        .join(""),
    ).toBe('{"city":"Paris"}');
    expect(
      chunks.some((chunk) => chunk.choices[0]?.finish_reason === "tool_calls"),
    ).toBe(true);
    expect(frames.at(-1)?.data).toBe("[DONE]");
    expect(await result.usage).toEqual({
      inputTokens: 5,
      outputTokens: 7,
      cacheReadTokens: 3,
      cacheWriteTokens: 2,
      reasoningTokens: 0,
      estimated: false,
    });
  } finally {
    mock.stop();
  }
});
test("unsupported audio produces HTTP 400 before contacting Anthropic", async () => {
  const mock = mockUpstream([]);
  try {
    const data = await gatewayFixture(mock.url, "ANTHROPIC");
    clearCatalogCache();
    const { app } = await import("../app");
    const response = await app.handle(
      new Request("http://example.com/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${data.key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: data.model.slug,
          messages: [
            {
              role: "user",
              content: [
                { type: "input_audio", input_audio: { data: "fixture" } },
              ],
            },
          ],
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Only text");
    expect(mock.requests).toHaveLength(0);
  } finally {
    mock.stop();
  }
});
