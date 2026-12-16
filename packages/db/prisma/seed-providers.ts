import { prisma } from "../index";

const providerRows = [
  { id: 2, name: "Claude API", website: "https://claude.ai/" },
  { id: 3, name: "OpenAI", website: "https://api.chat.com/" },
  { id: 1, name: "Google API", website: "http://aistudio.google.com/" },
] as const;

export async function seedProviders() {
  const createResult = await prisma.provider.createMany({
    data: [...providerRows],
    skipDuplicates: true,
  });

  await Promise.all(
    providerRows.map((provider) =>
      prisma.provider.update({
        where: { id: provider.id },
        data: { name: provider.name, website: provider.website },
      }),
    ),
  );

  return createResult;
}
