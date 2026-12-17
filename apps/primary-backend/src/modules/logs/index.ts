import { Elysia, t } from "elysia";
import { authPlugin } from "../../middleware";
import { LogsService } from "./service";
const error = t.Object({ message: t.String() });
export const app = new Elysia({ prefix: "/logs" })
  .use(authPlugin)
  .get(
    "/",
    async ({ userId, query, status }) =>
      (await LogsService.list(userId, query)) ??
      status(404, { message: "Cursor not found" }),
    {
      query: t.Object({
        model: t.Optional(t.String()),
        provider: t.Optional(t.String()),
        status: t.Optional(
          t.Union(
            [
              "OK",
              "UPSTREAM_ERROR",
              "GATEWAY_ERROR",
              "BLOCKED",
              "KILLED",
              "CLIENT_ABORT",
              "INSUFFICIENT_CREDITS",
            ].map((x) => t.Literal(x)),
          ),
        ),
        free: t.Optional(t.BooleanString()),
        cursor: t.Optional(t.String({ format: "uuid" })),
      }),
      response: { 200: t.Unknown(), 401: error, 404: error },
    },
  );
