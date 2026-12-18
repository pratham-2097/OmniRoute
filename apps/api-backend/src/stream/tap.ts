import { readSSE } from "./sse";
import type { NormalizedUsage, ProviderAdapter } from "../providers/types";
export async function tapUsage(
  body: ReadableStream<Uint8Array>,
  adapter: ProviderAdapter,
): Promise<NormalizedUsage> {
  const usage: NormalizedUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    estimated: true,
  };
  try {
    for await (const event of readSSE(body)) {
      const update = adapter.usageFromEvent(event);
      if (update) {
        Object.assign(usage, update);
        usage.estimated = false;
      }
    }
  } catch {
    usage.estimated = true;
  }
  return usage;
}
