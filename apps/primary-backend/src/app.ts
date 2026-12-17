import { app as logsApp } from "./modules/logs";
import { app as dataApp } from "./modules/data";
import { app as catalogAdminApp } from "./modules/catalogAdmin";
import { accessLog, startRequest, oversized } from "shared";
import { app as healthApp } from "./modules/health";
import { app as usageApp } from "./modules/usage";
import { openapi } from "@elysiajs/openapi";
import { loadEnv, adminEnvSchema } from "shared";
import { app as providerCredentialsApp } from "./modules/providerCredentials";
import { Elysia } from "elysia";
import { app as authApp } from "./modules/auth";
import { app as apiKeyApp } from "./modules/apiKeys";
import { app as modelsApp } from "./modules/models";
import { app as creditsApp, ledgerApp } from "./modules/credits";

export function createApp(
  openapiPublic = loadEnv(adminEnvSchema).OPENAPI_PUBLIC,
) {
  return new Elysia()
    .onRequest(async ({ request, set }) => {
      set.headers["x-omniroute-request-id"] = startRequest(request);
      set.headers["x-content-type-options"] = "nosniff";
      set.headers["referrer-policy"] = "no-referrer";
      set.headers["x-frame-options"] = "DENY";
      if (await oversized(request, loadEnv(adminEnvSchema).MAX_BODY_BYTES)) {
        set.status = 413;
        accessLog(request, 413, "body_limit");
        return new Response(
          JSON.stringify({ message: "Request body too large" }),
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
    .use(
      openapi({
        enabled: openapiPublic,
        exclude: { paths: [/^\/internal(?:\/|$)/, /^\/hooks(?:\/|$)/] },
        documentation: { tags: [{ name: "Admin" }] },
      }),
    )
    .use(authApp)
    .use(apiKeyApp)
    .use(modelsApp)
    .use(creditsApp)
    .use(ledgerApp)
    .use(providerCredentialsApp)
    .use(usageApp)
    .use(healthApp)
    .use(catalogAdminApp)
    .use(dataApp)
    .use(logsApp);
}
export const app = createApp();

export type App = typeof app;
