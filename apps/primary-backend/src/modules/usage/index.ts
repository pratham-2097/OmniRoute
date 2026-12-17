import { Elysia, t } from "elysia";
import { authPlugin } from "../../middleware";
import { UsageModel as Model } from "./models";
import { UsageService as Service } from "./service";
export const app = new Elysia({ prefix: "usage", detail: { tags: ["usage"] } })
  .use(authPlugin)
  .get(
    "/conversations",
    async ({ userId, query, status }) =>
      (await Service.list(userId, query)) ??
      status(404, { message: "Cursor not found" }),
    {
      query: Model.query,
      response: { 200: Model.list, 401: Model.error, 404: Model.error },
    },
  )
  .get(
    "/conversations/:id",
    async ({ userId, params, status }) =>
      (await Service.detail(userId, params.id)) ??
      status(404, { message: "Conversation not found" }),
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      response: { 200: Model.detail, 401: Model.error, 404: Model.error },
    },
  )
  .get(
    "/breakdown",
    async ({ userId, query, status }) => {
      const start = Date.parse(query.from),
        end = Date.parse(query.to);
      if (end <= start || end - start > 366 * 86400000)
        return status(400, { message: "Choose a range up to one year." });
      return Service.breakdown(
        userId,
        new Date(start),
        new Date(end),
        query.bucket ?? "day",
      );
    },
    {
      query: t.Object({
        from: t.String({ format: "date-time" }),
        to: t.String({ format: "date-time" }),
        bucket: t.Optional(t.Union([t.Literal("hour"), t.Literal("day")])),
      }),
      response: {
        200: t.Array(Model.bucket),
        400: Model.error,
        401: Model.error,
      },
    },
  )
  .get(
    "/summary",
    async ({ userId, query, status }) =>
      query.from &&
      query.to &&
      new Date(query.from).getTime() > new Date(query.to).getTime()
        ? status(400, { message: "Invalid date range" })
        : await Service.summary(userId, query),
    {
      query: Model.range,
      response: { 200: Model.summary, 400: Model.error, 401: Model.error },
    },
  );
