import { prisma } from "db";

export abstract class ModelService {
    static async getModels() {
        const models = await prisma.model.findMany({
            include: {
                company: true,
                modelProviderMappings: {
                    include: {
                        provider: true,
                    },
                },
            },
        });

        return models.map((model) => ({
            id: model.id.toString(),
            name: model.name,
            slug: model.slug,
            company: {
                id: model.company.id.toString(),
                name: model.company.name,
                website: model.company.website,
            },
            providers: model.modelProviderMappings.map((mapping) => ({
                id: mapping.id.toString(),
                inputTokenCost: mapping.inputTokenCost,
                outputTokenCost: mapping.outputTokenCost,
                provider: {
                    id: mapping.provider.id.toString(),
                    name: mapping.provider.name,
                    website: mapping.provider.website,
                },
            })),
        }));
    }

    static async getProviders() {
        const providers = await prisma.provider.findMany({
            include: {
                modelProviderMappings: {
                    include: {
                        model: true,
                    },
                },
            },
        });

        return providers.map((provider) => ({
            id: provider.id.toString(),
            name: provider.name,
            website: provider.website,
            models: provider.modelProviderMappings.map((mapping) => ({
                id: mapping.model.id.toString(),
                name: mapping.model.name,
                slug: mapping.model.slug,
            })),
        }));
    }
}
