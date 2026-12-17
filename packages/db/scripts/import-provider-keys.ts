import presets from "../prisma/provider-presets.json";
import { sharedRedis } from "shared";
import { prisma } from "../index";
import { encrypt, loadCryptoKeys, type CryptoKeys } from "shared";
const variables = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
  mistral: "MISTRAL_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};
export async function importProviderKeys(
  source: Record<string, string | undefined> = process.env,
  keys: CryptoKeys = loadCryptoKeys(),
): Promise<number> {
  let count = 0;
  const configured = {
    ...variables,
    ...Object.fromEntries(
      presets
        .filter(
          (p) => p.envKey && !p.freeTier.limitsNote.includes("[unverified]"),
        )
        .map((p) => [p.slug, p.envKey!]),
    ),
  };
  for (const [slug, name] of Object.entries(configured)) {
    const secret = source[name];
    if (!secret) continue;
    if (secret.length < 4) throw new Error(`Invalid ${name}`);
    const provider = await prisma.provider.findUniqueOrThrow({
      where: { slug },
    });
    if (
      provider.slug === "github-models" ||
      JSON.stringify(provider.freeTier).includes("[unverified]")
    )
      continue;
    const existing = await prisma.providerCredential.findFirst({
      where: { providerId: provider.id, label: "env-import" },
      orderBy: { createdAt: "asc" },
    });
    const data = {
      providerId: provider.id,
      label: "env-import",
      last4: secret.slice(-4),
      enabled: true,
      ...(await encrypt(new TextEncoder().encode(secret), keys)),
    };
    if (existing)
      await prisma.providerCredential.update({
        where: { id: existing.id },
        data,
      });
    else await prisma.providerCredential.create({ data });
    await prisma.provider.update({
      where: { id: provider.id },
      data: { enabled: true },
    });
    try {
      await sharedRedis().send("INCR", ["catalog:version"]);
    } catch {}
    count++;
  }
  return count;
}
if (import.meta.main) {
  try {
    const count = await importProviderKeys();
    process.stdout.write(`Imported ${count} provider credential(s)\n`);
  } finally {
    await prisma.$disconnect();
  }
}
