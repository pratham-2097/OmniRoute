import { OpenAIResponsesAdapter } from "./openai-responses";
import { AnthropicAdapter } from "./anthropic";
import type { ProviderKind } from "db";
import type { ProviderAdapter } from "./types";
import { OpenAICompatibleAdapter } from "./openai-compatible";
const adapters = new Map<ProviderKind, ProviderAdapter>(
  ["OPENAI", "GEMINI", "MISTRAL", "OPENROUTER", "OPENAI_COMPATIBLE"].map(
    (kind) => [
      kind as ProviderKind,
      new OpenAICompatibleAdapter(kind as ProviderKind),
    ],
  ),
);
adapters.set("ANTHROPIC", new AnthropicAdapter());
const responsesAdapter = new OpenAIResponsesAdapter();
export function getAdapter(
  kind: ProviderKind,
  format?: string,
): ProviderAdapter | undefined {
  if (format === "OPENAI_RESPONSES")
    return kind === "OPENAI" ? responsesAdapter : undefined;
  return adapters.get(kind);
}
