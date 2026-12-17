import { openapi } from "@elysiajs/openapi";
import { loadEnv, gatewayEnvSchema } from "shared";
import { app as chatApp } from "./modules/chat";
import { Elysia, t } from "elysia";
import { prisma } from "db";
import { app as modelsApp } from "./modules/models";
export const app = new Elysia()
  .use(
    openapi({
      enabled: loadEnv(gatewayEnvSchema).OPENAPI_PUBLIC,
      exclude: { paths: [/^\/internal(?:\/|$)/, /^\/hooks(?:\/|$)/] },
      documentation: { tags: [{ name: "Gateway" }] },
    }),
  )
  .onRequest(({ set }) => {
    set.headers["x-omniroute-request-id"] = crypto.randomUUID();
  })
  .get("/healthz", () => ({ status: "ok" as const }), {
    response: { 200: t.Object({ status: t.Literal("ok") }) },
  })
  .get(
    "/readyz",
    async ({ status }) => {
      try {
        await prisma.user.findFirst({ select: { id: true } });
        return { status: "ready" as const };
      } catch {
        return status(503, { status: "unavailable" as const });
      }
    },
    {
      response: {
        200: t.Object({ status: t.Literal("ready") }),
        503: t.Object({ status: t.Literal("unavailable") }),
      },
    },
  )
  .use(modelsApp)
  .use(chatApp);
