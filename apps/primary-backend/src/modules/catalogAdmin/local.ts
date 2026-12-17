import { prisma } from "db";
import { CatalogService } from "./service";
import { validateBaseUrl } from "./base-url";
export async function refreshLocal(id: number) {
  const provider = await prisma.provider.findUniqueOrThrow({ where: { id } });
  if (
    provider.slug !== "ollama" ||
    (provider.freeTier as { kind?: string } | null)?.kind !== "local"
  )
    throw Error("Local preset required");
  await validateBaseUrl(provider.baseUrl, true);
  const response = await fetch(
    provider.baseUrl.replace(/\/$/, "") + "/models",
    { redirect: "error", signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok) throw Error("Local model list unavailable");
  const body: unknown = await response.json();
  if (
    !body ||
    typeof body !== "object" ||
    !("data" in body) ||
    !Array.isArray(body.data)
  )
    throw Error("Invalid model list");
  let company = await prisma.company.findFirst({
    where: { name: "Local models" },
  });
  company ??= await prisma.company.create({
    data: { name: "Local models", website: "https://ollama.com" },
  });
  for (const entry of body.data) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.id !== "string" ||
      !entry.id.length
    )
      continue;
    const supportsTools =
      Array.isArray(entry.capabilities) && entry.capabilities.includes("tools");
    const slug = "ollama/" + entry.id;
    const model = await prisma.model.upsert({
      where: { slug },
      create: { slug, name: entry.id, companyId: company.id, aliases: [] },
      update: {},
    });
    await prisma.modelProviderMapping.upsert({
      where: { modelId_providerId: { modelId: model.id, providerId: id } },
      create: {
        modelId: model.id,
        providerId: id,
        upstreamModelId: entry.id,
        isFree: true,
        inputPriceMicrosPerMTok: 0n,
        outputPriceMicrosPerMTok: 0n,
        supportsTools,
      },
      update: { supportsTools },
    });
  }
  return CatalogService.changed(
    prisma.provider.update({ where: { id }, data: { enabled: true } }),
  );
}
