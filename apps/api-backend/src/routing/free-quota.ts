import { sharedRedis } from "shared";
export async function freeQuotaBlocked(credentialId: string): Promise<boolean> {
  try {
    return (
      (await sharedRedis().get("free:" + credentialId + ":until")) !== null
    );
  } catch {
    return false;
  }
}
export async function markFreeQuota(
  credentialId: string,
  retryAfter: string | null,
  now = Date.now(),
) {
  const midnight = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate() + 1,
  );
  const seconds =
    retryAfter !== null && /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : retryAfter
        ? (Date.parse(retryAfter) - now) / 1000
        : (midnight - now) / 1000;
  const ttl = Math.max(
    1,
    Math.min(
      2147483647,
      Math.ceil(Number.isFinite(seconds) ? seconds : (midnight - now) / 1000),
    ),
  );
  try {
    await sharedRedis().send("SET", [
      "free:" + credentialId + ":until",
      String(now + ttl * 1000),
      "EX",
      String(ttl),
    ]);
  } catch {}
}
