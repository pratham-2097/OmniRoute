import { t } from "elysia";
export namespace ChatModel {
  export const body = t.Object(
    {
      model: t.String({ minLength: 1 }),
      messages: t.Array(t.Unknown()),
      stream: t.Optional(t.Boolean()),
    },
    { additionalProperties: true },
  );
  export type Body = typeof body.static;
  export const error = t.Object({
    omniroute: t.Optional(t.Object({ docs: t.String() })),
    error: t.Object({
      message: t.String(),
      type: t.String(),
      code: t.String(),
    }),
  });
}
