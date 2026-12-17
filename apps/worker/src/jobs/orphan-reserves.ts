import { prisma } from "db";
import { log } from "shared";
export async function sweepOrphanReserves(
  afterSeconds: number,
  now = new Date(),
) {
  let cursor: string | undefined;
  let settled = 0;
  while (true) {
    const rows = await prisma.creditLedger.findMany({
      where: {
        type: "RESERVE",
        createdAt: { lt: new Date(now.getTime() - afterSeconds * 1000) },
        conversationId: { not: null },
      },
      orderBy: { id: "asc" },
      take: 100,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const row of rows) {
      const requestId = row.conversationId!;
      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.update({
          where: { id: row.userId },
          data: { credits: { increment: 0n } },
        });
        const idempotencyKey = `settle:${requestId}`;
        if (await tx.creditLedger.findUnique({ where: { idempotencyKey } }))
          return false;
        const reserved = await tx.creditLedger.aggregate({
          where: {
            type: "RESERVE",
            conversationId: requestId,
            userId: row.userId,
          },
          _sum: { amountMicros: true },
        });

        await tx.creditLedger.create({
          data: {
            userId: row.userId,
            type: "SETTLE",
            amountMicros: 0n,
            balanceAfter: user.credits,
            conversationId: requestId,
            idempotencyKey,
            note: `ADMIN_ACTION orphan reserve conservatively charged ${-(reserved._sum.amountMicros ?? 0n)} micros; review required`,
          },
        });
        return true;
      });
      if (created) {
        settled++;
        log(
          "warn",
          "ADMIN_ACTION orphan reserve settled conservatively; review required",
          { request_id: requestId, user_id: row.userId },
        );
      }
    }
    if (rows.length < 100) return settled;
    cursor = rows[rows.length - 1]!.id;
  }
}
