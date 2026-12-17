import { useFixtureKeys } from "../../../packages/testkit/src/gateway";
import type { ModelsModel } from "./modules/models/models";
type ModelList = typeof ModelsModel.list.static;
import { expect, test } from "bun:test";
import { testDatabaseUrl } from "../../../packages/testkit/src/db";
testDatabaseUrl();
useFixtureKeys();
const { app } = await import("./app");
const { prisma } = await import("db");
const { generateApiKey, hashApiKey, invalidateApiKey } = await import("shared");
test("public health/readiness and protected models enforce hashed-key status", async () => {
  expect(
    (await app.handle(new Request("http://example.com/healthz"))).status,
  ).toBe(200);
  expect(
    (await app.handle(new Request("http://example.com/readyz"))).status,
  ).toBe(200);
  const missing = await app.handle(new Request("http://example.com/v1/models"));
  expect(missing.status).toBe(401);
  expect(await missing.clone().json()).toMatchObject({
    omniroute: { docs: "docs/errors.md#invalid_api_key" },
  });
  expect(
    ((await missing.json()) as { error: { code: string } }).error.code,
  ).toBe("invalid_api_key");
  expect(missing.headers.get("x-omniroute-request-id")).toMatch(
    /^[a-f0-9-]{36}$/,
  );
  const user = await prisma.user.create({
    data: {
      email: `gateway-${crypto.randomUUID()}@example.com`,
      password: "fixture",
    },
  });
  const secret = generateApiKey();
  const key = await prisma.apiKey.create({
    data: {
      userId: user.id,
      name: "fixture",
      keyPrefix: secret.slice(0, 12),
      keyHash: hashApiKey(secret),
    },
  });
  const company = await prisma.company.create({
    data: { name: "Gateway fixture", website: "https://example.com" },
  });
  const provider = await prisma.provider.create({
    data: {
      name: "Gateway fixture",
      slug: `fixture-${crypto.randomUUID()}`,
      website: "https://example.com",
      baseUrl: "https://example.com",
      kind: "OPENAI_COMPATIBLE",
      apiFormat: "OPENAI_CHAT",
    },
  });
  const { encrypt } = await import("shared");
  await prisma.providerCredential.create({
    data: {
      providerId: provider.id,
      label: "fixture",
      last4: "ture",
      ...(await encrypt(new TextEncoder().encode("fixture-key"))),
    },
  });
  const model = await prisma.model.create({
    data: {
      name: "Fixture",
      slug: `fixture/${crypto.randomUUID()}`,
      companyId: company.id,
    },
  });
  const mapping = await prisma.modelProviderMapping.create({
    data: {
      modelId: model.id,
      providerId: provider.id,
      upstreamModelId: "fixture-model",
      inputPriceMicrosPerMTok: 50000n,
      outputPriceMicrosPerMTok: 100000n,
    },
  });
  const request = (headers: Record<string, string>) =>
    app.handle(new Request("http://example.com/v1/models", { headers }));
  const valid = await request({ authorization: `Bearer ${secret}` });
  expect(valid.status).toBe(200);
  const list = (await valid.json()) as ModelList;
  expect(list.object).toBe("list");
  expect(list.data.some((row: { id: string }) => row.id === model.slug)).toBe(
    true,
  );
  expect((await request({ "x-api-key": secret })).status).toBe(200);
  expect(
    (await request({ authorization: "Bearer fixture-invalid" })).status,
  ).toBe(401);
  await prisma.provider.update({
    where: { id: provider.id },
    data: { enabled: false },
  });
  const disabledProvider = (await (
    await request({ "x-api-key": secret })
  ).json()) as ModelList;
  expect(
    disabledProvider.data.some((row: { id: string }) => row.id === model.slug),
  ).toBe(false);
  await prisma.provider.update({
    where: { id: provider.id },
    data: { enabled: true },
  });
  await prisma.modelProviderMapping.update({
    where: { id: mapping.id },
    data: { enabled: false },
  });
  const disabledMapping = (await (
    await request({ "x-api-key": secret })
  ).json()) as ModelList;
  expect(
    disabledMapping.data.some((row: { id: string }) => row.id === model.slug),
  ).toBe(false);
  await prisma.apiKey.update({
    where: { id: key.id },
    data: { disabled: true },
  });
  await invalidateApiKey(hashApiKey(secret));
  expect((await request({ "x-api-key": secret })).status).toBe(401);
  await prisma.apiKey.update({
    where: { id: key.id },
    data: { disabled: false, deleted: true },
  });
  await invalidateApiKey(hashApiKey(secret));
  expect((await request({ "x-api-key": secret })).status).toBe(401);
});
