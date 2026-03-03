import { t } from "elysia";

export namespace PaymentModel {
    export const onrampResponseSchema = t.Object({
        message: t.Literal("Credits added successfully"),
        credits: t.Number(),
    });

    export type onrampResponseSchema = typeof onrampResponseSchema.static;

    export const onrampFailedResponseSchema = t.Object({
        message: t.Literal("Failed to add credits"),
    });

    export type onrampFailedResponseSchema = typeof onrampFailedResponseSchema.static;
}
