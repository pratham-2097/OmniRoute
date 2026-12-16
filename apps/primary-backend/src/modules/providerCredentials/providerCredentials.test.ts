import { expect, test } from "bun:test";
import { testDatabaseUrl } from "../../../../../packages/testkit/src/db";
testDatabaseUrl();
process.env.OMNIROUTE_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.OMNIROUTE_MASTER_KEY_VERSION = "1";
const { app } = await import("../../app");
const { prisma } = await import("db");
const { jwtPlugin } = await import("../../middleware");
const { decrypt } = await import("shared");
async function headers(role: "ADMIN" | "MEMBER") {
  const user = await prisma.user.create({
    data: {
      email: `credential-${crypto.randomUUID()}@example.com`,
      password: "fixture",
      role,
    },
  });
  const token = await jwtPlugin.decorator.jwt.sign({
    sub: String(user.id),
    tv: 0,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  return { cookie: `auth=${token}`, "content-type": "application/json" };
}
test("admin provider credentials remain encrypted and never return their secrets", async () => {
  const auth = await headers("ADMIN");
  const provider = await prisma.provider.create({
    data: {
      slug: `fixture-${crypto.randomUUID()}`,
      name: "Fixture",
      website: "https://example.com",
      baseUrl: "https://example.com",
      kind: "OPENAI_COMPATIBLE",
      apiFormat: "OPENAI_CHAT",
    },
  });
  const secret = "fixture-provider-secret-ABCD";
  const response = await app.handle(
    new Request("http://example.com/admin/provider-credentials/", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        providerId: provider.id,
        label: "fixture",
        secret,
      }),
    }),
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.last4).toBe("ABCD");
  expect(JSON.stringify(body)).not.toContain(secret);
  const row = await prisma.providerCredential.findUniqueOrThrow({
    where: { id: body.id },
  });
  expect(Buffer.from(row.ciphertext).includes(Buffer.from(secret))).toBe(false);
  expect(new TextDecoder().decode(await decrypt(row))).toBe(secret);
  const list = await app.handle(
    new Request("http://example.com/admin/provider-credentials/", {
      headers: auth,
    }),
  );
  expect(list.status).toBe(200);
  expect(await list.text()).not.toContain(secret);
  expect(
    (
      await app.handle(
        new Request("http://example.com/admin/provider-credentials/", {
          headers: await headers("MEMBER"),
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await app.handle(
        new Request(
          `http://example.com/admin/provider-credentials/${body.id}`,
          { method: "DELETE", headers: auth },
        ),
      )
    ).status,
  ).toBe(200);
});
test("environment import is idempotent and rotation preserves secrets under the new key", async () => {
  const { importProviderKeys } =
    await import("../../../../../packages/db/scripts/import-provider-keys");
  const { rotateMasterKey } =
    await import("../../../../../packages/db/scripts/rotate-master-key");
  await prisma.provider.upsert({
    where: { slug: "openai" },
    create: {
      slug: "openai",
      name: "OpenAI",
      website: "https://openai.com",
      baseUrl: "https://api.openai.com/v1",
      kind: "OPENAI",
      apiFormat: "OPENAI_CHAT",
    },
    update: {},
  });
  const source = { OPENAI_API_KEY: "fixture-import-secret-WXYZ" };
  const old = { current: new Uint8Array(32).fill(7), keyVersion: 1 };
  expect(await importProviderKeys(source, old)).toBe(1);
  expect(await importProviderKeys(source, old)).toBe(1);
  const rows = await prisma.providerCredential.findMany({
    where: { label: "env-import", provider: { slug: "openai" } },
  });
  expect(rows).toHaveLength(1);
  const keys = {
    current: new Uint8Array(32).fill(9),
    previous: old.current,
    keyVersion: 2,
  };
  await rotateMasterKey(keys);
  const rotated = await prisma.providerCredential.findUniqueOrThrow({
    where: { id: rows[0]!.id },
  });
  expect(rotated.keyVersion).toBe(2);
  expect(new TextDecoder().decode(await decrypt(rotated, keys))).toBe(
    source.OPENAI_API_KEY,
  );
  await expect(decrypt(rotated, old)).rejects.toThrow();
});
