import "dotenv/config";
import { prisma } from "../index";

const companyRows = [
  { id: 1, name: "OpenAI", website: "https://openai.com" },
  { id: 2, name: "Anthropic", website: "https://anthropic.com" },
  { id: 3, name: "Google", website: "https://ai.google.dev" },
] as const;

const modelRows = [
  {
    id: 7,
    companyId: 2,
    name: "Anthropic: Claude 3.7 Sonnet",
    slug: "anthropic/claude-3.7-sonnet",
  },
  {
    id: 6,
    companyId: 2,
    name: "Anthropic: Claude Opus 4.6",
    slug: "anthropic/claude-opus-4.6",
  },
  {
    id: 5,
    companyId: 3,
    name: "Google: Gemini 2.5 Pro",
    slug: "google/gemini-2.5-pro",
  },
  {
    id: 4,
    companyId: 3,
    name: "Google: Gemini 3 Flash Preview",
    slug: "google/gemini-3-flash-preview",
  },
  {
    id: 3,
    companyId: 1,
    name: "OpenAI: GPT-5 Nano",
    slug: "openai/gpt-5-nano",
  },
  {
    id: 2,
    companyId: 1,
    name: "OpenAI: GPT-4o (2024-05-13)",
    slug: "openai/gpt-4o-2024-05-13",
  },
  {
    id: 1,
    companyId: 1,
    name: "OpenAI: GPT-3.5 Turbo",
    slug: "openai/gpt-3.5-turbo",
  },
] as const;

async function main() {
  const companyResult = await prisma.company.createMany({
    data: [...companyRows],
    skipDuplicates: true,
  });

  const modelResult = await prisma.model.createMany({
    data: [...modelRows],
    skipDuplicates: true,
  });

  console.log(
    `Seed complete. Inserted ${companyResult.count} company row(s), ${modelResult.count} model row(s).`,
  );
}

main()
  .catch((error) => {
    console.error("Failed to seed Model rows:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
