import { Elysia } from "elysia";
import { authPlugin } from "../../lib/auth";
import { ModelsModel } from "./models";
import { ModelsService } from "./service";
export const app = new Elysia({
  prefix: "v1/models",
  detail: { tags: ["models"] },
})
  .use(authPlugin)
  .get("/", () => ModelsService.list(), {
    response: {
      200: ModelsModel.list,
      401: ModelsModel.error,
      503: ModelsModel.error,
    },
  });
