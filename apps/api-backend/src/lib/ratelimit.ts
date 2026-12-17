import { sharedRedis } from "shared";
export async function rateLimit(
  keyId: number,
  limit: number | null,
): Promise<number> {
  if (limit === null) return 0;
  try {
    const result: unknown = await sharedRedis().send("EVAL", [
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; if n>tonumber(ARGV[1]) then return math.max(1,redis.call('TTL',KEYS[1])) end; return 0",
      "1",
      `rl:key:${keyId}`,
      String(limit),
    ]);
    return Number(result);
  } catch {
    return 0;
  } // Routing and quota protection fail open; budgets do not.
}
