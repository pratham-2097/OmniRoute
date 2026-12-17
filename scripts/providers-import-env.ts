import { prisma } from "db";
import presets from "../packages/db/prisma/provider-presets.json";
import { ProviderCredentialsService } from "../apps/primary-backend/src/modules/providerCredentials/service";
try {
  for (const preset of presets) {
    if (!preset.envKey || preset.freeTier.limitsNote.includes("[unverified]"))
      continue;
    const secret = process.env[preset.envKey];
    if (!secret) continue;
    const provider = await prisma.provider.findUnique({
      where: { slug: preset.slug },
    });
    if (!provider) throw Error("Seed the provider catalog first");
    await ProviderCredentialsService.create({
      providerId: provider.id,
      label: "Environment import",
      secret,
    });
  }
} finally {
  await prisma.$disconnect();
}
