import { prisma } from "../index";
import presets from "./provider-presets.json";
export async function seedPresets() {
  for (const preset of presets) {
    if (!preset.baseUrl) continue;
    if (preset.slug === "ollama") {
      /* Models are refreshed from the local server. */
    }
    const verified = !preset.freeTier.limitsNote.includes("[unverified]");
    const provider = await prisma.provider.upsert({
      where: { slug: preset.slug },
      create: {
        slug: preset.slug,
        name: preset.slug,
        website: new URL(preset.freeTier.sourceUrl).origin,
        baseUrl: preset.baseUrl,
        kind: "OPENAI_COMPATIBLE",
        apiFormat: "OPENAI_CHAT",
        enabled: false,
        freeTier: preset.freeTier,
      },
      update: {
        freeTier: preset.freeTier,
        ...(!verified ? { enabled: false } : {}),
      },
    });
    if (!verified) continue;
    let company = await prisma.company.findFirst({
      where: { name: preset.slug },
    });
    company ??= await prisma.company.create({
      data: {
        name: preset.slug,
        website: new URL(preset.freeTier.sourceUrl).origin,
      },
    });
    for (const entry of preset.models) {
      const slug = preset.slug + "/" + entry.upstreamModelId;
      const model = await prisma.model.upsert({
        where: { slug },
        create: {
          slug,
          name: entry.upstreamModelId,
          companyId: company.id,
          contextWindow: entry.context,
          aliases: [],
        },
        update: {},
      });
      await prisma.modelProviderMapping.upsert({
        where: {
          modelId_providerId: { modelId: model.id, providerId: provider.id },
        },
        create: {
          modelId: model.id,
          providerId: provider.id,
          upstreamModelId: entry.upstreamModelId,
          isFree: entry.isFree,
          inputPriceMicrosPerMTok: 0n,
          outputPriceMicrosPerMTok: 0n,
          supportsTools: false,
        },
        update: {},
      });
    }
  }
  await prisma.provider.updateMany({
    where: { slug: "github-models" },
    data: { enabled: false },
  });
}
