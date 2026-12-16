import { authPlugin } from "../../middleware";
import Elysia from "elysia";
import { PaymentsModel } from "./models";
import { PaymentsService } from "./service";

export const app = new Elysia({ prefix: "payments" }).use(authPlugin).post(
  "/onramp",
  async ({ userId, status }) => {
    try {
      const credits = await PaymentsService.onramp(Number(userId));
      return {
        message: "Onramp successful" as const,
        credits,
      };
    } catch (e) {
      return status(500, {
        message: "Onramp failed" as const,
      });
    }
  },
  {
    response: {
      200: PaymentsModel.onrampResponseSchema,
      500: PaymentsModel.onrampFailedResponseSchema,
    },
  },
);
