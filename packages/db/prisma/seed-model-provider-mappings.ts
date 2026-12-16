import { prisma } from "../index";

const modelProviderMappingRows = [
  { id: 6, inputTokenCost: 0, modelId: 6, outputTokenCost: 0, providerId: 2 },
  { id: 7, inputTokenCost: 0, modelId: 7, outputTokenCost: 0, providerId: 2 },
  { id: 4, inputTokenCost: 0, modelId: 4, outputTokenCost: 0, providerId: 1 },
  { id: 5, inputTokenCost: 0, modelId: 5, outputTokenCost: 0, providerId: 1 },
  { id: 1, inputTokenCost: 0, modelId: 1, outputTokenCost: 0, providerId: 3 },
  { id: 2, inputTokenCost: 0, modelId: 2, outputTokenCost: 0, providerId: 3 },
  { id: 3, inputTokenCost: 0, modelId: 3, outputTokenCost: 0, providerId: 3 },
] as const;

export async function seedModelProviderMappings() {
  const createResult = await prisma.modelProviderMapping.createMany({
    data: [...modelProviderMappingRows],
    skipDuplicates: true,
  });

  await Promise.all(
    modelProviderMappingRows.map((mapping) =>
      prisma.modelProviderMapping.update({
        where: { id: mapping.id },
        data: {
          inputTokenCost: mapping.inputTokenCost,
          outputTokenCost: mapping.outputTokenCost,
          modelId: mapping.modelId,
          providerId: mapping.providerId,
        },
      }),
    ),
  );

  return createResult;
}
