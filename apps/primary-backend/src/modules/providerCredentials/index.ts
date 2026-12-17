import { Elysia, t } from "elysia";
import { requireAdmin } from "../../middleware";
import { ProviderCredentialsModel as Model } from "./models";
import { ProviderCredentialsService as Service } from "./service";
import { Prisma } from "../../../../../packages/db/generated/prisma/client";
export const app = new Elysia({
  prefix: "admin/provider-credentials",
  detail: { tags: ["providerCredentials"] },
})
  .use(requireAdmin)
  .get("/", () => Service.list(), {
    response: { 200: Model.list, 401: Model.error, 403: Model.error },
  })
  .post(
    "/",
    async ({ body, status }) => {
      try {
        return await Service.create(body);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2003"
        )
          return status(404, { message: "Provider not found" });
        return status(500, { message: "Unable to store credential" });
      }
    },
    {
      body: Model.create,
      response: {
        200: Model.credential,
        401: Model.error,
        403: Model.error,
        404: Model.error,
        500: Model.error,
      },
    },
  )
  .delete(
    "/:id",
    async ({ params, status }) => {
      try {
        return await Service.delete(params.id);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        )
          return status(404, { message: "Credential not found" });
        return status(500, { message: "Unable to delete credential" });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      response: {
        200: Model.deleted,
        401: Model.error,
        403: Model.error,
        404: Model.error,
        500: Model.error,
      },
    },
  );
