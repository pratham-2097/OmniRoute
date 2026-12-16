import "dotenv/config";
import { prisma } from "../index";
import { seedProviders } from "./seed-providers";
import { seedModelProviderMappings } from "./seed-model-provider-mappings";

async function main() {
  const providerResult = await seedProviders();
  const mappingResult = await seedModelProviderMappings();

  console.log(
    `Seed complete. Inserted ${providerResult.count} provider row(s), ${mappingResult.count} model-provider mapping row(s).`,
  );
}

main()
  .catch((error) => {
    console.error(
      "Failed to seed Provider / ModelProviderMapping rows:",
      error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
