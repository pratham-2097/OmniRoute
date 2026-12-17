import { prisma } from "db";
export async function purgeRecordings(now = new Date()) {
  return (
    await prisma.requestRecording.deleteMany({
      where: { expiresAt: { lte: now } },
    })
  ).count;
}
