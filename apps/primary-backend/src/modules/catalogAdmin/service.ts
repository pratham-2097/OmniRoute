import { validateBaseUrl } from "./base-url";
import { prisma } from "db";
import { sharedRedis } from "shared";
import type { CatalogModel } from "./models";
export function dollarMicros(value: string): bigint {
  if (!/^[0-9]+(?:\.[0-9]{1,6})?$/.test(value))
    throw new Error("Invalid dollar amount");
  const [whole, fraction = ""] = value.split(".");
  const micros = BigInt(whole!) * 1000000n + BigInt(fraction.padEnd(6, "0"));
  if (micros > 9223372036854775807n)
    throw new Error("Price exceeds database range");
  return micros;
}
export abstract class CatalogService {
  static async changed<T extends { id: number }>(operation: Promise<T>) {
    const row = await operation;
    try {
      await sharedRedis().send("INCR", ["catalog:version"]);
    } catch {
      /* Gateways retain their bounded TTL when Redis is down. */
    }
    return { id: row.id.toString() };
  }
  static async list() {
    const [companies, models, providers, mappings] = await Promise.all([
      prisma.company.findMany({ orderBy: { id: "asc" } }),
      prisma.model.findMany({ orderBy: { id: "asc" } }),
      prisma.provider.findMany({ orderBy: { id: "asc" } }),
      prisma.modelProviderMapping.findMany({ orderBy: { id: "asc" } }),
    ]);
    return {
      companies: companies.map((row) => ({ ...row, id: row.id.toString() })),
      models: models.map((row) => ({
        ...row,
        id: row.id.toString(),
        companyId: row.companyId.toString(),
      })),
      providers: providers.map((row) => ({ ...row, id: row.id.toString() })),
      mappings: mappings.map((row) => ({
        ...row,
        id: row.id.toString(),
        modelId: row.modelId.toString(),
        providerId: row.providerId.toString(),
        inputPriceMicrosPerMTok: row.inputPriceMicrosPerMTok.toString(),
        outputPriceMicrosPerMTok: row.outputPriceMicrosPerMTok.toString(),
        cacheReadPriceMicrosPerMTok:
          row.cacheReadPriceMicrosPerMTok?.toString() ?? null,
        cacheWritePriceMicrosPerMTok:
          row.cacheWritePriceMicrosPerMTok?.toString() ?? null,
      })),
    };
  }
  static deleteMapping(id: number) {
    return this.changed(
      prisma.$transaction(async (tx) => {
        if (
          await tx.conversation.count({ where: { modelProviderMappingId: id } })
        ) {
          throw Object.assign(new Error("Mapping has request history"), {
            code: "P2003",
          });
        }
        return tx.modelProviderMapping.delete({ where: { id } });
      }),
    );
  }
  static model(body: CatalogModel.Model, id?: number) {
    return this.changed(
      id === undefined
        ? prisma.model.create({ data: body })
        : prisma.model.update({ where: { id }, data: body }),
    );
  }
  static async provider(body: CatalogModel.Provider, id?: number) {
    const existing = id
      ? await prisma.provider.findUnique({ where: { id } })
      : null;
    if (
      body.enabled &&
      (body.slug === "github-models" ||
        JSON.stringify(existing?.freeTier).includes("[unverified]"))
    )
      throw Error("Provider is retired or unverified");
    const local =
      existing?.slug === "ollama" &&
      (existing.freeTier as { kind?: string } | null)?.kind === "local" &&
      body.slug === "ollama";
    await validateBaseUrl(body.baseUrl, local);
    const url = new URL(body.baseUrl);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw new Error("Invalid provider base URL");
    return this.changed(
      id === undefined
        ? prisma.provider.create({ data: body })
        : prisma.provider.update({ where: { id }, data: body }),
    );
  }
  static mapping(body: CatalogModel.Mapping, id?: number) {
    const {
      inputPrice,
      outputPrice,
      cacheReadPrice,
      cacheWritePrice,
      ...rest
    } = body;
    const data = {
      ...rest,
      inputPriceMicrosPerMTok: dollarMicros(inputPrice),
      outputPriceMicrosPerMTok: dollarMicros(outputPrice),
      cacheReadPriceMicrosPerMTok:
        cacheReadPrice === null ? null : dollarMicros(cacheReadPrice),
      cacheWritePriceMicrosPerMTok:
        cacheWritePrice === null ? null : dollarMicros(cacheWritePrice),
    };
    return this.changed(
      id === undefined
        ? prisma.modelProviderMapping.create({ data })
        : prisma.modelProviderMapping.update({ where: { id }, data }),
    );
  }
}
