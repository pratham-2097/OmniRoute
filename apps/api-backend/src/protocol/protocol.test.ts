import { expect, test } from "bun:test";
import { detectClient } from "./detect-client";
import { upstreamHeaders, clientHeaders } from "./headers";
import { assertNoBodyMutation, isAnthropicPassthrough } from "./rules";
test("client detection handles launcher hints, native identities and missing optional hints", () => {
  for (const [headers, expected] of [
    [{}, "UNKNOWN"],
    [{ "x-omniroute-client": "sdk" }, "SDK"],
    [{ "x-omniroute-client": "pi" }, "PI"],
    [{ "x-omniroute-client": "codex" }, "CODEX"],
    [{ originator: "codex_cli_rs" }, "CODEX"],
    [{ "user-agent": "codex_cli_rs/1.0" }, "CODEX"],
    [{ "user-agent": "claude-cli/1.0" }, "CLAUDE_CODE"],
    [{ "x-claude-code-session-id": "fixture" }, "CLAUDE_CODE"],
    [
      { "x-claude-code-agent-id": "fixture", "x-omniroute-client": "codex" },
      "CLAUDE_CODE",
    ],
  ] as const)
    expect(detectClient(new Headers(headers))).toBe(expected);
});
test("request sanitizer strips credentials and hop headers without changing Anthropic values", () => {
  const source = new Headers({
    "anthropic-beta": "a,b",
    "anthropic-version": "2023-06-01",
    "cache-control": "no-cache",
    authorization: "Bearer fixture",
    "x-api-key": "fixture",
    cookie: "fixture",
    "content-length": "1",
    connection: "x-remove",
    "x-remove": "fixture",
    "accept-encoding": "gzip",
    "x-omniroute-client": "codex",
    "x-omniroute-secret": "fixture",
    "x-claude-code-session-id": "fixture",
  });
  source.append("anthropic-beta", "future-beta");
  for (const name of [
    "keep-alive",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "host",
  ])
    source.set(name, "fixture");
  const result = upstreamHeaders(source);
  expect(result.get("anthropic-beta")).toBe(source.get("anthropic-beta"));
  expect(result.get("anthropic-version")).toBe(source.get("anthropic-version"));
  expect(result.get("x-claude-code-session-id")).toBe("fixture");
  expect(result.get("accept-encoding")).toBe("identity");
  for (const name of [
    "authorization",
    "x-api-key",
    "cookie",
    "content-length",
    "connection",
    "x-remove",
    "keep-alive",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "host",
    "x-omniroute-client",
    "x-omniroute-secret",
  ])
    expect(result.has(name)).toBe(false);
  expect(source.has("authorization")).toBe(true);
});
test("response sanitizer preserves errors and rate headers while stripping encoding and transport metadata", () => {
  const source = new Headers({
    "retry-after": "60",
    "request-id": "fixture",
    "anthropic-ratelimit-requests-remaining": "0",
    "content-encoding": "gzip",
    "content-length": "100",
    "transfer-encoding": "chunked",
    "set-cookie": "fixture",
    connection: "x-remove",
    "x-remove": "fixture",
  });
  const result = clientHeaders(source);
  for (const name of [
    "retry-after",
    "request-id",
    "anthropic-ratelimit-requests-remaining",
  ])
    expect(result.get(name)).toBe(source.get(name));
  for (const name of [
    "connection",
    "x-remove",
    "content-encoding",
    "content-length",
    "transfer-encoding",
    "set-cookie",
  ])
    expect(result.has(name)).toBe(false);
});
test("native Messages and count_tokens preserve body bytes including whitespace", async () => {
  expect(
    isAnthropicPassthrough("/v1/messages?beta=true", { kind: "ANTHROPIC" }),
  ).toBe(true);
  expect(
    isAnthropicPassthrough("/v1/messages/count_tokens", { kind: "ANTHROPIC" }),
  ).toBe(true);
  expect(
    isAnthropicPassthrough("/v1/chat/completions", { kind: "ANTHROPIC" }),
  ).toBe(false);
  expect(isAnthropicPassthrough("/v1/messages", { kind: "OPENAI" })).toBe(
    false,
  );
  const bytes = new TextEncoder().encode(
    '{ "system": [{"text":"fixture","cache_control":{"type":"ephemeral"}}] }',
  ).buffer;
  await assertNoBodyMutation(bytes, bytes.slice(0));
  await expect(
    assertNoBodyMutation(bytes, new TextEncoder().encode("{}").buffer),
  ).rejects.toThrow("mutation");
});
