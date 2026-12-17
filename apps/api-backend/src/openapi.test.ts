import { expect, test } from "bun:test";
process.env.OPENAPI_PUBLIC = "true";
const { app: gateway } = await import("./app");
const { app: admin } = await import("../../primary-backend/src/app");
test("both generated specs contain runtime request schemas and hide internal paths", async () => {
  for (const [app, path] of [
    [gateway, "/v1/chat/completions"],
    [admin, "/api-keys/"],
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
