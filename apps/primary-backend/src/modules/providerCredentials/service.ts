import { prisma } from "db";
import { sharedRedis, encrypt } from "shared";
const publicFields = {
  id: true,
  label: true,
  last4: true,
  enabled: true,
  priority: true,
  provider: { select: { id: true, name: true, slug: true } },
} as const;
type PublicRow = {
  id: string;
  label: string;
  last4: string;
  enabled: boolean;
  priority: number;
  provider: { id: number; name: string; slug: string };
};
export abstract class ProviderCredentialsService {
  static dto(row: PublicRow) {
    return {
      ...row,
      provider: { ...row.provider, id: row.provider.id.toString() },
    };
  }
  static async list() {
    return {
      credentials: (
        await prisma.providerCredential.findMany({
          select: publicFields,
          orderBy: { createdAt: "desc" },
        })
      ).map(this.dto),
    };
  }
  static async create(body: {
    providerId: number;
    label: string;
    secret: string;
    priority?: number;
  }) {
    const provider = await prisma.provider.findUniqueOrThrow({
      where: { id: body.providerId },
    });
    if (
      provider.slug === "github-models" ||
      JSON.stringify(provider.freeTier).includes("[unverified]")
    )
      throw Error("Provider disabled pending verification");
    const encrypted = await encrypt(new TextEncoder().encode(body.secret));
    const row = await prisma.providerCredential.create({
      data: {
        providerId: body.providerId,
        label: body.label,
        priority: body.priority ?? 100,
        last4: body.secret.slice(-4),
        ...encrypted,
      },
      select: publicFields,
    });
    await prisma.provider.update({
      where: { id: body.providerId },
      data: { enabled: true },
    });
    try {
      await sharedRedis().send("INCR", ["catalog:version"]);
    } catch {}
    return this.dto(row);
  }
  static async delete(id: string) {
    await prisma.providerCredential.delete({ where: { id } });
    return { message: "Credential deleted" };
  }
}
