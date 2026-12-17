import { prisma } from "db";
import { decrypt } from "shared";
export async function credentialsFor(providerId: number) {
  return prisma.providerCredential.findMany({
    where: { providerId, enabled: true },
    orderBy: [{ priority: "asc" }, { id: "asc" }],
  });
}
export async function credentialSecret(
  credential: Awaited<ReturnType<typeof credentialsFor>>[number],
): Promise<string> {
  return new TextDecoder().decode(await decrypt(credential));
}
