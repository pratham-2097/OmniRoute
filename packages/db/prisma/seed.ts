import { seedPresets } from "./seed-presets";
import { prisma } from "../index";
import { seedModels } from "./seed-models";
import { seedProviders } from "./seed-providers";
import { seedModelProviderMappings } from "./seed-model-provider-mappings";
export async function seedCatalog() {
  await seedProviders();
  await seedModels();
  await seedModelProviderMappings();
  await seedPresets();
}
if (import.meta.main) {
  try {
    await seedCatalog();
    process.stdout.write("Catalog seeded (prices loaded from pricing.json)\n");
  } finally {
    await prisma.$disconnect();
  }
}
