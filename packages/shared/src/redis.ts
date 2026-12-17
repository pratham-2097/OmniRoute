import { RedisClient } from "bun";
const clients = new Set<RedisClient>();
export function createRedis(url: string): RedisClient {
  const value = new RedisClient(url, { connectionTimeout: 500, maxRetries: 0 });
  clients.add(value);
  return value;
}

import { Type } from "@sinclair/typebox";
import { loadEnv } from "./env";
let client: RedisClient | undefined;
export function sharedRedis() {
  return (client ??= createRedis(
    loadEnv(Type.Object({ REDIS_URL: Type.String({ minLength: 1 }) }))
      .REDIS_URL,
  ));
}
export function closeRedis() {
  for (const value of clients) value.close();
  clients.clear();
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
