import { drainServer, closeRedis } from "shared";
import { prisma } from "db";
import { loadEnv, gatewayEnvSchema, loadCryptoKeys, log } from "shared";
const env = loadEnv(gatewayEnvSchema);
loadCryptoKeys();
const { app } = await import("./app");
app.listen({
  port: env.GATEWAY_PORT,
  idleTimeout: 255,
  maxRequestBodySize: env.MAX_BODY_BYTES,
});
log("info", "Gateway listening");

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    void drainServer(app.server!, async () => {
      closeRedis();
      await prisma.$disconnect();
    }).catch(() => {
      process.exitCode = 1;
    });
  });
