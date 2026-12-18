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
  export const anthropic = t.Object({
    data: t.Array(
      t.Object({
        id: t.String(),
        type: t.Literal("model"),
        display_name: t.String(),
        created_at: t.String(),
      }),
    ),
    has_more: t.Boolean(),
    first_id: t.Nullable(t.String()),
    last_id: t.Nullable(t.String()),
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
