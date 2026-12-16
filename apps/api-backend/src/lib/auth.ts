import { Elysia } from "elysia";
import { prisma } from "db";
import { hashApiKey, log } from "shared";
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
        error: {
          message: "Invalid API key",
          type: "gateway_error",
          code: "invalid_api_key",
        },
      });
    if (!secret) return invalid();
    try {
      const key = await prisma.apiKey.findUnique({
        where: { keyHash: hashApiKey(secret) },
        include: { user: true },
      });
      if (!key || key.disabled || key.deleted) return invalid();
      const { user, ...apiKey } = key;
      return { apiKey, user, requestId } satisfies GatewayContext;
    } catch {
      log("error", "Gateway key lookup unavailable", { request_id: requestId });
      return status(503, {
        error: {
          message: "Gateway authentication unavailable",
          type: "gateway_error",
          code: "gateway_unavailable",
        },
      });
    }
  },
);
