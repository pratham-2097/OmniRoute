import type { RedisClient } from "bun";
import { log, type RequestCompleted } from "shared";
export const eventStream = "omniroute:events";
export async function ensureGroup(redis: RedisClient, stream = eventStream) {
  try {
    await redis.send("XGROUP", ["CREATE", stream, "workers", "0", "MKSTREAM"]);
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("BUSYGROUP")))
      throw error;
  }
}
function entries(value: unknown): [string, string[]][] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => {
    if (
      !Array.isArray(row) ||
      typeof row[0] !== "string" ||
      !Array.isArray(row[1]) ||
      !row[1].every((field) => typeof field === "string")
    )
      throw new Error("Invalid stream entry");
    return [row[0], row[1]];
  });
}
export async function consumeOnce(
  redis: RedisClient,
  consumer: string,
  handle: (event: RequestCompleted) => Promise<void>,
  options: { stream?: string; idleMs?: number; blockMs?: number } = {},
) {
  const stream = options.stream ?? eventStream;
  let cursor = "0-0";
  let batch: [string, string[]][] = [];
  do {
    const claimed: unknown = await redis.send("XAUTOCLAIM", [
      stream,
      "workers",
      consumer,
      String(options.idleMs ?? 60000),
      cursor,
      "COUNT",
      "20",
    ]);
    if (!Array.isArray(claimed) || typeof claimed[0] !== "string")
      throw new Error("Invalid claim response");
    cursor = claimed[0];
    batch = entries(claimed[1]);
  } while (!batch.length && cursor !== "0-0");
  if (!batch.length) {
    const fresh: unknown = await redis.send("XREADGROUP", [
      "GROUP",
      "workers",
      consumer,
      "COUNT",
      "20",
      "BLOCK",
      String(options.blockMs ?? 1000),
      "STREAMS",
      stream,
      ">",
    ]);
    batch = entries(
      fresh && typeof fresh === "object" && !Array.isArray(fresh)
        ? (fresh as Record<string, unknown>)[stream]
        : Array.isArray(fresh) && Array.isArray(fresh[0])
          ? fresh[0][1]
          : null,
    );
  }
  for (const [id, fields] of batch) {
    const index = fields.indexOf("event");
    const event: unknown = JSON.parse(index >= 0 ? fields[index + 1]! : "null");
    if (
      !event ||
      typeof event !== "object" ||
      !("type" in event) ||
      event.type !== "request.completed" ||
      !("requestId" in event) ||
      typeof event.requestId !== "string"
    )
      throw new Error("Invalid request event");
    // Internal stream is trusted; external callers cannot publish directly.
    await handle(event as RequestCompleted);
    await redis.send("XACK", [stream, "workers", id]);
  }
  return batch.length;
}
export async function handleEvent(event: RequestCompleted) {
  log("info", "Request completion consumed", {
    request_id: event.requestId,
    user_id: event.userId,
  });
}
