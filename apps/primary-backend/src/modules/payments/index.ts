import jwt from "@elysiajs/jwt";
import Elysia from "elysia";
import { PaymentModel } from "./models";
import { PaymentService } from "./service";

export const app = new Elysia({ prefix: "payments" })
    .use(
        jwt({
            name: "jwt",
            secret: process.env.JWT_SECRET!,
        })
    )
    .resolve(async ({ cookie: { auth }, status, jwt }) => {
        if (!auth) {
            return status(401);
        }

        const decoded = await jwt.verify(auth.value as string);

        if (!decoded || !decoded.userId) {
            return status(401);
        }

        return {
            userId: decoded.userId as string,
        };
    })
    .post(
        "/onramp",
        async ({ userId, status }) => {
            try {
                const { credits } = await PaymentService.addCredits(Number(userId));
                return {
                    message: "Credits added successfully" as const,
                    credits,
                };
            } catch (e) {
                console.log(e);
                return status(400, {
                    message: "Failed to add credits" as const,
                });
            }
        },
        {
            response: {
                200: PaymentModel.onrampResponseSchema,
                400: PaymentModel.onrampFailedResponseSchema,
            },
        }
    );
