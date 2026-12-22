import { strict as assert } from "node:assert";
if (process.env.NODE_ENV === "production")
  throw Error("Conformance refuses production");
process.env.NODE_ENV = "test";
const { resetDb } = await import("../packages/testkit/src/db");
const { gatewayFixture, useFixtureKeys } =
  await import("../packages/testkit/src/gateway");
useFixtureKeys();
const { prisma } = await import("../packages/db");
const { mockUpstream } = await import("../packages/testkit/src/mock-upstream");
const { clearCatalogCache } =
  await import("../apps/api-backend/src/routing/resolve-model");
const { app } = await import("../apps/api-backend/src/app");
function valid(schema: Record<string, unknown>, value: unknown): boolean {
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return false;
  if (schema.type === "string") return typeof value === "string";
  if (schema.type === "integer")
    return typeof value === "number" && Number.isInteger(value);
  if (schema.type !== "object") throw Error("Unsupported fixture schema type");
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return false;
  const object = value as Record<string, unknown>;
  if (
    Array.isArray(schema.required) &&
    !schema.required.every(
      (key) => typeof key === "string" && Object.hasOwn(object, key),
    )
  )
    return false;
  const properties = schema.properties as
    | Record<string, Record<string, unknown>>
    | undefined;
  return (
    !properties ||
    Object.entries(properties).every(
      ([key, child]) =>
        !Object.hasOwn(object, key) ||
        (child.type === undefined && Array.isArray(child.enum)
          ? child.enum.includes(object[key])
          : valid(child, object[key])),
    )
  );
}
const schema = await Bun.file(
  new URL("./fixture.schema.json", import.meta.url),
).json();
const clientIndex = process.argv.indexOf("--client");
const client = clientIndex < 0 ? undefined : process.argv[clientIndex + 1];
const minimumIndex = process.argv.indexOf("--min-passed");
const minimum = minimumIndex < 0 ? 1 : Number(process.argv[minimumIndex + 1]);
if (!Number.isSafeInteger(minimum) || minimum < 1)
  throw Error("--min-passed must be a positive integer");
let passed = 0,
  skipped = 0,
  failed = 0;
try {
  for await (const path of new Bun.Glob("fixtures/**/*.json").scan(
    new URL(".", import.meta.url).pathname,
  )) {
    const fixture = await Bun.file(new URL(path, import.meta.url)).json();
    if (!valid(schema, fixture))
      throw Error("Invalid conformance fixture: " + path);
    if (client && fixture.client !== client) continue;
    if (fixture.pending) {
      skipped++;
      process.stdout.write(
        "SKIP " + fixture.name + ": " + fixture.pending + "\n",
      );
      continue;
    }
    await resetDb();
    const requestBytes = Buffer.from(fixture.request.bodyBase64, "base64");
    const body = JSON.parse(requestBytes.toString());
    assert.equal(typeof body.model, "string");
    const upstreamBytes = Buffer.from(fixture.upstream.bodyBase64, "base64");
    const mock = mockUpstream([
      new Response(upstreamBytes, {
        status: fixture.upstream.status,
        headers: fixture.upstream.headers,
      }),
    ]);
    try {
      const kind =
        fixture.upstream.kind ??
        (fixture.endpoint.startsWith("/v1/messages")
          ? "ANTHROPIC"
          : fixture.endpoint === "/v1/responses"
            ? "OPENAI"
            : "OPENAI_COMPATIBLE");
      const f = await gatewayFixture(mock.url, kind);
      await prisma.model.update({
        where: { id: f.model.id },
        data: { slug: body.model, aliases: [] },
      });
      await prisma.modelProviderMapping.updateMany({
        where: { modelId: f.model.id },
        data: { upstreamModelId: body.model },
      });
      clearCatalogCache();
      const headers = new Headers(fixture.request.headers);
      headers.set("authorization", "Bearer " + f.key);
      const response = await app.handle(
        new Request("https://example.com" + fixture.endpoint, {
          method: "POST",
          headers,
          body: requestBytes,
        }),
      );
      assert.equal(response.status, fixture.expect.status);
      for (const name of ["retry-after", "request-id"]) {
        if (fixture.upstream.headers[name])
          assert.equal(
            response.headers.get(name),
            fixture.upstream.headers[name],
          );
      }
      const received = new Uint8Array(await response.arrayBuffer());
      const expectedBytes =
        fixture.expect.bodyBase64 === undefined
          ? upstreamBytes
          : Buffer.from(fixture.expect.bodyBase64, "base64");
      assert.deepEqual(received, new Uint8Array(expectedBytes));
      if (fixture.endpoint === "/v1/chat/completions" && body.stream) {
        const forwarded = JSON.parse(
          Buffer.from(mock.requests[0]!.body).toString(),
        );
        assert.equal(forwarded.stream_options?.include_usage, true);
      }
      if (kind === "ANTHROPIC") {
        assert.deepEqual(mock.requests[0]?.body, new Uint8Array(requestBytes));
        for (const name of ["anthropic-beta", "anthropic-version"])
          if (headers.has(name))
            assert.equal(
              mock.requests[0]?.headers.get(name),
              headers.get(name),
            );
      }
      for (let i = 0; i < 100; i++) {
        if (
          await prisma.conversation.findUnique({
            where: { id: response.headers.get("x-omniroute-request-id")! },
          })
        )
          break;
        await Bun.sleep(10);
      }
      if (fixture.expect.costMicros !== undefined) {
        const row = await prisma.conversation.findUniqueOrThrow({
          where: { id: response.headers.get("x-omniroute-request-id")! },
        });
        assert.equal(row.costMicros.toString(), fixture.expect.costMicros);
      }
      passed++;
      process.stdout.write("PASS " + fixture.name + "\n");
    } catch (error) {
      failed++;
      process.stderr.write(
        "FAIL " + fixture.name + ": " + String(error) + "\n",
      );
    } finally {
      mock.stop();
    }
  }
  if (passed < minimum)
    throw Error(
      "Conformance requires at least " +
        minimum +
        " passing fixtures; got " +
        passed,
    );
  process.stdout.write(
    passed + " passed, " + failed + " failed, " + skipped + " skipped\n",
  );
  process.exitCode = failed ? 1 : 0;
} finally {
  await prisma.$disconnect();
}
