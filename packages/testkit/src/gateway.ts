import { prisma } from "db";
import { encrypt, generateApiKey, hashApiKey } from "shared";
import type { ProviderKind } from "db";
import { testDatabaseUrl } from "./db";
export const fixtureCrypto = {
  current: new Uint8Array(32).fill(9),
  previous: new Uint8Array(32).fill(7),
  keyVersion: 2,
};
export function useFixtureKeys() {
  testDatabaseUrl();
  process.env.OMNIROUTE_MASTER_KEY = Buffer.from(
    fixtureCrypto.current,
  ).toString("base64");
  process.env.OMNIROUTE_MASTER_KEY_PREVIOUS = Buffer.from(
    fixtureCrypto.previous,
  ).toString("base64");
  process.env.OMNIROUTE_MASTER_KEY_VERSION = "2";
}
export async function providerFixture(
  modelId: number,
  baseUrl: string,
  kind: ProviderKind = "OPENAI_COMPATIBLE",
  priority = 100,
) {
  useFixtureKeys();
  const provider = await prisma.provider.create({
    data: {
      name: "Mock provider",
      slug: `mock-${crypto.randomUUID()}`,
      kind,
      apiFormat: kind === "ANTHROPIC" ? "ANTHROPIC_MESSAGES" : "OPENAI_CHAT",
      baseUrl,
      website: "https://example.com",
    },
  });
  const mapping = await prisma.modelProviderMapping.create({
    data: {
      modelId,
      providerId: provider.id,
      upstreamModelId: "fixture-upstream-model",
      priority,
      inputPriceMicrosPerMTok: 50000n,
      outputPriceMicrosPerMTok: 100000n,
    },
  });
  const secret = "fixture-upstream-secret";
  const credential = await prisma.providerCredential.create({
    data: {
      providerId: provider.id,
      label: "mock fixture",
      last4: secret.slice(-4),
      ...(await encrypt(new TextEncoder().encode(secret), fixtureCrypto)),
    },
  });
  return { provider, mapping, credential, secret };
}
export async function gatewayFixture(
  baseUrl: string,
  kind: ProviderKind = "OPENAI_COMPATIBLE",
) {
  useFixtureKeys();
  const user = await prisma.user.create({
    data: {
      email: `chat-${crypto.randomUUID()}@example.com`,
      password: "fixture",
      credits: 10000000n,
    },
  });
  await prisma.creditLedger.create({
    data: {
      userId: user.id,
      type: "GRANT",
      amountMicros: 10000000n,
      balanceAfter: 10000000n,
      note: "Fixture funding",
    },
  });
  const key = generateApiKey();
  await prisma.apiKey.create({
    data: {
      userId: user.id,
      name: "Mock chat",
      keyHash: hashApiKey(key),
      keyPrefix: key.slice(0, 12),
    },
  });
  const company = await prisma.company.create({
    data: { name: "Mock company", website: "https://example.com" },
  });
  const model = await prisma.model.create({
    data: {
      name: "Mock chat",
      slug: `mock/${crypto.randomUUID()}`,
      companyId: company.id,
    },
  });
  return {
    user,
    key,
    model,
    ...(await providerFixture(model.id, baseUrl, kind)),
  };
}
