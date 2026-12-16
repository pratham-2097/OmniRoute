import { prisma } from "db";
export abstract class CreditsService {
  static async grant(userId: number, amount: number) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { credits: { increment: amount } },
      });
      await tx.onrampTransaction.create({
        data: { userId, amount, status: "completed" },
      });
      return user.credits;
    });
  }
}
