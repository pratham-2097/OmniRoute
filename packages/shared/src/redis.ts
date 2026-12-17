import { RedisClient } from "bun";
export function createRedis(url: string): RedisClient {
  return new RedisClient(url);
}

import { Type } from "@sinclair/typebox";
import { loadEnv } from "./env";
let client: RedisClient | undefined;
export function sharedRedis() {
  return (client ??= new RedisClient(
    loadEnv(Type.Object({ REDIS_URL: Type.String({ minLength: 1 }) }))
      .REDIS_URL,
    { connectionTimeout: 500, maxRetries: 0 },
  ));
}
export function closeRedis() {
  client?.close();
  client = undefined;
}
export async function invalidateApiKey(hash: string) {
  try {
    await sharedRedis().send("DEL", [`apikey:${hash}`]);
    await sharedRedis().send("PUBLISH", ["apikey:invalidate", hash]);
  } catch {
    /* Cache invalidation is best-effort when Redis is unavailable. */
  }
}
