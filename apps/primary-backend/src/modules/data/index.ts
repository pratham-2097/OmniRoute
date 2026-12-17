import { Elysia, t } from "elysia";
import { authPlugin } from "../../middleware";
import { DataService } from "./service";
const error = t.Object({ message: t.String() });
export const app = new Elysia({ prefix: "/me" })
  .use(authPlugin)
  .get(
    "/export",
    async ({ userId, set }) => {
      set.headers["content-disposition"] =
        'attachment; filename="omniroute-export.json"';
      return DataService.export(userId);
    },
    { response: { 200: t.Unknown(), 401: error } },
  )
  .delete(
    "/data",
    async ({ userId, body, status }) =>
      (await DataService.delete(userId, body.password))
        ? { message: "Data deleted" }
        : status(403, { message: "Incorrect password" }),
    {
      body: t.Object({ password: t.String({ minLength: 1 }) }),
      response: { 200: error, 401: error, 403: error },
    },
  );
