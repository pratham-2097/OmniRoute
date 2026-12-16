import { prisma } from "../index";
import { catalogModels } from "./seed-models";
import prices from "./pricing.json";
export async function seedModelProviderMappings() {
  for (const row of catalogModels) {
    const model = await prisma.model.findUniqueOrThrow({
      where: { slug: row.slug },
    });
    const provider = await prisma.provider.findUniqueOrThrow({
      where: { slug: row.provider },
    });
    const key = `${row.provider}:${row.slug}`;
    const price = prices[key as keyof typeof prices];
    if (!price || Object.values(price).some((value) => !/^\d+$/.test(value)))
      throw new Error(`Missing or invalid catalog prices: ${key}`);
    const data = {
      upstreamModelId: row.upstreamModelId,
      enabled: row.enabled,
      inputPriceMicrosPerMTok: BigInt(price.input),
      outputPriceMicrosPerMTok: BigInt(price.output),
      cacheReadPriceMicrosPerMTok: BigInt(price.cacheRead),
      cacheWritePriceMicrosPerMTok: BigInt(price.cacheWrite),
    };
    await prisma.modelProviderMapping.upsert({
      where: {
        modelId_providerId: { modelId: model.id, providerId: provider.id },
      },
      create: { modelId: model.id, providerId: provider.id, ...data },
      update: data,
    });
  }
}
