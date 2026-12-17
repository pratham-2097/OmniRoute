import { clearCatalogCache } from "../../routing/resolve-model";
import { expect, test } from "bun:test";
import {
  mockUpstream,
  sseResponse,
} from "../../../../../packages/testkit/src/mock-upstream";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
useFixtureKeys();
const { app } = await import("../../app");
test("authenticated chat route forwards JSON and streaming requests to the mock", async () => {
  const mock = mockUpstream([
    Response.json({
      choices: [{ message: { role: "assistant", content: "mock hello" } }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    }),
    sseResponse(
      'data: {"choices":[{"delta":{"content":"mock hello"}}]}\n\ndata: [DONE]\n\n',
    ),
  ]);
  try {
    const fixture = await gatewayFixture(mock.url);
    clearCatalogCache();
    const call = (stream: boolean) =>
      app.handle(
        new Request("http://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer ${fixture.key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: fixture.model.slug,
            messages: [{ role: "user", content: "hello" }],
            stream,
            fixture_extra: 42,
          }),
        }),
      );
    const json = await call(false);
    expect(json.status).toBe(200);
    expect(await json.text()).toContain("mock hello");
    const stream = await call(true);
    expect(stream.status).toBe(200);
    expect(await stream.text()).toContain("[DONE]");
    expect(mock.requests[0]?.headers.get("authorization")).toBe(
      `Bearer ${fixture.secret}`,
    );
    expect(new TextDecoder().decode(mock.requests[0]!.body)).toContain(
      '"fixture_extra":42',
    );
  } finally {
    mock.stop();
  }
});
test("chat validation errors are 400 and Claude Code never reaches this translation path", async () => {
  const mock = mockUpstream([]);
  try {
    const fixture = await gatewayFixture(mock.url);
    clearCatalogCache();
    const headers = {
      authorization: `Bearer ${fixture.key}`,
      "content-type": "application/json",
    };
    const invalid = await app.handle(
      new Request("http://example.com/v1/chat/completions", {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: [] }),
      }),
    );
    expect(invalid.status).toBe(400);
    const claude = await app.handle(
      new Request("http://example.com/v1/chat/completions", {
        method: "POST",
        headers: { ...headers, "x-claude-code-session-id": "fixture" },
        body: JSON.stringify({ model: fixture.model.slug, messages: [] }),
      }),
    );
    expect(claude.status).toBe(400);
    expect(mock.requests).toHaveLength(0);
  } finally {
    mock.stop();
  }
});
