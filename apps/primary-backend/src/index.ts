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
  .listen(env.ADMIN_API_PORT);
