import { loadEnv, adminEnvSchema } from "shared";
import { cors } from "@elysiajs/cors";

const env = loadEnv(adminEnvSchema);
const { app } = await import("./app");
app
  .use(
    cors({
      origin: env.CORS_ORIGINS.split(",").map((origin) => origin.trim()),
      credentials: true,
    }),
  )
  .listen(env.ADMIN_API_PORT);
