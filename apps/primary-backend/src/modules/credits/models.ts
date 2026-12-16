import { t } from "elysia";
export namespace CreditsModel {
  export const grant = t.Object({
    userId: t.Integer({ minimum: 1 }),
    amount: t.String({ pattern: "^[1-9][0-9]*$", maxLength: 18 }),
    note: t.String({ minLength: 1, maxLength: 500 }),
  });
  export const response = t.Object({ credits: t.String() });
  export const ledger = t.Object({
    entries: t.Array(
      t.Object({
        id: t.String(),
        type: t.String(),
        amountMicros: t.String(),
        balanceAfter: t.String(),
        note: t.Nullable(t.String()),
        createdAt: t.String(),
      }),
    ),
    nextCursor: t.Nullable(t.String()),
  });
  export const error = t.Object({ message: t.String() });
}
