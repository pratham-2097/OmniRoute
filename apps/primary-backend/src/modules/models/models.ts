import { t } from "elysia";

export namespace ModelModel {
    const providerSchema = t.Object({
        id: t.String(),
        name: t.String(),
        website: t.String(),
    });

    const mappingSchema = t.Object({
        id: t.String(),
        inputTokenCost: t.Number(),
        outputTokenCost: t.Number(),
        provider: providerSchema,
    });

    export const getModelsResponseSchema = t.Object({
        models: t.Array(
            t.Object({
                id: t.String(),
                name: t.String(),
                slug: t.String(),
                company: t.Object({
                    id: t.String(),
                    name: t.String(),
                    website: t.String(),
                }),
                providers: t.Array(mappingSchema),
            })
        ),
    });

    export type getModelsResponseSchema = typeof getModelsResponseSchema.static;

    export const getProvidersResponseSchema = t.Object({
        providers: t.Array(
            t.Object({
                id: t.String(),
                name: t.String(),
                website: t.String(),
                models: t.Array(
                    t.Object({
                        id: t.String(),
                        name: t.String(),
                        slug: t.String(),
                    })
                ),
            })
        ),
    });

    export type getProvidersResponseSchema = typeof getProvidersResponseSchema.static;
}
