import { loadEnv, gatewayEnvSchema, loadCryptoKeys, log } from "shared";
const env = loadEnv(gatewayEnvSchema);
loadCryptoKeys();
const { app } = await import("./app");
app.listen({ port: env.GATEWAY_PORT, idleTimeout: 255 });
log("info", "Gateway listening");
