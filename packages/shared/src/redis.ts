import { RedisClient } from "bun";
export function createRedis(url: string): RedisClient {
  return new RedisClient(url);
}
