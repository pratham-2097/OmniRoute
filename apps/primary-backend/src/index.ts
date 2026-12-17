import { drainServer, closeRedis } from "shared";
import { prisma } from "db";
import { loadCryptoKeys } from "shared";
import { env } from "./config";
import { cors } from "@elysiajs/cors";

loadCryptoKeys();
const { app } = await import("./app");
app
  .use(
    cors({
      origin: env.CORS_ORIGINS.split(",").map((origin) => origin.trim()),
      credentials: true,
    }),
  )
  .listen({
    port: env.ADMIN_API_PORT,
    maxRequestBodySize: env.MAX_BODY_BYTES,
    idleTimeout: 255,
  });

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
