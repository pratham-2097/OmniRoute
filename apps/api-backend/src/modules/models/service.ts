import { prisma } from "db";
export abstract class ModelsService {
  static async list() {
    const models = await prisma.model.findMany({
      where: {
        modelProviderMappings: {
          some: {
            enabled: true,
            provider: {
              enabled: true,
              credentials: { some: { enabled: true } },
            },
          },
        },
      },
      include: {
        company: true,
        modelProviderMappings: {
          where: {
            enabled: true,
            provider: {
              enabled: true,
              credentials: { some: { enabled: true } },
            },
          },
        },
      },
      orderBy: { slug: "asc" },
    });
    return {
      object: "list" as const,
      data: models.map((model) => ({
        id: model.slug,
        object: "model" as const,
        created: 0,
        owned_by: model.company.name,
        omniroute: { free: model.modelProviderMappings.some((m) => m.isFree) },
      })),
    };
  }
}
