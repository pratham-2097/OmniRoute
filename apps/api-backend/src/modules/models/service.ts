import { prisma } from "db";
export abstract class ModelsService {
  static async anthropic() {
    const mappings = await prisma.modelProviderMapping.findMany({
      where: {
        enabled: true,
        provider: {
          enabled: true,
          kind: "ANTHROPIC",
          credentials: { some: { enabled: true } },
        },
      },
      include: { model: true },
      orderBy: { upstreamModelId: "asc" },
    });
    const data = Array.from(
      new Map(
        mappings.map((m) => [
          m.upstreamModelId,
          {
            id: m.upstreamModelId,
            type: "model" as const,
            display_name: m.model.name,
            created_at: new Date(0).toISOString(),
          },
        ]),
      ).values(),
    );
    return {
      data,
      has_more: false,
      first_id: data[0]?.id ?? null,
      last_id: data.at(-1)?.id ?? null,
    };
  }
  static async list() {
    const models = await prisma.model.findMany({
      where: {
        modelProviderMappings: {
          some: {
            enabled: true,
            provider: {
              enabled: true,
              OR: [
                { credentials: { some: { enabled: true } } },
                {
                  slug: "ollama",
                  freeTier: { path: ["kind"], equals: "local" },
                },
              ],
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
              OR: [
                { credentials: { some: { enabled: true } } },
                {
                  slug: "ollama",
                  freeTier: { path: ["kind"], equals: "local" },
                },
              ],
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
