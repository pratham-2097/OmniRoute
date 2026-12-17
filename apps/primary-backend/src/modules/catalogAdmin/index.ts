import { refreshLocal } from "./local";
import { Elysia } from "elysia";
import { prisma } from "db";
import { requireAdmin } from "../../middleware";
import { CatalogModel as Model } from "./models";
import { CatalogService as Service } from "./service";
const response = {
  200: Model.ok,
  400: Model.error,
  401: Model.error,
  403: Model.error,
  404: Model.error,
  409: Model.error,
};
export const app = new Elysia({
  prefix: "/admin",
  detail: { tags: ["catalog"] },
})
  .use(requireAdmin)
  .onError(({ error, code, status }) => {
    const prismaCode = "code" in error ? error.code : undefined;
    if (prismaCode === "P2025")
      return status(404, { message: "Catalog row not found" });
    if (prismaCode === "P2002" || prismaCode === "P2003")
      return status(409, {
        message: "Catalog conflict; referenced history must be preserved",
      });
    if (code === "UNKNOWN")
      return status(400, { message: "Invalid catalog data" });
  })
  .get("/catalog", () => Service.list(), {
    response: { 200: Model.catalog, 401: Model.error, 403: Model.error },
  })
  .post(
    "/providers/:id/refresh-models",
    ({ params }) => refreshLocal(Number(params.id)),
    { params: Model.params, response },
  )
  .post("/models", ({ body }) => Service.model(body), {
    body: Model.model,
    response,
  })
  .put(
    "/models/:id",
    ({ body, params }) => Service.model(body, Number(params.id)),
    { params: Model.params, body: Model.model, response },
  )
  .delete(
    "/models/:id",
    ({ params }) =>
      Service.changed(
        prisma.model.delete({ where: { id: Number(params.id) } }),
      ),
    { params: Model.params, response },
  )
  .post("/providers", ({ body }) => Service.provider(body), {
    body: Model.provider,
    response,
  })
  .put(
    "/providers/:id",
    ({ body, params }) => Service.provider(body, Number(params.id)),
    { params: Model.params, body: Model.provider, response },
  )
  .delete(
    "/providers/:id",
    ({ params }) =>
      Service.changed(
        prisma.provider.delete({ where: { id: Number(params.id) } }),
      ),
    { params: Model.params, response },
  )
  .post("/mappings", ({ body }) => Service.mapping(body), {
    body: Model.mapping,
    response,
  })
  .put(
    "/mappings/:id",
    ({ body, params }) => Service.mapping(body, Number(params.id)),
    { params: Model.params, body: Model.mapping, response },
  )
  .delete(
    "/mappings/:id",
    ({ params }) => Service.deleteMapping(Number(params.id)),
    { params: Model.params, response },
  );
