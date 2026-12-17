import { t } from "elysia";
export namespace ModelsModel {
  export const list = t.Object({
    object: t.Literal("list"),
    data: t.Array(
      t.Object({
        id: t.String(),
        object: t.Literal("model"),
        created: t.Number(),
        owned_by: t.String(),
        omniroute: t.Object({ free: t.Boolean() }),
      }),
    ),
  });
  export const error = t.Object({
    omniroute: t.Optional(t.Object({ docs: t.String() })),
    error: t.Object({
      message: t.String(),
      type: t.String(),
      code: t.String(),
    }),
  });
}
