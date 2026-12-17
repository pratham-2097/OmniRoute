import { Type } from "@sinclair/typebox";
import { loadEnv } from "./env";
type Level = "debug" | "info" | "warn" | "error";
interface Fields {
  method?: string;
  path?: string;
  status?: number;
  latency_ms?: number;
  request_id?: string;
  trace_id?: string;
  user_id?: number;
  run_id?: string;
}
const levels = { debug: 0, info: 1, warn: 2, error: 3 };
const schema = Type.Object({
  LOG_LEVEL: Type.Union(
    [
      Type.Literal("debug"),
      Type.Literal("info"),
      Type.Literal("warn"),
      Type.Literal("error"),
    ],
    { default: "info" },
  ),
});
export function log(level: Level, msg: string, fields: Fields = {}) {
  if (levels[level] < levels[loadEnv(schema).LOG_LEVEL]) return;
  const safe = Object.fromEntries(
    Object.entries(fields).filter(
      ([key, value]) =>
        [
          "request_id",
          "trace_id",
          "user_id",
          "run_id",
          "method",
          "path",
          "status",
          "latency_ms",
        ].includes(key) &&
        (typeof value === "string" || typeof value === "number"),
    ),
  );
  try {
    process.stdout.write(
      JSON.stringify({ level, ts: new Date().toISOString(), msg, ...safe }) +
        "\n",
    );
  } catch {
    /* Logging must not fail requests. */
  }
}
