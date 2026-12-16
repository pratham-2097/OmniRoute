import { prisma } from "../index";
const rows = [
  {
    name: "OpenAI",
    slug: "openai",
    kind: "OPENAI",
    apiFormat: "OPENAI_CHAT",
    baseUrl: "https://api.openai.com/v1",
    website: "https://openai.com",
  },
  {
    name: "Anthropic",
    slug: "anthropic",
    kind: "ANTHROPIC",
    apiFormat: "ANTHROPIC_MESSAGES",
    baseUrl: "https://api.anthropic.com",
    website: "https://anthropic.com",
  },
  {
    name: "Google Gemini",
    slug: "gemini",
    kind: "GEMINI",
    apiFormat: "OPENAI_CHAT",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    website: "https://ai.google.dev",
  },
  {
    name: "Mistral",
    slug: "mistral",
    kind: "MISTRAL",
    apiFormat: "OPENAI_CHAT",
    baseUrl: "https://api.mistral.ai/v1",
    website: "https://mistral.ai",
  },
  {
    name: "OpenRouter",
    slug: "openrouter",
    kind: "OPENROUTER",
    apiFormat: "OPENAI_CHAT",
    baseUrl: "https://openrouter.ai/api/v1",
    website: "https://openrouter.ai",
  },
] as const;
export async function seedProviders() {
  for (const row of rows)
    await prisma.provider.upsert({
      where: { slug: row.slug },
      create: row,
      update: row,
    });
}
