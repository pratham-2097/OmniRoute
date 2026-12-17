import { errorDocs } from "shared";
import { Elysia } from "elysia";
import { prisma } from "db";
import { hashApiKey, log, sharedRedis } from "shared";
import { rateLimit } from "./ratelimit";
import type { GatewayContext } from "./context";
export const authPlugin = new Elysia({ name: "gateway-key-auth" }).resolve(
  { as: "scoped" },
  async ({ headers, set, status }) => {
    const requestId = String(set.headers["x-omniroute-request-id"]);
    const secret =
      headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1] ??
      headers["x-api-key"];
    const invalid = () =>
      status(401, {
        omniroute: errorDocs("invalid_api_key"),
        error: {
          message: "Invalid API key",
          type: "gateway_error",
          code: "invalid_api_key",
        },
      });
    if (!secret) return invalid();
    try {
      const hash = hashApiKey(secret);
      let cached: Pick<GatewayContext, "apiKey" | "user"> | undefined;
      try {
        const value = await sharedRedis().get(`apikey:${hash}`);
        if (value) cached = JSON.parse(value);
      } catch {
        /* Postgres remains the source of truth when Redis is down. */
      }
      if (!cached) {
        const key = await prisma.apiKey.findUnique({
          where: { keyHash: hash },
        });
        if (!key || key.disabled || key.deleted) return invalid();
        cached = {
          apiKey: { id: key.id, rpmLimit: key.rpmLimit },
          user: { id: key.userId },
        };
        try {
          await sharedRedis().send("SET", [
            `apikey:${hash}`,
            JSON.stringify(cached),
            "EX",
            "60",
          ]);
        } catch {}
      }
      const { user, apiKey } = cached;
      const retryAfter = await rateLimit(apiKey.id, apiKey.rpmLimit);
      if (retryAfter) {
        set.headers["retry-after"] = String(retryAfter);
        return status(429, {
          omniroute: errorDocs("rate_limited"),
          error: {
            message: "API key rate limit exceeded",
            type: "gateway_error",
            code: "rate_limited",
          },
        });
      }
      return { apiKey, user, requestId } satisfies GatewayContext;
    } catch {
      log("error", "Gateway key lookup unavailable", { request_id: requestId });
      return status(503, {
        omniroute: errorDocs("gateway_unavailable"),
        error: {
          message: "Gateway authentication unavailable",
          type: "gateway_error",
          code: "gateway_unavailable",
        },
      });
    }
  },
);
