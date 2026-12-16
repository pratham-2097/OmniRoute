import { prisma } from "db";
export abstract class CreditsService {
  static async grant(userId: number, amount: bigint, note: string) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { credits: { increment: amount } },
      });
      await tx.creditLedger.create({
        data: {
          userId,
          type: "GRANT",
          amountMicros: amount,
          balanceAfter: user.credits,
          note,
        },
      });
      return user.credits.toString();
    });
  }
  static async ledger(userId: number, cursor?: string) {
    const rows = await prisma.creditLedger.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return {
      entries: rows.slice(0, 50).map((row) => ({
        id: row.id,
        type: row.type,
        amountMicros: row.amountMicros.toString(),
        balanceAfter: row.balanceAfter.toString(),
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: rows.length > 50 ? rows[49]!.id : null,
    };
  }
}
