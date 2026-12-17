import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import { validateBaseUrl } from "./base-url";
import { refreshLocal } from "./local";
import { clearCatalogCache } from "../../../../api-backend/src/routing/resolve-model";
useFixtureKeys();
const { app } = await import("../../../../api-backend/src/app");
test("private URLs require local preset and metadata remains blocked", async () => {
  for (const url of ["http://localhost", "http://169.254.169.254"])
    await expect(validateBaseUrl(url, false)).rejects.toThrow();
  await expect(
    validateBaseUrl("http://169.254.169.254", true),
  ).rejects.toThrow();
});
test("local preset refresh serves chat with no upstream Authorization", async () => {
  let auth: string | null = "unset";
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      if (new URL(req.url).pathname.endsWith("/models"))
        return Response.json({
          data: [{ id: "fixture-local", capabilities: [] }],
        });
      auth = req.headers.get("authorization");
      return Response.json({
        choices: [{ message: { content: "fixture" } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    },
  });
  try {
    const f = await gatewayFixture(server.url.toString());
    const p = await prisma.provider.upsert({
      where: { slug: "ollama" },
      create: {
        slug: "ollama",
        name: "local",
        website: "https://ollama.com",
        baseUrl: server.url + "v1",
        kind: "OPENAI_COMPATIBLE",
        apiFormat: "OPENAI_CHAT",
        freeTier: { kind: "local" },
      },
      update: { baseUrl: server.url + "v1", freeTier: { kind: "local" } },
    });
    await refreshLocal(p.id);
    clearCatalogCache();
    const response = await app.handle(
      new Request("https://example.com/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: "Bearer " + f.key,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: "ollama/fixture-local",
          messages: [{ role: "user", content: "fixture" }],
          max_tokens: 2,
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(auth).toBeNull();
  } finally {
    server.stop();
  }
});
