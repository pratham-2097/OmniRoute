import { sharedRedis } from "./redis";
import { log } from "./log";
export interface RequestCompleted {
  type: "request.completed";
  requestId: string;
  userId: number;
  apiKeyId: number;
  costMicros: string;
  httpStatus: number;
}
export async function publish(
  event: RequestCompleted,
  stream = "omniroute:events",
): Promise<string | null> {
  try {
    const id: unknown = await sharedRedis().send("XADD", [
      stream,
      "*",
      "event",
      JSON.stringify(event),
    ]);
    return typeof id === "string" ? id : null;
  } catch {
    log("warn", "Analytics event dropped", { request_id: event.requestId });
    return null;
  }
}
