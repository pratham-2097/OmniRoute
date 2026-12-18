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
test("Responses preserves function-call stream order and bills completed usage", async () => {
  const bytes = await Bun.file(
    new URL(
      "../../../../../packages/testkit/fixtures/responses/tool-stream.sse",
      import.meta.url,
    ),
  ).text();
  const mock = mockUpstream([sseResponse(bytes)]);
  try {
    const f = await gatewayFixture(mock.url, "OPENAI");
    clearCatalogCache();
    const response = await app.handle(
      new Request("https://example.com/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer " + f.key },
        body: JSON.stringify({
          model: f.model.slug,
          input: [{ role: "user", content: "fixture" }],
          store: false,
          stream: true,
          max_output_tokens: 32,
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(bytes);
    for (let i = 0; i < 100; i++) {
      if (
        await prisma.conversation.findUnique({
          where: { id: response.headers.get("x-omniroute-request-id")! },
        })
      )
        break;
      await Bun.sleep(10);
    }
    const row = await prisma.conversation.findUniqueOrThrow({
      where: { id: response.headers.get("x-omniroute-request-id")! },
    });
    expect(row.inputTokenCount).toBe(10);
    expect(row.outputTokenCount).toBe(5);
    expect(row.costMicros).toBe(1n);
    expect(
      JSON.parse(Buffer.from(mock.requests[0]!.body).toString()).model,
    ).toBe("fixture-upstream-model");
  } finally {
    mock.stop();
  }
});
