import { prisma } from "../index";
import { decrypt, encrypt, loadCryptoKeys, type CryptoKeys } from "shared";
export async function rotateMasterKey(
  keys: CryptoKeys = loadCryptoKeys(),
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.providerCredential.findMany();
    for (const row of rows) {
      const plaintext = await decrypt(row, keys);
      const encrypted = await encrypt(plaintext, keys);
      await tx.providerCredential.update({
        where: { id: row.id },
        data: encrypted,
      });
    }
    return rows.length;
  });
}
if (import.meta.main) {
  try {
    const count = await rotateMasterKey();
    process.stdout.write(`Rotated ${count} provider credential(s)\n`);
  } finally {
    await prisma.$disconnect();
  }
}
