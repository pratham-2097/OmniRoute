import Elysia from "elysia";
import { ModelModel } from "./models";
import { ModelService } from "./service";

export const app = new Elysia({ prefix: "models" })
    .get(
        "/",
        async () => {
            const models = await ModelService.getModels();
            return { models };
        },
        {
            response: {
                200: ModelModel.getModelsResponseSchema,
            },
        }
    )
    .get(
        "/providers",
        async () => {
            const providers = await ModelService.getProviders();
            return { providers };
        },
        {
            response: {
                200: ModelModel.getProvidersResponseSchema,
            },
        }
    );
