import { prisma } from "../index";
export const catalogModels = [
  {
    company: "OpenAI",
    website: "https://openai.com",
    slug: "openai/gpt-3.5-turbo",
    upstreamModelId: "gpt-3.5-turbo",
    enabled: false,
    provider: "openai",
  },
  {
    company: "OpenAI",
    website: "https://openai.com",
    slug: "openai/gpt-4o-2024-05-13",
    upstreamModelId: "gpt-4o-2024-05-13",
    enabled: false,
    provider: "openai",
  },
  {
    company: "OpenAI",
    website: "https://openai.com",
    slug: "openai/gpt-5-nano",
    upstreamModelId: "gpt-5-nano",
    enabled: true,
    provider: "openai",
  },
  {
    company: "Google",
    website: "https://ai.google.dev",
    slug: "google/gemini-3-flash-preview",
    upstreamModelId: "gemini-3-flash-preview",
    enabled: true,
    provider: "gemini",
  },
  {
    company: "Google",
    website: "https://ai.google.dev",
    slug: "google/gemini-2.5-pro",
    upstreamModelId: "gemini-2.5-pro",
    enabled: false,
    provider: "gemini",
  },
  {
    company: "Anthropic",
    website: "https://anthropic.com",
    slug: "anthropic/claude-opus-4.6",
    upstreamModelId: "claude-opus-4-6",
    enabled: true,
    provider: "anthropic",
  },
  {
    company: "Anthropic",
    website: "https://anthropic.com",
    slug: "anthropic/claude-3.7-sonnet",
    upstreamModelId: "claude-3-7-sonnet-20250219",
    enabled: false,
    provider: "anthropic",
  },
  {
    company: "Mistral",
    website: "https://mistral.ai",
    slug: "mistral/mistral-small-2603",
    upstreamModelId: "mistral-small-2603",
    enabled: true,
    provider: "mistral",
  },
];
export async function seedModels() {
  for (const model of catalogModels) {
    let company = await prisma.company.findFirst({
      where: { name: model.company },
    });
    if (!company)
      company = await prisma.company.create({
        data: { name: model.company, website: model.website },
      });
    await prisma.model.upsert({
      where: { slug: model.slug },
      create: {
        name: model.upstreamModelId,
        slug: model.slug,
        aliases: [model.upstreamModelId],
        companyId: company.id,
      },
      update: { aliases: [model.upstreamModelId] },
    });
  }
}
if (import.meta.main) {
  try {
    await seedModels();
  } finally {
    await prisma.$disconnect();
  }
}
