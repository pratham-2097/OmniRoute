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

export const app = new Elysia()
  .use(
    openapi({
      enabled: loadEnv(adminEnvSchema).OPENAPI_PUBLIC,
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
  .use(healthApp);

export type App = typeof app;
