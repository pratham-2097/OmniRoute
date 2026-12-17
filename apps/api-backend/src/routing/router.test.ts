import { expect, test, spyOn } from "bun:test";
import {
  mockUpstream,
  sseResponse,
} from "../../../../packages/testkit/src/mock-upstream";
import {
  gatewayFixture,
  providerFixture,
  useFixtureKeys,
  fixtureCrypto,
} from "../../../../packages/testkit/src/gateway";
import { prisma } from "db";
import { encrypt } from "shared";
import { route } from "./router";
import { catalog, clearCatalogCache, resolveModel } from "./resolve-model";
import type { GatewayRequest } from "../providers/types";
useFixtureKeys();
const reply = (name: string) =>
  Response.json({
    choices: [{ message: { role: "assistant", content: name } }],
    usage: { prompt_tokens: 1, completion_tokens: 1 },
  });
function request(model: string, stream = false): GatewayRequest {
  const json = {
    model,
    messages: [{ role: "user", content: "hello" }],
    stream,
  };
  return {
    requestId: crypto.randomUUID(),
    endpoint: "/v1/chat/completions",
    clientFormat: "OPENAI_CHAT",
    rawBody: new TextEncoder().encode(JSON.stringify(json)).buffer,
    json,
    headers: new Headers(),
    stream,
    signal: new AbortController().signal,
  };
}
const limits = { firstByteMs: 1000, idleMs: 1000, totalMs: 5000 };
test("priority wins before price and response headers identify the selected provider", async () => {
  const first = mockUpstream([reply("first")]),
    second = mockUpstream([reply("priority")]);
  try {
    const data = await gatewayFixture(first.url);
    const other = await providerFixture(
      data.model.id,
      second.url,
      "OPENAI_COMPATIBLE",
      1,
    );
    clearCatalogCache();
    const result = await route(request(data.model.slug), limits);
    expect(result.attempts).toBe(1);
    expect(await result.response.text()).toContain("priority");
    expect(result.response.headers.get("x-omniroute-provider")).toBe(
      other.provider.slug,
    );
    expect(result.response.headers.get("x-omniroute-model")).toBe(
      data.model.slug,
    );
    expect(first.requests).toHaveLength(0);
  } finally {
    first.stop();
    second.stop();
  }
});
test("disabled mappings and providers are skipped", async () => {
  const first = mockUpstream([]),
    second = mockUpstream([reply("enabled"), reply("enabled")]);
  try {
    const data = await gatewayFixture(first.url);
    await prisma.modelProviderMapping.update({
      where: { id: data.mapping.id },
      data: { priority: 1, enabled: false },
    });
    await providerFixture(data.model.id, second.url);
    clearCatalogCache();
    expect(
      await (await route(request(data.model.slug), limits)).response.text(),
    ).toContain("enabled");
    await prisma.modelProviderMapping.update({
      where: { id: data.mapping.id },
      data: { enabled: true },
    });
    await prisma.provider.update({
      where: { id: data.provider.id },
      data: { enabled: false },
    });
    clearCatalogCache();
    expect(
      (await route(request(data.model.slug), limits)).response.status,
    ).toBe(200);
    expect(first.requests).toHaveLength(0);
  } finally {
    first.stop();
    second.stop();
  }
});
test("lower blended integer price wins a priority tie", async () => {
  const first = mockUpstream([]),
    second = mockUpstream([reply("cheaper")]);
  try {
    const data = await gatewayFixture(first.url);
    await prisma.modelProviderMapping.update({
      where: { id: data.mapping.id },
      data: {
        inputPriceMicrosPerMTok: 1000000n,
        outputPriceMicrosPerMTok: 1000000n,
      },
    });
    await providerFixture(data.model.id, second.url);
    clearCatalogCache();
    expect(
      await (await route(request(data.model.slug), limits)).response.text(),
    ).toContain("cheaper");
    expect(first.requests).toHaveLength(0);
  } finally {
    first.stop();
    second.stop();
  }
});
test("503 before first byte falls back with attempts=2", async () => {
  const first = mockUpstream([
      new Response("fixture unavailable", { status: 503 }),
    ]),
    second = mockUpstream([reply("fallback")]);
  try {
    const data = await gatewayFixture(first.url);
    const other = await providerFixture(
      data.model.id,
      second.url,
      "OPENAI_COMPATIBLE",
      200,
    );
    clearCatalogCache();
    const result = await route(request(data.model.slug), limits);
    expect(result.attempts).toBe(2);
    expect(result.response.status).toBe(200);
    expect(await result.response.text()).toContain("fallback");
    expect(result.response.headers.get("x-omniroute-provider")).toBe(
      other.provider.slug,
    );
    expect(first.requests).toHaveLength(1);
    expect(second.requests).toHaveLength(1);
  } finally {
    first.stop();
    second.stop();
  }
});
test("429 tries the next enabled credential in priority order", async () => {
  const mock = mockUpstream([
    new Response("quota", { status: 429 }),
    reply("next credential"),
  ]);
  try {
    const data = await gatewayFixture(mock.url);
    const secret = "fixture-priority-credential";
    await prisma.providerCredential.create({
      data: {
        providerId: data.provider.id,
        label: "priority fixture",
        priority: 0,
        last4: secret.slice(-4),
        ...(await encrypt(new TextEncoder().encode(secret), fixtureCrypto)),
      },
    });
    clearCatalogCache();
    const result = await route(request(data.model.slug), limits);
    expect(result.attempts).toBe(2);
    expect(await result.response.text()).toContain("next credential");
    expect(
      mock.requests.map((value) => value.headers.get("authorization")),
    ).toEqual([`Bearer ${secret}`, `Bearer ${data.secret}`]);
  } finally {
    mock.stop();
  }
});
test("fatal provider errors pass through without fallback", async () => {
  const first = mockUpstream([
      new Response("fixture invalid request", {
        status: 400,
        headers: { "request-id": "fixture-error" },
      }),
    ]),
    second = mockUpstream([]);
  try {
    const data = await gatewayFixture(first.url);
    await providerFixture(data.model.id, second.url, "OPENAI_COMPATIBLE", 200);
    clearCatalogCache();
    const result = await route(request(data.model.slug), limits);
    expect(result.attempts).toBe(1);
    expect(result.response.status).toBe(400);
    expect(await result.response.text()).toBe("fixture invalid request");
    expect(result.response.headers.get("request-id")).toBe("fixture-error");
    expect(second.requests).toHaveLength(0);
  } finally {
    first.stop();
    second.stop();
  }
});
test("first-byte timeout falls back before returning a stream", async () => {
  const first = mockUpstream([
      new Response(new ReadableStream<Uint8Array>({ start() {} }), {
        headers: { "content-type": "text/event-stream" },
      }),
    ]),
    second = mockUpstream([
      sseResponse(
        'data: {"choices":[{"delta":{"content":"timeout fallback"}}]}\n\ndata: [DONE]\n\n',
      ),
    ]);
  try {
    const data = await gatewayFixture(first.url);
    await providerFixture(data.model.id, second.url, "OPENAI_COMPATIBLE", 200);
    clearCatalogCache();
    const result = await route(request(data.model.slug, true), {
      ...limits,
      firstByteMs: 50,
    });
    expect(result.attempts).toBe(2);
    expect(await result.response.text()).toContain("timeout fallback");
  } finally {
    first.stop();
    second.stop();
  }
});
test("failure after the first client byte does not contact the fallback provider", async () => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = mockUpstream([
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(
                'data: {"choices":[{"delta":{"content":"first"}}]}\n\n',
              ),
            );
            timer = setTimeout(
              () => controller.error(new Error("fixture stream failure")),
              80,
            );
          },
          cancel() {
            clearTimeout(timer);
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    ]),
    second = mockUpstream([]);
  try {
    const data = await gatewayFixture(first.url);
    await providerFixture(data.model.id, second.url, "OPENAI_COMPATIBLE", 200);
    clearCatalogCache();
    const result = await route(request(data.model.slug, true), limits);
    expect(result.attempts).toBe(1);
    const reader = result.response.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain(
      "first",
    );
    let remainder = "";
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        remainder += new TextDecoder().decode(next.value);
      }
    } catch {
      /* Transport errors and EOF without DONE both represent an interrupted stream. */
    }
    expect(remainder).not.toContain("[DONE]");
    expect(second.requests).toHaveLength(0);
  } finally {
    clearTimeout(timer);
    first.stop();
    second.stop();
  }
});
test("slug, alias, upstream-ID precedence and unknown-model 404", async () => {
  const mock = mockUpstream([reply("alias")]);
  try {
    const data = await gatewayFixture(mock.url);
    const alias = `alias-${crypto.randomUUID()}`,
      onlyAlias = `only-${crypto.randomUUID()}`,
      upstream = `upstream-${crypto.randomUUID()}`;
    await prisma.model.update({
      where: { id: data.model.id },
      data: { aliases: [alias, onlyAlias] },
    });
    await prisma.modelProviderMapping.update({
      where: { id: data.mapping.id },
      data: { upstreamModelId: upstream },
    });
    const exact = await prisma.model.create({
      data: {
        companyId: data.model.companyId,
        name: "Exact fixture",
        slug: alias,
      },
    });
    clearCatalogCache();
    const models = await catalog();
    expect(resolveModel(alias, models)?.id).toBe(exact.id);
    expect(resolveModel(onlyAlias, models)?.id).toBe(data.model.id);
    expect(resolveModel(upstream, models)?.id).toBe(data.model.id);
    expect((await route(request(onlyAlias), limits)).response.status).toBe(200);
    const missing = await route(
      request(`missing-${crypto.randomUUID()}`),
      limits,
    );
    expect(missing.response.status).toBe(404);
    expect(
      ((await missing.response.json()) as { error: { code: string } }).error
        .code,
    ).toBe("model_not_found");
  } finally {
    mock.stop();
  }
});
test("catalog cache is reused and refreshes after 30 seconds", async () => {
  clearCatalogCache();
  const original = await catalog();
  const company = await prisma.company.create({
    data: { name: "Cache fixture", website: "https://example.com" },
  });
  const model = await prisma.model.create({
    data: {
      name: "Cache fixture",
      slug: `cache-${crypto.randomUUID()}`,
      companyId: company.id,
    },
  });
  expect(await catalog()).toBe(original);
  const clock = spyOn(Date, "now").mockReturnValue(Date.now() + 30001);
  try {
    expect((await catalog()).some((value) => value.id === model.id)).toBe(true);
  } finally {
    clock.mockRestore();
    clearCatalogCache();
  }
});
