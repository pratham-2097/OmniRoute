import { prisma } from "db";
import { log } from "shared";
import { UsageService } from "../usage/service";
export abstract class DataService {
  static async export(userId: number) {
    const [conversations, ledger] = await prisma.$transaction(
      [
        prisma.conversation.findMany({
          where: { userId },
          orderBy: { createdAt: "asc" },
        }),
        prisma.creditLedger.findMany({
          where: { userId },
          orderBy: { createdAt: "asc" },
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    const details = await Promise.all(
      conversations.map((row) => UsageService.detail(userId, row.id)),
    );
    return {
      conversations: details.filter((row) => row !== null),
      ledger: ledger.map((row) => ({
        ...row,
        amountMicros: row.amountMicros.toString(),
        balanceAfter: row.balanceAfter.toString(),
      })),
    };
  }
  static async delete(userId: number, password: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await Bun.password.verify(password, user.password))) return false;
    await prisma.$transaction(
      async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { tokenVersion: { increment: 1 } },
        });
        await tx.requestRecording.deleteMany({
          where: { conversation: { userId } },
        });
        await tx.conversation.deleteMany({ where: { userId } });
        await tx.creditLedger.deleteMany({ where: { userId } });
        await tx.apiKey.deleteMany({ where: { userId } });
        await tx.onrampTransaction.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
      },
      { isolationLevel: "Serializable" },
    );
    log("info", "User data deleted", { user_id: userId });
    return true;
  }
}
