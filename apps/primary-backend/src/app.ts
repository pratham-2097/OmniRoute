import { app as providerCredentialsApp } from "./modules/providerCredentials";
import { Elysia } from "elysia";
import { app as authApp } from "./modules/auth";
import { app as apiKeyApp } from "./modules/apiKeys";
import { app as modelsApp } from "./modules/models";
import { app as creditsApp, ledgerApp } from "./modules/credits";

export const app = new Elysia()
  .use(authApp)
  .use(apiKeyApp)
  .use(modelsApp)
  .use(creditsApp)
  .use(ledgerApp)
  .use(providerCredentialsApp);

export type App = typeof app;
