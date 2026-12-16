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
export function getAdapter(kind: ProviderKind): ProviderAdapter | undefined {
  return adapters.get(kind);
}
