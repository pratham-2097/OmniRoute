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
      }),
    ),
  });
  export const error = t.Object({
    error: t.Object({
      message: t.String(),
      type: t.String(),
      code: t.String(),
    }),
  });
}
