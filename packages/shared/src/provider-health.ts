import { sharedRedis } from "./redis";
export type BreakerState = "closed" | "open" | "half_open";
export async function breakerState(id: string): Promise<BreakerState> {
  try {
    if (await sharedRedis().get(`cb:${id}:cooldown`)) return "open";
    const until = await sharedRedis().get(`cb:${id}:state`);
    return until
      ? Number(until) > Date.now()
        ? "open"
        : "half_open"
      : "closed";
  } catch {
    return "closed";
  }
}
export async function allowCredential(
  id: string,
  openSeconds: number,
): Promise<boolean> {
  try {
    const result: unknown = await sharedRedis().send("EVAL", [
      "if redis.call('EXISTS',KEYS[3])==1 then return 0 end; local v=redis.call('GET',KEYS[1]); if not v then return 1 end; if tonumber(v)>tonumber(ARGV[1]) then return 0 end; if redis.call('SET',KEYS[2],'1','NX','EX',ARGV[2]) then return 1 end; return 0",
      "3",
      `cb:${id}:state`,
      `cb:${id}:probe`,
      `cb:${id}:cooldown`,
      String(Date.now()),
      String(openSeconds),
    ]);
    return Number(result) === 1;
  } catch {
    return true;
  }
}
export async function credentialSucceeded(id: string) {
  try {
    await sharedRedis().send("DEL", [
      `cb:${id}:state`,
      `cb:${id}:fails`,
      `cb:${id}:probe`,
    ]);
  } catch {}
}
export async function credentialFailed(
  id: string,
  threshold: number,
  openSeconds: number,
  retryAfter?: string | null,
) {
  try {
    await sharedRedis().send("EVAL", [
      "local n=redis.call('INCR',KEYS[2]); if n>=tonumber(ARGV[1]) or redis.call('EXISTS',KEYS[3])==1 then redis.call('SET',KEYS[1],ARGV[2]); end; redis.call('DEL',KEYS[3]); return n",
      "3",
      `cb:${id}:state`,
      `cb:${id}:fails`,
      `cb:${id}:probe`,
      String(threshold),
      String(Date.now() + openSeconds * 1000),
    ]);
    if (retryAfter) {
      const seconds = /^\d+$/.test(retryAfter)
        ? Number(retryAfter)
        : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000);
      if (Number.isFinite(seconds) && seconds > 0)
        await sharedRedis().send("SET", [
          `cb:${id}:cooldown`,
          "1",
          "EX",
          String(Math.min(seconds, 2147483647)),
        ]);
    }
  } catch {
    /* Routing fails open. */
  }
}
