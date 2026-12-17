import { expect, test } from "bun:test";
import { prisma } from "../index";
import { seedCatalog } from "./seed";
test("catalog seeds five providers, Mistral and complete integer prices idempotently", async () => {
  await seedCatalog();
  await seedCatalog();
  const providers = await prisma.provider.findMany({
    where: {
      slug: { in: ["openai", "anthropic", "gemini", "mistral", "openrouter"] },
    },
  });
  expect(providers.length).toBeGreaterThanOrEqual(5);
  const mistral = await prisma.model.findUniqueOrThrow({
    where: { slug: "mistral/mistral-small-2603" },
  });
  expect(mistral.aliases).toContain("mistral-small-2603");
  const mappings = await prisma.modelProviderMapping.findMany({
    where: {
      model: {
        slug: {
          in: [
            "mistral/mistral-small-2603",
            "openai/gpt-5-nano",
            "anthropic/claude-opus-4.6",
            "google/gemini-3-flash-preview",
          ],
        },
      },
    },
  });
  expect(mappings).toHaveLength(4);
  for (const mapping of mappings) {
    expect(mapping.upstreamModelId.length).toBeGreaterThan(0);
    expect(typeof mapping.inputPriceMicrosPerMTok).toBe("bigint");
    expect(typeof mapping.outputPriceMicrosPerMTok).toBe("bigint");
  }
  expect(
    (
      await prisma.modelProviderMapping.findFirstOrThrow({
        where: { model: { slug: "anthropic/claude-3.7-sonnet" } },
      })
    ).enabled,
  ).toBe(false);
});
