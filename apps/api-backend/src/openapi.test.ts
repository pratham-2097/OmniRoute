import { expect, test } from "bun:test";
const { createApp: createGateway } = await import("./app");
const { createApp: createAdmin } =
  await import("../../primary-backend/src/app");
test("both generated specs contain runtime request schemas and hide internal paths", async () => {
  for (const [app, path] of [
    [createGateway(true), "/v1/chat/completions"],
    [createAdmin(true), "/api-keys/"],
  ] as const) {
    const response = await app.handle(
      new Request("http://example.com/openapi/json"),
    );
    expect(response.status).toBe(200);
    const spec = (await response.json()) as {
      paths: Record<string, { post?: { requestBody?: unknown } }>;
    };
    const route = spec.paths[path] ?? spec.paths[path.replace(/\/$/, "")];
    expect(route?.post?.requestBody).toBeDefined();
    expect(
      Object.keys(spec.paths).some(
        (value) =>
          value.startsWith("/internal/") || value.startsWith("/hooks/"),
      ),
    ).toBe(false);
  }
});

test("OpenAPI configuration is explicit per app and independent of cached imports", async () => {
  for (const create of [createAdmin, createGateway]) {
    const disabled = create(false);
    const enabled = create(true);
    expect(
      (await disabled.handle(new Request("http://example.com/openapi/json")))
        .status,
    ).toBe(404);
    expect(
      (await enabled.handle(new Request("http://example.com/openapi/json")))
        .status,
    ).toBe(200);
  }
});
