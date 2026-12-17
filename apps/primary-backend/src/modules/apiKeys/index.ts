import { invalidateApiKey } from "shared";
import { prisma } from "db";
import { authPlugin } from "../../middleware";
import { Prisma } from "../../../../../packages/db/generated/prisma/client";
import Elysia, { t } from "elysia";
import { ApiKeyModel } from "./models";
import { ApiKeyService } from "./service";

export const app = new Elysia({
  prefix: "api-keys",
  detail: { tags: ["apiKeys"] },
})
  .use(authPlugin)
  .post(
    "/",
    async ({ userId, body }) => {
      const { apiKey, id } = await ApiKeyService.createApiKey(
        body.name,
        Number(userId),
      );
      return {
        id,
        apiKey,
      };
    },
    {
      body: ApiKeyModel.createApiKeySchema,
      response: {
        200: ApiKeyModel.createApiKeyReponse,
      },
    },
  )
  .get(
    "/",
    async ({ userId }) => {
      const apiKeys = await ApiKeyService.getApiKeys(Number(userId));
      return {
        apiKeys: apiKeys,
      };
    },
    {
      response: {
        200: ApiKeyModel.getApiKeysResponseSchema,
      },
    },
  )
  .put(
    "/",
    async ({ body, userId, status }) => {
      try {
        await ApiKeyService.updateApiKeyDisabled(
          Number(body.id),
          Number(userId),
          body.disabled,
        );
        return {
          message: "Updated api key successfully",
        };
      } catch (e) {
        return status(
          e instanceof Prisma.PrismaClientKnownRequestError &&
            e.code === "P2025"
            ? 404
            : 500,
          {
            message: "Updating api key unsuccessful",
          },
        );
      }
    },
    {
      body: ApiKeyModel.updateApiKeySchema,
      response: {
        200: ApiKeyModel.updateApiKeyResponseSchema,
        404: ApiKeyModel.disableApiKeyResponseFailedSchema,
        500: ApiKeyModel.disableApiKeyResponseFailedSchema,
      },
    },
  )
  .delete(
    "/:id",
    async ({ params: { id }, userId, status }) => {
      try {
        await ApiKeyService.delete(Number(id), Number(userId));
        return {
          message: "Api key deleted successfully",
        };
      } catch (e) {
        return status(
          e instanceof Prisma.PrismaClientKnownRequestError &&
            e.code === "P2025"
            ? 404
            : 500,
          {
            message: "Api key deletetion failed",
          },
        );
      }
    },
    {
      response: {
        200: ApiKeyModel.deleteApiKeyResponseSchema,
        404: ApiKeyModel.deleteApiKeyResponseFailedSchema,
        500: ApiKeyModel.deleteApiKeyResponseFailedSchema,
      },
    },
  )
  .patch(
    "/:id",
    async ({ params, body, userId, status }) => {
      const result = await prisma.apiKey.updateMany({
        where: { id: Number(params.id), userId, deleted: false },
        data: body,
      });
      if (result.count) {
        const key = await prisma.apiKey.findUniqueOrThrow({
          where: { id: Number(params.id) },
        });
        await invalidateApiKey(key.keyHash);
      }
      return result.count
        ? { message: "Key settings updated" }
        : status(404, { message: "Key not found" });
    },
    {
      params: t.Object({ id: t.String({ pattern: "^[1-9][0-9]*$" }) }),
      body: t.Object({
        rpmLimit: t.Optional(t.Union([t.Null(), t.Integer({ minimum: 1 })])),
        recordingEnabled: t.Optional(t.Boolean()),
        recordingTtlHours: t.Optional(t.Integer({ minimum: 1, maximum: 8760 })),
      }),
      response: {
        200: t.Object({ message: t.String() }),
        404: t.Object({ message: t.String() }),
      },
    },
  );
