import { errorDocs } from "shared";
import { Elysia } from "elysia";
import { prisma } from "db";
import { hashApiKey, log, sharedRedis } from "shared";
import { rateLimit } from "./ratelimit";
import type { GatewayContext } from "./context";
export const authPlugin = new Elysia({ name: "gateway-key-auth" }).resolve(
  { as: "scoped" },
  async ({ headers, set, status, request }) => {
    const native = new URL(request.url).pathname.startsWith("/v1/messages");
    const errorBody = (code: string, type: string, message: string) =>
      native
        ? { type: "error", error: { type, message } }
        : {
            omniroute: errorDocs(code),
            error: { message, type: "gateway_error", code },
          };
    const requestId = String(set.headers["x-omniroute-request-id"]);
    const secret =
      headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1] ??
      headers["x-api-key"];
    const invalid = () =>
      status(
        401,
        errorBody("invalid_api_key", "authentication_error", "Invalid API key"),
      );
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
        return status(
          429,
          errorBody(
            "rate_limited",
            "rate_limit_error",
            "API key rate limit exceeded",
          ),
        );
      }
      return { apiKey, user, requestId } satisfies GatewayContext;
    } catch {
      log("error", "Gateway key lookup unavailable", { request_id: requestId });
      return status(
        503,
        errorBody(
          "gateway_unavailable",
          "api_error",
          "Gateway authentication unavailable",
        ),
      );
    }
  },
);
