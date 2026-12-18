import { Elysia, t } from "elysia";
import { authPlugin } from "../../lib/auth";
import { ModelsModel } from "./models";
import { ModelsService } from "./service";
export const app = new Elysia({
  prefix: "v1/models",
  detail: { tags: ["models"] },
})
  .use(authPlugin)
  .get(
    "/",
    async ({ headers }) =>
      headers["anthropic-version"]
        ? ModelsService.anthropic()
        : ModelsService.list(),
    {
      response: {
        200: t.Union([ModelsModel.list, ModelsModel.anthropic]),
        401: ModelsModel.error,
        503: ModelsModel.error,
      },
    },
  );
