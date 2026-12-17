import { sharedRedis } from "shared";
import { prisma } from "db";
async function readCatalog() {
  return prisma.model.findMany({
    include: { modelProviderMappings: { include: { provider: true } } },
    orderBy: { id: "asc" },
  });
}
export type Catalog = Awaited<ReturnType<typeof readCatalog>>;
let cached: Catalog | undefined;
let expiresAt = 0;
let version: string | null = null;
export async function catalog(): Promise<Catalog> {
  let current = version;
  try {
    current = await sharedRedis().get("catalog:version");
  } catch {}
  if (!cached || Date.now() >= expiresAt || current !== version) {
    version = current;
    cached = await readCatalog();
    expiresAt = Date.now() + 30000;
  }
  return cached;
}
export function clearCatalogCache() {
  cached = undefined;
  expiresAt = 0;
}
export function resolveModel(name: string, models: Catalog) {
  return (
    models.find((model) => model.slug === name) ??
    models.find((model) => model.aliases.includes(name)) ??
    models.find((model) =>
      model.modelProviderMappings.some(
        (mapping) => mapping.upstreamModelId === name,
      ),
    )
  );
}
