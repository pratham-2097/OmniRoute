import { t } from "elysia";
export namespace CreditsModel {
  export const grant = t.Object({
    userId: t.Integer({ minimum: 1 }),
    amount: t.Integer({ minimum: 1, maximum: 2147483647 }),
    note: t.String({ minLength: 1, maxLength: 500 }),
  });
  export const response = t.Object({ credits: t.Number() });
  export const error = t.Object({ message: t.String() });
}
