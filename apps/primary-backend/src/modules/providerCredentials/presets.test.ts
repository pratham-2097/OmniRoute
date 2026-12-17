import { expect, test } from "bun:test";
import { prisma } from "db";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../../packages/testkit/src/gateway";
import { ProviderCredentialsService } from "./service";
import { ModelsService } from "../../../../api-backend/src/modules/models/service";
useFixtureKeys();
test("credential activation exposes only enabled keyed free models", async () => {
  const fixture = await gatewayFixture("https://example.com/v1");
  await prisma.provider.update({
    where: { id: fixture.provider.id },
    data: { enabled: false },
  });
  await prisma.providerCredential.deleteMany({
    where: { providerId: fixture.provider.id },
  });
  await prisma.modelProviderMapping.updateMany({
    where: { modelId: fixture.model.id },
    data: {
      isFree: true,
      inputPriceMicrosPerMTok: 0n,
      outputPriceMicrosPerMTok: 0n,
    },
  });
  expect(
    (await ModelsService.list()).data.some((m) => m.id === fixture.model.slug),
  ).toBe(false);
  const result = await ProviderCredentialsService.create({
    providerId: fixture.provider.id,
    label: "fixture",
    secret: "fake-preset-secret",
  });
  expect(result.last4).toBe("cret");
  expect(
    (await ModelsService.list()).data.find((m) => m.id === fixture.model.slug)
      ?.omniroute.free,
  ).toBe(true);
});
