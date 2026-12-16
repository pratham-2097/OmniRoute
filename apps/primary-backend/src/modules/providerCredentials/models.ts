import { t } from "elysia";
export namespace ProviderCredentialsModel {
  export const create = t.Object({
    providerId: t.Integer({ minimum: 1 }),
    label: t.String({ minLength: 1, maxLength: 200 }),
    secret: t.String({ minLength: 4, maxLength: 8192 }),
    priority: t.Optional(t.Integer({ minimum: 0, maximum: 2147483647 })),
  });
  export const credential = t.Object({
    id: t.String(),
    label: t.String(),
    last4: t.String(),
    enabled: t.Boolean(),
    priority: t.Number(),
    provider: t.Object({ id: t.String(), name: t.String(), slug: t.String() }),
  });
  export const list = t.Object({ credentials: t.Array(credential) });
  export const error = t.Object({ message: t.String() });
  export const deleted = t.Object({ message: t.String() });
}
