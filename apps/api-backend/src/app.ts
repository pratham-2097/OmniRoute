import { assertRecorderConfig } from "../../../conformance/recorder";
import { app as responsesApp } from "./modules/responses";
import { app as messagesApp } from "./modules/messages";
import { errorDocs } from "shared";
import { accessLog, startRequest, oversized } from "shared";
import { openapi } from "@elysiajs/openapi";
import { loadEnv, gatewayEnvSchema } from "shared";
import { app as chatApp } from "./modules/chat";
import { Elysia, t } from "elysia";
import { prisma } from "db";
import { app as modelsApp } from "./modules/models";
export function createApp(
  openapiPublic = loadEnv(gatewayEnvSchema).OPENAPI_PUBLIC,
) {
  assertRecorderConfig();
  return new Elysia()
    .use(
      openapi({
        enabled: openapiPublic,
        exclude: { paths: [/^\/internal(?:\/|$)/, /^\/hooks(?:\/|$)/] },
        documentation: { tags: [{ name: "Gateway" }] },
      }),
    )
    .onRequest(async ({ request, set }) => {
      set.headers["x-omniroute-request-id"] = startRequest(request);
      if (await oversized(request, loadEnv(gatewayEnvSchema).MAX_BODY_BYTES)) {
        set.status = 413;
        accessLog(request, 413, "body_limit");
        return new Response(
          JSON.stringify({
            omniroute: errorDocs("body_too_large"),
            error: {
              type: "gateway_error",
              code: "body_too_large",
              message: "Request body too large",
            },
          }),
          { status: 413, headers: { "content-type": "application/json" } },
        );
      }
    })
    .onAfterResponse(({ request, set, route, response }) =>
      accessLog(
        request,
        response instanceof Response
          ? response.status
          : Number(set.status ?? 200),
        route ?? "unmatched",
      ),
    )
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
    .use(chatApp)
    .use(messagesApp)
    .use(responsesApp);
}
export const app = createApp();
