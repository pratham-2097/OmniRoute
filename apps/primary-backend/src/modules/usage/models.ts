import { t } from "elysia";
export namespace UsageModel {
  export const row = t.Object({
    id: t.String(),
    apiKeyId: t.String(),
    requestedModel: t.String(),
    servedModel: t.Nullable(t.String()),
    status: t.String(),
    httpStatus: t.Number(),
    stream: t.Boolean(),
    inputTokens: t.Number(),
    outputTokens: t.Number(),
    cacheReadTokens: t.Number(),
    cacheWriteTokens: t.Number(),
    costMicros: t.String(),
    latencyMs: t.Number(),
    ttftMs: t.Nullable(t.Number()),
    usageEstimated: t.Boolean(),
    createdAt: t.String(),
  });
  export const list = t.Object({
    conversations: t.Array(row),
    nextCursor: t.Nullable(t.String()),
  });
  export const detail = t.Intersect([
    row,
    t.Object({
      recording: t.Nullable(
        t.Object({
          content: t.Unknown(),
          redacted: t.Boolean(),
          expiresAt: t.String(),
        }),
      ),
    }),
  ]);
  export const summary = t.Object({
    requests: t.Number(),
    costMicros: t.String(),
    inputTokens: t.Number(),
    outputTokens: t.Number(),
  });
  export const bucket = t.Object({
    date: t.String(),
    model: t.String(),
    provider: t.String(),
    key: t.String(),
    status: t.String(),
    requests: t.Number(),
    input: t.Number(),
    output: t.Number(),
    cached: t.Number(),
    latency: t.Number(),
    micros: t.String(),
  });
  export const error = t.Object({ message: t.String() });
  export const query = t.Object({
    cursor: t.Optional(t.String({ format: "uuid" })),
    apiKeyId: t.Optional(t.String({ pattern: "^[1-9][0-9]*$" })),
  });
  export const range = t.Object({
    from: t.Optional(t.String({ format: "date-time" })),
    to: t.Optional(t.String({ format: "date-time" })),
  });
}
