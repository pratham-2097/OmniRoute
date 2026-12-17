import { expect, test } from "bun:test";
import { sharedRedis } from "shared";
import {
  gatewayFixture,
  providerFixture,
} from "../../../../packages/testkit/src/gateway";
import { mockUpstream } from "../../../../packages/testkit/src/mock-upstream";
import { route } from "./router";
import { clearCatalogCache } from "./resolve-model";
import { allowCredential, breakerState, credentialFailed } from "./breaker";
import { retryDelay } from "./retry";
import type { GatewayRequest } from "../providers/types";
function request(model: string): GatewayRequest {
  const json = {
    model,
    messages: [{ role: "user", content: "fixture" }],
    max_tokens: 10,
  };
  return {
    requestId: crypto.randomUUID(),
    endpoint: "/v1/chat/completions",
    clientFormat: "OPENAI_CHAT",
    json,
    rawBody: new TextEncoder().encode(JSON.stringify(json)).buffer,
    headers: new Headers(),
    stream: false,
    signal: new AbortController().signal,
  };
}
const limits = { firstByteMs: 1000, idleMs: 1000, totalMs: 5000 };
const answer = () =>
  Response.json({
    choices: [{ message: { content: "fixture" } }],
    usage: { prompt_tokens: 1, completion_tokens: 1 },
  });
test("five 503s open the credential breaker, one expired-open probe recovers it", async () => {
  const mock = mockUpstream([
    ...Array.from(
      { length: 5 },
      () => new Response("fixture", { status: 503 }),
    ),
    answer(),
  ]);
  try {
    const data = await gatewayFixture(mock.url);
    clearCatalogCache();
    for (let i = 0; i < 5; i++)
      expect(
        (await route(request(data.model.slug), limits)).response.status,
      ).toBe(503);
    expect(await breakerState(data.credential.id)).toBe("open");
    expect((await route(request(data.model.slug), limits)).attempts).toBe(0);
    expect(mock.requests).toHaveLength(5);
    await sharedRedis().set(
      `cb:${data.credential.id}:state`,
      String(Date.now() - 1),
    );
    expect(
      (await route(request(data.model.slug), limits)).response.status,
    ).toBe(200);
    expect(await breakerState(data.credential.id)).toBe("closed");
    expect(mock.requests).toHaveLength(6);
    await sharedRedis().set(`cb:${data.credential.id}:state`, "1");
    const probes = await Promise.all([
      allowCredential(data.credential.id, 30),
      allowCredential(data.credential.id, 30),
    ]);
    expect(probes.filter(Boolean)).toHaveLength(1);
  } finally {
    mock.stop();
  }
});
test("hung headers fall back, 429 cooldown skips credentials and full jitter stays bounded", async () => {
  const hung = mockUpstream([() => new Promise<Response>(() => {})]);
  const healthy = mockUpstream([answer()]);
  try {
    const data = await gatewayFixture(hung.url);
    await providerFixture(data.model.id, healthy.url, "OPENAI_COMPATIBLE", 200);
    clearCatalogCache();
    const result = await route(request(data.model.slug), {
      firstByteMs: 500,
      idleMs: 500,
      totalMs: 2000,
    });
    expect(result.response.status).toBe(200);
    expect(result.attempts).toBe(2);
    await credentialFailed(data.credential.id, 5, 30, "60");
    expect(await allowCredential(data.credential.id, 30)).toBe(false);
    expect(retryDelay(0, () => 0.5)).toBe(100);
    expect(retryDelay(9, () => 0.5)).toBe(1000);
  } finally {
    hung.stop();
    healthy.stop();
  }
});
