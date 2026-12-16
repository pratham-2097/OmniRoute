import { Elysia } from "elysia";
import { requireAdmin } from "../../middleware";
import { CreditsModel } from "./models";
import { CreditsService } from "./service";
import { Prisma } from "../../../../../packages/db/generated/prisma/client";
export const app = new Elysia({ prefix: "admin/credits" })
  .use(requireAdmin)
  .post(
    "/grant",
    async ({ body, status }) => {
      try {
        return {
          credits: await CreditsService.grant(body.userId, body.amount),
        };
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        )
          return status(404, { message: "User not found" });
        return status(500, { message: "Unable to grant credits" });
      }
    },
    {
      body: CreditsModel.grant,
      response: {
        200: CreditsModel.response,
        401: CreditsModel.error,
        403: CreditsModel.error,
        404: CreditsModel.error,
        500: CreditsModel.error,
      },
    },
  );
